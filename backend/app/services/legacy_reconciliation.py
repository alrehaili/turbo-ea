"""Legacy-asset reconciliation preview (fix plan Part 02).

Cards of hidden card types (generic types superseded by native NORA building
blocks, or types an administrator hid) drop out of the landscape views, so an
administrator needs one place that lists them before deciding anything. This
report is **read-only**: it never converts, archives or deletes a card.

Per hidden type with ACTIVE cards the reader may see: the card count, how many
relations in effect today touch them, a sample of cards, and **native mapping
candidates** — visible types of the same category. A type with several
candidates is ``ambiguous`` and needs a person to choose per card; one with
none is ``unmapped``. A candidate is never inferred from a type name alone, and
nothing is applied automatically: conversion, when an owner decides on it, is a
separate, reviewed step (keep each card's id; record the old type in history).
"""

from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.services.card_read_scope import CardReadScope
from app.services.lifecycle import lifecycle_in_effect_sql

SAMPLE_SIZE = 25


async def legacy_reconciliation(db: AsyncSession, *, read_scope: CardReadScope) -> dict:
    types = list((await db.execute(select(CardType))).scalars().all())
    hidden = [t for t in types if t.is_hidden]
    visible_by_category: dict[str | None, list[str]] = {}
    for t in types:
        if not t.is_hidden:
            visible_by_category.setdefault(t.category, []).append(t.key)

    rows: list[dict] = []
    for t in sorted(hidden, key=lambda x: x.key):
        scoped = (
            Card.type == t.key,
            Card.status == "ACTIVE",
            *read_scope.where(Card, mode="inventory"),
        )
        count = (await db.execute(select(func.count()).select_from(Card).where(*scoped))).scalar()
        if not count:
            continue
        ids = select(Card.id).where(*scoped)
        rel_count = (
            await db.execute(
                select(func.count())
                .select_from(Relation)
                .where(
                    or_(Relation.source_id.in_(ids), Relation.target_id.in_(ids)),
                    lifecycle_in_effect_sql(Relation),
                )
            )
        ).scalar()
        sample = await db.execute(
            select(Card.id, Card.name).where(*scoped).order_by(Card.name).limit(SAMPLE_SIZE)
        )
        candidates = sorted(visible_by_category.get(t.category, [])) if t.category else []
        rows.append(
            {
                "type": t.key,
                "category": t.category,
                "card_count": count,
                "relation_count": rel_count,
                "sample": [{"id": str(i), "name": n} for i, n in sample.all()],
                "candidates": candidates,
                "mapping": (
                    "unmapped"
                    if not candidates
                    else "single_candidate"
                    if len(candidates) == 1
                    else "ambiguous"
                ),
            }
        )
    return {
        "read_only": True,
        "types": rows,
        "total_cards": sum(r["card_count"] for r in rows),
    }
