"""Priority allocation (FR-21): proposal order, confirmation, atomicity and access."""

from sqlalchemy import select

from app.db.models import AuditEvent, Notification

API = "/api/v1"


def post(client, admin, resource, payload):
    response = client.post(f"{API}/{resource}", headers=admin, json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def student(client, admin, code, **priority):
    return post(
        client,
        admin,
        "students",
        {"student_code": code, "full_name": f"Student {code}", **priority},
    )


def locker(client, admin, number, locker_type="small_single_key"):
    return post(
        client,
        admin,
        "lockers",
        {"locker_number": number, "block": "Main", "floor": 1, "locker_type": locker_type},
    )


def preview(client, admin, **params):
    response = client.get(f"{API}/allocations/preview", headers=admin, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_proposal_follows_benefit_gpa_activist_then_registry_order(client, admin):
    # Added in reverse priority, so registry order alone would give the wrong result.
    general_first = student(client, admin, "GEN-1")
    activist = student(client, admin, "ACT-1", is_activist=True)
    good_gpa = student(client, admin, "GPA-1", gpa=3.8)
    low_gpa_activist = student(client, admin, "ACT-2", gpa=3.1, is_activist=True)
    orphan = student(client, admin, "BEN-1", benefit_category="orphan", gpa=2.5)
    general_second = student(client, admin, "GEN-2")
    for number in range(1, 6):
        locker(client, admin, f"AL-{number}")

    result = preview(client, admin)

    assert result["gpa_threshold"] == 3.67
    assert result["free_places"] == 5
    assert result["waiting_students"] == 6
    assert result["unplaced_students"] == 1
    order = [(item["student_id"], item["priority"], item["reason"]) for item in result["proposals"]]
    assert order == [
        (orphan["id"], 1, "benefit"),
        (good_gpa["id"], 2, "gpa"),
        (activist["id"], 3, "activist"),
        (low_gpa_activist["id"], 3, "activist"),
        (general_first["id"], 4, "general"),
    ]
    assert general_second["id"] not in {item["student_id"] for item in result["proposals"]}

    # A higher threshold moves the 3.8 student out of the GPA group.
    stricter = preview(client, admin, gpa_threshold=3.9)
    assert stricter["proposals"][1]["student_id"] == activist["id"]
    assert (
        client.get(
            f"{API}/allocations/preview", headers=admin, params={"gpa_threshold": 4.5}
        ).status_code
        == 422
    )


def test_preview_skips_students_with_lockers_and_unavailable_places(client, admin):
    housed = student(client, admin, "HOUSED", benefit_category="disability")
    waiting = student(client, admin, "WAITING")
    shared = locker(client, admin, "SH-1", "medium_shared_key")
    broken = locker(client, admin, "BR-1")
    client.patch(
        f"{API}/lockers/{broken['id']}/status", headers=admin, json={"status": "maintenance"}
    )
    post(client, admin, "assignments", {"student_id": housed["id"], "locker_id": shared["id"]})

    result = preview(client, admin)

    # The shared locker still has one place; the locker under maintenance has none.
    assert result["free_places"] == 1
    assert [item["student_id"] for item in result["proposals"]] == [waiting["id"]]
    assert result["proposals"][0]["locker_id"] == shared["id"]


def test_confirm_creates_assignments_audit_and_notifications(client, admin, db_factory):
    first = student(client, admin, "CF-1", benefit_category="large_family")
    second = student(client, admin, "CF-2")
    shared = locker(client, admin, "CF-L", "medium_shared_pin")
    items = [
        {"student_id": item["student_id"], "locker_id": item["locker_id"]}
        for item in preview(client, admin)["proposals"]
    ]
    assert len(items) == 2

    response = client.post(f"{API}/allocations/confirm", headers=admin, json={"items": items})

    assert response.status_code == 201, response.text
    created = response.json()
    assert {item["student_id"] for item in created} == {first["id"], second["id"]}
    lockers = client.get(f"{API}/lockers", headers=admin).json()
    assert next(item for item in lockers if item["id"] == shared["id"])["status"] == "occupied"
    assert preview(client, admin)["waiting_students"] == 0
    with db_factory() as db:
        actions = list(db.scalars(select(AuditEvent.action)))
        assert actions.count("assignment.created") == 2
        assert "allocation.confirmed" in actions
        assert db.scalars(select(Notification)).all() == []  # no student accounts yet


def test_confirm_is_all_or_nothing(client, admin, db_factory):
    first = student(client, admin, "AON-1")
    second = student(client, admin, "AON-2")
    single = locker(client, admin, "AON-L")
    items = [
        {"student_id": first["id"], "locker_id": single["id"]},
        {"student_id": second["id"], "locker_id": single["id"]},
    ]

    response = client.post(f"{API}/allocations/confirm", headers=admin, json={"items": items})

    assert response.status_code == 409
    assert client.get(f"{API}/assignments", headers=admin).json() == []
    with db_factory() as db:
        assert (
            db.scalars(
                select(AuditEvent.action).where(
                    AuditEvent.action.in_(["assignment.created", "allocation.confirmed"])
                )
            ).all()
            == []
        )


def test_confirm_rejects_duplicates_and_students_who_already_have_a_locker(client, admin):
    one = student(client, admin, "DUP-1")
    first = locker(client, admin, "DUP-L1")
    second = locker(client, admin, "DUP-L2")
    duplicate = client.post(
        f"{API}/allocations/confirm",
        headers=admin,
        json={
            "items": [
                {"student_id": one["id"], "locker_id": first["id"]},
                {"student_id": one["id"], "locker_id": second["id"]},
            ]
        },
    )
    assert duplicate.status_code == 422

    post(client, admin, "assignments", {"student_id": one["id"], "locker_id": first["id"]})
    again = client.post(
        f"{API}/allocations/confirm",
        headers=admin,
        json={"items": [{"student_id": one["id"], "locker_id": second["id"]}]},
    )
    assert again.status_code == 409
    assert (
        client.post(f"{API}/allocations/confirm", headers=admin, json={"items": []}).status_code
        == 422
    )


def test_priority_fields_are_validated_audited_and_hidden_from_students(client, admin, db_factory):
    created = student(client, admin, "PR-1")
    assert created["benefit_category"] is None
    assert created["gpa"] is None
    assert created["is_activist"] is False
    for invalid in (
        {"gpa": 4.01},
        {"gpa": -1},
        {"benefit_category": "rich"},
        {"is_activist": None},
    ):
        response = client.patch(f"{API}/students/{created['id']}", headers=admin, json=invalid)
        assert response.status_code == 422, invalid

    updated = client.patch(
        f"{API}/students/{created['id']}",
        headers=admin,
        json={"benefit_category": "disability", "gpa": 3.5, "is_activist": True},
    )
    assert updated.status_code == 200
    assert updated.json()["benefit_category"] == "disability"
    cleared = client.patch(
        f"{API}/students/{created['id']}", headers=admin, json={"benefit_category": None}
    )
    assert cleared.json()["benefit_category"] is None
    with db_factory() as db:
        event = db.scalars(
            select(AuditEvent).where(AuditEvent.action == "student.updated").order_by(AuditEvent.id)
        ).first()
        assert event.before["benefit_category"] is None
        assert event.after["benefit_category"] == "disability"

    post(
        client,
        admin,
        "users",
        {
            "username": "pr-student",
            "password": "Synthetic-password-123",
            "role": "student",
            "student_id": created["id"],
        },
    )
    login = client.post(
        f"{API}/auth/login", json={"username": "pr-student", "password": "Synthetic-password-123"}
    )
    student_headers = {"Authorization": "Bearer " + login.json()["access_token"]}
    profile = client.get(f"{API}/profile", headers=student_headers)
    assert profile.status_code == 200
    assert "benefit_category" not in profile.json() and "gpa" not in profile.json()
    for path in ("/allocations/preview", "/students"):
        assert client.get(f"{API}{path}", headers=student_headers).status_code == 403
    assert (
        client.post(
            f"{API}/allocations/confirm",
            headers=student_headers,
            json={"items": [{"student_id": created["id"], "locker_id": 1}]},
        ).status_code
        == 403
    )
