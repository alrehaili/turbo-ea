"""Inventory provenance of concept relationships (WP-B3, plan §11.8 Q1, Q7).

A concept relationship is either **inventory-backed** (accepted from an
inventory relation) or **manual** (designed in the model, optionally typed
with an eligible relation type). The client never writes provenance:

* ``concept_relationship.create`` with ``inventory: {type, source_id,
  target_id}`` is resolved here against the live inventory. The relation must
  exist, be in effect today, join two active cards the caller can read, and be
  of a type the role registry lists as eligible; the server then stamps
  ``origin``, ``relation_type``, the two card ids and the fingerprint.
* ``concept_relationship.update`` with ``accept_inventory: true`` re-stamps the
  fingerprint from the live relation (the explicit "accept the current
  inventory state" action). ``detach_inventory: true`` is applied by the
  engine (explicit "keep as designed").
* A client op that names ``origin`` or an ``inventory_*`` field on create or
  update is refused: provenance is never fabricated. ``put`` (undo, import)
  restores a record as it was and is checked for consistency only.

After the batch is applied, ``check_relationships`` verifies every created or
changed relationship against the metamodel: an inventory relationship's ends
are the cards its relation joins, in that relation's direction; a typed manual
relationship's type is eligible and its ends' card types are the type's own.

Nothing here writes to the inventory (D-3).
"""

from __future__ import annotations

import hashlib
import json
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models.card import Card
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services.card_read_scope import CardReadScope
from app.services.data_model import roles as dm_roles
from app.services.data_model.semantic import (
    _CREL_PROVENANCE,
    ConceptRelationship,
    ModelState,
    diff,
)
from app.services.lifecycle import lifecycle_in_effect_sql

_CREATE = "concept_relationship.create"
_UPDATE = "concept_relationship.update"


class ProvenanceError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def fingerprint(attributes: Any, description: Any, label: Any, reverse_label: Any) -> str:
    """SHA-256 of what a person accepted: the relation's attributes and
    description and its type's verbs. No ids, so a transfer keeps it valid."""
    blob = json.dumps(
        {
            "attributes": attributes or {},
            "description": description or None,
            "label": label or None,
            "reverse_label": reverse_label or None,
        },
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(blob.encode()).hexdigest()


@dataclass(frozen=True)
class LiveRelation:
    type: str
    source_id: str
    target_id: str
    label: str
    reverse_label: str | None
    fingerprint: str


def _uuid(value: Any) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        return None


async def live_relations(
    db: AsyncSession,
    scope: CardReadScope,
    keys: set[tuple[str, str, str]],
) -> dict[tuple[str, str, str], LiveRelation]:
    """The in-effect inventory relations among ``keys`` whose two ends are
    active and readable by the caller. A relation outside that is absent."""
    parsed = {(t, s, g): (_uuid(s), _uuid(g)) for t, s, g in keys if t and _uuid(s) and _uuid(g)}
    if not parsed:
        return {}
    src, tgt = aliased(Card), aliased(Card)
    rows = (
        await db.execute(
            select(Relation, RelationType.label, RelationType.reverse_label)
            .join(src, src.id == Relation.source_id)
            .join(tgt, tgt.id == Relation.target_id)
            .join(RelationType, RelationType.key == Relation.type)
            .where(
                Relation.type.in_({k[0] for k in parsed}),
                Relation.source_id.in_({v[0] for v in parsed.values()}),
                Relation.target_id.in_({v[1] for v in parsed.values()}),
                src.status == "ACTIVE",
                tgt.status == "ACTIVE",
                lifecycle_in_effect_sql(Relation),
                *scope.where(src, mode="module"),
                *scope.where(tgt, mode="module"),
            )
        )
    ).all()
    out: dict[tuple[str, str, str], LiveRelation] = {}
    for rel, label, reverse_label in rows:
        key = (rel.type, str(rel.source_id), str(rel.target_id))
        if key in parsed:
            out[key] = LiveRelation(
                rel.type,
                key[1],
                key[2],
                label,
                reverse_label,
                fingerprint(rel.attributes, rel.description, label, reverse_label),
            )
    return out


def _refuse_client_provenance(op: dict, i: int) -> None:
    named = [f for f in _CREL_PROVENANCE if f in op]
    if named:
        raise ProvenanceError(
            422,
            "DM_PROVENANCE_FORBIDDEN",
            f"op {i}: provenance is set by the server, never sent ({', '.join(named)})",
        )


async def stamp_ops(
    db: AsyncSession, scope: CardReadScope, before: ModelState, ops: list[dict]
) -> list[dict]:
    """``ops`` with inventory provenance resolved and stamped by the server."""
    wanted: set[tuple[str, str, str]] = set()
    for i, op in enumerate(ops):
        kind = op.get("op")
        if kind not in (_CREATE, _UPDATE):
            continue
        _refuse_client_provenance(op, i)
        inv = op.get("inventory")
        if kind == _CREATE and inv is not None:
            if not isinstance(inv, dict):
                raise ProvenanceError(422, "DM_INVENTORY_RELATION", f"op {i}: bad inventory")
            wanted.add(
                (str(inv.get("type") or ""), str(inv.get("source_id")), str(inv.get("target_id")))
            )
        if kind == _UPDATE and op.get("accept_inventory"):
            rel = before.concept_relationships.get(str(op.get("id")))
            if rel is not None and rel.origin == "inventory":
                wanted.add(_key(rel))
    if not wanted:
        return [_strip(op) for op in ops]

    registry = await dm_roles.get_roles(db)
    eligible = set(registry["eligible_relation_types"])
    live = await live_relations(db, scope, wanted)
    out: list[dict] = []
    for i, op in enumerate(ops):
        kind = op.get("op")
        if kind == _CREATE and op.get("inventory") is not None:
            inv = op["inventory"]
            key = (str(inv.get("type") or ""), str(inv.get("source_id")), str(inv.get("target_id")))
            found = live.get(key)
            if found is None:
                # Missing, not in effect, archived end or a card the caller
                # may not read: one answer, so nothing is confirmed.
                raise ProvenanceError(
                    404, "DM_INVENTORY_RELATION_NOT_FOUND", "Inventory relation not found"
                )
            if found.type not in eligible:
                raise ProvenanceError(
                    422,
                    "DM_RELATION_TYPE_NOT_ELIGIBLE",
                    f"op {i}: relation type {found.type} is not eligible for conceptual models",
                )
            stamped = {k: v for k, v in op.items() if k != "inventory"}
            stamped.setdefault("name", found.label)
            if not str(stamped.get("name") or "").strip():
                stamped["name"] = found.label
            stamped.setdefault("reverse_name", found.reverse_label)
            stamped.update(
                origin="inventory",
                relation_type=found.type,
                directed=True,
                inventory_source_card_id=found.source_id,
                inventory_target_card_id=found.target_id,
                inventory_fingerprint=found.fingerprint,
            )
            out.append(stamped)
        elif kind == _UPDATE and op.get("accept_inventory"):
            rel = before.concept_relationships.get(str(op.get("id")))
            if rel is None:
                out.append(_strip(op))  # the engine reports the missing relationship
                continue
            if rel.origin != "inventory":
                raise ProvenanceError(
                    422, "DM_PROVENANCE_INVALID", f"op {i}: a manual relationship has no source"
                )
            found = live.get(_key(rel))
            if found is None:
                raise ProvenanceError(
                    409,
                    "DM_INVENTORY_RELATION_MISSING",
                    "The inventory relation is no longer available; remove the relationship "
                    "or keep it as designed",
                )
            out.append({**_strip(op), "inventory_fingerprint": found.fingerprint})
        else:
            out.append(_strip(op))
    return out


def _strip(op: dict) -> dict:
    return {k: v for k, v in op.items() if k not in ("inventory", "accept_inventory")}


def _key(rel: ConceptRelationship) -> tuple[str, str, str]:
    return (
        rel.relation_type or "",
        rel.inventory_source_card_id or "",
        rel.inventory_target_card_id or "",
    )


# ---------------------------------------------------------------------------
# After the batch: ends against provenance and the metamodel
# ---------------------------------------------------------------------------


def end_cards(state: ModelState, rel: ConceptRelationship, side: str) -> set[str]:
    """The inventory cards an end stands for: a context card, or the cards an
    entity realises (``realizes_concept`` traces). Empty for a draft concept."""
    ctx = getattr(rel, f"{side}_context_id")
    if ctx is not None:
        ref = state.context_refs.get(ctx)
        return {ref.card_id} if ref else set()
    ent = getattr(rel, f"{side}_entity_id")
    return {
        t.card_id
        for t in state.traces.values()
        if t.entity_id == ent and t.mapping_kind == "realizes_concept"
    }


async def check_relationships(db: AsyncSession, before: ModelState, after: ModelState) -> None:
    d = diff(before, after)
    touched = [
        after.concept_relationships[i]
        for i in d.created.get("concept_relationships", [])
        + d.updated.get("concept_relationships", [])
    ]
    # A trace added or removed changes what an entity end stands for, but a
    # relationship accepted earlier is not re-judged: drift is reported by
    # the comparison, never enforced by rewriting the model (G1-1, rule 7).
    typed = [r for r in touched if r.relation_type]
    if not typed:
        return
    types = {
        rt.key: rt
        for rt in (
            await db.execute(
                select(RelationType).where(RelationType.key.in_({r.relation_type for r in typed}))
            )
        ).scalars()
    }
    card_ids = {
        c for r in typed for side in ("source", "target") for c in end_cards(after, r, side)
    }
    card_types = (
        {
            str(cid): t
            for cid, t in await db.execute(
                select(Card.id, Card.type).where(Card.id.in_([uuid.UUID(c) for c in card_ids]))
            )
        }
        if card_ids
        else {}
    )
    registry = await dm_roles.get_roles(db)
    eligible = set(registry["eligible_relation_types"])
    concept_types = set(registry["concept_types"])
    for r in typed:
        rt = types.get(r.relation_type or "")
        if rt is None:
            raise ProvenanceError(
                422, "DM_RELATION_TYPE_UNKNOWN", f"Unknown relation type {r.relation_type}"
            )
        prior = before.concept_relationships.get(r.id)
        if r.origin == "inventory":
            if prior is not None and prior.origin == "inventory" and _same_shape(prior, r):
                continue  # renamed, re-accepted or restored as it was accepted
            # An accepted relation joins exactly its own two cards, source first.
            for side, card in (
                ("source", r.inventory_source_card_id),
                ("target", r.inventory_target_card_id),
            ):
                if card is not None and card not in end_cards(after, r, side):
                    raise ProvenanceError(
                        422,
                        "DM_PROVENANCE_ENDS",
                        "An inventory relationship joins the cards of its inventory relation, "
                        "in that relation's direction",
                    )
            continue
        # Typed manual (Q7): eligible, and each end is of the type's own end type.
        if prior is not None and prior.relation_type == r.relation_type and _same_ends(prior, r):
            continue
        if r.relation_type not in eligible:
            raise ProvenanceError(
                422,
                "DM_RELATION_TYPE_NOT_ELIGIBLE",
                f"Relation type {r.relation_type} is not eligible for conceptual models",
            )
        for side, want in (("source", rt.source_type_key), ("target", rt.target_type_key)):
            cards = end_cards(after, r, side)
            if cards:
                ok = any(card_types.get(c) == want for c in cards)
            else:
                # A draft concept stands for a concept-role type it may later realise.
                ok = getattr(r, f"{side}_entity_id") is not None and want in concept_types
            if not ok:
                raise ProvenanceError(
                    422,
                    "DM_RELATION_TYPE_ENDS",
                    f"Relation type {r.relation_type} runs from {rt.source_type_key} "
                    f"to {rt.target_type_key}; the ends do not match",
                )


def _same_ends(a: ConceptRelationship, b: ConceptRelationship) -> bool:
    return (a.source_end, a.target_end) == (b.source_end, b.target_end)


def _same_shape(a: ConceptRelationship, b: ConceptRelationship) -> bool:
    return _same_ends(a, b) and _key(a) == _key(b)
