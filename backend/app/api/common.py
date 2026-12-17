"""Database helpers shared by the API routers."""

from fastapi import HTTPException, Response, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import RepairRequest, RepairStatus


def _lock_for_update(db: Session, model, record_id: int):
    statement = select(model).where(model.id == record_id)
    if db.get_bind().dialect.name == "sqlite":
        # SQLite ignores FOR UPDATE. Acquire its write lock before reading state.
        db.execute(update(model.__table__).where(model.id == record_id).values(id=model.id))
    return db.scalar(statement.with_for_update().execution_options(populate_existing=True))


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


TOTAL_COUNT_HEADER = "X-Total-Count"


def set_total_count(db: Session, response: Response, statement) -> None:
    """Expose the number of rows matching a filtered list, ignoring offset/limit."""
    total = db.scalar(select(func.count()).select_from(statement.order_by(None).subquery()))
    response.headers[TOTAL_COUNT_HEADER] = str(total or 0)
