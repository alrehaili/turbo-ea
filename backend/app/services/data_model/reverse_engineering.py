"""Catalog graph -> a physical draft data model (NDMO Package C).

``build_state`` is pure: it turns the explorer's projection (the same body
``GET /catalog/connections/{id}/graph`` returns) into a ``ModelState`` and a
report of what was carried over and what stays unknown. Nothing is guessed:

* a column whose nullability the catalog did not report keeps
  ``nullable_known=False`` (``nullable`` is then only a placeholder);
* a foreign key whose parent optionality is unknown keeps
  ``parent_min_known=False`` — never read as optional;
* a native type with no logical equivalent is kept with logical type
  ``unmapped``;
* a foreign key whose referenced columns match no key the catalog reported on
  the parent is kept as a relationship with no column mapping, its columns in
  ``source_ref``, and counted — never attached to an invented key.

``preview`` writes nothing. ``apply`` re-reads the catalog, refuses when the
content changed since the preview (409 ``PREVIEW_STALE``), and creates the
model, its rows, its Main view and the observation in the caller's
transaction. A repeated ``Idempotency-Key`` from the same person returns the
model the first request created.
"""

from __future__ import annotations

import math
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, TypeGuard

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.data_model import DataModel, DataModelObservation, DataModelView
from app.models.user import User
from app.services.data_model import semantic, store
from app.services.data_model.semantic import (
    UNMAPPED_TYPE,
    Attribute,
    Entity,
    FkPair,
    Key,
    ModelState,
    Relationship,
)
from app.services.data_model.service import ServiceError, create_model

# What a column's native type is called when the catalog reported neither a
# display type nor a data type: a visible placeholder, never a real type.
NATIVE_TYPE_NOT_REPORTED = "NOT REPORTED"
GRID_COLUMNS = 8
_KEY_KIND = {"primary": "primary", "unique": "alternate"}
# Preview ids only: the real model's ids derive from its own id.
_PREVIEW_MODEL = uuid.UUID("00000000-0000-0000-0000-000000000000")


def derived_id(model_id: uuid.UUID, kind: str, source_id: str) -> str:
    """A stable id per model: the same catalog object gives the same row id."""
    return str(uuid.uuid5(model_id, f"{kind}|{source_id}"))


def _compact(values: dict[str, Any]) -> dict[str, Any] | None:
    out = {k: v for k, v in values.items() if v is not None}
    return out or None


@dataclass(frozen=True)
class _Mapper:
    model_id: uuid.UUID

    def id(self, kind: str, source_id: str) -> str:
        return derived_id(self.model_id, kind, source_id)


def _attribute(m: _Mapper, entity_id: str, ordinal: int, c: dict[str, Any]) -> Attribute:
    reported = c.get("native_type") or c.get("data_type")
    native = reported or NATIVE_TYPE_NOT_REPORTED
    hint = c.get("logical_hint")
    logical = hint if hint in semantic.LOGICAL_TYPES else UNMAPPED_TYPE
    nullable = c.get("nullable")
    physical = _compact(
        {
            "data_type": c.get("data_type"),
            "length": c.get("length"),
            "precision": c.get("precision"),
            "scale": c.get("scale"),
            "ordinal_basis": c.get("ordinal_basis"),
            "nullable_basis": c.get("nullable_basis"),
            "native_type_reported": None if reported else False,
        }
    )
    return Attribute(
        id=m.id("column", c["id"]),
        entity_id=entity_id,
        name=str(c["name"]),
        logical_type=logical,
        # Unknown: the placeholder says "nullable", the flag says nobody knows.
        nullable=True if nullable is None else bool(nullable),
        ordinal=ordinal,
        native_type=native,
        nullable_known=nullable is not None,
        physical=physical,
    )


def _key_name(table: str, kind: str, columns: list[str]) -> str:
    if kind == "primary":
        return f"{table}_pkey"
    return f"{table}_{'_'.join(columns)}_key"


def build_state(graph: dict[str, Any], model_id: uuid.UUID) -> tuple[ModelState, dict[str, int]]:
    """The physical model for ``graph`` and the counts the preview shows."""
    m = _Mapper(model_id)
    state = ModelState(kind="physical")
    report = {
        "tables": 0,
        "selected": 0,
        "closure": 0,
        "boundary": 0,
        "columns": 0,
        "primary_keys": 0,
        "alternate_keys": 0,
        "relationships": 0,
        "relationships_without_key": 0,
        "nullability_unknown": 0,
        "optionality_unknown": 0,
        "key_order_unverified": 0,
        "types_unmapped": 0,
    }
    column_names: dict[str, str] = {}  # projection column id -> name
    entity_of_table: dict[str, str] = {}
    for t in graph.get("tables", []):
        eid = m.id("table", t["id"])
        entity_of_table[t["id"]] = eid
        role = t.get("role", "selected")
        report["tables"] += 1
        report[role] = report.get(role, 0) + 1
        state.entities[eid] = Entity(
            id=eid,
            name=str(t["name"]),
            namespace=t.get("namespace"),
            source_ref=_compact(
                {
                    "fqn": t.get("fqn"),
                    "source_id": t.get("source_id"),
                    "role": role,
                    "boundary": True if role == "boundary" else None,
                    "table_type": t.get("table_type"),
                    "catalog_version": t.get("catalog_version"),
                }
            ),
        )
        cols = sorted(t.get("columns", []), key=lambda c: (c.get("ordinal") or 0, c["name"]))
        for i, c in enumerate(cols):
            attr = _attribute(m, eid, i, c)
            state.attributes[attr.id] = attr
            column_names[c["id"]] = attr.name
            if role != "boundary":
                report["columns"] += 1
                report["nullability_unknown"] += not attr.nullable_known
                report["types_unmapped"] += attr.logical_type == UNMAPPED_TYPE
        for k in t.get("keys", []):
            kind = _KEY_KIND.get(k.get("kind", ""))
            members = tuple(m.id("column", c) for c in k.get("column_ids", []))
            if kind is None or not members or any(a not in state.attributes for a in members):
                continue
            key = Key(
                id=m.id("key", k["id"]),
                entity_id=eid,
                kind=kind,
                name=_key_name(t["name"], kind, [column_names.get(c, "") for c in k["column_ids"]]),
                members=members,
                order_verified=bool(k.get("order_verified", True)),
                # The catalog reports no constraint names: this one is made up here.
                source_ref={"name_generated": True},
            )
            state.keys[key.id] = key
            if role != "boundary":
                report[f"{kind}_keys"] += 1
                report["key_order_unverified"] += not key.order_verified

    for r in graph.get("relationships", []):
        child = entity_of_table.get(r["child_table_id"])
        parent = entity_of_table.get(r["parent_table_id"])
        if child is None or parent is None:
            continue
        rel = _relationship(m, state, r, child, parent)
        state.relationships[rel.id] = rel
        report["relationships"] += 1
        report["relationships_without_key"] += rel.referenced_key_id is None
        report["optionality_unknown"] += not rel.parent_min_known
    return state, report


def _relationship(
    m: _Mapper, state: ModelState, r: dict[str, Any], child: str, parent: str
) -> Relationship:
    child_attrs = [m.id("column", c) for c in r.get("child_column_ids", [])]
    parent_attrs = [m.id("column", c) for c in r.get("parent_column_ids", [])]
    pairs = dict(zip(parent_attrs, child_attrs, strict=False))
    key = None
    if len(pairs) == len(child_attrs) == len(parent_attrs) and all(
        a in state.attributes for a in child_attrs + parent_attrs
    ):
        wanted = set(parent_attrs)
        key = next(
            (k for k in state.keys.values() if k.entity_id == parent and set(k.members) == wanted),
            None,
        )
    optionality = r.get("parent_optionality")
    child_cols = list(r.get("child_columns", []))
    return Relationship(
        id=m.id("fk", r["id"]),
        name=f"{state.entities[child].name}_{'_'.join(child_cols)}_fkey",
        parent_entity_id=parent,
        child_entity_id=child,
        parent_min=0 if optionality == "optional" else 1,
        parent_max=1,
        child_min=0,
        child_max=1 if r.get("child_max") == "one" else None,
        identifying=False,
        referenced_key_id=key.id if key else None,
        fk_name=None,
        # In the key's column order, each child column with its own parent column.
        fk=tuple(FkPair(pairs[p], p) for p in key.members) if key else (),
        parent_min_known=optionality in ("optional", "mandatory"),
        source_ref=_compact(
            {
                "catalog_fk_id": r["id"],
                "relationship_type": r.get("relationship_type"),
                "child_max_basis": r.get("child_max_basis"),
                "child_columns": None if key else child_cols,
                "parent_columns": None if key else list(r.get("parent_columns", [])),
                "parent_key_reported": False if key is None else None,
            }
        ),
    )


def layout_elements(
    model_id: uuid.UUID, graph: dict[str, Any], layout: dict[str, Any] | None
) -> dict[str, dict]:
    """Main-view positions, keyed by entity id: the explorer's own layout
    (keyed by its table id) where it sent a finite one, else a grid."""
    out: dict[str, dict] = {}
    for i, t in enumerate(graph.get("tables", [])):
        pos = (layout or {}).get(t["id"])
        x, y = (pos.get("x"), pos.get("y")) if isinstance(pos, dict) else (None, None)
        if not (_finite(x) and _finite(y)):
            x, y = (i % GRID_COLUMNS) * 320.0, (i // GRID_COLUMNS) * 420.0
        out[derived_id(model_id, "table", t["id"])] = {
            "x": float(x),
            "y": float(y),
            "collapsed": False,
        }
    return out


def _finite(v: Any) -> TypeGuard[int | float]:
    return isinstance(v, int | float) and not isinstance(v, bool) and math.isfinite(v)


def snapshot_of(graph: dict[str, Any]) -> dict[str, Any]:
    """The observation's copy: metadata only, with no link to the catalog server."""
    tables = [{k: v for k, v in t.items() if k != "source_link"} for t in graph["tables"]]
    return {
        k: v
        for k, v in {**graph, "tables": tables}.items()
        if k not in ("source_link", "upstream", "limits")
    }


def preview(graph: dict[str, Any]) -> dict[str, Any]:
    """What applying ``graph`` would create; writes nothing."""
    state, report = build_state(graph, _PREVIEW_MODEL)
    findings = semantic.validate(state) + semantic.validate(state, for_publish=True)
    seen: set[tuple[str, tuple[str, ...]]] = set()
    unique = []
    for f in findings:
        if (f.code, f.object_ids) not in seen:
            seen.add((f.code, f.object_ids))
            unique.append(f)
    return {
        "content_hash": graph["content_hash"],
        "fetched_at": graph.get("fetched_at"),
        "counts": report,
        "source_findings": graph.get("findings", []),
        "unsupported": graph.get("unsupported", []),
        "blocking": [f.as_dict() for f in semantic.blocking(unique)],
        "advisories": [f.as_dict() for f in unique if f.severity != "error"],
    }


async def find_applied(db: AsyncSession, user: User, request_key: str) -> uuid.UUID | None:
    row = (
        await db.execute(
            select(DataModelObservation.model_id).where(
                DataModelObservation.created_by == user.id,
                DataModelObservation.request_key == request_key,
            )
        )
    ).first()
    return row.model_id if row else None


async def apply(
    db: AsyncSession,
    user: User,
    graph: dict[str, Any],
    *,
    expected_hash: str,
    name: str,
    description: str | None,
    request_key: str,
    layout: dict[str, Any] | None = None,
) -> tuple[DataModel, dict[str, int]]:
    """Create the physical draft from a fresh read of the catalog.

    Writes into ``db`` and leaves the commit to the caller.
    """
    if graph["content_hash"] != expected_hash:
        raise ServiceError(
            409,
            "PREVIEW_STALE",
            "The catalog changed since the preview; review the new preview first.",
        )
    model = await create_model(
        db,
        user,
        name=name,
        kind="physical",
        description=description,
        architecture_state="observed",
    )
    state, report = build_state(graph, model.id)
    errors = semantic.blocking(semantic.validate(state))
    if errors:
        raise ServiceError(
            422,
            "DM_VALIDATION_FAILED",
            "The catalog content does not make a valid model",
            findings=[f.as_dict() for f in errors],
        )
    await store.persist(db, model.id, ModelState(kind="physical"), state)
    view = (
        await db.execute(select(DataModelView).where(DataModelView.model_id == model.id))
    ).scalar_one()
    view.elements = layout_elements(model.id, graph, layout)
    snap = snapshot_of(graph)
    db.add(
        DataModelObservation(
            model_id=model.id,
            provider=graph["connection"]["provider"],
            connection_label=graph["connection"]["name"],
            scope={
                "connection_id": graph["connection"]["id"],
                "schema": graph.get("schema"),
                "closure": graph.get("closure"),
                "tables": [t["source_id"] for t in graph["tables"] if t["role"] == "selected"],
            },
            fetched_at=datetime.fromisoformat(graph["fetched_at"]),
            source_versions={
                t["fqn"]: t.get("catalog_version") for t in graph["tables"] if t.get("fqn")
            },
            content_hash=graph["content_hash"],
            snapshot=snap,
            findings=graph.get("findings", []),
            unsupported=graph.get("unsupported", []),
            request_key=request_key,
            created_by=user.id,
        )
    )
    await db.flush()
    return model, report
