"""What an organizational unit owns, for a file or a figure of one department.

A unit owns the cards at the other end of an *ownership* relationship in effect
today, and a department is the unit with every unit below it. The same
relationships decide who owns a card in the inventory readiness report.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.relation_type import RelationType
from app.services import semantics
from app.services.lifecycle import lifecycle_in_effect


async def ownership_types(db: AsyncSession) -> dict[str, str]:
    """Relationship type → the building block it gives a unit as owner."""
    rows = await db.execute(
        select(RelationType.key, RelationType.target_type_key).where(
            RelationType.is_hidden.is_(False),
            RelationType.purpose == "ownership",
            RelationType.source_type_key == semantics.type_key("organization"),
        )
    )
    return {key: target for key, target in rows.all()}


async def ownable_types(db: AsyncSession) -> frozenset[str]:
    """Building blocks whose cards can be told apart by department. A unit
    belongs to itself."""
    types = await ownership_types(db)
    return frozenset(types.values()) | {semantics.type_key("organization")}


def with_units_below(unit_id: uuid.UUID, cards: Iterable[Any]) -> set[uuid.UUID]:
    """The unit and every unit under it, among ``cards`` (id, type, parent_id)."""
    unit_type = semantics.type_key("organization")
    below: dict[uuid.UUID, list[uuid.UUID]] = {}
    for card in cards:
        if card.type == unit_type and card.parent_id is not None:
            below.setdefault(card.parent_id, []).append(card.id)
    found = {unit_id}
    waiting = [unit_id]
    while waiting:
        for child in below.get(waiting.pop(), ()):
            if child not in found:
                found.add(child)
                waiting.append(child)
    return found


async def owned_by(
    db: AsyncSession, unit_id: uuid.UUID, cards: Iterable[Any], links: Iterable[Any]
) -> tuple[frozenset[str], frozenset[uuid.UUID]]:
    """The ownable building blocks, and the ids the department owns."""
    types = await ownership_types(db)
    units = with_units_below(unit_id, cards)
    owned = {
        link.target_id
        for link in links
        if link.type in types and link.source_id in units and lifecycle_in_effect(link.lifecycle)
    }
    ownable = frozenset(types.values()) | {semantics.type_key("organization")}
    return ownable, frozenset(owned | units)
