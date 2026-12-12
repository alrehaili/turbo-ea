"""Import from inventory — read side.

A data model never reads the inventory on its own: a person picks the cards,
sees what they would become, and confirms. This module answers the "what they
would become" half: each picked card with the attribute cards related to it,
shaped by the caller's ``CardReadScope`` (module mode). The write half is an
ordinary command (``entity.create`` / ``attribute.create`` / ``trace.create``),
so it carries the same validation, revision check and undo as any edit.

Rules:
- A picked card the caller may not read, or that is archived or missing, is
  404 for the whole request: a single hidden card is indistinguishable from a
  missing one.
- An attribute card the caller may not read is left out, never named.
- A relation not in effect today does not make a card an attribute.
- Several relation types may link the same pair: attributes are de-duplicated
  by card id, never by relation type.
"""

from __future__ import annotations

import uuid

from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models.card import Card
from app.models.relation import Relation
from app.services.card_read_scope import CardReadScope
from app.services.data_model.service import ServiceError
from app.services.lifecycle import lifecycle_in_effect_sql

ATTRIBUTE_TYPE = "DataAttribute"
MAX_CARDS = 50


def _card(c: Card) -> dict:
    return {"id": str(c.id), "type": c.type, "name": c.name, "description": c.description}


async def inventory_proposal(
    db: AsyncSession, scope: CardReadScope, card_ids: list[uuid.UUID]
) -> list[dict]:
    """Each picked card, in the order given, with its readable attribute cards."""
    wanted = list(dict.fromkeys(card_ids))
    if not wanted:
        return []
    if len(wanted) > MAX_CARDS:
        raise ServiceError(422, "DM_TOO_MANY_CARDS", f"Pick at most {MAX_CARDS} cards")
    rows = (
        await db.execute(
            select(Card).where(
                Card.id.in_(wanted),
                Card.status == "ACTIVE",
                *scope.where(Card, mode="module"),
            )
        )
    ).scalars()
    picked = {c.id: c for c in rows}
    if set(wanted) - set(picked):
        raise ServiceError(404, "DM_CARD_NOT_FOUND", "Card not found")

    other = aliased(Card)
    links = (
        await db.execute(
            select(Relation.source_id, Relation.target_id, other)
            .join(
                other,
                or_(
                    and_(Relation.source_id.in_(wanted), other.id == Relation.target_id),
                    and_(Relation.target_id.in_(wanted), other.id == Relation.source_id),
                ),
            )
            .where(
                other.type == ATTRIBUTE_TYPE,
                other.status == "ACTIVE",
                lifecycle_in_effect_sql(Relation),
                *scope.where(other, mode="module"),
            )
        )
    ).all()
    attributes: dict[uuid.UUID, dict[uuid.UUID, Card]] = {cid: {} for cid in wanted}
    for source_id, target_id, attr in links:
        owner = source_id if attr.id == target_id else target_id
        if owner in attributes and owner != attr.id:
            attributes[owner][attr.id] = attr
    return [
        {
            "card": _card(picked[cid]),
            "attributes": [
                {"card_id": str(a.id), "name": a.name, "description": a.description}
                for a in sorted(attributes[cid].values(), key=lambda a: (a.name.lower(), str(a.id)))
            ],
        }
        for cid in wanted
    ]
