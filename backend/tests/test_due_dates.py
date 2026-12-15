from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.core import config
from app.db.models import Assignment
from app.services import terms
from tests.test_repairs import API, workflow  # noqa: F401


def test_every_assignment_lasts_until_the_next_academic_year_end():
    assert terms.academic_year_end(date(2026, 9, 1)) == date(2027, 6, 30)
    assert terms.academic_year_end(date(2027, 6, 29)) == date(2027, 6, 30)
    assert terms.academic_year_end(date(2027, 6, 30)) == date(2028, 6, 30)
    assert terms.academic_year_end(date(2027, 7, 1)) == date(2028, 6, 30)


@pytest.mark.parametrize("value", ["", "6-30", "13-01", "02-30", "02-29", "June 30", "06/30"])
def test_academic_year_end_setting_must_be_a_real_month_and_day(value):
    with pytest.raises(ValueError):
        config.parse_month_day(value)
    assert config.parse_month_day("06-30") == (6, 30)


def set_year_end(monkeypatch, days_ahead):
    target = datetime.now(timezone.utc).date() + timedelta(days=days_ahead)
    monkeypatch.setattr(config, "ACADEMIC_YEAR_END", (target.month, target.day))
    return target


def test_assignments_show_their_due_date_until_they_end(client, admin, workflow):  # noqa: F811
    *_, assignment = workflow
    listed = client.get(API + "/assignments", headers=admin).json()
    item = next(row for row in listed if row["id"] == assignment)
    started = datetime.fromisoformat(item["started_at"]).date()
    assert item["due_date"] == terms.academic_year_end(started).isoformat()
    ended = client.post(API + f"/assignments/{assignment}/end", headers=admin)
    assert ended.status_code == 200, ended.text
    assert ended.json()["due_date"] is None


def reminders(client, headers):
    items = client.get(API + "/notifications", headers=headers).json()
    return [item["message"] for item in items if item["title"] == terms.TITLE]


def test_student_is_reminded_once_per_stage(client, admin, workflow, monkeypatch):  # noqa: F811
    student, other, *_ = workflow
    assert reminders(client, student) == []
    target = set_year_end(monkeypatch, 40)
    assert reminders(client, student) == []

    target = set_year_end(monkeypatch, 20)
    first = reminders(client, student)
    assert first == [
        f"Locker A1: the assignment ends on {target.isoformat()}. Reminder at 30 days."
    ]
    assert reminders(client, student) == first

    set_year_end(monkeypatch, 5)
    assert len(reminders(client, student)) == 2
    assert "Reminder at 7 days." in reminders(client, student)[0]
    assert reminders(client, other) == []
    assert reminders(client, admin) == []


def test_overdue_assignment_gets_one_final_notice(client, admin, workflow, db_factory):  # noqa: F811
    student, *_ = workflow
    with db_factory() as db:
        item = db.scalars(select(Assignment)).first()
        due = terms.academic_year_end(item.started_at.date())
        terms.send_due_reminders(db, item.student_id, today=due + timedelta(days=3))
        terms.send_due_reminders(db, item.student_id, today=due + timedelta(days=4))
    assert reminders(client, student) == [
        f"Locker A1: the assignment ended on {due.isoformat()}. Please vacate the locker."
    ]
