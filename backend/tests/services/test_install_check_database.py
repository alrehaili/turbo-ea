"""``check-config --database`` against a real PostgreSQL: the driver's own
errors are told apart (wrong password, missing database, unreachable), and a
good connection reports the role, the owner and the schema revision."""

from __future__ import annotations

import os
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import quote

import pytest

from app.services import install_check as ic

BACKEND_DIR = Path(__file__).resolve().parents[2]
# Low-entropy on purpose: a random-looking literal reads as a leaked secret to gitleaks.
WRONG = "w" * 24


def _settings(**overrides) -> SimpleNamespace:
    values = dict(
        POSTGRES_USER=os.getenv("POSTGRES_USER", "turboea"),
        POSTGRES_PASSWORD=os.getenv("POSTGRES_PASSWORD", "turboea"),
        POSTGRES_HOST=os.getenv("POSTGRES_HOST", "localhost"),
        POSTGRES_PORT=os.getenv("POSTGRES_PORT", "5432"),
        POSTGRES_DB=os.getenv("TEST_POSTGRES_DB", "turboea_test"),
        POSTGRES_SSLMODE="prefer",
        POSTGRES_SSLROOTCERT="",
    )
    values.update(overrides)
    s = SimpleNamespace(**values)
    s.database_url = (
        f"postgresql+asyncpg://{quote(s.POSTGRES_USER, safe='')}:"
        f"{quote(s.POSTGRES_PASSWORD, safe='')}@{s.POSTGRES_HOST}:{s.POSTGRES_PORT}/{s.POSTGRES_DB}"
    )
    return s


@pytest.fixture
def database(test_engine):
    """Skips (or fails under TEST_DB_REQUIRED) exactly like the other DB tests."""
    return test_engine


async def test_a_good_connection_reports_role_and_schema(database):
    settings = _settings()
    checks = await ic.check_database(settings, BACKEND_DIR)
    assert not ic.failed(checks)
    first = checks[0]
    assert first.name == "database"
    assert first.message == f"signed in to '{settings.POSTGRES_DB}' as '{settings.POSTGRES_USER}'"
    assert [c for c in checks if c.name == "schema"]


async def test_a_wrong_password_is_an_authentication_failure(database):
    checks = await ic.check_database(_settings(POSTGRES_PASSWORD=WRONG), BACKEND_DIR)
    assert len(checks) == 1
    assert checks[0].level == ic.FAIL
    assert "authentication failed" in checks[0].message
    assert WRONG not in checks[0].message


async def test_a_missing_database_is_named(database):
    checks = await ic.check_database(_settings(POSTGRES_DB="turboea_no_such_db"), BACKEND_DIR)
    assert checks[0].level == ic.FAIL
    assert "database 'turboea_no_such_db' does not exist" in checks[0].message


async def test_a_closed_port_is_unreachable(database):
    checks = await ic.check_database(
        _settings(POSTGRES_HOST="127.0.0.1", POSTGRES_PORT="1"), BACKEND_DIR
    )
    assert checks[0].level == ic.FAIL
    assert "cannot reach PostgreSQL at 127.0.0.1:1" in checks[0].message
