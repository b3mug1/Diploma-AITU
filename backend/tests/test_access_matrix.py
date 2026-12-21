"""PA2 proof of concept: cross-role access matrix (Sketch 4, NFR-1).

Technical question: does every endpoint of the API keep data and actions
inside the caller's role and ownership, including endpoints added later?

The route list is read from the application itself, so a new endpoint is
checked automatically without editing this file.
"""

import re

import pytest
from fastapi.routing import APIRoute

from app.core.security import admin_user, current_user
from app.main import app

API = "/api/v1"
PASSWORD = "Test-password-123"
FORBIDDEN = {401, 403, 404}
SECRET_KEYS = {"password", "password_hash", "token", "token_hash", "access_token_digest"}


def _calls(dependant):
    for dependency in dependant.dependencies:
        yield dependency.call
        yield from _calls(dependency)


def _api_routes(routes):
    # Recent FastAPI versions keep included routers as lazy wrappers; expand them.
    for route in routes:
        if isinstance(route, APIRoute) or hasattr(route, "dependant"):
            yield route
        elif hasattr(route, "effective_candidates"):
            candidates = route.effective_candidates
            yield from _api_routes(candidates() if callable(candidates) else candidates)


def _routes(guard):
    for route in _api_routes(app.routes):
        if guard in set(_calls(route.dependant)):
            for method in sorted(set(route.methods) - {"HEAD", "OPTIONS"}):
                yield method, route.path


ADMIN_ROUTES = sorted(set(_routes(admin_user)))
PROTECTED_ROUTES = sorted(set(_routes(current_user)))


def _concrete(path, value=1):
    return re.sub(r"\{[^}]+\}", str(value), path)


def _account(client, admin, name, role, student_id=None):
    response = client.post(
        API + "/users",
        headers=admin,
        json={"username": name, "password": PASSWORD, "role": role, "student_id": student_id},
    )
    assert response.status_code == 201, response.text
    login = client.post(API + "/auth/login", json={"username": name, "password": PASSWORD})
    assert login.status_code == 200, login.text
    return response.json()["id"], {"Authorization": "Bearer " + login.json()["access_token"]}


@pytest.fixture
def matrix(client, admin):
    """Synthetic data: 2 students, 2 technicians, 2 lockers, a repair per student."""
    ids = {}
    headers = {"admin": admin}
    for key, code in (("student_a", "PA2-A"), ("student_b", "PA2-B")):
        student = client.post(
            API + "/students",
            headers=admin,
            json={"student_code": code, "full_name": f"Synthetic {code}"},
        ).json()
        locker = client.post(API + "/lockers", headers=admin, json={"locker_number": code}).json()
        client.post(
            API + "/assignments",
            headers=admin,
            json={"student_id": student["id"], "locker_id": locker["id"]},
        )
        ids[key] = {"student": student["id"], "locker": locker["id"]}
        _, headers[key] = _account(client, admin, key, "student", student["id"])
    for key in ("tech_a", "tech_b"):
        ids[key], headers[key] = _account(client, admin, key, "technician")
    for key, tech in (("student_a", "tech_a"), ("student_b", "tech_b")):
        repair = client.post(
            API + "/repairs",
            headers=headers[key],
            json={"locker_id": ids[key]["locker"], "description": "Synthetic stuck door"},
        )
        assert repair.status_code == 201, repair.text
        ids[key]["repair"] = repair.json()["id"]
        assigned = client.post(
            API + f"/repairs/{ids[key]['repair']}/assign",
            headers=admin,
            json={"technician_id": ids[tech]},
        )
        assert assigned.status_code == 200, assigned.text
    return ids, headers


def test_route_inventory_is_not_empty():
    # Guards against a silent pass if the dependency names change.
    assert len(ADMIN_ROUTES) >= 20
    assert len(PROTECTED_ROUTES) > len(ADMIN_ROUTES)


@pytest.mark.parametrize("role", ["student_a", "tech_a"])
def test_every_admin_route_rejects_other_roles(client, matrix, role):
    _, headers = matrix
    leaks = []
    for method, path in ADMIN_ROUTES:
        response = client.request(method, _concrete(path), headers=headers[role], json={})
        if response.status_code not in FORBIDDEN:
            leaks.append((method, path, response.status_code))
    assert leaks == [], f"{role} reached admin routes: {leaks}"


def test_every_protected_route_rejects_anonymous_calls(client, matrix):
    leaks = []
    for method, path in PROTECTED_ROUTES:
        response = client.request(method, _concrete(path), json={})
        if response.status_code != 401:
            leaks.append((method, path, response.status_code))
    assert leaks == [], f"anonymous calls were not rejected: {leaks}"


def test_students_and_technicians_cannot_reach_foreign_records(client, matrix):
    ids, headers = matrix
    foreign_repair = ids["student_b"]["repair"]
    foreign_locker = ids["student_b"]["locker"]

    for role in ("student_a", "tech_a"):
        assert (
            client.get(API + f"/repairs/{foreign_repair}", headers=headers[role]).status_code
            in FORBIDDEN
        )
        listed = client.get(API + "/repairs", headers=headers[role]).json()
        assert foreign_repair not in {item["id"] for item in listed}
        assert ids["student_a"]["repair"] in {item["id"] for item in listed}

    # A student cannot open a request for somebody else's locker.
    created = client.post(
        API + "/repairs",
        headers=headers["student_a"],
        json={"locker_id": foreign_locker, "description": "Synthetic foreign locker"},
    )
    assert created.status_code in FORBIDDEN

    # A technician cannot move a request that belongs to another technician.
    moved = client.patch(
        API + f"/repairs/{foreign_repair}/status",
        headers=headers["tech_a"],
        json={"status": "in_progress"},
    )
    assert moved.status_code in FORBIDDEN

    # Own profile and notifications never mention the other student.
    profile = client.get(API + "/profile", headers=headers["student_a"]).text
    assert "PA2-B" not in profile
    notices = client.get(API + "/notifications", headers=headers["student_a"]).text
    assert "PA2-B" not in notices


def _keys(value):
    if isinstance(value, dict):
        for key, item in value.items():
            yield key
            yield from _keys(item)
    elif isinstance(value, list):
        for item in value:
            yield from _keys(item)


def test_no_response_exposes_password_or_token_material(client, matrix):
    ids, headers = matrix
    exposed = []
    for method, path in PROTECTED_ROUTES:
        if method != "GET" or "/export" in path:
            continue
        for role in ("admin", "student_a", "tech_a"):
            response = client.get(
                _concrete(path, ids["student_a"]["repair"]), headers=headers[role]
            )
            if response.headers.get("content-type", "").startswith("application/json"):
                found = SECRET_KEYS & set(_keys(response.json()))
                if found:
                    exposed.append((path, role, sorted(found)))
    assert exposed == []
