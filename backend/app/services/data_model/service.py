"""Data Model Designer POC service: commands, concurrency, publication, views, transfer.

Every semantic write — an editor command, an undo, a paste, an import — goes
through ``semantic.apply_ops`` + ``semantic.validate`` here, under a row lock
on the model with an expected-revision precondition. Nothing is written when
any step fails. The caller (route) owns the commit.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.data_model import (
    DataModel,
    DataModelAttribute,
    DataModelCommand,
    DataModelContextRef,
    DataModelEntity,
    DataModelEntityLink,
    DataModelGroup,
    DataModelObservation,
    DataModelRevision,
    DataModelView,
)
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.data_model import audit as dm_audit
from app.services.data_model import (
    conceptual,
    observed,
    provenance,
    semantic,
    state_cache,
    store,
)
from app.services.data_model.errors import ServiceError

# ``observed`` belongs to reverse engineering; a person picks one of these.
HAND_MADE_STATES = ("none", "current", "target", "transition")
EXPORT_FORMAT = "turboea.data-model"
EXPORT_FORMAT_VERSION = 1
MAX_OPS_PER_COMMAND = 5000


# ---------------------------------------------------------------------------
# Model lookup
# ---------------------------------------------------------------------------


async def get_model(db: AsyncSession, model_id: uuid.UUID, *, lock: bool = False) -> DataModel:
    q = select(DataModel).where(DataModel.id == model_id)
    if lock:
        q = q.with_for_update()
    model = (await db.execute(q)).scalar_one_or_none()
    if model is None:
        raise ServiceError(404, "DM_MODEL_NOT_FOUND", "Data model not found")
    return model


async def create_model(
    db: AsyncSession,
    user: User,
    *,
    name: str,
    kind: str,
    description: str | None,
    architecture_state: str = "none",
    database_engine: str | None = None,
    database_name: str | None = None,
) -> DataModel:
    if kind != "physical" and (database_engine or database_name):
        raise _not_physical()
    model = DataModel(
        name=name,
        kind=kind,
        description=description,
        created_by=user.id,
        owner_id=user.id,
        architecture_state=architecture_state,
        database_engine=_blank(database_engine),
        database_name=_blank(database_name),
    )
    db.add(model)
    await db.flush()
    db.add(DataModelView(model_id=model.id, name="Main", elements={}))
    await db.flush()
    return model


_DATABASE_FIELDS = ("database_engine", "database_name")
_MODEL_FIELDS = ("name", "description", "architecture_state", *_DATABASE_FIELDS)


async def delete_model(db: AsyncSession, model_id: uuid.UUID) -> int:
    """Delete a model with its draft, views, shares and published revisions.

    Links other models hold to it cascade away, so each of those drafts moves to
    a new revision: an editor holding the old one is told it changed, and no
    cached state still lists the link. Returns how many models that was. The
    caller has checked access and unlinked the card, and commits.
    """
    link_ = DataModelEntityLink
    linking = set(
        (
            await db.execute(
                select(link_.model_id)
                .where(link_.to_model_id == model_id, link_.model_id != model_id)
                .distinct()
            )
        ).scalars()
    )
    # One lock order for every caller, so two deletions cannot block each other.
    rows = await db.execute(
        select(DataModel)
        .where(DataModel.id.in_(linking | {model_id}))
        .order_by(DataModel.id)
        .with_for_update()
    )
    models = {m.id: m for m in rows.scalars()}
    model = models.pop(model_id, None)
    if model is None:
        raise ServiceError(404, "DM_MODEL_NOT_FOUND", "Data model not found")
    for other in models.values():
        other.revision += 1
    # The database cascades to every child row, revisions included.
    await db.delete(model)
    await db.flush()
    state_cache.invalidate(model_id)
    return len(models)


def _blank(value: str | None) -> str | None:
    return (value or "").strip() or None


def _not_physical() -> ServiceError:
    return ServiceError(
        422, "DM_PHYSICAL_ONLY", "Only a physical model names its database engine and database"
    )


def state_needs_approval(model: DataModel, new: str | None, published: int | None) -> bool:
    """Whether setting ``new`` is an approval rather than an edit: declaring an
    observed model a design, or changing the state of a published one."""
    if new is None or new == model.architecture_state:
        return False
    return model.architecture_state == "observed" or bool(published)


def update_model(model: DataModel, changes: dict[str, Any]) -> dict[str, dict]:
    """Name, description and architecture state of a model (not its content).

    Returns ``{field: {"old", "new"}}`` for what actually changed. A
    reverse-engineered model's ``observed`` state is kept until a person
    declares it current, target or transition.
    """
    state = changes.get("architecture_state")
    if state is not None and state not in HAND_MADE_STATES:
        raise ServiceError(422, "DM_STATE_INVALID", "Unknown architecture state")
    if "name" in changes and not str(changes["name"] or "").strip():
        raise ServiceError(422, "DM_NAME_INVALID", "A model needs a name")
    named = [f for f in _DATABASE_FIELDS if f in changes]
    if named and model.kind != "physical":
        raise _not_physical()
    if named and model.architecture_state == "observed" and state in (None, "observed"):
        raise observed.locked([])
    out: dict[str, dict] = {}
    for f in _MODEL_FIELDS:
        if f not in changes:
            continue
        new = changes[f]
        if f == "name":
            new = str(new).strip()
        if f in _DATABASE_FIELDS:
            new = _blank(new)
        if f == "architecture_state" and new is None:
            continue
        if getattr(model, f) != new:
            out[f] = {"old": getattr(model, f), "new": new}
            setattr(model, f, new)
    return out


# ---------------------------------------------------------------------------
# Card reference scope (EA trace mappings)
# ---------------------------------------------------------------------------


async def _readable(db: AsyncSession, scope: CardReadScope, card_ids: set[str]) -> set[str]:
    ids = {uuid.UUID(c) for c in card_ids}
    return {str(c) for c in await scope.readable_card_ids(db, ids, mode="module")}


async def _card_labels(db: AsyncSession, card_ids: set[str]) -> dict[str, dict]:
    if not card_ids:
        return {}
    rows = await db.execute(
        select(Card.id, Card.type, Card.name, Card.status).where(
            Card.id.in_([uuid.UUID(c) for c in card_ids])
        )
    )
    return {
        str(r.id): {"id": str(r.id), "type": r.type, "name": r.name, "status": r.status}
        for r in rows
    }


async def visible_traces(db: AsyncSession, scope: CardReadScope, traces: list[dict]) -> list[dict]:
    """Traces naming a card the caller may read, with that card's label.

    A trace to a hidden card does not exist for the caller: no row, no id.
    """
    card_ids = {t["card_id"] for t in traces}
    readable = await _readable(db, scope, card_ids)
    labels = await _card_labels(db, readable)
    return [
        {**t, "card": labels[t["card_id"]]}
        for t in traces
        if t["card_id"] in readable and t["card_id"] in labels
    ]


async def _check_trace_writes(
    db: AsyncSession,
    scope: CardReadScope,
    before: semantic.ModelState,
    after: semantic.ModelState,
) -> None:
    d = semantic.diff(before, after)
    touched_before = {before.traces[t].card_id for t in d.updated.get("traces", [])} | {
        before.traces[t].card_id for t in d.deleted.get("traces", [])
    }
    touched_after = {
        after.traces[t].card_id for t in d.created.get("traces", []) + d.updated.get("traces", [])
    }
    wanted = touched_before | touched_after
    if not wanted:
        return
    existing = await _card_labels(db, touched_after)
    readable = await _readable(db, scope, wanted)
    if (touched_after - set(existing)) or (wanted - readable):
        # A hidden card is indistinguishable from a missing one.
        raise ServiceError(404, "DM_CARD_NOT_FOUND", "Card not found")


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------


def _request_hash(expected_revision: int, ops: list[dict]) -> str:
    blob = json.dumps({"r": expected_revision, "ops": ops}, sort_keys=True, default=str)
    return hashlib.sha256(blob.encode()).hexdigest()


async def execute_commands(
    db: AsyncSession,
    user: User,
    scope: CardReadScope,
    model_id: uuid.UUID,
    *,
    expected_revision: int,
    idempotency_key: str,
    ops: list[dict],
    audit_items: list[dict] | None = None,
) -> dict:
    """Apply one command batch. When ``audit_items`` is given, the Security &
    admin log items describing what changed are appended to it (nothing for a
    replayed batch, which changes nothing)."""
    if not ops:
        raise ServiceError(422, "DM_EMPTY_COMMAND", "A command needs at least one operation")
    if len(ops) > MAX_OPS_PER_COMMAND:
        raise ServiceError(413, "DM_COMMAND_TOO_LARGE", "Too many operations in one command")

    model = await get_model(db, model_id, lock=True)
    req_hash = _request_hash(expected_revision, ops)

    prior = await db.get(DataModelCommand, (model.id, idempotency_key))
    if prior is not None:
        if prior.result.get("request_hash") != req_hash:
            raise ServiceError(
                422, "DM_IDEMPOTENCY_REUSED", "Idempotency key was used for a different command"
            )
        return {**prior.result, "replayed": True}

    if model.status == "archived":
        raise ServiceError(409, "DM_ARCHIVED", "An archived model cannot be edited")
    if expected_revision != model.revision:
        raise ServiceError(
            409,
            "DM_REVISION_CONFLICT",
            "The model changed since you loaded it",
            current_revision=model.revision,
            expected_revision=expected_revision,
        )

    before = state_cache.get(model.id, model.created_at, model.revision)
    if before is None:
        before = await store.load_state(db, model.id, model.kind)
    try:
        # Inventory provenance is resolved and stamped by the server (Q1, Q7).
        ops = await provenance.stamp_ops(db, scope, before, ops)
    except provenance.ProvenanceError as exc:
        raise ServiceError(exc.status, exc.code, exc.message) from None
    try:
        after, created = semantic.apply_ops(before, ops)
    except semantic.CommandError as exc:
        raise ServiceError(
            422,
            "DM_COMMAND_REJECTED",
            str(exc),
            findings=await _shaped_findings(db, scope, before, exc.findings),
        ) from None
    # Card and model references are checked before validation: a finding such
    # as "this card is already a context card" would otherwise tell a reader
    # that a card it may not see is in the model.
    await _check_trace_writes(db, scope, before, after)
    try:
        await conceptual.check_card_writes(db, scope, before, after)
        await conceptual.check_link_writes(db, user, before, after)
        await provenance.check_relationships(db, before, after)
    except (conceptual.CardReferenceError, provenance.ProvenanceError) as exc:
        raise ServiceError(exc.status, exc.code, exc.message) from None
    errors = semantic.blocking(semantic.validate(after))
    if errors:
        raise ServiceError(
            422,
            "DM_VALIDATION_FAILED",
            "The change would make the model structurally invalid",
            findings=await _shaped_findings(db, scope, after, errors),
        )
    taken = await store.ids_in_use(db, created)
    if taken:
        raise ServiceError(409, "DM_ID_EXISTS", "An id is already in use", ids=sorted(taken))

    d = semantic.diff(before, after)
    if model.architecture_state == "observed":
        await _check_observed(db, model, before, after, d)
    if audit_items is not None:
        audit_items.extend(dm_audit.command_items(before, after, d))
    counts = await store.persist(db, model.id, before, after, d=d, actor_id=user.id)
    removed = (
        set(d.deleted.get("entities", []))
        | set(d.deleted.get("groups", []))
        | set(d.deleted.get("context_refs", []))
    )
    if removed:
        await _drop_view_occurrences(db, model.id, removed)

    model.revision += 1
    state_cache.put_on_commit(db, model.id, model.created_at, model.revision, after)
    result = {
        "revision": model.revision,
        "counts": counts,
        "created_ids": created,
        "inverse_ops": semantic.inverse_ops(before, after),
        "request_hash": req_hash,
    }
    db.add(
        DataModelCommand(
            model_id=model.id,
            idempotency_key=idempotency_key,
            resulting_revision=model.revision,
            result=result,
        )
    )
    await db.flush()
    return {**result, "replayed": False}


async def _check_observed(
    db: AsyncSession,
    model: DataModel,
    before: semantic.ModelState,
    after: semantic.ModelState,
    d: semantic.Diff,
) -> None:
    """Refuse an edit that would make an observed model say what its source did
    not. The catalog read it was built from is loaded only when the edit touches
    an observed fact, and has the last word: putting a value back is allowed."""
    if not observed.violations(before, after, observed.facts_in(before), d):
        return
    snapshot = (
        await db.execute(
            select(DataModelObservation.snapshot)
            .where(DataModelObservation.model_id == model.id)
            .order_by(DataModelObservation.fetched_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if snapshot is None:
        facts = observed.facts_in(before)
    else:
        from app.services.data_model.reverse_engineering import build_state

        facts, _report = build_state(snapshot, model.id)
    ids = observed.violations(before, after, facts, d)
    if ids:
        raise observed.locked(ids)


async def _drop_view_occurrences(db: AsyncSession, model_id: uuid.UUID, entity_ids: set[str]):
    views = (
        (await db.execute(select(DataModelView).where(DataModelView.model_id == model_id)))
        .scalars()
        .all()
    )
    for v in views:
        if entity_ids & set(v.elements):
            v.elements = {k: val for k, val in v.elements.items() if k not in entity_ids}
            v.view_revision += 1


# ---------------------------------------------------------------------------
# Reads
# ---------------------------------------------------------------------------


async def read_content(
    db: AsyncSession,
    scope: CardReadScope,
    model: DataModel,
    *,
    view: DataModelView | None = None,
    user: User | None = None,
) -> dict:
    # A conceptual canvas draws the whole model: what its view has not placed
    # gets a slot of its own, so it needs every concept with its links.
    bounded = view is not None and model.kind != "conceptual"
    entity_ids = list(view.elements) if view is not None and bounded else None
    state = await store.load_state(db, model.id, model.kind, entity_ids=entity_ids)
    data = semantic.canonical(state)
    data["traces"] = await visible_traces(db, scope, data["traces"])
    data = await conceptual.shape_semantic(db, scope, user, data)
    data["revision"] = model.revision
    data["descriptions"] = {
        r.id: semantic.describe_relationship(state, r) for r in state.relationships.values()
    }
    return data


async def search(db: AsyncSession, model_id: uuid.UUID, q: str, limit: int = 50) -> list[dict]:
    pattern = f"%{q.strip()}%"
    out: list[dict] = []
    ents = await db.execute(
        select(DataModelEntity.id, DataModelEntity.name)
        .where(DataModelEntity.model_id == model_id, DataModelEntity.name.ilike(pattern))
        .order_by(DataModelEntity.name)
        .limit(limit)
    )
    out += [{"kind": "entity", "id": str(r.id), "name": r.name} for r in ents]
    attrs = await db.execute(
        select(
            DataModelAttribute.id,
            DataModelAttribute.name,
            DataModelAttribute.entity_id,
            DataModelEntity.name.label("entity_name"),
        )
        .join(
            DataModelEntity,
            (DataModelEntity.model_id == DataModelAttribute.model_id)
            & (DataModelEntity.id == DataModelAttribute.entity_id),
        )
        .where(
            DataModelAttribute.model_id == model_id,
            or_(DataModelAttribute.name.ilike(pattern)),
        )
        .order_by(DataModelAttribute.name)
        .limit(limit)
    )
    out += [
        {
            "kind": "attribute",
            "id": str(r.id),
            "name": r.name,
            "entity_id": str(r.entity_id),
            "entity_name": r.entity_name,
        }
        for r in attrs
    ]
    return out[:limit]


async def full_validation(
    db: AsyncSession, model: DataModel, scope: CardReadScope | None = None
) -> list[dict]:
    """Every finding, shaped for one reader (Q5): an id the reader may not see
    is left out, and a finding about nothing they can see is not returned."""
    state = await store.load_state(db, model.id, model.kind)
    findings = [
        *semantic.validate(state, for_publish=True),
        *semantic.design_advisories(state),
        *await _inventory_advisories(db, state),
    ]
    if scope is None:
        return [f.as_dict() for f in findings]
    hidden = await hidden_ids(db, scope, state)
    out = []
    for f in findings:
        d = f.as_dict()
        if f.object_ids:
            d["object_ids"] = [i for i in f.object_ids if i not in hidden]
            if not d["object_ids"]:
                continue
        d["objects"] = _named_objects(state, d["object_ids"])
        out.append(d)
    return out


MAX_NAMED_OBJECTS = 100


def _named_objects(state: semantic.ModelState, ids: list[str]) -> list[dict]:
    """What each finding is about, by name, with the entity a person opens to
    act on it. A trace reads as its entity; an id
    with nothing to name is left out."""
    out: list[dict] = []
    for oid in ids[:MAX_NAMED_OBJECTS]:
        entity = state.entities.get(oid)
        attr = state.attributes.get(oid)
        key = state.keys.get(oid)
        rel = state.relationships.get(oid)
        crel = state.concept_relationships.get(oid)
        group = state.groups.get(oid)
        trace = state.traces.get(oid)
        if trace is not None:
            entity = state.entities.get(trace.entity_id)
        if entity:
            kind, name, owner = "entity", entity.name, entity.id
        elif attr:
            kind, name, owner = "attribute", attr.name, attr.entity_id
        elif key:
            kind, name, owner = "key", key.name, key.entity_id
        elif rel:
            kind, name, owner = "relationship", rel.name, rel.child_entity_id
        elif crel:
            kind, name, owner = "concept_relationship", crel.name, None
        elif group:
            kind, name, owner = "group", group.name, None
        else:
            continue
        parent = state.entities.get(owner) if owner and kind != "entity" else None
        out.append(
            {
                "id": owner if kind == "entity" else oid,
                "kind": kind,
                "name": name,
                "entity_id": owner,
                "entity_name": parent.name if parent else None,
            }
        )
    return out


async def _inventory_advisories(
    db: AsyncSession, state: semantic.ModelState
) -> list[semantic.Finding]:
    """Where the model and the inventory no longer agree about a linked entity.

    Each finding is about trace records, so one naming a card the reader may
    not see goes with that trace (``hidden_ids``)."""
    traces = list(state.traces.values())
    rows = await _card_labels(db, {t.card_id for t in traces})
    archived = sorted(
        t.id for t in traces if t.card_id in rows and rows[t.card_id]["status"] == "ARCHIVED"
    )
    renamed = sorted(
        t.id
        for t in traces
        if state.kind == "conceptual"
        and t.entity_id in state.entities
        and t.card_id in rows
        and rows[t.card_id]["status"] != "ARCHIVED"
        and rows[t.card_id]["name"].strip().casefold()
        != state.entities[t.entity_id].name.strip().casefold()
    )
    return [
        semantic.Finding(code, "info", "advisory", message, tuple(ids))
        for code, message, ids in (
            ("DM_CARD_ARCHIVED", "Linked inventory cards are archived", archived),
            ("DM_CARD_NAME_DIFFERS", "Concepts named differently from their card", renamed),
        )
        if ids
    ]


async def _shaped_findings(
    db: AsyncSession, scope: CardReadScope, state: semantic.ModelState, findings
) -> list[dict]:
    """Findings without the ids of records the caller may not see (Q5)."""
    hidden = await hidden_ids(db, scope, state)
    return [
        {**f.as_dict(), "object_ids": [i for i in f.object_ids if i not in hidden]}
        for f in findings
    ]


async def hidden_ids(
    db: AsyncSession, scope: CardReadScope, state: semantic.ModelState
) -> set[str]:
    """Ids of the records one reader may not see: traces and context cards of
    unreadable cards, and every concept relationship that names one."""
    names = conceptual.card_ids(state)
    readable = await conceptual.readable(db, scope, names)
    rows = await conceptual.card_rows(db, names)
    readable |= names - set(rows)  # a deleted card is not hidden
    hidden = {t.id for t in state.traces.values() if t.card_id not in readable}
    hidden |= {c.id for c in state.context_refs.values() if c.card_id not in readable}
    hidden |= conceptual.hidden_concept_relationships(state, readable)
    return hidden


# ---------------------------------------------------------------------------
# Views (presentation only)
# ---------------------------------------------------------------------------


def view_dict(v: DataModelView) -> dict:
    return {
        "id": str(v.id),
        "name": v.name,
        "elements": v.elements,
        "view_revision": v.view_revision,
    }


async def get_view(db: AsyncSession, model_id: uuid.UUID, view_id: uuid.UUID) -> DataModelView:
    v = await db.get(DataModelView, view_id)
    if v is None or v.model_id != model_id:
        raise ServiceError(404, "DM_VIEW_NOT_FOUND", "View not found")
    return v


async def patch_view(
    db: AsyncSession,
    model_id: uuid.UUID,
    view_id: uuid.UUID,
    *,
    expected_view_revision: int,
    elements: dict[str, dict | None],
    name: str | None = None,
) -> DataModelView:
    """Move/show/hide occurrences. ``None`` removes an occurrence from the view.

    Never touches semantics: the model's revision is unchanged.
    """
    v = (
        await db.execute(select(DataModelView).where(DataModelView.id == view_id).with_for_update())
    ).scalar_one_or_none()
    if v is None or v.model_id != model_id:
        raise ServiceError(404, "DM_VIEW_NOT_FOUND", "View not found")
    if v.view_revision != expected_view_revision:
        raise ServiceError(
            409,
            "DM_VIEW_CONFLICT",
            "The view changed since you loaded it",
            current_view_revision=v.view_revision,
        )
    shown = [k for k, val in elements.items() if val is not None]
    groups: set[str] = set()
    if shown:
        try:
            wanted = [uuid.UUID(k) for k in shown]
        except ValueError:
            raise ServiceError(422, "DM_ID_INVALID", "Element key is not a UUID") from None
        found = {
            str(i)
            for (i,) in await db.execute(
                select(DataModelEntity.id).where(
                    DataModelEntity.model_id == model_id, DataModelEntity.id.in_(wanted)
                )
            )
        }
        groups = {
            str(i)
            for (i,) in await db.execute(
                select(DataModelGroup.id).where(
                    DataModelGroup.model_id == model_id, DataModelGroup.id.in_(wanted)
                )
            )
        }
        # A conceptual model's context cards are placed on its canvas too.
        contexts = {
            str(i)
            for (i,) in await db.execute(
                select(DataModelContextRef.id).where(
                    DataModelContextRef.model_id == model_id, DataModelContextRef.id.in_(wanted)
                )
            )
        }
        missing = [k for k in shown if str(uuid.UUID(k)) not in found | groups | contexts]
        if missing:
            raise ServiceError(
                422,
                "DM_VIEW_UNKNOWN_ENTITY",
                "A view can only show this model's entities, groups and context cards",
            )
    new = dict(v.elements)
    for k, val in elements.items():
        key = str(uuid.UUID(k))
        if val is None:
            new.pop(key, None)
        else:
            new[key] = _element(val, is_group=key in groups)
    v.elements = new
    if name is not None:
        v.name = name
    v.view_revision += 1
    await db.flush()
    return v


# ---------------------------------------------------------------------------
# Publication
# ---------------------------------------------------------------------------


def _element(val: dict, *, is_group: bool) -> dict:
    """Layout only. A group frame also has a size; an entity keeps its old shape."""
    try:
        out = {
            "x": float(val.get("x", 0)),
            "y": float(val.get("y", 0)),
            "collapsed": bool(val.get("collapsed", False)),
        }
        if is_group:
            out["width"] = max(0.0, float(val.get("width", 0)))
            out["height"] = max(0.0, float(val.get("height", 0)))
    except (TypeError, ValueError):
        raise ServiceError(422, "DM_VIEW_INVALID", "Layout values must be numbers") from None
    return out


async def publish(db: AsyncSession, user: User, model_id: uuid.UUID) -> DataModelRevision:
    model = await get_model(db, model_id, lock=True)
    state = await store.load_state(db, model.id, model.kind)
    findings = semantic.validate(state, for_publish=True)
    errors = semantic.blocking(findings)
    if errors:
        raise ServiceError(
            422,
            "DM_PUBLISH_BLOCKED",
            "Resolve blocking findings before publishing",
            findings=[f.as_dict() for f in errors],
        )
    number = (
        await db.execute(
            select(func.coalesce(func.max(DataModelRevision.number), 0)).where(
                DataModelRevision.model_id == model.id
            )
        )
    ).scalar_one() + 1
    views = (
        (await db.execute(select(DataModelView).where(DataModelView.model_id == model.id)))
        .scalars()
        .all()
    )
    content = semantic.canonical(state)
    # Names as they read when published (cards, linked entities); outside the
    # hash, translated by a transfer, shaped per reader on the way out.
    content.update(await conceptual.capture_labels(db, state))
    rev = DataModelRevision(
        model_id=model.id,
        number=number,
        source_revision=model.revision,
        schema_version=content["schema_version"],
        semantic=content,
        views=[view_dict(v) for v in sorted(views, key=lambda v: str(v.id))],
        semantic_hash=semantic.semantic_hash(state),
        published_by=user.id,
    )
    db.add(rev)
    model.status = "published"
    await db.flush()
    return rev


async def revision_payload(
    db: AsyncSession,
    scope: CardReadScope,
    rev: DataModelRevision,
    user: User | None = None,
    *,
    include_live_card_labels: bool = False,
) -> dict:
    sem = dict(rev.semantic)
    sem["traces"] = await visible_traces(db, scope, list(sem.get("traces", [])))
    sem = await conceptual.shape_semantic(
        db, scope, user, sem, include_live_card_labels=include_live_card_labels
    )
    publisher = await db.get(User, rev.published_by) if rev.published_by else None
    return {
        "id": str(rev.id),
        "number": rev.number,
        "source_revision": rev.source_revision,
        "schema_version": rev.schema_version,
        "semantic_hash": rev.semantic_hash,
        "published_at": rev.published_at.isoformat() if rev.published_at else None,
        "published_by_name": publisher.display_name if publisher else None,
        "semantic": sem,
        "views": rev.views,
    }


# ---------------------------------------------------------------------------
# Transfer (versioned JSON export / import into another instance)
# ---------------------------------------------------------------------------


async def export_model(
    db: AsyncSession, scope: CardReadScope, model: DataModel, user: User | None = None
) -> dict:
    state = await store.load_state(db, model.id, model.kind)
    sem = semantic.canonical(state)
    sem["traces"] = await visible_traces(db, scope, sem["traces"])
    sem = await conceptual.shape_semantic(db, scope, user, sem)
    revisions = [await revision_payload(db, scope, r, user) for r in await _revisions(db, model)]
    for r in revisions:
        # What the reader receives is what the hash covers: a reader who may not
        # see part of a revision gets a hash of the part they do see (Q5).
        r["semantic_hash"] = shaped_hash(r["semantic"], model.kind)
    views = (
        (await db.execute(select(DataModelView).where(DataModelView.model_id == model.id)))
        .scalars()
        .all()
    )
    creator = await db.get(User, model.created_by) if model.created_by else None
    name = model.name
    if user is not None and model.card_id is not None:
        from app.services.data_model import card_link

        name = (await card_link.names(db, user, [model]))[model.id]
    return {
        "format": EXPORT_FORMAT,
        "format_version": EXPORT_FORMAT_VERSION,
        "model": {
            "id": str(model.id),
            "name": name,
            "kind": model.kind,
            "status": model.status,
            "description": model.description,
            "architecture_state": model.architecture_state,
            "database_engine": model.database_engine,
            "database_name": model.database_name,
            "created_by_email": creator.email if creator else None,
        },
        "semantic": sem,
        "semantic_hash": shaped_hash(sem, model.kind),
        "views": [view_dict(v) for v in views],
        "revisions": revisions,
    }


async def _revisions(db: AsyncSession, model: DataModel) -> list[DataModelRevision]:
    return list(
        (
            await db.execute(
                select(DataModelRevision)
                .where(DataModelRevision.model_id == model.id)
                .order_by(DataModelRevision.number)
            )
        )
        .scalars()
        .all()
    )


def _hash_state(sem: dict, kind: str) -> semantic.ModelState:
    """The state a (shaped, display-stripped) document describes, links left out."""
    clean = _strip_display(sem)
    clean["traces"] = [{k: v for k, v in t.items() if k != "card"} for t in clean.get("traces", [])]
    state = semantic.from_canonical({**clean, "links": []})
    state.kind = kind
    return state


def shaped_hash(sem: dict, kind: str) -> str:
    """The semantic hash of exactly what a document holds. For a reader who
    sees the whole model it is the model's own hash."""
    return semantic.semantic_hash(_hash_state(sem, kind))


async def _resolve_cards(
    db: AsyncSession,
    scope: CardReadScope,
    refs: dict[str, dict],
    card_map: dict[str, str],
) -> tuple[dict[str, str], list[dict]]:
    """Source card id → target card id. Explicit map first, then (type, name).

    Never keeps a source id: an unresolved or ambiguous card is reported and
    its trace dropped, so no instance-local UUID survives into the target.
    """
    resolved: dict[str, str] = {}
    unresolved: list[dict] = []
    for src, ref in refs.items():
        target = card_map.get(src)
        if target is None:
            rows = (
                await db.execute(
                    select(Card.id).where(
                        Card.type == ref.get("type"),
                        Card.name == ref.get("name"),
                        Card.status == "ACTIVE",
                    )
                )
            ).all()
            if len(rows) == 1:
                target = str(rows[0][0])
        if target is None:
            unresolved.append({"source_card_id": src, **ref})
            continue
        resolved[src] = target
    readable = await _readable(db, scope, set(resolved.values()))
    existing = await _card_labels(db, set(resolved.values()))
    for src in list(resolved):
        if resolved[src] not in readable or resolved[src] not in existing:
            unresolved.append({"source_card_id": src, **refs[src]})
            del resolved[src]
    return resolved, unresolved


# Keys an export adds for its reader; never part of the semantic records.
_DISPLAY_KEYS = {
    "context_refs": ("card", "card_missing"),
    "groups": ("domain_card", "card_missing"),
    "links": ("to_model", "to_entity_name", "target_missing", "captured"),
}


def _strip_display(sem: dict) -> dict:
    out = dict(sem)
    for name, keys in _DISPLAY_KEYS.items():
        if name in out:
            out[name] = [{k: v for k, v in r.items() if k not in keys} for r in out[name]]
    return out


def _card_refs_of(sem: dict) -> dict[str, dict]:
    """Every card a (shaped) export names, with the label it carries if any."""
    refs: dict[str, dict] = {}
    for c in sem.get("context_refs", []):
        refs.setdefault(c["card_id"], c.get("card") or {})
    for g in sem.get("groups", []):
        if g.get("domain_card_id"):
            refs.setdefault(g["domain_card_id"], g.get("domain_card") or {})
    for r in sem.get("concept_relationships", []):
        for f in _CREL_CARDS:
            if r.get(f):
                refs.setdefault(r[f], {})
    for cid, label in (sem.get("card_labels") or {}).items():
        refs.setdefault(cid, label or {})
    return refs


_CREL_CARDS = ("inventory_source_card_id", "inventory_target_card_id")


def _remap_card_refs(sem: dict, resolved: dict[str, str]) -> dict:
    """Card ids translated; no source-instance id survives.

    A reference whose card has no target is dropped (with every concept
    relationship ending on such a context card); a group's domain or a
    provenance card with no target is cleared, the relationship staying
    inventory-backed with its provenance unavailable — never turned into a
    manual design. The same rule holds for a draft and for a published
    revision, whose stored hash is the one the bundle carried and verified.
    """

    def card(cid: str | None) -> str | None:
        if not cid:
            return cid
        return resolved.get(cid)

    out = dict(sem)
    dropped: set[str] = set()
    if "context_refs" in out:
        refs = []
        for c in out["context_refs"]:
            target = card(c["card_id"])
            if target is None:
                dropped.add(c["id"])
                continue
            refs.append({**c, "card_id": target})
        out["context_refs"] = refs
    if "groups" in out:
        out["groups"] = [
            {**g, "domain_card_id": card(g.get("domain_card_id"))} for g in out["groups"]
        ]
    if "concept_relationships" in out:
        out["concept_relationships"] = [
            {**r, **{f: card(r.get(f)) for f in _CREL_CARDS}}
            for r in out["concept_relationships"]
            if r.get("source_context_id") not in dropped
            and r.get("target_context_id") not in dropped
        ]
    if isinstance(out.get("card_labels"), dict):
        out["card_labels"] = {
            card(k): v for k, v in out["card_labels"].items() if card(k) is not None
        }
    return out


def _remap_traces(traces: list[dict], resolved: dict[str, str]) -> list[dict]:
    out = []
    for t in traces:
        if t["card_id"] in resolved:
            clean = {k: v for k, v in t.items() if k != "card"}
            out.append({**clean, "card_id": resolved[t["card_id"]]})
    return out


async def _importable_links(
    db: AsyncSession, model_id: uuid.UUID, links: list[dict]
) -> dict[str, semantic.EntityLink]:
    """Links whose target entity exists here, in a model of a level the link may
    point to; any other is left behind."""
    pairs = {(lk["to_model_id"], lk["to_entity_id"]) for lk in links}
    found = await conceptual.entity_names(db, pairs)
    ids = [uuid.UUID(model) for model, _ in found]
    kinds = {
        str(mid): kind
        for mid, kind in await db.execute(
            select(DataModel.id, DataModel.kind).where(DataModel.id.in_(ids))
        )
    }
    return {
        lk["id"]: semantic.EntityLink(**lk)
        for lk in links
        if (lk["to_model_id"], lk["to_entity_id"]) in found
        and lk["to_model_id"] != str(model_id)
        and lk.get("kind") in semantic.LINK_KINDS
        and kinds.get(lk["to_model_id"]) in semantic.LINK_KINDS[lk["kind"]][1]
    }


def _imported_text(meta: dict, key: str, limit: int, kind: str) -> str | None:
    value = meta.get(key)
    return _blank(value[:limit]) if kind == "physical" and isinstance(value, str) else None


async def import_model(
    db: AsyncSession,
    user: User,
    scope: CardReadScope,
    bundle: dict,
    *,
    card_map: dict[str, str] | None = None,
) -> dict:
    if bundle.get("format") != EXPORT_FORMAT:
        raise ServiceError(422, "DM_IMPORT_FORMAT", "Not a data-model export")
    if bundle.get("format_version") != EXPORT_FORMAT_VERSION:
        raise ServiceError(422, "DM_IMPORT_VERSION", "Unsupported export format version")
    meta = bundle.get("model") or {}
    shaped = bundle.get("semantic") or {}
    sem = _strip_display(shaped)
    if meta.get("kind") not in ("conceptual", "logical", "physical"):
        raise ServiceError(422, "DM_IMPORT_MALFORMED", "Unknown model kind")
    try:
        model_id = uuid.UUID(str(meta.get("id")))
        exported_hash = shaped_hash(shaped, meta["kind"])
        state = semantic.from_canonical(
            {**sem, "traces": [], "context_refs": [], "concept_relationships": [], "links": []}
        )
    except (TypeError, ValueError, KeyError) as exc:
        raise ServiceError(422, "DM_IMPORT_MALFORMED", f"Malformed export: {exc}") from None
    state.kind = meta["kind"]
    if exported_hash != bundle.get("semantic_hash"):
        raise ServiceError(422, "DM_HASH_MISMATCH", "Semantic hash does not match the content")

    # Module ids are retained; a collision is rejected, never merged.
    if await db.get(DataModel, model_id) is not None:
        raise ServiceError(409, "DM_ID_COLLISION", "The model already exists here")
    all_ids = [
        *state.entities,
        *state.attributes,
        *state.keys,
        *state.relationships,
        *state.groups,
        *(t["id"] for t in sem.get("traces", [])),
        *(c["id"] for c in sem.get("context_refs", [])),
        *(lk["id"] for lk in sem.get("links", [])),
        *(r["id"] for r in sem.get("concept_relationships", [])),
    ]
    taken = await store.ids_in_use(db, all_ids)
    if taken:
        raise ServiceError(409, "DM_ID_COLLISION", "Semantic ids already exist", ids=sorted(taken))

    refs: dict[str, dict] = {}
    for t in sem.get("traces", []):
        refs[t["card_id"]] = t.get("card") or {}
    for cid, label in _card_refs_of(shaped).items():
        refs.setdefault(cid, label)
    for r in bundle.get("revisions", []):
        for t in r.get("semantic", {}).get("traces", []):
            refs.setdefault(t["card_id"], t.get("card") or {})
        for cid, label in _card_refs_of(r.get("semantic") or {}).items():
            refs.setdefault(cid, label)
    resolved, unresolved = await _resolve_cards(db, scope, refs, card_map or {})

    for t in _remap_traces(sem.get("traces", []), resolved):
        state.traces[t["id"]] = semantic.Trace(**t)
    remapped = semantic.from_canonical(
        {**_remap_card_refs(sem, resolved), "traces": [], "links": []}
    )
    state.context_refs = remapped.context_refs
    state.groups = remapped.groups
    state.concept_relationships = remapped.concept_relationships
    state.links = await _importable_links(db, model_id, sem.get("links", []))
    errors = semantic.blocking(semantic.validate(state))
    if errors:
        raise ServiceError(
            422,
            "DM_VALIDATION_FAILED",
            "Imported model is structurally invalid",
            findings=[f.as_dict() for f in errors],
        )

    model = DataModel(
        id=model_id,
        name=meta.get("name") or "Imported model",
        kind=state.kind,
        status=meta.get("status") or "draft",
        description=meta.get("description"),
        architecture_state=meta.get("architecture_state")
        if meta.get("architecture_state") in (*HAND_MADE_STATES, "observed")
        else "none",
        database_engine=_imported_text(meta, "database_engine", 100, state.kind),
        database_name=_imported_text(meta, "database_name", 200, state.kind),
        created_by=user.id,
        # The importer owns it here, open as every new model; who it was shared
        # with on the source instance does not travel in a model export.
        owner_id=user.id,
    )
    db.add(model)
    await db.flush()
    await store.persist(db, model.id, semantic.ModelState(kind=state.kind), state, actor_id=user.id)
    for v in bundle.get("views", []):
        elements = {
            k: val
            for k, val in (v.get("elements") or {}).items()
            if k in state.entities or k in state.groups
        }
        db.add(
            DataModelView(
                id=uuid.UUID(v["id"]),
                model_id=model.id,
                name=v.get("name") or "View",
                elements=elements,
            )
        )
    for r in bundle.get("revisions", []):
        if shaped_hash(r["semantic"], state.kind) != r.get("semantic_hash"):
            raise ServiceError(422, "DM_HASH_MISMATCH", f"Revision {r.get('number')} hash differs")
        rsem = _remap_card_refs(_strip_display(dict(r["semantic"])), resolved)
        rsem["traces"] = _remap_traces(rsem.get("traces", []), resolved)
        db.add(
            DataModelRevision(
                id=uuid.UUID(r["id"]),
                model_id=model.id,
                number=r["number"],
                source_revision=r.get("source_revision", 0),
                schema_version=r.get("schema_version", 1),
                semantic=rsem,
                views=r.get("views", []),
                semantic_hash=r["semantic_hash"],
                published_by=user.id,
            )
        )
    await db.flush()
    return {
        "model_id": str(model.id),
        "semantic_hash": semantic.semantic_hash(state),
        "traces_resolved": len(state.traces),
        "unresolved_cards": unresolved,
    }
