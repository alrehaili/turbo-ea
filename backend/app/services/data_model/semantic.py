"""Pure semantic core of the Data Model Designer POC.

Nothing here touches a database or a renderer. A model is a ``ModelState`` of
immutable records keyed by stable semantic id (a UUID string). Every write path
— canvas, grid, import, undo, copy — is a list of typed operations applied by
``apply_ops`` and accepted only if ``validate`` reports no structural error.

Relationship ends
-----------------
A relationship has a *parent* (the referenced end, owner of the referenced
key) and a *child* (the referencing end, owner of the FK attributes).

* ``parent_min`` / ``parent_max`` — how many parents one child has.
* ``child_min`` / ``child_max`` — how many children one parent has.

``*_max`` of ``None`` means "many". Crow's Foot draws the parent multiplicity at
the parent end of the line and the child multiplicity at the child end;
``describe_relationship`` gives the equivalent verbal reading.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from collections.abc import Callable, Iterable
from dataclasses import asdict, dataclass, field, replace
from typing import Any

# Version 1 is every model without the physical (reverse-engineered) fields;
# version 2 adds them; version 3 adds the conceptual fields (context cards,
# groups, semantic relationships, cross-model links). ``canonical`` emits the
# lowest version whose fields are actually used, so the semantic hash of every
# model and revision written before them is unchanged.
SCHEMA_VERSION = 3
UNMAPPED_TYPE = "unmapped"

LOGICAL_TYPES = frozenset(
    {
        "identifier",
        "text",
        "integer",
        "decimal",
        "boolean",
        "date",
        "timestamp",
        "uuid",
        "binary",
        "money",
    }
)
KEY_KINDS = frozenset({"primary", "alternate"})
TRACE_KINDS = frozenset({"realizes_concept", "described_by", "stored_in"})
CONTEXT_ROLES = frozenset({"context", "scope"})
# A link's kind fixes which level it starts from and which it points to.
LINK_KINDS = {"refines": ("logical", "conceptual"), "implements": ("physical", "logical")}
MAX_NAME = 200

# Physical-model fields, kept out of the canonical form while they hold these
# defaults. ``source_ref`` / ``physical`` hold catalog metadata only (names,
# versions, ids in the catalog): never a card, relation or tag id.
EXTENSION_DEFAULTS: dict[str, dict[str, Any]] = {
    "entities": {"namespace": None, "source_ref": None},
    "attributes": {"native_type": None, "nullable_known": True, "physical": None},
    "keys": {"order_verified": True, "source_ref": None},
    "relationships": {"parent_min_known": True, "source_ref": None},
}
# Conceptual-model fields (schema version 3), kept out the same way.
# ``source_relation`` names inventory cards ({type, source_id, target_id}).
CONCEPTUAL_DEFAULTS: dict[str, dict[str, Any]] = {
    "entities": {"group_id": None},
    "relationships": {
        "directed": True,
        "reverse_name": None,
        "cardinality_known": True,
        "source_relation": None,
    },
}


# ---------------------------------------------------------------------------
# Records
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Entity:
    id: str
    name: str
    definition: str | None = None
    namespace: str | None = None
    source_ref: dict | None = None
    group_id: str | None = None


@dataclass(frozen=True)
class Attribute:
    id: str
    entity_id: str
    name: str
    logical_type: str
    nullable: bool = True
    ordinal: int = 0
    definition: str | None = None
    native_type: str | None = None
    # False: the source did not say whether the column is nullable. ``nullable``
    # is then a placeholder that nothing may read as a fact.
    nullable_known: bool = True
    physical: dict | None = None


@dataclass(frozen=True)
class Key:
    id: str
    entity_id: str
    kind: str
    name: str
    members: tuple[str, ...] = ()
    order_verified: bool = True
    source_ref: dict | None = None


@dataclass(frozen=True)
class FkPair:
    child_attribute_id: str
    parent_attribute_id: str


@dataclass(frozen=True)
class Relationship:
    id: str
    name: str
    parent_entity_id: str
    child_entity_id: str
    parent_min: int = 1
    parent_max: int | None = 1
    child_min: int = 0
    child_max: int | None = None
    identifying: bool = False
    referenced_key_id: str | None = None
    fk_name: str | None = None
    fk: tuple[FkPair, ...] = ()
    # False: the source did not say whether the parent is mandatory.
    # ``parent_min`` is then a placeholder, never read as optional or mandatory.
    parent_min_known: bool = True
    source_ref: dict | None = None
    # Conceptual models only (see CONCEPTUAL_DEFAULTS).
    directed: bool = True
    reverse_name: str | None = None
    # False: the ends are placeholders (stored 0..* both ways), never a fact.
    cardinality_known: bool = True
    # The inventory relation this was taken from: {type, source_id, target_id}.
    source_relation: dict | None = None


@dataclass(frozen=True)
class Trace:
    id: str
    entity_id: str
    card_id: str
    mapping_kind: str
    rationale: str | None = None


@dataclass(frozen=True)
class ContextRef:
    """An inventory card shown in a conceptual model as context or as its scope."""

    id: str
    card_id: str
    role: str
    ordinal: int = 0


@dataclass(frozen=True)
class Group:
    """A model-local conceptual group. Not an inventory card (GA-1)."""

    id: str
    name: str
    description: str | None = None
    ordinal: int = 0
    # An explicit association with an existing domain card; never inferred.
    domain_card_id: str | None = None


@dataclass(frozen=True)
class EntityLink:
    """This model's entity refines / implements an entity of another model."""

    id: str
    entity_id: str
    to_model_id: str
    to_entity_id: str
    kind: str
    to_revision_number: int | None = None


@dataclass
class ModelState:
    kind: str = "logical"
    entities: dict[str, Entity] = field(default_factory=dict)
    attributes: dict[str, Attribute] = field(default_factory=dict)
    keys: dict[str, Key] = field(default_factory=dict)
    relationships: dict[str, Relationship] = field(default_factory=dict)
    traces: dict[str, Trace] = field(default_factory=dict)
    context_refs: dict[str, ContextRef] = field(default_factory=dict)
    groups: dict[str, Group] = field(default_factory=dict)
    links: dict[str, EntityLink] = field(default_factory=dict)

    def copy(self) -> ModelState:
        """Shallow copy: records are immutable, so only the maps are cloned."""
        return ModelState(
            kind=self.kind,
            entities=dict(self.entities),
            attributes=dict(self.attributes),
            keys=dict(self.keys),
            relationships=dict(self.relationships),
            traces=dict(self.traces),
            context_refs=dict(self.context_refs),
            groups=dict(self.groups),
            links=dict(self.links),
        )

    def attributes_of(self, entity_id: str) -> list[Attribute]:
        return sorted(
            (a for a in self.attributes.values() if a.entity_id == entity_id),
            key=lambda a: a.ordinal,
        )


# ---------------------------------------------------------------------------
# Findings
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Finding:
    code: str
    severity: str  # error | warning | info
    phase: str  # structural | publish | advisory
    message: str
    object_ids: tuple[str, ...] = ()
    path: str | None = None

    def as_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["object_ids"] = list(self.object_ids)
        return d


class CommandError(Exception):
    """An operation that cannot even be applied (unknown op, missing target)."""

    def __init__(self, findings: list[Finding]):
        super().__init__(findings[0].message if findings else "command rejected")
        self.findings = findings


def _err(code: str, message: str, *ids: str, path: str | None = None, phase="structural"):
    return Finding(code, "error", phase, message, tuple(ids), path)


# ---------------------------------------------------------------------------
# Operations
# ---------------------------------------------------------------------------

_ENTITY_FIELDS = ("name", "definition", "group_id")
_ATTRIBUTE_FIELDS = ("name", "logical_type", "nullable", "definition", "native_type")
_REL_FIELDS = (
    "name",
    "parent_entity_id",
    "child_entity_id",
    "parent_min",
    "parent_max",
    "child_min",
    "child_max",
    "identifying",
    "referenced_key_id",
    "fk_name",
    "directed",
    "reverse_name",
    "cardinality_known",
    "source_relation",
)
_GROUP_FIELDS = ("name", "description", "ordinal", "domain_card_id")
_CONTEXT_FIELDS = ("role", "ordinal")
# Ops that add or change attributes and keys: refused in a conceptual model
# (D-5). Their ``put`` twins stay allowed — undo and import restore legacy
# rows a conceptual model already has, they never create new structure.
_STRUCTURE_OPS = frozenset(
    {"attribute.create", "attribute.update", "attribute.move", "entity.reorder", "key.set"}
)


def _new_id() -> str:
    return str(uuid.uuid4())


def _norm_id(value: Any, op_index: int, field_name: str) -> str:
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        raise CommandError(
            [_err("DM_ID_INVALID", f"op {op_index}: {field_name} is not a UUID", path=field_name)]
        ) from None


def _fk_pairs(raw: Iterable[dict], i: int) -> tuple[FkPair, ...]:
    return tuple(
        FkPair(
            _norm_id(p.get("child_attribute_id"), i, "fk.child_attribute_id"),
            _norm_id(p.get("parent_attribute_id"), i, "fk.parent_attribute_id"),
        )
        for p in raw
    )


def _place(state: ModelState, attr_id: str, position: int | None) -> None:
    """Move ``attr_id`` to ``position`` within its entity; renumber 0..n-1."""
    attr = state.attributes[attr_id]
    siblings = [a for a in state.attributes_of(attr.entity_id) if a.id != attr_id]
    pos = len(siblings) if position is None else max(0, min(int(position), len(siblings)))
    siblings.insert(pos, attr)
    for idx, a in enumerate(siblings):
        if a.ordinal != idx:
            state.attributes[a.id] = replace(a, ordinal=idx)


def _renumber(state: ModelState, entity_id: str) -> None:
    for idx, a in enumerate(state.attributes_of(entity_id)):
        if a.ordinal != idx:
            state.attributes[a.id] = replace(a, ordinal=idx)


def _ext(op: dict, existing: Any, field_name: str, default: Any) -> Any:
    """An extension field from ``op``, else the record's current value, else the default."""
    if field_name in op:
        return op[field_name]
    return getattr(existing, field_name) if existing is not None else default


def _int(value: Any, i: int, field_name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise CommandError(
            [
                _err(
                    "DM_VALUE_INVALID",
                    f"op {i}: {field_name} must be a whole number",
                    path=field_name,
                )
            ]
        )
    return value


def _require(mapping: dict, oid: str, code: str, label: str, i: int):
    if oid not in mapping:
        raise CommandError([_err(code, f"op {i}: {label} {oid} does not exist", oid)])
    return mapping[oid]


def _require_new(state: ModelState, oid: str, i: int) -> None:
    for m in (
        state.entities,
        state.attributes,
        state.keys,
        state.relationships,
        state.traces,
        state.context_refs,
        state.groups,
        state.links,
    ):
        if oid in m:
            raise CommandError([_err("DM_ID_EXISTS", f"op {i}: id {oid} already exists", oid)])


def _opt_id(value: Any, i: int, field_name: str) -> str | None:
    return _norm_id(value, i, field_name) if value else None


def _source_relation(value: Any, i: int) -> dict | None:
    """``{type, source_id, target_id}`` with normalised card ids, or None."""
    if value is None:
        return None
    if not isinstance(value, dict) or not str(value.get("type") or "").strip():
        raise CommandError(
            [_err("DM_SOURCE_RELATION_INVALID", f"op {i}: source_relation needs a type")]
        )
    return {
        "type": str(value["type"]).strip(),
        "source_id": _norm_id(value.get("source_id"), i, "source_relation.source_id"),
        "target_id": _norm_id(value.get("target_id"), i, "source_relation.target_id"),
    }


def _check_kind_rules(state: ModelState, op: dict, kind: str | None, i: int) -> None:
    """Op-based level rules: what a conceptual model refuses, and what only it takes.

    Checked per operation, never against the stored state, so legacy rows a
    conceptual model already holds never block an unrelated edit (D-5).
    """
    conceptual = state.kind == "conceptual"
    family = str(kind or "").split(".", 1)[0]
    if conceptual:
        keyed = kind in ("relationship.create", "relationship.update") and (
            op.get("fk")
            or op.get("referenced_key_id")
            or op.get("identifying")
            or op.get("fk_name")
        )
        if kind in _STRUCTURE_OPS or keyed:
            raise CommandError(
                [
                    _err(
                        "DM_CONCEPTUAL_KEYS",
                        f"op {i}: a conceptual model has no attributes, keys or foreign keys",
                    )
                ]
            )
        if family == "link":
            raise CommandError(
                [_err("DM_LINK_KIND", f"op {i}: a conceptual model is a link target only")]
            )
        return
    conceptual_only = family in ("context", "group") or bool(op.get("group_id"))
    if kind in ("relationship.create", "relationship.update", "relationship.put"):
        conceptual_only = conceptual_only or any(
            name in op and op[name] != default
            for name, default in CONCEPTUAL_DEFAULTS["relationships"].items()
        )
    if conceptual_only:
        raise CommandError(
            [
                _err(
                    "DM_CONCEPTUAL_ONLY",
                    f"op {i}: context cards, groups and semantic relationship fields "
                    "belong to conceptual models",
                )
            ]
        )


def _unknown_ends(rel: Relationship) -> Relationship:
    """An unstated cardinality is stored as 0..* at both ends, never read as a fact."""
    if rel.cardinality_known:
        return rel
    return replace(rel, parent_min=0, parent_max=None, child_min=0, child_max=None)


def apply_ops(
    state: ModelState,
    ops: list[dict],
    *,
    id_factory: Callable[[], str] = _new_id,
) -> tuple[ModelState, list[str]]:
    """Apply ``ops`` to a copy of ``state``. Returns (new_state, created_ids).

    Raises ``CommandError`` for an operation that cannot be applied. Structural
    validity of the *result* is a separate step (``validate``) so that a batch
    may pass through intermediate states (create entity, then its attributes).
    """
    s = state.copy()
    created: list[str] = []
    for i, op in enumerate(ops):
        kind = op.get("op")
        _check_kind_rules(s, op, kind, i)
        if kind in ("entity.create", "entity.put"):
            oid = _norm_id(op.get("id") or id_factory(), i, "id")
            prior = s.entities.get(oid)
            if kind == "entity.create":
                _require_new(s, oid, i)
                created.append(oid)
            s.entities[oid] = Entity(
                oid,
                str(op.get("name", "")).strip(),
                op.get("definition"),
                _ext(op, prior, "namespace", None),
                _ext(op, prior, "source_ref", None),
                _opt_id(_ext(op, prior, "group_id", None), i, "group_id"),
            )
        elif kind == "entity.update":
            oid = _norm_id(op.get("id"), i, "id")
            ent = _require(s.entities, oid, "DM_ENTITY_MISSING", "entity", i)
            changes: dict[str, Any] = {f: op[f] for f in _ENTITY_FIELDS if f in op}
            if "name" in changes:
                changes["name"] = str(changes["name"]).strip()
            if "group_id" in changes:
                changes["group_id"] = _opt_id(changes["group_id"], i, "group_id")
            s.entities[oid] = replace(ent, **changes)
        elif kind == "entity.delete":
            oid = _norm_id(op.get("id"), i, "id")
            _require(s.entities, oid, "DM_ENTITY_MISSING", "entity", i)
            rels = [
                r.id
                for r in s.relationships.values()
                if oid in (r.parent_entity_id, r.child_entity_id)
            ]
            if rels and not op.get("cascade"):
                raise CommandError(
                    [
                        _err(
                            "DM_ENTITY_IN_RELATIONSHIP",
                            f"op {i}: entity takes part in {len(rels)} relationship(s); "
                            "delete them first or pass cascade",
                            oid,
                            *rels,
                        )
                    ]
                )
            for rid in rels:
                del s.relationships[rid]
            for kid in [k.id for k in s.keys.values() if k.entity_id == oid]:
                del s.keys[kid]
            for aid in [a.id for a in s.attributes.values() if a.entity_id == oid]:
                del s.attributes[aid]
            for tid in [t.id for t in s.traces.values() if t.entity_id == oid]:
                del s.traces[tid]
            for lid in [lk.id for lk in s.links.values() if lk.entity_id == oid]:
                del s.links[lid]
            del s.entities[oid]
        elif kind in ("attribute.create", "attribute.put"):
            oid = _norm_id(op.get("id") or id_factory(), i, "id")
            entity_id = _norm_id(op.get("entity_id"), i, "entity_id")
            existing = s.attributes.get(oid)
            if kind == "attribute.create":
                _require_new(s, oid, i)
                created.append(oid)
            elif existing is not None and existing.entity_id != entity_id:
                raise CommandError(
                    [_err("DM_ATTRIBUTE_ENTITY_FIXED", f"op {i}: attribute cannot move", oid)]
                )
            _require(s.entities, entity_id, "DM_ENTITY_MISSING", "entity", i)
            s.attributes[oid] = Attribute(
                oid,
                entity_id,
                str(op.get("name", "")).strip(),
                str(op.get("logical_type", "")),
                bool(op.get("nullable", True)),
                10**9,
                op.get("definition"),
                _ext(op, existing, "native_type", None),
                bool(_ext(op, existing, "nullable_known", True)),
                _ext(op, existing, "physical", None),
            )
            _place(s, oid, op.get("ordinal"))
        elif kind == "attribute.update":
            oid = _norm_id(op.get("id"), i, "id")
            attr = _require(s.attributes, oid, "DM_ATTRIBUTE_MISSING", "attribute", i)
            changes = {f: op[f] for f in _ATTRIBUTE_FIELDS if f in op}
            if "name" in changes:
                changes["name"] = str(changes["name"]).strip()
            if "nullable" in changes:
                changes["nullable"] = bool(changes["nullable"])
                # Setting it is the modeller resolving what the source left unknown.
                changes["nullable_known"] = True
            s.attributes[oid] = replace(attr, **changes)
            if "ordinal" in op:
                _place(s, oid, op["ordinal"])
        elif kind == "attribute.move":
            oid = _norm_id(op.get("id"), i, "id")
            _require(s.attributes, oid, "DM_ATTRIBUTE_MISSING", "attribute", i)
            _place(s, oid, op.get("ordinal"))
        elif kind == "entity.reorder":
            oid = _norm_id(op.get("id"), i, "id")
            _require(s.entities, oid, "DM_ENTITY_MISSING", "entity", i)
            order = [_norm_id(a, i, "attribute_ids") for a in op.get("attribute_ids", [])]
            current = {a.id for a in s.attributes.values() if a.entity_id == oid}
            if len(order) != len(current) or set(order) != current:
                raise CommandError(
                    [
                        _err(
                            "DM_ORDER_MISMATCH",
                            f"op {i}: order must list every attribute once",
                            oid,
                        )
                    ]
                )
            for idx, aid in enumerate(order):
                if s.attributes[aid].ordinal != idx:
                    s.attributes[aid] = replace(s.attributes[aid], ordinal=idx)
        elif kind == "attribute.delete":
            oid = _norm_id(op.get("id"), i, "id")
            attr = _require(s.attributes, oid, "DM_ATTRIBUTE_MISSING", "attribute", i)
            users = [k.id for k in s.keys.values() if oid in k.members] + [
                r.id
                for r in s.relationships.values()
                if any(oid in (p.child_attribute_id, p.parent_attribute_id) for p in r.fk)
            ]
            if users and not op.get("force"):
                raise CommandError(
                    [
                        _err(
                            "DM_ATTRIBUTE_REFERENCED",
                            f"op {i}: attribute is used by keys or foreign keys",
                            oid,
                            *users,
                        )
                    ]
                )
            del s.attributes[oid]
            _renumber(s, attr.entity_id)
        elif kind in ("key.set", "key.put"):
            oid = _norm_id(op.get("id") or id_factory(), i, "id")
            prior_key = s.keys.get(oid)
            if prior_key is None:
                _require_new(s, oid, i)
                created.append(oid)
            s.keys[oid] = Key(
                oid,
                _norm_id(op.get("entity_id"), i, "entity_id"),
                str(op.get("kind", "")),
                str(op.get("name", "")).strip(),
                tuple(_norm_id(m, i, "members") for m in op.get("members", [])),
                # A key set by hand states its order; only a put carries "unverified".
                bool(op.get("order_verified", True)),
                _ext(op, prior_key, "source_ref", None),
            )
        elif kind == "key.delete":
            oid = _norm_id(op.get("id"), i, "id")
            _require(s.keys, oid, "DM_KEY_MISSING", "key", i)
            refs = [r.id for r in s.relationships.values() if r.referenced_key_id == oid]
            if refs and not op.get("force"):
                raise CommandError(
                    [_err("DM_KEY_REFERENCED", f"op {i}: key referenced by FK", oid, *refs)]
                )
            del s.keys[oid]
        elif kind in ("relationship.create", "relationship.put"):
            oid = _norm_id(op.get("id") or id_factory(), i, "id")
            if kind == "relationship.create":
                _require_new(s, oid, i)
                created.append(oid)
            ref_key = op.get("referenced_key_id")
            prior_rel = s.relationships.get(oid)
            s.relationships[oid] = Relationship(
                oid,
                str(op.get("name", "")).strip(),
                _norm_id(op.get("parent_entity_id"), i, "parent_entity_id"),
                _norm_id(op.get("child_entity_id"), i, "child_entity_id"),
                op.get("parent_min", 1),
                op.get("parent_max", 1),
                op.get("child_min", 0),
                op.get("child_max"),
                bool(op.get("identifying", False)),
                _norm_id(ref_key, i, "referenced_key_id") if ref_key else None,
                op.get("fk_name"),
                _fk_pairs(op.get("fk", []), i),
                bool(_ext(op, prior_rel, "parent_min_known", True)),
                _ext(op, prior_rel, "source_ref", None),
                bool(_ext(op, prior_rel, "directed", True)),
                _ext(op, prior_rel, "reverse_name", None),
                bool(_ext(op, prior_rel, "cardinality_known", True)),
                _source_relation(_ext(op, prior_rel, "source_relation", None), i),
            )
            s.relationships[oid] = _unknown_ends(s.relationships[oid])
        elif kind == "relationship.update":
            oid = _norm_id(op.get("id"), i, "id")
            rel = _require(s.relationships, oid, "DM_RELATIONSHIP_MISSING", "relationship", i)
            changes = {f: op[f] for f in _REL_FIELDS if f in op}
            for f in ("parent_entity_id", "child_entity_id"):
                if f in changes:
                    changes[f] = _norm_id(changes[f], i, f)
            if changes.get("referenced_key_id"):
                changes["referenced_key_id"] = _norm_id(
                    changes["referenced_key_id"], i, "referenced_key_id"
                )
            if "fk" in op:
                changes["fk"] = _fk_pairs(op["fk"], i)
            if "parent_min" in changes:
                changes["parent_min_known"] = True
            if "source_relation" in changes:
                changes["source_relation"] = _source_relation(changes["source_relation"], i)
            for flag in ("directed", "cardinality_known"):
                if flag in changes:
                    changes[flag] = bool(changes[flag])
            if "reverse_name" in changes and changes["reverse_name"] is not None:
                changes["reverse_name"] = str(changes["reverse_name"]).strip() or None
            s.relationships[oid] = _unknown_ends(replace(rel, **changes))
        elif kind == "relationship.delete":
            oid = _norm_id(op.get("id"), i, "id")
            _require(s.relationships, oid, "DM_RELATIONSHIP_MISSING", "relationship", i)
            del s.relationships[oid]
        elif kind in ("trace.create", "trace.put"):
            oid = _norm_id(op.get("id") or id_factory(), i, "id")
            if kind == "trace.create":
                _require_new(s, oid, i)
                created.append(oid)
            s.traces[oid] = Trace(
                oid,
                _norm_id(op.get("entity_id"), i, "entity_id"),
                _norm_id(op.get("card_id"), i, "card_id"),
                str(op.get("mapping_kind", "")),
                op.get("rationale"),
            )
        elif kind == "trace.delete":
            oid = _norm_id(op.get("id"), i, "id")
            _require(s.traces, oid, "DM_TRACE_MISSING", "trace", i)
            del s.traces[oid]
        elif kind in ("context.create", "context.put"):
            oid = _norm_id(op.get("id") or id_factory(), i, "id")
            if kind == "context.create":
                _require_new(s, oid, i)
                created.append(oid)
            s.context_refs[oid] = ContextRef(
                oid,
                _norm_id(op.get("card_id"), i, "card_id"),
                str(op.get("role", "context")),
                _int(op.get("ordinal", 0), i, "ordinal"),
            )
        elif kind == "context.update":
            oid = _norm_id(op.get("id"), i, "id")
            ref = _require(s.context_refs, oid, "DM_CONTEXT_MISSING", "context card", i)
            changes = {f: op[f] for f in _CONTEXT_FIELDS if f in op}
            if "ordinal" in changes:
                changes["ordinal"] = _int(changes["ordinal"], i, "ordinal")
            s.context_refs[oid] = replace(ref, **changes)
        elif kind == "context.delete":
            oid = _norm_id(op.get("id"), i, "id")
            _require(s.context_refs, oid, "DM_CONTEXT_MISSING", "context card", i)
            del s.context_refs[oid]
        elif kind in ("group.create", "group.put"):
            oid = _norm_id(op.get("id") or id_factory(), i, "id")
            if kind == "group.create":
                _require_new(s, oid, i)
                created.append(oid)
            s.groups[oid] = Group(
                oid,
                str(op.get("name", "")).strip(),
                op.get("description"),
                _int(op.get("ordinal", 0), i, "ordinal"),
                _opt_id(op.get("domain_card_id"), i, "domain_card_id"),
            )
        elif kind == "group.update":
            oid = _norm_id(op.get("id"), i, "id")
            grp = _require(s.groups, oid, "DM_GROUP_MISSING", "group", i)
            changes = {f: op[f] for f in _GROUP_FIELDS if f in op}
            if "name" in changes:
                changes["name"] = str(changes["name"]).strip()
            if "ordinal" in changes:
                changes["ordinal"] = _int(changes["ordinal"], i, "ordinal")
            if "domain_card_id" in changes:
                changes["domain_card_id"] = _opt_id(changes["domain_card_id"], i, "domain_card_id")
            s.groups[oid] = replace(grp, **changes)
        elif kind == "group.delete":
            oid = _norm_id(op.get("id"), i, "id")
            _require(s.groups, oid, "DM_GROUP_MISSING", "group", i)
            # Members become ungrouped; nothing else goes with a group.
            for e in [e for e in s.entities.values() if e.group_id == oid]:
                s.entities[e.id] = replace(e, group_id=None)
            del s.groups[oid]
        elif kind in ("link.create", "link.put"):
            oid = _norm_id(op.get("id") or id_factory(), i, "id")
            if kind == "link.create":
                _require_new(s, oid, i)
                created.append(oid)
            pin = op.get("to_revision_number")
            s.links[oid] = EntityLink(
                oid,
                _norm_id(op.get("entity_id"), i, "entity_id"),
                _norm_id(op.get("to_model_id"), i, "to_model_id"),
                _norm_id(op.get("to_entity_id"), i, "to_entity_id"),
                str(op.get("kind", "")),
                None if pin is None else _int(pin, i, "to_revision_number"),
            )
        elif kind == "link.delete":
            oid = _norm_id(op.get("id"), i, "id")
            _require(s.links, oid, "DM_LINK_MISSING", "link", i)
            del s.links[oid]
        else:
            raise CommandError([_err("DM_OP_UNKNOWN", f"op {i}: unknown operation {kind!r}")])
    return s, created


# ---------------------------------------------------------------------------
# Validation — one validator for edit, import, publish and export
# ---------------------------------------------------------------------------


def _is_card(value: Any) -> bool:
    return value is None or (isinstance(value, int) and not isinstance(value, bool))


def _valid_end(lo: Any, hi: Any) -> bool:
    if not isinstance(lo, int) or isinstance(lo, bool) or lo < 0:
        return False
    if not _is_card(hi):
        return False
    return hi is None or (hi >= 1 and hi >= lo)


def validate(state: ModelState, *, for_publish: bool = False) -> list[Finding]:
    """Structural findings always; publish + advisory findings when asked.

    Structural errors are blocking on every write. Publish errors block only a
    publication, so a draft may be incomplete (an entity without a key).
    """
    out: list[Finding] = []
    physical = state.kind == "physical"
    e_names: dict[Any, str] = {}
    for e in state.entities.values():
        if not e.name or len(e.name) > MAX_NAME:
            out.append(_err("DM_NAME_INVALID", "Entity name is empty or too long", e.id))
        # A database names tables exactly, per schema; a logical model ignores case.
        folded = (e.namespace or "", e.name) if physical else e.name.casefold()
        if folded in e_names:
            out.append(
                _err(
                    "DM_NAME_DUPLICATE",
                    f"Entity name {e.name!r} is used twice",
                    e.id,
                    e_names[folded],
                )
            )
        e_names[folded] = e.id

    by_entity: dict[str, list[Attribute]] = {}
    for a in state.attributes.values():
        if a.entity_id not in state.entities:
            out.append(_err("DM_REF_MISSING", "Attribute's entity does not exist", a.id))
            continue
        by_entity.setdefault(a.entity_id, []).append(a)
        if not a.name or len(a.name) > MAX_NAME:
            out.append(_err("DM_NAME_INVALID", "Attribute name is empty or too long", a.id))
        unmapped_ok = physical and a.logical_type == UNMAPPED_TYPE and bool(a.native_type)
        if a.logical_type not in LOGICAL_TYPES and not unmapped_ok:
            out.append(
                _err(
                    "DM_TYPE_UNKNOWN",
                    f"Unknown logical type {a.logical_type!r}",
                    a.id,
                    path="logical_type",
                )
            )
    for eid, attrs in by_entity.items():
        seen: dict[str, str] = {}
        for a in attrs:
            folded = a.name if physical else a.name.casefold()
            if folded in seen:
                out.append(
                    _err(
                        "DM_NAME_DUPLICATE",
                        f"Attribute name {a.name!r} repeats",
                        a.id,
                        seen[folded],
                    )
                )
            seen[folded] = a.id
        if sorted(a.ordinal for a in attrs) != list(range(len(attrs))):
            out.append(_err("DM_ORDINAL_GAP", "Attribute order is not contiguous", eid))

    pk_by_entity: dict[str, str] = {}
    for k in state.keys.values():
        if k.entity_id not in state.entities:
            out.append(_err("DM_REF_MISSING", "Key's entity does not exist", k.id))
            continue
        if k.kind not in KEY_KINDS:
            out.append(_err("DM_KEY_KIND", f"Unknown key kind {k.kind!r}", k.id))
        if not k.name:
            out.append(_err("DM_NAME_INVALID", "Key name is empty", k.id))
        if not k.members:
            out.append(_err("DM_KEY_EMPTY", "A key needs at least one attribute", k.id))
        if len(set(k.members)) != len(k.members):
            out.append(_err("DM_KEY_DUP_MEMBER", "An attribute appears twice in a key", k.id))
        for m in k.members:
            attr = state.attributes.get(m)
            if attr is None:
                out.append(_err("DM_REF_MISSING", "Key member does not exist", k.id, m))
            elif attr.entity_id != k.entity_id:
                out.append(
                    _err("DM_KEY_MEMBER_FOREIGN", "Key member belongs to another entity", k.id, m)
                )
        if k.kind == "primary":
            if k.entity_id in pk_by_entity:
                out.append(
                    _err(
                        "DM_PK_MULTIPLE",
                        "An entity has more than one primary key",
                        k.id,
                        pk_by_entity[k.entity_id],
                    )
                )
            pk_by_entity[k.entity_id] = k.id

    for r in state.relationships.values():
        out.extend(_validate_relationship(state, r, pk_by_entity, for_publish))

    for t in state.traces.values():
        if t.entity_id not in state.entities:
            out.append(_err("DM_REF_MISSING", "Trace's entity does not exist", t.id))
        if t.mapping_kind not in TRACE_KINDS:
            out.append(_err("DM_TRACE_KIND", f"Unknown mapping kind {t.mapping_kind!r}", t.id))

    out.extend(_validate_conceptual(state))

    if for_publish and physical:
        out.extend(_physical_advisories(state))
    if for_publish and state.kind == "conceptual":
        out.extend(_conceptual_advisories(state))
    if for_publish and state.kind == "logical":
        for e in state.entities.values():
            if e.id not in pk_by_entity:
                out.append(
                    _err("DM_PK_MISSING", f"{e.name} has no primary key", e.id, phase="publish")
                )
        for e in state.entities.values():
            if not (e.definition or "").strip():
                out.append(
                    Finding(
                        "DM_DEFINITION_MISSING",
                        "info",
                        "advisory",
                        f"{e.name} has no definition",
                        (e.id,),
                    )
                )
    return out


def _validate_conceptual(state: ModelState) -> list[Finding]:
    """Context cards, groups and links: structure only, never the inventory."""
    out: list[Finding] = []
    seen_cards: dict[str, str] = {}
    scopes = [c.id for c in state.context_refs.values() if c.role == "scope"]
    for c in state.context_refs.values():
        if c.role not in CONTEXT_ROLES:
            out.append(_err("DM_CONTEXT_ROLE", f"Unknown context role {c.role!r}", c.id))
        if c.card_id in seen_cards:
            out.append(
                _err(
                    "DM_CONTEXT_DUPLICATE",
                    "A card is in the model twice",
                    c.id,
                    seen_cards[c.card_id],
                )
            )
        seen_cards[c.card_id] = c.id
    if len(scopes) > 1:
        out.append(_err("DM_SCOPE_MULTIPLE", "A model has one scope", *scopes))
    g_names: dict[str, str] = {}
    for g in state.groups.values():
        if not g.name or len(g.name) > MAX_NAME:
            out.append(_err("DM_NAME_INVALID", "Group name is empty or too long", g.id))
            continue
        folded = g.name.casefold()
        if folded in g_names:
            out.append(
                _err(
                    "DM_NAME_DUPLICATE",
                    f"Group name {g.name!r} is used twice",
                    g.id,
                    g_names[folded],
                )
            )
        g_names[folded] = g.id
    for e in state.entities.values():
        if e.group_id is not None and e.group_id not in state.groups:
            out.append(_err("DM_REF_MISSING", "Entity's group does not exist", e.id))
    for r in state.relationships.values():
        if r.reverse_name is not None and len(r.reverse_name) > MAX_NAME:
            out.append(_err("DM_NAME_INVALID", "Reverse name is too long", r.id))
    for lk in state.links.values():
        if lk.entity_id not in state.entities:
            out.append(_err("DM_REF_MISSING", "Link's entity does not exist", lk.id))
        if lk.kind not in LINK_KINDS:
            out.append(_err("DM_LINK_KIND", f"Unknown link kind {lk.kind!r}", lk.id))
        elif LINK_KINDS[lk.kind][0] != state.kind:
            out.append(
                _err("DM_LINK_KIND", f"A {state.kind} model cannot {lk.kind} another", lk.id)
            )
        if lk.to_revision_number is not None and lk.to_revision_number < 1:
            out.append(_err("DM_VALUE_INVALID", "A pinned revision starts at 1", lk.id))
    return out


def _conceptual_advisories(state: ModelState) -> list[Finding]:
    """What a conceptual draft still leaves open; never blocking."""
    traced = {t.entity_id for t in state.traces.values()}
    members = {e.group_id for e in state.entities.values() if e.group_id}
    return [
        *_advisory(
            "DM_DEFINITION_MISSING",
            "Concepts without a definition",
            sorted(e.id for e in state.entities.values() if not (e.definition or "").strip()),
        ),
        *_advisory(
            "DM_CONCEPT_UNTRACED",
            "Draft concepts not linked to an inventory card",
            sorted(e.id for e in state.entities.values() if e.id not in traced),
        ),
        *_advisory(
            "DM_GROUP_EMPTY",
            "Groups with no concept",
            sorted(g.id for g in state.groups.values() if g.id not in members),
        ),
    ]


def _advisory(code: str, message: str, ids: list[str]) -> list[Finding]:
    return [Finding(code, "info", "advisory", message, tuple(ids))] if ids else []


def _physical_advisories(state: ModelState) -> list[Finding]:
    """What a reverse-engineered draft still leaves open; never blocking."""
    attrs = state.attributes.values()
    null_unknown = [a.id for a in attrs if not a.nullable_known]
    unmapped = [a.id for a in attrs if a.logical_type == UNMAPPED_TYPE]
    order = [k.id for k in state.keys.values() if not k.order_verified]
    optional = [r.id for r in state.relationships.values() if not r.parent_min_known]
    return [
        *_advisory(
            "DM_NULLABILITY_UNKNOWN",
            f"The source did not say whether {len(null_unknown)} column(s) are nullable",
            null_unknown,
        ),
        *_advisory(
            "DM_TYPE_UNMAPPED",
            f"{len(unmapped)} column(s) have a native type with no logical type",
            unmapped,
        ),
        *_advisory(
            "DM_KEY_ORDER_UNVERIFIED",
            f"Column order is not verified for {len(order)} key(s)",
            order,
        ),
        *_advisory(
            "DM_OPTIONALITY_UNKNOWN",
            f"The source did not say whether the parent is mandatory for {len(optional)} "
            "foreign key(s)",
            optional,
        ),
    ]


def _same_type(ca: Attribute, pa: Attribute) -> bool:
    """Native types when both columns have one (physical), else logical types."""
    if ca.native_type and pa.native_type:
        return ca.native_type.strip().casefold() == pa.native_type.strip().casefold()
    return ca.logical_type == pa.logical_type


def _validate_relationship(
    state: ModelState, r: Relationship, pk_by_entity: dict[str, str], for_publish: bool
) -> list[Finding]:
    out: list[Finding] = []
    if not r.name:
        out.append(_err("DM_NAME_INVALID", "Relationship name is empty", r.id))
    parent = state.entities.get(r.parent_entity_id)
    child = state.entities.get(r.child_entity_id)
    if parent is None or child is None:
        out.append(_err("DM_REF_MISSING", "Relationship end entity does not exist", r.id))
        return out
    if not _valid_end(r.parent_min, r.parent_max) or not _valid_end(r.child_min, r.child_max):
        out.append(_err("DM_CARDINALITY_INVALID", "End min/max is not a valid range", r.id))
        return out
    key = state.keys.get(r.referenced_key_id) if r.referenced_key_id else None
    if r.referenced_key_id and key is None:
        out.append(_err("DM_REF_MISSING", "Referenced key does not exist", r.id))
        return out
    if key is not None and key.entity_id != r.parent_entity_id:
        out.append(
            _err(
                "DM_FK_KEY_WRONG_ENTITY", "Referenced key is not on the parent entity", r.id, key.id
            )
        )
        return out
    children = [p.child_attribute_id for p in r.fk]
    if len(set(children)) != len(children):
        out.append(_err("DM_FK_DUP_MEMBER", "A child attribute is mapped twice", r.id))
    for p in r.fk:
        ca = state.attributes.get(p.child_attribute_id)
        pa = state.attributes.get(p.parent_attribute_id)
        if ca is None or pa is None:
            out.append(_err("DM_REF_MISSING", "FK member attribute does not exist", r.id))
            return out
        if ca.entity_id != r.child_entity_id:
            out.append(
                _err(
                    "DM_FK_CHILD_FOREIGN",
                    "FK child attribute is not on the child entity",
                    r.id,
                    ca.id,
                )
            )
        if pa.entity_id != r.parent_entity_id:
            out.append(
                _err(
                    "DM_FK_PARENT_FOREIGN",
                    "FK parent attribute is not on the parent entity",
                    r.id,
                    pa.id,
                )
            )
    if r.fk and key is None:
        out.append(_err("DM_FK_NO_KEY", "An FK mapping must reference a key", r.id))
    if key is not None and r.fk:
        if len(r.fk) != len(key.members):
            out.append(
                _err(
                    "DM_FK_ARITY",
                    f"FK maps {len(r.fk)} attribute(s); key has {len(key.members)}",
                    r.id,
                    key.id,
                )
            )
        elif tuple(p.parent_attribute_id for p in r.fk) != key.members:
            out.append(
                _err(
                    "DM_FK_ORDER",
                    "FK parent attributes do not follow the key's order",
                    r.id,
                    key.id,
                )
            )
    if r.fk and r.parent_max != 1:
        out.append(
            _err("DM_FK_PARENT_MAX", "A foreign key references exactly one parent row", r.id)
        )
    if r.identifying and r.parent_entity_id == r.child_entity_id:
        out.append(_err("DM_IDENTIFYING_SELF", "A self-relationship cannot be identifying", r.id))

    if not for_publish:
        return out
    if state.kind == "logical":
        if r.parent_max is None and r.child_max is None:
            out.append(
                _err(
                    "DM_MANY_TO_MANY",
                    "Resolve many-to-many through an associative entity",
                    r.id,
                    phase="publish",
                )
            )
        elif key is None or not r.fk:
            out.append(
                _err(
                    "DM_FK_MISSING",
                    "Logical relationship has no key/FK mapping",
                    r.id,
                    phase="publish",
                )
            )
    for p in r.fk:
        ca = state.attributes.get(p.child_attribute_id)
        pa = state.attributes.get(p.parent_attribute_id)
        if ca is None or pa is None:
            continue
        if not _same_type(ca, pa):
            out.append(
                _err(
                    "DM_FK_TYPE_MISMATCH",
                    f"{ca.name} type differs from {pa.name}",
                    r.id,
                    ca.id,
                    pa.id,
                    phase="publish",
                )
            )
        if not (r.parent_min_known and ca.nullable_known):
            continue  # an unknown on either side proves no contradiction
        if r.parent_min == 0 and not ca.nullable:
            out.append(
                _err(
                    "DM_FK_OPTIONAL_NOT_NULL",
                    f"Optional parent but {ca.name} is required",
                    r.id,
                    ca.id,
                    phase="publish",
                )
            )
        if r.parent_min >= 1 and ca.nullable:
            out.append(
                _err(
                    "DM_FK_MANDATORY_NULLABLE",
                    f"Mandatory parent but {ca.name} is nullable",
                    r.id,
                    ca.id,
                    phase="publish",
                )
            )
    if r.identifying:
        pk = state.keys.get(pk_by_entity.get(r.child_entity_id, ""))
        pk_members = set(pk.members) if pk else set()
        if any(p.child_attribute_id not in pk_members for p in r.fk) or not r.fk:
            out.append(
                _err(
                    "DM_IDENTIFYING_NOT_IN_PK",
                    "Identifying FK attributes must be in the child's PK",
                    r.id,
                    phase="publish",
                )
            )
        if r.parent_min_known and r.parent_min != 1:
            out.append(
                _err(
                    "DM_IDENTIFYING_OPTIONAL",
                    "Identifying parent must be mandatory",
                    r.id,
                    phase="publish",
                )
            )
    return out


def blocking(findings: Iterable[Finding]) -> list[Finding]:
    return [f for f in findings if f.severity == "error"]


# ---------------------------------------------------------------------------
# Canonical form, hash, diff, inverse, copy
# ---------------------------------------------------------------------------


def _rel_dict(r: Relationship) -> dict:
    d = asdict(r)
    d["fk"] = [asdict(p) for p in r.fk]
    return d


def _compact(collection: str, record: dict, used: list[bool], used_v3: list[bool]) -> dict:
    """Drop the extension fields still at their default; note when one is set."""
    for defaults, flag in (
        (EXTENSION_DEFAULTS.get(collection, {}), used),
        (CONCEPTUAL_DEFAULTS.get(collection, {}), used_v3),
    ):
        for name, default in defaults.items():
            if record.get(name) == default:
                record.pop(name, None)
            else:
                flag.append(True)
    return record


def _without_card_refs(record: dict) -> dict:
    """A relationship without its inventory provenance (the hash form)."""
    return {k: v for k, v in record.items() if k != "source_relation"}


def canonical(
    state: ModelState, *, include_traces: bool = True, include_card_refs: bool = True
) -> dict:
    """Deterministic, presentation-free representation of the semantics.

    Extension fields and the conceptual collections appear only when used, and
    ``schema_version`` is the lowest that holds them (1, 2 or 3): a model
    without them has exactly the canonical form it had before them.

    ``include_card_refs=False`` is the hash form: it leaves out every reference
    a transfer translates or a reader's scope may hide — trace mappings,
    context cards, a group's associated domain card, a relationship's source
    relation — and the cross-model links, which may not travel with the
    model. None of them moves the schema version there, so a model's hash is
    the same whichever of them a reader was allowed to export.
    """
    used: list[bool] = []
    used_v3: list[bool] = []

    def rows(collection: str, records: Iterable[Any], as_dict: Callable[[Any], dict]):
        return [
            _compact(collection, as_dict(r), used, used_v3)
            for r in sorted(records, key=lambda x: x.id)
        ]

    rel_dict = _rel_dict if include_card_refs else (lambda r: _without_card_refs(_rel_dict(r)))
    out: dict[str, Any] = {
        "schema_version": 1,
        "kind": state.kind,
        "entities": rows("entities", state.entities.values(), asdict),
        "attributes": rows("attributes", state.attributes.values(), asdict),
        "keys": rows(
            "keys", state.keys.values(), lambda k: {**asdict(k), "members": list(k.members)}
        ),
        "relationships": rows("relationships", state.relationships.values(), rel_dict),
    }
    if state.context_refs and include_card_refs:
        used_v3.append(True)
        out["context_refs"] = [
            asdict(c) for c in sorted(state.context_refs.values(), key=lambda x: x.id)
        ]
    if state.groups:
        used_v3.append(True)
        out["groups"] = [
            asdict(g) if include_card_refs else {**asdict(g), "domain_card_id": None}
            for g in sorted(state.groups.values(), key=lambda x: x.id)
        ]
    if state.links and include_card_refs:
        used_v3.append(True)
        out["links"] = [asdict(lk) for lk in sorted(state.links.values(), key=lambda x: x.id)]
    if used_v3:
        out["schema_version"] = SCHEMA_VERSION
    elif used:
        out["schema_version"] = 2
    if include_traces and include_card_refs:
        out["traces"] = [asdict(t) for t in sorted(state.traces.values(), key=lambda x: x.id)]
    return out


def semantic_hash(state: ModelState) -> str:
    """SHA-256 of the canonical semantics, excluding instance-local card ids.

    Trace mappings and the other card references name EA cards by
    instance-local id, which a transfer remaps; they are verified separately so
    the hash survives a move between instances (see ``canonical``).
    """
    blob = json.dumps(
        canonical(state, include_traces=False, include_card_refs=False),
        sort_keys=True,
        separators=(",", ":"),
    ).encode()
    return hashlib.sha256(blob).hexdigest()


def from_canonical(data: dict) -> ModelState:
    s = ModelState(kind=data.get("kind", "logical"))
    for e in data.get("entities", []):
        s.entities[e["id"]] = Entity(**e)
    for a in data.get("attributes", []):
        s.attributes[a["id"]] = Attribute(**a)
    for k in data.get("keys", []):
        s.keys[k["id"]] = Key(**{**k, "members": tuple(k["members"])})
    for r in data.get("relationships", []):
        s.relationships[r["id"]] = Relationship(
            **{**r, "fk": tuple(FkPair(**p) for p in r.get("fk", []))}
        )
    for t in data.get("traces", []):
        s.traces[t["id"]] = Trace(**t)
    for c in data.get("context_refs", []):
        s.context_refs[c["id"]] = ContextRef(**c)
    for g in data.get("groups", []):
        s.groups[g["id"]] = Group(**g)
    for lk in data.get("links", []):
        s.links[lk["id"]] = EntityLink(**lk)
    return s


@dataclass
class Diff:
    created: dict[str, list[str]] = field(default_factory=dict)
    updated: dict[str, list[str]] = field(default_factory=dict)
    deleted: dict[str, list[str]] = field(default_factory=dict)

    def is_empty(self) -> bool:
        return not any(self.created.values() or self.updated.values() or self.deleted.values())

    def counts(self) -> dict[str, int]:
        return {
            "created": sum(len(v) for v in self.created.values()),
            "updated": sum(len(v) for v in self.updated.values()),
            "deleted": sum(len(v) for v in self.deleted.values()),
        }


_COLLECTIONS = (
    "entities",
    "attributes",
    "keys",
    "relationships",
    "traces",
    "context_refs",
    "groups",
    "links",
)


def diff(before: ModelState, after: ModelState) -> Diff:
    d = Diff()
    for name in _COLLECTIONS:
        b, a = getattr(before, name), getattr(after, name)
        if b is a:
            continue
        d.created[name] = [k for k in a if k not in b]
        d.deleted[name] = [k for k in b if k not in a]
        d.updated[name] = [k for k in a if k in b and a[k] != b[k]]
    return d


def _put_op(name: str, rec: Any) -> dict:
    if name == "entities":
        return {"op": "entity.put", **asdict(rec)}
    if name == "attributes":
        return {"op": "attribute.put", **asdict(rec)}
    if name == "keys":
        return {"op": "key.put", **asdict(rec), "members": list(rec.members)}
    if name == "relationships":
        return {"op": "relationship.put", **_rel_dict(rec)}
    if name == "context_refs":
        return {"op": "context.put", **asdict(rec)}
    if name == "groups":
        return {"op": "group.put", **asdict(rec)}
    if name == "links":
        return {"op": "link.put", **asdict(rec)}
    return {"op": "trace.put", **asdict(rec)}


_DELETE_OP = {
    "entities": "entity.delete",
    "attributes": "attribute.delete",
    "keys": "key.delete",
    "relationships": "relationship.delete",
    "traces": "trace.delete",
    "context_refs": "context.delete",
    "groups": "group.delete",
    "links": "link.delete",
}


def inverse_ops(before: ModelState, after: ModelState) -> list[dict]:
    """Operations that turn ``after`` back into ``before`` (one undo unit).

    Order: remove what the batch created (dependants first), then restore
    what it deleted or changed (owners first), then set the exact attribute
    order of every entity whose sequence moved (``entity.reorder``).
    """
    d = diff(before, after)
    ops: list[dict] = []
    for name in (
        "links",
        "context_refs",
        "relationships",
        "traces",
        "keys",
        "attributes",
        "entities",
        "groups",
    ):
        for oid in d.created.get(name, []):
            # ``force``: the references these guards protect are restored by
            # the puts below; the batch result is still validated as a whole.
            op = {"op": _DELETE_OP[name], "id": oid, "force": True}
            if name == "entities":
                op["cascade"] = True
            ops.append(op)
    # Keys and FKs that the batch changed may reference attributes about to be
    # restored; relax them first, then restore everything owner-first.
    for name in (
        "groups",
        "entities",
        "attributes",
        "keys",
        "relationships",
        "traces",
        "context_refs",
        "links",
    ):
        recs = [
            getattr(before, name)[oid] for oid in d.deleted.get(name, []) + d.updated.get(name, [])
        ]
        ops.extend(_put_op(name, r) for r in recs)
    # Positions: one exact order per entity whose attribute sequence may have
    # moved. Only entities owning an attribute the batch touched can qualify,
    # so this stays proportional to the batch, not to the model.
    touched: set[str] = set()
    for aid in d.created.get("attributes", []) + d.updated.get("attributes", []):
        touched.add(after.attributes[aid].entity_id)
    for aid in d.deleted.get("attributes", []) + d.updated.get("attributes", []):
        touched.add(before.attributes[aid].entity_id)
    touched &= set(before.entities)
    if touched:
        before_rows = _rows_by_entity(before, touched)
        after_rows = _rows_by_entity(after, touched)
        for eid in sorted(touched):
            order = before_rows.get(eid, [])
            if eid not in after.entities or order != after_rows.get(eid, []):
                ops.append({"op": "entity.reorder", "id": eid, "attribute_ids": order})
    return ops


def _rows_by_entity(state: ModelState, entity_ids: set[str]) -> dict[str, list[str]]:
    """Attribute ids per entity in display order, for ``entity_ids`` only (one pass)."""
    grouped: dict[str, list[Attribute]] = {}
    for a in state.attributes.values():
        if a.entity_id in entity_ids:
            grouped.setdefault(a.entity_id, []).append(a)
    return {e: [a.id for a in sorted(rows, key=lambda x: x.ordinal)] for e, rows in grouped.items()}


def plan_copy(
    state: ModelState,
    entity_ids: Iterable[str],
    *,
    id_factory: Callable[[], str] = _new_id,
    name_suffix: str = " (copy)",
) -> tuple[list[dict], dict[str, str], list[str]]:
    """Create-ops duplicating ``entity_ids`` with fresh ids.

    Relationships with both ends inside the selection are copied with every id
    remapped (keys, FK members). Relationships reaching outside the selection
    are *not* copied and are returned for explicit treatment by the user.
    Traces to EA cards are not copied: a copy is a new design object.
    """
    selected = [e for e in entity_ids if e in state.entities]
    sel = set(selected)
    idmap: dict[str, str] = {}
    ops: list[dict] = []
    for eid in selected:
        e = state.entities[eid]
        idmap[eid] = id_factory()
        create = {
            "op": "entity.create",
            "id": idmap[eid],
            "name": e.name + name_suffix,
            "definition": e.definition,
        }
        if e.group_id:
            create["group_id"] = e.group_id
        ops.append(create)
        if state.kind == "conceptual":
            continue  # a conceptual copy carries no attributes or keys (D-5)
        for a in state.attributes_of(eid):
            idmap[a.id] = id_factory()
            ops.append(
                {
                    "op": "attribute.create",
                    "id": idmap[a.id],
                    "entity_id": idmap[eid],
                    "name": a.name,
                    "logical_type": a.logical_type,
                    "nullable": a.nullable,
                    "definition": a.definition,
                }
            )
    for k in state.keys.values():
        if k.entity_id in sel and state.kind != "conceptual":
            idmap[k.id] = id_factory()
            ops.append(
                {
                    "op": "key.set",
                    "id": idmap[k.id],
                    "entity_id": idmap[k.entity_id],
                    "kind": k.kind,
                    "name": k.name,
                    "members": [idmap[m] for m in k.members],
                }
            )
    external: list[str] = []
    for r in state.relationships.values():
        inside = r.parent_entity_id in sel, r.child_entity_id in sel
        if inside == (True, True) and state.kind == "conceptual":
            ops.append(
                {
                    "op": "relationship.create",
                    "id": id_factory(),
                    "name": r.name,
                    "parent_entity_id": idmap[r.parent_entity_id],
                    "child_entity_id": idmap[r.child_entity_id],
                    "parent_min": r.parent_min,
                    "parent_max": r.parent_max,
                    "child_min": r.child_min,
                    "child_max": r.child_max,
                    "directed": r.directed,
                    "reverse_name": r.reverse_name,
                    "cardinality_known": r.cardinality_known,
                }
            )
        elif inside == (True, True):
            ops.append(
                {
                    "op": "relationship.create",
                    "id": id_factory(),
                    "name": r.name,
                    "parent_entity_id": idmap[r.parent_entity_id],
                    "child_entity_id": idmap[r.child_entity_id],
                    "parent_min": r.parent_min,
                    "parent_max": r.parent_max,
                    "child_min": r.child_min,
                    "child_max": r.child_max,
                    "identifying": r.identifying,
                    "referenced_key_id": idmap.get(r.referenced_key_id)
                    if r.referenced_key_id
                    else None,
                    "fk_name": r.fk_name,
                    "fk": [
                        {
                            "child_attribute_id": idmap[p.child_attribute_id],
                            "parent_attribute_id": idmap[p.parent_attribute_id],
                        }
                        for p in r.fk
                    ],
                }
            )
        elif any(inside):
            external.append(r.id)
    return ops, idmap, external


# ---------------------------------------------------------------------------
# Notation
# ---------------------------------------------------------------------------


def end_phrase(lo: int, hi: int | None) -> str:
    if hi is None:
        return "one or many" if lo >= 1 else "zero or many"
    if lo == hi:
        return "exactly one" if lo == 1 else f"exactly {lo}"
    if lo == 0 and hi == 1:
        return "zero or one"
    return f"between {lo} and {hi}"


def crowsfoot_marker(lo: int, hi: int | None) -> str:
    """Marker id drawn at an end: one of zero-one, one-one, zero-many, one-many."""
    many = hi is None or hi > 1
    return f"{'one' if lo >= 1 else 'zero'}-{'many' if many else 'one'}"


def describe_relationship(state: ModelState, r: Relationship) -> str:
    parent = state.entities[r.parent_entity_id].name
    child = state.entities[r.child_entity_id].name
    if not r.cardinality_known:
        return f"How many {child} relate to each {parent}, and the reverse, is not stated."
    # An unknown minimum is a placeholder: say only the maximum, and that the rest is unknown.
    to_parent = (
        end_phrase(r.parent_min, r.parent_max)
        if r.parent_min_known
        else f"at most {'one' if r.parent_max == 1 else 'many'} (whether it must is unknown)"
    )
    return (
        f"Each {child} has {to_parent} {parent}; "
        f"each {parent} has {end_phrase(r.child_min, r.child_max)} {child}."
    )
