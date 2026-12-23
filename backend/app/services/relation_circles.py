"""Circles in the stored relations, for the Data Quality report.

``relation_rules`` refuses a link that closes a circle of a ``prevent`` family and
stores one of a ``warn`` family. This lists both: a dependency circle is worth a
look by an architect, and a forbidden one can only be older than its rule.

A circle is a group of cards that all lead to each other, shown as one shortest
way round. Links follow the same meaning as the rules: types of one family count
together, and so do the parent and the successor of a card.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models.card import Card
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services.card_read_scope import CardReadScope
from app.services.lifecycle import lifecycle_in_effect_sql
from app.services.relation_rules import _NATIVE_LINKS, ALLOW, PREVENT

Links = dict[uuid.UUID, dict[uuid.UUID, str]]

MAX_CIRCLES = 100


def groups_that_loop(links: Links) -> list[set[uuid.UUID]]:
    """The groups of two or more cards that all lead to each other, and any card
    linked to itself (Tarjan, without recursion: a chain may be long)."""
    index: dict[uuid.UUID, int] = {}
    low: dict[uuid.UUID, int] = {}
    stack: list[uuid.UUID] = []
    open_: set[uuid.UUID] = set()
    found: list[set[uuid.UUID]] = []
    for root in list(links):
        if root in index:
            continue
        index[root] = low[root] = len(index)
        stack.append(root)
        open_.add(root)
        work = [(root, iter(links[root]))]
        while work:
            node, targets = work[-1]
            for target in targets:
                if target not in index:
                    index[target] = low[target] = len(index)
                    stack.append(target)
                    open_.add(target)
                    work.append((target, iter(links.get(target, {}))))
                    break
                if target in open_:
                    low[node] = min(low[node], index[target])
            else:
                work.pop()
                if work:
                    parent = work[-1][0]
                    low[parent] = min(low[parent], low[node])
                if low[node] == index[node]:
                    group: set[uuid.UUID] = set()
                    while node not in group:
                        member = stack.pop()
                        open_.discard(member)
                        group.add(member)
                    if len(group) > 1 or node in links.get(node, {}):
                        found.append(group)
    return found


def way_round(links: Links, group: set[uuid.UUID], start: uuid.UUID) -> list[uuid.UUID]:
    """The shortest circle through ``start`` inside its group."""
    came_from: dict[uuid.UUID, uuid.UUID] = {}
    frontier = [start]
    while start not in came_from:
        step = []
        for node in frontier:
            for target in links.get(node, {}):
                if target in group and target not in came_from:
                    came_from[target] = node
                    step.append(target)
        frontier = step
    path = [came_from[start]]
    while path[-1] != start:
        path.append(came_from[path[-1]])
    return path[::-1]


async def _links(
    db: AsyncSession, scope: CardReadScope, types: list[RelationType], family: str | None
) -> Links:
    source, target = aliased(Card), aliased(Card)
    readable = (
        source.status == "ACTIVE",
        target.status == "ACTIVE",
        *scope.where(source, mode="module"),
        *scope.where(target, mode="module"),
    )
    links: Links = defaultdict(dict)
    rows = await db.execute(
        select(Relation.source_id, Relation.target_id, Relation.type)
        .join(source, source.id == Relation.source_id)
        .join(target, target.id == Relation.target_id)
        .where(Relation.type.in_([t.key for t in types]), lifecycle_in_effect_sql(Relation))
        .where(*readable)
    )
    for source_id, target_id, key in rows.all():
        links[source_id].setdefault(target_id, key)
    for (field, name), way in _NATIVE_LINKS.items():
        if name != family:
            continue
        # ``source`` holds the column; ``target`` is the card it names.
        native = await db.execute(
            select(source.id, target.id)
            .join(target, target.id == getattr(source, field))
            .where(*readable)
        )
        for card_id, value in native.all():
            start, end = (value, card_id) if way == "to_card" else (card_id, value)
            links[start].setdefault(end, field)
    return links


async def find_circles(db: AsyncSession, scope: CardReadScope) -> dict:
    """``{"total", "circles"}``, forbidden circles first. Only cards the reader
    may see take part, so a circle through a hidden card is not listed."""
    rows = await db.execute(
        select(RelationType).where(
            RelationType.cycle_policy != ALLOW, RelationType.is_hidden.is_(False)
        )
    )
    families: dict[tuple[str, str], list[RelationType]] = defaultdict(list)
    for rt in rows.scalars():
        families[rt.cycle_policy, rt.cycle_family or rt.key].append(rt)
    found: list[dict[str, Any]] = []
    for (policy, _), types in sorted(families.items(), key=lambda item: item[0]):
        links = await _links(db, scope, types, types[0].cycle_family)
        for group in groups_that_loop(links):
            path = way_round(links, group, min(group))
            found.append(
                {
                    "policy": policy,
                    "size": len(group),
                    "cards": path,
                    "links": [links[a][b] for a, b in zip(path, path[1:] + path[:1], strict=True)],
                }
            )
    found.sort(key=lambda c: (c["policy"] != PREVENT, len(c["cards"]), c["size"]))
    shown = found[:MAX_CIRCLES]
    ids = {card_id for circle in shown for card_id in circle["cards"]}
    named = await db.execute(select(Card.id, Card.name, Card.type).where(Card.id.in_(ids)))
    cards = {row[0]: {"id": str(row[0]), "name": row[1], "type": row[2]} for row in named.all()}
    for circle in shown:
        circle["cards"] = [cards[card_id] for card_id in circle["cards"]]
    return {"total": len(found), "circles": shown}
