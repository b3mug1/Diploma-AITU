"""The signed-in student's own registry record."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.common import _lock_for_update
from app.api.schemas import CorrectionRequest, ProfileRead
from app.core.security import current_user
from app.db.database import get_db
from app.db.models import AuditEvent, Role, Student, User
from app.services.activity import notify_admins, record_event

router = APIRouter(prefix="/profile", tags=["profile"])
CORRECTION_ACTION = "student.correction_requested"
# Every request notifies all administrators, so repeated clicks must not flood them.
CORRECTION_INTERVAL = timedelta(minutes=10)


def student_user(user: User = Depends(current_user)) -> User:
    if user.role != Role.STUDENT:
        raise HTTPException(403, "Student access required.")
    return user


@router.get("", response_model=ProfileRead)
def read_profile(user: User = Depends(student_user), db: Session = Depends(get_db)):
    student = db.get(Student, user.student_id)
    return ProfileRead(
        username=user.username, student_code=student.student_code, full_name=student.full_name
    )


@router.post("/correction", status_code=204)
def request_correction(
    payload: CorrectionRequest,
    user: User = Depends(student_user),
    db: Session = Depends(get_db),
):
    # Lock the account row so that parallel requests see each other's audit event.
    _lock_for_update(db, User, user.id)
    recent = db.scalar(
        select(AuditEvent.id).where(
            AuditEvent.actor_id == user.id,
            AuditEvent.action == CORRECTION_ACTION,
            AuditEvent.occurred_at > datetime.now(timezone.utc) - CORRECTION_INTERVAL,
        )
    )
    if recent:
        raise HTTPException(429, "A correction request was just sent. Try again in 10 minutes.")
    student = db.get(Student, user.student_id)
    record_event(db, user, CORRECTION_ACTION, "student", student.id)
    notify_admins(
        db,
        "Student data correction",
        f"Student {student.student_code} asks to correct their data: {payload.message}",
        user.id,
    )
    db.commit()
