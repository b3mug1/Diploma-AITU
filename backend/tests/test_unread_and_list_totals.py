"""Unread notification counter, list search and X-Total-Count header."""

import pytest

from tests.test_repairs import API, account


def setup_data(client, admin):
    students = [
        client.post(
            API + "/students", headers=admin, json={"student_code": code, "full_name": name}
        ).json()
        for code, name in [("T-001", "Alex Example"), ("T-002", "Sam Sample"), ("T-003", "Alex 3")]
    ]
    lockers = [
        client.post(
            API + "/lockers", headers=admin, json={"locker_number": number, "location": loc}
        ).json()
        for number, loc in [("L-1", "North"), ("L-2", "South"), ("L-3", "North")]
    ]
    for student, locker in zip(students, lockers):
        assert (
            client.post(
                API + "/assignments",
                headers=admin,
                json={"student_id": student["id"], "locker_id": locker["id"]},
            ).status_code
            == 201
        )
    return students, lockers


def test_unread_count_counts_only_own_unread(client, admin):
    students = [
        client.post(
            API + "/students", headers=admin, json={"student_code": code, "full_name": code}
        ).json()
        for code in ("U-1", "U-2")
    ]
    _, student = account(client, admin, "unread-student", "student", students[0]["id"])
    _, other = account(client, admin, "unread-other", "student", students[1]["id"])
    for student_row, number in zip(students, ("UL-1", "UL-2")):
        locker = client.post(API + "/lockers", headers=admin, json={"locker_number": number})
        client.post(
            API + "/assignments",
            headers=admin,
            json={"student_id": student_row["id"], "locker_id": locker.json()["id"]},
        )

    assert client.get(API + "/notifications/unread-count").status_code == 401
    own = client.get(API + "/notifications?unread_only=true", headers=student).json()
    assert own
    count = client.get(API + "/notifications/unread-count", headers=student).json()["count"]
    assert count == len(own)
    other_count = client.get(API + "/notifications/unread-count", headers=other).json()["count"]
    assert other_count == len(
        client.get(API + "/notifications?unread_only=true", headers=other).json()
    )

    marked = client.post(f"{API}/notifications/{own[0]['id']}/read", headers=student)
    assert marked.status_code == 200
    after = client.get(API + "/notifications/unread-count", headers=student).json()["count"]
    assert after == count - 1
    assert (
        client.get(API + "/notifications/unread-count", headers=other).json()["count"]
        == other_count
    )


def test_assignment_search_and_total_header(client, admin):
    students, _ = setup_data(client, admin)
    _, student = account(client, admin, "search-student", "student", students[1]["id"])
    _, tech = account(client, admin, "search-tech", "technician")

    page = client.get(API + "/assignments?limit=1", headers=admin)
    assert len(page.json()) == 1
    assert page.headers["X-Total-Count"] == "3"

    found = client.get(API + "/assignments?q=alex", headers=admin)
    assert {row["student_id"] for row in found.json()} == {students[0]["id"], students[2]["id"]}
    assert found.headers["X-Total-Count"] == "2"
    by_locker = client.get(API + "/assignments?q=north&limit=1", headers=admin)
    assert len(by_locker.json()) == 1
    assert by_locker.headers["X-Total-Count"] == "2"
    assert client.get(API + "/assignments?q=%25", headers=admin).headers["X-Total-Count"] == "0"

    # A student still only sees their own rows, whatever the search matches.
    own = client.get(API + "/assignments?q=alex", headers=student)
    assert own.json() == [] and own.headers["X-Total-Count"] == "0"
    own = client.get(API + "/assignments", headers=student)
    assert len(own.json()) == 1 and own.headers["X-Total-Count"] == "1"
    assert client.get(API + "/assignments", headers=tech).status_code == 403


@pytest.mark.usefixtures("manual_assignment")
def test_repair_search_and_total_header(client, admin):
    students, lockers = setup_data(client, admin)
    tech_id, tech = account(client, admin, "repair-tech", "technician")
    _, student = account(client, admin, "repair-student", "student", students[0]["id"])
    _, other = account(client, admin, "repair-other", "student", students[1]["id"])
    first = client.post(
        API + "/repairs",
        headers=student,
        json={"locker_id": lockers[0]["id"], "description": "Broken hinge"},
    ).json()
    client.post(
        API + "/repairs",
        headers=other,
        json={"locker_id": lockers[1]["id"], "description": "Stuck lock"},
    )
    client.post(
        API + f"/repairs/{first['id']}/assign", headers=admin, json={"technician_id": tech_id}
    )

    everything = client.get(API + "/repairs?limit=1", headers=admin)
    assert len(everything.json()) == 1 and everything.headers["X-Total-Count"] == "2"
    hinge = client.get(API + "/repairs?q=hinge", headers=admin)
    assert [row["id"] for row in hinge.json()] == [first["id"]]
    assert client.get(API + "/repairs?q=south", headers=admin).headers["X-Total-Count"] == "1"
    assert (
        client.get(API + "/repairs?q=l-1&status=assigned", headers=admin).headers["X-Total-Count"]
        == "1"
    )

    # Visibility is preserved: students and technicians only count their own repairs.
    mine = client.get(API + "/repairs?q=lock", headers=student)
    assert mine.json() == [] and mine.headers["X-Total-Count"] == "0"
    assert client.get(API + "/repairs", headers=student).headers["X-Total-Count"] == "1"
    assert client.get(API + "/repairs", headers=tech).headers["X-Total-Count"] == "1"
    assert client.get(API + "/repairs?q=stuck", headers=tech).headers["X-Total-Count"] == "0"
