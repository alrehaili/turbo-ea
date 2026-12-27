"""The one gap-traceability rule (assessment finding F03), no database."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy.dialects import postgresql

from app.models.card import Card
from app.services import semantics
from app.services.gap_scope import (
    changed_card_clause,
    delivery_state,
    is_change,
    kind_of,
    recorded_actions,
)


@pytest.mark.parametrize(
    ("card_type", "state", "change_type", "expected"),
    [
        ("Application", "target", None, True),
        ("Application", "transition", "modify", True),
        ("Application", "current", "retire", True),
        ("Application", "current", None, False),
        ("Application", "current", "modify", False),
        ("Application", None, None, False),
        ("Initiative", "transition", None, False),
        ("Initiative", "target", "replace", False),
        ("Initiative", "current", "retire", False),
        ("Project", "transition", None, False),
        ("Project", "target", None, False),
    ],
)
def test_is_change(card_type, state, change_type, expected):
    assert is_change(card_type, state, change_type) is expected


def test_delivery_containers_and_deliverer():
    assert semantics.type_keys("delivery_containers") == ("Initiative", "Project")
    assert semantics.type_key("delivery") == "Initiative"


def test_clause_excludes_containers_in_sql():
    sql = str(
        changed_card_clause(Card).compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "NOT IN ('Initiative', 'Project')" in sql
    assert "'target', 'transition'" in sql
    assert "'retire'" in sql


@pytest.fixture
def govorg():
    semantics.use_profile(semantics.GOVORG)
    yield
    semantics.use_profile(None)


def _card(state="current", change_type=None, succeeds=False):
    return Card(
        type="Application",
        name="A",
        architecture_state=state,
        change_type=change_type,
        successor_id=uuid.uuid4() if succeeds else None,
    )


@pytest.mark.parametrize(
    ("card", "said", "kind"),
    [
        # The link of the project states the change, whatever the card's state is.
        (_card("transition"), ["retires"], "retire"),
        (_card("target", "create"), ["replaces"], "replace"),
        (_card(), ["enhancesModifies"], "modify"),
        (_card(), ["introduces"], "create"),
        # Two projects: what ends up retired is not a new card.
        (_card(), ["introduces", "retires"], "retire"),
        # A link that says nothing leaves it to the card.
        (_card("target", "modify"), [None], "modify"),
        (_card("target"), [], "create"),
        (_card("transition"), [], "not_recorded"),
        (_card(), [None], "not_recorded"),
    ],
)
def test_kind_of_a_govorg_change(govorg, card, said, kind):
    assert kind_of(recorded_actions(card, said)) == kind


@pytest.mark.parametrize(
    ("card", "said", "kind"),
    [
        # The standard metamodel states the change on the card.
        (_card("target", "replace"), ["introduces"], "replace"),
        (_card("target", "consolidate"), [], "replace"),
        (_card("target", "create", succeeds=True), [], "replace"),
        (_card("target", "retire"), [], "retire"),
        (_card("current", "retire", succeeds=True), [], "retire"),
        (_card("transition", "modify"), [], "modify"),
        (_card("transition"), ["retires"], "retire"),
        (_card("transition"), [], "not_recorded"),
        (_card("target"), [], "create"),
    ],
)
def test_kind_of_a_standard_change(card, said, kind):
    assert kind_of(recorded_actions(card, said)) == kind


@pytest.mark.parametrize(
    ("said", "state"),
    [
        ([], "not_stated"),
        (["delivered", None], "not_stated"),
        (["proposed"], "planned"),
        (["proposed", "delivered"], "partly"),
        (["delivered", "delivered"], "delivered"),
    ],
)
def test_delivery_state(said, state):
    assert delivery_state(said) == state
