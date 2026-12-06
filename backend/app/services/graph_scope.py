"""One graph-selection policy for the relation-graph readers (fix plan Part 02).

Every reader that walks or lists a card's relation neighbours answers the same
four questions. Before this module each one answered them on its own, so the
card page's Relations section and its dependency graph showed different
neighbours for the same card (the graph kept cards of hidden types, the list
dropped them). The policy:

1. **Authorization — ``CardReadScope``, module mode.** A card the reader may not
   read does not exist for them: no node, no edge, no count, and no path
   through it. This is access control and is never relaxed by any option here.
2. **Metamodel visibility — hidden card types are left out by default.** A type
   an administrator (or the exact-NORA profile) has hidden is not part of the
   landscape the reader works with. This is *not* authorization: the reader
   may read those cards. So a reader that drops them **discloses how many
   readable cards of hidden types were adjacent** (:func:`hidden_neighbour_ids`)
   instead of letting legacy evidence vanish silently, and the dependency
   report takes ``include_hidden_types=true`` to show them on purpose.
3. **Card status — ``ACTIVE`` only.** ``status`` is ``ACTIVE`` or ``ARCHIVED``.
4. **Relation lifecycle — by kind of reader** (``services/lifecycle.py``):
   a current-state reader (impact, resilience, service traceability) keeps the
   relations in effect on its analysis date; a row list a person manages
   (``GET /relations``) and a time-travel payload (``/reports/dependencies``)
   return every row with its ``lifecycle`` and let the client filter.

Readers: ``GET /relations`` (list), ``GET /cards/{id}/relation-summary``,
``GET /reports/dependencies`` (and the card page's dependency section built on
it), ``GET /reports/service-traceability``, ``services/impact_service`` (the
Change Impact Workbench, ARB context and scenario diff) and
``services/resilience_service``.
"""

from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card_type import CardType


async def hidden_card_type_keys(db: AsyncSession) -> set[str]:
    """Keys of the card types hidden in the metamodel (``is_hidden``)."""
    rows = await db.execute(select(CardType.key).where(CardType.is_hidden.is_(True)))
    return {key for (key,) in rows.all()}


def hidden_neighbour_ids(
    relations: Iterable,
    shown_ids: Iterable,
    hidden_ids: Iterable,
) -> set[str]:
    """Ids (as text) of hidden-type cards directly related to a shown card.

    ``relations`` are rows (anything with ``source_id`` / ``target_id``);
    ``shown_ids`` are the cards a reader returns; ``hidden_ids`` are the
    *readable* ACTIVE cards of hidden types. Ids may be ``str`` or ``UUID``.
    """
    shown = {str(i) for i in shown_ids}
    hidden = {str(i) for i in hidden_ids}
    out: set[str] = set()
    for r in relations:
        s, t = str(r.source_id), str(r.target_id)
        if s in shown and t in hidden:
            out.add(t)
        elif t in shown and s in hidden:
            out.add(s)
    return out


def hidden_neighbour_counts(
    relations: Iterable,
    shown_ids: Iterable,
    hidden_ids: Iterable,
) -> dict[str, int]:
    """Per shown card, how many distinct hidden-type cards it is directly related to.

    Same inputs as :func:`hidden_neighbour_ids`; only cards with at least one
    such neighbour appear. A card page centred on one card reads its own entry,
    so the notice it shows is about that card, not the whole landscape.
    """
    shown = {str(i) for i in shown_ids}
    hidden = {str(i) for i in hidden_ids}
    seen: dict[str, set[str]] = {}
    for r in relations:
        s, t = str(r.source_id), str(r.target_id)
        if s in shown and t in hidden:
            seen.setdefault(s, set()).add(t)
        if t in shown and s in hidden:
            seen.setdefault(t, set()).add(s)
    return {card: len(ids) for card, ids in seen.items()}
