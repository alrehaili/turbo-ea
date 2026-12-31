"""The shared businessCriticality resolver (services/criticality.py)."""

import pytest

from app.services import criticality as c
from app.services import semantics
from app.services.seed import BUSINESS_CRITICALITY_OPTIONS


def test_every_seeded_option_key_resolves_to_a_known_tier():
    """The resolver must recognise the keys the seed actually stores."""
    seeded = [opt["key"] for opt in BUSINESS_CRITICALITY_OPTIONS]
    tiers = [c.criticality_tier(key) for key in seeded]
    assert c.UNKNOWN not in tiers
    assert tiers == [c.MISSION_CRITICAL, c.BUSINESS_CRITICAL, c.OPERATIONAL, c.ADMINISTRATIVE]


@pytest.mark.parametrize(
    ("value", "tier"),
    [
        ("missionCritical", c.MISSION_CRITICAL),
        ("MISSIONCRITICAL", c.MISSION_CRITICAL),
        ("mission_critical", c.MISSION_CRITICAL),
        ("critical", c.MISSION_CRITICAL),
        ("businessCritical", c.BUSINESS_CRITICAL),
        ("business_critical", c.BUSINESS_CRITICAL),
        ("high", c.BUSINESS_CRITICAL),
        ("businessOperational", c.OPERATIONAL),
        ("medium", c.OPERATIONAL),
        ("administrativeService", c.ADMINISTRATIVE),
        ("low", c.ADMINISTRATIVE),
        (" businessCritical ", c.BUSINESS_CRITICAL),
        ("someCustomKey", c.UNKNOWN),
        ("Mission Critical", c.UNKNOWN),  # a display label is never matched
        ("", None),
        ("   ", None),
        (None, None),
    ],
)
def test_criticality_tier(value, tier):
    assert c.criticality_tier(value) == tier


def test_criticality_value_ignores_non_scalar_and_missing():
    assert c.criticality_value(None) is None
    assert c.criticality_value({}) is None
    assert c.criticality_value({"businessCriticality": ["missionCritical"]}) is None
    assert c.criticality_value({"businessCriticality": {"k": 1}}) is None
    assert c.criticality_value({"businessCriticality": "  "}) is None
    assert c.criticality_value({"businessCriticality": "missionCritical"}) == "missionCritical"


def test_is_critical_only_for_mission_and_business_tiers():
    assert c.is_critical({"businessCriticality": "missionCritical"})
    assert c.is_critical({"businessCriticality": "businessCritical"})
    assert not c.is_critical({"businessCriticality": "businessOperational"})
    assert not c.is_critical({"businessCriticality": "administrativeService"})
    assert not c.is_critical({"businessCriticality": "customTier"})
    assert not c.is_critical({})
    assert not c.is_critical(None)


@pytest.mark.parametrize(
    ("value", "impact"),
    [
        ("missionCritical", "critical"),
        ("businessCritical", "high"),
        ("businessOperational", "medium"),
        ("administrativeService", "low"),
        ("mission_critical", "critical"),
        ("customTier", "medium"),
        (None, "medium"),
    ],
)
def test_risk_impact_for(value, impact):
    assert c.risk_impact_for({"businessCriticality": value}) == impact


def test_risk_impact_for_uses_default_when_unclassified():
    assert c.risk_impact_for({"businessCriticality": "customTier"}, "low") == "low"


@pytest.fixture
def govorg():
    semantics.use_profile(semantics.GOVORG)
    yield
    semantics.use_profile(None)


@pytest.mark.parametrize(
    ("value", "tier"),
    [
        ("critical", c.MISSION_CRITICAL),
        ("high", c.BUSINESS_CRITICAL),
        ("medium", c.OPERATIONAL),
        ("low", c.ADMINISTRATIVE),
        ("notAssessed", None),
    ],
)
def test_govorg_reads_its_own_field(govorg, value, tier):
    card = {"criticality": value, "businessCriticality": "administrativeService"}
    assert c.criticality_value(card) == value
    assert c.card_criticality_tier(card) == tier
    assert c.is_critical(card) is (value in ("critical", "high"))


def test_each_metamodel_ignores_the_field_of_the_other():
    assert c.criticality_value({"criticality": "critical"}) is None
