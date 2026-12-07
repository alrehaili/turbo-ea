"""Integration Hub — sync status / drift dashboard (Wave 4 #11).

The consumable half of the Integration Hub: a single view of every configured
data source, its last sync, coverage (identity-mapped cards), and pending
changes / staleness. Built over the existing ServiceNow integration tables —
which already implement the staging + identity-map + field-level source-of-truth
pattern the plan wants to generalise.

Per plan.md #11 (and Turbo EA's own YAGNI guidance for the migration adapters),
the *generalised connector framework* and additional connectors are intentionally
deferred until a second real connector exists; this dashboard is source-shaped so
it can absorb them when they arrive.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.servicenow import (
    SnowConnection,
    SnowIdentityMap,
    SnowStagedRecord,
    SnowSyncRun,
)
from app.services.card_read_scope import CardReadScope

#: A source whose last SUCCESSFUL sync is older than this is stale. One value
#: for every source until connections carry their own cadence (fix plan Part 10).
STALE_AFTER_DAYS = 7

#: Run statuses written by ``servicenow_service``.
RUN_COMPLETED = "completed"
RUN_FAILED = "failed"
RUN_RUNNING = "running"

#: Health states, most specific first. A recent failure never reads healthy.
HEALTH_STATES = (
    "disabled",
    "never_synced",
    "running",
    "failed",
    "stale",
    "partial",
    "healthy",
)


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _run_errors(run: SnowSyncRun | None) -> int:
    stats = (run.stats or {}) if run is not None else {}
    try:
        return int(stats.get("errors") or 0)
    except (TypeError, ValueError):
        return 0


def connection_health(
    *,
    is_active: bool,
    latest: SnowSyncRun | None,
    last_success: SnowSyncRun | None,
    now: datetime,
    stale_after_days: int = STALE_AFTER_DAYS,
) -> tuple[str, int | None]:
    """``(health, days_since_success)`` for one source.

    Order: disabled → never synced → running → failed (the latest attempt failed,
    even after an older success) → stale (no success within the cadence, or none
    at all) → partial (last success recorded errors) → healthy.
    """
    success_at = _aware(
        (last_success.completed_at or last_success.started_at) if last_success else None
    )
    days = (now - success_at).days if success_at else None
    if not is_active:
        return "disabled", days
    if latest is None:
        return "never_synced", days
    if latest.status == RUN_RUNNING:
        return "running", days
    if latest.status == RUN_FAILED:
        return "failed", days
    if days is None or days > stale_after_days:
        return "stale", days
    if _run_errors(last_success) > 0:
        return "partial", days
    return "healthy", days


async def _latest_runs(db: AsyncSession, *where) -> dict[uuid.UUID, SnowSyncRun]:
    """The newest run per connection (optionally filtered) — one row each,
    via DISTINCT ON, instead of loading every run ever recorded."""
    rows = await db.execute(
        select(SnowSyncRun)
        .where(*where)
        .distinct(SnowSyncRun.connection_id)
        .order_by(SnowSyncRun.connection_id, SnowSyncRun.started_at.desc(), SnowSyncRun.id)
    )
    return {r.connection_id: r for r in rows.scalars().all()}


async def gather_integration_status(db: AsyncSession, *, read_scope: CardReadScope) -> dict:
    """One row per source connection: last attempt, last success, health,
    coverage and pending changes.

    ``mapped_cards`` counts only cards ``read_scope`` admits, so the coverage
    figure does not disclose how many hidden cards a connection maps.
    """
    conns = (await db.execute(select(SnowConnection))).scalars().all()

    last_run = await _latest_runs(db)
    last_ok = await _latest_runs(db, SnowSyncRun.status == RUN_COMPLETED)

    # Identity-map coverage (mapped cards) per connection.
    coverage: dict[uuid.UUID, int] = {}
    for cid, count in (
        await db.execute(
            select(SnowIdentityMap.connection_id, func.count())
            .join(Card, Card.id == SnowIdentityMap.card_id)
            .where(*read_scope.where(Card, mode="module"))
            .group_by(SnowIdentityMap.connection_id)
        )
    ).all():
        coverage[cid] = count

    # Pending staged records (drift awaiting review) per connection, via run join.
    pending: dict[uuid.UUID, int] = {}
    for cid, count in (
        await db.execute(
            select(SnowSyncRun.connection_id, func.count())
            .join(SnowStagedRecord, SnowStagedRecord.sync_run_id == SnowSyncRun.id)
            .where(SnowStagedRecord.status == "pending")
            .group_by(SnowSyncRun.connection_id)
        )
    ).all():
        pending[cid] = count

    now = datetime.now(timezone.utc)
    rows: list[dict] = []
    by_health = {state: 0 for state in HEALTH_STATES}
    total_pending = 0
    for c in conns:
        latest = last_run.get(c.id)
        success = last_ok.get(c.id)
        health, days_since_success = connection_health(
            is_active=bool(c.is_active),
            latest=latest,
            last_success=success,
            now=now,
            stale_after_days=c.sync_interval_days or STALE_AFTER_DAYS,
        )
        by_health[health] += 1
        attempt_at = _aware(latest.completed_at or latest.started_at) if latest else None
        success_at = _aware(success.completed_at or success.started_at) if success else None
        total_pending += pending.get(c.id, 0)
        rows.append(
            {
                "id": str(c.id),
                "name": c.name,
                "source_type": "servicenow",
                "is_active": c.is_active,
                "health": health,
                # The latest attempt, whatever its outcome.
                "last_sync_at": attempt_at.isoformat() if attempt_at else None,
                "last_sync_status": latest.status if latest else None,
                "last_error": latest.error_message
                if latest and latest.status == RUN_FAILED
                else None,
                # The latest attempt that completed.
                "last_success_at": success_at.isoformat() if success_at else None,
                "last_success_errors": _run_errors(success) if success else None,
                # Staleness counts from the last SUCCESS, never a failed attempt.
                "days_since_sync": days_since_success,
                "is_stale": health != "disabled"
                and (
                    days_since_success is None
                    or days_since_success > (c.sync_interval_days or STALE_AFTER_DAYS)
                ),
                "stale_after_days": c.sync_interval_days or STALE_AFTER_DAYS,
                "mapped_cards": coverage.get(c.id, 0),
                "pending_changes": pending.get(c.id, 0),
            }
        )

    rows.sort(key=lambda r: r["name"].lower())
    return {
        "summary": {
            "connections": len(conns),
            "stale_connections": sum(1 for r in rows if r["is_stale"]),
            "unhealthy_connections": by_health["failed"]
            + by_health["stale"]
            + by_health["never_synced"],
            "by_health": by_health,
            "pending_changes": total_pending,
            "mapped_cards": sum(coverage.values()),
            "stale_after_days": STALE_AFTER_DAYS,
        },
        "connections": rows,
    }
