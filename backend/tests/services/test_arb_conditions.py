"""Closure of approval conditions (FC05-24-R02). No database.

[FORK]
"""

import uuid
from datetime import date, datetime, timezone

import pytest

from app.models.arb_condition import ArbCondition
from app.models.arb_review import ArbReview
from app.models.decision_implementation import DecisionImplementation
from app.services import arb_conditions as ac

TODAY = date(2026, 12, 27)
PAST, AHEAD = date(2026, 12, 1), date(2027, 1, 31)


def _tracked(due=PAST, status="open", closed_on=None, basis="with_decision", now_due=None, **marks):
    review = ArbReview(title="R", status=marks.pop("review", "conditional"))
    review.replaced_on = marks.pop("replaced_on", None)
    condition = ArbCondition(
        id=uuid.uuid4(), position=0, text="T", evidence_required="E", due_date=due, **marks
    )
    condition.review = review
    at = datetime.combine(closed_on, datetime.min.time(), timezone.utc) if closed_on else None
    impl = DecisionImplementation(
        decision_kind="arb_cond",
        decision_id=condition.id,
        status="verified" if closed_on else status,
        due_date=now_due or due,
        original_due_date=due,
        due_date_basis=basis,
        verified_at=at,
    )
    return ac.Tracked(condition, impl)


WAIVED = {"waived_at": datetime(2026, 12, 5, tzinfo=timezone.utc)}


@pytest.mark.parametrize(
    ("tracked", "expected", "late"),
    [
        (_tracked(review="recorded"), "proposed", False),
        (_tracked(), "open", True),
        (_tracked(due=AHEAD), "open", False),
        (_tracked(status="submitted"), "awaiting_verification", True),
        (_tracked(closed_on=PAST), "closed", False),
        (_tracked(**WAIVED), "waived", False),
        (_tracked(replaced_on=PAST), "replaced", False),
    ],
)
def test_the_state_of_a_condition(tracked, expected, late):
    assert ac.state(tracked) == expected
    assert ac.overdue(tracked, TODAY) is late


def test_only_verified_conditions_that_are_due_are_closed_in_the_figure():
    found = ac.closure(
        [
            _tracked(closed_on=PAST),
            _tracked(closed_on=date(2026, 12, 20)),
            _tracked(status="submitted"),
            # Moving the date does not take it out of the figure.
            _tracked(now_due=AHEAD),
            # Closed early: in neither side until it falls due.
            _tracked(due=AHEAD, closed_on=PAST),
            _tracked(due=AHEAD),
            _tracked(**WAIVED),
            _tracked(replaced_on=PAST),
        ],
        TODAY,
    )
    assert (found["due"], found["closed"], found["closure_pct"]) == (4, 2, 50.0)
    assert found["closed"] <= found["due"]
    assert (found["closed_on_time"], found["timed"]) == (1, 4)
    assert (found["closed_early"], found["not_yet_due"], found["waived"]) == (1, 1, 1)
    assert (found["awaiting_verification"], found["overdue"], found["total"]) == (1, 1, 7)


def test_nothing_due_is_not_a_percentage():
    found = ac.closure([_tracked(due=AHEAD, closed_on=PAST), _tracked(**WAIVED)], TODAY)
    assert (found["due"], found["closed"], found["closure_pct"]) == (0, 0, None)


def test_a_condition_entered_afterwards_says_nothing_about_time():
    found = ac.closure([_tracked(closed_on=PAST, basis="recorded")], TODAY)
    assert (found["closed"], found["timed"], found["closed_on_time"]) == (1, 0, 0)
