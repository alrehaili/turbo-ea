"""Sync ProcessElement EA links to the relations table.

When a user links an Application, DataObject, or ITComponent to a process
element, the corresponding EA relation should also exist in the `relations`
table so it shows up in the Relations tab, reports, and dependency graphs.

This module provides a single helper that ensures relations exist (additive
only — never auto-deletes, since the relation may have been created
independently).
"""

from __future__ import annotations

import logging
import uuid

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.relation import Relation
from app.services import semantics
from app.services.relation_rules import RelationRules

logger = logging.getLogger(__name__)

# Mapping from ProcessElement FK field → relation type key
# Every role reads from the process to the linked card.
# The M:N step ↔ Organization links are deliberately NOT in this map:
# they are informative only and never create card-to-card relations
# (process ↔ Organization relations are managed on the card itself).
# One canonical relation type per FK field. Several relation types may now share an
# ordered card-type pair, so this is a *convention* (which type a flow element mints)
# rather than the fact it used to be — a second BusinessProcess→Application type is
# legal and simply cannot be created from the element table. Read paths must not
# inherit this narrowing: process_map_service dispatches by endpoint card type.
# The first link of each role is the one minted (``semantics.links``); a role the
# metamodel has no relation type for stays a step link only.
ELEMENT_LINK_ROLES: dict[str, semantics.LinkRole] = {
    "application_id": "process_application",
    "data_object_id": "process_data",
    "it_component_id": "process_product",
    # A call activity's callee — a self-pair, so the loop below skips the
    # process itself: a process that "calls" itself is a modelling error, not
    # a relation.
    "business_process_id": "process_call",
}

# GovOrg: what a step says about its application (``application_role``). Supports
# and Automates mean different things, so the person states which one it is; a
# step without a role records no relation (GD-31). The BPMN task type, the
# parser's ``is_automated`` and a relation of the other kind decide nothing.
STEP_APPLICATION_ROLES: dict[str, semantics.LinkRole] = {
    "supports": "process_supported_by",
    "automates": "process_automated_by",
}

# The FK columns on ``process_elements`` that mint a relation — the key set
# every write path collects from, in one place.
ELEMENT_LINK_KEYS: tuple[str, ...] = tuple(ELEMENT_LINK_ROLES)


def application_role(relation_type: str) -> str | None:
    """The step role a process ↔ application relation type records, if any."""
    for name, role in STEP_APPLICATION_ROLES.items():
        if relation_type in semantics.link_keys(role):
            return name
    return None


def element_link_ids(elements) -> dict[str, set[uuid.UUID]]:
    """Collect the linked card ids of ``elements`` per FK field, in the shape
    :func:`sync_element_relations` takes."""
    link_ids: dict[str, set[uuid.UUID]] = {key: set() for key in ELEMENT_LINK_KEYS}
    if semantics.is_govorg():
        link_ids.update({role: set() for role in STEP_APPLICATION_ROLES})
    for elem in elements:
        for key in ELEMENT_LINK_KEYS:
            value = getattr(elem, key, None)
            if not value:
                continue
            if key == "application_id" and semantics.is_govorg():
                role = getattr(elem, "application_role", None)
                if role in STEP_APPLICATION_ROLES:
                    link_ids[role].add(value)
                continue
            link_ids[key].add(value)
    return link_ids


async def sync_element_relations(
    db: AsyncSession,
    process_id: uuid.UUID,
    linked_ids: dict[str, set[uuid.UUID]],
) -> int:
    """Ensure relations exist between a BusinessProcess and linked cards.

    Args:
        db: Async database session (caller is responsible for commit).
        process_id: The BusinessProcess card UUID.
        linked_ids: Dict mapping element FK field name to a set of target
                    card UUIDs.  e.g.
                    {"application_id": {uuid1, uuid2}, "data_object_id": {uuid3}}.
                    On GovOrg an application comes under its role instead
                    ("supports" / "automates"); one without a role is ignored.

    Returns:
        Number of new relations created.
    """
    created = 0
    roles = {**ELEMENT_LINK_ROLES, **STEP_APPLICATION_ROLES}
    if semantics.is_govorg():
        del roles["application_id"]
    rules = await RelationRules.load(db, list(semantics.link_keys(*roles.values())))

    for field, target_ids in linked_ids.items():
        role = roles.get(field)
        if role is None or not target_ids or not semantics.links(role):
            continue
        links = semantics.links(role)
        # Any relation of the role already says it: a process that produces a
        # data object is not also said to use it (the rule of the verb Uses).
        known = [link.key for link in links]

        # Load existing relations of this type for this process in one query
        existing = await db.execute(
            select(Relation).where(
                Relation.type.in_(known),
                or_(Relation.source_id == process_id, Relation.target_id == process_id),
            )
        )
        already_linked = {
            other
            for first, other, _rel in semantics.linked(role, existing.scalars().all())
            if first == process_id
        }

        for tid in target_ids:
            if tid == process_id:
                continue
            if tid not in already_linked:
                # The diagram is saved either way; only the link is left out.
                source_id, target_id = links[0].stored(process_id, tid)
                reason = await rules.refusal(db, links[0].key, source_id, target_id)
                if reason is not None:
                    logger.warning("process flow: relation skipped: %s", reason)
                    continue
                db.add(
                    Relation(
                        type=links[0].key,
                        source_id=source_id,
                        target_id=target_id,
                        description="Auto-created from process flow element table",
                    )
                )
                created += 1

    return created
