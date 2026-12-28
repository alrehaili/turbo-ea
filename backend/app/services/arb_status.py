"""What the status of a board review means. The one definition (WP-1, WP-3).

Every report, register and check asks here instead of comparing a status itself:
an approval with conditions is an approval, a corrected or voided decision never
was one, and a replaced one was one until the day it was replaced.

Two different questions have two different answers:

* :func:`in_force` - is this decision valid **now**;
* :func:`in_force_on` - was it valid **on that day**, which a later replacement
  never changes.

Pure functions; no database.

[FORK]
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date

from app.models.arb_review import (
    ORIGIN_RECORDED,
    REMAINS_VALID,
    SUPERSEDE_CORRECTION,
    ArbReview,
)

APPROVED_STATUSES = ("approved", "conditional")
DECIDED_STATUSES = (*APPROVED_STATUSES, "rejected")
#: Under way: a recorded decision nobody has confirmed is still one of them.
IN_PROGRESS_STATUSES = ("scheduled", "deferred", "recorded")


def is_decided(review: ArbReview) -> bool:
    return review.status in DECIDED_STATUSES


def counts(review: ArbReview) -> bool:
    """A decision that took place: neither voided nor corrected by another record."""
    return (
        is_decided(review)
        and review.voided_at is None
        and review.replaced_kind != SUPERSEDE_CORRECTION
    )


def in_force(review: ArbReview) -> bool:
    return counts(review) and review.replaced_on is None


def approval_in_force(review: ArbReview) -> bool:
    return in_force(review) and review.status in APPROVED_STATUSES


def decision_day(review: ArbReview) -> date | None:
    """The day the board decided; the day of entry where no other is recorded."""
    if not is_decided(review):
        return None
    if review.decided_on is not None:
        return review.decided_on
    return review.decided_at.date() if review.decided_at is not None else None


def in_force_on(review: ArbReview, day: date) -> bool:
    """Whether the decision was valid on ``day``."""
    decided = decision_day(review)
    return (
        counts(review)
        and decided is not None
        and decided <= day
        and (review.replaced_on is None or review.replaced_on > day)
    )


def in_progress(reviews: Iterable[ArbReview]) -> bool:
    return any(r.status in IN_PROGRESS_STATUSES for r in reviews)


def entered_later(review: ArbReview) -> bool:
    """Recorded from the minutes: its entry says nothing about how long it took."""
    return review.origin == ORIGIN_RECORDED


def current_decision(reviews: Iterable[ArbReview]) -> ArbReview | None:
    """The latest decision in force of one subject.

    A rejection that leaves the earlier approval valid refused a change, not the
    project, so the approval is still what applies."""
    held = [r for r in reviews if in_force(r)]
    held = [
        r for r in held if r.status != "rejected" or r.earlier_approval != REMAINS_VALID
    ] or held
    return max(held, key=lambda r: (decision_day(r) or date.min, r.created_at), default=None)
