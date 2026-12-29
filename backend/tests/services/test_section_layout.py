"""A stored section setting follows its section, whatever its position becomes."""

from app.services.section_layout import carry_section_config, section_names


def _schema(*names: str) -> list[dict]:
    return [{"section": n, "fields": []} for n in names]


def test_the_description_block_is_not_counted():
    assert section_names(_schema("__description", "A", "B")) == ["A", "B"]
    assert section_names(None) == []


def test_unchanged_sections_keep_the_config_as_it_is():
    config = {"custom:0": {"hidden": True}, "__order": ["custom:0", "relations"]}
    out = carry_section_config(config, _schema("A"), _schema("A"))
    assert out == config
    assert out is not config


def test_settings_follow_their_section_and_go_with_it():
    config = {
        "custom:0": {"hidden": True},
        "custom:1": {"defaultExpanded": True},
        "custom:9": {"hidden": True},
        "relations": {"hidden": True},
        "Gone": {"hidden": True},
        "__required": {"description": True},
    }
    out = carry_section_config(config, _schema("Gone", "Kept"), _schema("New", "Kept"))
    assert out == {
        "custom:1": {"defaultExpanded": True},
        "relations": {"hidden": True},
        "__required": {"description": True},
    }


def test_a_new_section_stands_beside_the_ones_it_replaces():
    config = {"__order": ["description", "custom:0", "custom:1", "relations"]}
    out = carry_section_config(config, _schema("Old", "Kept"), _schema("Kept", "New"))
    assert out["__order"] == ["description", "custom:0", "custom:1", "relations"]
    out = carry_section_config({"__order": ["relations"]}, _schema("A"), _schema("A", "B"))
    assert out["__order"] == ["relations", "custom:0", "custom:1"]


def test_nothing_stored_stays_nothing():
    assert carry_section_config(None, _schema("A"), _schema("B")) == {}
