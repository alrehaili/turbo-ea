"""Which capabilities serve an objective: the reverse view of FC05-02.

Each capability is counted once, in its strongest class: a direct *Supports* link,
then a valid path through a project that changes it or a process, group or service
that realizes it. What a parent has is shown, and never counted for its children.
Only a strategic capability without a link is a gap. An operational or supporting
one is listed, and one without a recorded type is a group of its own.
"""

from __future__ import annotations

import uuid
from collections import Counter
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.delivery_work import cancelled
from app.services.govorg_reports.graph import (
    attribute,
    brief,
    briefs,
    by_name,
    choice,
    linked,
    load_graph,
)
from app.services.govorg_reports.strategy import objective_paths, percent

_SUPPORTS = "govorgRel021"
_REALIZED = ("govorgRel060", "govorgRel061", "govorgRel062")
_OWNS_CAPABILITY, _OWNS_OBJECTIVE, _OWNS_PROJECT = "govorgRel044", "govorgRel004", "govorgRel006"
_REALIZING = {"BusinessProcess", "ProcessesGroup", "GovService"}

CLASSES = ("direct", "indirect", "inherited_only", "none")
_COVERED = ("direct", "indirect")
UNKNOWN_TYPE = "not_recorded"
TYPES = ("strategic", "operational", "supporting", UNKNOWN_TYPE)


async def strategic_coverage(db: AsyncSession, scope: CardReadScope) -> dict[str, Any]:
    changes = semantics.link_keys("project_change")
    contributes = semantics.link_keys("delivery_objective")
    graph = await load_graph(
        db,
        scope,
        {"BusinessCapability", "Objective", "OrganizationalUnit", *_REALIZING}
        | set(semantics.type_keys("delivery_containers")),
        {
            *(_SUPPORTS, *_REALIZED, _OWNS_CAPABILITY, _OWNS_OBJECTIVE, _OWNS_PROJECT),
            *semantics.link_keys("objective_initiative", "initiative_project"),
            *contributes,
            *changes,
        },
    )
    capabilities = graph.of("BusinessCapability")
    objectives = graph.targets(_SUPPORTS)
    realized = graph.targets(*_REALIZED)
    changed_by = graph.sources(*changes)
    owners = graph.sources(_OWNS_CAPABILITY)

    # project → the objectives it contributes to; cancelled work is left out already.
    contributed: dict[uuid.UUID, dict[uuid.UUID, Card]] = {}
    for objective_id, projects in objective_paths(graph).items():
        for project_id in projects:
            contributed.setdefault(project_id, {})[objective_id] = graph.cards[objective_id]

    def ways(card: Card) -> list[dict[str, Any]]:
        """Each recorded path: capability → (what realizes it) → project → objective."""
        found = []
        for via in (None, *by_name({c.id: c for c in linked(realized, card.id)}.values())):
            subject = via or card
            for project in by_name({c.id: c for c in linked(changed_by, subject.id)}.values()):
                if project.type != semantics.type_key("delivery") or cancelled(project):
                    continue
                for objective in by_name(contributed.get(project.id, {}).values()):
                    found.append(
                        {
                            "through": brief(via) if via else None,
                            "project": brief(project),
                            "objective": brief(objective),
                        }
                    )
        return found

    paths = {c.id: ways(c) for c in capabilities}
    own = {
        c.id: "direct" if objectives.get(c.id) else "indirect" if paths[c.id] else None
        for c in capabilities
    }
    known = {c.id: c for c in capabilities}

    def covered_above(card: Card) -> Card | None:
        seen, at = {card.id}, card.parent_id
        while at in known and at not in seen:
            if own[at]:
                return known[at]
            seen.add(at)
            at = known[at].parent_id
        return None

    rows = []
    for card in capabilities:
        above = covered_above(card) if own[card.id] is None else None
        kind = choice(card, "capabilityType")
        rows.append(
            {
                **brief(card),
                "parent_id": str(card.parent_id) if card.parent_id in known else None,
                "capability_type": kind if kind in TYPES else None,
                "importance": attribute(card, "strategicImportance"),
                "class": own[card.id] or ("inherited_only" if above else "none"),
                "objectives": briefs(linked(objectives, card.id)),
                "paths": paths[card.id],
                "covered_parent": brief(above) if above else None,
                "owners": briefs(linked(owners, card.id)),
            }
        )

    def counted(some: list[dict[str, Any]]) -> dict[str, Any]:
        classes = Counter(row["class"] for row in some)
        return {"capabilities": len(some), **{key: classes[key] for key in CLASSES}}

    by_type = {
        kind: counted([r for r in rows if (r["capability_type"] or UNKNOWN_TYPE) == kind])
        for kind in TYPES
    }
    strategic = by_type["strategic"]
    covered = sum(strategic[key] for key in _COVERED)

    held = {
        key: {
            unit_id: {c.id for c, _ in found if not cancelled(c)}
            for unit_id, found in graph.targets(key).items()
        }
        for key in (_OWNS_CAPABILITY, _OWNS_OBJECTIVE, _OWNS_PROJECT)
    }
    units = []
    for unit in graph.of("OrganizationalUnit"):
        mine = {str(cid) for cid in held[_OWNS_CAPABILITY].get(unit.id, ())}
        found = {
            **counted([r for r in rows if r["id"] in mine]),
            "objectives": len(held[_OWNS_OBJECTIVE].get(unit.id, ())),
            "projects": len(held[_OWNS_PROJECT].get(unit.id, ())),
        }
        if any(found.values()):
            units.append({"unit": brief(unit), **found})
    unowned = [r for r in rows if not r["owners"]]
    if unowned:
        # Objectives and projects without an owner are not this report's subject.
        units.append({"unit": None, **counted(unowned), "objectives": None, "projects": None})

    return {
        "capabilities": rows,
        "by_type": by_type,
        "by_unit": units,
        "summary": {
            **counted(rows),
            "strategic": strategic["capabilities"],
            "strategic_covered": covered,
            "strategic_pct": percent(covered, strategic["capabilities"]),
            "strategic_gaps": strategic["capabilities"] - covered,
            "type_unknown": by_type[UNKNOWN_TYPE]["capabilities"],
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
