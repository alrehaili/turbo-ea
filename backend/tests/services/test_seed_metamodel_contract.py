"""Contract tests over the real shipped metamodel (fix plan Part 11).

They read the seed definitions as data — no database — and
pin the assumptions the rest of the platform (and AGENTS.md) makes about them.
"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

import pytest

from app.core.permissions import ALL_APP_PERMISSION_KEYS as ALL_PERMISSION_KEYS
from app.services import seed
from app.services.impact_semantics import DEFAULT_PROPAGATION, PROPAGATION_VALUES

REPO = Path(__file__).resolve().parents[3]
TYPE_KEYS = {t["key"] for t in seed.TYPES}
ALL_RELATIONS = list(seed.RELATIONS)


def _options(fields_schema: list[dict]):
    for section in fields_schema or []:
        for field in section.get("fields", []) or []:
            if field.get("options"):
                yield field["key"], field["options"]


def test_relation_type_keys_are_unique():
    keys = Counter(r["key"] for r in ALL_RELATIONS)
    assert [k for k, n in keys.items() if n > 1] == []


def test_every_relation_endpoint_is_a_shipped_card_type():
    bad = [
        r["key"]
        for r in ALL_RELATIONS
        if r["source_type_key"] not in TYPE_KEYS or r["target_type_key"] not in TYPE_KEYS
    ]
    assert bad == []


def test_several_relation_types_may_share_a_pair():
    """AGENTS.md / relations.md: relations are keyed by type, never by pair."""
    pairs = Counter((r["source_type_key"], r["target_type_key"]) for r in ALL_RELATIONS)
    assert any(n > 1 for n in pairs.values())


@pytest.mark.parametrize("type_def", seed.TYPES, ids=lambda t: t["key"])
def test_option_keys_are_unique_and_non_empty(type_def):
    for field_key, options in _options(type_def.get("fields_schema", [])):
        keys = [o.get("key") for o in options]
        assert all(isinstance(k, str) and k for k in keys), field_key
        assert len(keys) == len(set(keys)), field_key


def test_default_propagation_names_only_shipped_relations():
    # A workspace created before GovOrg still holds the security-control ones.
    govorg = json.loads((REPO / "backend/app/metamodel/govorg/relations.json").read_text("utf-8"))
    existing = {"relSecCtrlToApp", "relSecCtrlToData", "relSecCtrlToITC"}
    shipped = {r["key"] for r in [*ALL_RELATIONS, *govorg]} | existing
    assert sorted(set(DEFAULT_PROPAGATION) - shipped) == []
    assert set(DEFAULT_PROPAGATION.values()) <= set(PROPAGATION_VALUES)


def test_default_role_permissions_are_registered():
    for role in seed._APP_ROLES:
        unknown = sorted(
            k for k in (role.get("permissions") or {}) if k != "*" and k not in ALL_PERMISSION_KEYS
        )
        assert unknown == [], role["key"]


def test_agents_md_states_the_current_rules():
    text = (REPO / "AGENTS.md").read_text(encoding="utf-8")
    assert "C4DiagramView" not in text
    assert "c4Layout" not in text
    assert "one-relation-type-per-pair" not in text
