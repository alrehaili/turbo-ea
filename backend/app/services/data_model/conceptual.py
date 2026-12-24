"""Card and model references held by a data model, shaped per reader.

A conceptual model names inventory cards in four places — trace mappings,
context cards, a group's associated domain card and a concept relationship
(its context-card ends and its inventory provenance) — and other models in
its cross-model links. The rules for them are
the ones every card reference in the product follows:

* **Read**: a card the caller may not read does not exist for them (no row, no
  id, no name); a link to a model they cannot view is omitted the same way. A
  concept relationship that names such a card — at a context end or in its
  provenance — is omitted whole (plan §11.8 Q5), never shown without it.
* **Write**: a command may add only a card the caller can read (else 404, the
  same as a missing card) and may not change or remove one they cannot see;
  a field a command does not name keeps its stored value, so a hidden domain
  association survives a rename of its group (keep-hidden).
* **Role**: a context card's type must hold a role in the registry
  (``roles.py``), and a group may only be associated with a card whose type is
  a *visible* domain type. A hidden type is never offered or accepted.
* **Publish** captures the name and type of every card and linked entity a
  revision names, so an approved baseline keeps reading as it did.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.data_model import DataModel, DataModelEntity, DataModelRevision
from app.models.relation_type import RelationType
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.data_model import access as dm_access
from app.services.data_model import roles as dm_roles
from app.services.data_model import semantic
from app.services.data_model.semantic import ModelState

# ---------------------------------------------------------------------------
# Which cards a state names
# ---------------------------------------------------------------------------


def _record_cards(collection: str, rec: Any, state: ModelState) -> dict[str, str]:
    """``{field: card_id}`` for one record's card references (``state`` resolves
    a concept relationship's context-card ends)."""
    if collection == "traces":
        return {"card_id": rec.card_id}
    if collection == "context_refs":
        return {"card_id": rec.card_id}
    if collection == "groups":
        return {"domain_card_id": rec.domain_card_id} if rec.domain_card_id else {}
    if collection == "concept_relationships":
        out = {
            "inventory_source": rec.inventory_source_card_id,
            "inventory_target": rec.inventory_target_card_id,
        }
        for side in ("source", "target"):
            ref = state.context_refs.get(getattr(rec, f"{side}_context_id") or "")
            if ref is not None:
                out[f"{side}_context"] = ref.card_id
        return {k: v for k, v in out.items() if v}
    return {}


_CARD_COLLECTIONS = ("traces", "context_refs", "groups", "concept_relationships")


def card_ids(state: ModelState) -> set[str]:
    out: set[str] = set()
    for name in _CARD_COLLECTIONS:
        for rec in getattr(state, name).values():
            out.update(v for v in _record_cards(name, rec, state).values() if v)
    return out


async def readable(db: AsyncSession, scope: CardReadScope, ids: set[str]) -> set[str]:
    wanted = {uuid.UUID(c) for c in ids if c}
    return {str(c) for c in await scope.readable_card_ids(db, wanted, mode="module")}


async def card_rows(db: AsyncSession, ids: set[str]) -> dict[str, dict]:
    """``{id: {id, type, name, status}}`` for the ids that exist."""
    if not ids:
        return {}
    rows = await db.execute(
        select(Card.id, Card.type, Card.name, Card.status).where(
            Card.id.in_([uuid.UUID(c) for c in ids])
        )
    )
    return {
        str(r.id): {"id": str(r.id), "type": r.type, "name": r.name, "status": r.status}
        for r in rows
    }


# ---------------------------------------------------------------------------
# Read shaping
# ---------------------------------------------------------------------------


def _label(row: dict) -> dict:
    return {"id": row["id"], "type": row["type"], "name": row["name"], "status": row["status"]}


async def viewable_models(db: AsyncSession, user: User | None, ids: set[str]) -> dict[str, dict]:
    """``{model_id: {id, name, kind}}`` for the models the caller may view."""
    if not ids or user is None:
        return {}
    models = list(
        (await db.execute(select(DataModel).where(DataModel.id.in_([uuid.UUID(m) for m in ids]))))
        .scalars()
        .all()
    )
    from app.services.data_model import card_link

    levels = await dm_access.levels_for(db, user, models)
    seen = [m for m in models if levels.get(m.id) is not None]
    names = await card_link.names(db, user, seen)
    return {str(m.id): {"id": str(m.id), "name": names[m.id], "kind": m.kind} for m in seen}


async def shape_semantic(
    db: AsyncSession,
    scope: CardReadScope,
    user: User | None,
    sem: dict,
    *,
    include_live_card_labels: bool = False,
) -> dict:
    """A canonical (or revision) document as one reader may see it.

    Traces are left to ``service.visible_traces``; this shapes everything else.
    """
    out = dict(sem)
    named: set[str] = set()
    ref_card = {c["id"]: c["card_id"] for c in sem.get("context_refs", [])}
    named.update(ref_card.values())
    for g in sem.get("groups", []):
        if g.get("domain_card_id"):
            named.add(g["domain_card_id"])
    for r in sem.get("concept_relationships", []):
        named.update(v for v in (r.get(f) for f in _CREL_CARD_FIELDS) if v)
    labels = sem.get("card_labels")
    if isinstance(labels, dict):
        named.update(labels)
    rows = await card_rows(db, named)
    # Hidden = exists and unreadable. A card deleted since a revision was
    # published is not hidden: the revision keeps it under its captured label.
    hidden = set(rows) - await readable(db, scope, set(rows))

    def shown(cid: str | None) -> bool:
        return bool(cid) and cid not in hidden

    def card(cid: str) -> dict:
        return {"card": _label(rows[cid])} if cid in rows else {"card_missing": True}

    if "context_refs" in sem:
        out["context_refs"] = [
            {**c, **card(c["card_id"])} for c in sem["context_refs"] if shown(c["card_id"])
        ]
    if "groups" in sem:
        groups = []
        for g in sem["groups"]:
            g = dict(g)
            dom = g.get("domain_card_id")
            if dom and shown(dom):
                g.update({("domain_card" if k == "card" else k): v for k, v in card(dom).items()})
            elif dom:
                g["domain_card_id"] = None  # hidden: no id, no name
            groups.append(g)
        out["groups"] = groups
    if "concept_relationships" in sem:
        out["concept_relationships"] = [
            r for r in sem["concept_relationships"] if _crel_shown(r, ref_card, hidden)
        ]
    if isinstance(labels, dict):
        out["card_labels"] = {k: v for k, v in labels.items() if shown(k)}
        if include_live_card_labels:
            # Captured cards also include relationship provenance without a visible node.
            out["live_card_labels"] = {k: _label(rows[k]) for k in labels if k in rows and shown(k)}
    if "links" in sem:
        out["links"] = await _shape_links(db, user, sem["links"], sem.get("link_labels"))
        out.pop("link_labels", None)
    return out


_CREL_CARD_FIELDS = ("inventory_source_card_id", "inventory_target_card_id")


def _crel_shown(r: dict, ref_card: dict[str, str], hidden: set[str]) -> bool:
    """A concept relationship is shown whole or not at all (Q5): every card it
    names — a context end's card, both provenance cards — must be readable."""
    for side in ("source", "target"):
        ctx = r.get(f"{side}_context_id")
        if ctx and ref_card.get(ctx) in hidden:
            return False
    return not any(r.get(f) in hidden for f in _CREL_CARD_FIELDS if r.get(f))


def hidden_concept_relationships(state: ModelState, readable_ids: set[str]) -> set[str]:
    """Ids of the concept relationships one reader may not see (for findings)."""
    names = card_ids(state)
    hidden = names - readable_ids
    ref_card = {c.id: c.card_id for c in state.context_refs.values()}
    return {
        r.id
        for r in state.concept_relationships.values()
        if not _crel_shown(
            {
                "source_context_id": r.source_context_id,
                "target_context_id": r.target_context_id,
                "inventory_source_card_id": r.inventory_source_card_id,
                "inventory_target_card_id": r.inventory_target_card_id,
            },
            ref_card,
            hidden,
        )
    }


async def _shape_links(
    db: AsyncSession, user: User | None, links: list[dict], captured: dict | None
) -> list[dict]:
    models = await viewable_models(db, user, {lk["to_model_id"] for lk in links})
    names = await entity_names(
        db, {(lk["to_model_id"], lk["to_entity_id"]) for lk in links if lk["to_model_id"] in models}
    )
    out = []
    for lk in links:
        target = models.get(lk["to_model_id"])
        if target is None:
            continue
        row = {**lk, "to_model": target}
        name = names.get((lk["to_model_id"], lk["to_entity_id"]))
        row["to_entity_name"] = name
        row["target_missing"] = name is None
        if isinstance(captured, dict) and lk["id"] in captured:
            row["captured"] = captured[lk["id"]]
        out.append(row)
    return out


async def entity_names(db: AsyncSession, pairs: set[tuple[str, str]]) -> dict[tuple, str]:
    if not pairs:
        return {}
    ids = [uuid.UUID(e) for _m, e in pairs]
    rows = await db.execute(
        select(DataModelEntity.model_id, DataModelEntity.id, DataModelEntity.name).where(
            DataModelEntity.id.in_(ids)
        )
    )
    found = {(str(r.model_id), str(r.id)): r.name for r in rows}
    return {p: found[p] for p in pairs if p in found}


# ---------------------------------------------------------------------------
# Write checks
# ---------------------------------------------------------------------------


class CardReferenceError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def changed_cards(before: ModelState, after: ModelState) -> tuple[set[str], set[str]]:
    """Card ids a batch adds and card ids it changes away from or removes.

    Only a field whose value changed counts, so a hidden association a command
    did not name never makes that command fail.
    """
    d = semantic.diff(before, after)
    added: set[str] = set()
    removed: set[str] = set()
    # Traces keep their own, stricter check (``service._check_trace_writes``).
    for name in ("context_refs", "groups", "concept_relationships"):
        old_map, new_map = getattr(before, name), getattr(after, name)
        for oid in d.created.get(name, []):
            added.update(v for v in _record_cards(name, new_map[oid], after).values() if v)
        for oid in d.deleted.get(name, []):
            removed.update(v for v in _record_cards(name, old_map[oid], before).values() if v)
        for oid in d.updated.get(name, []):
            was = _record_cards(name, old_map[oid], before)
            now = _record_cards(name, new_map[oid], after)
            if name == "concept_relationships":
                # Any change to a relationship touches every card it reaches, so
                # one the caller cannot see cannot be renamed or re-accepted.
                removed.update(v for v in was.values() if v)
            for key in set(was) | set(now):
                if was.get(key) != now.get(key):
                    if now.get(key):
                        added.add(now[key])
                    if was.get(key):
                        removed.add(was[key])
    return added, removed


async def check_card_writes(
    db: AsyncSession, scope: CardReadScope, before: ModelState, after: ModelState
) -> None:
    added, removed = changed_cards(before, after)
    wanted = added | removed
    if not wanted:
        return
    rows = await card_rows(db, added)
    ok = await readable(db, scope, wanted)
    if (added - set(rows)) or (wanted - ok):
        # A hidden card is indistinguishable from a missing one.
        raise CardReferenceError(404, "DM_CARD_NOT_FOUND", "Card not found")
    await _check_roles(db, before, after, rows)


async def _check_roles(
    db: AsyncSession, before: ModelState, after: ModelState, rows: dict[str, dict]
) -> None:
    d = semantic.diff(before, after)
    touched_ctx = d.created.get("context_refs", []) + d.updated.get("context_refs", [])
    touched_grp = d.created.get("groups", []) + d.updated.get("groups", [])
    new_ctx = [after.context_refs[i] for i in touched_ctx if after.context_refs[i].card_id in rows]
    new_dom = [
        after.groups[i]
        for i in touched_grp
        if after.groups[i].domain_card_id and after.groups[i].domain_card_id in rows
    ]
    if not new_ctx and not new_dom:
        return
    registry = await dm_roles.get_roles(db)
    for c in new_ctx:
        row = rows[c.card_id]
        role = dm_roles.role_of(registry, row["type"])
        allowed = ("context",) if c.role == "context" else ("domain", "context")
        if row["status"] != "ACTIVE" or role not in allowed:
            raise CardReferenceError(
                422,
                "DM_CARD_ROLE",
                f"A {row['type']} card cannot be {c.role} in a conceptual model",
            )
    for g in new_dom:
        row = rows[g.domain_card_id or ""]
        if row["status"] != "ACTIVE" or row["type"] not in registry["domain_types"]:
            raise CardReferenceError(
                422, "DM_DOMAIN_TYPE", "A group can only be associated with a domain card"
            )


async def check_link_writes(
    db: AsyncSession, user: User, before: ModelState, after: ModelState
) -> None:
    """A link may name only a model the caller can view, of the level its kind
    points to, and an entity that exists there (in the draft, or in the pinned
    revision). One the caller cannot see cannot be changed or removed."""
    d = semantic.diff(before, after)
    added = [after.links[i] for i in d.created.get("links", []) + d.updated.get("links", [])]
    removed = [before.links[i] for i in d.deleted.get("links", []) + d.updated.get("links", [])]
    wanted = {lk.to_model_id for lk in added + removed}
    if not wanted:
        return
    models = await viewable_models(db, user, wanted)
    if wanted - set(models):
        raise CardReferenceError(404, "DM_MODEL_NOT_FOUND", "Data model not found")
    for lk in added:
        target = models[lk.to_model_id]
        levels = semantic.LINK_KINDS[lk.kind][1]
        if target["kind"] not in levels:
            raise CardReferenceError(
                422,
                "DM_LINK_KIND",
                f"{lk.kind} points to a {' or '.join(levels)} model",
            )
        if lk.to_revision_number is None:
            exists = bool(await entity_names(db, {(lk.to_model_id, lk.to_entity_id)}))
        else:
            exists = await _in_revision(db, lk)
        if not exists:
            raise CardReferenceError(404, "DM_ENTITY_NOT_FOUND", "Target entity not found")


async def _in_revision(db: AsyncSession, lk: semantic.EntityLink) -> bool:
    rev = (
        await db.execute(
            select(DataModelRevision.semantic).where(
                DataModelRevision.model_id == uuid.UUID(lk.to_model_id),
                DataModelRevision.number == lk.to_revision_number,
            )
        )
    ).scalar_one_or_none()
    if not isinstance(rev, dict):
        return False
    return any(e.get("id") == lk.to_entity_id for e in rev.get("entities", []))


# ---------------------------------------------------------------------------
# Publish: captured labels
# ---------------------------------------------------------------------------


async def capture_labels(db: AsyncSession, state: ModelState) -> dict[str, Any]:
    """``card_labels`` and ``link_labels`` to store in a revision snapshot.

    Captured whatever the publisher can read: the revision is a record of the
    model, and every reader is shaped again on the way out.
    """
    out: dict[str, Any] = {}
    rows = await card_rows(db, card_ids(state))
    if rows:
        out["card_labels"] = {
            cid: {"name": r["name"], "type": r["type"]} for cid, r in sorted(rows.items())
        }
    types = {r.relation_type for r in state.concept_relationships.values() if r.relation_type}
    if types:
        found = await db.execute(
            select(RelationType.key, RelationType.label, RelationType.reverse_label).where(
                RelationType.key.in_(types)
            )
        )
        out["relation_type_labels"] = {
            k: {"label": label, "reverse_label": reverse}
            for k, label, reverse in sorted(found, key=lambda x: x[0])
        }
    if state.links:
        names = await entity_names(
            db, {(lk.to_model_id, lk.to_entity_id) for lk in state.links.values()}
        )
        models = {
            str(m.id): m.name
            for m in (
                await db.execute(
                    select(DataModel).where(
                        DataModel.id.in_([uuid.UUID(lk.to_model_id) for lk in state.links.values()])
                    )
                )
            ).scalars()
        }
        out["link_labels"] = {
            lk.id: {
                "model_name": models.get(lk.to_model_id),
                "entity_name": names.get((lk.to_model_id, lk.to_entity_id)),
                "to_revision_number": lk.to_revision_number,
            }
            for lk in sorted(state.links.values(), key=lambda x: x.id)
        }
    return out


# ---------------------------------------------------------------------------
# Links into an entity (both directions)
# ---------------------------------------------------------------------------


async def entity_links(
    db: AsyncSession, user: User, model: DataModel, entity_id: str
) -> dict[str, list[dict]]:
    """Links from this entity, and links from other models' entities to it.

    Each side lists only links whose other model the caller can view.
    """
    from app.models.data_model import DataModelEntityLink as L

    eid = uuid.UUID(entity_id)
    outgoing = (
        (await db.execute(select(L).where(L.model_id == model.id, L.entity_id == eid)))
        .scalars()
        .all()
    )
    incoming = (
        (await db.execute(select(L).where(L.to_model_id == model.id, L.to_entity_id == eid)))
        .scalars()
        .all()
    )
    models = await viewable_models(
        db,
        user,
        {str(r.to_model_id) for r in outgoing} | {str(r.model_id) for r in incoming},
    )
    names = await entity_names(
        db,
        {(str(r.to_model_id), str(r.to_entity_id)) for r in outgoing}
        | {(str(r.model_id), str(r.entity_id)) for r in incoming},
    )

    def row(r, other_model: str, other_entity: str) -> dict:
        return {
            "id": str(r.id),
            "kind": r.kind,
            "model": models[other_model],
            "entity_id": other_entity,
            "entity_name": names.get((other_model, other_entity)),
            "to_revision_number": r.to_revision_number,
        }

    return {
        "outgoing": [
            row(r, str(r.to_model_id), str(r.to_entity_id))
            for r in outgoing
            if str(r.to_model_id) in models
        ],
        "incoming": [
            row(r, str(r.model_id), str(r.entity_id)) for r in incoming if str(r.model_id) in models
        ],
    }
