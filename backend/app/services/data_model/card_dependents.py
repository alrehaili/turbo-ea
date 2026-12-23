"""What a permanent card deletion takes out of data-model drafts (plan §11.8 Q9).

A card hard-deleted by an administrator leaves every draft that names it: its
traces and context cards cascade away (with the concept relationships that end
on those context cards), a group's domain association and a relationship's
inventory provenance are cleared. Archiving — the normal path — touches no
model. Published revisions are immutable and keep the card under its captured
label.

* ``references`` counts, per model, what a deletion of ``card_ids`` would take.
* ``visible_references`` is the warning shown before the deletion: only the
  models the person may view are named; no count of other models is given.
* ``record_deletion_impact`` writes one Security & admin log row per affected
  model, in the deletion's transaction and before its rows go. A deleted Data
  Model card leaves its designer model, which takes over the card's name.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.data_model import (
    DataModel,
    DataModelConceptRelationship,
    DataModelContextRef,
    DataModelGroup,
    DataModelTrace,
)
from app.models.user import User
from app.services import audit_log
from app.services.data_model import access as dm_access

_COUNTS = ("traces", "context_cards", "relationships", "provenance_cleared", "group_domains")


async def references(db: AsyncSession, card_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, dict]:
    """``{model_id: {traces, context_cards, relationships, provenance_cleared,
    group_domains}}`` for every model whose draft names one of ``card_ids``."""
    ids = list({uuid.UUID(str(c)) for c in card_ids})
    if not ids:
        return {}
    out: dict[uuid.UUID, dict[str, int]] = {}

    def bump(mid: uuid.UUID, name: str, n: int = 1) -> None:
        out.setdefault(mid, dict.fromkeys(_COUNTS, 0))[name] += n

    t_ = DataModelTrace
    for (mid,) in await db.execute(select(t_.model_id).where(t_.card_id.in_(ids))):
        bump(mid, "traces")
    c_ = DataModelContextRef
    gone_refs: set[tuple[uuid.UUID, uuid.UUID]] = set()
    for mid, rid in await db.execute(select(c_.model_id, c_.id).where(c_.card_id.in_(ids))):
        bump(mid, "context_cards")
        gone_refs.add((mid, rid))
    g_ = DataModelGroup
    for (mid,) in await db.execute(select(g_.model_id).where(g_.domain_card_id.in_(ids))):
        bump(mid, "group_domains")
    r_ = DataModelConceptRelationship
    ref_ids = [rid for _m, rid in gone_refs]
    rows = await db.execute(
        select(
            r_.model_id,
            r_.source_context_id,
            r_.target_context_id,
            r_.inventory_source_card_id,
            r_.inventory_target_card_id,
        ).where(
            or_(
                r_.source_context_id.in_(ref_ids or [uuid.uuid4()]),
                r_.target_context_id.in_(ref_ids or [uuid.uuid4()]),
                r_.inventory_source_card_id.in_(ids),
                r_.inventory_target_card_id.in_(ids),
            )
        )
    )
    for mid, s_ctx, t_ctx, s_card, t_card in rows:
        if (mid, s_ctx) in gone_refs or (mid, t_ctx) in gone_refs:
            bump(mid, "relationships")
        elif s_card in ids or t_card in ids:
            bump(mid, "provenance_cleared")
    return out


async def visible_references(
    db: AsyncSession, user: User, card_ids: Iterable[uuid.UUID]
) -> list[dict[str, Any]]:
    """The models this person may view that a deletion of ``card_ids`` changes."""
    refs = await references(db, card_ids)
    if not refs:
        return []
    models = list(
        (await db.execute(select(DataModel).where(DataModel.id.in_(list(refs))))).scalars()
    )
    levels = await dm_access.levels_for(db, user, models)
    return [
        {"id": str(m.id), "name": m.name, "kind": m.kind, **refs[m.id]}
        for m in sorted(models, key=lambda m: (m.name.casefold(), str(m.id)))
        if levels.get(m.id) is not None
    ]


async def record_deletion_impact(
    db: AsyncSession, user: User, card_ids: Iterable[uuid.UUID]
) -> int:
    """One ``admin.data_model.cards_deleted`` row per model the deletion
    changes. Call before the cards are deleted. Returns the number of models."""
    from app.services.data_model import card_link

    ids = list(card_ids)
    await card_link.hand_back(db, ids)
    refs = await references(db, ids)
    if not refs:
        return 0
    models = {
        m.id: m
        for m in (await db.execute(select(DataModel).where(DataModel.id.in_(list(refs))))).scalars()
    }
    for mid, counts in sorted(refs.items(), key=lambda kv: str(kv[0])):
        model = models.get(mid)
        if model is None:
            continue
        await audit_log.record(
            db,
            action="admin.data_model.cards_deleted",
            category="admin",
            actor=user,
            target=("data_model", str(model.id), model.name),
            context={"kind": model.kind, "deleted_cards": len(ids), **counts},
        )
    return len(refs)
