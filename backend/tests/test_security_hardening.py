"""Regression tests for rate limiting, bulk bounds, and OpenAPI docs toggling."""

import importlib

from fastapi.testclient import TestClient

from app import main
from app.core import config
from app.core.security import login_limiter


def test_login_rate_limits_repeated_failures_by_username_and_ip(client):
    for _ in range(config.LOGIN_RATE_LIMIT_ATTEMPTS):
        response = client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "Wrong-password-123"},
        )
        assert response.status_code == 401

    blocked = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "Test-password-123"},
    )
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers


def test_login_rate_limit_isolates_distinct_forwarded_ips_for_other_users(client):
    with TestClient(main.app, client=("127.0.0.1", 50000)) as proxied_client:
        for attempt in range(config.LOGIN_RATE_LIMIT_ATTEMPTS):
            response = proxied_client.post(
                "/api/v1/auth/login",
                headers={"X-Real-IP": "198.51.100.10"},
                json={"username": f"unknown_{attempt}", "password": "Wrong-password-123"},
            )
            assert response.status_code == 401

        blocked_ip = proxied_client.post(
            "/api/v1/auth/login",
            headers={"X-Real-IP": "198.51.100.10"},
            json={"username": "admin", "password": "Test-password-123"},
        )
        assert blocked_ip.status_code == 429

        other_ip = proxied_client.post(
            "/api/v1/auth/login",
            headers={"X-Real-IP": "198.51.100.20"},
            json={"username": "admin", "password": "Test-password-123"},
        )
        assert other_ip.status_code == 200


def test_login_ignores_spoofed_real_ip_from_untrusted_public_peer(client):
    with TestClient(main.app, client=("203.0.113.5", 50000)) as direct_client:
        for attempt in range(config.LOGIN_RATE_LIMIT_ATTEMPTS):
            response = direct_client.post(
                "/api/v1/auth/login",
                headers={"X-Real-IP": f"198.51.100.{attempt + 1}"},
                json={"username": f"unknown_{attempt}", "password": "Wrong-password-123"},
            )
            assert response.status_code == 401

        blocked = direct_client.post(
            "/api/v1/auth/login",
            headers={"X-Real-IP": "198.51.100.99"},
            json={"username": "admin", "password": "Test-password-123"},
        )
        assert blocked.status_code == 429


def test_change_password_rate_limits_repeated_wrong_current_password(client, admin):
    for _ in range(config.LOGIN_RATE_LIMIT_ATTEMPTS):
        response = client.post(
            "/api/v1/auth/change-password",
            headers=admin,
            json={"current_password": "Wrong-password-123", "new_password": "New-password-1234"},
        )
        assert response.status_code == 400

    blocked = client.post(
        "/api/v1/auth/change-password",
        headers=admin,
        json={"current_password": "Test-password-123", "new_password": "New-password-1234"},
    )
    assert blocked.status_code == 429


def test_bulk_end_rejects_oversized_assignment_id_list(client, admin):
    response = client.post(
        "/api/v1/assignments/end-bulk",
        headers=admin,
        json={"assignment_ids": list(range(1, 502))},
    )
    assert response.status_code == 422


def test_openapi_docs_can_be_disabled_via_env(monkeypatch):
    monkeypatch.setenv("ENABLE_DOCS", "false")
    importlib.reload(config)
    reloaded = importlib.reload(main)
    try:
        assert reloaded.app.docs_url is None
        assert reloaded.app.redoc_url is None
        assert reloaded.app.openapi_url is None
    finally:
        monkeypatch.delenv("ENABLE_DOCS", raising=False)
        importlib.reload(config)
        importlib.reload(main)
        login_limiter.clear()
