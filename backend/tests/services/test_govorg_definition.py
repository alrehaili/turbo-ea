"""The shipped GovOrg definition agrees with FC06 and the approved decisions, and
its lock tells the workspace's own additions from the definition's structure."""

from __future__ import annotations

import copy
import json
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.core.relation_purposes import RELATION_PURPOSES
from app.services import govorg_metamodel as govorg

ROOT = Path(__file__).resolve().parents[3]
RELEASE = govorg.shipped_release()


def _fields(definition: dict) -> dict[str, dict]:
    return {f["key"]: f for s in definition["fields_schema"] for f in s["fields"]}


# ── The files ──────────────────────────────────────────────────────────


@pytest.mark.source_scan
def test_the_files_match_a_rebuild_from_the_specification():
    """A hand edit of a generated file, or a decision changed without a rebuild."""
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "govorg" / "build.py"), "--check"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        env={**__import__("os").environ, "PYTHONUTF8": "1"},
    )
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.source_scan
def test_every_specification_id_has_a_place():
    spec = json.loads(
        (ROOT / "docs" / "GovOrg-EA-Metamodel-FC06-Implementation-Specification.json").read_text(
            encoding="utf-8"
        )
    )
    blocks = {t["ref"] for t in RELEASE.types.values()}
    assert blocks == {b["id"] for b in spec["metamodel"]["building_blocks"]}
    deferred = json.loads((govorg.DEFINITION_DIR / "deferred.json").read_text(encoding="utf-8"))
    created = {r["ref"] for r in RELEASE.relations.values()}
    set_aside = {r["ref"] for r in deferred["relationships"]}
    assert not created & set_aside
    enabled = {
        r["id"]
        for r in spec["metamodel"]["relationships"]
        if r["disposition"] == "enabled_canonical"
    }
    assert enabled <= created
    # Nothing is added without an approved decision: GD-06 (801) and GD-26
    # (802-808). FC06 leaves three "Replaces" links to native lineage.
    known = {r["id"] for r in spec["metamodel"]["relationships"]}
    assert created - known == {f"REL-{n}" for n in range(801, 809)}
    assert created & known - enabled == {"REL-173", "REL-246", "REL-369"}
    assert len(known) + 8 == RELEASE.counts["relationships"]


def test_every_relationship_has_a_place():
    """502 = types in the metamodel, held by a built-in feature, or deferred."""
    deferred = json.loads((govorg.DEFINITION_DIR / "deferred.json").read_text(encoding="utf-8"))
    created = {r["ref"] for r in RELEASE.relations.values()}
    native = {r["ref"]: r for r in RELEASE.native}
    set_aside = {r["ref"] for r in deferred["relationships"]}
    # Replaces is both: a type of its own, shown as the card's lineage.
    lineage = {ref for ref, r in native.items() if r["held_in"] == "successor"}
    assert created & native.keys() == lineage
    assert len(created | native.keys() | set_aside) == RELEASE.counts["relationships"]
    for r in RELEASE.native:
        source = RELEASE.types[r["source_type_key"]]
        assert r["target_type_key"] in RELEASE.types
        assert r["translations"]["label"]["ar"]
        if r["held_in"] == "hierarchy":
            assert source["has_hierarchy"]
        elif r["held_in"] == "successor":
            assert source["has_successors"]


def test_every_relation_type_has_a_known_purpose():
    used = {r["purpose"] for r in RELEASE.relations.values()}
    assert used == set(RELATION_PURPOSES)
    changes = [r for r in RELEASE.relations.values() if r["source_type_key"] == "Project"]
    # One table on the project card: every Changes link carries the same facts.
    facts = {
        tuple(f["key"] for f in r["attributes_schema"]) for r in changes if r["purpose"] == "change"
    }
    assert len(facts) == 1


def test_counts():
    assert len(RELEASE.types) == 55
    assert len(RELEASE.relations) == 472
    assert RELEASE.counts["attributes"] == 721
    assert RELEASE.counts["relationships"] == 502
    assert RELEASE.counts["dga_rows"] == 734


def test_no_retired_type_is_defined():
    assert not RELEASE.retired_types & set(RELEASE.types)


def test_every_relation_joins_two_blocks_and_names_its_limits():
    for r in RELEASE.relations.values():
        assert r["source_type_key"] in RELEASE.types
        assert r["target_type_key"] in RELEASE.types
        assert r["impact_propagation"] in ("none", "source_to_target", "target_to_source")
        assert r["max_sources_per_target"] in (None, 1)
        assert r["description"]


def test_everything_a_person_reads_has_an_arabic_label():
    missing = []

    def need(where: str, translations: dict, *path: str) -> None:
        value = translations
        for part in path:
            value = (value or {}).get(part)
        if not value:
            missing.append(where)

    for t in RELEASE.types.values():
        need(t["ref"], t["translations"], "label", "ar")
        need(t["ref"], t["translations"], "description", "ar")
        for s in t["fields_schema"]:
            need(f"{t['ref']} {s['section']}", s["translations"], "ar")
            for f in s["fields"]:
                need(f["key"], f["translations"], "ar")
                for o in f.get("options") or []:
                    need(f"{f['key']}.{o['key']}", o["translations"], "ar")
    for r in RELEASE.relations.values():
        for part in ("label", "reverse_label", "description"):
            need(r["ref"], r["translations"], part, "ar")
        for a in r["attributes_schema"]:
            need(f"{r['ref']} {a['key']}", a["translations"], "ar")
    assert missing == []


def test_the_automation_scale_is_the_approved_one():
    field = _fields(RELEASE.types["BusinessProcess"])["automationLevel"]
    assert [o["label"] for o in field["options"]] == [
        "0 – Non-Digital",
        "1 – Digitally Enabled",
        "2 – Digitally Managed",
        "3 – Partially Automated",
        "4 – Fully Automated",
        "Not Assessed",
    ]


def test_approval_rules_name_real_fields_and_relations():
    for t in RELEASE.types.values():
        fields = _fields(t)
        for rule in t["approval_rules"]:
            when = rule.get("when") or {}
            named = [
                *(rule.get("require_fields") or []),
                *(when.get("any_filled") or []),
                *([when["field"]] if when.get("field") else []),
            ]
            assert set(named) <= set(fields), (t["ref"], rule["id"])
            assert rule.get("require_fields") or rule.get("require_any_relation")
            for link in rule.get("require_any_relation") or []:
                relation = RELEASE.relations[link["key"]]
                assert relation[f"{link['side']}_type_key"] == t["key"]


# ── Local additions ────────────────────────────────────────────────────

WANTED = [
    {
        "section": "Core",
        "fields": [
            {"key": "a", "ref": "X-1", "label": "A", "type": "text", "translations": {"ar": "أ"}},
            {
                "key": "c",
                "ref": "X-2",
                "label": "C",
                "type": "single_select",
                "open_options": True,
                "options": [{"key": "sa", "label": "Saudi Arabia"}],
                "translations": {},
            },
        ],
    }
]


def test_merge_keeps_local_fields_sections_options_and_languages():
    current = [
        {
            "section": "Core",
            "fields": [
                {"key": "mine", "label": "Mine", "type": "text"},
                {
                    "key": "a",
                    "ref": "X-1",
                    "label": "Renamed",
                    "translations": {"fr": "A fr", "ar": "x"},
                },
                {"key": "c", "options": [{"key": "sa", "label": "KSA"}, {"key": "eg"}]},
            ],
        },
        {"section": "Local", "fields": [{"key": "other", "label": "Other"}]},
        {"section": "Old", "fields": [{"key": "dropped", "ref": "X-9", "label": "Dropped"}]},
    ]
    merged = govorg.merge_fields(current, WANTED)
    assert [s["section"] for s in merged] == ["Core", "Local"]
    assert [f["key"] for f in merged[0]["fields"]] == ["a", "c", "mine"]
    a, c, _ = merged[0]["fields"]
    assert a["label"] == "A"
    assert a["translations"] == {"fr": "A fr", "ar": "أ"}
    assert c["options"] == [{"key": "sa", "label": "Saudi Arabia"}, {"key": "eg"}]
    assert govorg.merge_fields(merged, WANTED) == merged
    assert WANTED[0]["fields"][0]["translations"] == {"ar": "أ"}


def test_merge_keeps_how_the_workspace_shows_a_section():
    current = copy.deepcopy(WANTED)
    current[0] |= {"columns": 2, "hideInFilters": True, "other": "dropped"}
    current[0]["fields"][1] |= {"column": 1, "weight": 9}
    (section,) = govorg.merge_fields(current, WANTED)
    assert (section["columns"], section["hideInFilters"]) == (2, True)
    assert "other" not in section
    assert "column" not in section["fields"][0]
    assert section["fields"][1]["column"] == 1
    assert "weight" not in section["fields"][1]
    assert govorg.merge_fields([section], WANTED) == [section]
    # The settings follow a section to its new name.
    renamed = [{**WANTED[0], "section": "Basics"}]
    (moved,) = govorg.merge_fields([section], renamed, {"Core": "Basics"})
    assert (moved["section"], moved["columns"], moved["hideInFilters"]) == ("Basics", 2, True)


@pytest.mark.parametrize("bad", [{"columns": 3}, {"columns": "2"}, {"hideInFilters": "yes"}])
def test_merge_drops_a_display_setting_nobody_can_choose(bad):
    assert govorg.merge_fields([{**copy.deepcopy(WANTED[0]), **bad}], WANTED) == WANTED


def test_merge_of_nothing_is_the_definition():
    assert govorg.merge_fields(None, WANTED) == WANTED


# ── The lock ───────────────────────────────────────────────────────────

APPLICATION = RELEASE.types["Application"]


def _body(**changes) -> dict:
    """What the type editor sends when nothing was changed."""
    body = {
        k: copy.deepcopy(APPLICATION[k])
        for k in ("label", "description", "fields_schema", "section_config", "stakeholder_roles")
    }
    return {**body, **changes}


def test_an_unchanged_save_and_display_settings_pass():
    body = _body(icon="home", color="#123456", sort_order=9)
    out = govorg.check_type_edit("Application", body)
    assert out["icon"] == "home"
    assert out["fields_schema"] == APPLICATION["fields_schema"]


def test_a_local_field_passes_and_lands_after_the_definition():
    body = _body()
    body["fields_schema"][0]["fields"].insert(0, {"key": "mine", "label": "Mine", "type": "text"})
    out = govorg.check_type_edit("Application", body)
    assert out["fields_schema"][0]["fields"][-1]["key"] == "mine"


def test_a_field_that_waits_for_the_next_release_is_not_missing_from_an_edit():
    """Before 1.10.0 is applied the row has no recovery targets, and nobody removed them."""
    stored = copy.deepcopy(APPLICATION["fields_schema"])
    for section in stored:
        section["fields"] = [f for f in section["fields"] if f["key"] not in ("rto", "rpo")]
    body = {"fields_schema": copy.deepcopy(stored)}
    out = govorg.check_type_edit("Application", body, stored)
    assert out["fields_schema"] == stored
    # Without the row's own fields to compare with, and for one that is there, it is refused.
    with pytest.raises(govorg.MetamodelLockedError):
        govorg.check_type_edit("Application", body)
    body["fields_schema"][0]["fields"].pop(0)
    with pytest.raises(govorg.MetamodelLockedError):
        govorg.check_type_edit("Application", body, stored)


RECOVERY = [
    ("Application", "rto", "number", {"min": 0}),
    ("Application", "rpo", "number", {"min": 0}),
    ("Application", "recoveryTier", "single_select", {}),
    ("Application", "numberOfUsers", "number", {"min": 0, "integer": True}),
    ("DataObject", "personalData", "single_select", {}),
    ("DataObject", "retentionPeriod", "number", {"min": 0}),
    ("KPI", "metricKey", "single_select", {}),
]


@pytest.mark.parametrize(("type_key", "key", "kind", "limits"), RECOVERY)
def test_the_fields_of_1_10_0_are_optional_and_explained(type_key, key, kind, limits):
    """GD-56: no completeness weight, so no card's score moves when they arrive."""
    field = _fields(RELEASE.types[type_key])[key]
    assert (field["type"], field["required"], field["weight"]) == (kind, False, 0)
    assert {k: field[k] for k in ("min", "integer") if k in field} == limits
    assert field["help"] and field["helpTranslations"]["ar"] and field["translations"]["ar"]


def test_not_assessed_is_an_answer_of_its_own():
    options = {
        key: [o["key"] for o in _fields(RELEASE.types[t])[key]["options"]]
        for t, key in (("Application", "recoveryTier"), ("DataObject", "personalData"))
    }
    assert options == {
        "recoveryTier": ["tier1", "tier2", "tier3", "tier4", "notAssessed"],
        "personalData": ["yes", "no", "notAssessed"],
    }


def test_the_executive_indicators_are_registered_calculations():
    from app.services.executive.registry import METRICS

    offered = {o["key"] for o in _fields(RELEASE.types["KPI"])["metricKey"]["options"]}
    assert offered and offered <= set(METRICS)


def _row(*fields: dict) -> SimpleNamespace:
    return SimpleNamespace(fields_schema=[{"section": "Local", "fields": list(fields)}])


@pytest.mark.parametrize(
    ("field", "conflict"),
    [
        ({"key": "rto", "type": "text", "label": "Our RTO"}, True),
        ({"key": "rto", "type": "number"}, False),
        ({"key": "rto", "type": "text", "ref": "AA-01-A049"}, False),
        ({"key": "ours", "type": "text"}, False),
        (
            {"key": "recoveryTier", "type": "single_select", "options": [{"key": "tier1"}]},
            False,
        ),
        (
            {"key": "recoveryTier", "type": "single_select", "options": [{"key": "gold"}]},
            True,
        ),
    ],
)
def test_a_local_field_is_taken_over_only_when_it_agrees(field, conflict):
    found = govorg.field_conflicts({"Application": _row(field)}, RELEASE)
    assert [(c["type"], c["key"]) for c in found] == (
        [("Application", field["key"])] if conflict else []
    )
    if field.get("label"):
        assert found[0]["label"] == "Our RTO"
        assert found[0]["type_label"] == "Application"


def _first(body: dict) -> dict:
    return body["fields_schema"][0]["fields"][0]


@pytest.mark.parametrize(
    "edit",
    [
        lambda b: b.update(label="App"),
        lambda b: b.update(approval_rules=[]),
        lambda b: b.update(approval_requires_fields=False),
        lambda b: b.update(has_hierarchy=not APPLICATION["has_hierarchy"]),
        lambda b: b.update(translations={}),
        lambda b: b["fields_schema"][0]["fields"].pop(0),
        lambda b: b["fields_schema"].pop(0),
        lambda b: _first(b).update(label="Renamed"),
        lambda b: _first(b).update(type="number"),
        lambda b: _first(b).update(hidden=True),
        lambda b: b["stakeholder_roles"].pop(0),
        lambda b: b["section_config"].pop("__required"),
        lambda b: b.update(subtypes=[{"key": "s", "label": "S", "optional_relations": ["relX"]}]),
    ],
)
def test_a_structural_edit_is_refused(edit):
    body = _body()
    edit(body)
    with pytest.raises(govorg.MetamodelLockedError) as exc:
        govorg.check_type_edit("Application", body)
    assert exc.value.items


def test_a_closed_list_refuses_a_value_and_an_open_list_takes_one():
    closed = opened = 0
    for key, definition in RELEASE.types.items():
        for section, wanted in enumerate(definition["fields_schema"]):
            for index, f in enumerate(wanted["fields"]):
                if not f.get("options"):
                    continue
                schema = copy.deepcopy(definition["fields_schema"])
                options = schema[section]["fields"][index]["options"]
                options.append({"key": "zz", "label": "Zz"})
                if f.get("open_options"):
                    out = govorg.check_type_edit(key, {"fields_schema": schema})
                    assert out["fields_schema"][section]["fields"][index]["options"][-1]["key"] == (
                        "zz"
                    )
                    opened += 1
                else:
                    with pytest.raises(govorg.MetamodelLockedError):
                        govorg.check_type_edit(key, {"fields_schema": schema})
                    closed += 1
    assert opened and closed


def test_a_subtype_cannot_hide_a_field_an_approval_needs():
    key, definition = next(
        (k, d)
        for k, d in RELEASE.types.items()
        if any(f.get("required") for f in _fields(d).values())
    )
    needed = next(k for k, f in _fields(definition).items() if f.get("required"))
    with pytest.raises(govorg.MetamodelLockedError):
        govorg.check_type_edit(
            key, {"subtypes": [{"key": "s", "label": "S", "hidden_fields": [needed]}]}
        )


RELATION = next(r for r in RELEASE.relations.values() if r["attributes_schema"])


def test_relation_type_display_and_local_attributes_pass():
    body = {
        "sort_order": 4,
        "source_visible": False,
        "attributes_schema": [
            *copy.deepcopy(RELATION["attributes_schema"]),
            {"key": "mine", "label": "Mine", "type": "text"},
        ],
    }
    out = govorg.check_relation_type_edit(RELATION["key"], body)
    assert out["attributes_schema"][-1]["key"] == "mine"
    assert out["source_visible"] is False


@pytest.mark.parametrize(
    "body",
    [
        {"label": "Other"},
        {"is_hidden": True},
        {"source_mandatory": True},
        {"target_mandatory": not RELATION["target_mandatory"]},
        {"impact_propagation": "both"},
        {"attributes_schema": []},
        {"translations": {}},
    ],
)
def test_relation_type_structure_is_refused(body):
    with pytest.raises(govorg.MetamodelLockedError):
        govorg.check_relation_type_edit(RELATION["key"], body)


def test_rows_of_an_earlier_release_keep_only_display_settings():
    assert govorg.check_type_edit("Gone", {"icon": "x"}) == {"icon": "x"}
    with pytest.raises(govorg.MetamodelLockedError):
        govorg.check_type_edit("Gone", {"label": "x"})
    assert govorg.check_relation_type_edit("relGone", {"sort_order": 1}) == {"sort_order": 1}
    with pytest.raises(govorg.MetamodelLockedError):
        govorg.check_relation_type_edit("relGone", {"label": "x"})


def test_demo_seeds_are_switched_off(monkeypatch):
    monkeypatch.setattr(govorg.settings, "SEED_DEMO", True)
    monkeypatch.setattr(govorg.settings, "SEED_PPM", True)
    govorg.disable_demo_seeds()
    assert govorg.settings.SEED_DEMO is False
    assert govorg.settings.SEED_PPM is False


# ── Card sections (GD-52) ──────────────────────────────────────────────


@pytest.mark.parametrize("key", sorted(RELEASE.types))
def test_the_first_section_opens_and_every_section_has_an_arabic_name(key):
    definition = RELEASE.types[key]
    sections = [s for s in definition["fields_schema"] if s["section"] != "__description"]
    assert all((s.get("translations") or {}).get("ar") for s in sections)
    names = {s["section"] for s in sections}
    assert not names & {"Additional Details", "Sources and References", "Key Dates"}
    if sections:
        assert definition["section_config"][sections[0]["section"]]["defaultExpanded"] is True


@pytest.mark.parametrize(
    ("key", "opened"),
    [
        ("Application", ["Core Information", "Portfolio Assessment"]),
        ("GovService", ["Core Information", "Fees & Service Level"]),
        ("BusinessCapability", ["Core Information"]),
    ],
)
def test_only_the_marked_sections_open_besides_the_first(key, opened):
    definition = RELEASE.types[key]
    config = definition["section_config"]
    names = [s["section"] for s in definition["fields_schema"] if s["section"] in config]
    assert [n for n in names if config[n].get("defaultExpanded")] == opened


def test_an_upgrade_keeps_a_setting_with_its_section():
    old = [{"section": "Kept", "fields": []}, {"section": "Gone", "fields": []}]
    new = [{"section": "New", "fields": []}, {"section": "Kept", "fields": []}]
    row = SimpleNamespace(
        fields_schema=old,
        section_config={"custom:0": {"hidden": True}, "custom:1": {"hidden": True}},
    )
    wanted = {"custom:0": {"defaultExpanded": True}}
    config = govorg._release_section_config(row, new, wanted)
    assert config["custom:1"] == {"hidden": True}
    # The setting of the section that went did not land on the new one.
    assert config["custom:0"] == {"defaultExpanded": True}
    assert govorg._release_section_config(None, new, wanted) == wanted


# ── Section names (GD-53) ──────────────────────────────────────────────


@pytest.mark.parametrize(
    ("key", "old", "new", "arabic"),
    [
        ("Application", "Assessment", "Portfolio Assessment", "تقييم محفظة التطبيقات"),
        (
            "Application",
            "Lifecycle & Support",
            "Lifecycle, Support & Licensing",
            "دورة الحياة والدعم والترخيص",
        ),
        ("BusinessCapability", "Assessment", "Maturity Assessment", "تقييم النضج"),
        ("TechnologyProduct", "Assessment", "Product Assessment", "تقييم المنتج"),
        ("Interface", "Technical Information", "Connection & Exchange", "الاتصال والتبادل"),
    ],
)
def test_the_approved_names_and_where_they_come_from(key, old, new, arabic):
    definition = RELEASE.types[key]
    names = {s["section"]: s["translations"]["ar"] for s in definition["fields_schema"]}
    assert names[new] == arabic
    assert old not in names
    assert definition["renamed_sections"][old] == new
    assert new in definition["section_config"]


def test_nothing_else_is_renamed():
    renamed = {
        k: d["renamed_sections"] for k, d in RELEASE.types.items() if "renamed_sections" in d
    }
    assert {k: len(v) for k, v in renamed.items()} == {
        "Application": 2,
        "BusinessCapability": 1,
        "Interface": 1,
        "TechnologyProduct": 1,
    }


def test_only_a_section_of_the_definition_is_renamed():
    definition = {"renamed_sections": {"Old": "New"}}
    ours = {"section": "Old", "fields": [{"key": "a", "ref": "X-1"}, {"key": "mine"}]}
    local = {"section": "Old", "fields": [{"key": "mine"}]}
    assert govorg.renamed_sections([ours], definition) == {"Old": "New"}
    assert govorg.renamed_sections([local], definition) == {}
    assert govorg.renamed_sections([{**ours, "ext": "demo"}], definition) == {}
    assert govorg.renamed_sections([ours], {}) == {}
    assert govorg.renamed_sections(None, definition) == {}


def test_a_rename_takes_local_fields_and_every_setting_along():
    wanted = [{**WANTED[0], "section": "New"}]
    old = [
        {"section": "Old", "fields": [*WANTED[0]["fields"], {"key": "mine"}]},
        {"section": "Local", "fields": [{"key": "other"}]},
    ]
    renamed = {"Old": "New"}
    schema = govorg.merge_fields(old, wanted, renamed)
    assert [(s["section"], [f["key"] for f in s["fields"]]) for s in schema] == [
        ("New", ["a", "c", "mine"]),
        ("Local", ["other"]),
    ]
    row = SimpleNamespace(
        fields_schema=old,
        section_config={"custom:0": {"hidden": True}, "Old": {"defaultExpanded": False}},
    )
    shipped = {"New": {"defaultExpanded": True}}
    # What the workspace set wins: only the name changed, not the sections.
    assert govorg._release_section_config(row, schema, shipped, renamed) == {
        "custom:0": {"hidden": True},
        "New": {"defaultExpanded": False},
    }
