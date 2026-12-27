"""Which delivery work still counts. [FORK]

One rule for every figure about projects today: a cancelled project is no longer
governed work, so it is left out of the population and its number is shown apart.
What happened to it (reviews, decisions, events) stays recorded and is counted
where the event itself is counted.
"""

from __future__ import annotations

from collections.abc import Sequence

from app.models.card import Card

#: Both metamodels: ``projectStatus`` in GovOrg, ``initiativeLifecycle`` on initiatives.
_STATUS_FIELDS = ("projectStatus", "initiativeLifecycle")


def cancelled(card: Card) -> bool:
    values = card.attributes or {}
    return any(values.get(field) == "cancelled" for field in _STATUS_FIELDS)


def eligible(work: Sequence[Card]) -> list[Card]:
    """The projects a current figure counts: everything but the cancelled ones."""
    return [card for card in work if not cancelled(card)]
