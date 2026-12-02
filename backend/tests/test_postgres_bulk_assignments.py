"""PostgreSQL integration coverage for bulk assignment ending."""

import os

import pytest

pytestmark = pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="Set TEST_DATABASE_URL for PostgreSQL integration"
)
API = "/api/v1"


def test_postgres_bulk_end(client, admin):
    students = [
        client.post(
            API + "/students",
            headers=admin,
            json={"student_code": f"PG-BULK-{number}", "full_name": f"PG Bulk {number}"},
        ).json()
        for number in range(1, 3)
    ]
    lockers = [
        client.post(
            API + "/lockers",
            headers=admin,
            json={"locker_number": f"PG-BULK-{number}"},
        ).json()
        for number in range(1, 3)
    ]
    assignments = [
        client.post(
            API + "/assignments",
            headers=admin,
            json={"student_id": students[index]["id"], "locker_id": lockers[index]["id"]},
        ).json()
        for index in range(2)
    ]

    repair = client.post(
        API + "/repairs",
        headers=admin,
        json={"locker_id": lockers[1]["id"], "description": "PostgreSQL test repair"},
    )
    assert repair.status_code == 201
    ended = client.post(
        API + "/assignments/end-bulk",
        headers=admin,
        json={"assignment_ids": [assignment["id"] for assignment in assignments]},
    )
    assert ended.status_code == 200, ended.text
    assert [locker["status"] for locker in client.get(API + "/lockers", headers=admin).json()] == [
        "available",
        "maintenance",
    ]
