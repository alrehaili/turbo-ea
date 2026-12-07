"""Integration health states and per-connection cadence (fix plan Part 10)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.models.servicenow import SnowSyncRun
from app.services.integration_status_service import STALE_AFTER_DAYS, connection_health

NOW = datetime(2026, 12, 7, 12, tzinfo=timezone.utc)


def _run(status: str, days_ago: int, errors: int = 0) -> SnowSyncRun:
    at = NOW - timedelta(days=days_ago)
    return SnowSyncRun(status=status, started_at=at, completed_at=at, stats={"errors": errors})


@pytest.mark.parametrize(
    ("kwargs", "expected"),
    [
        ({"is_active": False, "latest": None, "last_success": None}, ("disabled", None)),
        ({"is_active": True, "latest": None, "last_success": None}, ("never_synced", None)),
        (
            {"is_active": True, "latest": _run("running", 0), "last_success": _run("completed", 1)},
            ("running", 1),
        ),
        (
            # A failure after an older success is still a failure, never healthy.
            {"is_active": True, "latest": _run("failed", 0), "last_success": _run("completed", 1)},
            ("failed", 1),
        ),
        (
            {"is_active": True, "latest": _run("failed", 0), "last_success": None},
            ("failed", None),
        ),
        (
            {
                "is_active": True,
                "latest": _run("completed", 8),
                "last_success": _run("completed", 8),
            },
            ("stale", 8),
        ),
        (
            {
                "is_active": True,
                "latest": _run("completed", 2),
                "last_success": _run("completed", 2, errors=3),
            },
            ("partial", 2),
        ),
        (
            {
                "is_active": True,
                "latest": _run("completed", 7),
                "last_success": _run("completed", 7),
            },
            ("healthy", 7),
        ),
    ],
)
def test_each_health_state(kwargs, expected):
    assert connection_health(now=NOW, **kwargs) == expected


def test_default_cadence_is_seven_days():
    assert STALE_AFTER_DAYS == 7


def test_connection_cadence_overrides_the_default():
    run = _run("completed", 3)
    assert connection_health(
        is_active=True, latest=run, last_success=run, now=NOW, stale_after_days=2
    ) == ("stale", 3)
    old = _run("completed", 20)
    assert connection_health(
        is_active=True, latest=old, last_success=old, now=NOW, stale_after_days=30
    ) == ("healthy", 20)


def test_naive_timestamps_are_read_as_utc():
    at = (NOW - timedelta(days=1)).replace(tzinfo=None)
    run = SnowSyncRun(status="completed", started_at=at, completed_at=None, stats={})
    assert connection_health(is_active=True, latest=run, last_success=run, now=NOW) == (
        "healthy",
        1,
    )
