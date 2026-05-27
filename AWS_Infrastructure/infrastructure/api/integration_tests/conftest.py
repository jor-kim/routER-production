"""Shared fixtures for live API checks against a deployed stack.

Configuration is read from ``integration_tests/.env`` (copy from ``.env.example``).
Existing process environment variables take precedence over ``.env``.
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest
import requests
from dotenv import load_dotenv

_ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(_ENV_PATH)


@pytest.fixture(scope="session")
def api_base_url() -> str:
    raw = os.environ.get("API_BASE_URL", "").strip().rstrip("/")
    if not raw:
        pytest.skip(
            f"Set API_BASE_URL in {_ENV_PATH} (see .env.example).",
        )
    return raw


@pytest.fixture(scope="session")
def session() -> requests.Session:
    s = requests.Session()
    s.headers.update({"Accept": "application/json"})
    return s


@pytest.fixture(scope="session")
def id_token() -> str | None:
    t = os.environ.get("API_ID_TOKEN", "").strip()
    return t or None
