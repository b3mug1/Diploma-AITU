"""CSV export endpoints for registries with formula injection protection."""

import csv
import io
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.security import admin_user
from app.db.database import get_db
from app.db.models import Assignment, Locker, Student

router = APIRouter()


def _sanitize_csv_value(value: str | None) -> str:
    """Sanitize a value to prevent CSV formula injection.

    Prefix formula markers and leading tab/carriage-return characters with a
    single quote to neutralize spreadsheet interpretation.
    """
    if value is None:
        return ""
    value = str(value)
    if value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


@router.get(
    "/students/export",
    summary="Export students as CSV",
    tags=["students"],
    response_class=Response,
    dependencies=[Depends(admin_user)],
    responses={
        200: {
            "description": "UTF-8 CSV export of students",
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
        },
        403: {"description": "Administrator access required"},
        401: {"description": "Authentication required"},
    },
)
def export_students(
    db: Session = Depends(get_db),
) -> Response:
    """Export all students as UTF-8 CSV (student_code, full_name)."""
    students = db.scalars(select(Student).order_by(Student.id)).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["student_code", "full_name"])
    for student in students:
        writer.writerow(
            [
                _sanitize_csv_value(student.student_code),
                _sanitize_csv_value(student.full_name),
            ]
        )

    csv_content = output.getvalue().encode("utf-8-sig")
    filename = f"students_export_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.csv"

    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/lockers/export",
    summary="Export lockers as CSV",
    tags=["lockers"],
    response_class=Response,
    dependencies=[Depends(admin_user)],
    responses={
        200: {
            "description": "UTF-8 CSV export of lockers",
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
        },
        403: {"description": "Administrator access required"},
        401: {"description": "Authentication required"},
    },
)
def export_lockers(
    db: Session = Depends(get_db),
) -> Response:
    """Export all lockers as UTF-8 CSV.

    Columns: locker_number, location, block, floor, locker_type, status
    """
    lockers = db.scalars(select(Locker).order_by(Locker.id)).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["locker_number", "location", "block", "floor", "locker_type", "status"])
    for locker in lockers:
        writer.writerow(
            [
                _sanitize_csv_value(locker.locker_number),
                _sanitize_csv_value(locker.location),
                _sanitize_csv_value(locker.block),
                _sanitize_csv_value(None if locker.floor is None else str(locker.floor)),
                _sanitize_csv_value(locker.locker_type),
                _sanitize_csv_value(locker.status.value),
            ]
        )

    csv_content = output.getvalue().encode("utf-8-sig")
    filename = f"lockers_export_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.csv"

    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/assignments/export",
    summary="Export assignments as CSV",
    tags=["assignments"],
    response_class=Response,
    dependencies=[Depends(admin_user)],
    responses={
        200: {
            "description": "UTF-8 CSV export of assignments",
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
        },
        403: {"description": "Administrator access required"},
        401: {"description": "Authentication required"},
    },
)
def export_assignments(
    active_only: bool = Query(default=True, description="Export only active assignments"),
    db: Session = Depends(get_db),
) -> Response:
    """Export assignments as UTF-8 CSV.

    Columns: assignment_id, student_code, full_name, locker_number, location, started_at, ended_at
    """
    statement = (
        select(Assignment)
        .options(selectinload(Assignment.student), selectinload(Assignment.locker))
        .order_by(Assignment.id)
    )
    if active_only:
        statement = statement.where(Assignment.ended_at.is_(None))

    assignments = db.scalars(statement).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "assignment_id",
            "student_code",
            "full_name",
            "locker_number",
            "location",
            "started_at",
            "ended_at",
        ]
    )

    for assignment in assignments:
        student = assignment.student
        locker = assignment.locker
        writer.writerow(
            [
                _sanitize_csv_value(str(assignment.id)),
                _sanitize_csv_value(student.student_code),
                _sanitize_csv_value(student.full_name),
                _sanitize_csv_value(locker.locker_number),
                _sanitize_csv_value(locker.location),
                _sanitize_csv_value(
                    assignment.started_at.isoformat() if assignment.started_at else ""
                ),
                _sanitize_csv_value(assignment.ended_at.isoformat() if assignment.ended_at else ""),
            ]
        )

    csv_content = output.getvalue().encode("utf-8-sig")
    filename = f"assignments_export_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.csv"

    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
