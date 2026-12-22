import os

os.environ.setdefault("DATABASE_URL", "sqlite://")
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password, login_limiter
from app.db.database import Base, get_db
from app.db.models import Role, User
from app.main import app


@pytest.fixture
def db_factory(request):
    import uuid

    from sqlalchemy import text
    from sqlalchemy.engine import make_url

    postgres_url = os.getenv("TEST_DATABASE_URL")
    control = None
    schema = "test_" + uuid.uuid4().hex
    if postgres_url:
        control = create_engine(postgres_url)
        with control.begin() as connection:
            connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        url = make_url(postgres_url).update_query_dict({"options": f"-csearch_path={schema}"})
        engine = create_engine(url)
    elif getattr(request, "param", None) == "sqlite_file":
        tmp_path = request.getfixturevalue("tmp_path")
        engine = create_engine(f"sqlite:///{tmp_path / 'concurrency.db'}")
    else:
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )

    @event.listens_for(engine, "connect")
    def foreign_keys(connection, _):
        if not postgres_url:
            connection.execute("PRAGMA foreign_keys=ON")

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
    yield factory
    engine.dispose()
    if control:
        with control.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        control.dispose()


@pytest.fixture
def client(db_factory):
    def override():
        with db_factory() as db:
            yield db

    login_limiter.clear()
    app.dependency_overrides[get_db] = override
    with TestClient(app) as client:
        yield client
    login_limiter.clear()
    app.dependency_overrides.clear()


@pytest.fixture
def admin(client):
    response = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "Test-password-123"},
    )
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["access_token"]}


@pytest.fixture
def manual_assignment(monkeypatch):
    """Keep new requests open, as when no technician is free, to test assigning by hand."""
    monkeypatch.setattr("app.api.repairs._auto_assign", lambda db, repair, actor: None)
