"""The NORA updates as pure changes to a card type: what moves, what stays."""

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


# ── Section names (UX-05) ──────────────────────────────────────────────

ARABIC = {
    "Assessment": "تقييم",
    "Cost & Ownership": "التكلفة والملكية",
    "Technical Information": "المعلومات التقنية",
    "License Details": "التفاصيل التقنية",
}


def _shipped(key: str) -> list[dict]:
    """The sections as the layout update leaves them."""
    return [
        {
            "section": name,
            "translations": {"ar": ARABIC.get(name, name), "en": name, "fr": "Ancien"},
            "fields": [_field(k.lstrip("~")) for k in keys],
        }
        for name, keys in updates.definition()["layout"]["types"][key]
    ]


def _names(change) -> dict[str, str]:
    return {s["section"]: s["translations"]["ar"] for s in change.fields_schema}


def test_the_application_gets_the_approved_names_and_a_recovery_section():
    before = _shipped("Application")
    change = updates.names_change(_type("Application", before))
    names = _names(change)
    assert list(names) == [
        "Application Information",
        "Portfolio Assessment",
        "Resilience & Recovery",
        "Costs, Usage & Supplier",
        "Technical Information",
        "Reference Model Mapping",
    ]
    assert names["Portfolio Assessment"] == "تقييم محفظة التطبيقات"
    assert names["Resilience & Recovery"] == "الاستمرارية والتعافي"
    assert names["Costs, Usage & Supplier"] == "التكاليف والاستخدام والمورّد"
    by_name = {s["section"]: s for s in change.fields_schema}
    assert [f["key"] for f in by_name["Resilience & Recovery"]["fields"]] == [
        "rto",
        "rpo",
        "recoveryTier",
    ]
    # The old name in another language does not stay behind.
    assert by_name["Portfolio Assessment"]["translations"] == {
        "ar": "تقييم محفظة التطبيقات",
        "en": "Portfolio Assessment",
    }
    assert _keys(change.fields_schema) == _keys(before)
    assert [m["to"] for m in change.moved] == ["Resilience & Recovery"] * 3
    assert change.section_names[0] == {
        "old": "Assessment",
        "new": "Portfolio Assessment",
        "old_ar": "تقييم",
        "new_ar": "تقييم محفظة التطبيقات",
    }
    assert change.kept_sections == []
    # The preview works on a copy, and a second run finds nothing.
    assert before == _shipped("Application")
    again = updates.names_change(_type("Application", change.fields_schema))
    assert not again.changes
    assert again.kept_sections == []


def test_the_interface_and_the_arabic_name_of_the_license():
    interface = updates.names_change(_type("Interface", _shipped("Interface")))
    assert _names(interface)["Connection & Exchange"] == "الاتصال والتبادل"
    license_ = updates.names_change(_type("License", _shipped("License")))
    details = license_.fields_schema[0]
    assert details["section"] == "License Details"
    assert details["translations"] == {
        "ar": "تفاصيل الترخيص",
        "en": "License Details",
        "fr": "Ancien",
    }
    assert not updates.names_change(_type("License", license_.fields_schema)).changes


def test_what_an_administrator_set_or_added_goes_along():
    schema = _shipped("Application")
    schema[1]["fields"].append(_field("mine"))
    schema[1] |= {"hideInFilters": True, "columns": 1}
    config = {
        "custom:1": {"hidden": True},
        "custom:4": {"defaultExpanded": True},
        "__order": ["custom:1", "relations", "custom:0", "custom:2", "custom:3", "custom:4"],
    }
    change = updates.names_change(_type("Application", schema, config))
    first, second = change.fields_schema[1:3]
    assert [f["key"] for f in first["fields"]][-1] == "mine"
    assert (first["hideInFilters"], first["columns"]) == (True, 1)
    assert (second["hideInFilters"], second["columns"]) == (True, 1)
    assert change.section_config == {
        "custom:1": {"hidden": True},
        "custom:2": {"hidden": True},
        "custom:5": {"defaultExpanded": True},
        "__order": [
            "custom:1",
            "custom:2",
            "relations",
            "custom:0",
            "custom:3",
            "custom:4",
            "custom:5",
        ],
    }


@pytest.mark.parametrize(
    ("changed", "kept"),
    [
        ({"section": "Money"}, "Money"),
        ({"translations": {"ar": "أموالنا"}}, "Cost & Ownership"),
        ({"translations": {"ar": "التكلفة والملكية", "en": "Money"}}, "Cost & Ownership"),
    ],
)
def test_a_name_somebody_chose_stays_and_is_listed(changed, kept):
    schema = _shipped("Application")
    schema[2] |= changed
    change = updates.names_change(_type("Application", schema))
    assert change.kept_sections == [kept]
    assert schema[2] in change.fields_schema
    # The other section of the type is still renamed.
    assert [n["new"] for n in change.section_names] == ["Portfolio Assessment"]


def test_a_new_name_already_in_use_is_not_taken_twice():
    own = {"section": "Resilience & Recovery", "fields": [_field("mine")]}
    change = updates.names_change(_type("Application", [*_shipped("Application"), own]))
    assert change.kept_sections == ["Resilience & Recovery"]
    assert change.moved == []
    assert change.fields_schema[-1] == own
    own = {"section": "Portfolio Assessment", "fields": [_field("mine")]}
    change = updates.names_change(_type("Application", [*_shipped("Application"), own]))
    assert change.kept_sections == ["Assessment"]
    assert [n["new"] for n in change.section_names] == ["Costs, Usage & Supplier"]


def test_a_section_of_an_extension_is_never_renamed():
    schema = [{"section": "Technical Information", "ext": "demo", "fields": [_field("x")]}]
    change = updates.names_change(_type("Interface", schema))
    assert not change.changes
    assert change.fields_schema == schema
    assert updates.names_change(_type("Interface", [])).changes is False


def test_recovery_fields_alone_do_not_leave_an_empty_section():
    schema = [{"section": "Assessment", "fields": [_field("rto"), _field("rpo")]}]
    change = updates.names_change(_type("Application", schema))
    assert [s["section"] for s in change.fields_schema] == ["Portfolio Assessment"]
    assert change.moved == []


def test_a_type_without_new_names_is_left_alone():
    assert updates.names_change(_type("Server", [])) is None
