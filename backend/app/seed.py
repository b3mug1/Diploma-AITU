"""Idempotent synthetic demo data seeder for local development and demos."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.db.models import (
    Assignment,
    Locker,
    LockerBlock,
    LockerStatus,
    LockerType,
    RepairRequest,
    RepairStatus,
    Role,
    Student,
    User,
    locker_capacity,
)

DEMO_STUDENTS = (
    ("SYN-001", "Synthetic Student One"),
    ("SYN-002", "Synthetic Student Two"),
    ("SYN-003", "Synthetic Student Three"),
    ("SYN-004", "Synthetic Student Four"),
    ("SYN-005", "Synthetic Student Five"),
    ("SYN-006", "Synthetic Student Six"),
)

DEMO_LOCKERS = (
    (
        "SYN-C1-101",
        "Block C1, Floor 1",
        LockerBlock.C1.value,
        1,
        LockerType.SMALL_SINGLE_KEY.value,
    ),
    (
        "SYN-C1-102",
        "Block C1, Floor 1",
        LockerBlock.C1.value,
        1,
        LockerType.LARGE_SINGLE_PIN.value,
    ),
    (
        "SYN-C1-103",
        "Block C1, Floor 1",
        LockerBlock.C1.value,
        1,
        LockerType.SMALL_SINGLE_KEY.value,
    ),
    (
        "SYN-C2-201",
        "Block C2, Floor 2",
        LockerBlock.C2.value,
        2,
        LockerType.MEDIUM_SHARED_KEY.value,
    ),
    (
        "SYN-C2-202",
        "Block C2, Floor 2",
        LockerBlock.C2.value,
        2,
        LockerType.MEDIUM_SHARED_PIN.value,
    ),
    (
        "SYN-C3-301",
        "Block C3, Floor 3",
        LockerBlock.C3.value,
        3,
        LockerType.SMALL_SINGLE_KEY.value,
    ),
    (
        "SYN-C3-302",
        "Block C3, Floor 3",
        LockerBlock.C3.value,
        3,
        LockerType.LARGE_SINGLE_PIN.value,
    ),
    (
        "SYN-C3-303",
        "Block C3, Floor 3",
        LockerBlock.C3.value,
        3,
        LockerType.SMALL_SINGLE_KEY.value,
    ),
)


def _ensure_students(db: Session) -> tuple[dict[str, Student], int]:
    existing = {
        s.student_code: s
        for s in db.scalars(
            select(Student).where(Student.student_code.in_([c for c, _ in DEMO_STUDENTS]))
        )
    }
    created = 0
    for code, full_name in DEMO_STUDENTS:
        if code not in existing:
            student = Student(student_code=code, full_name=full_name)
            db.add(student)
            existing[code] = student
            created += 1
    db.flush()
    return existing, created


def _ensure_lockers(db: Session) -> tuple[dict[str, Locker], int]:
    existing = {
        lk.locker_number: lk
        for lk in db.scalars(
            select(Locker).where(Locker.locker_number.in_([n for n, *_ in DEMO_LOCKERS]))
        )
    }
    created = 0
    for number, location, block, floor, locker_type in DEMO_LOCKERS:
        if number not in existing:
            locker = Locker(
                locker_number=number,
                location=location,
                block=block,
                floor=floor,
                locker_type=locker_type,
                status=LockerStatus.AVAILABLE,
            )
            db.add(locker)
            existing[number] = locker
            created += 1
    db.flush()
    return existing, created


def _sync_locker_status(db: Session, locker: Locker) -> None:
    has_open_repair = (
        db.scalar(
            select(RepairRequest.id).where(
                RepairRequest.locker_id == locker.id,
                RepairRequest.status.in_(
                    [RepairStatus.OPEN, RepairStatus.ASSIGNED, RepairStatus.IN_PROGRESS]
                ),
            )
        )
        is not None
    )
    if has_open_repair:
        locker.status = LockerStatus.MAINTENANCE
        return
    active_count = (
        db.scalar(
            select(func.count(Assignment.id)).where(
                Assignment.locker_id == locker.id, Assignment.ended_at.is_(None)
            )
        )
        or 0
    )
    locker.status = (
        LockerStatus.OCCUPIED
        if active_count >= locker_capacity(locker.locker_type)
        else LockerStatus.AVAILABLE
    )


def seed_demo_data(db: Session) -> dict[str, int]:
    """Insert synthetic demo records idempotently and return created counts."""
    students, students_created = _ensure_students(db)
    lockers, lockers_created = _ensure_lockers(db)

    assignments_created = 0
    active_pairs = (
        ("SYN-001", "SYN-C1-101"),
        ("SYN-002", "SYN-C2-201"),
        ("SYN-003", "SYN-C1-102"),
    )
    for code, number in active_pairs:
        student = students[code]
        locker = lockers[number]
        exists = db.scalar(
            select(Assignment.id).where(
                Assignment.student_id == student.id,
                Assignment.locker_id == locker.id,
                Assignment.ended_at.is_(None),
            )
        )
        if exists is None:
            db.add(Assignment(student_id=student.id, locker_id=locker.id))
            assignments_created += 1
            db.flush()
        _sync_locker_status(db, locker)

    ended_student = students["SYN-004"]
    ended_locker = lockers["SYN-C3-301"]
    has_ended = db.scalar(
        select(Assignment.id).where(
            Assignment.student_id == ended_student.id,
            Assignment.locker_id == ended_locker.id,
            Assignment.ended_at.is_not(None),
        )
    )
    if has_ended is None:
        now = datetime.now(UTC)
        db.add(
            Assignment(
                student_id=ended_student.id,
                locker_id=ended_locker.id,
                started_at=now - timedelta(days=30),
                ended_at=now - timedelta(days=2),
            )
        )
        assignments_created += 1

    repairs_created = 0
    admin = db.scalar(
        select(User).where(User.role == Role.ADMIN, User.is_active.is_(True)).order_by(User.id)
    )
    if admin is not None:
        repair_locker = lockers["SYN-C3-302"]
        open_repair = db.scalar(
            select(RepairRequest.id).where(
                RepairRequest.locker_id == repair_locker.id,
                RepairRequest.status.in_(
                    [RepairStatus.OPEN, RepairStatus.ASSIGNED, RepairStatus.IN_PROGRESS]
                ),
            )
        )
        if open_repair is None:
            db.add(
                RepairRequest(
                    locker_id=repair_locker.id,
                    reporter_id=admin.id,
                    description="Synthetic demo fault: latch alignment check required.",
                    status=RepairStatus.OPEN,
                )
            )
            repairs_created += 1
            db.flush()
        _sync_locker_status(db, repair_locker)

    db.commit()
    return {
        "students": students_created,
        "lockers": lockers_created,
        "assignments": assignments_created,
        "repairs": repairs_created,
    }


def main() -> None:
    with SessionLocal() as db:
        counts = seed_demo_data(db)
    print(
        f"Seeded synthetic demo data: "
        f"{counts['students']} students, {counts['lockers']} lockers, "
        f"{counts['assignments']} assignments, {counts['repairs']} repairs."
    )


if __name__ == "__main__":
    main()
