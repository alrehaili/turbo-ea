"""Load a ``ModelState`` from the domain tables and persist a diff back.

Reads select plain columns (no ORM identity map for tens of thousands of
rows); writes touch only the rows a command changed, in an order that keeps
every composite foreign key satisfied at each statement.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable

from sqlalchemy import delete, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.data_model import (
    DataModelAttribute,
    DataModelContextRef,
    DataModelEntity,
    DataModelEntityLink,
    DataModelFkMember,
    DataModelGroup,
    DataModelKey,
    DataModelKeyMember,
    DataModelRelationship,
    DataModelTrace,
)
from app.services.data_model.semantic import (
    Attribute,
    ContextRef,
    Diff,
    Entity,
    EntityLink,
    FkPair,
    Group,
    Key,
    ModelState,
    Relationship,
    Trace,
    diff,
)


def _u(value: str | None) -> uuid.UUID | None:
    return uuid.UUID(value) if value else None


def _s(value: uuid.UUID | None) -> str | None:
    return str(value) if value is not None else None


def _in(column, ids):
    return () if ids is None else (column.in_(ids),)


async def load_state(
    db: AsyncSession,
    model_id: uuid.UUID,
    kind: str,
    *,
    entity_ids: Iterable[str] | None = None,
) -> ModelState:
    """The whole model, or — with ``entity_ids`` — a bounded slice for a view.

    A slice holds the named entities with their attributes, keys and traces,
    every relationship touching them, the far-end entities of those
    relationships, and the far-end attributes those relationships' FKs map.
    """
    s = ModelState(kind=kind)
    scope = None if entity_ids is None else [_u(i) for i in entity_ids]
    e_, a_, k_, km = DataModelEntity, DataModelAttribute, DataModelKey, DataModelKeyMember
    r_, fm, t_ = DataModelRelationship, DataModelFkMember, DataModelTrace
    mid = model_id

    rel_cols = (
        r_.id,
        r_.name,
        r_.parent_entity_id,
        r_.child_entity_id,
        r_.parent_min,
        r_.parent_max,
        r_.child_min,
        r_.child_max,
        r_.identifying,
        r_.referenced_key_id,
        r_.fk_name,
        r_.parent_min_known,
        r_.source_ref,
        r_.directed,
        r_.reverse_name,
        r_.cardinality_known,
        r_.source_relation_type,
        r_.source_card_id,
        r_.target_card_id,
    )
    rel_q = select(*rel_cols).where(r_.model_id == mid)
    if scope is not None:
        rel_q = rel_q.where(r_.parent_entity_id.in_(scope) | r_.child_entity_id.in_(scope))
    rel_rows = (await db.execute(rel_q)).all()
    rel_ids = [r.id for r in rel_rows]

    fks: dict[str, list[FkPair]] = {}
    fk_q = select(fm.relationship_id, fm.child_attribute_id, fm.parent_attribute_id).where(
        fm.model_id == mid, *_in(fm.relationship_id, None if scope is None else rel_ids)
    )
    for row in await db.execute(fk_q.order_by(fm.relationship_id, fm.ordinal)):
        fks.setdefault(str(row.relationship_id), []).append(
            FkPair(str(row.child_attribute_id), str(row.parent_attribute_id))
        )

    entity_scope = scope
    attr_extra: list[uuid.UUID | None] = []
    if scope is not None:
        far = {r.parent_entity_id for r in rel_rows} | {r.child_entity_id for r in rel_rows}
        entity_scope = list(set(scope) | far)
        attr_extra = [_u(p.child_attribute_id) for v in fks.values() for p in v] + [
            _u(p.parent_attribute_id) for v in fks.values() for p in v
        ]

    for erow in await db.execute(
        select(e_.id, e_.name, e_.definition, e_.namespace, e_.source_ref, e_.group_id).where(
            e_.model_id == mid, *_in(e_.id, entity_scope)
        )
    ):
        s.entities[str(erow.id)] = Entity(
            str(erow.id),
            erow.name,
            erow.definition,
            erow.namespace,
            erow.source_ref,
            _s(erow.group_id),
        )

    attr_q = select(
        a_.id,
        a_.entity_id,
        a_.name,
        a_.logical_type,
        a_.nullable,
        a_.ordinal,
        a_.definition,
        a_.native_type,
        a_.nullable_known,
        a_.physical,
    ).where(a_.model_id == mid)
    if scope is not None:
        attr_q = attr_q.where(a_.entity_id.in_(scope) | a_.id.in_(attr_extra))
    for arow in await db.execute(attr_q):
        s.attributes[str(arow.id)] = Attribute(
            str(arow.id),
            str(arow.entity_id),
            arow.name,
            arow.logical_type,
            arow.nullable,
            arow.ordinal,
            arow.definition,
            arow.native_type,
            arow.nullable_known,
            arow.physical,
        )

    key_rows = (
        await db.execute(
            select(k_.id, k_.entity_id, k_.kind, k_.name, k_.order_verified, k_.source_ref).where(
                k_.model_id == mid, *_in(k_.entity_id, entity_scope)
            )
        )
    ).all()
    members: dict[str, list[str]] = {}
    km_q = select(km.key_id, km.attribute_id).where(
        km.model_id == mid, *_in(km.key_id, None if scope is None else [k.id for k in key_rows])
    )
    for mrow in await db.execute(km_q.order_by(km.key_id, km.ordinal)):
        members.setdefault(str(mrow.key_id), []).append(str(mrow.attribute_id))
    for krow in key_rows:
        kid = str(krow.id)
        s.keys[kid] = Key(
            kid,
            str(krow.entity_id),
            krow.kind,
            krow.name,
            tuple(members.get(kid, [])),
            krow.order_verified,
            krow.source_ref,
        )

    for r in rel_rows:
        rid = str(r.id)
        s.relationships[rid] = Relationship(
            rid,
            r.name,
            str(r.parent_entity_id),
            str(r.child_entity_id),
            r.parent_min,
            r.parent_max,
            r.child_min,
            r.child_max,
            r.identifying,
            _s(r.referenced_key_id),
            r.fk_name,
            tuple(fks.get(rid, [])),
            r.parent_min_known,
            r.source_ref,
            r.directed,
            r.reverse_name,
            r.cardinality_known,
            _source_relation(r),
        )

    for trow in await db.execute(
        select(t_.id, t_.entity_id, t_.card_id, t_.mapping_kind, t_.rationale).where(
            t_.model_id == mid, *_in(t_.entity_id, scope)
        )
    ):
        s.traces[str(trow.id)] = Trace(
            str(trow.id), str(trow.entity_id), str(trow.card_id), trow.mapping_kind, trow.rationale
        )

    # Model-level rows: few per model, always loaded whole (a view slice
    # still needs every group its entities sit in and every context card).
    c_, g_, l_ = DataModelContextRef, DataModelGroup, DataModelEntityLink
    for crow in await db.execute(
        select(c_.id, c_.card_id, c_.role, c_.ordinal).where(c_.model_id == mid)
    ):
        s.context_refs[str(crow.id)] = ContextRef(
            str(crow.id), str(crow.card_id), crow.role, crow.ordinal
        )
    for grow in await db.execute(
        select(g_.id, g_.name, g_.description, g_.ordinal, g_.domain_card_id).where(
            g_.model_id == mid
        )
    ):
        s.groups[str(grow.id)] = Group(
            str(grow.id), grow.name, grow.description, grow.ordinal, _s(grow.domain_card_id)
        )
    for lrow in await db.execute(
        select(
            l_.id, l_.entity_id, l_.to_model_id, l_.to_entity_id, l_.kind, l_.to_revision_number
        ).where(l_.model_id == mid, *_in(l_.entity_id, scope))
    ):
        s.links[str(lrow.id)] = EntityLink(
            str(lrow.id),
            str(lrow.entity_id),
            str(lrow.to_model_id),
            str(lrow.to_entity_id),
            lrow.kind,
            lrow.to_revision_number,
        )
    return s


def _source_relation(row) -> dict | None:
    # A deleted (or untransferred) end card clears the provenance: a relation
    # that no longer has both ends is not one the model was taken from.
    if not (row.source_relation_type and row.source_card_id and row.target_card_id):
        return None
    return {
        "type": row.source_relation_type,
        "source_id": _s(row.source_card_id),
        "target_id": _s(row.target_card_id),
    }


# --- row builders ------------------------------------------------------------


def _entity_row(mid, e: Entity) -> dict:
    return {
        "model_id": mid,
        "id": _u(e.id),
        "name": e.name,
        "definition": e.definition,
        "namespace": e.namespace,
        "source_ref": e.source_ref,
        "group_id": _u(e.group_id),
    }


def _attr_row(mid, a: Attribute) -> dict:
    return {
        "model_id": mid,
        "id": _u(a.id),
        "entity_id": _u(a.entity_id),
        "name": a.name,
        "logical_type": a.logical_type,
        "nullable": a.nullable,
        "ordinal": a.ordinal,
        "definition": a.definition,
        "native_type": a.native_type,
        "nullable_known": a.nullable_known,
        "physical": a.physical,
    }


def _key_row(mid, k: Key) -> dict:
    return {
        "model_id": mid,
        "id": _u(k.id),
        "entity_id": _u(k.entity_id),
        "kind": k.kind,
        "name": k.name,
        "order_verified": k.order_verified,
        "source_ref": k.source_ref,
    }


def _rel_row(mid, r: Relationship) -> dict:
    src = r.source_relation or {}
    return {
        "model_id": mid,
        "id": _u(r.id),
        "name": r.name,
        "parent_entity_id": _u(r.parent_entity_id),
        "child_entity_id": _u(r.child_entity_id),
        "parent_min": r.parent_min,
        "parent_max": r.parent_max,
        "child_min": r.child_min,
        "child_max": r.child_max,
        "identifying": r.identifying,
        "referenced_key_id": _u(r.referenced_key_id),
        "fk_name": r.fk_name,
        "parent_min_known": r.parent_min_known,
        "source_ref": r.source_ref,
        "directed": r.directed,
        "reverse_name": r.reverse_name,
        "cardinality_known": r.cardinality_known,
        "source_relation_type": src.get("type"),
        "source_card_id": _u(src.get("source_id")),
        "target_card_id": _u(src.get("target_id")),
    }


def _trace_row(mid, t: Trace) -> dict:
    return {
        "model_id": mid,
        "id": _u(t.id),
        "entity_id": _u(t.entity_id),
        "card_id": _u(t.card_id),
        "mapping_kind": t.mapping_kind,
        "rationale": t.rationale,
    }


def _context_row(mid, c: ContextRef) -> dict:
    return {
        "model_id": mid,
        "id": _u(c.id),
        "card_id": _u(c.card_id),
        "role": c.role,
        "ordinal": c.ordinal,
    }


def _group_row(mid, g: Group) -> dict:
    return {
        "model_id": mid,
        "id": _u(g.id),
        "name": g.name,
        "description": g.description,
        "ordinal": g.ordinal,
        "domain_card_id": _u(g.domain_card_id),
    }


def _link_row(mid, lk: EntityLink, actor_id: uuid.UUID | None = None) -> dict:
    row = {
        "model_id": mid,
        "id": _u(lk.id),
        "entity_id": _u(lk.entity_id),
        "to_model_id": _u(lk.to_model_id),
        "to_entity_id": _u(lk.to_entity_id),
        "kind": lk.kind,
        "to_revision_number": lk.to_revision_number,
    }
    if actor_id is not None:
        row["created_by"] = actor_id
    return row


async def _insert(db: AsyncSession, model, rows: list[dict]) -> None:
    if rows:
        await db.execute(insert(model), rows)


async def _update(db: AsyncSession, model, rows: list[dict]) -> None:
    # ORM bulk UPDATE by primary key (model_id, id).
    if rows:
        await db.execute(update(model), rows)


async def _delete_ids(db: AsyncSession, model, mid, ids: Iterable[str], col=None) -> None:
    uids = [_u(i) for i in ids]
    if not uids:
        return
    column = col if col is not None else model.id
    await db.execute(delete(model).where(model.model_id == mid, column.in_(uids)))


async def persist(
    db: AsyncSession,
    model_id: uuid.UUID,
    before: ModelState,
    after: ModelState,
    *,
    d: Diff | None = None,
    actor_id: uuid.UUID | None = None,
) -> dict[str, int]:
    """Write the difference between ``before`` and ``after``. Returns counts.

    Pass ``d`` when the caller already computed ``diff(before, after)``;
    ``actor_id`` is recorded as the creator of new cross-model links.
    """
    if d is None:
        d = diff(before, after)
    mid = model_id
    c, u, x = d.created, d.updated, d.deleted

    # 1. Release ordered member rows that are rewritten or go away.
    rel_touched = u.get("relationships", []) + x.get("relationships", [])
    key_touched = u.get("keys", []) + x.get("keys", [])
    await _delete_ids(db, DataModelFkMember, mid, rel_touched, DataModelFkMember.relationship_id)
    await _delete_ids(db, DataModelKeyMember, mid, key_touched, DataModelKeyMember.key_id)
    await _delete_ids(db, DataModelTrace, mid, x.get("traces", []))
    await _delete_ids(db, DataModelContextRef, mid, x.get("context_refs", []))
    await _delete_ids(db, DataModelEntityLink, mid, x.get("links", []))

    # 2. Owners first (groups before the entities that sit in them).
    await _insert(
        db, DataModelGroup, [_group_row(mid, after.groups[i]) for i in c.get("groups", [])]
    )
    await _update(
        db, DataModelGroup, [_group_row(mid, after.groups[i]) for i in u.get("groups", [])]
    )
    await _insert(
        db, DataModelEntity, [_entity_row(mid, after.entities[i]) for i in c.get("entities", [])]
    )
    await _update(
        db, DataModelEntity, [_entity_row(mid, after.entities[i]) for i in u.get("entities", [])]
    )
    await _insert(
        db,
        DataModelAttribute,
        [_attr_row(mid, after.attributes[i]) for i in c.get("attributes", [])],
    )
    await _update(
        db,
        DataModelAttribute,
        [_attr_row(mid, after.attributes[i]) for i in u.get("attributes", [])],
    )
    await _insert(db, DataModelKey, [_key_row(mid, after.keys[i]) for i in c.get("keys", [])])
    await _update(db, DataModelKey, [_key_row(mid, after.keys[i]) for i in u.get("keys", [])])
    await _insert(
        db,
        DataModelKeyMember,
        [
            {"model_id": mid, "key_id": _u(k), "ordinal": n, "attribute_id": _u(m)}
            for k in c.get("keys", []) + u.get("keys", [])
            for n, m in enumerate(after.keys[k].members)
        ],
    )
    await _insert(
        db,
        DataModelRelationship,
        [_rel_row(mid, after.relationships[i]) for i in c.get("relationships", [])],
    )
    await _update(
        db,
        DataModelRelationship,
        [_rel_row(mid, after.relationships[i]) for i in u.get("relationships", [])],
    )
    await _insert(
        db,
        DataModelFkMember,
        [
            {
                "model_id": mid,
                "relationship_id": _u(r),
                "ordinal": n,
                "child_attribute_id": _u(p.child_attribute_id),
                "parent_attribute_id": _u(p.parent_attribute_id),
            }
            for r in c.get("relationships", []) + u.get("relationships", [])
            for n, p in enumerate(after.relationships[r].fk)
        ],
    )
    await _insert(
        db, DataModelTrace, [_trace_row(mid, after.traces[i]) for i in c.get("traces", [])]
    )
    await _update(
        db, DataModelTrace, [_trace_row(mid, after.traces[i]) for i in u.get("traces", [])]
    )
    await _insert(
        db,
        DataModelContextRef,
        [_context_row(mid, after.context_refs[i]) for i in c.get("context_refs", [])],
    )
    await _update(
        db,
        DataModelContextRef,
        [_context_row(mid, after.context_refs[i]) for i in u.get("context_refs", [])],
    )
    await _insert(
        db,
        DataModelEntityLink,
        [_link_row(mid, after.links[i], actor_id) for i in c.get("links", [])],
    )
    await _update(
        db, DataModelEntityLink, [_link_row(mid, after.links[i]) for i in u.get("links", [])]
    )

    # 3. Dependants that went away, leaves first.
    await _delete_ids(db, DataModelRelationship, mid, x.get("relationships", []))
    await _delete_ids(db, DataModelKey, mid, x.get("keys", []))
    await _delete_ids(db, DataModelAttribute, mid, x.get("attributes", []))
    await _delete_ids(db, DataModelEntity, mid, x.get("entities", []))
    await _delete_ids(db, DataModelGroup, mid, x.get("groups", []))
    return d.counts()


async def ids_in_use(db: AsyncSession, ids: Iterable[str]) -> set[str]:
    """Which of ``ids`` already name a semantic object in *any* model."""
    wanted = [_u(i) for i in ids]
    found: set[str] = set()
    if not wanted:
        return found
    for model in (
        DataModelEntity,
        DataModelAttribute,
        DataModelKey,
        DataModelRelationship,
        DataModelTrace,
        DataModelContextRef,
        DataModelGroup,
        DataModelEntityLink,
    ):
        for (oid,) in await db.execute(select(model.id).where(model.id.in_(wanted))):
            found.add(str(oid))
    return found
