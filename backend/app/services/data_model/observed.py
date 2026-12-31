"""What an observed model may not say differently from its source.

A model reverse-engineered from a catalog records what a database *is*. While
its state is ``observed``, the facts the catalog stated are read-only: a
table's name, schema and source, its columns with their native types, sizes
and order, the nullability the source reported, its keys and its foreign keys.
Declaring the model current, target or transition (``service.update_model``,
which asks for ``data_models.publish``) turns it into a design, and the guard
no longer applies.

Everything a person adds *about* the observed structure stays editable:
definitions, the logical type of a column, the nullability the source left
open, the names the catalog did not report, cards, links and layout. A table
may also leave the model, whole.

The rules compare the two states of a command, never its operations, so an
undo, a paste and a put are held to the same facts. A field may always change
*to* what the source said.
"""

from __future__ import annotations

from dataclasses import replace
from typing import Any

from app.services.data_model.errors import ServiceError
from app.services.data_model.semantic import Diff, ModelState

# How the source came to say a column is nullable (``catalog/normalized.py``).
_UNSTATED = (None, "unknown")


def locked(ids: list[str]) -> ServiceError:
    return ServiceError(
        409,
        "DM_OBSERVED_LOCKED",
        "This model records what was read from the source; declare it a design to change its "
        "structure",
        object_ids=ids,
    )


def facts_in(state: ModelState) -> ModelState:
    """The observed facts as ``state`` holds them, for when the catalog read is
    not at hand (a model imported from a file)."""
    sourced = {e.id for e in state.entities.values() if e.source_ref}
    return ModelState(
        kind=state.kind,
        entities={i: e for i, e in state.entities.items() if i in sourced},
        attributes={
            i: replace(a, nullable_known=(a.physical or {}).get("nullable_basis") not in _UNSTATED)
            for i, a in state.attributes.items()
            if a.entity_id in sourced
        },
        keys={i: k for i, k in state.keys.items() if k.entity_id in sourced},
        relationships={i: r for i, r in state.relationships.items() if r.source_ref},
    )


def _differs(old: Any, new: Any, fact: Any, *fields: str) -> bool:
    """Whether one of ``fields`` moved to something other than the fact."""
    return any(
        getattr(old, f, None) != getattr(new, f) and getattr(new, f) != getattr(fact, f)
        for f in fields
    )


def _attribute_moved(old: Any, new: Any, fact: Any) -> bool:
    if _differs(old, new, fact, "name", "native_type", "physical", "ordinal"):
        return True
    return bool(fact.nullable_known) and _differs(old, new, fact, "nullable")


def _key_moved(old: Any, new: Any, fact: Any) -> bool:
    if old is not None and (old.kind, old.members) == (new.kind, new.members):
        return False
    if new.kind != fact.kind or set(new.members) != set(fact.members):
        return True
    # The order may be settled by hand only where the source left it open.
    return bool(fact.order_verified) and new.members != fact.members


def _relationship_moved(old: Any, new: Any, fact: Any) -> bool:
    ends = ("parent_entity_id", "child_entity_id", "referenced_key_id", "fk")
    if _differs(old, new, fact, *ends, "parent_max", "child_max"):
        return True
    return bool(fact.parent_min_known) and _differs(old, new, fact, "parent_min")


def violations(before: ModelState, after: ModelState, facts: ModelState, d: Diff) -> list[str]:
    """Ids of the records this change would make untrue to their source."""
    out: list[str] = []
    sourced = {e.id for e in after.entities.values() if e.source_ref} | (
        set(facts.entities) & set(after.entities)
    )

    for eid in [*d.created.get("entities", []), *d.updated.get("entities", [])]:
        new, fact = after.entities[eid], facts.entities.get(eid)
        if fact is not None:
            if _differs(before.entities.get(eid), new, fact, "name", "namespace", "source_ref"):
                out.append(eid)
        elif new.source_ref:
            out.append(eid)  # it claims a source the catalog read does not hold

    for name, moved in (("attributes", _attribute_moved), ("keys", _key_moved)):
        old_map, new_map, fact_map = (getattr(s, name) for s in (before, after, facts))
        for oid in [*d.created.get(name, []), *d.updated.get(name, [])]:
            new, fact = new_map[oid], fact_map.get(oid)
            if new.entity_id not in sourced:
                continue
            if fact is None:
                if oid not in old_map:
                    out.append(oid)
            elif moved(old_map.get(oid), new, fact):
                out.append(oid)
        out += [
            oid
            for oid in d.deleted.get(name, [])
            if oid in fact_map and old_map[oid].entity_id in after.entities
        ]

    for rid in [*d.created.get("relationships", []), *d.updated.get("relationships", [])]:
        rel, stated = after.relationships[rid], facts.relationships.get(rid)
        if stated is not None:
            if _relationship_moved(before.relationships.get(rid), rel, stated):
                out.append(rid)
        elif rel.child_entity_id in sourced and (rid not in before.relationships or rel.source_ref):
            out.append(rid)  # a foreign key of an observed table the source did not report
    for rid in d.deleted.get("relationships", []):
        rel = before.relationships[rid]
        if rid in facts.relationships and {rel.parent_entity_id, rel.child_entity_id} <= set(
            after.entities
        ):
            out.append(rid)
    return out
