"""Smoke tests against the deployed API Gateway + Lambda stack."""

from __future__ import annotations

import os

import pytest
import requests


def _schema_ok(session: requests.Session, api_base_url: str) -> bool:
    r = session.get(f"{api_base_url}/health/database", timeout=30)
    if r.status_code != 200:
        return False
    return bool(r.json().get("schemaOk"))


def test_health_ok(session: requests.Session, api_base_url: str) -> None:
    r = session.get(f"{api_base_url}/health", timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "status" in data
    assert data["status"] in ("ok", "healthy")
    assert "timestamp" in data


def test_health_database_schema_report(session: requests.Session, api_base_url: str) -> None:
    """Lambda checks information_schema vs init.sql table list (no auth)."""
    r = session.get(f"{api_base_url}/health/database", timeout=30)
    assert r.status_code in (200, 503), r.text
    data = r.json()
    assert "schemaOk" in data
    assert isinstance(data["schemaOk"], bool)
    assert isinstance(data["missingTables"], list)
    assert isinstance(data["presentTables"], list)
    if r.status_code == 503:
        assert "error" in data


def test_validate_key_requires_key(session: requests.Session, api_base_url: str) -> None:
    r = session.post(f"{api_base_url}/auth/validate-key", json={}, timeout=30)
    assert r.status_code == 400
    body = r.json()
    assert "error" in body
    assert "key" in body["error"].lower()


def test_validate_key_rejects_unknown_key(session: requests.Session, api_base_url: str) -> None:
    """Needs ``contracts`` and related tables; otherwise Lambda throws 502 (see CloudWatch)."""
    if not _schema_ok(session, api_base_url):
        r = session.get(f"{api_base_url}/health/database", timeout=30)
        detail = r.json() if r.ok else {}
        pytest.skip(
            "Database schema incomplete — apply infrastructure/db/init.sql. "
            f"missingTables={detail.get('missingTables')!r}",
        )
    r = session.post(
        f"{api_base_url}/auth/validate-key",
        json={"key": "__integration_test_unknown_key__"},
        timeout=30,
    )
    assert r.status_code == 400, r.text
    assert r.json().get("error") == "Invalid key"


def test_protected_route_without_token_returns_401(session: requests.Session, api_base_url: str) -> None:
    r = session.get(f"{api_base_url}/hospitals", timeout=30)
    assert r.status_code == 401


@pytest.mark.skipif(
    not os.environ.get("API_ID_TOKEN"),
    reason="Set API_ID_TOKEN in integration_tests/.env to run authenticated checks.",
)
def test_auth_me_with_token(session: requests.Session, api_base_url: str, id_token: str | None) -> None:
    assert id_token
    r = session.get(
        f"{api_base_url}/auth/me",
        headers={"Authorization": f"Bearer {id_token}"},
        timeout=30,
    )
    if r.status_code == 401:
        pytest.fail(
            "401 Unauthorized — API Gateway rejected the JWT. Use a fresh Cognito ID token "
            "(not access token), same user pool as the API, no 'Bearer ' prefix inside API_ID_TOKEN, "
            "and token not expired.",
        )
    assert r.status_code in (200, 404), r.text
    data = r.json()
    if r.status_code == 404:
        assert "error" in data
    else:
        assert "user_id" in data or "cognito_sub" in data


@pytest.mark.skipif(
    not os.environ.get("API_ID_TOKEN"),
    reason="Set API_ID_TOKEN in integration_tests/.env to run authenticated checks.",
)
def test_list_hospitals_with_token(session: requests.Session, api_base_url: str, id_token: str | None) -> None:
    assert id_token
    r = session.get(
        f"{api_base_url}/hospitals",
        headers={"Authorization": f"Bearer {id_token}"},
        timeout=30,
    )
    if r.status_code == 401:
        pytest.fail(
            "401 Unauthorized — API Gateway rejected the JWT. Use a fresh Cognito ID token "
            "(not access token), same user pool as the API, no 'Bearer ' prefix inside API_ID_TOKEN, "
            "and token not expired.",
        )
    assert r.status_code == 200, r.text
    assert isinstance(r.json(), list)
