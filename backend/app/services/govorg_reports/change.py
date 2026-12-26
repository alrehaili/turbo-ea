"""Project alignment, replacements and architecture changes (FC05-01, 09, 10).

Only a *Changes* relationship says that a project changes the architecture; what
a project uses is a dependency and proves no delivery (GD-14).
"""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Iterable
from datetime import date
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import ArchitectureGap, ArchitectureGapProject
from app.models.card import Card
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.risk import Risk, RiskCard
from app.services import deployment_compliance, semantics
from app.services.card_read_scope import CardReadScope
from app.services.gap_scope import changed_card_clause
from app.services.govorg_reports.graph import (
    Graph,
    attribute,
    brief,
    briefs,
    by_name,
    day,
    linked,
    load_around,
)
from app.services.govorg_reports.strategy import cancelled, objective_paths
from app.services.graph_scope import hidden_card_type_keys
from app.services.impact_semantics import propagates
from app.services.lifecycle import lifecycle_in_effect_sql

SUCCESSOR_KEYS = ("relApplicationSuccessor", "relTechnologyProductSuccessor", "relAIModelSuccessor")
_PROJECT_DEPENDS = "govorgRel029"
_PROJECT_OWNER = ("govorgRel006", "relOrgUnitExecutesProject")

#: Every criterion must be answered before an alignment assessment is submitted.
ALIGNMENT_CRITERIA = (
    "strategy_trace",
    "target_change",
    "ownership",
    "reuse",
    "impact",
    "data",
    "security",
    "cloud",
    "standards",
)

#: Work that has been approved, so its dates may be planned on.
APPROVED_WORK = ("approved", "scheduled", "active", "completed")
_ACTIONS = {
    "create": "introduces",
    "modify": "enhancesModifies",
    "replace": "replaces",
    "consolidate": "replaces",
    "retire": "retires",
}


async def _keys(db: AsyncSession, *, source: str, purpose: str) -> tuple[str, ...]:
    rows = await db.execute(
        select(RelationType.key).where(
            RelationType.source_type_key == source, RelationType.purpose == purpose
        )
    )
    return tuple(rows.scalars().all())


def _change(relation: Relation) -> dict[str, Any]:
    values = relation.attributes or {}
    evidence = values.get("changeEvidenceReference") or None
    delivered = values.get("deliveryStatus") == "delivered"
    return {
        "action": values.get("changeAction"),
        "state": values.get("architectureState"),
        "delivery_status": values.get("deliveryStatus"),
        "evidence": evidence,
        # Said to be delivered, but nothing shows it.
        "evidence_missing": delivered and evidence is None,
    }


# ── 01 Project alignment ─────────────────────────────────────────────────


async def project_facts(db: AsyncSession, project_id: uuid.UUID) -> tuple[bool, bool]:
    """Whether an objective, and whether a change, is recorded for the project."""
    keys = semantics.link_keys("project_change")
    scope = CardReadScope.everything()
    graph = await load_around(
        db,
        scope,
        [project_id],
        {*semantics.link_keys("initiative_project", "delivery_objective"), *keys},
    )
    initiatives = {s.id for s, _, _ in graph.pairs(*semantics.link_keys("initiative_project"))}
    strategy = await load_around(
        db, scope, initiatives, semantics.link_keys("objective_initiative")
    )
    graph = _merge(graph, strategy)
    traced = any(project_id in found for found in objective_paths(graph).values())
    return traced, any(p.id == project_id for p, _, _ in graph.pairs(*keys))


def _merge(first: Graph, second: Graph) -> Graph:
    relations = {r.id: r for r in (*first.relations, *second.relations)}
    return Graph({**first.cards, **second.cards}, list(relations.values()))


async def risks_on(db: AsyncSession, cards: dict[uuid.UUID, Card]) -> list[dict[str, Any]]:
    rows = await db.execute(
        select(Risk, RiskCard.card_id)
        .join(RiskCard, RiskCard.risk_id == Risk.id)
        .where(RiskCard.card_id.in_(cards))
        .order_by(Risk.reference)
    )
    out: dict[uuid.UUID, dict[str, Any]] = {}
    for risk, card_id in rows.all():
        entry = out.setdefault(
            risk.id,
            {
                "id": str(risk.id),
                "reference": risk.reference,
                "title": risk.title,
                "status": risk.status,
                "level": risk.residual_level or risk.initial_level,
                "cards": [],
            },
        )
        entry["cards"].append(brief(cards[card_id]))
    return list(out.values())


async def _gaps(
    db: AsyncSession, scope: CardReadScope, project_id: uuid.UUID
) -> list[dict[str, Any]]:
    rows = await db.execute(
        select(ArchitectureGap, Card)
        .join(ArchitectureGapProject, ArchitectureGapProject.gap_id == ArchitectureGap.id)
        .join(Card, Card.id == ArchitectureGap.card_id)
        .where(ArchitectureGapProject.project_id == project_id, *scope.where(Card, mode="module"))
        .order_by(ArchitectureGap.reference)
    )
    return [
        {"id": str(g.id), "reference": g.reference, "status": g.status, "card": brief(card)}
        for g, card in rows.all()
    ]


async def alignment(
    db: AsyncSession,
    scope: CardReadScope,
    project: Card,
    *,
    with_risks: bool,
    with_gaps: bool,
    with_standards: bool,
) -> dict[str, Any]:
    """What the repository records about a project's alignment. ``None`` for a
    part the reader may not see, so it is never taken for an empty one."""
    changes = semantics.link_keys("project_change")
    uses = await _keys(db, source="Project", purpose="use")
    graph = await load_around(
        db,
        scope,
        [project.id],
        {
            *semantics.link_keys("initiative_project"),
            _PROJECT_DEPENDS,
            *_PROJECT_OWNER,
            *changes,
            *uses,
            *semantics.link_keys("delivery_objective"),
        },
    )
    initiatives = {s.id for s, _, _ in graph.pairs(*semantics.link_keys("initiative_project"))}
    if initiatives:
        graph = _merge(
            graph,
            await load_around(db, scope, initiatives, semantics.link_keys("objective_initiative")),
        )
    paths = {
        objective: found[project.id]
        for objective, found in objective_paths(graph, with_cancelled=True).items()
        if project.id in found
    }
    changed = [(t, r) for s, t, r in graph.pairs(*changes) if s.id == project.id]
    changed_cards = {card.id: card for card, _ in changed}
    used = {
        t.id: t for s, t, _ in graph.pairs(*uses) if s.id == project.id and t.type != project.type
    }

    # A card may be both used and changed; it is then one affected card, and
    # never "only used".
    only_used = [card for card_id, card in used.items() if card_id not in changed_cards]
    said = [_change(r)["delivery_status"] for _, r in changed]

    owners = await load_around(
        db, scope, changed_cards, await _keys(db, source="OrganizationalUnit", purpose="ownership")
    )
    owned_by = owners.sources(*{r.type for r in owners.relations})

    standards = None
    if with_standards:
        found = [
            f
            for f in await deployment_compliance.check(db, scope)
            if f.asset.id in changed_cards or f.product.id in changed_cards
        ]
        standards = {
            "results": dict(Counter(f.verdict.result for f in found)),
            "uses": [
                {
                    "asset": f.asset.brief(),
                    "product": f.product.brief(),
                    "result": f.verdict.result,
                    "standard": f.standard.name if f.standard else None,
                }
                for f in found
            ],
        }

    return {
        "project": {
            **brief(project),
            "status": attribute(project, "projectStatus"),
            "cancelled": cancelled(project),
            "end_date": attribute(project, "completionEndDate"),
        },
        "owners": briefs(s for s, _, _ in graph.pairs(*_PROJECT_OWNER)),
        "objectives": [
            {
                **brief(objective),
                "paths": [
                    {"initiative": brief(way) if way else None} for way in paths[objective.id]
                ],
            }
            for objective in by_name(graph.cards[oid] for oid in paths)
        ],
        "changes": [
            {
                "card": brief(card),
                **_change(relation),
                "card_state": card.architecture_state,
                "owners": briefs(linked(owned_by, card.id)),
                "also_used": card.id in used,
            }
            for card, relation in sorted(changed, key=lambda pair: pair[0].name.lower())
        ],
        # Dependencies only: using something delivers nothing.
        "uses": briefs(used.values()),
        "only_used": briefs(only_used),
        "summary": {
            "affected": len(used.keys() | changed_cards.keys()),
            "changed": len(changed_cards),
            "changed_and_used": len(used) - len(only_used),
            "only_used": len(only_used),
            # A change counts as made only once its delivery is recorded.
            "delivered": sum(status == "delivered" for status in said),
        },
        "depends_on": briefs(t for s, t, _ in graph.pairs(_PROJECT_DEPENDS) if s.id == project.id),
        "risks": (
            await risks_on(db, {project.id: project, **changed_cards}) if with_risks else None
        ),
        "gaps": await _gaps(db, scope, project.id) if with_gaps else None,
        "standards": standards,
        "criteria": list(ALIGNMENT_CRITERIA),
        "restricted": not scope.is_unrestricted(mode="module"),
    }


# ── 09 Replacement ───────────────────────────────────────────────────────


async def replacements(db: AsyncSession, scope: CardReadScope) -> dict[str, Any]:
    """Each recorded replacement with what still depends on the old card."""
    ends = await db.execute(
        select(Relation.source_id, Relation.target_id).where(
            Relation.type.in_(SUCCESSOR_KEYS), lifecycle_in_effect_sql(Relation)
        )
    )
    around = {end for pair in ends.all() for end in pair}
    if not around:
        return {"replacements": []}
    types = await db.execute(
        select(RelationType.key, RelationType.impact_propagation, RelationType.purpose)
    )
    direction: dict[str, str | None] = {}
    ownership: set[str] = set()
    for key, propagation, purpose in types.all():
        direction[key] = propagation
        if purpose == "ownership":
            ownership.add(key)
    graph = await load_around(db, scope, around, direction)
    changes = semantics.link_keys("project_change")
    projects = graph.sources(*changes)
    owners = graph.sources(*ownership)

    reached: dict[uuid.UUID, dict[uuid.UUID, Card]] = {}
    for source, target, r in graph.pairs(*direction):
        if r.type in SUCCESSOR_KEYS or r.type in changes:
            continue
        if propagates(direction[r.type], from_source=True):
            reached.setdefault(source.id, {})[target.id] = target
        if propagates(direction[r.type], from_source=False):
            reached.setdefault(target.id, {})[source.id] = source

    rows: list[dict[str, Any]] = []
    for new, old, _ in graph.pairs(*SUCCESSOR_KEYS):
        behind = reached.get(old.id, {})
        moved = reached.get(new.id, {})
        left = [card for cid, card in behind.items() if cid not in moved and cid != new.id]
        delivering = [p for p in linked(projects, new.id) if not cancelled(p)]
        retired_on = day(old, "plannedRetirementDate") or (old.lifecycle or {}).get("endOfLife")
        open_points = {
            "predecessor_not_current": old.architecture_state != "current",
            "no_retirement_date": not retired_on,
            "no_project": not delivering,
            "dependents_not_moved": bool(left),
            "no_owner": not owners.get(old.id),
        }
        rows.append(
            {
                "predecessor": {**brief(old), "state": old.architecture_state},
                "successor": {**brief(new), "state": new.architecture_state},
                "retirement_date": str(retired_on) if retired_on else None,
                "projects": briefs(delivering),
                "owners": briefs(linked(owners, old.id)),
                "dependents": briefs(behind.values()),
                "not_moved": briefs(left),
                "open_points": [key for key, is_open in open_points.items() if is_open],
            }
        )
    rows.sort(key=lambda row: row["predecessor"]["name"].lower())
    return {"replacements": rows, "restricted": not scope.is_unrestricted(mode="module")}


# ── 10 Architecture changes and roadmap ──────────────────────────────────


def _own_action(card: Card) -> str | None:
    if card.change_type:
        return _ACTIONS.get(card.change_type)
    return "replaces" if card.successor_id else None


def _delivery(changes: list[dict[str, Any]]) -> str:
    """Planned scope is not delivered scope: what the project links say (GD-34)."""
    said = [change["delivery_status"] for change in changes]
    if not said or None in said:
        return "not_stated"
    delivered = said.count("delivered")
    return "planned" if not delivered else "delivered" if delivered == len(said) else "partly"


def _wave(end: date) -> str:
    return f"{end.year}-Q{(end.month - 1) // 3 + 1}"


def _baseline(
    card: Card, actions: Iterable[str | None], replaced: list[Card]
) -> dict[str, Any] | None:
    """The current card a change starts from; ``None`` when nobody recorded it."""
    if replaced:
        return brief(replaced[0])
    if card.architecture_state == "current":
        return brief(card)
    return None


async def architecture_changes(db: AsyncSession, scope: CardReadScope) -> dict[str, Any]:
    """Changes traced to the projects that make them, and the delivery waves."""
    keys = semantics.link_keys("project_change")
    uses = await _keys(db, source="Project", purpose="use")
    in_effect = lifecycle_in_effect_sql(Relation)
    targets = select(Relation.target_id).where(Relation.type.in_(keys), in_effect)
    delivery = semantics.type_keys("delivery_containers")
    hidden = await hidden_card_type_keys(db)
    found = await db.execute(
        select(Card).where(
            or_(
                changed_card_clause(Card),
                Card.id.in_(targets),
                Card.type.in_((*delivery, "Objective")),
            ),
            Card.status == "ACTIVE",
            Card.type.not_in(hidden),
            *scope.where(Card, mode="module"),
        )
    )
    cards = {c.id: c for c in found.scalars().all()}
    rows = await db.execute(
        select(Relation).where(
            Relation.type.in_(
                {
                    *keys,
                    *uses,
                    *semantics.link_keys("objective_initiative", "initiative_project"),
                    *semantics.link_keys("delivery_objective"),
                }
            ),
            in_effect,
        )
    )
    graph = Graph(cards, list(rows.scalars().all()))
    changed = [c for c in by_name(cards.values()) if c.type not in (*delivery, "Objective")]
    # Every card named as replaced, whatever its own state is.
    replaced = await _replaced(db, scope, changed)

    by_card = graph.sources(*keys)
    using = graph.sources(*uses)
    objectives: dict[uuid.UUID, list[Card]] = {}
    for objective, traced in objective_paths(graph).items():
        for project_id in traced:
            objectives.setdefault(project_id, []).append(cards[objective])

    out: list[dict[str, Any]] = []
    for card in changed:
        links = [(p, r) for p, r in by_card.get(card.id, []) if not cancelled(p)]
        actions = [(r.attributes or {}).get("changeAction") for _, r in links] or [
            _own_action(card)
        ]
        delivering = {p.id for p, _ in links}
        baseline = _baseline(card, actions, replaced.get(card.id, []))
        facts = [_change(r) for _, r in links]
        out.append(
            {
                **brief(card),
                "state": card.architecture_state,
                "actions": sorted({a for a in actions if a}),
                "baseline": baseline,
                # Something new needs none; anything else does.
                "baseline_missing": baseline is None and set(actions) != {"introduces"},
                "projects": [
                    {
                        **brief(p),
                        **_change(r),
                        "end_date": attribute(p, "completionEndDate"),
                        "objectives": briefs(objectives.get(p.id, [])),
                    }
                    for p, r in sorted(links, key=lambda pair: pair[0].name.lower())
                ],
                "used_by": briefs(p for p in linked(using, card.id) if p.id not in delivering),
                "traced": bool(links),
                "delivery": _delivery(facts),
            }
        )

    waves: dict[str, list[dict[str, Any]]] = {}
    backlog = []
    changes_of = graph.targets(*keys)
    for project in graph.of(semantics.type_key("delivery")):
        transitions = changes_of.get(project.id, [])
        if not transitions or cancelled(project):
            continue
        end = day(project, "completionEndDate")
        status = attribute(project, "projectStatus")
        row = {
            **brief(project),
            "status": status,
            "start_date": attribute(project, "startDate"),
            "end_date": attribute(project, "completionEndDate"),
            "transitions": [{"card": brief(c), **_change(r)} for c, r in transitions],
        }
        if end is not None and status in APPROVED_WORK:
            waves.setdefault(_wave(end), []).append(row)
        else:
            backlog.append({**row, "reason": "undated" if end is None else "not_approved"})

    return {
        "changes": out,
        "waves": [{"wave": key, "projects": waves[key]} for key in sorted(waves)],
        "backlog": backlog,
        "summary": {
            "changes": len(out),
            "traced": sum(row["traced"] for row in out),
            "untraced": sum(not row["traced"] for row in out),
            **{
                state: sum(row["delivery"] == state for row in out)
                for state in ("planned", "partly", "delivered", "not_stated")
            },
            "without_objective": sum(
                row["traced"] and not any(p["objectives"] for p in row["projects"]) for row in out
            ),
            "baseline_missing": sum(row["baseline_missing"] for row in out),
            "backlog": len(backlog),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }


async def _replaced(
    db: AsyncSession, scope: CardReadScope, changed: list[Card]
) -> dict[uuid.UUID, list[Card]]:
    """changed card → the cards it replaces."""
    ids = {c.id for c in changed}
    rows = await db.execute(
        select(Relation.source_id, Relation.target_id).where(
            Relation.type.in_(SUCCESSOR_KEYS),
            Relation.source_id.in_(ids),
            lifecycle_in_effect_sql(Relation),
        )
    )
    pairs = [(new, old) for new, old in rows.all()]
    pairs += [(c.id, c.successor_id) for c in changed if c.successor_id]
    if not pairs:
        return {}
    found = await db.execute(
        select(Card).where(
            Card.id.in_({old for _, old in pairs}), *scope.where(Card, mode="module")
        )
    )
    cards = {c.id: c for c in found.scalars().all()}
    out: dict[uuid.UUID, list[Card]] = {}
    for new, old in pairs:
        if old in cards:
            out.setdefault(new, []).append(cards[old])
    return out
