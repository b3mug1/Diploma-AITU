"""Repair lifecycle; all mutations serialize on the associated locker row."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.api.common import (
    _commit_or_conflict,
    _flush_or_conflict,
    _literal_contains,
    _lock_for_update,
    set_total_count,
)
from app.api.schemas import (
    RepairAssign,
    RepairCreate,
    RepairFeedback,
    RepairRead,
    RepairTransition,
)
from app.core.security import admin_user, current_user
from app.db.database import get_db
from app.db.models import (
    Assignment,
    Locker,
    LockerStatus,
    RepairRequest,
    RepairStatus,
    Role,
    User,
    locker_capacity,
)
from app.services.activity import notify_admins, notify_user, record_event

router = APIRouter(prefix="/repairs", tags=["repairs"])
ACTIVE_REPAIRS = (RepairStatus.OPEN, RepairStatus.ASSIGNED, RepairStatus.IN_PROGRESS)


def _repair_snapshot(repair: RepairRequest) -> dict[str, str | int | None]:
    return {
        "status": repair.status.value,
        "technician_id": repair.technician_id,
        "closed_at": repair.closed_at.isoformat() if repair.closed_at else None,
        "confirmed_at": repair.confirmed_at.isoformat() if repair.confirmed_at else None,
    }


def lock_locker(db, locker_id):
    locker = _lock_for_update(db, Locker, locker_id)
    if not locker:
        raise HTTPException(404, "Locker not found.")
    return locker


def _release_locker(db, locker):
    """Return a locker held for repair to the state its assignments imply."""
    if locker.status == LockerStatus.MAINTENANCE:
        active_assignments = (
            db.scalar(
                select(func.count(Assignment.id)).where(
                    Assignment.locker_id == locker.id, Assignment.ended_at.is_(None)
                )
            )
            or 0
        )
        locker.status = (
            LockerStatus.OCCUPIED
            if active_assignments >= locker_capacity(locker.locker_type)
            else LockerStatus.AVAILABLE
        )


def _require_own_locker(db, user, locker):
    own_assignment = db.scalar(
        select(Assignment.id).where(
            Assignment.student_id == user.student_id,
            Assignment.locker_id == locker.id,
            Assignment.ended_at.is_(None),
        )
    )
    if not own_assignment:
        raise HTTPException(403, "You may only report faults for your currently assigned locker.")


def _require_no_active_repair(db, locker):
    if db.scalar(
        select(RepairRequest.id).where(
            RepairRequest.locker_id == locker.id, RepairRequest.status.in_(ACTIVE_REPAIRS)
        )
    ):
        raise HTTPException(409, "Locker already has an active repair request.")


def _auto_assign(db, repair, actor):
    """Give an open request to the active technician with the fewest unfinished ones."""
    technician = db.scalar(
        select(User)
        .outerjoin(
            RepairRequest,
            and_(
                RepairRequest.technician_id == User.id,
                RepairRequest.status.in_(ACTIVE_REPAIRS),
            ),
        )
        .where(User.role == Role.TECHNICIAN, User.is_active)
        .group_by(User.id)
        .order_by(func.count(RepairRequest.id), User.id)
        .limit(1)
    )
    if technician is None:
        return  # stays open until an administrator assigns somebody
    before = _repair_snapshot(repair)
    repair.technician_id = technician.id
    repair.status = RepairStatus.ASSIGNED
    record_event(
        db,
        actor,
        "repair.auto_assigned",
        "repair",
        repair.id,
        before=before,
        after=_repair_snapshot(repair),
    )
    notify_user(
        db, technician.id, "Repair assigned", f"Repair request #{repair.id} is assigned to you."
    )


def visible_repairs(user):
    statement = select(RepairRequest)
    if user.role == Role.STUDENT:
        statement = statement.where(RepairRequest.reporter_id == user.id)
    elif user.role == Role.TECHNICIAN:
        statement = statement.where(RepairRequest.technician_id == user.id)
    return statement


def get_repair(db, repair_id, user):
    repair = db.scalar(visible_repairs(user).where(RepairRequest.id == repair_id))
    if not repair:
        raise HTTPException(404, "Repair request not found.")
    return repair


@router.post("", response_model=RepairRead, status_code=201)
def create_repair(
    payload: RepairCreate, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    if user.role == Role.TECHNICIAN:
        raise HTTPException(403, "Only students and administrators may report faults.")
    locker = lock_locker(db, payload.locker_id)
    if user.role == Role.STUDENT:
        _require_own_locker(db, user, locker)
    _require_no_active_repair(db, locker)
    repair = RepairRequest(
        locker_id=locker.id, reporter_id=user.id, description=payload.description
    )
    # Preserve occupied/out-of-service states; an unassigned available locker is held for repair.
    if locker.status == LockerStatus.AVAILABLE:
        locker.status = LockerStatus.MAINTENANCE
    db.add(repair)
    _flush_or_conflict(db, "An active repair request already exists.")
    record_event(db, user, "repair.created", "repair", repair.id)
    notify_admins(db, "New repair request", f"Repair request #{repair.id} was created.", user.id)
    _auto_assign(db, repair, user)
    _commit_or_conflict(db, "An active repair request already exists.")
    db.refresh(repair)
    return repair


@router.get("", response_model=list[RepairRead])
def list_repairs(
    response: Response,
    status: RepairStatus | None = None,
    q: str | None = Query(default=None, max_length=100),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    """List visible repairs. `q` matches description, resolution and locker number/location.

    The X-Total-Count response header holds the matching row count before paging.
    """
    statement = visible_repairs(user).order_by(RepairRequest.id)
    if status is not None:
        statement = statement.where(RepairRequest.status == status)
    if q and q.strip():
        pattern = f"%{_literal_contains(q.strip())}%"
        statement = statement.join(Locker, RepairRequest.locker_id == Locker.id).where(
            or_(
                RepairRequest.description.ilike(pattern, escape="\\"),
                RepairRequest.resolution.ilike(pattern, escape="\\"),
                Locker.locker_number.ilike(pattern, escape="\\"),
                Locker.location.ilike(pattern, escape="\\"),
            )
        )
    set_total_count(db, response, statement)
    return list(db.scalars(statement.offset(offset).limit(limit)))


@router.get("/{repair_id}", response_model=RepairRead)
def read_repair(repair_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return get_repair(db, repair_id, user)


@router.post("/{repair_id}/assign", response_model=RepairRead)
def assign_repair(
    repair_id: int,
    payload: RepairAssign,
    user: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    repair = get_repair(db, repair_id, user)
    lock_locker(db, repair.locker_id)
    db.refresh(repair)
    previous = db.get(User, repair.technician_id) if repair.technician_id else None
    orphaned = (
        repair.status == RepairStatus.IN_PROGRESS
        and previous is not None
        and not previous.is_active
    )
    if repair.status not in (RepairStatus.OPEN, RepairStatus.ASSIGNED) and not orphaned:
        raise HTTPException(
            409,
            "Only open or assigned requests, or in-progress requests of a deactivated "
            "technician, can be assigned.",
        )
    technician = db.get(User, payload.technician_id)
    if not technician or technician.role != Role.TECHNICIAN or not technician.is_active:
        raise HTTPException(422, "Choose an active technician account.")
    before = _repair_snapshot(repair)
    repair.technician_id = technician.id
    repair.status = RepairStatus.ASSIGNED
    record_event(
        db,
        user,
        "repair.assigned",
        "repair",
        repair.id,
        before=before,
        after=_repair_snapshot(repair),
    )
    notify_user(
        db, technician.id, "Repair assigned", f"Repair request #{repair.id} is assigned to you."
    )
    notify_user(
        db,
        repair.reporter_id,
        "Repair assigned",
        f"Repair request #{repair.id} has been assigned to a technician.",
    )
    db.commit()
    db.refresh(repair)
    return repair


@router.patch("/{repair_id}/status", response_model=RepairRead)
def transition_repair(
    repair_id: int,
    payload: RepairTransition,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    repair = get_repair(db, repair_id, user)
    locker = lock_locker(db, repair.locker_id)
    db.refresh(repair)
    # Recheck ownership after waiting on a concurrent reassignment.
    if user.role == Role.TECHNICIAN and repair.technician_id != user.id:
        raise HTTPException(404, "Repair request not found.")
    if user.role == Role.STUDENT:
        raise HTTPException(403, "Students cannot change repair status.")
    allowed = {
        RepairStatus.OPEN: {RepairStatus.CANCELLED},
        RepairStatus.ASSIGNED: {RepairStatus.IN_PROGRESS, RepairStatus.CANCELLED},
        RepairStatus.IN_PROGRESS: {RepairStatus.RESOLVED, RepairStatus.CANCELLED},
    }
    if payload.status not in allowed.get(repair.status, set()):
        raise HTTPException(409, "Invalid repair status transition.")
    if payload.status == RepairStatus.CANCELLED and user.role != Role.ADMIN:
        raise HTTPException(403, "Only administrators may cancel requests.")
    before = _repair_snapshot(repair)
    if payload.status in (RepairStatus.RESOLVED, RepairStatus.CANCELLED):
        if not payload.resolution or not payload.resolution.strip():
            raise HTTPException(422, "A repair outcome or cancellation reason is required.")
        repair.resolution = payload.resolution.strip()
        repair.closed_at = datetime.now(timezone.utc)
        _release_locker(db, locker)
    repair.status = payload.status
    record_event(
        db,
        user,
        "repair.status_changed",
        "repair",
        repair.id,
        before=before,
        after=_repair_snapshot(repair),
    )
    if repair.reporter_id != user.id:
        notify_user(
            db,
            repair.reporter_id,
            "Repair status changed",
            f"Repair request #{repair.id} is now {payload.status.value}.",
        )
    db.commit()
    db.refresh(repair)
    return repair


def _own_repair_for_update(db, repair_id, user):
    if user.role != Role.STUDENT:
        raise HTTPException(403, "Student access required.")
    repair = get_repair(db, repair_id, user)
    locker = lock_locker(db, repair.locker_id)
    db.refresh(repair)
    return repair, locker


@router.post("/{repair_id}/cancel", response_model=RepairRead)
def cancel_own_repair(
    repair_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    """Let the reporter withdraw a request until work on it starts."""
    repair, locker = _own_repair_for_update(db, repair_id, user)
    if repair.status not in (RepairStatus.OPEN, RepairStatus.ASSIGNED):
        raise HTTPException(409, "Only a request that is not yet in progress can be cancelled.")
    before = _repair_snapshot(repair)
    repair.status = RepairStatus.CANCELLED
    repair.resolution = "Cancelled by the student."
    repair.closed_at = datetime.now(timezone.utc)
    _release_locker(db, locker)
    record_event(
        db,
        user,
        "repair.cancelled_by_student",
        "repair",
        repair.id,
        before=before,
        after=_repair_snapshot(repair),
    )
    if repair.technician_id:
        notify_user(
            db,
            repair.technician_id,
            "Repair request cancelled",
            f"Repair request #{repair.id} was cancelled by the student.",
        )
    notify_admins(
        db,
        "Repair request cancelled",
        f"Repair request #{repair.id} was cancelled by the student.",
        user.id,
    )
    db.commit()
    db.refresh(repair)
    return repair


@router.post("/{repair_id}/feedback", response_model=RepairRead)
def give_repair_feedback(
    repair_id: int,
    payload: RepairFeedback,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    """Accept a finished repair, or return it to work while the feedback period lasts."""
    repair, locker = _own_repair_for_update(db, repair_id, user)
    now = datetime.now(timezone.utc)
    deadline = repair.feedback_until
    if deadline is None or deadline <= now:
        raise HTTPException(409, "This repair is not waiting for your answer.")
    before = _repair_snapshot(repair)
    if payload.fixed:
        repair.confirmed_at = now
        action = "repair.confirmed"
    else:
        _require_own_locker(db, user, locker)
        _require_no_active_repair(db, locker)
        technician = db.get(User, repair.technician_id) if repair.technician_id else None
        if technician and technician.is_active and technician.role == Role.TECHNICIAN:
            repair.status = RepairStatus.ASSIGNED
            notify_user(
                db,
                technician.id,
                "Repair request reopened",
                f"Repair request #{repair.id} was reopened: the problem remains.",
            )
        else:
            repair.status = RepairStatus.OPEN
            repair.technician_id = None
        repair.reopen_comment = payload.comment
        repair.resolution = None
        repair.closed_at = None
        if locker.status != LockerStatus.OUT_OF_SERVICE:
            locker.status = LockerStatus.MAINTENANCE
        notify_admins(
            db,
            "Repair request reopened",
            f"Repair request #{repair.id} was reopened: the problem remains.",
            user.id,
        )
        action = "repair.reopened"
    record_event(
        db,
        user,
        action,
        "repair",
        repair.id,
        before=before,
        after=_repair_snapshot(repair),
    )
    if not payload.fixed and repair.status == RepairStatus.OPEN:
        _auto_assign(db, repair, user)
    _commit_or_conflict(db, "An active repair request already exists.")
    db.refresh(repair)
    return repair
