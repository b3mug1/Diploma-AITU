"""Tests for atomic locker transfers and idempotent synthetic demo seeding."""

from app.models import Locker, LockerStatus
from app.seed import seed_demo_data


def _create_student(client, admin, code="SYN-T1", name="Transfer Student"):
    resp = client.post(
        "/api/v1/students",
        headers=admin,
        json={"student_code": code, "full_name": name},
    )
    assert resp.status_code == 201
    return resp.json()


def _create_locker(client, admin, number, locker_type=None, block=None, floor=None):
    payload = {"locker_number": number, "location": "Floor 1"}
    if locker_type:
        payload.update({"block": block or "C1", "floor": floor or 1, "locker_type": locker_type})
    resp = client.post("/api/v1/lockers", headers=admin, json=payload)
    assert resp.status_code == 201
    return resp.json()


def _create_student_account(client, admin, student_id, username="stu-transfer"):
    resp = client.post(
        "/api/v1/users",
        headers=admin,
        json={
            "username": username,
            "password": "Student-pass-123",
            "role": "student",
            "student_id": student_id,
        },
    )
    assert resp.status_code == 201
    login = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": "Student-pass-123"},
    )
    assert login.status_code == 200
    return {"Authorization": "Bearer " + login.json()["access_token"]}


def test_transfer_assignment_happy_path_audit_and_notification(client, admin):
    student = _create_student(client, admin)
    stu_headers = _create_student_account(client, admin, student["id"])
    src = _create_locker(client, admin, "TR-101")
    dst = _create_locker(client, admin, "TR-102")

    assigned = client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": student["id"], "locker_id": src["id"]},
    )
    assert assigned.status_code == 201
    old_id = assigned.json()["id"]

    transferred = client.post(
        f"/api/v1/assignments/{old_id}/transfer",
        headers=admin,
        json={"target_locker_id": dst["id"]},
    )
    assert transferred.status_code == 200
    new_assignment = transferred.json()
    assert new_assignment["id"] != old_id
    assert new_assignment["student_id"] == student["id"]
    assert new_assignment["locker_id"] == dst["id"]
    assert new_assignment["ended_at"] is None

    # Old assignment is ended
    all_assignments = client.get(
        "/api/v1/assignments?active_only=false", headers=admin
    ).json()
    old_row = next(item for item in all_assignments if item["id"] == old_id)
    assert old_row["ended_at"] is not None

    # Locker statuses updated
    assert client.get(f"/api/v1/lockers/{src['id']}", headers=admin).json()["status"] == "available"
    assert client.get(f"/api/v1/lockers/{dst['id']}", headers=admin).json()["status"] == "occupied"

    # Audit event recorded with before/after snapshots
    events = client.get(
        "/api/v1/admin/audit-events?action=assignment.transferred", headers=admin
    ).json()
    assert len(events) == 1
    assert events[0]["entity_id"] == new_assignment["id"]
    assert events[0]["before"]["locker_id"] == src["id"]
    assert events[0]["after"]["locker_id"] == dst["id"]

    # Student received transfer notification
    notes = client.get("/api/v1/notifications", headers=stu_headers).json()
    assert any(n["title"] == "Locker transferred" and "TR-102" in n["message"] for n in notes)


def test_transfer_from_locker_with_open_repair_sets_maintenance(client, admin):
    student = _create_student(client, admin, code="SYN-T2")
    src = _create_locker(client, admin, "TR-201")
    dst = _create_locker(client, admin, "TR-202")

    assigned = client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": student["id"], "locker_id": src["id"]},
    )
    assignment_id = assigned.json()["id"]

    repair = client.post(
        "/api/v1/repairs",
        headers=admin,
        json={"locker_id": src["id"], "description": "Broken door latch on TR-201"},
    )
    assert repair.status_code == 201

    transferred = client.post(
        f"/api/v1/assignments/{assignment_id}/transfer",
        headers=admin,
        json={"target_locker_id": dst["id"]},
    )
    assert transferred.status_code == 200
    assert (
        client.get(f"/api/v1/lockers/{src['id']}", headers=admin).json()["status"]
        == "maintenance"
    )
    assert client.get(f"/api/v1/lockers/{dst['id']}", headers=admin).json()["status"] == "occupied"


def test_transfer_into_shared_locker_respects_capacity(client, admin):
    s1 = _create_student(client, admin, code="SYN-S1", name="Student One")
    s2 = _create_student(client, admin, code="SYN-S2", name="Student Two")
    src1 = _create_locker(client, admin, "TR-301")
    src2 = _create_locker(client, admin, "TR-302")
    shared = _create_locker(
        client, admin, "TR-SH1", locker_type="medium_shared_key", block="C2", floor=2
    )

    a1 = client.post(
        "/api/v1/assignments", headers=admin, json={"student_id": s1["id"], "locker_id": src1["id"]}
    ).json()
    a2 = client.post(
        "/api/v1/assignments", headers=admin, json={"student_id": s2["id"], "locker_id": src2["id"]}
    ).json()

    r1 = client.post(
        f"/api/v1/assignments/{a1['id']}/transfer",
        headers=admin,
        json={"target_locker_id": shared["id"]},
    )
    assert r1.status_code == 200
    assert (
        client.get(f"/api/v1/lockers/{shared['id']}", headers=admin).json()["status"]
        == "available"
    )

    r2 = client.post(
        f"/api/v1/assignments/{a2['id']}/transfer",
        headers=admin,
        json={"target_locker_id": shared["id"]},
    )
    assert r2.status_code == 200
    assert (
        client.get(f"/api/v1/lockers/{shared['id']}", headers=admin).json()["status"]
        == "occupied"
    )


def test_transfer_validation_and_permissions(client, admin):
    student = _create_student(client, admin, code="SYN-V1")
    stu_headers = _create_student_account(client, admin, student["id"], username="stu-val")
    src = _create_locker(client, admin, "TR-401")
    occupied_dst = _create_locker(client, admin, "TR-402")
    other = _create_student(client, admin, code="SYN-V2")

    a1 = client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": student["id"], "locker_id": src["id"]},
    ).json()
    client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": other["id"], "locker_id": occupied_dst["id"]},
    )

    # Student cannot transfer
    assert (
        client.post(
            f"/api/v1/assignments/{a1['id']}/transfer",
            headers=stu_headers,
            json={"target_locker_id": occupied_dst["id"]},
        ).status_code
        == 403
    )

    # Same locker rejected
    assert (
        client.post(
            f"/api/v1/assignments/{a1['id']}/transfer",
            headers=admin,
            json={"target_locker_id": src["id"]},
        ).status_code
        == 409
    )

    # Occupied target rejected
    assert (
        client.post(
            f"/api/v1/assignments/{a1['id']}/transfer",
            headers=admin,
            json={"target_locker_id": occupied_dst["id"]},
        ).status_code
        == 409
    )

    # Missing assignment / missing target
    assert (
        client.post(
            "/api/v1/assignments/999999/transfer",
            headers=admin,
            json={"target_locker_id": occupied_dst["id"]},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/assignments/{a1['id']}/transfer",
            headers=admin,
            json={"target_locker_id": 999999},
        ).status_code
        == 404
    )

    # Already ended assignment rejected
    client.post(f"/api/v1/assignments/{a1['id']}/end", headers=admin)
    free_dst = _create_locker(client, admin, "TR-403")
    assert (
        client.post(
            f"/api/v1/assignments/{a1['id']}/transfer",
            headers=admin,
            json={"target_locker_id": free_dst["id"]},
        ).status_code
        == 409
    )


def test_seed_demo_data_is_idempotent(db_factory):
    with db_factory() as db:
        first = seed_demo_data(db)
        assert first["students"] == 6
        assert first["lockers"] == 8
        assert first["assignments"] == 4
        assert first["repairs"] == 1

    with db_factory() as db:
        second = seed_demo_data(db)
        assert second == {"students": 0, "lockers": 0, "assignments": 0, "repairs": 0}

        from sqlalchemy import select

        by_num = {lk.locker_number: lk for lk in db.scalars(select(Locker))}
        assert by_num["SYN-C1-101"].status == LockerStatus.OCCUPIED
        assert by_num["SYN-C2-201"].status == LockerStatus.AVAILABLE  # shared 1/2
        assert by_num["SYN-C3-302"].status == LockerStatus.MAINTENANCE


def test_transfer_from_full_shared_locker_frees_capacity(client, admin):
    s1 = _create_student(client, admin, code="SYN-FS1", name="Shared One")
    s2 = _create_student(client, admin, code="SYN-FS2", name="Shared Two")
    shared_src = _create_locker(
        client, admin, "TR-SH-SRC", locker_type="medium_shared_pin", block="C2", floor=2
    )
    single_dst = _create_locker(client, admin, "TR-SGL-DST")

    a1 = client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": s1["id"], "locker_id": shared_src["id"]},
    ).json()
    client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": s2["id"], "locker_id": shared_src["id"]},
    )
    assert (
        client.get(f"/api/v1/lockers/{shared_src['id']}", headers=admin).json()["status"]
        == "occupied"
    )

    resp = client.post(
        f"/api/v1/assignments/{a1['id']}/transfer",
        headers=admin,
        json={"target_locker_id": single_dst["id"]},
    )
    assert resp.status_code == 200
    assert (
        client.get(f"/api/v1/lockers/{shared_src['id']}", headers=admin).json()["status"]
        == "available"
    )
    assert (
        client.get(f"/api/v1/lockers/{single_dst['id']}", headers=admin).json()["status"]
        == "occupied"
    )


def test_transfer_rejects_duplicate_student_on_shared_target_and_maintenance_target(client, admin):
    student = _create_student(client, admin, code="SYN-DUP1", name="Dup Student")
    src = _create_locker(client, admin, "TR-D1")
    shared_dst = _create_locker(
        client, admin, "TR-D2", locker_type="medium_shared_key", block="C2", floor=2
    )
    maint_dst = _create_locker(client, admin, "TR-D3")

    a_src = client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": student["id"], "locker_id": src["id"]},
    ).json()
    client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": student["id"], "locker_id": shared_dst["id"]},
    )
    client.patch(
        f"/api/v1/lockers/{maint_dst['id']}/status",
        headers=admin,
        json={"status": "out_of_service"},
    )

    # Same student already assigned to shared target locker -> 409
    assert (
        client.post(
            f"/api/v1/assignments/{a_src['id']}/transfer",
            headers=admin,
            json={"target_locker_id": shared_dst["id"]},
        ).status_code
        == 409
    )

    # Out-of-service target locker -> 409
    assert (
        client.post(
            f"/api/v1/assignments/{a_src['id']}/transfer",
            headers=admin,
            json={"target_locker_id": maint_dst["id"]},
        ).status_code
        == 409
    )


def test_transfer_rejects_technician_and_unauthenticated(client, admin):
    student = _create_student(client, admin, code="SYN-TECH1")
    src = _create_locker(client, admin, "TR-T1")
    dst = _create_locker(client, admin, "TR-T2")
    a1 = client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": student["id"], "locker_id": src["id"]},
    ).json()

    client.post(
        "/api/v1/users",
        headers=admin,
        json={"username": "tech-tr", "password": "Tech-password-123", "role": "technician"},
    )
    tech_token = client.post(
        "/api/v1/auth/login",
        json={"username": "tech-tr", "password": "Tech-password-123"},
    ).json()["access_token"]
    tech_headers = {"Authorization": "Bearer " + tech_token}

    assert (
        client.post(
            f"/api/v1/assignments/{a1['id']}/transfer",
            json={"target_locker_id": dst["id"]},
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"/api/v1/assignments/{a1['id']}/transfer",
            headers=tech_headers,
            json={"target_locker_id": dst["id"]},
        ).status_code
        == 403
    )


def test_seed_demo_data_without_admin_then_with_admin_and_partial_existing(db_factory):
    from sqlalchemy import delete, select

    from app.models import Role, Student, User
    from app.security import hash_password

    with db_factory() as db:
        # Remove seeded fixture admin and pre-create one synthetic student
        db.execute(delete(User))
        db.add(Student(student_code="SYN-001", full_name="Preexisting Student"))
        db.commit()

        first = seed_demo_data(db)
        assert first == {"students": 5, "lockers": 8, "assignments": 4, "repairs": 0}
        assert (
            db.scalar(select(Student.full_name).where(Student.student_code == "SYN-001"))
            == "Preexisting Student"
        )

    # Add an admin later and re-run seed: only the repair should be created
    with db_factory() as db:
        db.add(
            User(
                username="late-admin",
                password_hash=hash_password("Late-admin-pass-123"),
                role=Role.ADMIN,
            )
        )
        db.commit()

        second = seed_demo_data(db)
        assert second == {"students": 0, "lockers": 0, "assignments": 0, "repairs": 1}
