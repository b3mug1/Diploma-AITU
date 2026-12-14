"""Atomic bulk assignment ending, audit snapshots, notifications, and permissions."""

from sqlalchemy import event, func, select

from app.db.models import Notification

API = "/api/v1"


def post(client, admin, resource, payload):
    response = client.post(f"{API}/{resource}", headers=admin, json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_bulk_end_assignments_is_atomic_and_obeys_repair_rules(client, admin, db_factory):
    students = [
        post(
            client,
            admin,
            "students",
            {"student_code": f"BULK-{number}", "full_name": f"Bulk Student {number}"},
        )
        for number in range(1, 4)
    ]
    lockers = [
        post(client, admin, "lockers", {"locker_number": f"BULK-{number}"})
        for number in range(1, 4)
    ]
    accounts = [
        post(
            client,
            admin,
            "users",
            {
                "username": f"bulk-student-{number}",
                "password": "Synthetic-password-123",
                "role": "student",
                "student_id": students[number - 1]["id"],
            },
        )
        for number in range(1, 3)
    ]
    client.post(f"{API}/users/{accounts[1]['id']}/deactivate", headers=admin)
    assignments = [
        post(
            client,
            admin,
            "assignments",
            {"student_id": students[index]["id"], "locker_id": lockers[index]["id"]},
        )
        for index in range(3)
    ]
    repair = client.post(
        API + "/repairs",
        headers=admin,
        json={"locker_id": lockers[1]["id"], "description": "Broken locker hinge"},
    )
    assert repair.status_code == 201

    response = client.post(
        API + "/assignments/end-bulk",
        headers=admin,
        json={"assignment_ids": [item["id"] for item in assignments]},
    )
    assert response.status_code == 200, response.text
    assert all(item["ended_at"] for item in response.json())
    assert [item["status"] for item in client.get(API + "/lockers", headers=admin).json()] == [
        "available",
        "maintenance",
        "available",
    ]

    events = client.get(API + "/admin/audit-events?action=assignment.ended", headers=admin).json()
    assert {event["entity_id"] for event in events} == {item["id"] for item in assignments}
    assert all(event["before"]["ended_at"] is None for event in events)
    assert all(event["after"]["ended_at"] for event in events)
    summary = client.get(
        API + "/admin/audit-events?action=assignment.bulk_ended", headers=admin
    ).json()
    assert len(summary) == 1
    assert summary[0]["before"]["assignment_ids"] == [item["id"] for item in assignments]

    active_headers = {
        "Authorization": "Bearer "
        + client.post(
            API + "/auth/login",
            json={
                "username": "bulk-student-1",
                "password": "Synthetic-password-123",
            },
        ).json()["access_token"]
    }
    active_notifications = client.get(API + "/notifications", headers=active_headers).json()
    assert sum(note["title"] == "Locker assignment ended" for note in active_notifications) == 1
    with db_factory() as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(Notification)
                .where(Notification.user_id == accounts[1]["id"])
            )
            == 0
        )

    still_active = post(
        client,
        admin,
        "assignments",
        {"student_id": students[0]["id"], "locker_id": lockers[0]["id"]},
    )
    rollback = client.post(
        API + "/assignments/end-bulk",
        headers=admin,
        json={"assignment_ids": [still_active["id"], 99999]},
    )
    assert rollback.status_code == 404
    assert client.get(API + "/assignments", headers=admin).json()[0]["ended_at"] is None
    assert (
        client.get(API + f"/lockers/{lockers[0]['id']}", headers=admin).json()["status"]
        == "occupied"
    )
    assert (
        len(client.get(API + "/admin/audit-events?action=assignment.ended", headers=admin).json())
        == 3
    )
    assert (
        len(
            client.get(
                API + "/admin/audit-events?action=assignment.bulk_ended", headers=admin
            ).json()
        )
        == 1
    )


def test_bulk_end_all_active_mode_and_admin_permission(client, admin):
    student = post(
        client,
        admin,
        "students",
        {"student_code": "BULK-ACTIVE", "full_name": "Bulk Active Student"},
    )
    locker = post(client, admin, "lockers", {"locker_number": "BULK-ACTIVE"})
    account = post(
        client,
        admin,
        "users",
        {
            "username": "bulk-active-student",
            "password": "Synthetic-password-123",
            "role": "student",
            "student_id": student["id"],
        },
    )
    assignment = post(
        client,
        admin,
        "assignments",
        {"student_id": student["id"], "locker_id": locker["id"]},
    )
    token = client.post(
        API + "/auth/login",
        json={"username": account["username"], "password": "Synthetic-password-123"},
    ).json()["access_token"]
    student_headers = {"Authorization": f"Bearer {token}"}

    forbidden = client.post(
        API + "/assignments/end-bulk",
        headers=student_headers,
        json={"all_active": True},
    )
    assert forbidden.status_code == 403
    ended = client.post(
        API + "/assignments/end-bulk",
        headers=admin,
        json={"all_active": True},
    )
    assert ended.status_code == 200
    assert [item["id"] for item in ended.json()] == [assignment["id"]]
    assert (
        client.post(
            API + "/assignments/end-bulk",
            headers=admin,
            json={"all_active": True},
        ).json()
        == []
    )
    assert client.post(API + "/assignments/end-bulk", headers=admin, json={}).status_code == 422
    assert (
        client.post(
            API + "/assignments/end-bulk",
            headers=admin,
            json={"assignment_ids": [assignment["id"]], "all_active": True},
        ).status_code
        == 422
    )


def test_bulk_end_reads_stay_constant_as_the_batch_grows(client, admin, db_factory):
    def ending_reads(prefix, size):
        ids = []
        for number in range(size):
            code = f"{prefix}-{number}"
            student = post(
                client, admin, "students", {"student_code": code, "full_name": "Synthetic"}
            )
            locker = post(client, admin, "lockers", {"locker_number": code})
            assignment = post(
                client,
                admin,
                "assignments",
                {"student_id": student["id"], "locker_id": locker["id"]},
            )
            ids.append(assignment["id"])

        statements = []

        def record(conn, cursor, statement, *args):
            if statement.lstrip().upper().startswith("SELECT"):
                statements.append(statement)

        with db_factory() as db:
            engine = db.get_bind()
        event.listen(engine, "before_cursor_execute", record)
        try:
            response = client.post(
                API + "/assignments/end-bulk", headers=admin, json={"assignment_ids": ids}
            )
        finally:
            event.remove(engine, "before_cursor_execute", record)
        assert response.status_code == 200, response.text
        return len(statements)

    assert ending_reads("SMALL", 2) == ending_reads("LARGE", 8)
