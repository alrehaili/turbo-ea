"""Pure rules of the maturity assessment lifecycle (services/maturity_governance.py)."""

import uuid

import pytest

from app.models.maturity import MaturityAssessment, MaturityDimensionScore
from app.services import maturity_governance as mg


def _score(level: int, weight: int = 1) -> MaturityDimensionScore:
    return MaturityDimensionScore(level=level, weight=weight)


def _assessment(status: str, created_by: uuid.UUID | None = None) -> MaturityAssessment:
    return MaturityAssessment(status=status, created_by=created_by)


ACTOR = uuid.uuid4()
OTHER = uuid.uuid4()
FULL = [_score(3), _score(4, weight=2)]


def test_coverage_counts_only_levels_on_the_scale():
    cov = mg.coverage([_score(0), _score(3, weight=2), _score(5)])
    assert (cov.assessed, cov.total) == (2, 3)
    assert (cov.assessed_weight, cov.total_weight) == (3, 4)
    assert cov.complete is False
    assert mg.coverage(FULL).complete is True
    assert mg.coverage([]).complete is False


@pytest.mark.parametrize(
    ("frm", "to"),
    [("draft", "approved"), ("approved", "submitted"), ("draft", "bogus")],
)
def test_disallowed_moves(frm, to):
    with pytest.raises(mg.MaturityLifecycleError) as err:
        mg.check_move(
            _assessment(frm, OTHER), to, ACTOR, can_approve=True, scores=FULL, reason=None
        )
    assert err.value.code == "invalid_transition"
    assert err.value.status == 409


def test_approval_rules_in_order():
    sub = _assessment("submitted", OTHER)
    with pytest.raises(mg.MaturityLifecycleError) as err:
        mg.check_move(sub, "approved", ACTOR, can_approve=False, scores=FULL, reason=None)
    assert err.value.code == "approval_forbidden"
    own = _assessment("submitted", ACTOR)
    with pytest.raises(mg.MaturityLifecycleError) as err:
        mg.check_move(own, "approved", ACTOR, can_approve=True, scores=FULL, reason=None)
    assert err.value.code == "self_approval"
    with pytest.raises(mg.MaturityLifecycleError) as err:
        mg.check_move(
            sub, "approved", ACTOR, can_approve=True, scores=[_score(3), _score(0)], reason=None
        )
    assert err.value.code == "incomplete_assessment"
    assert mg.check_move(sub, "approved", ACTOR, can_approve=True, scores=FULL, reason=" ") is None


def test_reopen_requires_reason():
    approved = _assessment("approved", OTHER)
    for reason in (None, "", "   short   "):
        with pytest.raises(mg.MaturityLifecycleError) as err:
            mg.check_move(approved, "draft", ACTOR, can_approve=False, scores=FULL, reason=reason)
        assert err.value.code == "reopen_reason_required"
    cleaned = mg.check_move(
        approved, "draft", ACTOR, can_approve=False, scores=FULL, reason="  Evidence revised  "
    )
    assert cleaned == "Evidence revised"


def test_returning_a_submission_needs_no_reason():
    sub = _assessment("submitted", OTHER)
    assert mg.check_move(sub, "draft", ACTOR, can_approve=False, scores=[], reason=None) is None


def test_require_editable_and_may_delete():
    mg.require_editable(_assessment("draft"))
    for status in ("submitted", "approved"):
        with pytest.raises(mg.MaturityLifecycleError) as err:
            mg.require_editable(_assessment(status))
        assert err.value.code == "assessment_locked"
    assert mg.may_delete(_assessment("draft"))
    assert mg.may_delete(_assessment("submitted"))
    assert not mg.may_delete(_assessment("approved"))


class _FakeSession:
    def __init__(self):
        self.added = []

    def add(self, row):
        self.added.append(row)


def test_apply_move_stamps_and_revokes_approval_and_records():
    db = _FakeSession()
    a = _assessment("submitted", OTHER)
    a.id = uuid.uuid4()
    mg.apply_move(db, a, "approved", ACTOR, reason=None, overall_score=70.0)
    assert (a.status, a.approved_by, a.overall_score) == ("approved", ACTOR, 70.0)
    assert a.approved_at is not None
    mg.apply_move(db, a, "draft", ACTOR, reason="Evidence revised", overall_score=10.0)
    assert (a.status, a.approved_by, a.approved_at) == ("draft", None, None)
    # Returning to draft keeps the last computed score; it is not re-scored.
    assert a.overall_score == 70.0
    rows = [(r.instrument, r.from_status, r.to_status, r.reason) for r in db.added]
    assert rows == [
        ("maturity", "submitted", "approved", None),
        ("maturity", "approved", "draft", "Evidence revised"),
    ]
