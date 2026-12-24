"""The cards and relationships a workbook covers, as one reader sees them."""

from __future__ import annotations

import re
import uuid
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.calculation import Calculation
from app.models.card import Card
from app.models.card_type import CardType
from app.models.card_type_category import CardTypeCategory
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services.card_read_scope import CardReadScope
from app.services.card_resolver import Candidate, CardResolver
from app.services.govorg_workbook import layout as lay

_ID_SUFFIX = re.compile(r"\s*#([0-9a-fA-F-]{36})\s*$")


@dataclass(frozen=True)
class CardRow:
    """One card, detached from the session."""

    id: uuid.UUID
    type: str
    name: str
    description: str | None = None
    alias: str | None = None
    translations: Mapping = field(default_factory=dict)
    subtype: str | None = None
    parent_id: uuid.UUID | None = None
    successor_id: uuid.UUID | None = None
    lifecycle: Mapping = field(default_factory=dict)
    architecture_state: str = "current"
    change_type: str | None = None
    attributes: Mapping = field(default_factory=dict)
    reference: str | None = None
    version: str = ""

    def value(self, key: str) -> Any:
        """The stored value behind a column; card references are left to
        :class:`Index`."""
        if key.startswith("attributes."):
            return self.attributes.get(key.removeprefix("attributes."))
        if key.startswith("lifecycle."):
            return self.lifecycle.get(key.removeprefix("lifecycle."))
        if key.endswith(".ar"):
            return (self.translations.get("ar") or {}).get(key.removesuffix(".ar"))
        return getattr(self, key)


@dataclass(frozen=True)
class LinkRow:
    id: uuid.UUID
    type: str
    source_id: uuid.UUID
    target_id: uuid.UUID
    description: str | None
    lifecycle: Mapping
    attributes: Mapping
    version: str

    def value(self, key: str) -> Any:
        if key.startswith("attributes."):
            return self.attributes.get(key.removeprefix("attributes."))
        if key.startswith("lifecycle."):
            return self.lifecycle.get(key.removeprefix("lifecycle."))
        return getattr(self, key)


class CardReferenceError(ValueError):
    """A cell that names a card in a way that fits several."""

    def __init__(self, code: str, **params: Any) -> None:
        super().__init__(code)
        self.code = code
        self.params = params


class Index:
    """How a card is written in a cell, and which card a cell means.

    A card is written as its path from the top (``Parent / Child``), and with
    ``#`` and its ID behind it only when that path would not find it again.
    """

    def __init__(self, cards: Mapping[uuid.UUID, CardRow]) -> None:
        self.cards = cards
        found: dict[tuple[str, str], list[Candidate]] = {}
        for card in cards.values():
            key = (card.type, card.name.strip().lower())
            found.setdefault(key, []).append(Candidate(card.id, self._path(card), card.name))
        self._resolver = CardResolver({}, found, {})

    def _path(self, card: CardRow) -> tuple[str, ...]:
        # Only through cards the reader sees: a hidden ancestor is not named.
        names: list[str] = []
        seen = {card.id}
        parent = self.cards.get(card.parent_id) if card.parent_id else None
        while parent is not None and parent.id not in seen:
            seen.add(parent.id)
            names.append(parent.name)
            parent = self.cards.get(parent.parent_id) if parent.parent_id else None
        return tuple(reversed(names))

    def shown(self, card_id: uuid.UUID) -> str:
        card = self.cards[card_id]
        text = " / ".join(
            n.strip().replace("\\", "\\\\").replace("/", "\\/")
            for n in (*self._path(card), card.name)
        )
        text = lay.clean_text(text)
        if self._resolver.resolve(card.type, text).card_id != card_id:
            text = f"{text} #{card_id}"
        return text

    def find(self, type_key: str, text: str) -> uuid.UUID | None:
        """The card a cell means; ``None`` when there is no such card.
        Raises :class:`CardReferenceError` when several fit."""
        if match := _ID_SUFFIX.search(text):
            card = self.cards.get(lay.as_uuid(match[1]) or uuid.UUID(int=0))
            return card.id if card is not None and card.type == type_key else None
        result = self._resolver.resolve(type_key, text, literal_fallback=True)
        if result.status == "ambiguous":
            hits = [f"{c.display_path} #{c.id}" for c in (result.candidates or [])[:3]]
            raise CardReferenceError("reference_ambiguous", value=text, cards="; ".join(hits))
        return result.card_id


@dataclass
class Landscape:
    layout: lay.Layout
    cards: dict[uuid.UUID, CardRow]
    links: dict[uuid.UUID, LinkRow]

    @classmethod
    async def load(cls, db: AsyncSession, scope: CardReadScope) -> Landscape:
        layout = await _layout(db, scope)
        cards: dict[uuid.UUID, CardRow] = {}
        rows = await db.execute(
            select(
                Card.id,
                Card.type,
                Card.name,
                Card.description,
                Card.alias,
                Card.translations,
                Card.subtype,
                Card.parent_id,
                Card.successor_id,
                Card.lifecycle,
                Card.architecture_state,
                Card.change_type,
                Card.attributes,
                Card.reference,
                Card.updated_at,
            )
            .where(
                Card.type.in_(layout.types),
                Card.status == "ACTIVE",
                *scope.where(Card, mode="inventory"),
            )
            .order_by(Card.name, Card.id)
        )
        for r in rows:
            cards[r.id] = CardRow(
                id=r.id,
                type=r.type,
                name=r.name,
                description=r.description,
                alias=r.alias,
                translations=r.translations or {},
                subtype=r.subtype,
                parent_id=r.parent_id,
                successor_id=r.successor_id,
                lifecycle=r.lifecycle or {},
                architecture_state=r.architecture_state,
                change_type=r.change_type,
                attributes=r.attributes or {},
                reference=r.reference,
                version=r.updated_at.isoformat(),
            )
        links = {
            r.id: LinkRow(
                r.id,
                r.type,
                r.source_id,
                r.target_id,
                r.description,
                r.lifecycle or {},
                r.attributes or {},
                r.updated_at.isoformat(),
            )
            for r in await db.execute(
                select(
                    Relation.id,
                    Relation.type,
                    Relation.source_id,
                    Relation.target_id,
                    Relation.description,
                    Relation.lifecycle,
                    Relation.attributes,
                    Relation.updated_at,
                )
                .where(Relation.type.in_(layout.relationship_types))
                .order_by(Relation.type, Relation.id)
            )
            if r.source_id in cards and r.target_id in cards
        }
        return cls(layout, cards, links)


async def _layout(db: AsyncSession, scope: CardReadScope) -> lay.Layout:
    order = {
        key: position
        for key, position in await db.execute(
            select(CardTypeCategory.key, CardTypeCategory.sort_order)
        )
    }
    rows = (await db.execute(select(CardType).where(CardType.is_hidden.is_(False)))).scalars()
    types = sorted(
        # Held at all, not only by a role on one card: a new card needs its sheet.
        (t for t in rows if scope.type_readable(t.key, mode="inventory")),
        key=lambda t: (order.get(t.category or "", 999), t.sort_order, t.label),
    )
    calculated: dict[str, set[str]] = {}
    for type_key, field_key in await db.execute(
        select(Calculation.target_type_key, Calculation.target_field_key).where(
            Calculation.is_active.is_(True)
        )
    ):
        calculated.setdefault(type_key, set()).add(field_key)
    names = {t.key: lay.labels_of(t) for t in types}
    relations = await db.execute(
        select(RelationType)
        .where(
            RelationType.is_hidden.is_(False),
            RelationType.source_type_key.in_(names),
            RelationType.target_type_key.in_(names),
        )
        .order_by(RelationType.sort_order, RelationType.key)
    )
    return lay.Layout(
        types=names,
        cards={t.key: lay.card_columns(t, frozenset(calculated.get(t.key, ()))) for t in types},
        relationship_types=lay.relationship_types(relations.scalars(), names),
    )
