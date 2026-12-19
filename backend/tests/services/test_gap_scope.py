"""The one gap-traceability rule (assessment finding F03), no database."""

from __future__ import annotations

import pytest
from sqlalchemy.dialects import postgresql

from app.models.card import Card
from app.services.gap_scope import (
    DELIVERING_TYPE,
    DELIVERY_CONTAINER_TYPES,
    changed_card_clause,
    is_change,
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
    assert DELIVERY_CONTAINER_TYPES == ("Initiative", "Project")
    assert DELIVERING_TYPE == "Initiative"
    assert DELIVERING_TYPE in DELIVERY_CONTAINER_TYPES


def test_clause_excludes_containers_in_sql():
    sql = str(
        changed_card_clause(Card).compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "NOT IN ('Initiative', 'Project')" in sql
    assert "'target', 'transition'" in sql
    assert "'retire'" in sql
