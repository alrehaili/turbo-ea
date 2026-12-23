"""Cards a report reaches through others, with the recorded steps that lead there.

A card a row reaches through others carries its ``path``, every step a recorded
relationship, so the reader never takes it for a direct link. Paths are worked
out for the answer and never stored (GD-36).
"""

from __future__ import annotations

import uuid
from collections import deque
from collections.abc import Iterable
from typing import Any

from app.models.card import Card
from app.models.relation import Relation
from app.services.govorg_reports.graph import Linked, brief, by_name

Row = dict[str, Any]
#: A card and the recorded steps that lead to it.
Reached = tuple[Card, list[dict[str, Any]]]


def merged(*several: Linked) -> Linked:
    out: Linked = {}
    for links in several:
        for card_id, found in links.items():
            out.setdefault(card_id, []).extend(found)
    return out


def onward(links: Linked, card: Card, so_far: list[dict[str, Any]]) -> list[Reached]:
    """What ``card`` is linked to, each with the steps that led there."""

    def step(found: Card, relation: Relation) -> dict[str, Any]:
        reverse = relation.source_id != card.id
        return {"relation": relation.type, "reverse": reverse, "card": brief(found)}

    return [(found, [*so_far, step(found, r)]) for found, r in links.get(card.id, [])]


def reached_cards(start: Card, found: Iterable[Reached]) -> list[Row]:
    """Each card once, by name and by its shortest path. ``path`` is given only
    for a card that ``start`` has no recorded relationship with."""
    shortest: dict[uuid.UUID, Reached] = {}
    for card, steps in found:
        if card.id not in shortest or len(steps) < len(shortest[card.id][1]):
            shortest[card.id] = (card, steps)
    return [
        {**brief(card), "path": {"start": brief(start), "steps": steps}}
        if len(steps) > 1
        else brief(card)
        for card, steps in (shortest[c.id] for c in by_name(c for c, _ in shortest.values()))
    ]


def below(contains: Linked, roots: Iterable[Reached]) -> list[Reached]:
    """Everything recorded under ``roots``, each once and by its shortest path;
    a circle ends the walk."""
    found: dict[uuid.UUID, Reached] = {}
    waiting = deque(roots)
    while waiting:
        reached = waiting.popleft()
        if reached[0].id not in found:
            found[reached[0].id] = reached
            waiting.extend(onward(contains, *reached))
    return list(found.values())
