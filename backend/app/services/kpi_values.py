"""The recorded values of a KPI card: one reader for every report.

The standard and the GovOrg metamodel keep the measured value, the unit and the
direction under different field names. A report that names a field itself shows
nothing on the other one, so all of them read a KPI through :func:`read`.

A missing value is ``None``, never 0; a recorded 0 is a value.
"""

from __future__ import annotations

import math
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import KPI_CARD_TYPE, Card
from app.models.kpi_measurement import (
    KIND_PERIOD,
    STATUS_SUBMITTED,
    STATUS_VERIFIED,
    KpiMeasurement,
)
from app.services import semantics
from app.services.card_read_scope import CardReadScope, visible_type_clause

HIGHER = "higherIsBetter"
LOWER = "lowerIsBetter"
_DIRECTIONS = {HIGHER: HIGHER, LOWER: LOWER, "ascending": HIGHER, "descending": LOWER}


def number(value: Any) -> float | None:
    """A recorded number; empty text, a flag and anything unreadable are missing."""
    if value is None or isinstance(value, bool):
        return None
    try:
        found = float(value)
    except (TypeError, ValueError):
        return None
    return found if math.isfinite(found) else None


def unit(card: Card) -> str | None:
    value = (card.attributes or {}).get(semantics.field_key("kpi_unit"))
    return str(value) if value not in (None, "") else None


def direction(card: Card) -> str | None:
    """``higherIsBetter`` / ``lowerIsBetter``, whichever words the metamodel uses."""
    value = (card.attributes or {}).get(semantics.field_key("kpi_direction"))
    return _DIRECTIONS.get(value) if isinstance(value, str) else None


def read(card: Card) -> dict[str, Any]:
    held = card.attributes or {}
    return {
        "baseline": number(held.get("baselineValue")),
        "actual": number(held.get(semantics.field_key("kpi_actual"))),
        "target": number(held.get("targetValue")),
        "unit": unit(card),
        "direction": direction(card),
        "measured_on": held.get("lastMeasuredDate") or None,
        "target_on": held.get("targetValueDate") or None,
    }


def progress(values: dict[str, Any]) -> float | None:
    """How far the actual value has come from the baseline to the target, in
    percent; below 0 when it moved away. ``None`` when a value is missing, or
    when the target lies against the direction of the KPI."""
    start, actual, goal = values["baseline"], values["actual"], values["target"]
    if start is None or actual is None or goal is None or start == goal:
        return None
    if values["direction"] == (LOWER if goal > start else HIGHER):
        return None
    share: float = (actual - start) / (goal - start) * 100
    return round(share, 1)


async def scorecard(db: AsyncSession, scope: CardReadScope) -> dict[str, Any]:
    """Every KPI with its recorded values and what a second person verified.

    ``measurement`` says what stands behind the actual value: ``verified`` when
    it equals the latest period measurement and that one is verified,
    ``recorded`` when a value is on the card only, ``not_measured`` without one.
    """
    found = await db.execute(
        select(Card).where(
            Card.type == KPI_CARD_TYPE,
            Card.status == "ACTIVE",
            visible_type_clause(Card),
            *scope.where(Card, mode="inventory"),
        )
    )
    cards = sorted(found.scalars().all(), key=lambda c: (c.name.lower(), str(c.id)))
    rows = await db.execute(
        select(KpiMeasurement)
        .where(
            KpiMeasurement.kpi_card_id.in_([c.id for c in cards]),
            KpiMeasurement.kind == KIND_PERIOD,
            KpiMeasurement.status.in_((STATUS_SUBMITTED, STATUS_VERIFIED)),
        )
        .order_by(KpiMeasurement.period_end, KpiMeasurement.recorded_at)
    )
    latest = {m.kpi_card_id: m for m in rows.scalars().all()}
    out = []
    for card in cards:
        values, held = read(card), latest.get(card.id)
        if values["actual"] is None:
            measurement = "not_measured"
        elif held and held.status == STATUS_VERIFIED and held.value == values["actual"]:
            measurement = "verified"
        else:
            measurement = "recorded"
        out.append(
            {
                "id": str(card.id),
                "name": card.name,
                "type": card.type,
                **values,
                "progress": progress(values),
                "measurement": measurement,
                # The period value itself, which may differ from the card's.
                "period": held
                and {"key": held.period_key, "value": held.value, "status": held.status},
            }
        )
    return {
        "kpis": out,
        "summary": {
            "kpis": len(out),
            "measured": sum(r["actual"] is not None for r in out),
            "verified": sum(r["measurement"] == "verified" for r in out),
        },
    }
