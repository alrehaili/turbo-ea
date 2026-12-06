"""The reference-model domain contract (fix plan Part 05).

One table says which card types each reference-model domain classifies and
through which code field; the NORA profile must give every one of those types
that field, or the domain's native cards could never count.
"""

from __future__ import annotations

import pytest

from app.services.nora_profile import NORA_TYPE_FIELDS
from app.services.reference_models import (
    RM_DOMAIN_CARD_TYPES,
    RM_DOMAIN_WIRING,
    STARTER_MODEL_KEYS,
    STARTER_REFERENCE_MODELS,
    domain_card_types,
    domain_code_field,
    domain_for_card_type,
)
from app.services.type_groups import NORA_TECH_COMPONENT_TYPE_KEYS, SECURITY_TYPE_KEYS


class TestDomainWiring:
    def test_technology_covers_the_native_building_blocks(self):
        types = domain_card_types("technology")
        assert types[0] == "ITComponent"
        assert {"Server", "PhysicalHost", "NetworkDevice", "Storage"} <= set(types)
        assert domain_code_field("technology") == "trmCode"

    def test_security_covers_the_native_building_blocks(self):
        types = domain_card_types("security")
        assert types[0] == "SecurityControl"
        assert set(SECURITY_TYPE_KEYS) <= set(types)
        assert domain_code_field("security") == "srmCode"

    def test_containers_are_not_classified_by_the_trm(self):
        # A data center houses components; it is not one. Never inferred from layer.
        assert domain_for_card_type("Datacenter") is None
        assert domain_for_card_type("NetworkCircuit") is None

    def test_each_type_belongs_to_at_most_one_domain(self):
        seen: dict[str, str] = {}
        for domain, (types, _field) in RM_DOMAIN_WIRING.items():
            for t in types:
                assert t not in seen, f"{t} in {seen.get(t)} and {domain}"
                seen[t] = domain
        assert domain_for_card_type("Server") == "technology"
        assert domain_for_card_type("Application") == "applications"

    def test_unknown_domain_is_empty(self):
        assert domain_card_types("nope") == ()
        assert domain_code_field("nope") is None

    def test_primary_type_view_matches(self):
        for domain, (types, field) in RM_DOMAIN_WIRING.items():
            assert RM_DOMAIN_CARD_TYPES[domain] == (types[0], field)


class TestProfileGivesEveryDomainTypeItsCodeField:
    @pytest.mark.parametrize(
        "type_key",
        [*NORA_TECH_COMPONENT_TYPE_KEYS, *SECURITY_TYPE_KEYS],
    )
    def test_native_type_has_the_domain_code_field(self, type_key):
        field = domain_code_field(domain_for_card_type(type_key))
        defs = [f for f in NORA_TYPE_FIELDS.get(type_key, []) if f["key"] == field]
        assert len(defs) == 1, f"{type_key} lacks {field}"
        # Same definition as the generic type's field: text, no completeness weight.
        assert defs[0]["type"] == "text" and defs[0]["weight"] == 0
        assert defs[0]["translations"]

    def test_the_copies_are_independent(self):
        # A deep copy per type: editing one type's field never edits another's.
        a = next(f for f in NORA_TYPE_FIELDS["Server"] if f["key"] == "trmCode")
        b = next(f for f in NORA_TYPE_FIELDS["Storage"] if f["key"] == "trmCode")
        assert a == b and a is not b


def test_starter_keys_are_the_illustrative_models():
    assert STARTER_MODEL_KEYS == {m["key"] for m in STARTER_REFERENCE_MODELS}
    assert "nea_business_preview" in STARTER_MODEL_KEYS
