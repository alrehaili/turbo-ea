"""OpenMetadata 2.1.x table JSON -> ``normalized.PhysicalTable``.

Every rule here was measured in Gate 0 against ``pg_catalog``:

- Nullability: column ``constraint`` ``NOT_NULL`` / ``PRIMARY_KEY`` -> not
  null; ``NULL`` -> nullable; a member of a table-level primary key -> not
  null (basis ``pk_rule``); ``UNIQUE`` or absent -> **unknown**. OpenMetadata
  overwrites NOT NULL with UNIQUE, so UNIQUE says nothing about nulls.
- Ordinal: ``ordinalPosition`` when present, else array order (basis
  ``array_order``; 45 tables in Gate 0 had none).
- Length only for character / binary types (OpenMetadata reports
  ``dataLength=1`` on every bigint).
- Single-column keys from the column ``constraint``; composite keys from
  ``tableConstraints``, with ``order_verified=False`` (OpenMetadata sorted
  composite members alphabetically in 5 of 16 cases).
- Foreign keys from ``tableConstraints[FOREIGN_KEY]``: ``columns[i]`` maps to
  ``referredColumns[i]``. A constraint whose arrays differ in length, whose
  referred columns name more than one table, or which names a column the
  table does not have is a finding and is dropped — never guessed.
- A missing required field makes the whole table ``MALFORMED`` (returned as
  ``None`` plus a finding by ``adapt_many``), never a crash.
"""

from __future__ import annotations

from typing import Any

from app.services.catalog import fqn as fqns
from app.services.catalog.normalized import (
    NullableBasis,
    PhysicalColumn,
    PhysicalForeignKey,
    PhysicalKey,
    PhysicalTable,
    SourceFinding,
)

_LENGTH_TYPES = frozenset({"CHAR", "VARCHAR", "BINARY", "VARBINARY", "STRING", "NCHAR", "NVARCHAR"})


class MalformedTableError(ValueError):
    pass


def _int(value: Any) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _ref_id(obj: Any) -> str | None:
    return obj.get("id") if isinstance(obj, dict) and isinstance(obj.get("id"), str) else None


def _ref_fqn(obj: Any) -> str | None:
    value = obj.get("fullyQualifiedName") if isinstance(obj, dict) else None
    return value if isinstance(value, str) else None


def adapt_table(raw: dict[str, Any]) -> PhysicalTable:
    if not isinstance(raw, dict):
        raise MalformedTableError("not an object")
    source_id, table_fqn, name = raw.get("id"), raw.get("fullyQualifiedName"), raw.get("name")
    cols_raw = raw.get("columns")
    if not (isinstance(source_id, str) and isinstance(table_fqn, str) and isinstance(name, str)):
        raise MalformedTableError("id, fullyQualifiedName and name are required")
    if not isinstance(cols_raw, list):
        raise MalformedTableError("columns are required")
    try:
        fqns.split(table_fqn)
    except ValueError as exc:
        raise MalformedTableError("bad FQN") from exc

    findings: list[SourceFinding] = []
    constraints_raw = raw.get("tableConstraints")
    constraints_reported = isinstance(constraints_raw, list)
    constraints: list[Any] = constraints_raw if isinstance(constraints_raw, list) else []

    table_pk: tuple[str, ...] = ()
    for tc in constraints:
        if isinstance(tc, dict) and tc.get("constraintType") == "PRIMARY_KEY":
            members = tc.get("columns")
            if isinstance(members, list) and all(isinstance(m, str) for m in members):
                table_pk = tuple(members)

    columns: list[PhysicalColumn] = []
    seen: set[str] = set()
    single_pk: list[str] = []
    single_unique: list[str] = []
    for index, col in enumerate(cols_raw):
        if not isinstance(col, dict) or not isinstance(col.get("name"), str):
            raise MalformedTableError("a column has no name")
        cname = col["name"]
        if cname in seen:
            raise MalformedTableError("duplicate column name")
        seen.add(cname)
        constraint = col.get("constraint")
        nullable: bool | None
        basis: NullableBasis
        if constraint in ("NOT_NULL", "PRIMARY_KEY"):
            nullable, basis = False, "source"
        elif constraint == "NULL":
            nullable, basis = True, "source"
        elif cname in table_pk:
            nullable, basis = False, "pk_rule"
        else:
            nullable, basis = None, "unknown"
        if constraint == "PRIMARY_KEY":
            single_pk.append(cname)
        elif constraint == "UNIQUE":
            single_unique.append(cname)
        ordinal = _int(col.get("ordinalPosition"))
        data_type = col.get("dataType") if isinstance(col.get("dataType"), str) else None
        native = col.get("dataTypeDisplay") if isinstance(col.get("dataTypeDisplay"), str) else None
        columns.append(
            PhysicalColumn(
                name=cname,
                ordinal=ordinal if ordinal is not None else index + 1,
                ordinal_basis="source" if ordinal is not None else "array_order",
                native_type=native,
                data_type=data_type,
                length=_int(col.get("dataLength")) if data_type in _LENGTH_TYPES else None,
                precision=_int(col.get("precision")),
                scale=_int(col.get("scale")),
                nullable=nullable,
                nullable_basis=basis,
            )
        )

    keys: list[PhysicalKey] = []
    key_sets: set[tuple[str, frozenset[str]]] = set()

    def add_key(kind: str, members: tuple[str, ...], verified: bool) -> None:
        sig = (kind, frozenset(members))
        if sig in key_sets:
            return
        if any(m not in seen for m in members):
            findings.append(SourceFinding("SRC_KEY_UNKNOWN_COLUMN", kind))
            return
        key_sets.add(sig)
        keys.append(PhysicalKey(kind, members, verified))  # type: ignore[arg-type]

    if len(single_pk) == 1:
        add_key("primary", (single_pk[0],), True)
    elif len(single_pk) > 1 and not table_pk:
        # Several columns marked PRIMARY_KEY with no table constraint: one composite
        # key in array order, order not verified.
        add_key("primary", tuple(single_pk), False)
    for cname in single_unique:
        add_key("unique", (cname,), True)

    foreign_keys: list[PhysicalForeignKey] = []
    fk_seen: set[tuple] = set()
    for tc in constraints:
        if not isinstance(tc, dict):
            continue
        ctype = tc.get("constraintType")
        members = tc.get("columns")
        if not (isinstance(members, list) and members and all(isinstance(m, str) for m in members)):
            findings.append(SourceFinding("SRC_CONSTRAINT_MALFORMED", str(ctype)))
            continue
        if ctype in ("PRIMARY_KEY", "UNIQUE"):
            add_key(
                "primary" if ctype == "PRIMARY_KEY" else "unique",
                tuple(members),
                len(members) == 1,
            )
        elif ctype == "FOREIGN_KEY":
            referred = tc.get("referredColumns")
            if not (
                isinstance(referred, list)
                and len(referred) == len(members)
                and all(isinstance(r, str) for r in referred)
            ):
                findings.append(SourceFinding("SRC_FK_AMBIGUOUS", "column count mismatch"))
                continue
            try:
                parents = {fqns.parent(r) for r in referred}
                parent_cols = tuple(fqns.last(r) for r in referred)
            except ValueError:
                findings.append(SourceFinding("SRC_FK_AMBIGUOUS", "bad referred column"))
                continue
            if len(parents) != 1 or any(m not in seen for m in members):
                findings.append(
                    SourceFinding("SRC_FK_AMBIGUOUS", "mixed parents or unknown column")
                )
                continue
            parent_fqn = parents.pop()
            sig = (tuple(members), parent_fqn, parent_cols)
            if sig in fk_seen:
                findings.append(SourceFinding("SRC_FK_DUPLICATE"))
                continue
            fk_seen.add(sig)
            rel = tc.get("relationshipType")
            foreign_keys.append(
                PhysicalForeignKey(
                    child_columns=tuple(members),
                    parent_fqn=parent_fqn,
                    parent_columns=parent_cols,
                    relationship_type=rel if isinstance(rel, str) else None,
                )
            )

    version = raw.get("version")
    return PhysicalTable(
        source_id=source_id,
        fqn=table_fqn,
        name=name,
        schema_id=_ref_id(raw.get("databaseSchema")),
        schema_fqn=_ref_fqn(raw.get("databaseSchema")),
        service_id=_ref_id(raw.get("service")),
        table_type=raw.get("tableType") if isinstance(raw.get("tableType"), str) else None,
        version=str(version) if isinstance(version, (int, float, str)) else None,
        updated_at=_int(raw.get("updatedAt")),
        constraints_reported=constraints_reported,
        columns=tuple(sorted(columns, key=lambda c: c.ordinal)),
        keys=tuple(keys),
        foreign_keys=tuple(foreign_keys),
        findings=tuple(findings),
    )
