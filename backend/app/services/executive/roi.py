"""Programme ROI, FIN-08 (Phase 4 Batch 4.4; DECISION_LOG D-15, D-05, D-14, D-31).

``ROI = (attributable confirmed benefit − programme cost) ÷ programme cost``,
over one window, for the initiatives in the ROI scope:

* **Scope (D-15).** Initiatives carrying a tag named ``roiScope`` (any tag
  group; the match ignores case, spaces, hyphens and underscores, so
  "ROI scope" counts too) that the reader may see. The EA office's own cost is
  not part of it.
* **Cost — the denominator (FIN-06).** ``ppm_cost_lines.actual`` of those
  initiatives dated inside the window. A dateless line belongs to no window; it
  is counted apart (``undated_cost_lines``) so the gap is visible.
* **Benefit — the numerator.** Finance-confirmed actuals (FIN-01 and FIN-02)
  of financial benefits whose fiscal year is inside the window, counted only
  through Finance's allocations to in-scope initiatives (D-14): direct and
  contributing allocations, never the unallocated remainder, and never more
  than the actual. Planned amounts and the rationalization run-rate forecast
  never enter (D-31).
* **Currency (D-05).** Cost lines carry no currency: they are in the instance
  currency, which Finance attested as SAR. Only allocations of benefits in that
  same currency are counted; any other currency is listed under
  ``excluded_currencies`` with its amount and never converted.
* **Windows (D-15).** The fiscal year, and a rolling three fiscal years ending
  with it, side by side — benefits often land after the cost.

The result is **Not Available** (with a reason) when the reader may not see
amounts, no initiative is in scope, or the window holds no cost.

[FORK]
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.benefit import MEASUREMENT_FINANCIAL
from app.models.benefit_actual import CONFIRMED
from app.models.card import Card
from app.models.ppm_cost_line import PpmCostLine
from app.models.tag import CardTag, Tag
from app.services import benefits as svc
from app.services import semantics
from app.services.fiscal_year import fiscal_year_bounds

OK = "ok"
NOT_AVAILABLE = "not_available"
RESTRICTED = "restricted"

#: The tag that puts an initiative in the ROI scope (D-15), normalised.
ROI_SCOPE_TAG = "roiscope"
#: Fiscal years in the rolling window, the selected one included (D-15).
ROLLING_YEARS = 3


def normalise_tag_name(name: str | None) -> str:
    """``roiScope``, ``ROI scope``, ``roi-scope`` and ``roi_scope`` are one tag."""
    return "".join(ch for ch in (name or "").lower() if ch not in " -_")


def is_roi_scope_tag(name: str | None) -> bool:
    return normalise_tag_name(name) == ROI_SCOPE_TAG


@dataclass(frozen=True)
class Window:
    key: str
    first_fy: int
    last_fy: int

    def holds(self, fy: int | None) -> bool:
        return fy is not None and self.first_fy <= fy <= self.last_fy


def windows_for(fy: int) -> list[Window]:
    """The fiscal year and the rolling three fiscal years ending with it."""
    return [Window("fiscal_year", fy, fy), Window("rolling_3fy", fy - ROLLING_YEARS + 1, fy)]


async def scope_initiatives(
    db: AsyncSession, readable_clause: tuple[Any, ...]
) -> dict[uuid.UUID, str]:
    """In-scope initiatives the reader may see, id → name. ``readable_clause``
    is the caller's card read scope (module mode) over ``Card``. Archived ones
    stay: their past cost and benefit still belong to the windows they fell in."""
    rows = await db.execute(
        select(Card.id, Card.name, Tag.name)
        .join(CardTag, CardTag.card_id == Card.id)
        .join(Tag, Tag.id == CardTag.tag_id)
        .where(Card.type == semantics.type_key("delivery"), *readable_clause)
    )
    return {cid: name for cid, name, tag_name in rows.all() if is_roi_scope_tag(tag_name)}


async def window_costs(
    db: AsyncSession, initiative_ids: set[uuid.UUID], window: Window, start_month: int
) -> dict[uuid.UUID, float]:
    """FIN-06 per initiative: actual cost dated inside the window."""
    if not initiative_ids:
        return {}
    start, _ = fiscal_year_bounds(window.first_fy, start_month)
    _, end = fiscal_year_bounds(window.last_fy, start_month)
    rows = await db.execute(
        select(PpmCostLine.initiative_id, func.coalesce(func.sum(PpmCostLine.actual), 0.0))
        .where(
            PpmCostLine.initiative_id.in_(initiative_ids),
            PpmCostLine.date.is_not(None),
            PpmCostLine.date >= start,
            PpmCostLine.date < end,
        )
        .group_by(PpmCostLine.initiative_id)
    )
    return {iid: float(total or 0.0) for iid, total in rows.all()}


async def undated_cost_lines(db: AsyncSession, initiative_ids: set[uuid.UUID]) -> int:
    """Actual-cost lines of in-scope initiatives that carry no date."""
    if not initiative_ids:
        return 0
    count = await db.execute(
        select(func.count())
        .select_from(PpmCostLine)
        .where(
            PpmCostLine.initiative_id.in_(initiative_ids),
            PpmCostLine.date.is_(None),
            PpmCostLine.actual != 0,
        )
    )
    return int(count.scalar() or 0)


def window_benefits(
    bundles: list[svc.BenefitBundle],
    initiative_ids: set[uuid.UUID],
    window: Window,
    currency: str,
) -> tuple[dict[uuid.UUID, float], dict[str, float], int]:
    """Attributable confirmed benefit per in-scope initiative in ``currency``;
    the same in any other currency (never converted, never summed with it);
    and how many confirmed actuals contributed."""
    by_initiative: dict[uuid.UUID, float] = defaultdict(float)
    excluded: dict[str, float] = defaultdict(float)
    actuals = 0
    for bundle in bundles:
        b = bundle.benefit
        if b.measurement != MEASUREMENT_FINANCIAL or not b.currency:
            continue
        for actual in bundle.actuals:
            if actual.status != CONFIRMED or not window.holds(actual.fiscal_year):
                continue
            counted = False
            for alloc in bundle.allocations.get(actual.id, []):
                if alloc.card_id not in initiative_ids:
                    continue
                counted = True
                if b.currency == currency:
                    by_initiative[alloc.card_id] += alloc.amount
                else:
                    excluded[b.currency] += alloc.amount
            actuals += counted
    return dict(by_initiative), dict(excluded), actuals


def _r(value: float) -> float:
    return round(value, 2)


def _not_available(code: str, **extra: Any) -> dict[str, Any]:
    return {"status": NOT_AVAILABLE, "value": None, "reason": {"code": code, **extra}}


async def compute(
    db: AsyncSession,
    bundles: list[svc.BenefitBundle],
    readable_clause: tuple[Any, ...],
    *,
    fy: int,
    start_month: int,
    currency: str,
    can_view_costs: bool,
) -> dict[str, Any]:
    """FIN-08 for the selected fiscal year and the rolling window (D-15)."""
    base = {"kpi": "FIN-08", "currency": currency, "scope_tag": "roiScope"}
    if not can_view_costs:
        return {**base, "status": RESTRICTED, "windows": []}
    scope = await scope_initiatives(db, readable_clause)
    ids = set(scope)
    if not ids:
        return {
            **base,
            "status": NOT_AVAILABLE,
            "reason": {"code": "no_scope"},
            "initiatives_in_scope": 0,
            "windows": [],
        }

    out_windows = []
    for window in windows_for(fy):
        costs = await window_costs(db, ids, window, start_month)
        benefit, excluded, actual_count = window_benefits(bundles, ids, window, currency)
        cost_total = _r(sum(costs.values()))
        benefit_total = _r(sum(benefit.values()))
        result = (
            {"status": OK, "value": _r((benefit_total - cost_total) / cost_total * 100)}
            if cost_total > 0
            else _not_available("no_cost")
        )
        out_windows.append(
            {
                "key": window.key,
                "first_fiscal_year": window.first_fy,
                "last_fiscal_year": window.last_fy,
                **result,
                "cost": cost_total,
                "benefit": benefit_total,
                "net": _r(benefit_total - cost_total),
                "confirmed_actuals": actual_count,
                "excluded_currencies": [
                    {"currency": code, "amount": _r(amount)}
                    for code, amount in sorted(excluded.items())
                ],
                "initiatives": sorted(
                    (
                        {
                            "id": str(iid),
                            "name": scope[iid],
                            "path": f"/cards/{iid}",
                            "cost": _r(costs.get(iid, 0.0)),
                            "benefit": _r(benefit.get(iid, 0.0)),
                        }
                        for iid in ids
                        if costs.get(iid) or benefit.get(iid)
                    ),
                    key=lambda r: (-(r["benefit"] + r["cost"]), r["name"].lower()),
                ),
            }
        )
    headline = out_windows[0]
    return {
        **base,
        "status": headline["status"],
        "reason": headline.get("reason"),
        "initiatives_in_scope": len(ids),
        "undated_cost_lines": await undated_cost_lines(db, ids),
        "windows": out_windows,
    }
