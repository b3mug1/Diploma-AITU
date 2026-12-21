"""Locker assignment, transfer and termination endpoints."""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.common import (
    _commit_or_conflict,
    _flush_or_conflict,
    _has_open_repair,
    _literal_contains,
    _lockers_with_open_repair,
    set_total_count,
)
from app.api.schemas import (
    AssignmentBulkEnd,
    AssignmentCreate,
    AssignmentRead,
    AssignmentTransfer,
)
from app.core.security import admin_user, current_user
from app.db.database import get_db
from app.db.models import (
    Assignment,
    Locker,
    LockerStatus,
    Role,
    Student,
    User,
    locker_capacity,
)
from app.services.activity import notify_student, notify_students, record_event

router = APIRouter()


def _end_assignments(
    db: Session,
    assignment_ids: list[int] | None,
    actor: User,
    *,
    bulk: bool = False,
) -> list[Assignment]:
    statement = select(Assignment).order_by(Assignment.id)
    if assignment_ids is None:
        statement = statement.where(Assignment.ended_at.is_(None))
    else:
        statement = statement.where(Assignment.id.in_(assignment_ids))
    assignments = list(db.scalars(statement))

    if assignment_ids is not None and len(assignments) != len(assignment_ids):
        if len(assignment_ids) == 1:
            raise HTTPException(404, "Assignment not found.")
        raise HTTPException(404, "One or more assignments were not found.")
    if not assignments:
        return []

    locker_ids = sorted({assignment.locker_id for assignment in assignments})
    lockers = list(
        db.scalars(
            select(Locker)
            .where(Locker.id.in_(locker_ids))
            .order_by(Locker.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    )
    lockers_by_id = {locker.id: locker for locker in lockers}
    if len(lockers_by_id) != len(locker_ids):
        raise HTTPException(404, "Locker not found.")
    # Reload in one query: another request may have ended some while we waited for the locks.
    reload = (
        select(Assignment)
        .where(Assignment.id.in_([assignment.id for assignment in assignments]))
        .execution_options(populate_existing=True)
    )
    db.scalars(reload).all()
    for assignment in assignments:
        if assignment.ended_at is not None:
            raise HTTPException(409, f"Assignment {assignment.id} has already ended.")

    ended_at = datetime.now(UTC)
    for assignment in assignments:
        before = {
            "student_id": assignment.student_id,
            "locker_id": assignment.locker_id,
            "started_at": assignment.started_at.isoformat(),
            "ended_at": None,
        }
        assignment.ended_at = ended_at
        after = {**before, "ended_at": ended_at.isoformat()}
        record_event(
            db,
            actor,
            "assignment.ended",
            "assignment",
            assignment.id,
            before=before,
            after=after,
        )

    notify_students(
        db,
        [
            (
                assignment.student_id,
                f"Your assignment to locker {lockers_by_id[assignment.locker_id].locker_number} "
                "has ended.",
            )
            for assignment in assignments
        ],
        "Locker assignment ended",
    )
    _flush_or_conflict(db, "The assignments could not be ended due to a data conflict.")
    remaining = dict(
        db.execute(
            select(Assignment.locker_id, func.count(Assignment.id))
            .where(Assignment.locker_id.in_(locker_ids), Assignment.ended_at.is_(None))
            .group_by(Assignment.locker_id)
        ).all()
    )
    under_repair = _lockers_with_open_repair(db, locker_ids)
    for locker in lockers:
        locker.status = (
            LockerStatus.MAINTENANCE
            if locker.id in under_repair
            else (
                LockerStatus.OCCUPIED
                if remaining.get(locker.id, 0) >= locker_capacity(locker.locker_type)
                else LockerStatus.AVAILABLE
            )
        )

    if bulk:
        record_event(
            db,
            actor,
            "assignment.bulk_ended",
            "assignment_batch",
            assignments[0].id,
            before={"assignment_ids": [assignment.id for assignment in assignments]},
            after={
                "assignment_ids": [assignment.id for assignment in assignments],
                "ended_at": ended_at.isoformat(),
            },
        )
    _commit_or_conflict(db, "The assignments could not be ended due to a data conflict.")
    db.scalars(reload).all()
    return assignments


def place_student(db: Session, actor: User, student: Student, locker: Locker) -> Assignment:
    """Assign one student to a locker already locked by the caller; nothing is committed."""
    if locker.status != LockerStatus.AVAILABLE or _has_open_repair(db, locker.id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Locker is not available.")

    active_count = (
        db.scalar(
            select(func.count(Assignment.id)).where(
                Assignment.locker_id == locker.id,
                Assignment.ended_at.is_(None),
            )
        )
        or 0
    )
    if active_count >= locker_capacity(locker.locker_type):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Locker has no remaining student capacity.",
        )
    existing_student_assignment = db.scalar(
        select(Assignment.id).where(
            Assignment.locker_id == locker.id,
            Assignment.student_id == student.id,
            Assignment.ended_at.is_(None),
        )
    )
    if existing_student_assignment is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student already has an active assignment to this locker.",
        )

    assignment = Assignment(student_id=student.id, locker_id=locker.id)
    locker.status = (
        LockerStatus.OCCUPIED
        if active_count + 1 >= locker_capacity(locker.locker_type)
        else LockerStatus.AVAILABLE
    )
    db.add(assignment)
    _flush_or_conflict(db, "Locker availability changed; refresh the registry and try again.")
    record_event(
        db,
        actor,
        "assignment.created",
        "assignment",
        assignment.id,
        after={
            "student_id": assignment.student_id,
            "locker_id": assignment.locker_id,
            "started_at": assignment.started_at.isoformat(),
            "ended_at": None,
        },
    )
    notify_student(
        db,
        student.id,
        "Locker assigned",
        f"Locker {locker.locker_number} has been assigned to you.",
    )
    return assignment


@router.post(
    "/assignments",
    response_model=AssignmentRead,
    status_code=status.HTTP_201_CREATED,
    tags=["assignments"],
)
def create_assignment(
    payload: AssignmentCreate, admin: User = Depends(admin_user), db: Session = Depends(get_db)
) -> Assignment:
    student = db.get(Student, payload.student_id)
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")

    locker = db.scalar(
        select(Locker)
        .where(Locker.id == payload.locker_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if locker is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Locker not found.")
    assignment = place_student(db, admin, student, locker)
    _commit_or_conflict(db, "Locker availability changed; refresh the registry and try again.")
    db.refresh(assignment)
    return assignment


@router.get(
    "/assignments",
    summary="List assignments with filters",
    response_model=list[AssignmentRead],
    tags=["assignments"],
)
def list_assignments(
    response: Response,
    active_only: bool = Query(default=True),
    student_id: int | None = Query(default=None, gt=0),
    locker_id: int | None = Query(default=None, gt=0),
    q: str | None = Query(default=None, max_length=100),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> list[Assignment]:
    """List assignments. `q` matches student code/name and locker number/location.

    The X-Total-Count response header holds the matching row count before paging.
    """
    statement = select(Assignment).order_by(Assignment.id)
    if user.role == Role.STUDENT:
        statement = statement.where(Assignment.student_id == user.student_id)
    elif user.role != Role.ADMIN:
        raise HTTPException(403, "Assignment access denied.")
    if student_id is not None:
        statement = statement.where(Assignment.student_id == student_id)
    if locker_id is not None:
        statement = statement.where(Assignment.locker_id == locker_id)
    if active_only:
        statement = statement.where(Assignment.ended_at.is_(None))
    if q and q.strip():
        pattern = f"%{_literal_contains(q.strip())}%"
        statement = (
            statement.join(Student, Assignment.student_id == Student.id)
            .join(Locker, Assignment.locker_id == Locker.id)
            .where(
                or_(
                    Student.student_code.ilike(pattern, escape="\\"),
                    Student.full_name.ilike(pattern, escape="\\"),
                    Locker.locker_number.ilike(pattern, escape="\\"),
                    Locker.location.ilike(pattern, escape="\\"),
                )
            )
        )
    set_total_count(db, response, statement)
    return list(db.scalars(statement.offset(offset).limit(limit)))


@router.post(
    "/assignments/{assignment_id}/end",
    response_model=AssignmentRead,
    tags=["assignments"],
)
def end_assignment(
    assignment_id: int, admin: User = Depends(admin_user), db: Session = Depends(get_db)
) -> Assignment:
    return _end_assignments(db, [assignment_id], admin)[0]


@router.post(
    "/assignments/{assignment_id}/transfer",
    response_model=AssignmentRead,
    tags=["assignments"],
)
def transfer_assignment(
    assignment_id: int,
    payload: AssignmentTransfer,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
) -> Assignment:
    assignment = db.get(Assignment, assignment_id)
    if assignment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")
    if payload.target_locker_id == assignment.locker_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Target locker must be different from the current locker.",
        )

    # Lock both lockers in deterministic ascending ID order to avoid deadlocks.
    lock_ids = sorted((assignment.locker_id, payload.target_locker_id))
    locked_rows = list(
        db.scalars(
            select(Locker)
            .where(Locker.id.in_(lock_ids))
            .order_by(Locker.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    )
    lockers_by_id = {locker.id: locker for locker in locked_rows}
    source_locker = lockers_by_id.get(assignment.locker_id)
    target_locker = lockers_by_id.get(payload.target_locker_id)
    if target_locker is None or source_locker is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Target locker not found."
        )

    db.refresh(assignment)
    if assignment.ended_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Assignment has already ended."
        )
    if target_locker.status != LockerStatus.AVAILABLE or _has_open_repair(db, target_locker.id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Target locker is not available."
        )

    target_active_count = (
        db.scalar(
            select(func.count(Assignment.id)).where(
                Assignment.locker_id == target_locker.id,
                Assignment.ended_at.is_(None),
            )
        )
        or 0
    )
    if target_active_count >= locker_capacity(target_locker.locker_type):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Target locker has no remaining student capacity.",
        )
    existing_target_assignment = db.scalar(
        select(Assignment.id).where(
            Assignment.locker_id == target_locker.id,
            Assignment.student_id == assignment.student_id,
            Assignment.ended_at.is_(None),
        )
    )
    if existing_target_assignment is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student already has an active assignment to the target locker.",
        )

    assignment.ended_at = datetime.now(UTC)
    remaining_source_assignments = (
        db.scalar(
            select(func.count(Assignment.id)).where(
                Assignment.locker_id == source_locker.id,
                Assignment.ended_at.is_(None),
                Assignment.id != assignment.id,
            )
        )
        or 0
    )
    source_locker.status = (
        LockerStatus.MAINTENANCE
        if _has_open_repair(db, source_locker.id)
        else (
            LockerStatus.OCCUPIED
            if remaining_source_assignments >= locker_capacity(source_locker.locker_type)
            else LockerStatus.AVAILABLE
        )
    )

    new_assignment = Assignment(student_id=assignment.student_id, locker_id=target_locker.id)
    target_locker.status = (
        LockerStatus.OCCUPIED
        if target_active_count + 1 >= locker_capacity(target_locker.locker_type)
        else LockerStatus.AVAILABLE
    )
    db.add(new_assignment)
    _flush_or_conflict(db, "Locker availability changed; refresh the registry and try again.")
    record_event(
        db,
        admin,
        "assignment.transferred",
        "assignment",
        new_assignment.id,
        before={
            "assignment_id": assignment.id,
            "locker_id": source_locker.id,
            "locker_number": source_locker.locker_number,
        },
        after={
            "assignment_id": new_assignment.id,
            "locker_id": target_locker.id,
            "locker_number": target_locker.locker_number,
        },
    )
    notify_student(
        db,
        assignment.student_id,
        "Locker transferred",
        (
            f"Your assignment was transferred from locker {source_locker.locker_number} "
            f"to locker {target_locker.locker_number}."
        ),
    )
    _commit_or_conflict(db, "The assignment could not be transferred due to a data conflict.")
    db.refresh(new_assignment)
    return new_assignment


@router.post(
    "/assignments/end-bulk",
    summary="End multiple active assignments",
    response_model=list[AssignmentRead],
    tags=["assignments"],
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Administrator access required"},
        404: {"description": "An assignment was not found"},
        409: {"description": "An assignment has already ended"},
    },
)
def end_assignments_bulk(
    payload: AssignmentBulkEnd,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
) -> list[Assignment]:
    return _end_assignments(
        db,
        payload.assignment_ids,
        admin,
        bulk=True,
    )
