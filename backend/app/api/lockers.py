"""Locker registry endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.common import (
    _commit_or_conflict,
    _flush_or_conflict,
    _has_open_repair,
    _literal_contains,
)
from app.api.registry import _update_registry
from app.api.schemas import LockerCreate, LockerRead, LockerStatusUpdate, LockerUpdate
from app.core.security import admin_user, current_user
from app.db.database import get_db
from app.db.models import (
    Assignment,
    Locker,
    LockerStatus,
    RepairRequest,
    Role,
    User,
    locker_capacity,
)
from app.services.activity import notify_admins
from app.services.audit import record_change, snapshot

router = APIRouter()


@router.post(
    "/lockers",
    response_model=LockerRead,
    status_code=status.HTTP_201_CREATED,
    tags=["lockers"],
)
def create_locker(
    payload: LockerCreate, admin: User = Depends(admin_user), db: Session = Depends(get_db)
) -> Locker:
    locker = Locker(**payload.model_dump())
    db.add(locker)
    _flush_or_conflict(db, "A locker with this number already exists.")
    record_change(db, admin, locker, "create")
    _commit_or_conflict(db, "A locker with this number already exists.")
    db.refresh(locker)
    return locker


@router.get(
    "/lockers",
    summary="List and filter lockers",
    response_model=list[LockerRead],
    tags=["lockers"],
    dependencies=[Depends(admin_user)],
)
def list_lockers(
    locker_status: LockerStatus | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None, max_length=200),
    location: str | None = Query(default=None, max_length=200),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
) -> list[Locker]:
    statement = select(Locker).order_by(Locker.id)
    if locker_status is not None:
        statement = statement.where(Locker.status == locker_status)
    if q:
        search = f"%{_literal_contains(q)}%"
        statement = statement.where(
            or_(
                Locker.locker_number.ilike(search, escape="\\"),
                Locker.location.ilike(search, escape="\\"),
            )
        )
    if location:
        statement = statement.where(Locker.location == location)
    return list(db.scalars(statement.offset(offset).limit(limit)))


@router.get("/lockers/{locker_id}", response_model=LockerRead, tags=["lockers"])
def read_locker(
    locker_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> Locker:
    """Return a locker only to administrators or users linked to its workflow."""
    locker = db.get(Locker, locker_id)
    if locker is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Locker not found.")

    if user.role == Role.ADMIN:
        return locker

    if user.role == Role.STUDENT:
        student_assignment = db.scalar(
            select(Assignment.id).where(
                Assignment.student_id == user.student_id,
                Assignment.locker_id == locker_id,
            )
        )
        own_repair = db.scalar(
            select(RepairRequest.id).where(
                RepairRequest.reporter_id == user.id,
                RepairRequest.locker_id == locker_id,
            )
        )
        if student_assignment is not None or own_repair is not None:
            return locker

    if user.role == Role.TECHNICIAN:
        assigned_repair = db.scalar(
            select(RepairRequest.id).where(
                RepairRequest.technician_id == user.id,
                RepairRequest.locker_id == locker_id,
            )
        )
        if assigned_repair is not None:
            return locker

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Locker not found.")


@router.patch(
    "/lockers/{locker_id}/status",
    response_model=LockerRead,
    tags=["lockers"],
)
def update_locker_status(
    locker_id: int,
    payload: LockerStatusUpdate,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
) -> Locker:
    locker = db.scalar(
        select(Locker)
        .where(Locker.id == locker_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if locker is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Locker not found.")
    active_assignments = (
        db.scalar(
            select(func.count(Assignment.id)).where(
                Assignment.locker_id == locker_id, Assignment.ended_at.is_(None)
            )
        )
        or 0
    )
    expected_status = (
        LockerStatus.OCCUPIED
        if active_assignments >= locker_capacity(locker.locker_type)
        else LockerStatus.AVAILABLE
    )
    if active_assignments and payload.status != expected_status:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="End the active assignment before changing this locker to a non-occupied status.",
        )
    if not active_assignments and payload.status == LockerStatus.OCCUPIED:
        raise HTTPException(409, "Create an assignment to occupy a locker.")
    if payload.status == LockerStatus.AVAILABLE and _has_open_repair(db, locker.id):
        raise HTTPException(409, "Close the active repair before making the locker available.")
    if locker.status != payload.status:
        before = snapshot(locker)
        locker.status = payload.status
        record_change(db, admin, locker, "status_update", before)
        if payload.status in (LockerStatus.MAINTENANCE, LockerStatus.OUT_OF_SERVICE):
            notify_admins(
                db,
                "Locker status changed",
                f"Locker {locker.locker_number} is now {payload.status.value}.",
                admin.id,
            )
    _commit_or_conflict(db, "The locker status could not be updated due to a data conflict.")
    db.refresh(locker)
    return locker


@router.patch("/lockers/{locker_id}", response_model=LockerRead, tags=["lockers"])
def update_locker(
    locker_id: int,
    payload: LockerUpdate,
    db: Session = Depends(get_db),
    actor: User = Depends(admin_user),
):
    """Edit locker details without invalidating its active student assignments."""
    changes = payload.model_dump(exclude_unset=True)
    if {"block", "floor", "locker_type"} & changes.keys():
        locker = db.scalar(
            select(Locker)
            .where(Locker.id == locker_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if locker is None:
            raise HTTPException(404, "Registry record not found.")
        values = {
            "block": locker.block,
            "floor": locker.floor,
            "locker_type": locker.locker_type,
        }
        values.update({key: value for key, value in changes.items() if key in values})
        if any(value is not None for value in values.values()) and any(
            value is None for value in values.values()
        ):
            raise HTTPException(
                422, "Block, floor, and locker type must be provided or cleared together."
            )
        active_count = (
            db.scalar(
                select(func.count(Assignment.id)).where(
                    Assignment.locker_id == locker_id, Assignment.ended_at.is_(None)
                )
            )
            or 0
        )
        if active_count > locker_capacity(values["locker_type"]):
            raise HTTPException(
                409, "Locker type cannot be changed below its current number of assignments."
            )
    return _update_registry(db, Locker, locker_id, payload, actor)
