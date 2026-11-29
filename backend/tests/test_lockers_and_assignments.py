"""Tests for locker registry rules, status guards, and assignment lifecycle."""


def _auth_headers(client, admin, username, role, student_id=None):
    payload = {"username": username, "password": "Role-password-123", "role": role}
    if student_id is not None:
        payload["student_id"] = student_id
    assert client.post("/api/v1/users", headers=admin, json=payload).status_code == 201
    token = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": "Role-password-123"},
    ).json()["access_token"]
    return {"Authorization": "Bearer " + token}


def test_locker_creation_location_validation_and_status_filter(client, admin):
    # Incomplete block/floor/locker_type combination is rejected
    bad = client.post(
        "/api/v1/lockers",
        headers=admin,
        json={"locker_number": "LK-BAD", "block": "C1"},
    )
    assert bad.status_code == 422

    # Valid locker with complete location metadata
    ok = client.post(
        "/api/v1/lockers",
        headers=admin,
        json={
            "locker_number": "LK-101",
            "location": "Block C1, Floor 1",
            "block": "C1",
            "floor": 1,
            "locker_type": "small_single_key",
        },
    )
    assert ok.status_code == 201
    assert ok.json()["status"] == "available"

    # Duplicate locker number -> 409
    dup = client.post(
        "/api/v1/lockers",
        headers=admin,
        json={"locker_number": "LK-101"},
    )
    assert dup.status_code == 409

    # Status filter returns only matching lockers
    available = client.get("/api/v1/lockers?status=available", headers=admin).json()
    assert any(item["locker_number"] == "LK-101" for item in available)


def test_locker_status_guards(client, admin):
    student = client.post(
        "/api/v1/students",
        headers=admin,
        json={"student_code": "LK-S1", "full_name": "Guard Student"},
    ).json()
    locker = client.post(
        "/api/v1/lockers",
        headers=admin,
        json={"locker_number": "LK-201"},
    ).json()

    # Cannot mark occupied manually without an assignment
    assert (
        client.patch(
            f"/api/v1/lockers/{locker['id']}/status",
            headers=admin,
            json={"status": "occupied"},
        ).status_code
        == 409
    )

    assignment = client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": student["id"], "locker_id": locker["id"]},
    ).json()

    # Cannot change to available while assignment is active
    assert (
        client.patch(
            f"/api/v1/lockers/{locker['id']}/status",
            headers=admin,
            json={"status": "available"},
        ).status_code
        == 409
    )

    # Open repair prevents returning to available after ending assignment
    client.post(
        "/api/v1/repairs",
        headers=admin,
        json={"locker_id": locker["id"], "description": "Door jammed on LK-201"},
    )
    ended = client.post(f"/api/v1/assignments/{assignment['id']}/end", headers=admin)
    assert ended.status_code == 200
    assert ended.json()["ended_at"] is not None
    assert (
        client.get(f"/api/v1/lockers/{locker['id']}", headers=admin).json()["status"]
        == "maintenance"
    )
    assert (
        client.patch(
            f"/api/v1/lockers/{locker['id']}/status",
            headers=admin,
            json={"status": "available"},
        ).status_code
        == 409
    )


def test_locker_and_assignment_role_scoping(client, admin):
    s1 = client.post(
        "/api/v1/students",
        headers=admin,
        json={"student_code": "SC-1", "full_name": "Scoped One"},
    ).json()
    s2 = client.post(
        "/api/v1/students",
        headers=admin,
        json={"student_code": "SC-2", "full_name": "Scoped Two"},
    ).json()
    s1_headers = _auth_headers(client, admin, "scoped-s1", "student", s1["id"])
    tech_headers = _auth_headers(client, admin, "scoped-tech", "technician")

    l1 = client.post("/api/v1/lockers", headers=admin, json={"locker_number": "SC-101"}).json()
    l2 = client.post("/api/v1/lockers", headers=admin, json={"locker_number": "SC-102"}).json()

    client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": s1["id"], "locker_id": l1["id"]},
    )
    client.post(
        "/api/v1/assignments",
        headers=admin,
        json={"student_id": s2["id"], "locker_id": l2["id"]},
    )

    # Student can read their assigned locker, but not another student's locker (returns 404)
    assert client.get(f"/api/v1/lockers/{l1['id']}", headers=s1_headers).status_code == 200
    assert client.get(f"/api/v1/lockers/{l2['id']}", headers=s1_headers).status_code == 404

    # Student sees only their own assignments; technician is denied
    s1_assignments = client.get("/api/v1/assignments", headers=s1_headers).json()
    assert len(s1_assignments) == 1
    assert s1_assignments[0]["student_id"] == s1["id"]
    assert client.get("/api/v1/assignments", headers=tech_headers).status_code == 403

    # Technician cannot read unassigned locker (returns 404) until repair is assigned to them
    assert client.get(f"/api/v1/lockers/{l2['id']}", headers=tech_headers).status_code == 404
    repair = client.post(
        "/api/v1/repairs",
        headers=admin,
        json={"locker_id": l2["id"], "description": "Lock cylinder stuck"},
    ).json()
    tech_id = next(
        u["id"]
        for u in client.get("/api/v1/users", headers=admin).json()
        if u["username"] == "scoped-tech"
    )
    client.post(
        f"/api/v1/repairs/{repair['id']}/assign",
        headers=admin,
        json={"technician_id": tech_id},
    )
    assert client.get(f"/api/v1/lockers/{l2['id']}", headers=tech_headers).status_code == 200
