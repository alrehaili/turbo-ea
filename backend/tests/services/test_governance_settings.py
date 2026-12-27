"""Activation and effective date: two settings (services/governance_settings.py).

[FORK]
"""

from datetime import date
from types import SimpleNamespace

import pytest

from app.services import governance_settings as gs
from app.services import semantics
from app.services.governance_transitions import LifecycleError
from app.services.workspace_io.secrets import INSTANCE_LOCAL_GENERAL_KEYS

ADMIN = SimpleNamespace(display_name="Admin")


@pytest.fixture(autouse=True)
def govorg():
    semantics.use_profile(semantics.GOVORG)
    yield
    semantics.use_profile(None)


def _switch(active, on):
    return {"active": active, "at": f"{on}T10:00:00+00:00", "by": "A", "reason": "r"}


@pytest.mark.parametrize(
    ("day", "expected"),
    [
        (date(2026, 4, 30), False),
        (date(2026, 5, 1), True),
        (date(2026, 5, 31), True),
        (date(2026, 6, 1), False),
        (date(2026, 7, 1), True),
        (date(2027, 1, 1), True),
    ],
)
def test_the_rules_apply_only_while_the_workflow_was_on(day, expected):
    flow = gs.Workflow(
        True,
        [_switch(True, "2026-05-01"), _switch(False, "2026-06-01"), _switch(True, "2026-07-01")],
    )
    assert flow.active_on(day) is expected


def test_off_and_without_a_date_until_somebody_sets_them():
    for general in (None, {}, {gs.WORKFLOW: "broken", gs.EFFECTIVE_DATE: 3}):
        assert gs.workflow_of(general) == gs.Workflow()
        assert gs.effective_of(general) == gs.Effective()


def test_every_change_of_the_date_is_kept_with_its_reason():
    first = gs.dated({}, date(2027, 1, 1), "Decision 7", "Agreed", ADMIN)
    second = gs.dated({gs.EFFECTIVE_DATE: first}, None, "ignored", "Withdrawn", ADMIN)
    assert (first["date"], first["basis"]) == ("2027-01-01", "Decision 7")
    assert (second["date"], second["basis"]) == (None, None)
    assert [e["reason"] for e in second["history"]] == ["Agreed", "Withdrawn"]
    # The formal date says nothing about the activation.
    assert gs.workflow_of({gs.EFFECTIVE_DATE: second}).active is False


@pytest.mark.parametrize(
    ("day", "basis", "reason", "code"),
    [
        (date(2027, 1, 1), " ", "x", "basis_required"),
        (date(2027, 1, 1), "D", None, "reason_required"),
        (None, None, "x", "no_change"),
    ],
)
def test_an_incomplete_date_is_refused(day, basis, reason, code):
    with pytest.raises(LifecycleError) as err:
        gs.dated({}, day, basis, reason, ADMIN)
    assert err.value.code == code


def test_only_the_activation_stays_behind_in_a_transfer():
    assert gs.WORKFLOW in INSTANCE_LOCAL_GENERAL_KEYS
    assert gs.EFFECTIVE_DATE not in INSTANCE_LOCAL_GENERAL_KEYS


def test_other_metamodels_have_neither():
    semantics.use_profile(None)
    held = {gs.WORKFLOW: {"active": True}, gs.EFFECTIVE_DATE: {"date": "2027-01-01"}}
    assert gs.workflow_of(held).active is False
    assert gs.effective_of(held).day is None
    with pytest.raises(LifecycleError):
        gs.dated({}, date(2027, 1, 1), "D", "x", ADMIN)
