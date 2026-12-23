"""The one gap-traceability rule (assessment finding F03), no database."""

from __future__ import annotations

import pytest
from sqlalchemy.dialects import postgresql

from app.models.card import Card
from app.services import semantics
from app.services.gap_scope import (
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
