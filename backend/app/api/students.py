"""Student registry endpoints."""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.common import _commit_or_conflict, _flush_or_conflict, _literal_contains
from app.api.registry import _update_registry
from app.api.schemas import StudentCreate, StudentRead, StudentUpdate
from app.core.security import admin_user
from app.db.database import get_db
from app.db.models import Student, User
from app.services.audit import record_change

router = APIRouter()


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


@router.patch("/students/{student_id}", response_model=StudentRead, tags=["students"])
def update_student(
    student_id: int,
    payload: StudentUpdate,
    db: Session = Depends(get_db),
    actor: User = Depends(admin_user),
):
    """Edit registry fields in place, retaining account links and all assignments."""
    return _update_registry(db, Student, student_id, payload, actor)
