from datetime import datetime, timedelta, timezone

import pytest

from app.db.models import AuditEvent, RepairRequest
from tests.test_postgres import race
from tests.test_repairs import API, account, workflow  # noqa: F401


@pytest.fixture
def repair(client, admin, workflow):  # noqa: F811
    student, _, tech_id, tech, _, locker, _ = workflow
    created = client.post(
        API + "/repairs",
        headers=student,
        json={"locker_id": locker, "description": "Synthetic broken hinge"},
    )
    return API + f"/repairs/{created.json()['id']}"


def finish(client, admin, path, tech_id, tech):
    client.post(path + "/assign", headers=admin, json={"technician_id": tech_id})
    client.patch(path + "/status", headers=tech, json={"status": "in_progress"})
    done = client.patch(
        path + "/status", headers=tech, json={"status": "resolved", "resolution": "Hinge replaced"}
    )
    assert done.status_code == 200, done.text
    return done.json()


def titles(client, headers):
    return [item["title"] for item in client.get(API + "/notifications", headers=headers).json()]


def test_student_cancels_only_own_request_before_work_starts(client, admin, workflow, repair):  # noqa: F811
    student, other, tech_id, tech, _, locker, _ = workflow
    assert client.post(repair + "/cancel").status_code == 401
    assert client.post(repair + "/cancel", headers=other).status_code == 404
    assert client.post(repair + "/cancel", headers=tech).status_code == 403
    assert client.post(repair + "/cancel", headers=admin).status_code == 403
    cancelled = client.post(repair + "/cancel", headers=student)
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["status"] == "cancelled"
    assert cancelled.json()["closed_at"]
    assert "Repair request cancelled" in titles(client, admin)
    assert client.get(API + f"/lockers/{locker}", headers=admin).json()["status"] == "occupied"
    assert client.post(repair + "/cancel", headers=student).status_code == 409

    again = client.post(
        API + "/repairs",
        headers=student,
        json={"locker_id": locker, "description": "Another synthetic fault"},
    )
    path = API + f"/repairs/{again.json()['id']}"
    assert again.json()["status"] == "assigned"  # given to a technician at once
    assert client.post(path + "/cancel", headers=student).status_code == 200
    assert "Repair request cancelled" in titles(client, tech)

    third = client.post(
        API + "/repairs",
        headers=student,
        json={"locker_id": locker, "description": "Third synthetic fault"},
    ).json()
    path = API + f"/repairs/{third['id']}"
    client.post(path + "/assign", headers=admin, json={"technician_id": tech_id})
    client.patch(path + "/status", headers=tech, json={"status": "in_progress"})
    assert client.post(path + "/cancel", headers=student).status_code == 409


def test_student_confirms_repair_once(client, admin, workflow, repair):  # noqa: F811
    student, other, tech_id, tech, *_ = workflow
    body = {"fixed": True}
    assert client.post(repair + "/feedback", headers=student, json=body).status_code == 409
    assert finish(client, admin, repair, tech_id, tech)["feedback_until"]
    assert client.post(repair + "/feedback", headers=other, json=body).status_code == 404
    assert client.post(repair + "/feedback", headers=tech, json=body).status_code == 403
    assert client.post(repair + "/feedback", headers=admin, json=body).status_code == 403
    confirmed = client.post(repair + "/feedback", headers=student, json=body)
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["status"] == "resolved"
    assert confirmed.json()["confirmed_at"]
    assert confirmed.json()["feedback_until"] is None
    rejected = {"fixed": False, "comment": "Still broken"}
    assert client.post(repair + "/feedback", headers=student, json=rejected).status_code == 409


def test_student_returns_repair_to_the_same_technician(client, admin, workflow, repair):  # noqa: F811
    student, _, tech_id, tech, _, locker, _ = workflow
    finish(client, admin, repair, tech_id, tech)
    assert (
        client.post(repair + "/feedback", headers=student, json={"fixed": False}).status_code == 422
    )
    reopened = client.post(
        repair + "/feedback", headers=student, json={"fixed": False, "comment": "Door still jams"}
    )
    assert reopened.status_code == 200, reopened.text
    data = reopened.json()
    assert (data["status"], data["technician_id"]) == ("assigned", tech_id)
    assert data["reopen_comment"] == "Door still jams"
    assert data["resolution"] is None and data["closed_at"] is None
    assert client.get(API + f"/lockers/{locker}", headers=admin).json()["status"] == "maintenance"
    assert "Repair request reopened" in titles(client, tech)
    assert "Repair request reopened" in titles(client, admin)
    assert finish_again(client, repair, tech)["feedback_until"]
    assert client.get(API + f"/lockers/{locker}", headers=admin).json()["status"] == "occupied"


def finish_again(client, path, tech):
    client.patch(path + "/status", headers=tech, json={"status": "in_progress"})
    return client.patch(
        path + "/status", headers=tech, json={"status": "resolved", "resolution": "Adjusted"}
    ).json()


@pytest.mark.usefixtures("manual_assignment")
def test_reopened_repair_waits_for_admin_if_technician_left(client, admin, workflow, repair):  # noqa: F811
    student, _, tech_id, tech, *_ = workflow
    finish(client, admin, repair, tech_id, tech)
    assert client.post(API + f"/users/{tech_id}/deactivate", headers=admin).status_code == 200
    data = client.post(
        repair + "/feedback", headers=student, json={"fixed": False, "comment": "Door still jams"}
    ).json()
    assert (data["status"], data["technician_id"]) == ("open", None)


def test_feedback_period_and_lost_locker(client, admin, workflow, repair, db_factory):  # noqa: F811
    student, _, tech_id, tech, _, _, assignment = workflow
    finish(client, admin, repair, tech_id, tech)
    body = {"fixed": False, "comment": "Door still jams"}
    client.post(API + f"/assignments/{assignment}/end", headers=admin)
    assert client.post(repair + "/feedback", headers=student, json=body).status_code == 403
    with db_factory() as db:
        row = db.get(RepairRequest, int(repair.rsplit("/", 1)[1]))
        row.closed_at = datetime.now(timezone.utc) - timedelta(days=7, minutes=1)
        db.commit()
    expired = client.post(repair + "/feedback", headers=student, json={"fixed": True})
    assert expired.status_code == 409
    result = client.get(repair, headers=student).json()
    assert result["status"] == "resolved" and result["feedback_until"] is None


def test_profile_and_correction_request(client, admin, workflow, db_factory):  # noqa: F811
    student, other, _, tech, *_ = workflow
    assert client.get(API + "/profile").status_code == 401
    assert client.get(API + "/profile", headers=tech).status_code == 403
    assert client.get(API + "/profile", headers=admin).status_code == 403
    assert client.get(API + "/profile", headers=student).json() == {
        "username": "student",
        "student_code": "S1",
        "full_name": "Synthetic One",
    }
    path = API + "/profile/correction"
    assert client.post(path, headers=admin, json={"message": "Wrong name"}).status_code == 403
    assert client.post(path, headers=tech, json={"message": "Wrong name"}).status_code == 403
    assert client.post(path, headers=student, json={"message": "  a  "}).status_code == 422
    assert client.post(path, headers=student, json={"message": "a   b"}).status_code == 422
    body = {"message": "The name\nis misspelled"}
    assert client.post(path, headers=student, json=body).status_code == 204
    messages = [i["message"] for i in client.get(API + "/notifications", headers=admin).json()]
    assert "Student S1 asks to correct their data: The name is misspelled" in messages
    assert client.post(path, headers=student, json=body).status_code == 429
    assert client.post(path, headers=other, json=body).status_code == 204
    with db_factory() as db:
        event = db.query(AuditEvent).filter_by(action="student.correction_requested").first()
        assert event.before is None and event.after is None


@pytest.mark.parametrize("db_factory", ["sqlite_file"], indirect=True)
@pytest.mark.parametrize("resolved", [False, True])
def test_student_cancellation_and_confirmation_cannot_both_succeed(
    client,
    admin,
    workflow,  # noqa: F811
    repair,
    resolved,
):
    student, _, tech_id, tech, *_ = workflow
    if resolved:
        finish(client, admin, repair, tech_id, tech)
    cancelled, confirmed = race(
        lambda: client.post(repair + "/cancel", headers=student),
        lambda: client.post(repair + "/feedback", headers=student, json={"fixed": True}),
    )
    assert (cancelled.status_code, confirmed.status_code) == (
        (409, 200) if resolved else (200, 409)
    )
    result = client.get(repair, headers=student).json()
    assert result["status"] == ("resolved" if resolved else "cancelled")
    assert bool(result["confirmed_at"]) == resolved


@pytest.mark.parametrize("db_factory", ["sqlite_file"], indirect=True)
def test_parallel_feedback_and_corrections_are_applied_once(client, admin, workflow, repair):  # noqa: F811
    student, _, tech_id, tech, *_ = workflow
    finish(client, admin, repair, tech_id, tech)
    confirmation, reopening = race(
        lambda: client.post(repair + "/feedback", headers=student, json={"fixed": True}),
        lambda: client.post(
            repair + "/feedback", headers=student, json={"fixed": False, "comment": "Still jams"}
        ),
    )
    assert sorted([confirmation.status_code, reopening.status_code]) == [200, 409]

    def correction():
        return client.post(
            API + "/profile/correction", headers=student, json={"message": "Correct my name"}
        )

    assert sorted(response.status_code for response in race(correction, correction)) == [204, 429]
    assert titles(client, admin).count("Student data correction") == 1
