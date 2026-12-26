"""What a service is linked to, and what it depends on.

Two different questions, kept apart by ``role``:

* ``dependency`` — a change to the card reaches the service. Each relation type
  already says so: ``impact_propagation`` (``impact_semantics``) names the end a
  change starts from. The walk goes on from these cards only.
* ``ownership`` / ``change`` / ``context`` — an owner, a project, a beneficiary,
  a KPI. Shown when linked to the service itself, and never walked through:
  sharing an owner, a policy or a project makes no two services depend on each
  other.

Every card carries the recorded steps that lead to it, by the shortest path.
Cancelled projects are counted, never listed as part of the delivery.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import brief
from app.services.govorg_reports.strategy import cancelled
from app.services.graph_scope import hidden_card_type_keys, hidden_neighbour_ids
from app.services.impact_semantics import propagates
from app.services.lifecycle import lifecycle_in_effect_sql

DEPENDENCY, OWNERSHIP, CHANGE, CONTEXT = "dependency", "ownership", "change", "context"
#: When two relationships link the same pair, the stronger statement is shown.
_ORDER = (DEPENDENCY, OWNERSHIP, CHANGE, CONTEXT)
_LAYERS = (
    *("Strategy", "Business", "Beneficiary Experience", "Application"),
    *("Data", "Technology", "Security"),
)


def role_of(relation: Relation, reached: Card, rule: tuple[str | None, str | None] | None) -> str:
    """What the relationship says about the card it leads to. ``rule`` is the
    relation type's ``(impact_propagation, purpose)``."""
    propagation, purpose = rule or (None, None)
    if reached.type in semantics.type_keys("organizations"):
        return OWNERSHIP
    if reached.type in semantics.type_keys("delivery_containers"):
        return CHANGE
    # A policy or a mandate is accountable too, but it is nobody's owner.
    if purpose in ("ownership", "change"):
        return CONTEXT
    # An unassessed type (a workspace's own) keeps being followed.
    depends = propagates(propagation, from_source=relation.source_id == reached.id)
    return CONTEXT if depends is False else DEPENDENCY


async def trace(db: AsyncSession, scope: CardReadScope, root: Card, depth: int) -> dict[str, Any]:
    rules = {
        key: (propagation, purpose)
        for key, propagation, purpose in (
            await db.execute(
                select(RelationType.key, RelationType.impact_propagation, RelationType.purpose)
            )
        ).all()
    }
    hidden_types = await hidden_card_type_keys(db)
    kept: dict[uuid.UUID, Card] = {root.id: root}
    found: dict[uuid.UUID, dict[str, Any]] = {root.id: {"hops": 0, "steps": []}}
    hidden_reached: set[uuid.UUID] = set()
    stopped: set[uuid.UUID] = set()
    walked: list[Relation] = []
    edges: dict[uuid.UUID, dict[str, str]] = {}
    frontier = {root.id}
    for hop in range(1, depth + 1):
        if not frontier:
            break
        # Relations in effect today: planned and ended ones are not part of how
        # the service is delivered now.
        rows = await db.execute(
            select(Relation).where(
                Relation.source_id.in_(frontier) | Relation.target_id.in_(frontier),
                lifecycle_in_effect_sql(Relation),
            )
        )
        relations = list(rows.scalars().all())
        walked += relations
        ends = {end for r in relations for end in (r.source_id, r.target_id)} - kept.keys()
        cards = await db.execute(
            select(Card).where(
                Card.id.in_(ends), Card.status == "ACTIVE", *scope.where(Card, mode="module")
            )
        )
        near = {c.id: c for c in cards.scalars().all()}
        hidden_reached |= {cid for cid, c in near.items() if c.type in hidden_types}

        steps = []
        for r in relations:
            for start, end in ((r.source_id, r.target_id), (r.target_id, r.source_id)):
                card = near.get(end)
                if start not in frontier or card is None or end in hidden_reached:
                    continue
                role = role_of(r, card, rules.get(r.type))
                if hop > 1 and role != DEPENDENCY:
                    continue
                if cancelled(card):
                    stopped.add(end)
                    continue
                steps.append((_ORDER.index(role), str(r.id), start, card, r, role))
        frontier = set()
        for _, _, start, card, r, role in sorted(steps, key=lambda s: s[:2]):
            edges[r.id] = {
                "type": r.type,
                "source_id": str(r.source_id),
                "target_id": str(r.target_id),
            }
            if card.id in found:
                continue
            kept[card.id] = card
            found[card.id] = {
                "hops": hop,
                "role": role,
                "steps": [
                    *found[start]["steps"],
                    {"relation": r.type, "reverse": r.source_id != start, "card": brief(card)},
                ],
            }
            if role == DEPENDENCY:
                frontier.add(card.id)

    categories = dict((await db.execute(select(CardType.key, CardType.category))).tuples().all())
    names = (*_LAYERS, "AI") if semantics.is_govorg() else _LAYERS
    layers: dict[str, list[dict[str, Any]]] = {name: [] for name in names}
    other: list[dict[str, Any]] = []
    for card in kept.values():
        if card.id == root.id:
            continue
        at = found[card.id]
        layers.get(categories.get(card.type) or "", other).append(
            {
                **brief(card),
                "architecture_state": card.architecture_state or "current",
                "hops": at["hops"],
                "role": at["role"],
                "path": {"start": brief(root), "steps": at["steps"]},
            }
        )
    for listed in (*layers.values(), other):
        listed.sort(
            key=lambda e: (_ORDER.index(e["role"]), e["hops"], e["type"], e["name"].lower())
        )
    return {
        "root": brief(root),
        "layers": [{"category": name, "cards": cards} for name, cards in layers.items()],
        "other": other,
        "edges": list(edges.values()),
        "scope": {
            "relations": "in_effect_today",
            "cancelled_projects": len(stopped),
            "hidden_types_included": False,
            "hidden_type_neighbour_count": len(
                hidden_neighbour_ids(walked, {str(i) for i in kept}, hidden_reached)
            ),
        },
    }
