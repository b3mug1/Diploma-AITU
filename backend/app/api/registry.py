"""In-place editing shared by the student and locker registries."""

from fastapi import HTTPException
from sqlalchemy import select

from app.api.common import _commit_or_conflict
from app.services.audit import record_change, snapshot


def _update_registry(db, model, record_id, payload, actor):
    record = db.scalar(
        select(model)
        .where(model.id == record_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if record is None:
        raise HTTPException(404, "Registry record not found.")
    before = snapshot(record)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(record, field, value)
    if before != snapshot(record):
        record_change(db, actor, record, "update", before)
    _commit_or_conflict(db, "This registry identifier already exists.")
    db.refresh(record)
    return record
