"""The source-neutral physical contract every provider adapter produces.

Only what the source said, with how sure it is: ``None`` means unknown, a
``*_basis`` says where a value came from, and anything the source does not
provide (defaults, checks, constraint names, referential actions, identity)
is not represented at all — the projection reports it as unsupported.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

NullableBasis = Literal["source", "pk_rule", "unknown"]
OrdinalBasis = Literal["source", "array_order"]


@dataclass(frozen=True)
class PhysicalColumn:
    name: str
    ordinal: int
    ordinal_basis: OrdinalBasis
    native_type: str | None  # the source's display type, verbatim
    data_type: str | None  # the source's type enum, verbatim
    length: int | None
    precision: int | None
    scale: int | None
    nullable: bool | None  # None = unknown
    nullable_basis: NullableBasis


@dataclass(frozen=True)
class PhysicalKey:
    kind: Literal["primary", "unique"]
    columns: tuple[str, ...]
    order_verified: bool  # False for a composite whose order the source does not guarantee


@dataclass(frozen=True)
class PhysicalForeignKey:
    child_columns: tuple[str, ...]
    parent_fqn: str
    parent_columns: tuple[str, ...]
    relationship_type: str | None  # the source's hint, verbatim (ONE_TO_ONE, MANY_TO_ONE…)


@dataclass(frozen=True)
class SourceFinding:
    code: str
    detail: str = ""


@dataclass(frozen=True)
class PhysicalTable:
    source_id: str  # the source's stable id (OpenMetadata table UUID)
    fqn: str
    name: str
    schema_id: str | None
    schema_fqn: str | None
    service_id: str | None
    table_type: str | None
    version: str | None  # catalog entity version, e.g. "0.2"
    updated_at: int | None  # catalog change time (epoch ms) — not database time
    constraints_reported: bool  # the payload carried table-level constraints at all
    columns: tuple[PhysicalColumn, ...]
    keys: tuple[PhysicalKey, ...]
    foreign_keys: tuple[PhysicalForeignKey, ...]
    findings: tuple[SourceFinding, ...] = field(default=())
