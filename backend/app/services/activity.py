"""Transactional audit and in-app notification helpers."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import AuditEvent, Notification, Role, User


def record_event(
    db: Session,
    actor: User,
    action: str,
    entity_type: str,
    entity_id: int,
    before: dict | None = None,
    after: dict | None = None,
) -> None:
    db.add(
        AuditEvent(
            actor_id=actor.id,
            actor_username=actor.username,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            before=before,
            after=after,
        )
    )


def notify_student(db: Session, student_id: int, title: str, message: str) -> None:
    recipient = db.scalar(
        select(User).where(
            User.student_id == student_id, User.role == Role.STUDENT, User.is_active.is_(True)
        )
    )
    if recipient is not None:
        db.add(Notification(user_id=recipient.id, title=title, message=message))


def notify_students(db: Session, messages: list[tuple[int, str]], title: str) -> None:
    """Notify many students with one recipient lookup. Messages are (student_id, text)."""
    recipients = dict(
        db.execute(
            select(User.student_id, User.id).where(
                User.student_id.in_([student_id for student_id, _ in messages]),
                User.role == Role.STUDENT,
                User.is_active.is_(True),
            )
        ).all()
    )
    for student_id, message in messages:
        if student_id in recipients:
            db.add(Notification(user_id=recipients[student_id], title=title, message=message))


def notify_user(db: Session, user_id: int, title: str, message: str) -> None:
    recipient = db.get(User, user_id)
    if recipient is not None and recipient.is_active:
        db.add(Notification(user_id=recipient.id, title=title, message=message))


def notify_admins(db: Session, title: str, message: str, exclude_user_id: int) -> None:
    recipients = db.scalars(
        select(User).where(
            User.role == Role.ADMIN, User.is_active.is_(True), User.id != exclude_user_id
        )
    )
    for recipient in recipients:
        db.add(Notification(user_id=recipient.id, title=title, message=message))
