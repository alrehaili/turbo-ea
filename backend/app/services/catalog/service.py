"""Catalog orchestration: every read the routes make, bounded and scoped.

Callers pass a ``ConnectionSnapshot`` taken from the row before the database
session is released, so no session is held across an upstream call
(``.claude/rules/db-sessions-events-audit.md``).

Scope rules (Gate 0 review §R.1): a user only ever names a scoped schema and
tables the server itself listed inside it; a client-supplied id that is not
in that listing is refused and never sent upstream. Parents outside the scope
are counted, never named.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote

from app.services.catalog import cursor as cursors
from app.services.catalog import errors, projection
from app.services.catalog import fqn as fqns
from app.services.catalog.errors import CatalogError
from app.services.catalog.normalized import PhysicalTable
from app.services.catalog.openmetadata.adapter import MalformedTableError, adapt_table
from app.services.catalog.openmetadata.client import Budget, OpenMetadataClient
from app.services.catalog.scope import (
    ScopedSchema,
    require_schema,
    schema_for_table_fqn,
    schemas_of,
    table_in_schema,
)

PAGE_SIZE = 100
TABLE_FIELDS = "columns,tableConstraints"
MAX_SCHEMA_TABLES = 4000
MAX_LIST_LIMIT = 200


@dataclass(frozen=True)
class ConnectionSnapshot:
    id: str
    name: str
    provider: str
    base_url: str
    token: str
    timeout_seconds: int
    max_tables: int
    scope: dict[str, Any]


def _client(conn: ConnectionSnapshot, budget: Budget | None = None) -> OpenMetadataClient:
    if not conn.token:
        raise CatalogError(errors.NOT_CONFIGURED, 409, "The connection has no credential.")
    return OpenMetadataClient(conn.base_url, conn.token, conn.timeout_seconds, budget)


def source_link(conn: ConnectionSnapshot, table_fqn: str) -> str:
    """A link into the catalog UI, built only from the configured origin."""
    return f"{conn.base_url.rstrip('/')}/table/{quote(table_fqn, safe='')}"


def withhold_source_links(body: dict[str, Any], *, may_open: bool) -> dict[str, Any]:
    """Blank every "Open in the catalog" link unless the reader may manage catalogs.

    The link carries the catalog server's address, which the connection list
    keeps from viewers; only ``catalog.manage`` holders get it (owner's
    decision, 14 Dec 2026). Covers a graph's tables and a lineage response.
    """
    if may_open:
        return body
    if "source_link" in body:
        body["source_link"] = None
    for table in body.get("tables", []):
        table["source_link"] = None
    return body


@dataclass
class Membership:
    tables: list[PhysicalTable]
    malformed: int
    rejected: int  # rows the source returned that failed the scope check


async def _list_schema(client: OpenMetadataClient, schema: ScopedSchema) -> Membership:
    """Every table the source lists in ``schema``, each checked against the scope."""
    tables: list[PhysicalTable] = []
    malformed = rejected = 0
    after: str | None = None
    seen_cursors: set[str] = set()
    while True:
        params: dict[str, Any] = {
            "databaseSchema": schema.fqn,
            "fields": TABLE_FIELDS,
            "limit": PAGE_SIZE,
            "include": "non-deleted",
        }
        if after:
            params["after"] = after
        page = await client.get("/tables", params)
        rows = page.get("data") if isinstance(page, dict) else None
        if not isinstance(rows, list):
            raise CatalogError(errors.MALFORMED, 502, "The catalog table list was malformed.")
        for raw in rows:
            try:
                table = adapt_table(raw)
            except MalformedTableError:
                malformed += 1
                continue
            if table_in_schema(table, schema):
                tables.append(table)
            else:
                rejected += 1
        if len(tables) > MAX_SCHEMA_TABLES:
            raise CatalogError(
                errors.LIMIT_EXCEEDED, 413, "This schema has more tables than the explorer reads."
            )
        paging = page.get("paging") if isinstance(page, dict) else None
        after = paging.get("after") if isinstance(paging, dict) else None
        if not after:
            break
        if after in seen_cursors:
            raise CatalogError(errors.MALFORMED, 502, "The catalog repeated a paging cursor.")
        seen_cursors.add(after)
    by_id: dict[str, PhysicalTable] = {}
    for t in tables:
        by_id.setdefault(t.source_id, t)  # a page overlap never duplicates a table
    return Membership(sorted(by_id.values(), key=lambda t: t.name), malformed, rejected)


def _row(t: PhysicalTable) -> dict[str, Any]:
    return {
        "id": t.source_id,
        "name": t.name,
        "fqn": t.fqn,
        "table_type": t.table_type,
        "column_count": len(t.columns),
        "foreign_key_count": len(t.foreign_keys),
        "constraints_reported": t.constraints_reported,
        "catalog_version": t.version,
        "catalog_updated_at": t.updated_at,
    }


async def list_tables(
    conn: ConnectionSnapshot, schema_id: str, q: str, cursor: str | None, limit: int
) -> dict[str, Any]:
    schema = require_schema(conn.scope, schema_id)
    q = (q or "").strip()
    offset = cursors.verify(cursor, conn.id, schema_id, q) if cursor else 0
    limit = max(1, min(limit, MAX_LIST_LIMIT))
    membership = await _list_schema(_client(conn), schema)
    needle = q.casefold()
    rows = [t for t in membership.tables if not needle or needle in t.name.casefold()]
    page = rows[offset : offset + limit]
    nxt = offset + limit
    return {
        "schema": {"id": schema.id, "fqn": schema.fqn},
        "total": len(rows),
        # Every table in the schema, whatever the search: "3 of 129".
        "schema_total": len(membership.tables),
        "items": [_row(t) for t in page],
        "next_cursor": cursors.sign(conn.id, schema_id, nxt, q) if nxt < len(rows) else None,
        "malformed": membership.malformed,
        "fetched_at": datetime.now(UTC).isoformat(),
    }


async def build_graph(
    conn: ConnectionSnapshot,
    schema_id: str,
    table_ids: list[str],
    closure: projection.Closure,
    max_tables: int,
) -> dict[str, Any]:
    schemas = schemas_of(conn.scope)
    schema = require_schema(conn.scope, schema_id)
    if not table_ids:
        raise CatalogError(errors.BAD_REQUEST, 422, "Select at least one table.")
    if len(set(table_ids)) != len(table_ids):
        raise CatalogError(errors.BAD_REQUEST, 422, "A table is selected twice.")
    if len(table_ids) > max_tables:
        raise CatalogError(
            errors.LIMIT_EXCEEDED, 413, f"Select at most {max_tables} tables at a time."
        )
    started = time.monotonic()
    budget = Budget()
    client = _client(conn, budget)
    listed: dict[str, Membership] = {schema.id: await _list_schema(client, schema)}
    by_source = {t.source_id: t for t in listed[schema.id].tables}
    unknown = [i for i in table_ids if i not in by_source]
    if unknown:
        # Not in the scoped listing: refused, and never looked up upstream.
        raise CatalogError(
            errors.SCOPE_DENIED,
            403,
            f"{len(unknown)} selected table(s) are not in this schema's scope any more.",
        )
    selected = [by_source[i] for i in table_ids]

    index: dict[str, PhysicalTable] = {t.fqn: t for t in listed[schema.id].tables}
    # A parent in another scoped schema needs that schema listed too (bounded
    # by the budget); with closure, parents of parents as well.
    pending = list(selected)
    visited: set[str] = set()
    while pending and len(visited) <= max_tables:
        t = pending.pop()
        if t.fqn in visited:
            continue
        visited.add(t.fqn)
        for fk in t.foreign_keys:
            other = schema_for_table_fqn(fk.parent_fqn, schemas)
            if other is not None and other.id not in listed:
                listed[other.id] = await _list_schema(client, other)
                for p in listed[other.id].tables:
                    index.setdefault(p.fqn, p)
            parent = index.get(fk.parent_fqn)
            if closure == "parents" and parent is not None and parent.fqn not in visited:
                pending.append(parent)
    graph = projection.project(
        connection_id=conn.id,
        selected=selected,
        index=index,
        in_scope_fqn=lambda f: schema_for_table_fqn(f, schemas) is not None,
        closure=closure,
        limits=projection.Limits(max_tables=max_tables),
        source_link=lambda t: source_link(conn, t.fqn),
    )
    graph["connection"] = {"id": conn.id, "name": conn.name, "provider": conn.provider}
    graph["schema"] = {"id": schema.id, "fqn": schema.fqn}
    graph["closure"] = closure
    graph["fetched_at"] = datetime.now(UTC).isoformat()
    graph["upstream"] = {
        "calls": budget.calls,
        "seconds": round(time.monotonic() - started, 3),
        "malformed_tables": sum(m.malformed for m in listed.values()),
    }
    graph["limits"] = {"max_tables": max_tables}
    return graph


async def lineage_status(conn: ConnectionSnapshot, schema_id: str, table_id: str) -> dict[str, Any]:
    """What the source records as lineage for one scoped table — filtered, never invented."""
    schemas = schemas_of(conn.scope)
    schema = require_schema(conn.scope, schema_id)
    client = _client(conn)
    membership = await _list_schema(client, schema)
    table = next((t for t in membership.tables if t.source_id == table_id), None)
    if table is None:
        raise CatalogError(errors.SCOPE_DENIED, 403, "That table is not in this schema's scope.")
    link = source_link(conn, table.fqn)
    try:
        data = await client.get(
            f"/lineage/table/{quote(table.source_id, safe='')}",
            {"upstreamDepth": 1, "downstreamDepth": 1},
        )
    except CatalogError as exc:
        return {
            "state": "unavailable",
            "reason": exc.code,
            "upstream": [],
            "downstream": [],
            "filtered": False,
            "filtered_out": 0,
            "source_link": link,
        }
    nodes = data.get("nodes") if isinstance(data, dict) else None
    ups = data.get("upstreamEdges") if isinstance(data, dict) else None
    downs = data.get("downstreamEdges") if isinstance(data, dict) else None
    if not (isinstance(nodes, list) and isinstance(ups, list) and isinstance(downs, list)):
        return {
            "state": "unavailable",
            "reason": errors.MALFORMED,
            "upstream": [],
            "downstream": [],
            "filtered": False,
            "filtered_out": 0,
            "source_link": link,
        }
    known = {t.fqn: t.source_id for t in membership.tables}
    visible: dict[str, dict[str, str]] = {}
    for n in nodes:
        if not isinstance(n, dict):
            continue
        nfqn, nid = n.get("fullyQualifiedName"), n.get("id")
        if n.get("type") != "table" or not isinstance(nfqn, str) or not isinstance(nid, str):
            continue
        if schema_for_table_fqn(nfqn, schemas) is None:
            continue
        if nfqn in known and known[nfqn] != nid:
            continue  # id and name disagree: not trusted
        visible[nid] = {"name": fqns.last(nfqn), "fqn": nfqn}

    def side(edges: list[Any], key: str) -> tuple[list[dict[str, str]], int]:
        out, hidden = [], 0
        for e in edges:
            other = e.get(key) if isinstance(e, dict) else None
            if isinstance(other, dict):
                other = other.get("id")
            if other in visible:
                out.append(visible[other])
            else:
                hidden += 1
        return out, hidden

    upstream, hidden_up = side(ups, "fromEntity")
    downstream, hidden_down = side(downs, "toEntity")
    hidden = hidden_up + hidden_down
    total = len(ups) + len(downs)
    return {
        "state": "no_recorded_edges" if total == 0 else "edges",
        "upstream": upstream,
        "downstream": downstream,
        "filtered": hidden > 0,
        "filtered_out": hidden,
        "source_link": link,
    }


async def test_connection(conn: ConnectionSnapshot) -> dict[str, Any]:
    """``GET /system/version`` and, with a scope, one scoped schema read. Nothing else."""
    client = _client(conn, Budget(max_calls=3, wall_seconds=float(conn.timeout_seconds) + 5))
    version = await client.get("/system/version")
    api_version = version.get("version") if isinstance(version, dict) else None
    scope_ok: bool | None = None
    schemas = schemas_of(conn.scope)
    if schemas:
        first = schemas[0]
        data = await client.get(f"/databaseSchemas/{quote(first.id, safe='')}")
        scope_ok = isinstance(data, dict) and data.get("fullyQualifiedName") == first.fqn
    return {
        "api_version": api_version if isinstance(api_version, str) else None,
        "scope_ok": scope_ok,
    }


def _ref(obj: Any) -> tuple[str, str] | None:
    if isinstance(obj, dict) and isinstance(obj.get("id"), str):
        f = obj.get("fullyQualifiedName")
        if isinstance(f, str):
            return obj["id"], f
    return None


async def discover(conn: ConnectionSnapshot) -> list[dict[str, Any]]:
    """Databases and their schemas, for an administrator choosing the scope.

    Reads entity references only (``/databases``, ``/databaseSchemas``); never
    a service's connection configuration.
    """
    client = _client(conn, Budget(max_calls=40))
    out: list[dict[str, Any]] = []
    after: str | None = None
    while True:
        params: dict[str, Any] = {"limit": PAGE_SIZE}
        if after:
            params["after"] = after
        page = await client.get("/databases", params)
        for db in (page.get("data") or []) if isinstance(page, dict) else []:
            db_ref, svc_ref = _ref(db), _ref(db.get("service") if isinstance(db, dict) else None)
            if db_ref is None or svc_ref is None:
                continue
            schemas_page = await client.get(
                "/databaseSchemas", {"database": db_ref[1], "limit": PAGE_SIZE}
            )
            schemas = []
            for s in (schemas_page.get("data") or []) if isinstance(schemas_page, dict) else []:
                ref = _ref(s)
                if ref and fqns.is_within(ref[1], db_ref[1]):
                    schemas.append({"id": ref[0], "fqn": ref[1], "name": fqns.last(ref[1])})
            out.append(
                {
                    "database": {"id": db_ref[0], "fqn": db_ref[1], "name": fqns.last(db_ref[1])},
                    "service": {"id": svc_ref[0], "fqn": svc_ref[1]},
                    "schemas": sorted(schemas, key=lambda s: s["fqn"]),
                }
            )
        paging = page.get("paging") if isinstance(page, dict) else None
        after = paging.get("after") if isinstance(paging, dict) else None
        if not after:
            return out


async def resolve_scope(conn: ConnectionSnapshot, schema_ids: list[str]) -> list[ScopedSchema]:
    """Each chosen schema read back from the source, so the stored scope is real."""
    client = _client(conn, Budget(max_calls=len(schema_ids) + 2))
    out: list[ScopedSchema] = []
    for sid in schema_ids:
        data = await client.get(f"/databaseSchemas/{quote(sid, safe='')}")
        me = _ref(data)
        db = _ref(data.get("database") if isinstance(data, dict) else None)
        svc = _ref(data.get("service") if isinstance(data, dict) else None)
        if not (me and db and svc) or me[0] != sid or not fqns.is_within(me[1], db[1]):
            raise CatalogError(errors.MALFORMED, 502, "The catalog schema answer was malformed.")
        out.append(ScopedSchema(me[0], me[1], db[0], db[1], svc[0], svc[1]))
    return out
