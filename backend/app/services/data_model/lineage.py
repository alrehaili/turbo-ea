"""Conceptual → logical → physical trace of one model, entity by entity.

Read from the entity links people record in the designer (a logical entity
*refines* a concept, a table *implements* a logical entity, or a concept
directly where there is no logical model); nothing is inferred from names. Each
row is one chain through the model's entity, with the catalog reference of the
table where there is one. Models the reader may not open are left out, like in
the designer.

A link that cannot be relied on says why (``issue``): its target entity is
gone, or it is pinned to a revision older than the latest published one. A
table linked to a concept directly although its logical entity already refines
that concept is pointed out too (``direct_and_indirect``): the direct link adds
nothing and can drift from the other.
A row says what is recorded; it is not a coverage claim for the model.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.data_model import (
    DataModel,
    DataModelAttribute,
    DataModelEntity,
    DataModelEntityLink,
    DataModelObservation,
)
from app.models.user import User
from app.services.data_model import access as dm_access
from app.services.data_model import card_link
from app.services.data_model.semantic import UNMAPPED_TYPE

LEVELS = ("conceptual", "logical", "physical")
MAX_ROWS = 500

Node = tuple[uuid.UUID, uuid.UUID]  # (model id, entity id)


def link_issue(link: DataModelEntityLink, exists: bool, latest: int | None) -> str | None:
    """Why a link cannot be relied on as it stands, or ``None``."""
    if not exists:
        return "target_missing"
    pinned = link.to_revision_number
    if pinned is not None and latest is not None and pinned < latest:
        return "pin_outdated"
    return None


def chains(
    start: Node,
    up: dict[Node, list[DataModelEntityLink]],
    down: dict[Node, list[DataModelEntityLink]],
) -> list[list[tuple[Node, DataModelEntityLink | None]]]:
    """Every chain through ``start``, from the most conceptual end down.

    Each step carries the link to the step *above* it. Every link points to a
    more conceptual level, so a chain is at most three steps long and cannot
    return to where it began.
    """

    def ups(node: Node) -> list[list[tuple[Node, DataModelEntityLink | None]]]:
        links = up.get(node, [])
        if not links:
            return [[(node, None)]]
        return [
            [*path, (node, lk)] for lk in links for path in ups((lk.to_model_id, lk.to_entity_id))
        ]

    def downs(node: Node) -> list[list[tuple[Node, DataModelEntityLink | None]]]:
        links = down.get(node, [])
        if not links:
            return [[]]
        return [
            [((lk.model_id, lk.entity_id), lk), *rest]
            for lk in links
            for rest in downs((lk.model_id, lk.entity_id))
        ]

    return [above + below for above in ups(start) for below in downs(start)]


def skips_a_level(table: Node, concept: Node, up: dict[Node, list[DataModelEntityLink]]) -> bool:
    """Whether ``table`` also reaches ``concept`` through a logical entity."""
    return any(
        (above.to_model_id, above.to_entity_id) == concept
        for lk in up.get(table, [])
        for above in up.get((lk.to_model_id, lk.to_entity_id), [])
    )


async def _links(
    db: AsyncSession, user: User, model: DataModel
) -> tuple[dict[Node, list], dict[Node, list], dict[uuid.UUID, DataModel]]:
    """The links reachable from ``model`` in both directions, two levels deep."""
    link_ = DataModelEntityLink
    known: dict[uuid.UUID, DataModel] = {model.id: model}
    hidden: set[uuid.UUID] = set()
    up: dict[Node, list] = defaultdict(list)
    down: dict[Node, list] = defaultdict(list)
    for index, near, far, own in (
        (up, link_.model_id, link_.to_model_id, lambda r: (r.model_id, r.entity_id)),
        (down, link_.to_model_id, link_.model_id, lambda r: (r.to_model_id, r.to_entity_id)),
    ):
        frontier = {model.id}
        for _ in range(len(LEVELS) - 1):
            if not frontier:
                break
            rows = list(
                (
                    await db.execute(
                        select(link_).where(near.in_(frontier)).order_by(link_.created_at, link_.id)
                    )
                ).scalars()
            )
            others = {getattr(r, far.key) for r in rows}
            new = others - set(known) - hidden
            if new:
                found = list(
                    (await db.execute(select(DataModel).where(DataModel.id.in_(new)))).scalars()
                )
                levels = await dm_access.levels_for(db, user, found)
                known.update({m.id: m for m in found if levels.get(m.id) is not None})
                hidden |= new - set(known)
            for r in rows:
                if getattr(r, far.key) in known:
                    index[own(r)].append(r)
            frontier = others & set(known)
    return up, down, known


async def trace(db: AsyncSession, user: User, model: DataModel) -> dict[str, Any]:
    """``{rows, total, truncated}``; a row is ``{conceptual, logical, physical}``,
    each ``None`` or a cell (see ``cell``)."""
    up, down, known = await _links(db, user, model)
    e = DataModelEntity
    entities = {
        (r.model_id, r.id): r
        for r in await db.execute(
            select(e.model_id, e.id, e.name, e.namespace, e.source_ref).where(
                e.model_id.in_(list(known))
            )
        )
    }
    starts = sorted(
        (n for n in entities if n[0] == model.id), key=lambda n: (entities[n].name.casefold(), n[1])
    )
    names = await card_link.names(db, user, known.values())
    latest = await card_link.published_revisions(db, known)
    physical = [m.id for m in known.values() if m.kind == "physical"]
    observed: dict[uuid.UUID, Any] = {}
    untyped: dict[Node, int] = {}
    if physical:
        o, a = DataModelObservation, DataModelAttribute
        for obs in await db.execute(
            select(o.model_id, o.provider, o.connection_label, o.fetched_at)
            .where(o.model_id.in_(physical))
            .order_by(o.fetched_at)
        ):
            observed[obs.model_id] = obs
        for mid, eid, n in await db.execute(
            select(a.model_id, a.entity_id, func.count())
            .where(
                a.model_id.in_(physical),
                a.logical_type == UNMAPPED_TYPE,
                func.coalesce(a.native_type, "") == "",
            )
            .group_by(a.model_id, a.entity_id)
        ):
            untyped[(mid, eid)] = n

    def source(node: Node) -> dict[str, Any] | None:
        ref = entities[node].source_ref if node in entities else None
        if not isinstance(ref, dict) or not ref.get("fqn"):
            return None
        obs = observed.get(node[0])
        return {
            "fqn": ref["fqn"],
            "catalog_version": ref.get("catalog_version"),
            "provider": obs.provider if obs else None,
            "connection": obs.connection_label if obs else None,
            "fetched_at": obs.fetched_at.isoformat() if obs else None,
        }

    def cell(node: Node, issue: str | None, pinned: int | None) -> dict[str, Any]:
        m, entity = known[node[0]], entities.get(node)
        out = {
            "model": {"id": str(m.id), "name": names[m.id], "state": m.architecture_state},
            "entity_id": str(node[1]),
            "name": entity.name if entity else None,
            # On the upper end of a link: the revision it is pinned to.
            "pinned_revision": pinned,
            "latest_revision": latest.get(m.id),
            "issue": issue,
        }
        if m.kind == "physical":
            out["namespace"] = entity.namespace if entity else None
            out["source"] = source(node)
            out["untyped_columns"] = untyped.get(node, 0)
        return out

    rows: list[dict[str, Any]] = []
    total = 0
    for start in starts:
        for chain in chains(start, up, down):
            total += 1
            if len(rows) >= MAX_ROWS:
                continue
            row: dict[str, Any] = dict.fromkeys(LEVELS)
            for i, (node, _link) in enumerate(chain):
                # The link that points at this node belongs to the step below.
                below = chain[i + 1][1] if i + 1 < len(chain) else None
                issue = None
                if below is not None:
                    issue = link_issue(below, node in entities, latest.get(node[0]))
                    table = (below.model_id, below.entity_id)
                    if issue is None and skips_a_level(table, node, up):
                        issue = "direct_and_indirect"
                row[known[node[0]].kind] = cell(
                    node,
                    issue,
                    below.to_revision_number if below else None,
                )
            rows.append(row)
    return {"rows": rows, "total": total, "truncated": total > len(rows)}
