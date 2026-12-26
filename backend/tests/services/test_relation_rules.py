"""The pure half of the relationship rules, and the guard that every writer asks
them. The behaviour per writer is in ``tests/api/test_relation_rules_writers.py``."""

from __future__ import annotations

import ast
from datetime import date
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.services.relation_rules import (
    RelationRuleError,
    error_text,
    invalid_attribute,
    missing_attribute,
    most_at_once,
    occupied_period,
)

TODAY = date(2026, 6, 15)


@pytest.mark.parametrize(
    "lifecycle, expected",
    [
        (None, (TODAY, date.max)),
        ({}, (TODAY, date.max)),
        ({"active": "2020-01-01"}, (TODAY, date.max)),
        ({"active": "2027-01-01"}, (date(2027, 1, 1), date.max)),
        ({"active": "2020-01-01", "endOfLife": "2027-01-01"}, (TODAY, date(2027, 1, 1))),
        ({"endOfLife": "2026-06-16"}, (TODAY, date(2026, 6, 16))),
        # End of Life is inclusive: a relation ending today has ended.
        ({"endOfLife": "2026-06-15"}, None),
        # Planned with no Active date: it has not started and may never.
        ({"plan": "2026-01-01"}, None),
        ({"phaseIn": "2026-01-01"}, None),
    ],
)
def test_the_period_a_relation_takes_room_for(lifecycle, expected):
    assert occupied_period(lifecycle, TODAY) == expected


class TestMostAtOnce:
    a, b, c, d = (date(2027, m, 1) for m in (1, 4, 7, 10))

    def test_nothing_else(self):
        assert most_at_once((self.a, self.d), []) == 0

    def test_back_to_back_periods_do_not_overlap(self):
        assert most_at_once((self.b, self.c), [(self.a, self.b), (self.c, self.d)]) == 0

    def test_two_that_never_meet_count_as_one(self):
        assert most_at_once((self.a, self.d), [(self.a, self.b), (self.c, self.d)]) == 1

    def test_two_that_meet_inside_count_as_two(self):
        assert most_at_once((self.a, self.d), [(self.a, self.c), (self.b, self.d)]) == 2

    def test_one_that_starts_later_is_seen(self):
        assert most_at_once((self.a, self.d), [(self.c, date.max)]) == 1


SCHEMA = [
    {"key": "level", "label": "Level", "type": "single_select", "options": [{"key": "high"}]},
    {"key": "kinds", "type": "multiple_select", "options": [{"key": "a"}, {"key": "b"}]},
    {"key": "main", "type": "boolean"},
    {"key": "share", "type": "number"},
    {"key": "since", "type": "date"},
    {"key": "note", "type": "text"},
    {"key": "extra", "type": "an_extension_type"},
]


class TestAttributes:
    @pytest.mark.parametrize(
        "attributes",
        [
            None,
            {},
            {"level": "high", "kinds": ["a", "b"], "main": False, "share": 1.5},
            {"since": "2026-01-31", "note": "x", "extra": {"anything": 1}},
            {"level": None, "kinds": [], "note": "", "share": None},
        ],
    )
    def test_a_value_that_fits(self, attributes):
        assert invalid_attribute(SCHEMA, attributes) is None

    @pytest.mark.parametrize(
        "key, value",
        [
            ("level", "low"),
            ("level", ["high"]),
            ("kinds", "a"),
            ("kinds", ["a", "z"]),
            ("main", "yes"),
            ("share", "1"),
            ("share", True),
            ("since", "31/01/2026"),
            ("since", 5),
            ("note", 5),
        ],
    )
    def test_a_value_that_does_not(self, key, value):
        assert invalid_attribute(SCHEMA, {key: value})["key"] == key

    def test_an_unknown_key_is_named(self):
        assert invalid_attribute(SCHEMA, {"nope": 1}) == {"key": "nope", "label": "nope"}
        assert invalid_attribute(None, {"nope": 1})["key"] == "nope"

    def test_a_stored_value_is_left_alone_and_a_new_one_is_not(self):
        assert invalid_attribute(SCHEMA, {"level": "old"}, {"level": "old"}) is None
        assert invalid_attribute(SCHEMA, {"level": "low"}, {"level": "old"})["key"] == "level"

    def test_a_required_field(self):
        schema = [{"key": "role", "required": True}, {"key": "note"}]
        row = SimpleNamespace()
        assert missing_attribute(schema, {"note": "x"}, None)["key"] == "role"
        assert missing_attribute(schema, None, None)["key"] == "role"
        assert missing_attribute(schema, {"role": ""}, row)["key"] == "role"
        assert missing_attribute(schema, {"role": False}, None) is None
        # Changing only the dates of an existing row does not ask for it.
        assert missing_attribute(schema, None, row) is None


def test_the_error_carries_a_code_and_reads_as_a_sentence():
    exc = RelationRuleError(409, "relation_cycle", "A circle", card="X")
    assert str(exc) == "A circle"
    assert exc.detail == {"code": "relation_cycle", "message": "A circle", "params": {"card": "X"}}
    assert error_text(exc) == "A circle"
    assert error_text(HTTPException(404, "Card not found")) == "Card not found"
    assert error_text(HTTPException(400, {"error": "x"})) == "{'error': 'x'}"


# ---------------------------------------------------------------------------
# Recurrence guard: a function that writes a relation asks the rules first
# ---------------------------------------------------------------------------

_APP = Path(__file__).resolve().parents[2] / "app"
_WRITES = {"Relation", "add_relation", "merge_relation_fields"}
_RULES = {"check", "refusal", "allowed"}

# Functions that write a relation without asking, and why that is right.
_ASKED_ELSEWHERE: dict[str, str] = {
    "services/card_write_service.py::add_relation": "stages the row; its callers ask",
}
# Demo data for the other metamodel profiles, written by the code itself.
_DEMO_SEEDERS = "services/seed_"
# Dataclasses of the same name.
_NOT_THE_MODEL = ("services/migration/sources/", "services/migration/export_snapshot.py")


def _called(node: ast.AST) -> set[str]:
    out = set()
    for call in ast.walk(node):
        if isinstance(call, ast.Call):
            func = call.func
            if isinstance(func, ast.Name):
                out.add(func.id)
            elif isinstance(func, ast.Attribute):
                out.add(func.attr)
    return out


# Both scans parse app/ and match function names, which mutmut renames
# (x_<name>__mutmut_orig), so they are source_scan and are left out under mutmut.
def _writers() -> dict[str, set[str]]:
    found = {}
    for path in _APP.rglob("*.py"):
        rel = path.relative_to(_APP).as_posix()
        if rel.startswith((_DEMO_SEEDERS, *_NOT_THE_MODEL)):
            continue
        for node in ast.parse(path.read_text(encoding="utf-8")).body:
            functions = node.body if isinstance(node, ast.ClassDef) else [node]
            for fn in functions:
                if isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    called = _called(fn)
                    if called & _WRITES:
                        found[f"{rel}::{fn.name}"] = called
    return found


@pytest.mark.source_scan
def test_every_relation_writer_asks_the_rules():
    unguarded = [
        name
        for name, called in _writers().items()
        if name not in _ASKED_ELSEWHERE and not ("load" in called and called & _RULES)
    ]
    assert not unguarded, (
        "These functions write a relation without asking the relationship rules. Call "
        "RelationRules.check (or .refusal) from app.services.relation_rules before the "
        f"write: {unguarded}"
    )


@pytest.mark.source_scan
def test_the_scan_still_sees_the_known_writers():
    writers = _writers()
    assert set(_ASKED_ELSEWHERE) <= set(writers)
    assert {
        "api/v1/relations.py::apply_relation_operations",
        "api/v1/scenarios.py::merge_scenario",
        "services/card_write_service.py::upsert_relation",
        "services/catalogue_common.py::add_relation_once",
        "services/element_relation_sync.py::sync_element_relations",
        "services/migration/apply.py::_apply_relation_pass",
        "services/rollback_service.py::_apply_recreate_relation",
        "services/survey_apply.py::apply_relation_change",
        "services/turbolens_commit.py::execute_commit",
        "services/workspace_io/applier.py::_apply_relations",
    } <= set(writers)
