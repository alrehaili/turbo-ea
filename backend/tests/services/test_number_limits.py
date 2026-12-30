"""What a number field may limit, for every writer."""

from __future__ import annotations

import pytest

from app.services.number_limits import number_problem

COUNT = {"key": "n", "type": "number", "min": 0, "integer": True}


@pytest.mark.parametrize(
    ("field", "value", "problem"),
    [
        (COUNT, 0, None),
        (COUNT, 7, None),
        (COUNT, 7.0, None),
        (COUNT, 7.5, "must be a whole number"),
        (COUNT, -1, "must be 0 or more"),
        (COUNT, -1.5, "must be 0 or more"),
        ({"min": 0}, 0.25, None),
        ({"min": 2.5}, 2.4, "must be 2.5 or more"),
        ({"min": 2.5}, 2.5, None),
        # Not a limit: a flag, a word, or nothing.
        ({"min": True}, 0, None),
        ({"min": "3"}, 0, None),
        ({}, -4.5, None),
    ],
)
def test_number_problem(field, value, problem):
    assert number_problem(field, value) == problem
