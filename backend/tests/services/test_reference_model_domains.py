"""The reference-model domain contract (fix plan Part 05).

One table says which card types each reference-model domain classifies and
through which code field.
"""

from __future__ import annotations

from app.services.reference_models import (
    STARTER_MODEL_KEYS,
    STARTER_REFERENCE_MODELS,
    domain_card_type,
    domain_card_types,
    domain_code_field,
    domain_for_card_type,
    domain_wiring,
)
from app.services.type_groups import SECURITY_TYPE_KEYS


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
        for domain, (types, _field) in domain_wiring().items():
            for t in types:
                assert t not in seen, f"{t} in {seen.get(t)} and {domain}"
                seen[t] = domain
        assert domain_for_card_type("Server") == "technology"
        assert domain_for_card_type("Application") == "applications"

    def test_unknown_domain_is_empty(self):
        assert domain_card_types("nope") == ()
        assert domain_code_field("nope") is None

    def test_primary_type_view_matches(self):
        for domain, (types, field) in domain_wiring().items():
            assert domain_card_type(domain) == (types[0], field)


def test_starter_keys_are_the_illustrative_models():
    assert STARTER_MODEL_KEYS == {m["key"] for m in STARTER_REFERENCE_MODELS}
    assert "nea_business_preview" in STARTER_MODEL_KEYS
