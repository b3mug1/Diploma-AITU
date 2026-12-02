"""PostgreSQL integration coverage for search and filters."""

import os

import pytest

pytestmark = pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="Set TEST_DATABASE_URL for PostgreSQL integration"
)
API = "/api/v1"


def test_postgres_search_filters(client, admin):
    students = [
        client.post(
            API + "/students",
            headers=admin,
            json={"student_code": f"PG-SEARCH-{number}", "full_name": f"PG Student {number}"},
        ).json()
        for number in range(1, 3)
    ]
    lockers = [
        client.post(
            API + "/lockers",
            headers=admin,
            json={"locker_number": f"PG-LOCKER-{number}", "location": "PG Hall"},
        ).json()
        for number in range(1, 3)
    ]
    percent_student = client.post(
        API + "/students",
        headers=admin,
        json={"student_code": "PG-HAS%CHAR", "full_name": "Percent"},
    ).json()
    underscore_student = client.post(
        API + "/students",
        headers=admin,
        json={"student_code": "PG-HAS_UNDERSCORE", "full_name": "Underscore"},
    ).json()
    percent_locker = client.post(
        API + "/lockers",
        headers=admin,
        json={"locker_number": "PG-HAS%CHAR", "location": "Percent"},
    ).json()
    underscore_locker = client.post(
        API + "/lockers",
        headers=admin,
        json={"locker_number": "PG-HAS_UNDERSCORE", "location": "Underscore"},
    ).json()
    for index in range(2):
        response = client.post(
            API + "/assignments",
            headers=admin,
            json={"student_id": students[index]["id"], "locker_id": lockers[index]["id"]},
        )
        assert response.status_code == 201
    username = client.post(
        API + "/users",
        headers=admin,
        json={
            "username": "pg_under_score",
            "password": "Synthetic-password-123",
            "role": "technician",
        },
    )
    assert username.status_code == 201

    assert len(client.get(API + "/students?q=pg-search", headers=admin).json()) == 2
    assert [item["id"] for item in client.get(API + "/students?q=%25", headers=admin).json()] == [
        percent_student["id"]
    ]
    assert [item["id"] for item in client.get(API + "/students?q=_", headers=admin).json()] == [
        underscore_student["id"]
    ]
    assert (
        len(client.get(API + "/lockers?q=pg-locker&location=PG%20Hall", headers=admin).json()) == 2
    )
    assert [item["id"] for item in client.get(API + "/lockers?q=%25", headers=admin).json()] == [
        percent_locker["id"]
    ]
    assert [item["id"] for item in client.get(API + "/lockers?q=_", headers=admin).json()] == [
        underscore_locker["id"]
    ]
    assert (
        client.get(API + "/users?q=admin&role=admin&is_active=true", headers=admin).json()[0][
            "username"
        ]
        == "admin"
    )
    assert [item["username"] for item in client.get(API + "/users?q=_", headers=admin).json()] == [
        "pg_under_score"
    ]
    assert client.get(API + "/users?q=%25", headers=admin).json() == []
    assert (
        len(
            client.get(
                API + f"/assignments?student_id={students[0]['id']}&locker_id={lockers[0]['id']}",
                headers=admin,
            ).json()
        )
        == 1
    )
