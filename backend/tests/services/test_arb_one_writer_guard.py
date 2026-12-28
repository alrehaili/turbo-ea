"""Guard: board decisions have one writer, ``app/services/arb_decisions.py``.

A decided review never changes. That holds only while nothing else opens a review,
moves its status or sets the marks of a decision, so this scan fails on a second
writer. Demo seeders build finished records and are listed.

Reads ``app/`` as source, so it is a ``source_scan``.

[FORK]
"""

from __future__ import annotations

import ast

import pytest

from tests.app_source import iter_py

pytestmark = pytest.mark.source_scan

WRITER = "services/arb_decisions.py"
SEEDERS = {"services/seed_demo_executive.py", "services/seed_demo_extended.py"}
#: Columns only a board review has.
MARKS = {"decision_makers", "earlier_approval", "replaced_on", "replaced_kind", "void_reason"}


def _called(node: ast.Call) -> str:
    return getattr(node.func, "id", getattr(node.func, "attr", ""))


def _writes(tree: ast.AST) -> set[str]:
    found: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and _called(node) in {"ArbReview", "set_arb_status"}:
            found.add(_called(node))
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Attribute) and target.attr in MARKS:
                    found.add(target.attr)
    return found


def _by_file() -> dict[str, set[str]]:
    return {path: _writes(ast.parse(text)) for path, text in iter_py().items()}


def test_nothing_else_writes_a_board_decision():
    others = {
        path: names
        for path, names in _by_file().items()
        if names and path != WRITER and path not in SEEDERS
    }
    assert others == {}


def test_the_scan_sees_the_writer():
    assert _by_file()[WRITER] == {"ArbReview", "set_arb_status", *MARKS}
