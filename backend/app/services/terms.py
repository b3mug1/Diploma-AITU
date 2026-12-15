"""Assignment terms: every assignment lasts until the end of the academic year."""

from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import config
from app.db.models import Assignment, Locker, Notification, Role, User

REMINDER_DAYS = (30, 7, 1)
TITLE = "Assignment due date"


def academic_year_end(started: date) -> date:
    """The first end of the academic year after the day an assignment started."""
    month, day = config.ACADEMIC_YEAR_END
    candidate = date(started.year, month, day)
    return candidate if candidate > started else date(started.year + 1, month, day)


def _message(number: str, due: date, days_left: int) -> str | None:
    if days_left < 0:
        return (
            f"Locker {number}: the assignment ended on {due.isoformat()}. Please vacate the locker."
        )
    stage = next((days for days in sorted(REMINDER_DAYS) if days_left <= days), None)
    if stage is None:
        return None
    return f"Locker {number}: the assignment ends on {due.isoformat()}. Reminder at {stage} days."


def send_due_reminders(db: Session, student_id: int, today: date | None = None) -> None:
    """Adds the reminder a student has reached and has not received yet (once per stage)."""
    today = today or datetime.now(timezone.utc).date()
    recipient = db.scalar(
        select(User).where(
            User.student_id == student_id, User.role == Role.STUDENT, User.is_active.is_(True)
        )
    )
    if recipient is None:
        return
    rows = db.execute(
        select(Assignment, Locker.locker_number)
        .join(Locker, Locker.id == Assignment.locker_id)
        .where(Assignment.student_id == student_id, Assignment.ended_at.is_(None))
    ).all()
    added = False
    for assignment, number in rows:
        due = academic_year_end(assignment.started_at.date())
        message = _message(number, due, (due - today).days)
        if message is None:
            continue
        known = db.scalar(
            select(Notification.id)
            .where(
                Notification.user_id == recipient.id,
                Notification.title == TITLE,
                Notification.message == message,
            )
            .limit(1)
        )
        if known is None:
            db.add(Notification(user_id=recipient.id, title=TITLE, message=message))
            added = True
    if added:
        db.commit()
