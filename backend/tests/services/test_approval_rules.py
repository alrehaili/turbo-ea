"""Conditional approval rules: when one applies, and what it finds missing."""

from __future__ import annotations

import pytest

from app.services import approval_gate, approval_rules


@pytest.mark.parametrize(
    ("value", "filled"),
    [(None, False), ("", False), ("  ", False), ([], False), ({}, False)]
    + [("x", True), (0, True), (False, True), (["a"], True)],
)
def test_is_filled(value, filled):
    assert approval_rules.is_filled(value) is filled


@pytest.mark.parametrize(
    ("when", "attributes", "expected"),
    [
        (None, {}, True),
        ({"any_filled": ["a", "b"]}, {"b": 1}, True),
        ({"any_filled": ["a", "b"]}, {"c": 1}, False),
        ({"field": "s", "not_equals": ["ok"]}, {"s": "bad"}, True),
        ({"field": "s", "not_equals": ["ok"]}, {"s": "ok"}, False),
        ({"field": "s", "not_equals": ["ok"]}, {}, True),
        ({"field": "s"}, {}, False),
        ({"field": "s"}, {"s": "ok"}, True),
    ],
)
def test_applies(when, attributes, expected):
    rule = {"id": "r"} if when is None else {"id": "r", "when": when}
    assert approval_rules.applies(rule, attributes) is expected


def test_missing_fields_lists_each_key_once_and_skips_rules_that_do_not_apply():
    rules = [
        {"id": "1", "require_fields": ["a", "b"]},
        {"id": "2", "require_fields": ["b", "c"]},
        {"id": "3", "when": {"any_filled": ["x"]}, "require_fields": ["d"]},
        {"id": "4", "require_any_relation": []},
    ]
    assert approval_rules.missing_fields(rules, {"a": "here"}) == ["b", "c"]


LINK = {"key": "relA", "label": "owned by", "side": "target", "other_type_key": "Unit"}


def test_rules_block_whatever_the_policy_says():
    schema = [{"section": "S", "fields": [{"key": "a", "label": "Field A"}]}]
    out = approval_gate.evaluate(
        approval_gate.NO_POLICY, {}, None, schema, None, ["a"], [{**LINK, "alternatives": []}]
    )
    assert out.blocked
    assert [f["label"] for f in out.missing_required_fields] == ["Field A"]
    assert [r["key"] for r in out.missing_relations] == ["relA"]


def test_a_link_already_missing_as_mandatory_is_listed_once():
    out = approval_gate.evaluate(
        approval_gate.NO_POLICY, {"relations": [LINK]}, None, None, None, [], [LINK]
    )
    assert out.missing_relations == [LINK]
