"""Tests for health endpoints and administrator bootstrap CLI."""

import getpass

import pytest
from sqlalchemy import delete, select

from app import bootstrap
from app.db.models import Role, User


def test_health_and_readiness_endpoints(client):
    liveness = client.get("/api/v1/health")
    assert liveness.status_code == 200
    assert liveness.json()["status"] == "ok"

    readiness = client.get("/api/v1/health/ready")
    assert readiness.status_code == 200
    assert readiness.json()["status"] == "ready"


def test_bootstrap_refuses_when_active_admin_exists(db_factory, monkeypatch):
    monkeypatch.setattr(bootstrap, "SessionLocal", db_factory)
    with pytest.raises(SystemExit, match="already exists"):
        bootstrap.main()


def test_bootstrap_creates_first_admin_when_none_exists(db_factory, monkeypatch):
    with db_factory() as db:
        db.execute(delete(User))
        db.commit()

    monkeypatch.setattr(bootstrap, "SessionLocal", db_factory)
    monkeypatch.setattr("builtins.input", lambda _: "Root.Admin")
    monkeypatch.setattr(getpass, "getpass", lambda _: "Very-Secure-Pass-123")

    bootstrap.main()

    with db_factory() as db:
        created = db.scalar(select(User).where(User.username == "root.admin"))
        assert created is not None
        assert created.role == Role.ADMIN
        assert created.is_active is True


def test_bootstrap_rejects_mismatched_passwords(db_factory, monkeypatch):
    with db_factory() as db:
        db.execute(delete(User))
        db.commit()

    answers = iter(["First-Pass-1234", "Second-Pass-1234"])
    monkeypatch.setattr(bootstrap, "SessionLocal", db_factory)
    monkeypatch.setattr("builtins.input", lambda _: "root.admin")
    monkeypatch.setattr(getpass, "getpass", lambda _: next(answers))

    with pytest.raises(SystemExit, match="do not match"):
        bootstrap.main()
