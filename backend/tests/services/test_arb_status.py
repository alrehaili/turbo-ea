"""What the status of a board review means (services/arb_status.py). No database.

[FORK]
"""

from datetime import date, datetime, timezone

import pytest

from app.models.arb_review import ArbReview
from app.services import arb_status

MAY = date(2026, 5, 1)
JUNE = date(2026, 6, 1)
JULY = date(2026, 7, 1)
ENTERED = datetime(2026, 6, 20, tzinfo=timezone.utc)


def _review(status="approved", **values) -> ArbReview:
    return ArbReview(title="R", status=status, created_at=ENTERED, **values)


@pytest.mark.parametrize(
    ("status", "decided", "approval"),
    [
        ("scheduled", False, False),
        ("deferred", False, False),
        ("recorded", False, False),
        ("approved", True, True),
        ("conditional", True, True),
        ("rejected", True, False),
    ],
)
def test_each_status(status, decided, approval):
    review = _review(status)
    assert arb_status.is_decided(review) is decided
    assert arb_status.in_force(review) is decided
    assert arb_status.approval_in_force(review) is approval
    assert arb_status.in_progress([review]) is not decided


def test_the_decision_day_is_the_recorded_one_and_else_the_day_of_entry():
    assert arb_status.decision_day(_review(decided_on=JUNE, decided_at=ENTERED)) == JUNE
    assert arb_status.decision_day(_review(decided_at=ENTERED)) == ENTERED.date()
    assert arb_status.decision_day(_review()) is None
    assert arb_status.decision_day(_review("recorded", decided_on=JUNE)) is None


def test_a_replacement_ends_validity_and_leaves_the_past_alone():
    review = _review(decided_on=MAY, replaced_on=JULY, replaced_kind="replacement")
    assert arb_status.in_force(review) is False
    assert arb_status.in_force_on(review, date(2026, 4, 30)) is False
    assert arb_status.in_force_on(review, MAY) is True
    assert arb_status.in_force_on(review, JUNE) is True
    assert arb_status.in_force_on(review, JULY) is False


@pytest.mark.parametrize(
    "marks",
    [{"voided_at": ENTERED}, {"replaced_on": JULY, "replaced_kind": "correction"}],
)
def test_a_voided_or_corrected_record_never_counted(marks):
    review = _review(decided_on=MAY, **marks)
    assert arb_status.counts(review) is False
    assert arb_status.in_force_on(review, JUNE) is False


def test_the_current_decision_is_the_latest_in_force():
    old = _review(decided_on=MAY)
    new = _review("rejected", decided_on=JUNE)
    void = _review(decided_on=JULY, voided_at=ENTERED)
    assert arb_status.current_decision([old, void, new]) is new
    assert arb_status.current_decision([_review("scheduled")]) is None


def test_a_refused_change_leaves_the_earlier_approval_in_place():
    approval = _review(decided_on=MAY)
    refused = _review("rejected", decided_on=JUNE, earlier_approval="remains_valid")
    assert arb_status.current_decision([approval, refused]) is approval
    assert arb_status.current_decision([refused]) is refused
