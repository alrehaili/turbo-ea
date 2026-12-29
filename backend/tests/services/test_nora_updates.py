"""The two NORA updates as pure changes to a card type: what moves, what stays."""

from __future__ import annotations

import copy

import pytest

from app.models.card_type import CardType
from app.services import nora_updates as updates


def _type(key: str, schema: list[dict], config: dict | None = None) -> CardType:
    return CardType(
        key=key, label=key, is_hidden=False, fields_schema=schema, section_config=config
    )


def _field(key: str, **extra) -> dict:
    return {"key": key, "label": key, "type": "text", **extra}


def _keys(schema: list[dict]) -> list[str]:
    return sorted(f["key"] for s in schema for f in s["fields"])


def _wanted(key: str) -> list[str]:
    sections = updates.definition()["layout"]["types"][key]
    return [k.lstrip("~") for _, keys in sections for k in keys]


@pytest.mark.parametrize("key", sorted(updates.definition()["layout"]["types"]))
def test_a_layout_moves_every_field_and_loses_none(key):
    wanted = _wanted(key)
    assert len(wanted) == len(set(wanted))
    before = [{"section": "NORA Alignment", "fields": [_field(k) for k in [*wanted, "mine"]]}]
    ct = _type(key, before)
    change = updates.layout_change(ct, hide={})
    assert _keys(change.fields_schema) == _keys(before)
    # A field nobody knows stays in its own section, and is named.
    assert change.local_fields == ["mine"]
    assert [f["key"] for f in change.fields_schema[-1]["fields"]] == ["mine"]
    assert change.fields_schema[-1]["section"] == "NORA Alignment"
    # The preview works on a copy, and a second run finds nothing.
    assert ct.fields_schema == before
    again = updates.layout_change(_type(key, change.fields_schema), hide={})
    assert not again.changes


def test_every_new_section_has_an_arabic_name():
    spec = updates.definition()["layout"]
    for sections in spec["types"].values():
        for name, _ in sections:
            assert spec["sections"][name]


def test_a_type_the_update_does_not_know_is_left_alone():
    assert updates.layout_change(_type("Custom", []), hide={}) is None
    assert updates.weight_change(_type("Custom", [])) is None


def test_only_a_label_nobody_changed_is_corrected():
    rule = updates.definition()["layout"]["labels"][0]
    key = next(k for k in updates.definition()["layout"]["types"] if rule["field"] in _wanted(k))
    shipped = {**_field(rule["field"]), "label": rule["from"]}
    own = {**shipped, "label": "My own words"}

    def label(field):
        change = updates.layout_change(_type(key, [{"section": "X", "fields": [field]}]), hide={})
        found = next(f for s in change.fields_schema for f in s["fields"])
        return found["label"], change.renamed

    assert label(shipped) == (rule["label"], [{"old": rule["from"], "new": rule["label"]}])
    assert label(own) == ("My own words", [])


def test_a_duplicate_is_hidden_only_when_no_value_would_be_lost():
    schema = [{"section": "X", "fields": [_field("isPersonalData"), _field("piiFlag")]}]

    def flag(change):
        return next(f for s in change.fields_schema for f in s["fields"] if f["key"] == "piiFlag")

    safe = updates.layout_change(_type("DataObject", schema), hide={"piiFlag": True})
    assert flag(safe)["hidden"] is True
    assert (safe.hidden_fields, safe.kept_visible) == (["piiFlag"], [])
    risky = updates.layout_change(_type("DataObject", schema), hide={"piiFlag": False})
    assert "hidden" not in flag(risky)
    assert (risky.hidden_fields, risky.kept_visible) == ([], ["piiFlag"])


def test_only_positional_weights_change():
    shipped = updates.definition()["weights"]["types"]["Server"]
    fields = [_field(k, weight=w) for k, w in shipped.items()]
    fields[0]["weight"] = 99
    fields.append(_field("mine", weight=7))
    ct = _type("Server", [{"section": "X", "fields": fields}])
    before = copy.deepcopy(ct.fields_schema)
    change = updates.weight_change(ct)
    after = {f["key"]: f["weight"] for f in change.fields_schema[0]["fields"]}
    assert after.pop("mine") == 7
    assert after.pop(fields[0]["key"]) == 99
    assert set(after.values()) == {1}
    assert len(change.weights) == len(shipped) - 1
    assert ct.fields_schema == before


def test_the_applied_version_is_read_defensively():
    assert updates.applied_version(None, "layout") == 0
    assert updates.applied_version({"noraUpdates": "x"}, "layout") == 0
    assert updates.applied_version({"noraUpdates": {"layout": 1}}, "layout") == 1
    assert updates.applied_version({"noraUpdates": {"layout": 1}}, "weights") == 0
