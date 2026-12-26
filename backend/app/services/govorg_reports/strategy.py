"""Strategy contribution, mandate coverage and capability coverage (FC05-02, 03, 04)."""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import (
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
    ArchitectureGap,
    CapabilityAssessment,
)
from app.models.card import Card
from app.services import capability_gaps as gaps
from app.services import kpi_values, semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import (
    Graph,
    attribute,
    brief,
    briefs,
    by_name,
    day,
    linked,
    load_graph,
)
from app.services.govorg_reports.paths import below, onward, reached_cards

_SUPPORTS_OBJECTIVE = ("govorgRel021", "govorgRel022", "govorgRel348")
_OBJECTIVE_KPI = "govorgRel030"
_PILLAR_OBJECTIVE = "relNora2PillarObjective"
_CONTRIBUTES = "relObjectiveToObjective"

_HAS_MANDATE = "govorgRel043"
_MANDATE_THROUGH = ("govorgRel057", "govorgRel058", "govorgRel728")
_MANDATE_FULFILLED = "govorgRel056"
_OWNS = ("govorgRel044", "govorgRel045", "govorgRel046")

_CAPABILITY_OWNER = "govorgRel044"
_REALIZED = ("govorgRel060", "govorgRel061", "govorgRel062")
_APPLICATION_SUPPORT = "relAppToBC"
_PART_SUPPORT = ("govorgRel153", "govorgRel154")
#: Application → module, application → function, module → function.
_PARTS = (
    "relNora2ApplicationApplicationModule",
    "govorgRel141",
    "relNora2ApplicationModuleApplicationFunction",
)


def cancelled(card: Card) -> bool:
    return "cancelled" in (attribute(card, "projectStatus"), attribute(card, "initiativeLifecycle"))


def percent(part: int, whole: int) -> float | None:
    """``None``, not 0, when there is nothing to measure."""
    return round(100 * part / whole, 1) if whole else None


def descendants(root: uuid.UUID, children: Mapping[uuid.UUID, Sequence[Card]]) -> set[uuid.UUID]:
    found: set[uuid.UUID] = set()
    todo = [root]
    while todo:
        for child in children.get(todo.pop(), ()):
            if child.id not in found and child.id != root:
                found.add(child.id)
                todo.append(child.id)
    return found


def children_of(cards: Iterable[Card]) -> dict[uuid.UUID, list[Card]]:
    out: dict[uuid.UUID, list[Card]] = {}
    for card in cards:
        if card.parent_id is not None:
            out.setdefault(card.parent_id, []).append(card)
    return out


def objective_paths(
    graph: Graph, *, with_cancelled: bool = False
) -> dict[uuid.UUID, dict[uuid.UUID, list[Card | None]]]:
    """objective → project → each recorded way: ``None`` is the direct link, a
    card is the initiative it goes through. Cancelled work is evidence of nothing;
    ``with_cancelled`` is for a page about one project, which shows its history."""

    def left_out(card: Card) -> bool:
        return not with_cancelled and cancelled(card)

    paths: dict[uuid.UUID, dict[uuid.UUID, list[Card | None]]] = {}
    projects = graph.targets(*semantics.link_keys("initiative_project"))
    for project, objective, _ in graph.pairs(*semantics.link_keys("delivery_objective")):
        if not left_out(project):
            paths.setdefault(objective.id, {}).setdefault(project.id, []).append(None)
    for objective, initiative, _ in graph.pairs(*semantics.link_keys("objective_initiative")):
        if left_out(initiative):
            continue
        for project in linked(projects, initiative.id):
            if not left_out(project):
                ways = paths.setdefault(objective.id, {}).setdefault(project.id, [])
                if initiative not in ways:
                    ways.append(initiative)
    return paths


def _kpi(card: Card) -> dict[str, Any]:
    values = kpi_values.read(card)
    return {
        **brief(card),
        **{key: values[key] for key in ("actual", "target", "unit", "measured_on", "target_on")},
        "polarity": attribute(card, "polarity"),
    }


async def contribution(db: AsyncSession, scope: CardReadScope) -> dict[str, Any]:
    """What contributes to each objective, direct and inherited kept apart."""
    changes = semantics.link_keys("project_change")
    graph = await load_graph(
        db,
        scope,
        {"Objective", "Pillar", "KPI", "BusinessCapability", "Application", "AIUseCase"}
        | set(semantics.type_keys("delivery_containers")),
        {
            *semantics.link_keys("objective_initiative", "initiative_project"),
            _OBJECTIVE_KPI,
            _PILLAR_OBJECTIVE,
            _CONTRIBUTES,
            *_SUPPORTS_OBJECTIVE,
            *semantics.link_keys("delivery_objective"),
            *changes,
        },
    )
    objectives = graph.of("Objective")
    children = children_of(objectives)
    paths = objective_paths(graph)
    initiatives = graph.targets(*semantics.link_keys("objective_initiative"))
    supports = graph.sources(*_SUPPORTS_OBJECTIVE)
    kpis = graph.targets(_OBJECTIVE_KPI)
    pillars = graph.sources(_PILLAR_OBJECTIVE)
    contributes = graph.targets(_CONTRIBUTES)
    # Counted from the links alone: a project may change a card of any type.
    changed: dict[uuid.UUID, set[uuid.UUID]] = {}
    links = [r for r in graph.relations if r.type in changes]
    hidden = await scope.hidden_card_ids(db, {r.target_id for r in links}, mode="module")
    for r in links:
        if r.target_id not in hidden:
            changed.setdefault(r.source_id, set()).add(r.target_id)

    rows = []
    for objective in objectives:
        own = paths.get(objective.id, {})
        active = [i for i in linked(initiatives, objective.id) if not cancelled(i)]
        below = {
            project
            for child in descendants(objective.id, children)
            for project in paths.get(child, {})
        } - set(own)
        status = "evidenced" if own or active else "inherited_only" if below else "not_assessed"
        rows.append(
            {
                **brief(objective),
                "parent_id": str(objective.parent_id) if objective.parent_id else None,
                "status": status,
                "pillars": briefs(linked(pillars, objective.id)),
                "contributes_to": briefs(linked(contributes, objective.id)),
                "initiatives": briefs(active),
                "projects": [
                    {
                        **brief(project),
                        "paths": [{"initiative": brief(way) if way else None} for way in own[pid]],
                        "changed_cards": len(changed.get(pid, ())),
                    }
                    for project in by_name(graph.cards[pid] for pid in own)
                    for pid in (project.id,)
                ],
                "inherited_projects": briefs(graph.cards[pid] for pid in below),
                "supported_by": briefs(linked(supports, objective.id)),
                "kpis": [_kpi(k) for k in by_name(linked(kpis, objective.id))],
            }
        )

    traced = {project for own in paths.values() for project in own}
    projects = [p for p in graph.of("Project") if not cancelled(p)]
    with_objective = {i.id for found in initiatives.values() for i, _ in found}
    delivery = graph.of(*semantics.type_keys("delivery_containers"))
    running = [c for c in delivery if c.type != semantics.type_key("delivery") and not cancelled(c)]
    counts = Counter(row["status"] for row in rows)
    return {
        "objectives": rows,
        "projects_without_objective": briefs(p for p in projects if p.id not in traced),
        "initiatives_without_objective": briefs(i for i in running if i.id not in with_objective),
        "summary": {
            "objectives": len(rows),
            "evidenced": counts["evidenced"],
            "inherited_only": counts["inherited_only"],
            "not_assessed": counts["not_assessed"],
            # Each project once, however many objectives it supports.
            "projects": len(projects),
            "projects_traced": len(traced),
            "cancelled": sum(cancelled(c) for c in delivery),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }


def mandate_state(card: Card, on: date) -> str:
    """Whether the mandate counts on the day. An undated or unsourced one is unknown."""
    start, end = day(card, "effectiveFrom"), day(card, "effectiveTo")
    if attribute(card, "exceptionalStatus"):
        return "suspended"
    if end is not None and end < on:
        return "expired"
    if start is not None and start > on:
        return "future"
    source = attribute(card, "authorityReference") or attribute(card, "authorityURL")
    return "effective" if start is not None and source else "unknown"


def _responsibility(units: list[tuple[Card, Any]]) -> tuple[Card | None, str]:
    """The accountable unit: the only one, or the only one marked as lead."""
    if not units:
        return None, "unassigned"
    leads = [unit for unit, r in units if (r.attributes or {}).get("leadAssignment") is True]
    if len(leads) == 1:
        return leads[0], "assigned"
    if len(units) == 1:
        return units[0][0], "assigned"
    return None, "ambiguous"


async def _assessed_state(
    db: AsyncSession, shown: Iterable[uuid.UUID], on: date
) -> dict[uuid.UUID, str]:
    """mandate → how far it was assessed by ``on``. Only a recorded architecture
    assessment *about the mandate itself* counts, never a link or a known date:
    ``assessed`` when one was approved and left nothing as not assessed,
    ``partially_assessed`` when anything less is on record. A mandate that is
    not returned was not assessed."""
    rows = await db.execute(
        select(ArchitectureAssessment).where(
            ArchitectureAssessment.subject_card_id.in_(list(shown)),
            ArchitectureAssessment.status != "superseded",
            ArchitectureAssessment.as_of <= on,
        )
    )
    found = list(rows.scalars().all())
    answers: dict[uuid.UUID, list[str]] = {row.id: [] for row in found}
    items = await db.execute(
        select(ArchitectureAssessmentItem.assessment_id, ArchitectureAssessmentItem.result).where(
            ArchitectureAssessmentItem.assessment_id.in_(list(answers))
        )
    )
    for assessment_id, result in items.tuples().all():
        answers[assessment_id].append(result)
    states: dict[uuid.UUID, str] = {}
    for row in found:
        results = answers[row.id]
        complete = (
            row.status in ("approved", "conditional")
            and bool(results)
            and "not_assessed" not in results
        )
        if row.subject_card_id is not None and states.get(row.subject_card_id) != "assessed":
            states[row.subject_card_id] = "assessed" if complete else "partially_assessed"
    return states


async def mandates(
    db: AsyncSession, scope: CardReadScope, on: date, *, sees_assessments: bool
) -> dict[str, Any]:
    """Three separate answers about each mandate, never derived from each other:
    its structural coverage, whether it was assessed, and its effectiveness. A
    link shows where a mandate is handled; it never says the mandate is
    assessed or fulfilled. The metamodel records no effectiveness of a mandate,
    so that is always *not assessed*."""
    graph = await load_graph(
        db,
        scope,
        {"Mandate", "OrganizationalUnit", "BusinessCapability", "BusinessProcess", "GovService"},
        {_HAS_MANDATE, _MANDATE_FULFILLED, *_MANDATE_THROUGH, *_OWNS},
        on=on,
    )
    units = graph.sources(_HAS_MANDATE)
    through = graph.targets(*_MANDATE_THROUGH)
    fulfilled = graph.targets(_MANDATE_FULFILLED)
    owners = graph.sources(*_OWNS)
    assessed = (
        await _assessed_state(db, [m.id for m in graph.of("Mandate")], on)
        if sees_assessments
        else None
    )
    rows = []
    for mandate in graph.of("Mandate"):
        state = mandate_state(mandate, on)
        lead, responsibility = _responsibility(units.get(mandate.id, []))
        realized = by_name({c.id: c for c in linked(through, mandate.id)}.values())
        rows.append(
            {
                **brief(mandate),
                "state": state,
                "kind": attribute(mandate, "mandateKind"),
                "effective_from": attribute(mandate, "effectiveFrom"),
                "effective_to": attribute(mandate, "effectiveTo"),
                "source": attribute(mandate, "authorityReference"),
                "responsibility": responsibility,
                "accountable": brief(lead) if lead else None,
                "units": briefs(linked(units, mandate.id)),
                "realized_through": [
                    {**brief(c), "owners": briefs(linked(owners, c.id))} for c in realized
                ],
                "fulfilled_through": briefs(linked(fulfilled, mandate.id)),
                "covered": bool(lead and realized) if state == "effective" else None,
                # None: the reader may not see assessments, which is not "none".
                "assessment": (
                    None if assessed is None else assessed.get(mandate.id, "not_assessed")
                ),
                "effectiveness": "not_assessed",
            }
        )
    eligible = [row for row in rows if row["state"] == "effective"]
    covered = sum(row["covered"] is True for row in eligible)
    states = Counter(row["state"] for row in rows)
    depth = Counter(row["assessment"] for row in eligible)
    return {
        "as_of": on.isoformat(),
        "sees_assessments": sees_assessments,
        "mandates": rows,
        "summary": {
            "eligible": len(eligible),
            "covered": covered,
            "coverage_pct": percent(covered, len(eligible)),
            "assessed": depth["assessed"] if sees_assessments else None,
            "partially_assessed": depth["partially_assessed"] if sees_assessments else None,
            "not_assessed": depth["not_assessed"] if sees_assessments else None,
            "assessment_pct": (
                percent(depth["assessed"], len(eligible)) if sees_assessments else None
            ),
            "unassigned": sum(row["responsibility"] == "unassigned" for row in eligible),
            "ambiguous": sum(row["responsibility"] == "ambiguous" for row in eligible),
            "without_realization": sum(not row["realized_through"] for row in eligible),
            "unknown": states["unknown"],
            "expired": states["expired"],
            "future": states["future"],
            "suspended": states["suspended"],
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }


async def _live_gaps(
    db: AsyncSession, assessed: Mapping[uuid.UUID, list[CapabilityAssessment]]
) -> dict[uuid.UUID, dict[str, Any]]:
    """capability → its open maturity gap with the target in force."""
    found = await db.execute(
        select(ArchitectureGap).where(
            ArchitectureGap.basis == "maturity",
            ArchitectureGap.status.in_(("open", "closure_submitted")),
        )
    )
    rows = list(found.scalars().all())
    revisions = await gaps.revisions_of(db, [r.id for r in rows])
    out = {}
    for row in rows:
        target = gaps.target_in_force(row, revisions[row.id])
        out[row.card_id] = {
            "id": str(row.id),
            "reference": row.reference,
            "status": row.status,
            "original": gaps.gap_size(row),
            "target_level": target.level,
            "remaining": gaps.progress(row, target, assessed.get(row.card_id, [])).remaining,
        }
    return out


async def capabilities(
    db: AsyncSession, scope: CardReadScope, *, with_assessments: bool
) -> dict[str, Any]:
    """Coverage and maturity of the capabilities. Neither is derived from the
    other, and nothing is averaged or taken from a parent."""
    graph = await load_graph(
        db,
        scope,
        {"BusinessCapability", "OrganizationalUnit", "BusinessProcess", "ProcessesGroup"}
        | {"GovService", "Application", "ApplicationModule", "ApplicationFunction"},
        {_CAPABILITY_OWNER, *_REALIZED, _APPLICATION_SUPPORT, *_PART_SUPPORT, *_PARTS},
    )
    cards = graph.of("BusinessCapability")
    owners = graph.sources(_CAPABILITY_OWNER)
    realized = graph.targets(*_REALIZED)
    support = graph.sources(_APPLICATION_SUPPORT)
    parts, part_of = graph.sources(*_PART_SUPPORT), graph.sources(*_PARTS)
    assessed: dict[uuid.UUID, list[CapabilityAssessment]] = {}
    live: dict[uuid.UUID, dict[str, Any]] = {}
    if with_assessments:
        assessed = await gaps.assessments_by_card(db, {c.id for c in cards})
        live = await _live_gaps(db, assessed)
    rows = []
    for card in cards:
        confirmed = gaps.latest_confirmed(assessed.get(card.id, []), "maturity")
        recorded = gaps.recorded_maturity(card, confirmed)
        through = by_name({c.id: c for c in linked(realized, card.id)}.values())
        gap = live.get(card.id)
        direct = {c.id: c for c in linked(support, card.id)}
        # A module or function that supports it says so for its application
        # (DR-03): shown with its path, and never counted as a direct one.
        behind = below(part_of, onward(parts, card, []))
        indirect = [r for r in behind if r[0].type == "Application" and r[0].id not in direct]
        target = None
        if gap is not None:
            target = gap["target_level"]
        elif confirmed is not None and confirmed.target_approved_at is not None:
            target = confirmed.target_level
        rows.append(
            {
                **brief(card),
                "parent_id": str(card.parent_id) if card.parent_id in graph.cards else None,
                "importance": attribute(card, "strategicImportance"),
                "owners": briefs(linked(owners, card.id)),
                "realized_through": [
                    {**brief(c), "approved": c.approval_status == "APPROVED"} for c in through
                ],
                "realization": (
                    "approved"
                    if any(c.approval_status == "APPROVED" for c in through)
                    else "not_approved"
                    if through
                    else "none"
                ),
                "applications": briefs(direct.values()),
                "applications_through_parts": reached_cards(card, indirect),
                "parts": briefs(linked(parts, card.id)),
                "confirmed_level": confirmed.current_level if confirmed else None,
                "confirmed_on": gaps.iso(confirmed.assessed_on) if confirmed else None,
                "recorded_level": recorded.level,
                "target_level": target,
                "gap": gap,
            }
        )
    covered = sum(row["realization"] == "approved" for row in rows)
    levels = Counter(row["confirmed_level"] for row in rows)
    return {
        "capabilities": rows,
        "summary": {
            "capabilities": len(rows),
            "covered": covered,
            "coverage_pct": percent(covered, len(rows)),
            # Each application once, however many capabilities it supports.
            "applications": len({a["id"] for row in rows for a in row["applications"]}),
            "without_owner": sum(not row["owners"] for row in rows),
            "without_realization": sum(row["realization"] == "none" for row in rows),
            "maturity": {
                **{str(level): levels[level] for level in range(1, 6)},
                "not_assessed": levels[None],
            },
            "open_gaps": sum(row["gap"] is not None for row in rows),
        },
        "assessments_included": with_assessments,
        "restricted": not scope.is_unrestricted(mode="module"),
    }
