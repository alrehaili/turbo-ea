"""Plateau + segment resolution helpers ([FORK] — noraPlan.md WP5.4).

Pure-ish helpers that resolve a segment scope to its in-scope cards (grouped by
EA layer) and classify the landscape's lifecycle phases as of a plateau date.
"""

from __future__ import annotations

import uuid
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.nora_landscape import NoraSegment
from app.models.relation import Relation
from app.services.card_read_scope import CardReadScope, visible_type_clause
from app.services.lifecycle import PHASE_CHRONOLOGICAL, PHASE_PRECEDENCE, parse_lifecycle_date

#: A card whose every lifecycle date is still after the analysis date. It is not
#: in any phase yet — counting it under its first dated phase would show a card
#: that goes live later as already Active (fix plan Part 07).
NOT_STARTED = "not_started"


def phase_as_of(lifecycle: dict | None, as_of: date) -> str | None:
    """Which lifecycle phase a card sits in on ``as_of`` — the plateau resolver.

    Built on the shared lifecycle definitions (``services/lifecycle.py``:
    ``PHASE_PRECEDENCE``, ``parse_lifecycle_date``) so a plateau, a report and a
    relation agree on what a date means. The rules:

    * **Boundaries are inclusive**: a phase starts on its own date.
    * **The most advanced phase whose date has arrived wins** — so with an
      inconsistent sequence (End of Life dated before Active) the card reads
      End of Life once that date passes; :func:`dates_out_of_order` reports it.
    * **Before the first date** the card is :data:`NOT_STARTED`, never its
      earliest dated phase: an Active-only card that goes live after ``as_of``
      is not active at the plateau.
    * **No readable date** (no lifecycle, empty values, unparseable text) →
      ``None``: the phase is unknown.

    This is a projection from the dates the cards carry today, not a recorded
    baseline of the landscape on that day.
    """
    dated = {
        phase: d
        for phase in PHASE_PRECEDENCE
        if (d := parse_lifecycle_date((lifecycle or {}).get(phase))) is not None
    }
    if not dated:
        return None
    for phase in PHASE_PRECEDENCE:
        d = dated.get(phase)
        if d is not None and d <= as_of:
            return phase
    return NOT_STARTED


def dates_out_of_order(lifecycle: dict | None) -> bool:
    """True when a later phase is dated before an earlier one (e.g. Active
    after End of Life). Equal dates are in order."""
    dates = [
        d
        for phase in PHASE_CHRONOLOGICAL
        if (d := parse_lifecycle_date((lifecycle or {}).get(phase))) is not None
    ]
    return any(later < earlier for earlier, later in zip(dates, dates[1:], strict=False))


async def _type_categories(db: AsyncSession) -> dict[str, str | None]:
    rows = await db.execute(select(CardType.key, CardType.category))
    return {key: category for key, category in rows.all()}


def _brief(card: Card, categories: dict) -> dict:
    return {
        "id": str(card.id),
        "name": card.name,
        "type": card.type,
        "category": categories.get(card.type),
        "architecture_state": card.architecture_state or "current",
    }


async def get_segment_card_ids(
    db: AsyncSession, segment: NoraSegment, *, read_scope: CardReadScope
) -> set[uuid.UUID]:
    """Resolve a segment to its in-scope card IDs (without the display formatting).

    Scope = root + (descendants if enabled) + (related cards if enabled, narrowed
    to ``related_type_keys`` when set), **walked through readable cards only**:
    a card hidden from the reader neither appears nor bridges to the cards
    beyond it. Membership is therefore never derived from a hidden card's
    hierarchy or relations — a segment rooted at a hidden card is empty for
    that reader, and a readable card reachable only through a hidden child or
    hidden hierarchy member is left out (otherwise the set itself, and every
    count built on it, would disclose the hidden card's neighbourhood).
    """
    if segment.root_card_id is None:
        return set()

    async def readable(ids: set[uuid.UUID]) -> set[uuid.UUID]:
        if not ids:
            return set()
        return await read_scope.readable_card_ids(db, ids, mode="module")

    if not await readable({segment.root_card_id}):
        return set()

    # Hierarchy set (root + descendants) is always kept in full; related cards
    # may be narrowed by ``related_type_keys``.
    hierarchy_ids: set[uuid.UUID] = {segment.root_card_id}

    if segment.include_descendants:
        frontier = {segment.root_card_id}
        while frontier:
            rows = await db.execute(
                select(Card.id).where(Card.parent_id.in_(frontier), Card.status != "ARCHIVED")
            )
            children = await readable({cid for (cid,) in rows.all()} - hierarchy_ids)
            if not children:
                break
            hierarchy_ids |= children
            frontier = children

    related_ids: set[uuid.UUID] = set()
    if segment.include_related and hierarchy_ids:
        rel_rows = await db.execute(
            select(Relation.source_id, Relation.target_id).where(
                Relation.source_id.in_(hierarchy_ids) | Relation.target_id.in_(hierarchy_ids)
            )
        )
        for source_id, target_id in rel_rows.all():
            related_ids.add(source_id)
            related_ids.add(target_id)
        related_ids = await readable(related_ids - hierarchy_ids)

    scope_ids = hierarchy_ids | related_ids

    allowed = set(segment.related_type_keys or [])
    if allowed:
        # Narrow related cards to the allowed types; hierarchy cards stay.
        rows = await db.execute(
            select(Card.id).where(
                Card.id.in_(scope_ids),
                Card.status != "ARCHIVED",
                (Card.id.in_(hierarchy_ids)) | (Card.type.in_(allowed)),
            )
        )
        return {cid for (cid,) in rows.all()}

    rows = await db.execute(
        select(Card.id).where(Card.id.in_(scope_ids), Card.status != "ARCHIVED")
    )
    return {cid for (cid,) in rows.all()}


async def resolve_segment(
    db: AsyncSession, segment: NoraSegment, *, read_scope: CardReadScope
) -> dict:
    """Resolve a segment to its in-scope cards grouped by EA layer.

    Scope = root + (descendants if enabled) + (related cards if enabled, narrowed
    to ``related_type_keys`` when set). Returns ``{cards, layers, count}``,
    limited to the cards ``read_scope`` admits.
    """
    categories = await _type_categories(db)
    scope_ids = await get_segment_card_ids(db, segment, read_scope=read_scope)
    if not scope_ids:
        return {"cards": [], "layers": [], "count": 0}

    rows = await db.execute(
        select(Card).where(Card.id.in_(scope_ids), *read_scope.where(Card, mode="module"))
    )
    cards = list(rows.scalars().all())

    briefs = [_brief(c, categories) for c in cards]
    briefs.sort(key=lambda b: (b["category"] or "zz", b["name"]))

    # Group into layers preserving a stable EA order.
    layer_order = [
        "Strategy",
        "Business",
        "Beneficiary Experience",
        "Application",
        "Data",
        "Technology",
        "Security",
    ]
    by_cat: dict[str, list] = {}
    for b in briefs:
        by_cat.setdefault(b["category"] or "Other", []).append(b)
    ordered = [c for c in layer_order if c in by_cat] + [c for c in by_cat if c not in layer_order]
    layers = [{"category": c, "cards": by_cat[c]} for c in ordered]

    return {"cards": briefs, "layers": layers, "count": len(briefs)}


async def plateau_landscape(db: AsyncSession, as_of: date, *, read_scope: CardReadScope) -> dict:
    """Classify the non-archived landscape by lifecycle phase + architecture
    state as of a plateau date — over the cards ``read_scope`` admits, hidden
    card types left out (decision D-01).

    ``phases`` counts every card once: a phase, ``not_started`` (every date
    still ahead) or ``unknown`` (no readable date). ``inconsistent_dates``
    counts the cards whose phase dates run backwards (they are still placed by
    :func:`phase_as_of`). ``basis`` says this is projected from today's dates.
    """
    rows = await db.execute(
        select(Card.lifecycle, Card.architecture_state).where(
            Card.status != "ARCHIVED",
            *read_scope.where(Card, mode="module"),
            visible_type_clause(Card),
        )
    )
    phase_counts = {p: 0 for p in PHASE_CHRONOLOGICAL}
    phase_counts[NOT_STARTED] = 0
    phase_counts["unknown"] = 0
    state_counts = {"current": 0, "transition": 0, "target": 0}
    total = 0
    inconsistent = 0
    for lifecycle, arch_state in rows.all():
        total += 1
        phase = phase_as_of(lifecycle, as_of) or "unknown"
        phase_counts[phase] = phase_counts.get(phase, 0) + 1
        if dates_out_of_order(lifecycle):
            inconsistent += 1
        st = arch_state or "current"
        state_counts[st] = state_counts.get(st, 0) + 1
    return {
        "as_of": as_of.isoformat(),
        "total": total,
        "phases": phase_counts,
        "states": state_counts,
        "inconsistent_dates": inconsistent,
        "basis": "projected_from_current_dates",
    }
