"""Database helpers shared by the API routers."""

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import RepairRequest, RepairStatus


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


def _literal_contains(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _lockers_with_open_repair(db: Session, locker_ids: list[int]) -> set[int]:
    return set(
        db.scalars(
            select(RepairRequest.locker_id).where(
                RepairRequest.locker_id.in_(locker_ids),
                RepairRequest.status.in_(
                    [RepairStatus.OPEN, RepairStatus.ASSIGNED, RepairStatus.IN_PROGRESS]
                ),
            )
        )
    )


def _has_open_repair(db: Session, locker_id: int) -> bool:
    return bool(_lockers_with_open_repair(db, [locker_id]))
