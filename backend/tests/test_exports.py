"""CSV export endpoints: permissions, content, and formula injection protection."""

import csv

import pytest
from fastapi.testclient import TestClient

from app.main import app

API = "/api/v1"


def login(client: TestClient, username: str, password: str) -> dict[str, str]:
    response = client.post(f"{API}/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def role_headers(
    client: TestClient, admin: dict[str, str], username: str, role: str
) -> dict[str, str]:
    student_id = None
    if role == "student":
        student = client.post(
            f"{API}/students",
            headers=admin,
            json={"student_code": f"EXPORT-{username}", "full_name": "Export Student"},
        )
        assert student.status_code == 201
        student_id = student.json()["id"]
    response = client.post(
        f"{API}/users",
        headers=admin,
        json={
            "username": username,
            "password": "Test-password-123",
            "role": role,
            "student_id": student_id,
        },
    )
    assert response.status_code == 201, response.text
    return login(client, username, "Test-password-123")


@pytest.fixture
def client():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from app.core.security import hash_password
    from app.db.database import Base, get_db
    from app.db.models import Role, User

    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(engine, expire_on_commit=False)

    with factory() as db:
        db.add(
            User(
                username="admin",
                password_hash=hash_password("Test-password-123"),
                role=Role.ADMIN,
            )
        )
        db.commit()

    def override_db():
        with factory() as db:
            yield db

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    engine.dispose()


def test_export_students_admin_only(client):
    admin = login(client, "admin", "Test-password-123")
    student_token = role_headers(client, admin, "student", "student")
    tech_token = role_headers(client, admin, "technician", "technician")

    # Admin can export
    response = client.get(f"{API}/students/export", headers=admin)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "students_export_" in response.headers["content-disposition"]

    # Student gets 403
    response = client.get(f"{API}/students/export", headers=student_token)
    assert response.status_code == 403
    assert "Administrator access required" in response.json()["detail"]

    # Technician gets 403
    response = client.get(f"{API}/students/export", headers=tech_token)
    assert response.status_code == 403
    assert "Administrator access required" in response.json()["detail"]

    # Unauthenticated gets 401
    response = client.get(f"{API}/students/export")
    assert response.status_code == 401


def test_export_lockers_admin_only(client):
    admin = login(client, "admin", "Test-password-123")
    student_token = role_headers(client, admin, "student", "student")
    tech_token = role_headers(client, admin, "technician", "technician")

    # Admin can export
    response = client.get(f"{API}/lockers/export", headers=admin)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "lockers_export_" in response.headers["content-disposition"]

    # Student gets 403
    response = client.get(f"{API}/lockers/export", headers=student_token)
    assert response.status_code == 403

    # Technician gets 403
    response = client.get(f"{API}/lockers/export", headers=tech_token)
    assert response.status_code == 403
    assert client.get(f"{API}/lockers/export").status_code == 401


def test_export_assignments_admin_only(client):
    admin = login(client, "admin", "Test-password-123")
    student_token = role_headers(client, admin, "student", "student")
    tech_token = role_headers(client, admin, "technician", "technician")

    # Admin can export
    response = client.get(f"{API}/assignments/export", headers=admin)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "assignments_export_" in response.headers["content-disposition"]

    # Student gets 403
    response = client.get(f"{API}/assignments/export", headers=student_token)
    assert response.status_code == 403

    # Technician gets 403
    response = client.get(f"{API}/assignments/export", headers=tech_token)
    assert response.status_code == 403
    assert client.get(f"{API}/assignments/export").status_code == 401


@pytest.mark.parametrize(
    "prefix,value",
    [
        ("=", "=1+1"),
        ("+", "+SUM(A1)"),
        ("-", "-1+2"),
        ("@", "@SUM(A1)"),
        ("\t", "\t1+1"),
        ("\r", "\r1+1"),
    ],
)
def test_csv_value_sanitizer_prefixes_formula_markers(prefix, value):
    from app.api.exports import _sanitize_csv_value

    assert _sanitize_csv_value(value) == "'" + value


def test_export_sanitizes_hyperlink_formula_in_full_name(client):
    admin = login(client, "admin", "Test-password-123")
    formula = '=HYPERLINK("https://example.invalid","click")'
    student = client.post(
        f"{API}/students",
        headers=admin,
        json={"student_code": "FORMULA-NAME", "full_name": formula},
    )
    assert student.status_code == 201

    response = client.get(f"{API}/students/export", headers=admin)
    rows = list(csv.reader(response.content.decode("utf-8-sig").splitlines()))
    exported_row = next(row for row in rows[1:] if row[0] == "FORMULA-NAME")
    assert exported_row[1] == "'" + formula


def test_export_students_content(client):
    admin = login(client, "admin", "Test-password-123")

    # Create test students
    client.post(
        f"{API}/students", json={"student_code": "S1", "full_name": "John Doe"}, headers=admin
    )
    client.post(
        f"{API}/students", json={"student_code": "S2", "full_name": "Jane Smith"}, headers=admin
    )

    response = client.get(f"{API}/students/export", headers=admin)
    assert response.status_code == 200

    content = response.content.decode("utf-8-sig")
    lines = content.strip().splitlines()
    assert lines[0] == "student_code,full_name"
    assert "S1,John Doe" in lines[1]
    assert "S2,Jane Smith" in lines[2]


def test_export_lockers_content(client):
    admin = login(client, "admin", "Test-password-123")

    # Create test lockers
    client.post(
        f"{API}/lockers", json={"locker_number": "A-101", "location": "Building A"}, headers=admin
    )
    client.post(f"{API}/lockers", json={"locker_number": "B-202", "location": None}, headers=admin)

    response = client.get(f"{API}/lockers/export", headers=admin)
    assert response.status_code == 200

    content = response.content.decode("utf-8-sig")
    lines = content.strip().splitlines()
    assert lines[0] == "locker_number,location,block,floor,locker_type,status"
    assert "A-101,Building A,,,,available" in lines[1]
    assert "B-202,,,,,available" in lines[2]


def test_export_assignments_content(client):
    admin = login(client, "admin", "Test-password-123")

    # Create student and locker
    student = client.post(
        f"{API}/students", json={"student_code": "S1", "full_name": "John Doe"}, headers=admin
    ).json()
    locker = client.post(
        f"{API}/lockers", json={"locker_number": "A-101", "location": "Building A"}, headers=admin
    ).json()

    # Create assignment
    client.post(
        f"{API}/assignments",
        json={"student_id": student["id"], "locker_id": locker["id"]},
        headers=admin,
    )

    # Test active_only=true (default)
    response = client.get(f"{API}/assignments/export", headers=admin)
    assert response.status_code == 200
    content = response.content.decode("utf-8-sig")
    lines = content.strip().splitlines()
    assert (
        lines[0]
        == "assignment_id,student_code,full_name,locker_number,location,started_at,ended_at"
    )
    assert "S1,John Doe,A-101,Building A" in lines[1]
    assert lines[1].endswith(",")  # ended_at is empty for active

    # Test active_only=false
    response = client.get(f"{API}/assignments/export?active_only=false", headers=admin)
    assert response.status_code == 200


def test_export_formula_injection_protection_students(client):
    admin = login(client, "admin", "Test-password-123")

    # Create students with formula injection attempts
    client.post(
        f"{API}/students",
        json={"student_code": "=1+1", "full_name": "Formula Student"},
        headers=admin,
    )
    client.post(
        f"{API}/students",
        json={"student_code": "@SUM(A1:A10)", "full_name": "At Student"},
        headers=admin,
    )
    client.post(
        f"{API}/students",
        json={"student_code": "+1-2-3", "full_name": "Plus Student"},
        headers=admin,
    )
    client.post(
        f"{API}/students",
        json={"student_code": "-2+2", "full_name": "Minus Student"},
        headers=admin,
    )
    client.post(
        f"{API}/students",
        json={"student_code": "NORMAL", "full_name": "Normal Student"},
        headers=admin,
    )

    response = client.get(f"{API}/students/export", headers=admin)
    assert response.status_code == 200

    content = response.content.decode("utf-8-sig")
    lines = content.strip().splitlines()
    assert lines[0] == "student_code,full_name"

    # Check that formula values are prefixed with single quote
    for line in lines[1:]:
        fields = line.split(",")
        student_code = fields[0]
        assert student_code.startswith("'") or student_code == "NORMAL", (
            f"Expected formula protection in {student_code}"
        )


def test_export_formula_injection_protection_lockers(client):
    admin = login(client, "admin", "Test-password-123")

    # Create lockers with formula injection attempts
    client.post(
        f"{API}/lockers",
        json={"locker_number": '=HYPERLINK("http://evil.com")', "location": "Evil"},
        headers=admin,
    )
    client.post(
        f"{API}/lockers", json={"locker_number": "NORMAL-LK", "location": "+formula"}, headers=admin
    )
    client.post(
        f"{API}/lockers", json={"locker_number": "ANOTHER", "location": "-injection"}, headers=admin
    )
    client.post(
        f"{API}/lockers", json={"locker_number": "THIRD", "location": "@malicious"}, headers=admin
    )

    response = client.get(f"{API}/lockers/export", headers=admin)
    assert response.status_code == 200

    content = response.content.decode("utf-8-sig")
    rows = list(csv.reader(content.splitlines()))
    assert rows[0] == ["locker_number", "location", "block", "floor", "locker_type", "status"]

    # Check that formula values are prefixed with single quote
    for locker_number, location, *_rest in rows[1:]:
        assert locker_number.startswith("'") or locker_number in (
            "NORMAL-LK",
            "ANOTHER",
            "THIRD",
        )
        if location and location[0] in ("=", "+", "-", "@"):
            assert location.startswith("'")


def test_export_formula_injection_protection_assignments(client):
    admin = login(client, "admin", "Test-password-123")

    # Create student and locker with formula injection attempts
    student = client.post(
        f"{API}/students", json={"student_code": "=EVIL", "full_name": "@PAYLOAD"}, headers=admin
    ).json()
    locker = client.post(
        f"{API}/lockers",
        json={"locker_number": "+INJECTION", "location": "-LOCATION"},
        headers=admin,
    ).json()

    client.post(
        f"{API}/assignments",
        json={"student_id": student["id"], "locker_id": locker["id"]},
        headers=admin,
    )

    response = client.get(f"{API}/assignments/export", headers=admin)
    assert response.status_code == 200

    content = response.content.decode("utf-8-sig")
    lines = content.strip().splitlines()
    assert (
        lines[0]
        == "assignment_id,student_code,full_name,locker_number,location,started_at,ended_at"
    )

    data_line = lines[1]
    fields = data_line.split(",")
    # student_code should be sanitized
    assert fields[1].startswith("'")
    # full_name should be sanitized
    assert fields[2].startswith("'")
    # locker_number should be sanitized
    assert fields[3].startswith("'")
    # location should be sanitized
    assert fields[4].startswith("'")


def test_export_empty_registries(client):
    admin = login(client, "admin", "Test-password-123")

    # Export empty students
    response = client.get(f"{API}/students/export", headers=admin)
    assert response.status_code == 200
    content = response.content.decode("utf-8-sig")
    assert content.strip() == "student_code,full_name"

    # Export empty lockers
    response = client.get(f"{API}/lockers/export", headers=admin)
    assert response.status_code == 200
    content = response.content.decode("utf-8-sig")
    assert content.strip() == "locker_number,location,block,floor,locker_type,status"

    # Export empty assignments
    response = client.get(f"{API}/assignments/export", headers=admin)
    assert response.status_code == 200
    content = response.content.decode("utf-8-sig")
    assert (
        content.strip()
        == "assignment_id,student_code,full_name,locker_number,location,started_at,ended_at"
    )


def test_export_assignments_active_only_filter(client):
    admin = login(client, "admin", "Test-password-123")

    # Create student and locker
    student = client.post(
        f"{API}/students", json={"student_code": "S1", "full_name": "John Doe"}, headers=admin
    ).json()
    locker = client.post(
        f"{API}/lockers", json={"locker_number": "A-101", "location": "Building A"}, headers=admin
    ).json()

    # Create active assignment
    client.post(
        f"{API}/assignments",
        json={"student_id": student["id"], "locker_id": locker["id"]},
        headers=admin,
    )

    # Create second student and locker
    student2 = client.post(
        f"{API}/students", json={"student_code": "S2", "full_name": "Jane Smith"}, headers=admin
    ).json()
    locker2 = client.post(
        f"{API}/lockers", json={"locker_number": "B-202", "location": "Building B"}, headers=admin
    ).json()

    # Create and end assignment
    assignment = client.post(
        f"{API}/assignments",
        json={"student_id": student2["id"], "locker_id": locker2["id"]},
        headers=admin,
    ).json()
    client.post(f"{API}/assignments/{assignment['id']}/end", headers=admin)

    # active_only=true (default) - only active
    response = client.get(f"{API}/assignments/export", headers=admin)
    content = response.content.decode("utf-8-sig")
    lines = content.strip().splitlines()
    assert len(lines) == 2  # header + 1 active
    assert "S1,John Doe" in lines[1]

    # active_only=false - all
    response = client.get(f"{API}/assignments/export?active_only=false", headers=admin)
    content = response.content.decode("utf-8-sig")
    lines = content.strip().splitlines()
    assert len(lines) == 3  # header + 2 assignments


def test_export_lockers_includes_block_floor_and_type(client):
    admin = login(client, "admin", "Test-password-123")
    created = client.post(
        f"{API}/lockers",
        headers=admin,
        json={
            "locker_number": "=EXPORT-1",
            "location": "Hall",
            "block": "C1",
            "floor": 2,
            "locker_type": "large_single_pin",
        },
    )
    assert created.status_code == 201, created.text
    client.post(f"{API}/lockers", headers=admin, json={"locker_number": "EXPORT-2"})

    response = client.get(f"{API}/lockers/export", headers=admin)
    rows = list(csv.reader(response.content.decode("utf-8-sig").splitlines()))
    assert rows[0] == ["locker_number", "location", "block", "floor", "locker_type", "status"]
    full = next(row for row in rows[1:] if row[0].endswith("EXPORT-1"))
    assert full == ["'=EXPORT-1", "Hall", "C1", "2", "large_single_pin", "available"]
    bare = next(row for row in rows[1:] if row[0] == "EXPORT-2")
    assert bare[2:5] == ["", "", ""]
