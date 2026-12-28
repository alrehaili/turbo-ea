"""The five architecture figures of the Executive Dashboard.

Each is taken from the calculation of its own report, never counted a second time.
Significant gaps and overdue exceptions need a ratified threshold (proposed rules 3
and 4); until there is one the figure is not available, which is not zero.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import ArchitectureGap
from app.models.card import Card
from app.models.tech_standard import WAIVER_ACTIVE_STATUSES, StandardException
from app.services import (
    ea_applicability,
    governance_settings,
    reporting_rules,
    risk_governance,
    semantics,
)
from app.services.card_read_scope import CardReadScope
from app.services.delivery_work import eligible
from app.services.govorg_reports import coverage, digitization, gate
from app.services.govorg_reports.graph import attribute, load_graph

_NOT_RATIFIED = {"status": "not_available", "reason": "rule_not_ratified", "value": None}


async def _bypasses(
    db: AsyncSession, scope: CardReadScope, today: date, *, ratified: bool
) -> dict[str, Any]:
    delivery = semantics.type_key("delivery") or ""
    projects = eligible((await load_graph(db, scope, {delivery}, ())).of(delivery))
    states, _, reviews = await ea_applicability.classify(db, projects)
    since = (await governance_settings.effective(db)).day
    found = gate.summary(gate.gates(projects, states, reviews, today, since), ratified=ratified)
    return {
        "status": "ok" if projects else "not_available",
        "reason": None if projects else "no_projects",
        "value": found["confirmed_bypass"] if projects else None,
        "projects": found["projects"],
        "reached": found["reached"],
        "in_time": found["in_time"],
        "predates": found["states"]["predates"],
        "undetermined": found["states"]["undetermined"] + found["states"]["date_unknown"],
        "rule_ratified": ratified,
    }


async def _significant_gaps(
    db: AsyncSession, scope: CardReadScope, minimum: str | None
) -> dict[str, Any]:
    if minimum is None:
        return dict(_NOT_RATIFIED)
    rows = await db.execute(
        select(Card)
        .join(ArchitectureGap, ArchitectureGap.card_id == Card.id)
        .where(
            ArchitectureGap.status.in_(("open", "closure_submitted")),
            Card.status == "ACTIVE",
            *scope.where(Card, mode="module"),
        )
    )
    levels = [attribute(card, "strategicImportance") for card in rows.scalars().all()]
    return {
        "status": "ok",
        "reason": None,
        "value": sum(reporting_rules.reaches(level, minimum) for level in levels),
        "open": len(levels),
        "unknown": sum(level not in reporting_rules.SEVERITY for level in levels),
        "minimum": minimum,
    }


async def _overdue_exceptions(
    db: AsyncSession, scope: CardReadScope, today: date, minimum: str | None
) -> dict[str, Any]:
    if minimum is None:
        return dict(_NOT_RATIFIED)
    rows = await db.execute(
        select(StandardException).where(
            StandardException.status.in_(WAIVER_ACTIVE_STATUSES),
            StandardException.expiry_date < today,
        )
    )
    overdue = list(rows.scalars().all())
    hidden = await scope.hidden_card_ids(
        db, {e.card_id for e in overdue if e.card_id}, mode="module"
    )
    overdue = [e for e in overdue if e.card_id not in hidden]
    levels = await risk_governance.open_levels(db, "exception", [e.id for e in overdue])
    return {
        "status": "ok",
        "reason": None,
        "value": sum(reporting_rules.reaches(levels.get(e.id), minimum) for e in overdue),
        "open": len(overdue),
        "unknown": sum(e.id not in levels for e in overdue),
        "minimum": minimum,
    }


async def indicators(db: AsyncSession, scope: CardReadScope, today: date) -> dict[str, Any]:
    rules = await reporting_rules.load(db)
    strategic = (await coverage.strategic_coverage(db, scope))["summary"]
    digital = (await digitization.report(db, scope, today, rules=rules))["candidate_summary"]
    has_strategic = strategic["strategic"] > 0
    has_level = digital["assessed"] > 0
    return {
        "strategic_coverage": {
            "status": "ok" if has_strategic else "not_available",
            "reason": None if has_strategic else "no_strategic_capability",
            "value": strategic["strategic_pct"],
            "covered": strategic["strategic_covered"],
            "strategic": strategic["strategic"],
            "type_unknown": strategic["type_unknown"],
        },
        "digitalization": {
            "status": "ok" if has_level else "not_available",
            "reason": None if has_level else "no_level_recorded",
            "value": digital["candidates"] if has_level else None,
            **digital,
        },
        "bypasses": await _bypasses(db, scope, today, ratified=rules["gate_ratified"]),
        "significant_gaps": await _significant_gaps(db, scope, rules["gap_min_importance"]),
        "overdue_exceptions": await _overdue_exceptions(
            db, scope, today, rules["exception_min_risk"]
        ),
        "restricted": not scope.is_unrestricted(mode="module"),
    }
