from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.db.models import Assignment, RepairRequest, RepairStatus
from tests.test_repairs import API, workflow  # noqa: F401

URL = API + "/admin/reports/trends"


def test_trends_are_for_administrators_only(client, admin, workflow):  # noqa: F811
    student, _, _, tech, *_ = workflow
    assert client.get(URL).status_code == 401
    assert client.get(URL, headers=student).status_code == 403
    assert client.get(URL, headers=tech).status_code == 403
    assert client.get(URL + "?months=0", headers=admin).status_code == 422
    assert client.get(URL + "?months=25", headers=admin).status_code == 422


def test_trends_count_events_per_month(client, admin, workflow, db_factory):  # noqa: F811
    student, _, tech_id, tech, _, locker, _ = workflow
    created = client.post(
        API + "/repairs", headers=student, json={"locker_id": locker, "description": "Synthetic"}
    )
    assert created.status_code == 201, created.text
    now = datetime.now(timezone.utc)
    with db_factory() as db:
        db.scalars(select(Assignment)).first().started_at = now - timedelta(days=65)
        repair = db.scalars(select(RepairRequest)).first()
        repair.created_at = now - timedelta(days=4)
        repair.closed_at = now - timedelta(days=2)
        repair.status = RepairStatus.RESOLVED
        db.commit()

    data = client.get(URL + "?months=3", headers=admin).json()
    months = data["months"]
    assert len(months) == 3
    assert [item["month"] for item in months] == sorted(item["month"] for item in months)
    assert months[-1]["month"] == now.strftime("%Y-%m")
    assert sum(item["assignments_started"] for item in months) == 1
    assert sum(item["repairs_opened"] for item in months) == 1
    assert sum(item["assignments_ended"] for item in months) == 0
    assert data["repairs_resolved"] == 1
    assert data["average_repair_days"] == 2.0


def test_trends_without_data(client, admin):
    data = client.get(URL, headers=admin).json()
    assert len(data["months"]) == 12
    assert data["repairs_resolved"] == 0
    assert data["average_repair_days"] is None
    assert all(item["assignments_started"] == 0 for item in data["months"])
