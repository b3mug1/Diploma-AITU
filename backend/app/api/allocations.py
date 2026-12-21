"""Priority allocation: the system proposes, an administrator confirms.

Order of priority: 1) students with a benefit category (orphans, disability, ...),
2) students whose GPA reaches the threshold, 3) active students, 4) everyone else.
Within a group the student added to the registry first comes first.
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.assignments import place_student
from app.api.common import _commit_or_conflict, _lockers_with_open_repair
from app.api.schemas import (
    AllocationConfirm,
    AllocationPreview,
    AllocationProposal,
    AssignmentRead,
)
from app.core.security import admin_user
from app.db.database import get_db
from app.db.models import Assignment, Locker, LockerStatus, Student, User, locker_capacity
from app.services.activity import record_event

router = APIRouter()

DEFAULT_GPA_THRESHOLD = 3.67
REASONS = {1: "benefit", 2: "gpa", 3: "activist", 4: "general"}


def priority_of(student: Student, gpa_threshold: float) -> int:
    if student.benefit_category:
        return 1
    if student.gpa is not None and student.gpa >= gpa_threshold:
        return 2
    if student.is_activist:
        return 3
    return 4


def _free_places(db: Session) -> list[Locker]:
    """Available lockers, one entry per free place, in registry order."""
    lockers = list(
        db.scalars(
            select(Locker).where(Locker.status == LockerStatus.AVAILABLE).order_by(Locker.id)
        )
    )
    if not lockers:
        return []
    ids = [locker.id for locker in lockers]
    under_repair = _lockers_with_open_repair(db, ids)
    active = dict(
        db.execute(
            select(Assignment.locker_id, func.count(Assignment.id))
            .where(Assignment.locker_id.in_(ids), Assignment.ended_at.is_(None))
            .group_by(Assignment.locker_id)
        ).all()
    )
    places = []
    for locker in lockers:
        if locker.id in under_repair:
            continue
        free = locker_capacity(locker.locker_type) - active.get(locker.id, 0)
        places.extend([locker] * max(free, 0))
    return places


def _waiting_students(db: Session, gpa_threshold: float) -> list[tuple[int, Student]]:
    """Students without an active locker, ordered by priority and then by registry date."""
    has_locker = select(Assignment.student_id).where(Assignment.ended_at.is_(None))
    students = db.scalars(select(Student).where(Student.id.not_in(has_locker)))
    ranked = [(priority_of(student, gpa_threshold), student) for student in students]
    ranked.sort(key=lambda item: (item[0], item[1].created_at, item[1].id))
    return ranked


@router.get(
    "/allocations/preview",
    response_model=AllocationPreview,
    tags=["allocations"],
    dependencies=[Depends(admin_user)],
)
def preview_allocation(
    gpa_threshold: float = Query(default=DEFAULT_GPA_THRESHOLD, ge=0, le=4),
    db: Session = Depends(get_db),
) -> AllocationPreview:
    """Propose one free place for each waiting student in priority order; changes nothing."""
    places = _free_places(db)
    waiting = _waiting_students(db, gpa_threshold)
    proposals = [
        AllocationProposal(
            student_id=student.id,
            student_code=student.student_code,
            full_name=student.full_name,
            priority=priority,
            reason=REASONS[priority],
            locker_id=locker.id,
            locker_number=locker.locker_number,
        )
        for (priority, student), locker in zip(waiting, places, strict=False)
    ]
    return AllocationPreview(
        gpa_threshold=gpa_threshold,
        free_places=len(places),
        waiting_students=len(waiting),
        unplaced_students=len(waiting) - len(proposals),
        proposals=proposals,
    )


@router.post(
    "/allocations/confirm",
    response_model=list[AssignmentRead],
    status_code=status.HTTP_201_CREATED,
    tags=["allocations"],
)
def confirm_allocation(
    payload: AllocationConfirm,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
) -> list[Assignment]:
    """Create the confirmed assignments in one transaction: all of them or none."""
    locker_ids = sorted({item.locker_id for item in payload.items})
    lockers = {
        locker.id: locker
        for locker in db.scalars(
            select(Locker)
            .where(Locker.id.in_(locker_ids))
            .order_by(Locker.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    }
    if len(lockers) != len(locker_ids):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Locker not found.")
    student_ids = [item.student_id for item in payload.items]
    students = {
        student.id: student
        for student in db.scalars(select(Student).where(Student.id.in_(student_ids)))
    }
    if len(students) != len(student_ids):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found.")
    if db.scalar(
        select(Assignment.id).where(
            Assignment.student_id.in_(student_ids), Assignment.ended_at.is_(None)
        )
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "A student in the list already has a locker; refresh the proposal.",
        )

    try:
        created = [
            place_student(db, admin, students[item.student_id], lockers[item.locker_id])
            for item in payload.items
        ]
    except HTTPException:
        db.rollback()
        raise
    record_event(
        db,
        admin,
        "allocation.confirmed",
        "assignment_batch",
        created[0].id,
        after={"assignment_ids": [assignment.id for assignment in created]},
    )
    _commit_or_conflict(db, "Locker availability changed; refresh the proposal and try again.")
    for assignment in created:
        db.refresh(assignment)
    return created
