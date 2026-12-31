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
# groups, concept relationships, cross-model links). ``canonical`` emits the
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
# A concept relationship's cardinality at one end; None = not stated (never 0..*).
CARDINALITIES = frozenset({"0..1", "1", "0..*", "1..*"})
ORIGINS = frozenset({"manual", "inventory"})
# The hash form of a conceptual model that uses the Level 1 content (Q6). Logical,
# physical and legacy conceptual models keep the original form, so their hashes
# never move.
CONCEPTUAL_HASH_FORM = "conceptual-1"
# A link's kind fixes which level it starts from and which levels it may point
# to. A table may implement a concept directly, where there is no logical model.
# Every link points to a more conceptual level, so links cannot form a circle.
LINK_KINDS: dict[str, tuple[str, tuple[str, ...]]] = {
    "refines": ("logical", ("conceptual",)),
    "implements": ("physical", ("logical", "conceptual")),
}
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
# Conceptual-model fields on shared records (schema version 3), kept out the same way.
CONCEPTUAL_DEFAULTS: dict[str, dict[str, Any]] = {
    "entities": {"group_id": None},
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


@dataclass(frozen=True)
class ConceptRelationship:
    """A Level 1 relationship (WP-B3, plan §11.8 Q1).

    Each end is exactly one entity **or** one context card of the same model.
    ``origin`` says whether it was accepted from an inventory relation (whose
    natural key is ``relation_type`` + the two ``inventory_*_card_id``) or
    designed in the model; the server sets the provenance, never the client.
    Cardinality is only stated between two entities; None means not stated.
    """

    id: str
    name: str
    source_entity_id: str | None = None
    source_context_id: str | None = None
    target_entity_id: str | None = None
    target_context_id: str | None = None
    reverse_name: str | None = None
    definition: str | None = None
    directed: bool = True
    source_cardinality: str | None = None
    target_cardinality: str | None = None
    relation_type: str | None = None
    origin: str = "manual"
    inventory_source_card_id: str | None = None
    inventory_target_card_id: str | None = None
    inventory_fingerprint: str | None = None

    @property
    def source_end(self) -> str | None:
        return self.source_entity_id or self.source_context_id

    @property
    def target_end(self) -> str | None:
        return self.target_entity_id or self.target_context_id

    def touches(self, oid: str) -> bool:
        return oid in (
            self.source_entity_id,
            self.source_context_id,
            self.target_entity_id,
            self.target_context_id,
        )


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
    concept_relationships: dict[str, ConceptRelationship] = field(default_factory=dict)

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
            concept_relationships=dict(self.concept_relationships),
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
MAX_NAMESPACE = 300
MAX_NATIVE_TYPE = 200
# A column's size as designed or reported, with the range each value may have.
PHYSICAL_NUMBERS = {
    "length": (1, 2_147_483_647),
    "precision": (1, 1_000),
    "scale": (0, 1_000),
}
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
)
_GROUP_FIELDS = ("name", "description", "ordinal", "domain_card_id")
_CONTEXT_FIELDS = ("role", "ordinal")
_CREL_TEXT = ("name", "reverse_name", "definition")
_CREL_ENDS = ("source_entity_id", "source_context_id", "target_entity_id", "target_context_id")
_CREL_PROVENANCE = (
    "origin",
    "inventory_source_card_id",
    "inventory_target_card_id",
    "inventory_fingerprint",
)
# What ``concept_relationship.update`` may change. Ends and type only while the
# relationship is manual; provenance only through the server's stamping.
_CREL_FIELDS = (
    *_CREL_TEXT,
    *_CREL_ENDS,
    "directed",
    "source_cardinality",
    "target_cardinality",
    "relation_type",
    "inventory_fingerprint",
)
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


def _physical_only(s: ModelState, field_name: str, i: int) -> None:
    if s.kind != "physical":
        raise CommandError(
            [
                _err(
                    "DM_PHYSICAL_ONLY",
                    f"op {i}: {field_name} belongs to physical models",
                    path=field_name,
                )
            ]
        )


def _short_text(value: Any, limit: int, field_name: str, i: int) -> str | None:
    """A trimmed one-line value, ``None`` when blank; too long is refused."""
    text = _opt_text(value)
    if text is not None and len(text) > limit:
        raise CommandError(
            [
                _err(
                    "DM_VALUE_INVALID",
                    f"op {i}: {field_name} is longer than {limit} characters",
                    path=field_name,
                )
            ]
        )
    return text


def _physical_numbers(s: ModelState, physical: dict | None, op: dict, i: int) -> dict | None:
    """``physical`` with the length, precision and scale ``op`` names. ``None``
    clears one; every other key (what the source reported) stays as it was."""
    named = [f for f in PHYSICAL_NUMBERS if f in op]
    if not named:
        return physical
    out = dict(physical or {})
    for f in named:
        _physical_only(s, f, i)
        value = op[f]
        if value is None:
            out.pop(f, None)
            continue
        low, high = PHYSICAL_NUMBERS[f]
        if not low <= _int(value, i, f) <= high:
            raise CommandError(
                [_err("DM_VALUE_INVALID", f"op {i}: {f} must be from {low} to {high}", path=f)]
            )
        out[f] = value
    return out or None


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
        state.concept_relationships,
    ):
        if oid in m:
            raise CommandError([_err("DM_ID_EXISTS", f"op {i}: id {oid} already exists", oid)])


def _opt_id(value: Any, i: int, field_name: str) -> str | None:
    return _norm_id(value, i, field_name) if value else None


def _check_kind_rules(state: ModelState, op: dict, kind: str | None, i: int) -> None:
    """Op-based level rules: what a conceptual model refuses, and what only it takes.

    Checked per operation, never against the stored state, so legacy rows a
    conceptual model already holds never block an unrelated edit (D-5).
    """
    conceptual = state.kind == "conceptual"
    family = str(kind or "").split(".", 1)[0]
    if conceptual:
        if kind == "relationship.create":
            raise CommandError(
                [
                    _err(
                        "DM_CONCEPTUAL_RELATIONSHIP",
                        f"op {i}: a conceptual model draws relationships with "
                        "concept_relationship.create",
                    )
                ]
            )
        keyed = kind == "relationship.update" and (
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
    conceptual_only = family in ("context", "group", "concept_relationship") or bool(
        op.get("group_id")
    )
    if conceptual_only:
        raise CommandError(
            [
                _err(
                    "DM_CONCEPTUAL_ONLY",
                    f"op {i}: context cards, groups and concept relationships "
                    "belong to conceptual models",
                )
            ]
        )


def _same_card(existing: Any, card_id: str, i: int) -> None:
    """A trace or context card never changes which card it names (Q6).

    A different card is a different record: the hash form identifies these
    references by record id, so re-pointing one in place would go unseen.
    """
    if existing is not None and existing.card_id != card_id:
        raise CommandError(
            [
                _err(
                    "DM_REFERENCE_IMMUTABLE",
                    f"op {i}: a card reference cannot be re-pointed to another card",
                    existing.id,
                )
            ]
        )


def _opt_text(value: Any) -> str | None:
    if value is None:
        return None
    return str(value).strip() or None


def _crel_from_op(oid: str, op: dict, i: int) -> ConceptRelationship:
    """A whole concept relationship from a create / put op (fields as stored)."""
    return ConceptRelationship(
        oid,
        str(op.get("name", "")).strip(),
        source_entity_id=_opt_id(op.get("source_entity_id"), i, "source_entity_id"),
        source_context_id=_opt_id(op.get("source_context_id"), i, "source_context_id"),
        target_entity_id=_opt_id(op.get("target_entity_id"), i, "target_entity_id"),
        target_context_id=_opt_id(op.get("target_context_id"), i, "target_context_id"),
        reverse_name=_opt_text(op.get("reverse_name")),
        definition=op.get("definition"),
        directed=bool(op.get("directed", True)),
        source_cardinality=op.get("source_cardinality"),
        target_cardinality=op.get("target_cardinality"),
        relation_type=_opt_text(op.get("relation_type")),
        origin=str(op.get("origin") or "manual"),
        inventory_source_card_id=_opt_id(op.get("inventory_source_card_id"), i, "card"),
        inventory_target_card_id=_opt_id(op.get("inventory_target_card_id"), i, "card"),
        inventory_fingerprint=op.get("inventory_fingerprint"),
    )


def _crel_update(rel: ConceptRelationship, op: dict, i: int) -> ConceptRelationship:
    changes: dict[str, Any] = {f: op[f] for f in _CREL_FIELDS if f in op}
    inventory = rel.origin == "inventory"
    if inventory and any(f in changes for f in (*_CREL_ENDS, "relation_type")):
        raise CommandError(
            [
                _err(
                    "DM_INVENTORY_FIXED",
                    f"op {i}: an inventory relationship keeps its ends and type; "
                    "detach it first to redesign it",
                    rel.id,
                )
            ]
        )
    if "inventory_fingerprint" in changes and not inventory:
        raise CommandError(
            [_err("DM_PROVENANCE_INVALID", f"op {i}: a manual relationship has no provenance")]
        )
    for f in _CREL_ENDS:
        if f in changes:
            changes[f] = _opt_id(changes[f], i, f)
    if "name" in changes:
        changes["name"] = str(changes["name"]).strip()
    for f in ("reverse_name", "relation_type"):
        if f in changes:
            changes[f] = _opt_text(changes[f])
    if "directed" in changes:
        changes["directed"] = bool(changes["directed"])
    if op.get("detach_inventory"):
        # Explicit "keep as designed": provenance goes, the type and ends stay.
        changes.update(
            origin="manual",
            inventory_source_card_id=None,
            inventory_target_card_id=None,
            inventory_fingerprint=None,
        )
    return replace(rel, **changes)


# ---------------------------------------------------------------------------
# One function per operation. apply_ops was one 345-line if/elif chain: mutmut
# copies a whole function for each of its mutants, so its 1,749 mutants made an
# 808,000-line module that took 2.8 GB to import and ran the nightly out of
# memory. Each branch moved here unchanged.
# ---------------------------------------------------------------------------


def _op_entity_create(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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


def _op_entity_update(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    ent = _require(s.entities, oid, "DM_ENTITY_MISSING", "entity", i)
    changes: dict[str, Any] = {f: op[f] for f in _ENTITY_FIELDS if f in op}
    if "name" in changes:
        changes["name"] = str(changes["name"]).strip()
    if "group_id" in changes:
        changes["group_id"] = _opt_id(changes["group_id"], i, "group_id")
    if "namespace" in op:
        _physical_only(s, "namespace", i)
        changes["namespace"] = _short_text(op["namespace"], MAX_NAMESPACE, "namespace", i)
    s.entities[oid] = replace(ent, **changes)


def _op_entity_delete(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    _require(s.entities, oid, "DM_ENTITY_MISSING", "entity", i)
    rels = [
        r.id for r in s.relationships.values() if oid in (r.parent_entity_id, r.child_entity_id)
    ] + [r.id for r in s.concept_relationships.values() if r.touches(oid)]
    if rels and not op.get("cascade"):
        raise CommandError(
            [
                _err(
                    "DM_ENTITY_IN_RELATIONSHIP",
                    f"op {i}: entity takes part in relationships; "
                    "delete them first or pass cascade",
                    oid,
                    *rels,
                )
            ]
        )
    for rid in rels:
        s.relationships.pop(rid, None)
        s.concept_relationships.pop(rid, None)
    for kid in [k.id for k in s.keys.values() if k.entity_id == oid]:
        del s.keys[kid]
    for aid in [a.id for a in s.attributes.values() if a.entity_id == oid]:
        del s.attributes[aid]
    for tid in [t.id for t in s.traces.values() if t.entity_id == oid]:
        del s.traces[tid]
    for lid in [lk.id for lk in s.links.values() if lk.entity_id == oid]:
        del s.links[lid]
    del s.entities[oid]


def _op_attribute_create(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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
        _physical_numbers(s, _ext(op, existing, "physical", None), op, i),
    )
    _place(s, oid, op.get("ordinal"))


def _op_attribute_update(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    attr = _require(s.attributes, oid, "DM_ATTRIBUTE_MISSING", "attribute", i)
    changes = {f: op[f] for f in _ATTRIBUTE_FIELDS if f in op}
    if "name" in changes:
        changes["name"] = str(changes["name"]).strip()
    if "nullable" in changes:
        changes["nullable"] = bool(changes["nullable"])
        # Setting it is the modeller resolving what the source left unknown.
        changes["nullable_known"] = True
    if "native_type" in changes:
        changes["native_type"] = _short_text(
            changes["native_type"], MAX_NATIVE_TYPE, "native_type", i
        )
    physical = _physical_numbers(s, attr.physical, op, i)
    if physical and changes.get("native_type", attr.native_type) != attr.native_type:
        # What the source called the type no longer describes a type a person set.
        physical = {
            k: v for k, v in physical.items() if k not in ("data_type", "native_type_reported")
        }
    if physical != attr.physical:
        changes["physical"] = physical or None
    s.attributes[oid] = replace(attr, **changes)
    if "ordinal" in op:
        _place(s, oid, op["ordinal"])


def _op_attribute_move(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    _require(s.attributes, oid, "DM_ATTRIBUTE_MISSING", "attribute", i)
    _place(s, oid, op.get("ordinal"))


def _op_entity_reorder(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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


def _op_attribute_delete(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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


def _op_key_set(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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


def _op_key_delete(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    _require(s.keys, oid, "DM_KEY_MISSING", "key", i)
    refs = [r.id for r in s.relationships.values() if r.referenced_key_id == oid]
    if refs and not op.get("force"):
        raise CommandError([_err("DM_KEY_REFERENCED", f"op {i}: key referenced by FK", oid, *refs)])
    del s.keys[oid]


def _op_relationship_create(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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
    )


def _op_relationship_update(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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
    s.relationships[oid] = replace(rel, **changes)


def _op_relationship_delete(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    _require(s.relationships, oid, "DM_RELATIONSHIP_MISSING", "relationship", i)
    del s.relationships[oid]


def _op_trace_create(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id") or id_factory(), i, "id")
    if kind == "trace.create":
        _require_new(s, oid, i)
        created.append(oid)
    card_id = _norm_id(op.get("card_id"), i, "card_id")
    _same_card(s.traces.get(oid), card_id, i)
    s.traces[oid] = Trace(
        oid,
        _norm_id(op.get("entity_id"), i, "entity_id"),
        card_id,
        str(op.get("mapping_kind", "")),
        op.get("rationale"),
    )


def _op_trace_delete(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    _require(s.traces, oid, "DM_TRACE_MISSING", "trace", i)
    del s.traces[oid]


def _op_context_create(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id") or id_factory(), i, "id")
    if kind == "context.create":
        _require_new(s, oid, i)
        created.append(oid)
    card_id = _norm_id(op.get("card_id"), i, "card_id")
    _same_card(s.context_refs.get(oid), card_id, i)
    s.context_refs[oid] = ContextRef(
        oid,
        card_id,
        str(op.get("role", "context")),
        _int(op.get("ordinal", 0), i, "ordinal"),
    )


def _op_context_update(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    ref = _require(s.context_refs, oid, "DM_CONTEXT_MISSING", "context card", i)
    changes = {f: op[f] for f in _CONTEXT_FIELDS if f in op}
    if "ordinal" in changes:
        changes["ordinal"] = _int(changes["ordinal"], i, "ordinal")
    s.context_refs[oid] = replace(ref, **changes)


def _op_context_delete(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    _require(s.context_refs, oid, "DM_CONTEXT_MISSING", "context card", i)
    rels = [r.id for r in s.concept_relationships.values() if r.touches(oid)]
    if rels and not op.get("cascade"):
        raise CommandError(
            [
                _err(
                    "DM_CONTEXT_IN_RELATIONSHIP",
                    f"op {i}: context card takes part in relationships; "
                    "delete them first or pass cascade",
                    oid,
                    *rels,
                )
            ]
        )
    for rid in rels:
        del s.concept_relationships[rid]
    del s.context_refs[oid]


def _op_concept_relationship_create(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id") or id_factory(), i, "id")
    if kind == "concept_relationship.create":
        _require_new(s, oid, i)
        created.append(oid)
    s.concept_relationships[oid] = _crel_from_op(oid, op, i)


def _op_concept_relationship_update(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    rel = _require(s.concept_relationships, oid, "DM_RELATIONSHIP_MISSING", "relationship", i)
    s.concept_relationships[oid] = _crel_update(rel, op, i)


def _op_concept_relationship_delete(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    _require(s.concept_relationships, oid, "DM_RELATIONSHIP_MISSING", "relationship", i)
    del s.concept_relationships[oid]


def _op_group_create(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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


def _op_group_update(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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


def _op_group_delete(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    _require(s.groups, oid, "DM_GROUP_MISSING", "group", i)
    # Members become ungrouped; nothing else goes with a group.
    for e in [e for e in s.entities.values() if e.group_id == oid]:
        s.entities[e.id] = replace(e, group_id=None)
    del s.groups[oid]


def _op_link_create(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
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


def _op_link_delete(
    s: ModelState, op: dict, kind: str, i: int, id_factory: Callable[[], str], created: list[str]
) -> None:
    oid = _norm_id(op.get("id"), i, "id")
    _require(s.links, oid, "DM_LINK_MISSING", "link", i)
    del s.links[oid]


def _op_handler(kind: str) -> Callable[..., None] | None:
    # Built in a function, not at module level, so mutmut still mutates the
    # operation names here as it did in the old if/elif chain.
    handlers: dict[str, Callable[..., None]] = {
        "entity.create": _op_entity_create,
        "entity.put": _op_entity_create,
        "entity.update": _op_entity_update,
        "entity.delete": _op_entity_delete,
        "attribute.create": _op_attribute_create,
        "attribute.put": _op_attribute_create,
        "attribute.update": _op_attribute_update,
        "attribute.move": _op_attribute_move,
        "entity.reorder": _op_entity_reorder,
        "attribute.delete": _op_attribute_delete,
        "key.set": _op_key_set,
        "key.put": _op_key_set,
        "key.delete": _op_key_delete,
        "relationship.create": _op_relationship_create,
        "relationship.put": _op_relationship_create,
        "relationship.update": _op_relationship_update,
        "relationship.delete": _op_relationship_delete,
        "trace.create": _op_trace_create,
        "trace.put": _op_trace_create,
        "trace.delete": _op_trace_delete,
        "context.create": _op_context_create,
        "context.put": _op_context_create,
        "context.update": _op_context_update,
        "context.delete": _op_context_delete,
        "concept_relationship.create": _op_concept_relationship_create,
        "concept_relationship.put": _op_concept_relationship_create,
        "concept_relationship.update": _op_concept_relationship_update,
        "concept_relationship.delete": _op_concept_relationship_delete,
        "group.create": _op_group_create,
        "group.put": _op_group_create,
        "group.update": _op_group_update,
        "group.delete": _op_group_delete,
        "link.create": _op_link_create,
        "link.put": _op_link_create,
        "link.delete": _op_link_delete,
    }
    return handlers.get(kind)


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
        # Only a str can name an operation; anything else is unknown, as before.
        handler = _op_handler(kind) if isinstance(kind, str) else None
        if handler is None:
            raise CommandError([_err("DM_OP_UNKNOWN", f"op {i}: unknown operation {kind!r}")])
        handler(s, op, kind, i, id_factory, created)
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

    seen_traces: dict[tuple[str, str, str], str] = {}
    for t in state.traces.values():
        first = seen_traces.setdefault((t.entity_id, t.card_id, t.mapping_kind), t.id)
        if first != t.id:
            out.append(
                _err("DM_TRACE_DUPLICATE", "The element is already linked to that card", t.id)
            )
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
    out.extend(_validate_concept_relationships(state))
    seen_links: dict[tuple[str, str, str, str], str] = {}
    for lk in state.links.values():
        first = seen_links.setdefault(
            (lk.entity_id, lk.to_model_id, lk.to_entity_id, lk.kind), lk.id
        )
        if first != lk.id:
            out.append(
                _err("DM_LINK_DUPLICATE", "The element already has a link to that element", lk.id)
            )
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


def _validate_concept_relationships(state: ModelState) -> list[Finding]:
    """Structure of every concept relationship; the inventory is checked by the service."""
    out: list[Finding] = []
    accepted: dict[tuple, str] = {}
    for r in state.concept_relationships.values():
        for side in ("source", "target"):
            ent, ctx = getattr(r, f"{side}_entity_id"), getattr(r, f"{side}_context_id")
            if (ent is None) == (ctx is None):
                out.append(
                    _err("DM_END_INVALID", f"The {side} end needs one entity or context card", r.id)
                )
            elif ent is not None and ent not in state.entities:
                out.append(_err("DM_REF_MISSING", f"The {side} entity does not exist", r.id))
            elif ctx is not None and ctx not in state.context_refs:
                out.append(_err("DM_REF_MISSING", f"The {side} context card does not exist", r.id))
        if not r.name or len(r.name) > MAX_NAME:
            out.append(_err("DM_NAME_INVALID", "Relationship name is empty or too long", r.id))
        if r.reverse_name is not None and len(r.reverse_name) > MAX_NAME:
            out.append(_err("DM_NAME_INVALID", "Reverse name is too long", r.id))
        for side in ("source", "target"):
            value = getattr(r, f"{side}_cardinality")
            if value is not None and value not in CARDINALITIES:
                out.append(_err("DM_CARDINALITY_INVALID", f"Unknown cardinality {value!r}", r.id))
        both_entities = r.source_entity_id is not None and r.target_entity_id is not None
        if (r.source_cardinality or r.target_cardinality) and not both_entities:
            out.append(
                _err(
                    "DM_CARDINALITY_CONTEXT",
                    "Cardinality is only stated between two concepts",
                    r.id,
                )
            )
        if r.origin not in ORIGINS:
            out.append(_err("DM_PROVENANCE_INVALID", f"Unknown origin {r.origin!r}", r.id))
        elif r.origin == "manual" and any(
            (r.inventory_source_card_id, r.inventory_target_card_id, r.inventory_fingerprint)
        ):
            out.append(
                _err("DM_PROVENANCE_INVALID", "A manual relationship has no provenance", r.id)
            )
        elif r.origin == "inventory" and not r.relation_type:
            out.append(
                _err("DM_PROVENANCE_INVALID", "An inventory relationship needs its type", r.id)
            )
        if r.relation_type and not r.directed:
            out.append(_err("DM_DIRECTION_INVALID", "A typed relationship is directed", r.id))
        if r.source_context_id and r.target_context_id and not r.relation_type:
            out.append(
                _err(
                    "DM_CONTEXT_PAIR_UNTYPED",
                    "A relationship between two context cards needs a relation type",
                    r.id,
                )
            )
        if r.origin == "inventory" and r.inventory_source_card_id and r.inventory_target_card_id:
            key = (r.relation_type, r.inventory_source_card_id, r.inventory_target_card_id)
            if key in accepted:
                out.append(
                    _err(
                        "DM_RELATIONSHIP_DUPLICATE",
                        "An inventory relation is in the model twice",
                        r.id,
                        accepted[key],
                    )
                )
            accepted[key] = r.id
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
        *_advisory(
            "DM_PROVENANCE_UNAVAILABLE",
            "Inventory relationships whose source cards are no longer available",
            sorted(
                r.id
                for r in state.concept_relationships.values()
                if r.origin == "inventory"
                and not (r.inventory_source_card_id and r.inventory_target_card_id)
            ),
        ),
    ]


def design_advisories(state: ModelState) -> list[Finding]:
    """What a logical or physical model leaves open towards the other levels.

    Information for the person designing it, asked for by a check of the model
    (``service.full_validation``). No level is mandatory, so none of these ever
    blocks a publication, and a catalog preview does not list them.
    """
    if state.kind == "conceptual":
        return []
    linked = {lk.entity_id for lk in state.links.values()}
    real = [e for e in state.entities.values() if not (e.source_ref or {}).get("boundary")]
    unlinked = sorted(e.id for e in real if e.id not in linked)
    if state.kind == "logical":
        traced = {t.entity_id for t in state.traces.values()}
        return [
            *_advisory("DM_ENTITY_UNREFINED", "Entities linked to no concept", unlinked),
            *_advisory(
                "DM_ENTITY_UNTRACED",
                "Entities not linked to an inventory card",
                sorted(e.id for e in real if e.id not in traced),
            ),
        ]
    keyed = {k.entity_id for k in state.keys.values() if k.kind == "primary"}
    return [
        *_advisory(
            "DM_TABLE_UNIMPLEMENTED", "Tables that implement no entity or concept", unlinked
        ),
        *_advisory(
            "DM_TABLE_KEY_MISSING",
            "Tables without a primary key",
            sorted(e.id for e in real if e.id not in keyed),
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
    # A column with no native database type describes the data but is not yet an
    # implementable design (assessment F06). A warning, never blocking, and the
    # type is never inferred.
    no_native = sorted(a.id for a in attrs if not (a.native_type or "").strip())
    native_missing = (
        [
            Finding(
                "DM_NATIVE_TYPE_MISSING",
                "warning",
                "advisory",
                f"{len(no_native)} column(s) have no native database type; the model "
                "describes the data but is not an implementable database design yet",
                tuple(no_native),
            )
        ]
        if no_native
        else []
    )
    return [
        *native_missing,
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


_CREL_CARD_FIELDS = ("inventory_source_card_id", "inventory_target_card_id")


def uses_conceptual_content(state: ModelState) -> bool:
    """Whether a model holds Level 1 content (and so takes the conceptual hash form)."""
    return state.kind == "conceptual" and bool(
        state.context_refs
        or state.groups
        or state.concept_relationships
        or any(e.group_id for e in state.entities.values())
    )


def hash_form(state: ModelState) -> str:
    """``original`` for every model the conceptual form must not touch (Q6)."""
    return CONCEPTUAL_HASH_FORM if uses_conceptual_content(state) else "original"


def canonical(
    state: ModelState, *, include_traces: bool = True, include_card_refs: bool = True
) -> dict:
    """Deterministic, presentation-free representation of the semantics.

    Extension fields and the conceptual collections appear only when used, and
    ``schema_version`` is the lowest that holds them (1, 2 or 3): a model
    without them has exactly the canonical form it had before them.

    ``include_card_refs=False`` is the hash form: it leaves out every card id
    (a transfer translates them) and the cross-model links (they may not
    travel). For a model in the conceptual hash form (``hash_form``) it keeps
    a card-free skeleton of what those references mean — which context cards,
    traces and inventory acceptances there are, by record id — so adding a
    context card or accepting an inventory relation changes the hash while a
    transfer's id remapping does not (Q6). Every other model has exactly the
    hash form it had before the conceptual content existed.
    """
    used: list[bool] = []
    used_v3: list[bool] = []

    def rows(collection: str, records: Iterable[Any], as_dict: Callable[[Any], dict]):
        return [
            _compact(collection, as_dict(r), used, used_v3)
            for r in sorted(records, key=lambda x: x.id)
        ]

    skeleton = not include_card_refs and uses_conceptual_content(state)
    out: dict[str, Any] = {
        "schema_version": 1,
        "kind": state.kind,
        "entities": rows("entities", state.entities.values(), asdict),
        "attributes": rows("attributes", state.attributes.values(), asdict),
        "keys": rows(
            "keys", state.keys.values(), lambda k: {**asdict(k), "members": list(k.members)}
        ),
        "relationships": rows("relationships", state.relationships.values(), _rel_dict),
    }
    if state.context_refs and (include_card_refs or skeleton):
        used_v3.append(True)
        out["context_refs"] = [
            asdict(c) if include_card_refs else {"id": c.id, "role": c.role, "ordinal": c.ordinal}
            for c in sorted(state.context_refs.values(), key=lambda x: x.id)
        ]
    if state.groups:
        used_v3.append(True)
        out["groups"] = [
            asdict(g)
            if include_card_refs
            else (
                {**asdict(g), "domain_card_id": None, "domain_associated": bool(g.domain_card_id)}
                if skeleton
                else {**asdict(g), "domain_card_id": None}
            )
            for g in sorted(state.groups.values(), key=lambda x: x.id)
        ]
    if state.concept_relationships:
        used_v3.append(True)
        out["concept_relationships"] = [
            asdict(r)
            if include_card_refs
            else {k: v for k, v in asdict(r).items() if k not in _CREL_CARD_FIELDS}
            for r in sorted(state.concept_relationships.values(), key=lambda x: x.id)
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
    if skeleton:
        out["hash_form"] = CONCEPTUAL_HASH_FORM
        out["traces"] = [
            {"id": t.id, "entity_id": t.entity_id, "mapping_kind": t.mapping_kind}
            for t in sorted(state.traces.values(), key=lambda x: x.id)
        ]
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
    for r in data.get("concept_relationships", []):
        s.concept_relationships[r["id"]] = ConceptRelationship(**r)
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
    "concept_relationships",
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
    if name == "concept_relationships":
        return {"op": "concept_relationship.put", **asdict(rec)}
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
    "concept_relationships": "concept_relationship.delete",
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
        "concept_relationships",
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
            if name in ("entities", "context_refs"):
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
        "concept_relationships",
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
        if inside == (True, True) and state.kind != "conceptual":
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
    for cr in state.concept_relationships.values():
        ends = (cr.source_entity_id, cr.target_entity_id)
        if not any(e in sel for e in ends if e):
            continue
        # A copy is a new design object with no trace, so it cannot hold an
        # inventory relation: those stay with the original, listed for the user.
        if cr.origin == "inventory" or any(e and e not in sel for e in ends):
            external.append(cr.id)
            continue
        rec = asdict(cr)
        rec.update(
            id=id_factory(),
            source_entity_id=idmap.get(cr.source_entity_id) if cr.source_entity_id else None,
            target_entity_id=idmap.get(cr.target_entity_id) if cr.target_entity_id else None,
        )
        for f in _CREL_PROVENANCE:
            rec.pop(f, None)
        ops.append({"op": "concept_relationship.create", **rec})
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
