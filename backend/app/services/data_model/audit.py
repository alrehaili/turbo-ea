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
from app.services.data_model.semantic import Diff, ModelState, Relationship, end_phrase

# A definition is free text; the log keeps enough of it to recognise.
_TEXT_LIMIT = 200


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
        if old.definition != new.definition:
            out.append(
                item(
                    "data_entity.changed",
                    entity=new.name,
                    property="definition",
                    old=_text(old.definition),
                    new=_text(new.definition),
                )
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


def command_items(before: ModelState, after: ModelState, d: Diff) -> list[dict[str, Any]]:
    """One audit item per change a command batch made, uncapped."""
    added = set(d.created.get("entities", []))
    removed = set(d.deleted.get("entities", []))
    return [
        *_entity_items(before, after, d),
        *_attribute_items(before, after, d, added | removed),
        *_key_items(before, after, d, added | removed),
        *_relationship_items(before, after, d, removed),
        *_trace_items(before, after, d, removed),
    ]
