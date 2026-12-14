"""Sanitized OpenMetadata 2.1.x payloads for the catalog tests.

Every name here is invented; the shapes follow what Gate 0 measured on a real
source (column ``constraint`` values, ``tableConstraints`` with
``referredColumns`` as column FQNs, missing ``ordinalPosition`` on some
tables, ``dataLength=1`` on bigint, UNIQUE overwriting NOT NULL).

The ``reviews`` table mirrors the Gate 0 smoke sample: 9 foreign keys to 4
distinct tables — 6 to ``people``, 1 self-reference, 1 to ``projects``, 1 to
``teams``.
"""

from __future__ import annotations

import uuid
from typing import Any

SERVICE = {"id": "11111111-1111-4111-8111-111111111111", "fqn": "demo_svc"}
DATABASE = {"id": "22222222-2222-4222-8222-222222222222", "fqn": "demo_svc.demo_db"}
SCHEMA = {"id": "33333333-3333-4333-8333-333333333333", "fqn": "demo_svc.demo_db.app"}
OTHER_SCHEMA = {"id": "44444444-4444-4444-8444-444444444444", "fqn": "demo_svc.demo_db.vault"}


def tid(name: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"fixture-table:{name}"))


def ref(obj: dict[str, str], kind: str) -> dict[str, Any]:
    return {
        "id": obj["id"],
        "type": kind,
        "fullyQualifiedName": obj["fqn"],
        "name": obj["fqn"].split(".")[-1],
    }


def col(
    name: str,
    data_type: str,
    display: str,
    constraint: str | None,
    ordinal: int | None,
    *,
    length: int | None = None,
    **extra: Any,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "name": name,
        "dataType": data_type,
        "dataTypeDisplay": display,
        "fullyQualifiedName": f"x.{name}",
        "tags": [],
        "children": [],
        **extra,
    }
    if constraint is not None:
        out["constraint"] = constraint
    if ordinal is not None:
        out["ordinalPosition"] = ordinal
    if length is not None:
        out["dataLength"] = length
    return out


def fk(columns: list[str], parent_fqn: str, parent_cols: list[str], rel: str = "MANY_TO_ONE"):
    return {
        "constraintType": "FOREIGN_KEY",
        "columns": columns,
        "referredColumns": [f"{parent_fqn}.{c}" for c in parent_cols],
        "relationshipType": rel,
    }


def table(
    name: str,
    columns: list[dict[str, Any]],
    constraints: list[dict[str, Any]] | None,
    *,
    schema: dict[str, str] = SCHEMA,
    version: float = 0.2,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": tid(name),
        "name": name,
        "fullyQualifiedName": f"{schema['fqn']}.{name}",
        "tableType": "Regular",
        "columns": columns,
        "databaseSchema": ref(schema, "databaseSchema"),
        "database": ref(DATABASE, "database"),
        "service": ref(SERVICE, "databaseService"),
        "serviceType": "Postgres",
        "version": version,
        "updatedAt": 1797000000000,
        "deleted": False,
    }
    if constraints is not None:
        out["tableConstraints"] = constraints
    return out


APP = SCHEMA["fqn"]
PEOPLE_FKS = ["created_by", "updated_by", "owner_id", "reviewer_id", "approver_id", "closed_by"]


def reviews() -> dict[str, Any]:
    cols = [
        col("id", "BIGINT", "bigint", "PRIMARY_KEY", 1, length=1),
        col("title", "VARCHAR", "character varying(200)", "NOT_NULL", 2, length=200),
        col("ref_code", "VARCHAR", "character varying(40)", "UNIQUE", 3, length=40),
        col("score", "NUMERIC", "numeric(5,2)", "NULL", 4, precision=5, scale=2),
        col("payload", "JSON", "jsonb", "NULL", 5),
        col("parent_review_id", "BIGINT", "bigint", "NULL", 6, length=1),
        col("project_id", "BIGINT", "bigint", "NOT_NULL", 7, length=1),
        col("team_id", "BIGINT", "bigint", "UNIQUE", 8, length=1),
    ]
    for i, name in enumerate(PEOPLE_FKS):
        cols.append(col(name, "BIGINT", "bigint", "NOT_NULL" if i < 2 else "NULL", 9 + i, length=1))
    constraints = [fk([c], f"{APP}.people", ["id"]) for c in PEOPLE_FKS]
    constraints += [
        fk(["parent_review_id"], f"{APP}.reviews", ["id"]),
        fk(["project_id"], f"{APP}.projects", ["id"]),
        fk(["team_id"], f"{APP}.teams", ["id"], rel="ONE_TO_ONE"),
    ]
    return table("reviews", cols, constraints)


def people() -> dict[str, Any]:
    # Version 0.1 and no ordinalPosition: as 45 real tables were.
    return table(
        "people",
        [
            col("id", "BIGINT", "bigint", "PRIMARY_KEY", None, length=1),
            col("email", "VARCHAR", "character varying(320)", "UNIQUE", None, length=320),
            col("team_id", "BIGINT", "bigint", "NULL", None, length=1),
        ],
        None,
        version=0.1,
    )


def projects() -> dict[str, Any]:
    return table(
        "projects",
        [
            col("id", "BIGINT", "bigint", "PRIMARY_KEY", 1, length=1),
            col("vault_id", "BIGINT", "bigint", "NULL", 2, length=1),
            col("geo", "GEOGRAPHY", "geography(Point,4326)", "NULL", 3),
        ],
        # A foreign key into a schema that is NOT in scope.
        [fk(["vault_id"], f"{OTHER_SCHEMA['fqn']}.secret_ledger", ["id"])],
    )


def teams() -> dict[str, Any]:
    return table(
        "teams",
        [
            col("id", "BIGINT", "bigint", "PRIMARY_KEY", 1, length=1),
            col("lead_id", "BIGINT", "bigint", "NULL", 2, length=1),
        ],
        [fk(["lead_id"], f"{APP}.people", ["id"])],
    )


def orders() -> dict[str, Any]:
    # Synthetic composite keys: live composite order is never claimed verified.
    return table(
        "orders",
        [
            col("region", "CHAR", "character(2)", None, 1, length=2),
            col("number", "INT", "integer", None, 2),
        ],
        [{"constraintType": "PRIMARY_KEY", "columns": ["number", "region"]}],
    )


def order_lines() -> dict[str, Any]:
    return table(
        "order_lines",
        [
            col("region", "CHAR", "character(2)", "NOT_NULL", 1, length=2),
            col("number", "INT", "integer", "NOT_NULL", 2),
            col("line", "INT", "integer", None, 3),
        ],
        [
            {"constraintType": "PRIMARY_KEY", "columns": ["region", "number", "line"]},
            fk(["region", "number"], f"{APP}.orders", ["region", "number"]),
        ],
    )


def app_tables() -> list[dict[str, Any]]:
    return [people(), projects(), reviews(), teams(), orders(), order_lines()]


def scope() -> dict[str, Any]:
    return {
        "schemas": [
            {
                "id": SCHEMA["id"],
                "fqn": SCHEMA["fqn"],
                "database_id": DATABASE["id"],
                "database_fqn": DATABASE["fqn"],
                "service_id": SERVICE["id"],
                "service_fqn": SERVICE["fqn"],
            }
        ]
    }


class FakeOpenMetadata:
    """A tiny in-memory OpenMetadata answering the GETs the client makes.

    Records every request (method, path, query, headers) so tests can prove
    what was — and was not — asked of the source.
    """

    def __init__(self, tables: list[dict[str, Any]] | None = None, page_size: int = 2) -> None:
        import httpx

        self.tables = tables if tables is not None else app_tables()
        self.page_size = page_size
        self.requests: list[httpx.Request] = []
        self.status_override: dict[str, int] = {}
        self.lineage: dict[str, Any] = {}
        self.transport = httpx.MockTransport(self._handle)

    def paths(self) -> list[str]:
        return [r.url.path for r in self.requests]

    def _handle(self, request):
        import json

        import httpx

        self.requests.append(request)
        path = request.url.path
        if path in self.status_override:
            return httpx.Response(self.status_override[path], json={"code": 1, "message": "x"})
        if request.method != "GET":
            return httpx.Response(405)
        p = path.removeprefix("/api/v1")
        q = request.url.params
        if p == "/system/version":
            return httpx.Response(200, json={"version": "2.1.1"})
        if p == "/tables":
            schema = q.get("databaseSchema")
            rows = [t for t in self.tables if t["databaseSchema"]["fullyQualifiedName"] == schema]
            rows.sort(key=lambda t: t["name"])
            start = int(q.get("after") or 0)
            page = rows[start : start + self.page_size]
            paging: dict[str, Any] = {"total": len(rows)}
            if start + self.page_size < len(rows):
                paging["after"] = str(start + self.page_size)
            return httpx.Response(200, json={"data": page, "paging": paging})
        if p.startswith("/databaseSchemas/"):
            sid = p.rsplit("/", 1)[1]
            for s in (SCHEMA, OTHER_SCHEMA):
                if s["id"] == sid:
                    return httpx.Response(
                        200,
                        json={
                            **ref(s, "databaseSchema"),
                            "database": ref(DATABASE, "database"),
                            "service": ref(SERVICE, "databaseService"),
                        },
                    )
            return httpx.Response(404, json={"code": 404, "message": "nf"})
        if p == "/databases":
            return httpx.Response(
                200,
                json={
                    "data": [{**ref(DATABASE, "database"), "service": ref(SERVICE, "x")}],
                    "paging": {"total": 1},
                },
            )
        if p == "/databaseSchemas":
            return httpx.Response(
                200,
                json={
                    "data": [ref(SCHEMA, "databaseSchema"), ref(OTHER_SCHEMA, "databaseSchema")],
                    "paging": {"total": 2},
                },
            )
        if p.startswith("/lineage/table/"):
            return httpx.Response(
                200,
                content=json.dumps(
                    self.lineage
                    or {"entity": {}, "nodes": [], "upstreamEdges": [], "downstreamEdges": []}
                ),
            )
        return httpx.Response(404, json={"code": 404, "message": "nf"})
