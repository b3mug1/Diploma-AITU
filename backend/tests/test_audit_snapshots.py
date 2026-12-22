from datetime import UTC, datetime

import pytest
from sqlalchemy import event

from app.db.models import AuditEvent

API = "/api/v1"


@pytest.fixture
def records(client, admin):
    student = client.post(
        API + "/students",
        headers=admin,
        json={"student_code": "AUDIT-1", "full_name": "Synthetic Student"},
    )
    locker = client.post(API + "/lockers", headers=admin, json={"locker_number": "AUDIT-1"})
    technician = client.post(
        API + "/users",
        headers=admin,
        json={
            "username": "audit-tech",
            "password": "Test-password-123",
            "role": "technician",
        },
    )
    assert student.status_code == locker.status_code == technician.status_code == 201
    return student.json()["id"], locker.json()["id"], technician.json()["id"]


def audit_entries(client, admin, action):
    response = client.get(API + "/admin/audit-events", headers=admin, params={"action": action})
    assert response.status_code == 200
    return response.json()


def create_repair(client, admin, locker_id):
    response = client.post(
        API + "/repairs",
        headers=admin,
        json={"locker_id": locker_id, "description": "Synthetic broken hinge"},
    )
    assert response.status_code == 201
    return API + f"/repairs/{response.json()['id']}"


def test_assignment_created_snapshot(client, admin, records):
    student_id, locker_id, _ = records
    response = client.post(
        API + "/assignments", headers=admin, json={"student_id": student_id, "locker_id": locker_id}
    )
    assert response.status_code == 201
    assignment = response.json()
    (entry,) = audit_entries(client, admin, "assignment.created")
    assert entry["entity_id"] == assignment["id"]
    assert entry["before"] is None
    assert entry["after"] == {
        "student_id": student_id,
        "locker_id": locker_id,
        "started_at": datetime.fromisoformat(assignment["started_at"]).isoformat(),
        "ended_at": None,
    }


@pytest.mark.usefixtures("manual_assignment")
def test_repair_transition_snapshots(client, admin, records):
    _, locker_id, technician_id = records
    path = create_repair(client, admin, locker_id)
    assigned = client.post(path + "/assign", headers=admin, json={"technician_id": technician_id})
    assert assigned.status_code == 200
    (entry,) = audit_entries(client, admin, "repair.assigned")
    assert entry["entity_id"] == assigned.json()["id"]
    assert entry["before"] == {
        "status": "open",
        "technician_id": None,
        "closed_at": None,
        "confirmed_at": None,
    }
    assigned_snapshot = {
        "status": "assigned",
        "technician_id": technician_id,
        "closed_at": None,
        "confirmed_at": None,
    }
    assert entry["after"] == assigned_snapshot

    cancelled = client.patch(
        path + "/status",
        headers=admin,
        json={"status": "cancelled", "resolution": "Synthetic cancellation reason"},
    )
    assert cancelled.status_code == 200
    (entry,) = audit_entries(client, admin, "repair.status_changed")
    assert entry["entity_id"] == cancelled.json()["id"]
    assert entry["before"] == assigned_snapshot
    closed_at = datetime.fromisoformat(cancelled.json()["closed_at"])
    if closed_at.tzinfo is None:
        closed_at = closed_at.replace(tzinfo=UTC)
    assert entry["after"] == {
        "status": "cancelled",
        "technician_id": technician_id,
        "closed_at": closed_at.astimezone(UTC).isoformat(),
        "confirmed_at": None,
    }


@pytest.mark.parametrize(
    "action", ["assignment.created", "repair.assigned", "repair.status_changed"]
)
@pytest.mark.usefixtures("manual_assignment")
def test_audit_snapshots_roll_back_with_mutation(client, admin, records, db_factory, action):
    student_id, locker_id, technician_id = records
    if action == "assignment.created":
        path = API + "/assignments"
        mutate = client.post
        payload = {"student_id": student_id, "locker_id": locker_id}
    else:
        path = create_repair(client, admin, locker_id)
        if action == "repair.assigned":
            mutate = client.post
            payload = {"technician_id": technician_id}
        else:
            mutate = client.patch
            payload = {"status": "cancelled", "resolution": "Synthetic cancellation reason"}

    def fail_after_flush(session, _flush_context):
        if any(isinstance(row, AuditEvent) and row.action == action for row in session.new):
            raise RuntimeError("Simulated commit failure")

    event.listen(db_factory.class_, "after_flush", fail_after_flush)
    try:
        with pytest.raises(RuntimeError, match="Simulated commit failure"):
            suffix = {"repair.assigned": "/assign", "repair.status_changed": "/status"}
            mutate(path + suffix.get(action, ""), headers=admin, json=payload)
    finally:
        event.remove(db_factory.class_, "after_flush", fail_after_flush)

    assert audit_entries(client, admin, action) == []
    response = client.get(path, headers=admin)
    assert response.status_code == 200
    if action == "assignment.created":
        assert response.json() == []
        assert (
            client.get(API + f"/lockers/{locker_id}", headers=admin).json()["status"] == "available"
        )
    else:
        assert response.json()["status"] == "open"
        assert response.json()["technician_id"] is None
        assert response.json()["closed_at"] is None
