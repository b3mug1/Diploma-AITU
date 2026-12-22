"""Accounts and technicians are handed out without manual work by the administrator."""

API = "/api/v1"


def _technician(client, admin, username):
    body = {"username": username, "password": "synthetic-password-1", "role": "technician"}
    return client.post(API + "/users", json=body, headers=admin).json()["id"]


def _repair(client, admin, number):
    locker = client.post(API + "/lockers", json={"locker_number": number}, headers=admin).json()
    body = {"locker_id": locker["id"], "description": "Synthetic fault"}
    return client.post(API + "/repairs", json=body, headers=admin).json()


def test_new_requests_go_to_the_least_loaded_technician(client, admin):
    assert _repair(client, admin, "A-0")["status"] == "open"  # nobody to give it to
    first = _technician(client, admin, "tech_one")
    second = _technician(client, admin, "tech_two")
    repairs = [_repair(client, admin, f"A-{n}") for n in (1, 2, 3)]
    assert [item["technician_id"] for item in repairs] == [first, second, first]
    assert {item["status"] for item in repairs} == {"assigned"}


def test_students_without_accounts_get_one_with_a_working_password(client, admin):
    for n in range(2):
        body = {"full_name": f"Synthetic Student {n}", "student_code": f"SYN-{n}"}
        assert client.post(API + "/students", json=body, headers=admin).status_code == 201

    response = client.post(API + "/users/student-accounts", json={}, headers=admin)
    assert response.status_code == 201
    assert response.headers["cache-control"] == "no-store"
    issued = response.json()
    assert [item["username"] for item in issued["accounts"]] == ["syn-0", "syn-1"]
    assert len({item["password"] for item in issued["accounts"]}) == 2
    assert issued["remaining"] == 0

    account = issued["accounts"][0]
    credentials = {"username": account["username"], "password": account["password"]}
    assert client.post(API + "/auth/login", json=credentials).status_code == 200
    again = client.post(API + "/users/student-accounts", json={}, headers=admin)
    assert again.json()["accounts"] == []
