"""Initial API endpoints for the student/locker registry and assignments."""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.schemas import (
    AssignmentBulkEnd,
    AssignmentCreate,
    AssignmentRead,
    AssignmentTransfer,
    LockerCreate,
    LockerRead,
    LockerStatusUpdate,
    LockerUpdate,
    StudentCreate,
    StudentRead,
    StudentUpdate,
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
    Student,
    User,
    locker_capacity,
)
from app.services.activity import notify_admins, notify_student, record_event
from app.services.audit import record_change, snapshot

router = APIRouter()


def _commit_or_conflict(db: Session, detail: str) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail) from exc


def _flush_or_conflict(db: Session, detail: str) -> None:
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail) from exc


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
    for assignment in assignments:
        db.refresh(assignment)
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
        notify_student(
            db,
            assignment.student_id,
            "Locker assignment ended",
            f"Your assignment to locker {lockers_by_id[assignment.locker_id].locker_number} has ended.",
        )

    _flush_or_conflict(db, "The assignments could not be ended due to a data conflict.")
    for locker in lockers:
        remaining_assignments = (
            db.scalar(
                select(func.count(Assignment.id)).where(
                    Assignment.locker_id == locker.id,
                    Assignment.ended_at.is_(None),
                )
            )
            or 0
        )
        locker.status = (
            LockerStatus.MAINTENANCE
            if _has_open_repair(db, locker.id)
            else (
                LockerStatus.OCCUPIED
                if remaining_assignments >= locker_capacity(locker.locker_type)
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
    for assignment in assignments:
        db.refresh(assignment)
    return assignments


@router.get("/health", tags=["health"])
def health() -> dict[str, str]:
    """Report that the API process is responding."""
    return {"status": "ok"}


@router.post(
    "/students",
    response_model=StudentRead,
    status_code=status.HTTP_201_CREATED,
    tags=["students"],
)
def create_student(
    payload: StudentCreate, admin: User = Depends(admin_user), db: Session = Depends(get_db)
) -> Student:
    student = Student(**payload.model_dump())
    db.add(student)
    _flush_or_conflict(db, "A student with this code already exists.")
    record_change(db, admin, student, "create")
    _commit_or_conflict(db, "A student with this code already exists.")
    db.refresh(student)
    return student


def _literal_contains(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get(
    "/students",
    summary="List and search students",
    response_model=list[StudentRead],
    tags=["students"],
    dependencies=[Depends(admin_user)],
)
def list_students(
    q: str | None = Query(default=None, max_length=200),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
) -> list[Student]:
    statement = select(Student).order_by(Student.id)
    if q:
        search = f"%{_literal_contains(q)}%"
        statement = statement.where(
            or_(
                Student.student_code.ilike(search, escape="\\"),
                Student.full_name.ilike(search, escape="\\"),
            )
        )
    return list(db.scalars(statement.offset(offset).limit(limit)))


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
        admin,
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
    active_only: bool = Query(default=True),
    student_id: int | None = Query(default=None, gt=0),
    locker_id: int | None = Query(default=None, gt=0),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> list[Assignment]:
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


def _has_open_repair(db, locker_id):
    return (
        db.scalar(
            select(RepairRequest.id).where(
                RepairRequest.locker_id == locker_id,
                RepairRequest.status.in_(
                    [RepairStatus.OPEN, RepairStatus.ASSIGNED, RepairStatus.IN_PROGRESS]
                ),
            )
        )
        is not None
    )


@router.get("/health/ready", tags=["health"])
def readiness(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(503, "Database unavailable.") from None
    return {"status": "ready"}


def _update_registry(db, model, record_id, payload, actor):
    record = db.scalar(
        select(model)
        .where(model.id == record_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if record is None:
        raise HTTPException(404, "Registry record not found.")
    before = snapshot(record)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(record, field, value)
    if before != snapshot(record):
        record_change(db, actor, record, "update", before)
    _commit_or_conflict(db, "This registry identifier already exists.")
    db.refresh(record)
    return record


@router.patch("/students/{student_id}", response_model=StudentRead, tags=["students"])
def update_student(
    student_id: int,
    payload: StudentUpdate,
    db: Session = Depends(get_db),
    actor: User = Depends(admin_user),
):
    """Edit registry fields in place, retaining account links and all assignments."""
    return _update_registry(db, Student, student_id, payload, actor)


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
