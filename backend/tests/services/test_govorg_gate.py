"""One state per project at the mandatory gate (MR4, proposed rule 2)."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone

import pytest

from app.models.arb_review import ArbReview
from app.models.card import Card
from app.services import ea_applicability, reporting_rules
from app.services.govorg_reports import gate

TODAY = date(2026, 12, 27)
PAST, AHEAD = "2026-06-01", "2027-06-01"


def _project(status, start):
    values = {"projectStatus": status, "startDate": start}
    return Card(id=uuid.uuid4(), type="Project", name="P", attributes=values)


def _review(status, on=None):
    at = datetime.fromisoformat(f"{on}T09:00:00").replace(tzinfo=timezone.utc) if on else None
    return ArbReview(title="R", status=status, decided_at=at)


BEFORE, AFTER = "2026-05-01", "2026-08-01"


@pytest.mark.parametrize(
    ("review", "status", "start", "reviews", "expected"),
    [
        # Nobody decided whether a review is needed: never exempt, never a bypass.
        ("unknown", "active", PAST, [], "undetermined"),
        ("exempt", "active", PAST, [], "exempt"),
        ("governed", "active", PAST, [("approved", BEFORE)], "approved"),
        ("governed", "active", PAST, [("approved", PAST)], "approved"),
        ("governed", "completed", PAST, [("approved", AFTER)], "approved_late"),
        # Not begun, so the approval is in time whatever the plan said.
        ("governed", "approved", AHEAD, [("approved", AFTER)], "approved"),
        ("governed", "scheduled", PAST, [("approved", AFTER)], "approved"),
        ("governed", "suspended", PAST, [("approved", AFTER)], "date_unknown"),
        ("governed", "active", None, [("approved", BEFORE)], "date_unknown"),
        ("governed", "active", PAST, [("approved", None)], "date_unknown"),
        # An open review is overdue, never a bypass.
        ("ungoverned", "active", PAST, [("scheduled", None)], "review_overdue"),
        ("ungoverned", "active", PAST, [("deferred", AFTER)], "review_overdue"),
        ("ungoverned", "active", None, [("scheduled", None)], "date_unknown"),
        ("ungoverned", "proposed", None, [("scheduled", None)], "in_review"),
        ("ungoverned", "approved", PAST, [("scheduled", None)], "in_review"),
        ("ungoverned", "active", PAST, [], "bypassed"),
        ("ungoverned", "completed", TODAY.isoformat(), [], "bypassed"),
        ("ungoverned", "active", AHEAD, [], "date_unknown"),
        ("ungoverned", "active", None, [], "date_unknown"),
        # A planned date in the past is no evidence that the work began.
        ("ungoverned", "approved", PAST, [], "date_unknown"),
        ("ungoverned", "suspended", PAST, [], "date_unknown"),
        ("ungoverned", None, PAST, [], "date_unknown"),
        ("ungoverned", "approved", AHEAD, [], "not_reached"),
        ("ungoverned", "active", PAST, [("rejected", BEFORE)], "went_ahead_rejected"),
        ("ungoverned", "suspended", PAST, [("rejected", AFTER)], "rejected"),
        ("ungoverned", "proposed", AHEAD, [("rejected", BEFORE)], "rejected"),
        (
            "ungoverned",
            "active",
            PAST,
            [("rejected", BEFORE), ("scheduled", None)],
            "review_overdue",
        ),
    ],
)
def test_the_state_of_a_project(review, status, start, reviews, expected):
    found = gate.gate_of(_project(status, start), review, [_review(*r) for r in reviews], TODAY)
    assert found.state == expected


def _decided(status, on, **marks):
    return ArbReview(title="R", status=status, decided_on=date.fromisoformat(on), **marks)


REPLACED_LATER = {"replaced_on": date(2026, 9, 1), "replaced_kind": "replacement"}
REPLACED_BEFORE = {"replaced_on": date(2026, 5, 15), "replaced_kind": "replacement"}
CORRECTED = {"replaced_on": date(2026, 9, 1), "replaced_kind": "correction"}


@pytest.mark.parametrize(
    ("reviews", "state", "now"),
    [
        # What was valid at the start stays the answer, whatever was decided since.
        ([_decided("approved", BEFORE, **REPLACED_LATER)], "approved", "replaced"),
        (
            [_decided("approved", BEFORE, **REPLACED_LATER), _decided("rejected", "2026-09-01")],
            "approved",
            "replaced",
        ),
        ([_decided("conditional", BEFORE)], "approved", "valid"),
        # Replaced before the start: it was not valid when the work began.
        (
            [_decided("approved", BEFORE, **REPLACED_BEFORE), _decided("rejected", "2026-05-15")],
            "went_ahead_rejected",
            "replaced",
        ),
        # A corrected record never counted; the correction has the true date.
        (
            [_decided("approved", BEFORE, **CORRECTED), _decided("approved", AFTER)],
            "approved_late",
            "valid",
        ),
        # Recorded from minutes and not yet confirmed: still a review under way.
        ([_decided("recorded", BEFORE)], "review_overdue", "none"),
    ],
)
def test_past_compliance_and_validity_today_are_two_answers(reviews, state, now):
    found = gate.gate_of(_project("active", PAST), "ungoverned", reviews, TODAY)
    assert (found.state, gate.approval_now(reviews)) == (state, now)


@pytest.mark.parametrize(
    ("review", "expected"),
    [("ungoverned", "predates"), ("predates", "predates"), ("exempt", "exempt")],
)
def test_a_start_before_governance_is_never_a_bypass(review, expected):
    project = _project("active", PAST)
    found = gate.gates([project], {project.id: review}, {}, TODAY, date(2026, 6, 2))
    assert found[project.id].state == expected
    assert gate.summary(found, ratified=True)["confirmed_bypass"] == 0
    assert gate.summary(found, ratified=True)["reached"] == 0


@pytest.mark.parametrize(
    ("status", "start", "effective", "expected"),
    [
        ("active", PAST, date(2026, 6, 2), True),
        ("suspended", PAST, date(2026, 6, 2), True),
        ("active", PAST, date(2026, 6, 1), False),
        ("approved", PAST, date(2026, 6, 2), False),
        ("active", None, date(2026, 6, 2), False),
        ("active", PAST, None, False),
    ],
)
def test_what_predates_governance(status, start, effective, expected):
    assert ea_applicability.predates(_project(status, start), effective) is expected


def test_every_project_is_counted_once_and_compliance_has_its_own_population():
    states = [
        *(("approved", True), ("approved", False), ("approved_late", True)),
        *(("review_overdue", True), ("bypassed", True), ("went_ahead_rejected", True)),
        *(("undetermined", None), ("rejected", None)),
    ]
    found = {uuid.uuid4(): gate.Gate(*pair) for pair in states}
    summary = gate.summary(found, ratified=False)
    assert sum(summary["states"].values()) == summary["projects"] == 8
    # Approved but not started has not reached the gate yet.
    assert (summary["in_time"], summary["reached"], summary["compliance_pct"]) == (1, 5, 20.0)
    assert summary["confirmed_bypass"] == 2
    assert summary["rule_ratified"] is False


def test_nothing_at_the_gate_is_not_zero_percent():
    assert gate.summary({}, ratified=True)["compliance_pct"] is None


def test_the_rules_start_unratified_and_without_a_threshold():
    rules = reporting_rules.from_general(None)
    assert (rules["candidate_ratified"], rules["gate_ratified"]) == (False, False)
    assert (rules["gap_min_importance"], rules["exception_min_risk"]) == (None, None)
    held = reporting_rules.from_general({reporting_rules.SETTING: {"gate_ratified": True}})
    assert held["gate_ratified"] is True and held["candidate_max_level"] == 1
    assert reporting_rules.from_general({reporting_rules.SETTING: "broken"}) == rules


@pytest.mark.parametrize(
    ("value", "minimum", "expected"),
    [("high", "high", True), ("critical", "high", True), ("medium", "high", False)]
    + [(None, "low", False), ("odd", "low", False)],
)
def test_an_unrecorded_level_reaches_no_threshold(value, minimum, expected):
    assert reporting_rules.reaches(value, minimum) is expected
