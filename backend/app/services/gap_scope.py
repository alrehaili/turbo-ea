"""Which cards are architecture changes, and which card type delivers them.

[FORK] One rule for every consumer of the gap traceability: the Gap Analysis
report (``/reports/gap-analysis``), the NORA programme dashboard's gap tile and
the AI-authoring prompt signal. They used to repeat the selection, and each
counted a transition-state Initiative as a change needing its own delivering
initiative, so the trace never terminated (assessment finding F03).

* A **change** is a card in a target or transition architecture state, or a
  current card flagged for retirement — but never a delivery container.
* A **delivery container** is work that delivers changes, not an architecture
  element: ``Initiative`` and the NORA ``Project`` building block (contained by
  an Initiative; it has no relation to architecture elements). Its own
  architecture state still describes it, and the Transition Roadmap still
  lists it — the roadmap schedules delivery work, the gap analysis traces
  architecture changes to it.
* A change is **traced** when it is related to an ``Initiative`` (the only type
  the metamodel relates to the architecture elements it delivers).
"""

from __future__ import annotations

from typing import Any

#: Card types that deliver changes and are never themselves a change to trace.
DELIVERY_CONTAINER_TYPES: tuple[str, ...] = ("Initiative", "Project")
#: The card type whose relation to a change makes the change traceable.
DELIVERING_TYPE = "Initiative"
#: Architecture states that make a card a planned change.
CHANGE_STATES: tuple[str, ...] = ("target", "transition")


def is_change(
    card_type: str | None, architecture_state: str | None, change_type: str | None
) -> bool:
    """The pure form of :func:`changed_card_clause`, for one card."""
    if card_type in DELIVERY_CONTAINER_TYPES:
        return False
    if architecture_state in CHANGE_STATES:
        return True
    return architecture_state == "current" and change_type == "retire"


def changed_card_clause(card: Any) -> Any:
    """SQL condition: ``card`` (the ``Card`` model or an alias) is a change."""
    return (
        (card.architecture_state.in_(CHANGE_STATES))
        | ((card.architecture_state == "current") & (card.change_type == "retire"))
    ) & card.type.not_in(DELIVERY_CONTAINER_TYPES)
