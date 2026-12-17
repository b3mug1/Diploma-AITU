"""User notifications, administrator audit history, and aggregate reports."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.schemas import (
    AdminReport,
    AuditEventRead,
    MonthTrend,
    NotificationRead,
    RepairReport,
    StatusCount,
    TrendReport,
    UnreadCount,
)
from app.core.security import admin_user, current_user
from app.db.database import get_db
from app.db.models import (
    Assignment,
    AuditEvent,
    Locker,
    LockerStatus,
    Notification,
    RepairRequest,
    RepairStatus,
    Role,
    Student,
    User,
)
from app.services.terms import send_due_reminders

router = APIRouter()


@router.get("/notifications", response_model=list[NotificationRead], tags=["notifications"])
def list_notifications(
    unread_only: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if user.role == Role.STUDENT and user.student_id is not None:
        send_due_reminders(db, user.student_id)
    statement = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        statement = statement.where(Notification.read_at.is_(None))
    return list(db.scalars(statement.order_by(Notification.id.desc()).offset(offset).limit(limit)))


@router.get("/notifications/unread-count", response_model=UnreadCount, tags=["notifications"])
def unread_notification_count(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role == Role.STUDENT and user.student_id is not None:
        send_due_reminders(db, user.student_id)
    count = db.scalar(
        select(func.count(Notification.id)).where(
            Notification.user_id == user.id, Notification.read_at.is_(None)
        )
    )
    return {"count": count or 0}


@router.post(
    "/notifications/{notification_id}/read", response_model=NotificationRead, tags=["notifications"]
)
def read_notification(
    notification_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    notification = db.scalar(
        select(Notification).where(
            Notification.id == notification_id, Notification.user_id == user.id
        )
    )
    if notification is None:
        raise HTTPException(404, "Notification not found.")
    if notification.read_at is None:
        notification.read_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(notification)
    return notification


@router.get("/admin/audit-events", response_model=list[AuditEventRead], tags=["admin"])
def list_audit_events(
    action: str | None = Query(default=None, max_length=64),
    actor_id: int | None = Query(default=None, gt=0),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    statement = select(AuditEvent)
    if action is not None:
        statement = statement.where(AuditEvent.action == action)
    if actor_id is not None:
        statement = statement.where(AuditEvent.actor_id == actor_id)
    return list(db.scalars(statement.order_by(AuditEvent.id.desc()).offset(offset).limit(limit)))


@router.get("/admin/reports/summary", response_model=AdminReport, tags=["admin"])
def report_summary(admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    status_rows = db.execute(
        select(Locker.status, func.count(Locker.id)).group_by(Locker.status)
    ).all()
    counts = {status: count for status, count in status_rows}
    lockers_total = sum(counts.values())
    active = db.scalar(select(func.count(Assignment.id)).where(Assignment.ended_at.is_(None))) or 0
    total = db.scalar(select(func.count(Assignment.id))) or 0
    students = db.scalar(select(func.count(Student.id))) or 0
    return AdminReport(
        generated_at=datetime.now(timezone.utc),
        lockers_total=lockers_total,
        lockers_by_status=[
            StatusCount(status=status.value, count=counts.get(status, 0)) for status in LockerStatus
        ],
        assignments_active=active,
        assignments_total=total,
        students_total=students,
        occupancy_rate_percent=round(100 * counts.get(LockerStatus.OCCUPIED, 0) / lockers_total, 2)
        if lockers_total
        else 0.0,
    )


@router.get("/admin/reports/locations", tags=["admin"])
def report_locations(admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Locker.location, Locker.status, func.count(Locker.id))
        .group_by(Locker.location, Locker.status)
        .order_by(Locker.location, Locker.status)
    ).all()
    locations = {}
    for location, status, count in rows:
        key = location or "Unspecified"
        entry = locations.setdefault(
            key,
            {"location": key, "total": 0, "by_status": {item.value: 0 for item in LockerStatus}},
        )
        entry["total"] += count
        entry["by_status"][status.value] = count
    return list(locations.values())


@router.get("/admin/reports/repairs", response_model=RepairReport, tags=["admin"])
def report_repairs(admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    status_rows = db.execute(
        select(RepairRequest.status, func.count(RepairRequest.id)).group_by(RepairRequest.status)
    ).all()
    counts = {status: count for status, count in status_rows}
    return RepairReport(
        generated_at=datetime.now(timezone.utc),
        repairs_by_status=[
            StatusCount(status=status.value, count=counts.get(status, 0)) for status in RepairStatus
        ],
    )


def _month_key(value: datetime) -> str:
    return f"{value.year:04d}-{value.month:02d}"


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


@router.get("/admin/reports/trends", response_model=TrendReport, tags=["admin"])
def report_trends(
    months: int = Query(12, ge=1, le=24),
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    """Assignments and repair requests per calendar month, oldest first."""
    now = datetime.now(timezone.utc)
    keys = []
    year, month = now.year, now.month
    for _ in range(months):
        keys.append(f"{year:04d}-{month:02d}")
        year, month = (year, month - 1) if month > 1 else (year - 1, 12)
    keys.reverse()
    since = datetime(int(keys[0][:4]), int(keys[0][5:]), 1, tzinfo=timezone.utc)
    rows = {
        key: MonthTrend(month=key, assignments_started=0, assignments_ended=0, repairs_opened=0)
        for key in keys
    }

    for column, field in (
        (Assignment.started_at, "assignments_started"),
        (Assignment.ended_at, "assignments_ended"),
        (RepairRequest.created_at, "repairs_opened"),
    ):
        model = Assignment if field.startswith("assignments") else RepairRequest
        for (moment,) in db.execute(select(column).select_from(model).where(column >= since)):
            row = rows.get(_month_key(_utc(moment)))
            if row is not None:
                setattr(row, field, getattr(row, field) + 1)

    spans = [
        (_utc(closed) - _utc(created)).total_seconds()
        for created, closed in db.execute(
            select(RepairRequest.created_at, RepairRequest.closed_at).where(
                RepairRequest.status == RepairStatus.RESOLVED, RepairRequest.closed_at.is_not(None)
            )
        )
    ]
    return TrendReport(
        generated_at=now,
        months=list(rows.values()),
        repairs_resolved=len(spans),
        average_repair_days=round(sum(spans) / len(spans) / 86400, 1) if spans else None,
    )
