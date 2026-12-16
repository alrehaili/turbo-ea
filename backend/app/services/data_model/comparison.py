"""Compare a conceptual model's persisted relationships with the live inventory.

G1-1 / plan §11.8 Q8: the saved architecture is the persisted relationships;
the inventory is only compared with it, on demand, and nothing here writes —
not to the model, not to a revision, not to the inventory. Every difference is
resolved by an explicit, undoable command the architect chooses.

Each persisted relationship the reader may see falls in one class:

* ``matched`` — inventory-backed, and the live relation is as it was accepted;
* ``changed`` — inventory-backed, the live relation exists but differs:
  ``inventory_changed`` (attributes, description or the type's verbs — the
  fingerprint), ``type_not_eligible`` (the registry no longer lists its type),
  ``endpoint_unlinked`` (an entity end no longer realises the provenance card);
* ``missing`` — inventory-backed, the relation is gone: ``deleted``,
  ``not_in_effect``, ``endpoint_archived`` or ``provenance_unavailable`` (a
  card purged, or one that did not travel in a transfer);
* ``manual`` — designed in the model; ``matches`` names a live inventory
  relation of the same type between the same cards, when there is one.

``new`` lists eligible, in-effect inventory relations between cards the model
already holds that no persisted relationship accepted.

Read scope (Q5): a relationship naming a card the reader may not read is in no
list and no count; ``new`` only joins cards the reader can read.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models.card import Card
from app.models.data_model import DataModel, DataModelRevision
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services.card_read_scope import CardReadScope
from app.services.data_model import conceptual, provenance, semantic, store
from app.services.data_model import roles as dm_roles
from app.services.data_model.semantic import ConceptRelationship, ModelState
from app.services.data_model.service import ServiceError
from app.services.lifecycle import lifecycle_in_effect, lifecycle_in_effect_sql

MAX_NEW = 500


async def _state(db: AsyncSession, model: DataModel, rev: DataModelRevision | None) -> ModelState:
    if rev is None:
        return await store.load_state(db, model.id, model.kind)
    state = semantic.from_canonical({**rev.semantic, "links": []})
    state.kind = model.kind
    return state


def _model_cards(state: ModelState, readable: set[str]) -> dict[str, list[tuple[str, str]]]:
    """``{card_id: [(end_kind, record_id), ...]}`` for the readable cards the model holds."""
    out: dict[str, list[tuple[str, str]]] = {}
    for t in state.traces.values():
        if t.mapping_kind == "realizes_concept" and t.card_id in readable:
            out.setdefault(t.card_id, []).append(("entity", t.entity_id))
    for c in state.context_refs.values():
        if c.card_id in readable:
            out.setdefault(c.card_id, []).append(("context", c.id))
    return out


async def _relation_rows(
    db: AsyncSession, keys: set[tuple[str, str, str]]
) -> dict[tuple[str, str, str], tuple[Relation, str, str]]:
    """Every inventory relation with one of ``keys``, whatever its state, with
    the status of both end cards (to say *why* one is missing)."""
    if not keys:
        return {}
    src, tgt = aliased(Card), aliased(Card)
    rows = (
        await db.execute(
            select(Relation, src.status, tgt.status)
            .join(src, src.id == Relation.source_id)
            .join(tgt, tgt.id == Relation.target_id)
            .where(
                Relation.type.in_({k[0] for k in keys}),
                Relation.source_id.in_({uuid.UUID(k[1]) for k in keys}),
                Relation.target_id.in_({uuid.UUID(k[2]) for k in keys}),
            )
        )
    ).all()
    out = {}
    for rel, s_status, t_status in rows:
        key = (rel.type, str(rel.source_id), str(rel.target_id))
        if key in keys:
            out[key] = (rel, s_status, t_status)
    return out


def _key(r: ConceptRelationship) -> tuple[str, str, str] | None:
    if r.relation_type and r.inventory_source_card_id and r.inventory_target_card_id:
        return (r.relation_type, r.inventory_source_card_id, r.inventory_target_card_id)
    return None


async def compare(
    db: AsyncSession,
    scope: CardReadScope,
    model: DataModel,
    revision: DataModelRevision | None = None,
) -> dict[str, Any]:
    if model.kind != "conceptual":
        raise ServiceError(422, "DM_NOT_CONCEPTUAL", "Comparison is for conceptual models")
    state = await _state(db, model, revision)
    names = conceptual.card_ids(state)
    rows = await conceptual.card_rows(db, names)
    readable = await conceptual.readable(db, scope, set(rows))
    # A card deleted since is not hidden: it reads as missing, never as withheld.
    unreadable = set(rows) - readable
    hidden_rels = conceptual.hidden_concept_relationships(state, names - unreadable)
    visible = [r for r in state.concept_relationships.values() if r.id not in hidden_rels]

    registry = await dm_roles.get_roles(db)
    eligible = set(registry["eligible_relation_types"])
    keys = {k for r in visible if r.origin == "inventory" and (k := _key(r))}
    live = await provenance.live_relations(db, scope, keys)
    raw = await _relation_rows(db, keys - set(live))

    matched: list[dict] = []
    changed: list[dict] = []
    missing: list[dict] = []
    manual: list[dict] = []
    for r in sorted(visible, key=lambda x: x.id):
        if r.origin == "manual":
            manual.append({"relationship_id": r.id})
            continue
        key = _key(r)
        if key is None:
            missing.append({"relationship_id": r.id, "reason": "provenance_unavailable"})
            continue
        found = live.get(key)
        if found is None:
            missing.append({"relationship_id": r.id, "reason": _missing_reason(raw.get(key))})
            continue
        reasons = []
        if found.fingerprint != r.inventory_fingerprint:
            reasons.append("inventory_changed")
        if r.relation_type not in eligible:
            reasons.append("type_not_eligible")
        for side, card in (
            ("source", r.inventory_source_card_id),
            ("target", r.inventory_target_card_id),
        ):
            if card not in provenance.end_cards(state, r, side):
                reasons.append("endpoint_unlinked")
                break
        if reasons:
            changed.append({"relationship_id": r.id, "reasons": reasons})
        else:
            matched.append({"relationship_id": r.id})

    persisted = {k for r in state.concept_relationships.values() if (k := _key(r))}
    new, truncated = await _new_relations(db, scope, state, readable, eligible, persisted)
    _attach_matches(manual, new, state)
    return {
        "basis": {"revision": revision.number} if revision is not None else {"draft": True},
        "checked_at": datetime.now(UTC).isoformat(),
        "matched": matched,
        "changed": changed,
        "missing": missing,
        "manual": manual,
        "new": new,
        "counts": {
            "matched": len(matched),
            "changed": len(changed),
            "missing": len(missing),
            "manual": len(manual),
            "new": len(new),
        },
        "truncated": truncated,
    }


def _missing_reason(found: tuple[Relation, str, str] | None) -> str:
    if found is None:
        return "deleted"
    rel, s_status, t_status = found
    if s_status != "ACTIVE" or t_status != "ACTIVE":
        return "endpoint_archived"
    if not lifecycle_in_effect(rel.lifecycle):
        return "not_in_effect"
    # It exists, both ends active and in effect, yet not readable: not reachable
    # here, since a relationship naming a hidden card is filtered out above.
    return "deleted"


async def _new_relations(
    db: AsyncSession,
    scope: CardReadScope,
    state: ModelState,
    readable: set[str],
    eligible: set[str],
    persisted: set[tuple[str, str, str]],
) -> tuple[list[dict], bool]:
    cards = _model_cards(state, readable)
    if not eligible or not cards:
        return [], False
    ids = {uuid.UUID(c) for c in cards}
    src, tgt = aliased(Card), aliased(Card)
    rows = (
        await db.execute(
            select(Relation, RelationType.label, RelationType.reverse_label)
            .join(src, src.id == Relation.source_id)
            .join(tgt, tgt.id == Relation.target_id)
            .join(RelationType, RelationType.key == Relation.type)
            .where(
                Relation.type.in_(eligible),
                Relation.source_id.in_(ids),
                Relation.target_id.in_(ids),
                and_(src.status == "ACTIVE", tgt.status == "ACTIVE"),
                lifecycle_in_effect_sql(Relation),
                *scope.where(src, mode="module"),
                *scope.where(tgt, mode="module"),
            )
            .order_by(Relation.type, Relation.source_id, Relation.target_id)
        )
    ).all()
    out: list[dict] = []
    for rel, label, reverse_label in rows:
        key = (rel.type, str(rel.source_id), str(rel.target_id))
        if key in persisted:
            continue
        if len(out) >= MAX_NEW:
            return out, True
        s_ends, t_ends = cards[key[1]], cards[key[2]]
        out.append(
            {
                "type": rel.type,
                "source_id": key[1],
                "target_id": key[2],
                "label": label,
                "reverse_label": reverse_label,
                "source_end": _end(s_ends),
                "target_end": _end(t_ends),
            }
        )
    return out, False


def _end(ends: list[tuple[str, str]]) -> dict[str, str]:
    """The model record an inventory card stands for: its concept first."""
    kind, oid = sorted(ends)[0]
    return {f"{kind}_id": oid}


def _attach_matches(manual: list[dict], new: list[dict], state: ModelState) -> None:
    """A typed manual relationship that now exists in the inventory is named on
    both sides, so the architect can accept it explicitly (never automatically)."""
    by_ends: dict[tuple, dict] = {}
    for n in new:
        by_ends[(n["type"], _end_key(n["source_end"]), _end_key(n["target_end"]))] = n
    for m in manual:
        r = state.concept_relationships[m["relationship_id"]]
        if not r.relation_type:
            continue
        hit = by_ends.get((r.relation_type, r.source_end, r.target_end))
        if hit is not None:
            m["matches"] = {k: hit[k] for k in ("type", "source_id", "target_id")}
            hit["matches_relationship_id"] = r.id


def _end_key(end: dict[str, str]) -> str:
    return next(iter(end.values()))
