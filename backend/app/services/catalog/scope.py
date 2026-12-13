"""The scope allowlist a connection stores, and the checks every answer passes.

A connection's ``scope`` is ``{"schemas": [{"id", "fqn", "database_id",
"database_fqn", "service_id", "service_fqn"}]}``, captured by an
administrator from the source itself. A table is in scope only when its
``databaseSchema.id`` is a scoped schema id **and** its FQN sits under that
schema's FQN — the id and the name must agree.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.services.catalog import errors
from app.services.catalog import fqn as fqns
from app.services.catalog.errors import CatalogError
from app.services.catalog.normalized import PhysicalTable

_FIELDS = ("id", "fqn", "database_id", "database_fqn", "service_id", "service_fqn")


@dataclass(frozen=True)
class ScopedSchema:
    id: str
    fqn: str
    database_id: str
    database_fqn: str
    service_id: str
    service_fqn: str

    def as_dict(self) -> dict[str, str]:
        return {f: getattr(self, f) for f in _FIELDS}


def schemas_of(scope: dict[str, Any] | None) -> list[ScopedSchema]:
    out: list[ScopedSchema] = []
    for entry in (scope or {}).get("schemas") or []:
        if isinstance(entry, dict) and all(isinstance(entry.get(f), str) for f in _FIELDS):
            out.append(ScopedSchema(**{f: entry[f] for f in _FIELDS}))
    return out


def require_schema(scope: dict[str, Any] | None, schema_id: str) -> ScopedSchema:
    for s in schemas_of(scope):
        if s.id == schema_id:
            return s
    raise CatalogError(errors.SCOPE_DENIED, 403, "That schema is outside this connection's scope.")


def table_in_schema(table: PhysicalTable, schema: ScopedSchema) -> bool:
    return table.schema_id == schema.id and fqns.is_within(table.fqn, schema.fqn)


def schema_for_table_fqn(table_fqn: str, schemas: list[ScopedSchema]) -> ScopedSchema | None:
    """The scoped schema whose FQN is the table's direct parent, if any."""
    try:
        parent = fqns.split(fqns.parent(table_fqn))
    except ValueError:
        return None
    for s in schemas:
        try:
            if fqns.split(s.fqn) == parent:
                return s
        except ValueError:
            continue
    return None
