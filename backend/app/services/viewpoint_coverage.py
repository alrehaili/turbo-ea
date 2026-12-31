"""Data coverage of the EA viewpoint catalogue (fix plan Part 08). [FORK]

A viewpoint's stored ``status`` says whether its *renderer* exists — the View
Library once counted that as "ready", so a repository with no cards at all read
67/67 ready. Coverage is a different question, answered from the data: for each
building block (a card-type key) a viewpoint needs, how many cards the reader
can see. The two are reported side by side and never combined.

Denominator rules, stated in every result:

* A block counts only when it is a **card type in the metamodel that is not
  hidden**. A key that is no card type (Vision and Mission are settings) is
  excluded as ``not_a_card_type``; a hidden type (a legacy generic type under
  the exact NORA profile) is excluded as ``hidden_type``. Exclusions are listed,
  never dropped silently.
* Cards are counted with ``CardReadScope`` in inventory mode (the library is a
  navigator into the inventory) and ``ACTIVE`` status only, so a reader never
  learns about cards they cannot open.

Per viewpoint, ``data`` is ``complete`` (every counted block has a card),
``partial``, ``empty`` or ``not_measurable`` (no countable block).
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.viewpoint_definition import ViewpointDefinition
from app.services import semantics
from app.services.card_read_scope import CardReadScope

COMPLETE = "complete"
PARTIAL = "partial"
EMPTY = "empty"
NOT_MEASURABLE = "not_measurable"

NOT_A_CARD_TYPE = "not_a_card_type"
HIDDEN_TYPE = "hidden_type"

#: Stored statuses that mean "a renderer is available for this viewpoint".
RENDERER_AVAILABLE = frozenset({"available", "done"})


@dataclass(frozen=True)
class BlockState:
    key: str
    cards: int | None  # None when the block is excluded
    excluded: str | None  # NOT_A_CARD_TYPE / HIDDEN_TYPE / None


def block_states(
    blocks: Iterable[str],
    type_hidden: Mapping[str, bool],
    card_counts: Mapping[str, int],
) -> list[BlockState]:
    """Classify each building block (deduplicated, order kept).

    ``type_hidden`` maps every card-type key in the metamodel to its
    ``is_hidden`` flag; ``card_counts`` holds readable ACTIVE cards per type.
    """
    out: list[BlockState] = []
    seen: set[str] = set()
    for key in blocks:
        if not isinstance(key, str) or key in seen:
            continue
        seen.add(key)
        if key not in type_hidden:
            out.append(BlockState(key, None, NOT_A_CARD_TYPE))
        elif type_hidden[key]:
            out.append(BlockState(key, None, HIDDEN_TYPE))
        else:
            out.append(BlockState(key, int(card_counts.get(key, 0)), None))
    return out


def data_state(states: Iterable[BlockState]) -> str:
    counted = [s for s in states if s.excluded is None]
    if not counted:
        return NOT_MEASURABLE
    with_cards = sum(1 for s in counted if (s.cards or 0) > 0)
    if with_cards == len(counted):
        return COMPLETE
    return PARTIAL if with_cards else EMPTY


def viewpoint_entry(vp_code: str, status: str, states: list[BlockState]) -> dict:
    counted = [s for s in states if s.excluded is None]
    return {
        "code": vp_code,
        "renderer_available": status in RENDERER_AVAILABLE,
        "data": data_state(states),
        "blocks_counted": len(counted),
        "blocks_with_cards": sum(1 for s in counted if (s.cards or 0) > 0),
        "blocks": [{"key": s.key, "cards": s.cards, "excluded": s.excluded} for s in states],
    }


def summarise(entries: list[dict]) -> dict:
    """Catalogue totals. Each figure keeps its own denominator."""
    total = len(entries)
    by_state = {COMPLETE: 0, PARTIAL: 0, EMPTY: 0, NOT_MEASURABLE: 0}
    for e in entries:
        by_state[e["data"]] += 1
    return {
        "viewpoints": total,
        "renderer_available": sum(1 for e in entries if e["renderer_available"]),
        "data": by_state,
        "measurable": total - by_state[NOT_MEASURABLE],
    }


async def viewpoint_coverage(db: AsyncSession, read_scope: CardReadScope) -> dict:
    """Coverage of every viewpoint for the reader behind ``read_scope``."""
    vps = (
        (await db.execute(select(ViewpointDefinition).order_by(ViewpointDefinition.sort_order)))
        .scalars()
        .all()
    )
    type_hidden = {
        # An inactive GovOrg building block still counts, as one without cards:
        # switching it off must not make a viewpoint look complete.
        key: bool(hidden) and profile != semantics.GOVORG
        for key, hidden, profile in (
            await db.execute(select(CardType.key, CardType.is_hidden, CardType.source_profile))
        ).all()
    }
    wanted = {
        key
        for vp in vps
        for key in (vp.building_blocks or [])
        if isinstance(key, str) and key in type_hidden and not type_hidden[key]
    }
    counts: dict[str, int] = {}
    if wanted:
        rows = await db.execute(
            select(Card.type, func.count(Card.id))
            .where(
                Card.type.in_(wanted),
                Card.status == "ACTIVE",
                *read_scope.where(Card, mode="inventory"),
            )
            .group_by(Card.type)
        )
        counts = {key: n for key, n in rows.all()}
    entries = [
        viewpoint_entry(
            vp.code, vp.status, block_states(vp.building_blocks or [], type_hidden, counts)
        )
        for vp in vps
    ]
    return {
        "summary": summarise(entries),
        "viewpoints": entries,
        "basis": {
            "cards": "active_cards_you_can_read",
            "excluded": [NOT_A_CARD_TYPE, HIDDEN_TYPE],
        },
    }
