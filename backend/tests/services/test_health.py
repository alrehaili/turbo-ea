"""``/api/health`` follows the database; ``/api/health/live`` never does."""

from __future__ import annotations

import asyncio
import logging

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import APP_VERSION
from app.services import health
from app.services.health import DatabaseProbe


class FakeSessions:
    """Stands in for the session factory; counts the checks that reach it."""

    def __init__(self, error: Exception | None = None, delay: float = 0) -> None:
        self.error, self.delay, self.checks = error, delay, 0

    def __call__(self) -> FakeSessions:
        return self

    async def __aenter__(self) -> FakeSessions:
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    async def execute(self, _statement: object) -> None:
        self.checks += 1
        await asyncio.sleep(self.delay)
        if self.error:
            raise self.error


@pytest.fixture
async def http():
    from app.main import app

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def _use(monkeypatch, sessions: FakeSessions) -> None:
    monkeypatch.setattr(health, "database_probe", DatabaseProbe(sessions))


async def test_health_is_ok_while_the_database_answers(http, monkeypatch):
    sessions = FakeSessions()
    _use(monkeypatch, sessions)
    resp = await http.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "version": APP_VERSION}
    assert sessions.checks == 1


async def test_health_is_503_without_the_database_and_hides_the_reason(http, monkeypatch):
    _use(monkeypatch, FakeSessions(OSError("db.internal:5432 refused")))
    resp = await http.get("/api/health")
    assert resp.status_code == 503
    assert resp.json() == {"status": "database_unavailable", "version": APP_VERSION}


async def test_live_is_ok_without_the_database(http, monkeypatch):
    sessions = FakeSessions(OSError("refused"))
    _use(monkeypatch, sessions)
    resp = await http.get("/api/health/live")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "version": APP_VERSION}
    assert sessions.checks == 0


async def test_a_database_that_hangs_counts_as_unreachable():
    probe = DatabaseProbe(FakeSessions(delay=5), timeout=0.02)
    assert await asyncio.wait_for(probe.reachable(), 2) is False


async def test_many_callers_cost_one_check():
    sessions = FakeSessions(delay=0.01)
    probe = DatabaseProbe(sessions, keep=60)
    assert await asyncio.gather(*(probe.reachable() for _ in range(20))) == [True] * 20
    assert sessions.checks == 1


async def test_an_outage_is_logged_once_and_the_recovery_is_seen(caplog):
    sessions = FakeSessions(OSError("db.internal refused"))
    probe = DatabaseProbe(sessions, keep=0)
    with caplog.at_level(logging.INFO, logger=health.__name__):
        assert [await probe.reachable(), await probe.reachable()] == [False, False]
        sessions.error = None
        assert [await probe.reachable(), await probe.reachable()] == [True, True]
    assert [r.message for r in caplog.records] == [
        "The database does not answer: OSError",
        "The database answers again",
    ]
