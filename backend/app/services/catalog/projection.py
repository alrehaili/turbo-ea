"""Normalized tables -> the one graph contract the explorer renders.

The frontend adapts this to React Flow and lays it out; it maps nothing and
infers no cardinality. Everything a renderer needs to say "unknown" is here:
``nullable: null``, ``parent_optionality: "unknown"``, ``order_verified:
false``, ``type_mapped: false``.

Ids are deterministic (UUIDv5): a table from (connection, service, source id);
a column from (table id, name); a key from (table id, kind, ordered members);
a foreign key from (connection, child FQN, ordered child columns, parent FQN,
ordered parent columns). ``content_hash`` covers the projection, each
table's catalog version and change time, and nothing time-of-fetch.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from dataclasses import dataclass
from typing import Any, Callable, Literal

from app.services.catalog import errors
from app.services.catalog import fqn as fqns
from app.services.catalog.errors import CatalogError
from app.services.catalog.normalized import PhysicalForeignKey, PhysicalTable

_NS = uuid.UUID("6f1c2a5e-8f0b-4c55-9d36-2f3b8a1e7c40")

# A display hint only — never a source type, never editable.
_LOGICAL_HINT: dict[str, str] = {
    **dict.fromkeys(("TINYINT", "SMALLINT", "INT", "BIGINT", "LONG", "BYTEINT"), "integer"),
    **dict.fromkeys(("NUMERIC", "DECIMAL", "NUMBER", "DOUBLE", "FLOAT", "MONEY"), "decimal"),
    **dict.fromkeys(
        ("CHAR", "VARCHAR", "TEXT", "STRING", "MEDIUMTEXT", "NTEXT", "NCHAR", "NVARCHAR", "CLOB"),
        "text",
    ),
    "BOOLEAN": "boolean",
    "DATE": "date",
    **dict.fromkeys(("TIMESTAMP", "TIMESTAMPZ", "DATETIME"), "timestamp"),
    "UUID": "uuid",
    **dict.fromkeys(("BYTEA", "BINARY", "VARBINARY", "BLOB", "LONGBLOB", "BYTES"), "binary"),
}

# What OpenMetadata does not carry, so the explorer never shows it as absent.
UNSUPPORTED = (
    "column_defaults",
    "identity_columns",
    "check_constraints",
    "constraint_names",
    "referential_actions",
    "unique_indexes_without_constraint",
)

Closure = Literal["none", "parents"]


def _uid(*parts: str) -> str:
    return str(uuid.uuid5(_NS, "|".join(parts)))


@dataclass
class Limits:
    max_tables: int
    max_columns: int = 10_000
    max_edges: int = 5_000


@dataclass
class _Node:
    table: PhysicalTable
    role: Literal["selected", "closure", "boundary"]
    id: str
    only_columns: set[str] | None = None  # a boundary stub shows only referenced columns


def _parent_optionality(table: PhysicalTable, fk: PhysicalForeignKey) -> str:
    by_name = {c.name: c for c in table.columns}
    flags = [by_name[c].nullable for c in fk.child_columns]
    if any(f is True for f in flags):
        return "optional"
    if all(f is False for f in flags):
        return "mandatory"
    return "unknown"


def _child_max(table: PhysicalTable, fk: PhysicalForeignKey) -> tuple[str, str]:
    if fk.relationship_type == "ONE_TO_ONE":
        return "one", "source"
    if fk.relationship_type in ("MANY_TO_ONE", "MANY_TO_MANY"):
        return "many", "source"
    members = frozenset(fk.child_columns)
    if any(frozenset(k.columns) == members for k in table.keys):
        return "one", "key"
    return "many", "no_key_reported"


def _parent_key(parent: PhysicalTable, fk: PhysicalForeignKey) -> str:
    members = frozenset(fk.parent_columns)
    for k in parent.keys:
        if frozenset(k.columns) == members:
            return k.kind
    return "none_reported"


def project(
    *,
    connection_id: str,
    selected: list[PhysicalTable],
    index: dict[str, PhysicalTable],
    in_scope_fqn: Callable[[str], bool],
    closure: Closure,
    limits: Limits,
    source_link: Callable[[PhysicalTable], str | None],
) -> dict[str, Any]:
    """The graph for ``selected`` (+ closure), with boundary stubs and findings.

    ``index`` holds every in-scope table the server listed itself, by FQN.
    ``in_scope_fqn`` says whether a table FQN lies under a scoped schema; a
    parent outside the scope is counted, never named.
    """
    nodes: dict[str, _Node] = {}

    def table_id(t: PhysicalTable) -> str:
        return _uid("table", connection_id, t.service_id or "", t.source_id)

    for t in selected:
        nodes.setdefault(t.fqn, _Node(t, "selected", table_id(t)))

    if closure == "parents":
        frontier = list(selected)
        while frontier:
            nxt: list[PhysicalTable] = []
            for t in frontier:
                for fk in t.foreign_keys:
                    parent = index.get(fk.parent_fqn)
                    if parent is not None and parent.fqn not in nodes:
                        nodes[parent.fqn] = _Node(parent, "closure", table_id(parent))
                        nxt.append(parent)
            if len(nodes) > limits.max_tables:
                raise CatalogError(
                    errors.LIMIT_EXCEEDED,
                    413,
                    f"With their parent tables the selection has more than "
                    f"{limits.max_tables} tables; select fewer or turn off parents.",
                )
            frontier = nxt

    relationships: list[dict[str, Any]] = []
    out_of_scope: dict[str, int] = {}
    missing_parent: dict[str, int] = {}
    endpoint_unknown = 0
    for node in [n for n in nodes.values() if n.role != "boundary"]:
        t = node.table
        for fk in t.foreign_keys:
            parent_node = nodes.get(fk.parent_fqn)
            if parent_node is None:
                parent = index.get(fk.parent_fqn)
                if parent is not None:
                    parent_node = _Node(parent, "boundary", table_id(parent), set())
                    nodes[parent.fqn] = parent_node
                elif in_scope_fqn(fk.parent_fqn):
                    missing_parent[node.id] = missing_parent.get(node.id, 0) + 1
                    continue
                else:
                    out_of_scope[node.id] = out_of_scope.get(node.id, 0) + 1
                    continue
            if parent_node.only_columns is not None:
                parent_node.only_columns.update(fk.parent_columns)
            optionality = _parent_optionality(t, fk)
            if optionality == "unknown":
                endpoint_unknown += 1
            child_max, child_basis = _child_max(t, fk)
            fk_id = _uid(
                "fk",
                connection_id,
                t.fqn,
                ",".join(fk.child_columns),
                fk.parent_fqn,
                ",".join(fk.parent_columns),
            )
            relationships.append(
                {
                    "id": fk_id,
                    "child_table_id": node.id,
                    "parent_table_id": parent_node.id,
                    "child_column_ids": [_uid("column", node.id, c) for c in fk.child_columns],
                    "parent_column_ids": [
                        _uid("column", parent_node.id, c) for c in fk.parent_columns
                    ],
                    "child_columns": list(fk.child_columns),
                    "parent_columns": list(fk.parent_columns),
                    "self_reference": parent_node.id == node.id,
                    "parent_optionality": optionality,
                    "child_min": "zero",
                    "child_max": child_max,
                    "child_max_basis": child_basis,
                    "parent_key": _parent_key(parent_node.table, fk),
                    "relationship_type": fk.relationship_type,
                }
            )
            if len(relationships) > limits.max_edges:
                raise CatalogError(
                    errors.LIMIT_EXCEEDED, 413, "The selection has too many foreign keys to draw."
                )

    # Parallel edges between the same pair are drawn apart: number them.
    pairs: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for r in relationships:
        pairs.setdefault((r["child_table_id"], r["parent_table_id"]), []).append(r)
    for group in pairs.values():
        group.sort(key=lambda r: (r["child_columns"], r["parent_columns"]))
        for i, r in enumerate(group):
            r["parallel_index"], r["parallel_count"] = i, len(group)
    relationships.sort(key=lambda r: r["id"])

    fk_columns: dict[str, set[str]] = {}
    for n in nodes.values():
        fk_columns[n.id] = {c for fk in n.table.foreign_keys for c in fk.child_columns}

    tables: list[dict[str, Any]] = []
    counts = {
        "columns": 0,
        "nullability_unknown": 0,
        "ordinal_from_array": 0,
        "native_type_missing": 0,
        "type_unmapped": 0,
        "keys": 0,
        "key_order_unverified": 0,
    }
    tables_without_constraints: list[str] = []
    adapter_findings: dict[str, list[str]] = {}
    for n in sorted(nodes.values(), key=lambda n: (n.role != "selected", n.table.fqn)):
        t = n.table
        pk_members = {c for k in t.keys if k.kind == "primary" for c in k.columns}
        unique_members = {c for k in t.keys if k.kind == "unique" for c in k.columns}
        cols = [c for c in t.columns if n.only_columns is None or c.name in n.only_columns]
        col_out = []
        for c in cols:
            hint = _LOGICAL_HINT.get(c.data_type or "")
            col_out.append(
                {
                    "id": _uid("column", n.id, c.name),
                    "name": c.name,
                    "ordinal": c.ordinal,
                    "ordinal_basis": c.ordinal_basis,
                    "native_type": c.native_type,
                    "data_type": c.data_type,
                    "logical_hint": hint,
                    "type_mapped": hint is not None,
                    "length": c.length,
                    "precision": c.precision,
                    "scale": c.scale,
                    "nullable": c.nullable,
                    "nullable_basis": c.nullable_basis,
                    "primary_key": c.name in pk_members,
                    "unique": c.name in unique_members,
                    "foreign_key": c.name in fk_columns[n.id],
                }
            )
            if n.role != "boundary":
                counts["columns"] += 1
                counts["nullability_unknown"] += c.nullable is None
                counts["ordinal_from_array"] += c.ordinal_basis == "array_order"
                counts["native_type_missing"] += c.native_type is None
                counts["type_unmapped"] += hint is None
        keys_out = []
        for k in t.keys:
            if n.only_columns is not None and not set(k.columns) <= n.only_columns:
                continue
            keys_out.append(
                {
                    "id": _uid("key", n.id, k.kind, ",".join(k.columns)),
                    "kind": k.kind,
                    "column_ids": [_uid("column", n.id, c) for c in k.columns],
                    "order_verified": k.order_verified,
                }
            )
            if n.role != "boundary":
                counts["keys"] += 1
                counts["key_order_unverified"] += not k.order_verified
        if n.role != "boundary":
            if not t.constraints_reported:
                tables_without_constraints.append(n.id)
            for f in t.findings:
                adapter_findings.setdefault(f.code, []).append(n.id)
        tables.append(
            {
                "id": n.id,
                "role": n.role,
                "source_id": t.source_id,
                "fqn": t.fqn,
                "name": t.name,
                "namespace": fqns.parent(t.fqn),
                "table_type": t.table_type,
                "catalog_version": t.version,
                "catalog_updated_at": t.updated_at,
                "constraints_reported": t.constraints_reported,
                "columns": col_out,
                "column_count": len(t.columns),
                "keys": keys_out,
                "foreign_keys_out_of_scope": out_of_scope.get(n.id, 0),
                "foreign_keys_parent_missing": missing_parent.get(n.id, 0),
                "source_link": source_link(t),
            }
        )
    if counts["columns"] > limits.max_columns:
        raise CatalogError(
            errors.LIMIT_EXCEEDED, 413, "The selection has too many columns to draw."
        )

    findings: list[dict[str, Any]] = []

    def add(code: str, severity: str, count: int, of: int, ids: list[str] | None = None) -> None:
        if count:
            findings.append(
                {
                    "code": code,
                    "severity": severity,
                    "count": count,
                    "of": of,
                    "table_ids": ids or [],
                }
            )

    main = [t for t in tables if t["role"] != "boundary"]
    add("SRC_NULLABILITY_UNKNOWN", "warning", counts["nullability_unknown"], counts["columns"])
    add("SRC_ORDINAL_FROM_ARRAY", "info", counts["ordinal_from_array"], counts["columns"])
    add("SRC_NATIVE_TYPE_MISSING", "warning", counts["native_type_missing"], counts["columns"])
    add("SRC_TYPE_UNMAPPED", "info", counts["type_unmapped"], counts["columns"])
    add("SRC_KEY_ORDER_UNVERIFIED", "warning", counts["key_order_unverified"], counts["keys"])
    add(
        "SRC_CONSTRAINTS_NOT_REPORTED",
        "info",
        len(tables_without_constraints),
        len(main),
        tables_without_constraints,
    )
    add("SRC_FK_ENDPOINT_UNKNOWN", "warning", endpoint_unknown, len(relationships))
    total_fks = len(relationships) + sum(out_of_scope.values()) + sum(missing_parent.values())
    add("SRC_FK_OUT_OF_SCOPE", "info", sum(out_of_scope.values()), total_fks, sorted(out_of_scope))
    add(
        "SRC_FK_PARENT_MISSING",
        "warning",
        sum(missing_parent.values()),
        total_fks,
        sorted(missing_parent),
    )
    for code, ids in sorted(adapter_findings.items()):
        add(code, "warning", len(ids), len(main), sorted(set(ids)))

    body: dict[str, Any] = {
        "connection_id": connection_id,
        "tables": tables,
        "relationships": relationships,
        "findings": findings,
        "unsupported": list(UNSUPPORTED),
    }
    canonical = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    body["content_hash"] = hashlib.sha256(canonical.encode()).hexdigest()
    body["counts"] = {
        "selected": sum(1 for t in tables if t["role"] == "selected"),
        "closure": sum(1 for t in tables if t["role"] == "closure"),
        "boundary": sum(1 for t in tables if t["role"] == "boundary"),
        "relationships": len(relationships),
        "columns": counts["columns"],
    }
    return body
