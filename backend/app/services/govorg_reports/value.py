"""Executive EA value (FC05-24): governance coverage and measured outcomes.

Each figure keeps its population beside it: nothing eligible is *not assessed*,
never 0%, and a planned benefit is never counted as achieved.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import ArchitectureAssessment
from app.models.user import User
from app.services import ea_applicability, kpi_values, reporting_rules, semantics
from app.services.card_read_scope import CardReadScope
from app.services.executive import benefits, governance, linkage, periods
from app.services.fiscal_year import get_fiscal_year_start
from app.services.govorg_reports import gate
from app.services.govorg_reports.graph import (
    attribute,
    brief,
    briefs,
    day,
    load_graph,
)
from app.services.govorg_reports.strategy import cancelled, percent
from app.services.permission_service import PermissionService

_KPI_VALUES = ("unit", "baseline", "actual", "measured_on", "target", "target_on")


def _number(value: Any) -> float | None:
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def kpi_result(actual: Any, target: Any, baseline: Any, polarity: str | None) -> dict[str, Any]:
    """What the recorded values say, by the direction of the KPI. No direction
    or no value is not assessed."""
    value, goal, start = _number(actual), _number(target), _number(baseline)
    if value is None or goal is None or polarity not in ("ascending", "descending"):
        return {"result": "not_assessed", "change": None}
    met = value >= goal if polarity == "ascending" else value <= goal
    return {
        "result": "met" if met else "not_met",
        "change": round(value - start, 2) if start is not None else None,
    }


def review_outcome(state: str, last: str | None, alignment: str | None, overdue: bool) -> str:
    """What the EA review of one project came to (GD-35). ``last`` is the latest
    board status and ``alignment`` the latest alignment decision; ``None`` when
    the reader may not see it, so an approval is not called unconditional."""
    if state in ("exempt", "unknown"):
        return state
    if last == "rejected" or alignment == "rejected":
        return "rejected"
    if state == "governed":
        if alignment is None:
            return "approved_unspecified"
        return "conditional" if alignment == "conditional" else "approved"
    return "overdue" if overdue else "pending"


async def _benefits(
    db: AsyncSession, user: User, scope: CardReadScope, fy: int
) -> dict[str, Any] | None:
    """Planned, reported and confirmed, apart, this fiscal year and the one before."""
    if not await PermissionService.check_permission(db, user, "benefits.view"):
        return None
    bundles, readable = await benefits.load_visible(db, scope)
    amounts = await PermissionService.check_permission(db, user, "costs.view")

    def money(year: int) -> list[dict[str, Any]]:
        out = []
        for c in benefits.financial_summary(bundles, year, readable, {})["currencies"]:
            out.append(
                {
                    "currency": c["currency"],
                    "planned": round(
                        sum(b["total"] for kinds in c["planned"].values() for b in kinds.values()),
                        2,
                    ),
                    "reported": c["reported"]["total"],
                    "confirmed": round(
                        c["confirmed_cash"]["total"] + c["confirmed_avoidance"]["total"], 2
                    ),
                }
            )
        return out

    return {
        "fiscal_year": fy,
        "counts": benefits.counts(bundles, fy),
        "previous_counts": benefits.counts(bundles, fy - 1),
        "amounts": money(fy) if amounts else None,
        "previous_amounts": money(fy - 1) if amounts else None,
    }


async def executive_value(
    db: AsyncSession, user: User, scope: CardReadScope, today: date, period_key: str | None
) -> dict[str, Any]:
    start_month = await get_fiscal_year_start(db)
    period = periods.parse(period_key, start_month, today)
    before = periods.previous(period, start_month, today)

    rules = await reporting_rules.load(db)
    graph = await load_graph(
        db,
        scope,
        {semantics.type_key("delivery") or "", "KPI", "Objective"},
        semantics.link_keys("objective_kpi"),
    )
    projects = [p for p in graph.of("Project") if not cancelled(p)]
    states, _, reviews = await ea_applicability.classify(db, projects)
    passed = gate.gates(projects, states, reviews, today)
    aligned: dict[Any, str] = {}
    conditions: dict[Any, dict[str, Any]] = {}
    sees_alignment = await PermissionService.check_permission(db, user, "assessments.view")
    if sees_alignment:
        rows = await db.execute(
            select(
                ArchitectureAssessment.subject_card_id,
                ArchitectureAssessment.status,
                ArchitectureAssessment.decision_note,
                ArchitectureAssessment.as_of,
            )
            .where(
                ArchitectureAssessment.kind == "project_alignment",
                ArchitectureAssessment.status.in_(("approved", "conditional", "rejected")),
            )
            .order_by(ArchitectureAssessment.as_of)
        )
        for card_id, status, note, as_of in rows.tuples().all():
            if card_id:
                aligned[card_id] = status
                # Only what the latest decision says; the text is all that is recorded.
                conditions.pop(card_id, None)
                if status == "conditional":
                    conditions[card_id] = {"text": note, "as_of": as_of.isoformat()}

    listed = []
    for project in projects:
        state = states[project.id]
        decided = [
            r.decided_at.date()
            for r in reviews.get(project.id, [])
            if r.status == "approved" and r.decided_at
        ]
        start = day(project, "startDate")
        # The review is due before the work starts; without a start date nobody knows.
        late: bool | None = None
        if state == "governed" and decided and start is not None:
            late = min(decided) > start
        elif state == "ungoverned" and start is not None:
            late = start < today
        listed.append(
            {
                **brief(project),
                "review": state,
                "reviewed_on": min(decided).isoformat() if decided else None,
                "start_date": attribute(project, "startDate"),
                "late": late,
                "status": attribute(project, "projectStatus"),
                "gate": passed[project.id].state,
                "conditions": conditions.get(project.id),
                "outcome": review_outcome(
                    state,
                    next(
                        (
                            r.status
                            for r in reversed(reviews.get(project.id, []))
                            if r.status in ("approved", "rejected")
                        ),
                        None,
                    ),
                    aligned.get(project.id, "not_assessed") if sees_alignment else None,
                    late is True,
                ),
                "alignment": aligned.get(project.id, "not_assessed"),
            }
        )
    required = [r for r in listed if r["review"] in ("governed", "ungoverned")]
    on_time = sum(r["review"] == "governed" and r["late"] is False for r in required)

    async def decisions(p: periods.Period) -> dict[str, Any]:
        found = await governance.decision_implementation(db, scope, p)
        return {
            "period": p.to_dict(),
            "eligible": found["eligible"],
            "on_time": found["outcomes"]["verified_on_time"],
            "late": found["outcomes"]["verified_late"],
            "open": found["overdue_or_unverified"],
            "pct": found.get("value"),
        }

    objectives = graph.targets(*semantics.link_keys("objective_kpi"))
    of_kpi: dict[Any, list] = {}
    for objective_id, found in objectives.items():
        for kpi, _ in found:
            if objective_id in graph.cards and kpi.type == "KPI":
                of_kpi.setdefault(kpi.id, []).append(graph.cards[objective_id])
    kpis = graph.of("KPI")
    owners = await linkage.owner_names(db, [k.id for k in kpis])
    measured = [
        {
            **brief(k),
            "objectives": briefs(of_kpi.get(k.id, [])),
            "owners": owners.get(k.id, []),
            "source": attribute(k, "officialSourceReference"),
            **{key: held[key] for key in _KPI_VALUES},
            "frequency": attribute(k, "measurementFrequency"),
            "polarity": attribute(k, "polarity"),
            "baseline_on": attribute(k, "baselineDate"),
            **kpi_result(
                held["actual"], held["target"], held["baseline"], attribute(k, "polarity")
            ),
        }
        for k in kpis
        for held in (kpi_values.read(k),)
    ]
    assessed = [k for k in measured if k["result"] != "not_assessed"]
    met = sum(k["result"] == "met" for k in assessed)
    known = sum(r["alignment"] != "not_assessed" for r in listed)
    return {
        "period": period.to_dict(),
        "available_periods": periods.available(today, start_month),
        "projects": listed,
        "gate": gate.summary(passed, ratified=rules["gate_ratified"]),
        "governance": {
            "projects": len(listed),
            "required": len(required),
            "reviewed": sum(r["review"] == "governed" for r in required),
            "on_time": on_time,
            "on_time_pct": percent(on_time, len(required)),
            "late": sum(r["late"] is True for r in required),
            "date_unknown": sum(r["late"] is None for r in required),
            "outcomes": {
                key: sum(r["outcome"] == key for r in required)
                for key in (
                    *("approved", "conditional", "approved_unspecified"),
                    *("rejected", "overdue", "pending"),
                )
            },
            "exempt": sum(r["review"] == "exempt" for r in listed),
            "undetermined": sum(r["review"] == "unknown" for r in listed),
        },
        "alignment": {
            "assessed": known,
            "assessed_pct": percent(known, len(listed)),
            "approved": sum(r["alignment"] == "approved" for r in listed),
            "conditional": sum(r["alignment"] == "conditional" for r in listed),
            "rejected": sum(r["alignment"] == "rejected" for r in listed),
            "not_assessed": len(listed) - known,
        },
        "decisions": {"current": await decisions(period), "previous": await decisions(before)},
        "kpis": measured,
        "kpi_summary": {
            "kpis": len(measured),
            "assessed": len(assessed),
            "met": met,
            "met_pct": percent(met, len(assessed)),
        },
        "benefits": await _benefits(db, user, scope, period.fy),
        "restricted": not scope.is_unrestricted(mode="module"),
    }
