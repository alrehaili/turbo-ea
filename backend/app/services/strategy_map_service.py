"""Strategy-to-Execution traversal.

Powers the **Executive Strategy Map** (``GET /reports/strategy-map``): one
traceable chain per strategic objective —

    Objective → (Business Capability) → Initiative → Application

assembled from the default metamodel relation types. PPM health/budget is read
opportunistically off the Initiative card's own attributes (``costBudget`` /
``costActual`` / lifecycle), so the view works with or without the PPM module.

KPIs/outcomes come from the first-class ``kpi`` field on the Objective card
type (migration 158). The legacy ``outcome`` / ``targetMetric`` /
``successMetric`` attribute keys are still read as fallbacks so values captured
before the field existed keep rendering.

Cancelled work delivers nothing: it is listed beside its objective and counted
nowhere, by the same rule as the Strategy Contribution report
(``govorg_reports.strategy.objective_paths``). Proposed, active, suspended and
completed work counts. Each initiative and its budget count once, however many
objectives it serves.

The traversal degrades gracefully on customised metamodels: it keys off the
built-in relation-type keys but simply yields empty branches when they are
absent rather than erroring.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.ppm_status_report import PpmStatusReport
from app.models.relation import Relation
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import Graph, by_name
from app.services.govorg_reports.strategy import cancelled, objective_paths
from app.services.lifecycle import lifecycle_in_effect_sql

# Built-in relation-type keys that wire the strategy chain together.

# Objective attribute keys we treat as a KPI/outcome, in priority order.
_KPI_KEYS = ("kpi", "outcome", "targetMetric", "successMetric")


def _kpi(card: Card) -> str | None:
    attrs = card.attributes or {}
    for key in _KPI_KEYS:
        val = attrs.get(key)
        if val:
            return str(val)
    return None


def _num_attr(card: Card, key: str) -> float | None:
    val = (card.attributes or {}).get(key)
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


# RAG severity order — the overall initiative health is the worst dimension of
# its latest PPM status report.
_HEALTH_RANK = {"onTrack": 0, "atRisk": 1, "offTrack": 2}
_HEALTH_BY_RANK = {0: "onTrack", 1: "atRisk", 2: "offTrack"}


def _overall_health(report: PpmStatusReport) -> str:
    """Worst of schedule / cost / scope health on a status report."""
    worst = max(
        _HEALTH_RANK.get(report.schedule_health, 0),
        _HEALTH_RANK.get(report.cost_health, 0),
        _HEALTH_RANK.get(report.scope_health, 0),
    )
    return _HEALTH_BY_RANK[worst]


async def _latest_health_by_initiative(db: AsyncSession) -> dict[uuid.UUID, str]:
    """Map each initiative to the overall RAG of its most recent status report.

    Degrades gracefully when the PPM module is unused — no reports means an
    empty map, so initiatives simply carry ``health = None`` on the map.
    """
    res = await db.execute(
        select(PpmStatusReport).order_by(
            PpmStatusReport.report_date.desc(), PpmStatusReport.created_at.desc()
        )
    )
    health: dict[uuid.UUID, str] = {}
    for report in res.scalars().all():
        # Rows arrive newest-first, so the first seen per initiative is latest.
        if report.initiative_id not in health:
            health[report.initiative_id] = _overall_health(report)
    return health


def _lifecycle_status(card: Card) -> str | None:
    """Best-effort current lifecycle phase / status string for a card."""
    if card.status and card.status != "ACTIVE":
        return card.status
    lc = card.lifecycle or {}
    # Prefer an explicit phase marker if the metamodel sets one.
    for key in ("phase", "status", "current"):
        if lc.get(key):
            return str(lc[key])
    return None


async def gather_strategy_map(
    db: AsyncSession,
    *,
    read_scope: CardReadScope,
    can_view_costs: bool,
    cost_card_ids: frozenset[uuid.UUID] = frozenset(),
) -> dict:
    """Assemble the objective → capability → initiative → application chains.

    Only cards ``read_scope`` admits appear. Money follows the cost rule used
    by the card endpoints: an initiative's budget / actual is shown when the
    caller holds ``costs.view`` (``can_view_costs``) or has cost access to that
    card (``cost_card_ids``, the stakeholder bypass). The portfolio totals sum
    many cards, so — like the cost reports — they need ``costs.view`` itself;
    otherwise they are ``None`` and the summary says ``costs_restricted``.
    """
    cards_res = await db.execute(
        select(Card).where(Card.status == "ACTIVE", *read_scope.where(Card, mode="module"))
    )
    card_map: dict[uuid.UUID, Card] = {c.id: c for c in cards_res.scalars().all()}

    rels_res = await db.execute(select(Relation).where(lifecycle_in_effect_sql(Relation)))
    relations = list(rels_res.scalars().all())

    health_by_init = await _latest_health_by_initiative(db)

    # Index relations by type for the directed lookups we need.
    # obj_bc[objective_id] -> {bc_id}
    obj_bc: dict[uuid.UUID, set[uuid.UUID]] = {}
    # init_bc[initiative_id] -> {bc_id}
    init_bc: dict[uuid.UUID, set[uuid.UUID]] = {}
    # init_app[initiative_id] -> {app_id}
    init_app: dict[uuid.UUID, set[uuid.UUID]] = {}

    shown = [r for r in relations if r.source_id in card_map and r.target_id in card_map]
    for obj_id, cap_id, _r in semantics.linked("objective_capability", shown):
        obj_bc.setdefault(obj_id, set()).add(cap_id)
    # objective -> the work that delivers it, directly or through an initiative.
    delivered_by = objective_paths(Graph(card_map, shown))
    stopped: dict[uuid.UUID, dict[uuid.UUID, Card]] = {}
    for init_id, obj_id, _r in semantics.linked("delivery_objective", shown):
        if cancelled(card_map[init_id]):
            stopped.setdefault(obj_id, {})[init_id] = card_map[init_id]
    for init_id, cap_id, _r in semantics.linked("delivery_capability", shown):
        init_bc.setdefault(init_id, set()).add(cap_id)
    for init_id, app_id, _r in semantics.linked("delivery_application", shown):
        init_app.setdefault(init_id, set()).add(app_id)

    objectives = sorted(
        (c for c in card_map.values() if c.type == "Objective"),
        key=lambda c: c.name.lower(),
    )

    def _card_brief(cid: uuid.UUID) -> dict:
        c = card_map[cid]
        return {"id": str(cid), "name": c.name, "type": c.type, "subtype": c.subtype}

    out_objectives: list[dict] = []
    # None until an amount is found: nothing recorded is not the same as zero.
    # GovOrg has no actual-cost field, so that total stays None there.
    total_budget: float | None = None
    total_actual: float | None = None
    total_initiatives: set[uuid.UUID] = set()
    total_apps: set[uuid.UUID] = set()
    health_breakdown = {"onTrack": 0, "atRisk": 0, "offTrack": 0}

    for obj in objectives:
        # Capabilities directly tied to the objective.
        cap_ids = set(obj_bc.get(obj.id, set()))

        # Initiatives delivering this objective + the apps/capabilities they touch.
        init_rows: list[dict] = []
        for init in by_name(card_map[i] for i in delivered_by.get(obj.id, {})):
            init_id = init.id
            counted = init_id in total_initiatives
            health = health_by_init.get(init_id)
            # Count each initiative's health once, even if it serves several objectives.
            if not counted and health in health_breakdown:
                health_breakdown[health] += 1
            total_initiatives.add(init_id)
            cap_ids |= init_bc.get(init_id, set())
            app_ids = sorted(init_app.get(init_id, set()), key=lambda a: card_map[a].name.lower())
            total_apps.update(app_ids)
            show_costs = can_view_costs or init_id in cost_card_ids
            budget = _num_attr(init, semantics.field_key("delivery_budget")) if show_costs else None
            actual = _num_attr(init, semantics.field_key("delivery_actual")) if show_costs else None
            if budget is not None and not counted:
                total_budget = (total_budget or 0.0) + budget
            if actual is not None and not counted:
                total_actual = (total_actual or 0.0) + actual
            init_rows.append(
                {
                    **_card_brief(init_id),
                    "status": _lifecycle_status(init),
                    "delivery_status": (init.attributes or {}).get(
                        semantics.field_key("delivery_status")
                    ),
                    "health": health,
                    "budget": budget,
                    "actual": actual,
                    "applications": [_card_brief(a) for a in app_ids],
                }
            )

        out_objectives.append(
            {
                **_card_brief(obj.id),
                "kpi": _kpi(obj),
                "capabilities": [
                    _card_brief(c) for c in sorted(cap_ids, key=lambda x: card_map[x].name.lower())
                ],
                "initiatives": init_rows,
                "cancelled": [_card_brief(c.id) for c in by_name(stopped.get(obj.id, {}).values())],
            }
        )

    return {
        "objectives": out_objectives,
        "summary": {
            "objective_count": len(out_objectives),
            "initiative_count": len(total_initiatives),
            "cancelled_count": len({i for found in stopped.values() for i in found}),
            "application_count": len(total_apps),
            "total_budget": total_budget if can_view_costs else None,
            "total_actual": total_actual if can_view_costs else None,
            "costs_restricted": not can_view_costs,
            "health_breakdown": health_breakdown,
        },
    }
