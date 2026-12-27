"""The mandatory EA review as a gate (FC05-24, proposed rule 2).

The gate is the start of the project (GD-35). A project passed it only when its own
status says so: a planned date alone is no evidence, and a review that is still open
is overdue, never a bypass. Every project the figures count is in exactly one state.
"""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from typing import Any

from app.models.arb_review import ArbReview
from app.models.card import Card
from app.services import ea_applicability
from app.services.govorg_reports.graph import attribute, day
from app.services.govorg_reports.strategy import percent

#: Statuses that say the work began, and those that say it did not.
_BEGUN = ("active", "completed")
_AHEAD = ("proposed", "approved", "scheduled")

STATES = (
    "approved",
    "approved_late",
    "review_overdue",
    "bypassed",
    "went_ahead_rejected",
    "in_review",
    "not_reached",
    "rejected",
    "exempt",
    "undetermined",
    "date_unknown",
)
#: Passed the gate without the required approval, and nothing explains it.
CONFIRMED_BYPASS = ("bypassed", "went_ahead_rejected")
#: The projects known to have passed the gate: what compliance is measured over.
_PASSED = ("approved_late", "review_overdue", *CONFIRMED_BYPASS)


@dataclass(frozen=True)
class Gate:
    state: str
    passed: bool | None


def _passed(project: Card, today: date) -> bool | None:
    """Whether the project is past its start; ``None`` when the record cannot say."""
    status, start = attribute(project, "projectStatus"), day(project, "startDate")
    if start is None:
        return None
    if status in _BEGUN:
        return True if start <= today else None
    if status in _AHEAD:
        return False if start > today else None
    return None


def gate_of(project: Card, review: str, reviews: Sequence[ArbReview], today: date) -> Gate:
    """``review`` is the state of :func:`ea_applicability.classify`."""
    passed = _passed(project, today)
    if review == ea_applicability.UNKNOWN:
        return Gate("undetermined", passed)
    if review == ea_applicability.EXEMPT:
        return Gate("exempt", passed)
    start = day(project, "startDate")
    decided = sorted(
        ((r.decided_at.date(), r.status) for r in reviews if r.decided_at is not None),
        key=lambda pair: pair[0],
    )
    approved = [on for on, status in decided if status == "approved"]
    rejected = [on for on, status in decided if status == "rejected"]
    open_review = ea_applicability.review_in_progress(reviews)

    if any(r.status == "approved" for r in reviews):
        # Work that has not begun can still be approved in time.
        if attribute(project, "projectStatus") in _AHEAD:
            return Gate("approved", passed)
        if start is None or not approved:
            return Gate("date_unknown", passed)
        if approved[0] <= start:
            return Gate("approved", passed)
        return Gate("approved_late" if passed else "date_unknown", passed)
    if rejected and not open_review:
        return Gate("went_ahead_rejected" if passed else "rejected", passed)
    if open_review:
        if passed:
            return Gate("review_overdue", passed)
        begun_undated = start is None and attribute(project, "projectStatus") in _BEGUN
        return Gate("date_unknown" if begun_undated else "in_review", passed)
    if passed is None:
        return Gate("date_unknown", passed)
    return Gate("bypassed" if passed else "not_reached", passed)


def gates(
    projects: Sequence[Card],
    states: Mapping[uuid.UUID, str],
    reviews: Mapping[uuid.UUID, Sequence[ArbReview]],
    today: date,
) -> dict[uuid.UUID, Gate]:
    return {p.id: gate_of(p, states[p.id], reviews.get(p.id, []), today) for p in projects}


def summary(found: Mapping[uuid.UUID, Gate], *, ratified: bool) -> dict[str, Any]:
    counts = Counter(gate.state for gate in found.values())
    in_time = sum(g.state == "approved" and g.passed is True for g in found.values())
    reached = in_time + sum(counts[state] for state in _PASSED)
    return {
        "states": {state: counts[state] for state in STATES},
        "projects": len(found),
        # Projects that must be reviewed and are known to have started.
        "reached": reached,
        "in_time": in_time,
        "compliance_pct": percent(in_time, reached),
        "confirmed_bypass": sum(counts[state] for state in CONFIRMED_BYPASS),
        "rule_ratified": ratified,
    }
