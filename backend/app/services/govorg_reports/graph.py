"""The cards and relationships a report reads, as one reader may see them."""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.relation import Relation
from app.services.card_read_scope import CardReadScope
from app.services.graph_scope import hidden_card_type_keys
from app.services.lifecycle import (
    lifecycle_in_effect,
    lifecycle_in_effect_sql,
    parse_lifecycle_date,
)

Linked = dict[uuid.UUID, list[tuple[Card, Relation]]]


def attribute(card: Card, key: str) -> Any:
    return (card.attributes or {}).get(key)


def day(card: Card, key: str) -> date | None:
    return parse_lifecycle_date(attribute(card, key))


def is_current(card: Card, on: date) -> bool:
    """Part of the current architecture, and its own lifecycle says so too."""
    return card.architecture_state == "current" and lifecycle_in_effect(card.lifecycle, on=on)


def choice(card: Card, key: str) -> str | None:
    """A recorded option; "not assessed" and an empty field are both unknown."""
    value = attribute(card, key)
    return value if value and value != "notAssessed" else None


def choices(card: Card, key: str) -> list[str]:
    value = attribute(card, key)
    listed = value if isinstance(value, list) else [value] if value else []
    return [str(v) for v in listed if v != "notAssessed"]


def brief(card: Card) -> dict[str, Any]:
    """A card as the reports name it, with its name in other languages if any."""
    out: dict[str, Any] = {"id": str(card.id), "name": card.name, "type": card.type}
    names = {
        locale: fields["name"]
        for locale, fields in (card.translations or {}).items()
        if isinstance(fields, dict) and fields.get("name")
    }
    if names:
        out["names"] = names
    return out


def briefs(cards: Iterable[Card]) -> list[dict[str, Any]]:
    """Each card once, by name."""
    return [brief(c) for c in by_name({c.id: c for c in cards}.values())]


def by_name(cards: Iterable[Card]) -> list[Card]:
    return sorted(cards, key=lambda c: (c.name.lower(), str(c.id)))


@dataclass
class Graph:
    """Active cards and the relationships in effect between them."""

    cards: dict[uuid.UUID, Card]
    relations: list[Relation] = field(default_factory=list)

    def of(self, *types: str) -> list[Card]:
        return by_name(c for c in self.cards.values() if c.type in types)

    def pairs(self, *keys: str) -> Iterator[tuple[Card, Card, Relation]]:
        for r in self.relations:
            source, target = self.cards.get(r.source_id), self.cards.get(r.target_id)
            if r.type in keys and source is not None and target is not None:
                yield source, target, r

    def targets(self, *keys: str) -> Linked:
        """source id → what it is linked to."""
        out: Linked = {}
        for source, target, r in self.pairs(*keys):
            out.setdefault(source.id, []).append((target, r))
        return out

    def sources(self, *keys: str) -> Linked:
        """target id → what is linked to it."""
        out: Linked = {}
        for source, target, r in self.pairs(*keys):
            out.setdefault(target.id, []).append((source, r))
        return out


def linked(links: Linked, card_id: uuid.UUID) -> list[Card]:
    return [card for card, _ in links.get(card_id, [])]


async def load_graph(
    db: AsyncSession,
    scope: CardReadScope,
    types: Iterable[str],
    keys: Iterable[str],
    *,
    on: date | None = None,
) -> Graph:
    """Every active card of ``types`` the reader may see, and the relationships
    of ``keys`` between them that are in effect on the day."""
    shown = set(types) - await hidden_card_type_keys(db)
    cards = await db.execute(
        select(Card).where(
            Card.type.in_(shown), Card.status == "ACTIVE", *scope.where(Card, mode="module")
        )
    )
    relations = await db.execute(
        select(Relation).where(
            Relation.type.in_(set(keys)), lifecycle_in_effect_sql(Relation, today=on)
        )
    )
    return Graph({c.id: c for c in cards.scalars().all()}, list(relations.scalars().all()))


async def load_around(
    db: AsyncSession, scope: CardReadScope, centers: Iterable[uuid.UUID], keys: Iterable[str]
) -> Graph:
    """The given cards and their direct neighbours over ``keys``, in effect today."""
    ids = set(centers)
    rows = await db.execute(
        select(Relation).where(
            Relation.type.in_(set(keys)),
            Relation.source_id.in_(ids) | Relation.target_id.in_(ids),
            lifecycle_in_effect_sql(Relation),
        )
    )
    relations = list(rows.scalars().all())
    ids |= {end for r in relations for end in (r.source_id, r.target_id)}
    cards = await db.execute(
        select(Card).where(
            Card.id.in_(ids), Card.status == "ACTIVE", *scope.where(Card, mode="module")
        )
    )
    hidden = await hidden_card_type_keys(db)
    return Graph({c.id: c for c in cards.scalars().all() if c.type not in hidden}, relations)
