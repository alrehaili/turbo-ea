"""Inventory discovery for a conceptual model (WP-C; plan §5.4, D-3).

A person picks inventory cards; this answers what adding them would bring —
each card with its role, and the inventory relations that already connect
them to each other and to the cards already in the model — so the preview can
offer them. It reads only: adding is an ordinary command (``entity.create`` +
``trace.create``, ``context.create``, ``concept_relationship.create`` with
``inventory``, which the server resolves and stamps), and the designer never
writes a relation back to the inventory. A relation the architect accepts is
persisted in the model; the live inventory is never the drawn structure of a
saved model (G1-1).

Rules:
- A picked card the caller may not read, archived or missing is 404 for the
  whole request; one whose type holds no role in the registry (a hidden type
  included) is 422. Nothing here bypasses hidden-type filtering.
- Only relation types the registry lists as eligible are returned, and only
  relations in effect today with both ends active and readable.
- One row per relation: several relation types between the same pair stay
  separate rows, each in its own type's direction.
- Nothing is invented: a pair with no inventory relation gets no row.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models.card import Card
from app.models.data_model import DataModel
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services.card_read_scope import CardReadScope
from app.services.data_model import roles as dm_roles
from app.services.data_model import store
from app.services.data_model.semantic import ModelState
from app.services.data_model.service import ServiceError
from app.services.lifecycle import lifecycle_in_effect_sql

MAX_CARDS = 50
MAX_RELATIONS = 500


def _card(c: Card, role: str, in_model: bool) -> dict[str, Any]:
    return {
        "id": str(c.id),
        "type": c.type,
        "name": c.name,
        "description": c.description,
        "role": role,
        "in_model": in_model,
    }


def relation_kind(source_role: str, target_role: str) -> str:
    """``concept-context`` whichever end the concept is on; same for domain."""
    order = {"concept": 0, "domain": 1, "context": 2}
    a, b = sorted((source_role, target_role), key=lambda r: order[r])
    return f"{a}-{b}"


def model_cards(state: ModelState) -> dict[str, str]:
    """``{card_id: role}`` for the cards a model already holds."""
    out: dict[str, str] = {}
    for t in state.traces.values():
        if t.mapping_kind == "realizes_concept":
            out[t.card_id] = "concept"
    for c in state.context_refs.values():
        out.setdefault(c.card_id, "context")
    return out


async def discover(
    db: AsyncSession,
    scope: CardReadScope,
    model: DataModel,
    card_ids: list[uuid.UUID],
    *,
    include_context: bool = True,
) -> dict[str, Any]:
    if model.kind != "conceptual":
        raise ServiceError(422, "DM_NOT_CONCEPTUAL", "Discovery is for conceptual models")
    wanted = list(dict.fromkeys(card_ids))
    if len(wanted) > MAX_CARDS:
        raise ServiceError(422, "DM_TOO_MANY_CARDS", f"Pick at most {MAX_CARDS} cards")
    picked_rows = (
        await db.execute(
            select(Card).where(
                Card.id.in_(wanted), Card.status == "ACTIVE", *scope.where(Card, mode="module")
            )
        )
    ).scalars()
    picked = {c.id: c for c in picked_rows}
    if set(wanted) - set(picked):
        raise ServiceError(404, "DM_CARD_NOT_FOUND", "Card not found")

    registry = await dm_roles.get_roles(db)
    roles: dict[uuid.UUID, str] = {}
    for cid, c in picked.items():
        role = dm_roles.role_of(registry, c.type)
        if role is None:
            raise ServiceError(
                422, "DM_CARD_ROLE", f"A {c.type} card has no role in a conceptual model"
            )
        roles[cid] = role

    state = await store.load_state(db, model.id, model.kind)
    in_model = {uuid.UUID(k): v for k, v in model_cards(state).items()}
    universe = set(picked) | set(in_model)
    eligible = registry["eligible_relation_types"]
    relations: list[dict[str, Any]] = []
    truncated = False
    if eligible and universe:
        src, tgt = aliased(Card), aliased(Card)
        rows = (
            await db.execute(
                select(Relation, src, tgt, RelationType.label, RelationType.reverse_label)
                .join(src, src.id == Relation.source_id)
                .join(tgt, tgt.id == Relation.target_id)
                .join(RelationType, RelationType.key == Relation.type)
                .where(
                    Relation.type.in_(eligible),
                    Relation.source_id.in_(universe),
                    Relation.target_id.in_(universe),
                    or_(Relation.source_id.in_(picked), Relation.target_id.in_(picked)),
                    and_(src.status == "ACTIVE", tgt.status == "ACTIVE"),
                    lifecycle_in_effect_sql(Relation),
                    *scope.where(src, mode="module"),
                    *scope.where(tgt, mode="module"),
                )
                .order_by(Relation.type, Relation.source_id, Relation.target_id, Relation.id)
                .limit(MAX_RELATIONS + 1)
            )
        ).all()
        if len(rows) > MAX_RELATIONS:
            truncated = True
            rows = rows[:MAX_RELATIONS]
        existing = relations_in_model(state)
        for rel, s_card, t_card, label, reverse_label in rows:
            s_role = roles.get(s_card.id) or in_model.get(s_card.id)
            t_role = roles.get(t_card.id) or in_model.get(t_card.id)
            # A model card whose type has since lost its role is not context any more.
            s_role = dm_roles.role_of(registry, s_card.type) and s_role
            t_role = dm_roles.role_of(registry, t_card.type) and t_role
            if not s_role or not t_role:
                continue
            kind = relation_kind(s_role, t_role)
            if not include_context and kind != "concept-concept":
                continue
            relations.append(
                {
                    "relation_id": str(rel.id),
                    "type": rel.type,
                    "source_id": str(rel.source_id),
                    "target_id": str(rel.target_id),
                    "label": label,
                    "reverse_label": reverse_label,
                    "kind": kind,
                    "already_in_model": (rel.type, str(rel.source_id), str(rel.target_id))
                    in existing,
                }
            )
    return {
        "cards": [_card(picked[cid], roles[cid], cid in in_model) for cid in wanted],
        "relations": relations,
        "truncated": truncated,
    }


def relations_in_model(state: ModelState) -> set[tuple[str, str, str]]:
    """``(type, source card, target card)`` of every relationship accepted from the inventory."""
    return {
        (r.relation_type, r.inventory_source_card_id, r.inventory_target_card_id)
        for r in state.concept_relationships.values()
        if r.origin == "inventory"
        and r.relation_type
        and r.inventory_source_card_id
        and r.inventory_target_card_id
    }
