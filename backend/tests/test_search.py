"""Registry and account list search, filters, and pagination."""

API = "/api/v1"


def post(client, admin, resource, payload):
    response = client.post(f"{API}/{resource}", headers=admin, json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_list_search_filters_and_pagination(client, admin):
    students = [
        post(client, admin, "students", {"student_code": code, "full_name": name})
        for code, name in [
            ("SEARCH-001", "Alex Example"),
            ("SEARCH-002", "Sam Example"),
            ("OTHER-003", "Alex Other"),
            ("HAS%CHAR", "Percent Student"),
            ("HAS_UNDERSCORE", "Underscore Student"),
        ]
    ]
    lockers = [
        post(client, admin, "lockers", {"locker_number": number, "location": location})
        for number, location in [
            ("SEARCH-A1", "North Hall"),
            ("SEARCH-A2", "North Hall"),
            ("OTHER-B1", "South Hall"),
            ("HAS%PERCENT", "Percent Hall"),
            ("HAS_UNDERSCORE", "Underscore Hall"),
        ]
    ]
    post(
        client,
        admin,
        "users",
        {
            "username": "student-search",
            "password": "Synthetic-password-123",
            "role": "student",
            "student_id": students[0]["id"],
        },
    )
    tech_account = post(
        client,
        admin,
        "users",
        {
            "username": "tech_under_score",
            "password": "Synthetic-password-123",
            "role": "technician",
        },
    )
    client.post(f"{API}/users/{tech_account['id']}/deactivate", headers=admin)
    assignments = [
        post(
            client,
            admin,
            "assignments",
            {"student_id": students[index]["id"], "locker_id": lockers[index]["id"]},
        )
        for index in range(2)
    ]

    assert [
        item["student_code"]
        for item in client.get(API + "/students?q=Example&offset=1&limit=1", headers=admin).json()
    ] == ["SEARCH-002"]
    assert [
        item["student_code"] for item in client.get(API + "/students?q=alex", headers=admin).json()
    ] == ["SEARCH-001", "OTHER-003"]
    assert [
        item["student_code"] for item in client.get(API + "/students?q=%25", headers=admin).json()
    ] == ["HAS%CHAR"]
    assert [
        item["student_code"] for item in client.get(API + "/students?q=_", headers=admin).json()
    ] == ["HAS_UNDERSCORE"]

    assert [
        item["locker_number"]
        for item in client.get(
            API + "/lockers?q=search&location=North%20Hall", headers=admin
        ).json()
    ] == ["SEARCH-A1", "SEARCH-A2"]
    assert [
        item["locker_number"]
        for item in client.get(
            API + "/lockers?q=hall&location=South%20Hall&status=available", headers=admin
        ).json()
    ] == ["OTHER-B1"]
    assert [
        item["locker_number"] for item in client.get(API + "/lockers?q=%25", headers=admin).json()
    ] == ["HAS%PERCENT"]
    assert [
        item["locker_number"] for item in client.get(API + "/lockers?q=_", headers=admin).json()
    ] == ["HAS_UNDERSCORE"]

    assert [
        item["username"]
        for item in client.get(
            API + "/users?q=search&role=student&is_active=true", headers=admin
        ).json()
    ] == ["student-search"]
    assert (
        client.get(API + "/users?role=technician&is_active=false", headers=admin).json()[0][
            "username"
        ]
        == "tech_under_score"
    )
    assert [item["username"] for item in client.get(API + "/users?q=_", headers=admin).json()] == [
        "tech_under_score"
    ]
    assert client.get(API + "/users?q=%25", headers=admin).json() == []
    assert client.get(API + "/users?role=invalid", headers=admin).status_code == 422
    assert client.get(API + "/users?is_active=invalid", headers=admin).status_code == 422

    filtered_assignments = client.get(
        API + f"/assignments?student_id={students[0]['id']}&locker_id={lockers[0]['id']}",
        headers=admin,
    )
    assert [item["id"] for item in filtered_assignments.json()] == [assignments[0]["id"]]
