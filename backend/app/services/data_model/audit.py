"""What a Data Model Designer edit changed, as Security & admin log items.

A command batch is compared before/after (``semantic.diff``) and every change a
person would name becomes one item: *entity "Customer" added*, *attribute
"email" on "Customer": type changed from string to text*, *relationship
"places" removed*. Things are named by their names, never by their ids, so the
log reads without the model at hand.

The attributes and keys of an entity added in the same batch, and everything
that goes with an entity removed in it (attributes, keys, relationships, card
links), are not listed again: the entity line says it. A relationship or card
link made for a new entity is listed, since the entity line does not say it.
An attribute's position (``ordinal``) is layout, not content, and is not
reported. Every function is pure and orders its output deterministically.
"""

from __future__ import annotations

from typing import Any

from app.services.audit_changes import item
from app.services.data_model.semantic import (
    ConceptRelationship,
    Diff,
    ModelState,
    Relationship,
    end_phrase,
)

# A definition is free text; the log keeps enough of it to recognise.
_TEXT_LIMIT = 200
_SIZES = ("length", "precision", "scale")


def _text(value: str | None) -> str | None:
    if value is None or len(value) <= _TEXT_LIMIT:
        return value
    return value[: _TEXT_LIMIT - 1] + "…"


def _entity_name(state: ModelState, entity_id: str) -> str:
    entity = state.entities.get(entity_id)
    return entity.name if entity is not None else entity_id


def _attribute_names(state: ModelState, attribute_ids: Any) -> list[str]:
    return [
        state.attributes[a].name if a in state.attributes else str(a) for a in attribute_ids or ()
    ]


def _cardinality(lo: int, hi: int | None) -> str:
    return end_phrase(lo, hi)


def _fk_columns(state: ModelState, r: Relationship) -> list[str]:
    return [
        f"{_attribute_names(state, [p.child_attribute_id])[0]} → "
        f"{_attribute_names(state, [p.parent_attribute_id])[0]}"
        for p in r.fk
    ]


def _key_name(state: ModelState, key_id: str | None) -> str | None:
    if key_id is None:
        return None
    key = state.keys.get(key_id)
    return key.name if key is not None else key_id


def _entity_items(before: ModelState, after: ModelState, d: Diff) -> list[dict[str, Any]]:
    out = [
        item("data_entity.added", entity=after.entities[eid].name)
        for eid in d.created.get("entities", [])
    ]
    out += [
        item("data_entity.removed", entity=before.entities[eid].name)
        for eid in d.deleted.get("entities", [])
    ]
    for eid in d.updated.get("entities", []):
        old, new = before.entities[eid], after.entities[eid]
        if old.name != new.name:
            out.append(item("data_entity.renamed", old=old.name, new=new.name))
        for prop, was, now in (
            ("definition", _text(old.definition), _text(new.definition)),
            ("namespace", old.namespace, new.namespace),
        ):
            if was != now:
                out.append(
                    item("data_entity.changed", entity=new.name, property=prop, old=was, new=now)
                )
    return out


def _attribute_items(
    before: ModelState, after: ModelState, d: Diff, skip: set[str]
) -> list[dict[str, Any]]:
    out = []
    for aid in d.created.get("attributes", []):
        a = after.attributes[aid]
        if a.entity_id not in skip:
            out.append(
                item(
                    "data_attribute.added",
                    attribute=a.name,
                    entity=_entity_name(after, a.entity_id),
                    type=a.logical_type,
                )
            )
    for aid in d.deleted.get("attributes", []):
        a = before.attributes[aid]
        if a.entity_id not in skip:
            out.append(
                item(
                    "data_attribute.removed",
                    attribute=a.name,
                    entity=_entity_name(before, a.entity_id),
                )
            )
    for aid in d.updated.get("attributes", []):
        old, new = before.attributes[aid], after.attributes[aid]
        entity = _entity_name(after, new.entity_id)
        if old.name != new.name:
            out.append(item("data_attribute.renamed", entity=entity, old=old.name, new=new.name))
        for prop, was, now in (
            ("logical_type", old.logical_type, new.logical_type),
            ("nullable", old.nullable, new.nullable),
            ("definition", _text(old.definition), _text(new.definition)),
            ("native_type", old.native_type, new.native_type),
            *((f, (old.physical or {}).get(f), (new.physical or {}).get(f)) for f in _SIZES),
        ):
            if was != now:
                out.append(
                    item(
                        "data_attribute.changed",
                        attribute=new.name,
                        entity=entity,
                        property=prop,
                        old=was,
                        new=now,
                    )
                )
    return out


def _key_items(
    before: ModelState, after: ModelState, d: Diff, skip: set[str]
) -> list[dict[str, Any]]:
    out = []
    for kid in d.created.get("keys", []):
        k = after.keys[kid]
        if k.entity_id not in skip:
            out.append(
                item(
                    "data_key.added",
                    key=k.name,
                    entity=_entity_name(after, k.entity_id),
                    members=_attribute_names(after, k.members),
                )
            )
    for kid in d.deleted.get("keys", []):
        k = before.keys[kid]
        if k.entity_id not in skip:
            out.append(
                item("data_key.removed", key=k.name, entity=_entity_name(before, k.entity_id))
            )
    for kid in d.updated.get("keys", []):
        old, new = before.keys[kid], after.keys[kid]
        entity = _entity_name(after, new.entity_id)
        for prop, was, now in (
            ("name", old.name, new.name),
            (
                "members",
                _attribute_names(before, old.members),
                _attribute_names(after, new.members),
            ),
        ):
            if was != now:
                out.append(
                    item(
                        "data_key.changed",
                        key=new.name,
                        entity=entity,
                        property=prop,
                        old=was,
                        new=now,
                    )
                )
    return out


def _relationship_props(state: ModelState, r: Relationship) -> dict[str, Any]:
    return {
        "name": r.name,
        "parent_cardinality": _cardinality(r.parent_min, r.parent_max),
        "child_cardinality": _cardinality(r.child_min, r.child_max),
        "identifying": r.identifying,
        "referenced_key": _key_name(state, r.referenced_key_id),
        "fk_name": r.fk_name,
        "fk_columns": _fk_columns(state, r),
    }


def _relationship_items(
    before: ModelState, after: ModelState, d: Diff, skip: set[str]
) -> list[dict[str, Any]]:
    out = []

    def ends(state: ModelState, r: Relationship) -> dict[str, str]:
        return {
            "parent": _entity_name(state, r.parent_entity_id),
            "child": _entity_name(state, r.child_entity_id),
        }

    for rid in d.created.get("relationships", []):
        r = after.relationships[rid]
        out.append(item("data_relationship.added", relationship=r.name, **ends(after, r)))
    for rid in d.deleted.get("relationships", []):
        r = before.relationships[rid]
        if not {r.parent_entity_id, r.child_entity_id} & skip:
            out.append(item("data_relationship.removed", relationship=r.name, **ends(before, r)))
    for rid in d.updated.get("relationships", []):
        old, new = before.relationships[rid], after.relationships[rid]
        was, now = _relationship_props(before, old), _relationship_props(after, new)
        for prop in was:
            if was[prop] != now[prop]:
                out.append(
                    item(
                        "data_relationship.changed",
                        relationship=new.name,
                        property=prop,
                        old=was[prop],
                        new=now[prop],
                    )
                )
    return out


def _trace_items(
    before: ModelState, after: ModelState, d: Diff, skip: set[str]
) -> list[dict[str, Any]]:
    # A trace links an entity to an EA card. The card is not named: the log is
    # read by people whose card read scope this module cannot know.
    out = []
    for tid in d.created.get("traces", []):
        t = after.traces[tid]
        out.append(
            item(
                "data_trace.added", entity=_entity_name(after, t.entity_id), mapping=t.mapping_kind
            )
        )
    for tid in d.deleted.get("traces", []):
        t = before.traces[tid]
        if t.entity_id not in skip:
            out.append(
                item(
                    "data_trace.removed",
                    entity=_entity_name(before, t.entity_id),
                    mapping=t.mapping_kind,
                )
            )
    return out


def _group_items(before: ModelState, after: ModelState, d: Diff) -> list[dict[str, Any]]:
    out = [
        item("data_group.added", group=after.groups[gid].name)
        for gid in d.created.get("groups", [])
    ]
    out += [
        item("data_group.removed", group=before.groups[gid].name)
        for gid in d.deleted.get("groups", [])
    ]
    for gid in d.updated.get("groups", []):
        old, new = before.groups[gid], after.groups[gid]
        if old.name != new.name:
            out.append(item("data_group.renamed", old=old.name, new=new.name))
        if old.ordinal != new.ordinal:
            out.append(
                item(
                    "data_group.changed",
                    group=new.name,
                    property="order",
                    old=old.ordinal,
                    new=new.ordinal,
                )
            )
        if old.description != new.description:
            out.append(
                item(
                    "data_group.changed",
                    group=new.name,
                    property="description",
                    old=_text(old.description),
                    new=_text(new.description),
                )
            )
        if old.domain_card_id != new.domain_card_id:
            # The domain card is not named, as for traces: the log's reader's
            # card scope is not known here.
            out.append(
                item(
                    "data_group.changed",
                    group=new.name,
                    property="domain_association",
                    old=old.domain_card_id is not None,
                    new=new.domain_card_id is not None,
                )
            )
    # Membership: an entity moved into or out of a group (not for an entity
    # added or removed in the batch — its own line says it).
    for eid in d.updated.get("entities", []):
        old_e, new_e = before.entities[eid], after.entities[eid]
        if old_e.group_id == new_e.group_id:
            continue
        if old_e.group_id and old_e.group_id in before.groups:
            out.append(
                item(
                    "data_group.member_removed",
                    group=before.groups[old_e.group_id].name,
                    entity=new_e.name,
                )
            )
        if new_e.group_id and new_e.group_id in after.groups:
            out.append(
                item(
                    "data_group.member_added",
                    group=after.groups[new_e.group_id].name,
                    entity=new_e.name,
                )
            )
    return out


def _context_items(before: ModelState, after: ModelState, d: Diff) -> list[dict[str, Any]]:
    # The card itself is not named (see ``_trace_items``); its role is.
    out = [
        item("data_context.added", role=after.context_refs[cid].role)
        for cid in d.created.get("context_refs", [])
    ]
    out += [
        item("data_context.removed", role=before.context_refs[cid].role)
        for cid in d.deleted.get("context_refs", [])
    ]
    for cid in d.updated.get("context_refs", []):
        old, new = before.context_refs[cid], after.context_refs[cid]
        if old.role != new.role:
            out.append(item("data_context.changed", property="role", old=old.role, new=new.role))
    return out


def _link_items(
    before: ModelState, after: ModelState, d: Diff, skip: set[str]
) -> list[dict[str, Any]]:
    out = []
    for lid in d.created.get("links", []):
        lk = after.links[lid]
        out.append(
            item("data_link.added", entity=_entity_name(after, lk.entity_id), link_kind=lk.kind)
        )
    for lid in d.deleted.get("links", []):
        lk = before.links[lid]
        if lk.entity_id not in skip:
            out.append(
                item(
                    "data_link.removed",
                    entity=_entity_name(before, lk.entity_id),
                    link_kind=lk.kind,
                )
            )
    for lid in d.updated.get("links", []):
        old, new = before.links[lid], after.links[lid]
        if old.to_revision_number != new.to_revision_number:
            out.append(
                item(
                    "data_link.changed",
                    entity=_entity_name(after, new.entity_id),
                    property="pinned_revision",
                    old=old.to_revision_number,
                    new=new.to_revision_number,
                )
            )
    return out


_CREL_PROPS = (
    "name",
    "reverse_name",
    "definition",
    "directed",
    "source_cardinality",
    "target_cardinality",
)


def _crel_value(r: ConceptRelationship, prop: str) -> Any:
    value = getattr(r, prop)
    return _text(value) if prop == "definition" else value


def _concept_relationship_items(
    before: ModelState, after: ModelState, d: Diff, skip: set[str]
) -> list[dict[str, Any]]:
    out = []
    for rid in d.created.get("concept_relationships", []):
        r = after.concept_relationships[rid]
        out.append(item("data_concept_relationship.added", relationship=r.name, origin=r.origin))
    for rid in d.deleted.get("concept_relationships", []):
        r = before.concept_relationships[rid]
        if not ({r.source_end, r.target_end} & skip):
            out.append(
                item("data_concept_relationship.removed", relationship=r.name, origin=r.origin)
            )
    for rid in d.updated.get("concept_relationships", []):
        old, new = before.concept_relationships[rid], after.concept_relationships[rid]
        if old.origin == "inventory" and new.origin == "manual":
            out.append(item("data_concept_relationship.detached", relationship=new.name))
        elif new.origin == "inventory" and old.inventory_fingerprint != new.inventory_fingerprint:
            out.append(item("data_concept_relationship.accepted", relationship=new.name))
        if (old.source_end, old.target_end, old.relation_type) != (
            new.source_end,
            new.target_end,
            new.relation_type,
        ):
            out.append(item("data_concept_relationship.redesigned", relationship=new.name))
        for prop in _CREL_PROPS:
            was, now = _crel_value(old, prop), _crel_value(new, prop)
            if was != now:
                out.append(
                    item(
                        "data_concept_relationship.changed",
                        relationship=new.name,
                        property=prop,
                        old=was,
                        new=now,
                    )
                )
    return out


def command_items(before: ModelState, after: ModelState, d: Diff) -> list[dict[str, Any]]:
    """One audit item per change a command batch made, uncapped."""
    added = set(d.created.get("entities", []))
    removed = set(d.deleted.get("entities", []))
    removed_ctx = set(d.deleted.get("context_refs", []))
    return [
        *_entity_items(before, after, d),
        *_attribute_items(before, after, d, added | removed),
        *_key_items(before, after, d, added | removed),
        *_relationship_items(before, after, d, removed),
        *_trace_items(before, after, d, removed),
        *_group_items(before, after, d),
        *_context_items(before, after, d),
        *_link_items(before, after, d, removed),
        *_concept_relationship_items(before, after, d, removed | removed_ctx),
    ]
