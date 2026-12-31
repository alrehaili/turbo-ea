"""Which building blocks need each other, and that no writer creates a card of an
inactive one. The switch itself: ``tests/api/govorg/test_type_activation.py``."""

from __future__ import annotations

import ast
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.services import semantics
from app.services.govorg_metamodel import shipped_release
from app.services.type_activation import (
    missing_for,
    module_types,
    needed_by,
    needs_of,
    settled,
)

APP = Path(__file__).resolve().parents[2] / "app"


def _rel(source: str, target: str, *mandatory: str) -> dict:
    return {
        "source_type_key": source,
        "target_type_key": target,
        "source_mandatory": "source" in mandatory,
        "target_mandatory": "target" in mandatory,
    }


#: B needs A, C needs B, D needs one of A and B, E needs nobody else.
NEEDS = {
    "A": [],
    "B": [frozenset({"A"})],
    "C": [frozenset({"B"})],
    "D": [frozenset({"A", "B"})],
    "E": [],
}


class TestNeedsOf:
    def test_a_mandatory_end_needs_the_other_one(self):
        relations = {
            "ab": _rel("A", "B", "target"),
            "bc": _rel("B", "C", "source"),
            "ac": _rel("A", "C"),
        }
        assert needs_of({"A": [], "B": None, "C": []}, relations) == {
            "A": [],
            "B": [frozenset({"A"}), frozenset({"C"})],
            "C": [],
        }

    def test_a_link_to_the_same_type_is_no_need(self):
        assert needs_of({"A": []}, {"aa": _rel("A", "A", "source", "target")}) == {"A": []}

    def test_an_approval_rule_needs_one_of_its_links(self):
        relations = {"ad": _rel("A", "D"), "db": _rel("D", "B")}
        rule = {
            "require_any_relation": [
                {"key": "ad", "side": "target"},
                {"key": "db", "side": "source"},
                {"key": "gone", "side": "source"},
            ]
        }
        assert needs_of({"D": [rule, {}]}, relations) == {"D": [frozenset({"A", "B"})]}

    def test_rows_are_read_like_definitions(self):
        row = SimpleNamespace(**_rel("A", "B", "target"))
        assert needs_of({"B": []}, {"ab": row}) == {"B": [frozenset({"A"})]}

    def test_the_shipped_definition(self):
        release = shipped_release()
        needs = needs_of(
            {k: d["approval_rules"] for k, d in release.types.items()}, release.relations
        )
        assert needed_by("Phase", needs, set()) == ["Step"]
        assert needed_by("License", needs, set()) == []
        assert "Application" in needed_by("OrganizationalUnit", needs, set())
        assert missing_for("Phase", needs, {"BeneficiaryJourney"}) == ["BeneficiaryJourney"]


class TestNeededBy:
    def test_only_active_types_that_have_no_other_choice(self):
        assert needed_by("A", NEEDS, set()) == ["B"]
        assert needed_by("A", NEEDS, {"B"}) == ["D"]
        assert needed_by("A", NEEDS, {"B", "D"}) == []
        assert needed_by("B", NEEDS, set()) == ["C"]
        assert needed_by("E", NEEDS, set()) == []

    def test_what_is_missing_to_come_back(self):
        assert missing_for("B", NEEDS, {"A", "B"}) == ["A"]
        assert missing_for("D", NEEDS, {"B", "D"}) == []
        assert missing_for("D", NEEDS, {"A", "B", "D"}) == ["A", "B"]
        assert missing_for("unknown", NEEDS, {"A"}) == []


class TestSettled:
    def test_what_may_stay_inactive_does(self):
        assert settled({"C", "B"}, NEEDS, set()) == {"B", "C"}
        assert settled(set(), NEEDS, {"A"}) == frozenset()

    def test_a_type_in_use_comes_back_with_everything_it_needs(self):
        # C has cards, so it needs B, and B needs A.
        assert settled({"A", "B", "C", "E"}, NEEDS, {"C"}) == {"E"}

    def test_an_active_type_brings_back_what_it_needs(self):
        assert settled({"A"}, NEEDS, set()) == frozenset()


def test_modules_that_are_on_hold_their_type():
    semantics.use_profile(semantics.GOVORG)
    try:
        assert module_types({}) == {"BusinessProcess": "bpm"}
        assert module_types({"bpmEnabled": False}) == {}
        assert module_types({"bpmEnabled": False, "ppmEnabled": True}) == {"Project": "ppm"}
    finally:
        semantics.use_profile(None)


#: Create cards on the standard metamodel only, where a hidden type is no rule.
SEEDS = ("seed_",)


def _card_writers() -> dict[str, bool]:
    """``{file: function}`` of every ``Card(...)`` in ``app``, and whether that function
    asks for the building block to be active."""
    found = {}
    for path in APP.rglob("*.py"):
        if path.name.startswith(SEEDS) or "models" in path.parts:
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if not isinstance(node, (ast.AsyncFunctionDef, ast.FunctionDef)):
                continue
            calls = [c.func for c in ast.walk(node) if isinstance(c, ast.Call)]
            if any(isinstance(f, ast.Name) and f.id == "Card" for f in calls):
                found[f"{path.relative_to(APP).as_posix()}:{node.name}"] = any(
                    isinstance(f, ast.Attribute) and f.attr in ("require_active", "inactive_name")
                    for f in calls
                )
    return found


@pytest.mark.source_scan
def test_every_card_writer_refuses_an_inactive_building_block():
    writers = _card_writers()
    assert len(writers) >= 7
    assert [name for name, asks in writers.items() if not asks] == []
