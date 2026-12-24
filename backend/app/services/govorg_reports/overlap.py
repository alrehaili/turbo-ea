"""Application overlap and reuse opportunities (FC05-08).

Two applications are a candidate when they share a function, process or service.
Sharing only a capability is a screening signal. Neither proves a duplicate: that
is what the assessment of the pair decides.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import date
from itertools import combinations
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services import assessment_kinds, semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import brief, briefs, is_current, linked, load_graph

_MODULES, _MODULE_FUNCTIONS = (
    "relNora2ApplicationApplicationModule",
    "relNora2ApplicationModuleApplicationFunction",
)
_FUNCTIONS = "govorgRel141"
#: An application, a module or a function → the process or service it serves.
_WORK = (
    *("govorgRel729", "relNora2ApplicationBusinessProcess", "govorgRel148", "govorgRel150"),
    *("govorgRel730", "govorgRel147", "govorgRel149", "govorgRel155"),
)
_CAPABILITY = ("govorgRel153", "govorgRel154")
#: Pairs sent to the browser; the counts always cover all of them.
MAX_PAIRS = 500


def similarity(one: set[uuid.UUID], other: set[uuid.UUID]) -> float | None:
    """Jaccard, in percent. Nothing recorded on one side cannot be compared."""
    if not one or not other:
        return None
    return round(100 * len(one & other) / len(one | other), 1)


async def report(
    db: AsyncSession, scope: CardReadScope, today: date, *, with_assessments: bool
) -> dict[str, Any]:
    capability = (*semantics.link_keys("application_capability"), *_CAPABILITY)
    graph = await load_graph(
        db,
        scope,
        {"Application", "ApplicationModule", "ApplicationFunction"}
        | {"BusinessProcess", "GovService", "BusinessCapability"},
        {_MODULES, _MODULE_FUNCTIONS, _FUNCTIONS, *_WORK, *capability},
    )
    whole = scope.is_unrestricted(mode="module")
    inside = graph.targets(_MODULES, _MODULE_FUNCTIONS, _FUNCTIONS)
    work, capabilities = graph.targets(*_WORK), graph.targets(*capability)
    apps = {a.id: a for a in graph.of("Application") if is_current(a, today)}
    does: dict[uuid.UUID, set[uuid.UUID]] = {}
    supports: dict[uuid.UUID, set[uuid.UUID]] = {}
    for app_id in apps:
        parts = {app_id}
        for part in linked(inside, app_id):
            parts |= {part.id, *(f.id for f in linked(inside, part.id))}
        functions = {p for p in parts if graph.cards[p].type == "ApplicationFunction"}
        does[app_id] = functions | {c.id for p in parts for c in linked(work, p)}
        supports[app_id] = {c.id for p in parts for c in linked(capabilities, p)}

    pairs: set[tuple[uuid.UUID, uuid.UUID]] = set()
    for sets in (does, supports):
        users: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
        for app_id, found in sets.items():
            for card_id in found:
                users[card_id].append(app_id)
        for holders in users.values():
            pairs.update(combinations(sorted(holders, key=str), 2))

    assessed = (
        await assessment_kinds.latest(db, assessment_kinds.OVERLAP, apps)
        if with_assessments
        else {}
    )

    def cards(ids: set[uuid.UUID]) -> list[dict[str, str]]:
        return briefs(graph.cards[i] for i in ids)

    def approved(card: Card) -> bool:
        return card.approval_status == "APPROVED"

    rows: list[dict[str, Any]] = []
    for first, second in pairs:
        shared = does[first] & does[second]
        # The sets are complete only for approved cards the reader sees in full.
        comparable = whole and approved(apps[first]) and approved(apps[second])
        rows.append(
            {
                "id": f"{first}:{second}",
                "first": brief(apps[first]),
                "second": brief(apps[second]),
                "basis": "functional" if shared else "capability",
                "shared": cards(shared),
                "capabilities": cards(supports[first] & supports[second]),
                "only_first": cards(does[first] - does[second]),
                "only_second": cards(does[second] - does[first]),
                "similarity": similarity(does[first], does[second]) if comparable else None,
                "assessment": assessed.get((first, second)),
            }
        )
    rows.sort(
        key=lambda r: (
            r["basis"] != "functional",
            -(r["similarity"] or 0),
            -len(r["shared"]),
            -len(r["capabilities"]),
            r["first"]["name"].lower(),
            r["second"]["name"].lower(),
        )
    )
    decided = [r for r in rows if assessment_kinds.in_force(r["assessment"])]
    return {
        "pairs": rows[:MAX_PAIRS],
        "summary": {
            "pairs": len(rows),
            "functional": sum(1 for r in rows if r["basis"] == "functional"),
            "decided": len(decided) if with_assessments else None,
            "applications": len(apps),
            "comparable": sum(1 for a in apps if does[a]),
        },
        "restricted": not whole,
    }
