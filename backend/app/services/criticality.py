"""One definition of "how critical is this card".

The field depends on the metamodel: ``businessCriticality`` on the standard one,
``criticality`` on GovOrg (``semantics.field_key("criticality")``).

Every report that flags or weights cards by criticality (the Change Impact
Workbench, the Resilience / Critical Service view, resilience-gap risk promotion,
the compliance scan's landscape summary) resolves the stored option key through
:func:`criticality_tier` instead of keeping its own key list. Before this module
those lists disagreed: the impact and resilience walks looked for
``mission_critical`` / ``business_critical`` while the seeded metamodel stores
``missionCritical`` / ``businessCritical``, so no seeded card ever counted as
critical.

The contract:

* The seeded option keys (``missionCritical``, ``businessCritical``,
  ``businessOperational``, ``administrativeService``) map to the four tiers.
* A short, deliberate alias list keeps older data working: the snake_case
  spellings, and the generic ``critical`` / ``high`` / ``medium`` / ``low`` keys
  that earlier versions of the impact engine treated as critical. Matching
  ignores case.
* Any other value — a custom option key an administrator added — resolves to
  :data:`UNKNOWN`. It is never guessed from its display label or translation;
  reports count it as "criticality not classified" rather than "not critical".
* An empty value and GovOrg's ``notAssessed`` resolve to ``None`` (no criticality
  recorded).
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from app.services import semantics

#: The option that says nobody has decided yet.
NOT_ASSESSED = "notassessed"

MISSION_CRITICAL = "mission_critical"
BUSINESS_CRITICAL = "business_critical"
OPERATIONAL = "operational"
ADMINISTRATIVE = "administrative"
UNKNOWN = "unknown"

# Tiers that make a card "critical" for critical-path and critical-service flags.
CRITICAL_TIERS = frozenset({MISSION_CRITICAL, BUSINESS_CRITICAL})

# Highest first: used to sort and to pick the stronger of two tiers.
TIER_ORDER = (MISSION_CRITICAL, BUSINESS_CRITICAL, OPERATIONAL, ADMINISTRATIVE, UNKNOWN)

# Lower-cased option key -> tier. The first key of each group is the seeded one.
_KEY_TO_TIER: dict[str, str] = {
    # Seeded keys (seed.BUSINESS_CRITICALITY_OPTIONS)
    "missioncritical": MISSION_CRITICAL,
    "businesscritical": BUSINESS_CRITICAL,
    "businessoperational": OPERATIONAL,
    "administrativeservice": ADMINISTRATIVE,
    # Backward-compatible aliases
    "mission_critical": MISSION_CRITICAL,
    "critical": MISSION_CRITICAL,
    "business_critical": BUSINESS_CRITICAL,
    "high": BUSINESS_CRITICAL,
    "business_operational": OPERATIONAL,
    "operational": OPERATIONAL,
    "medium": OPERATIONAL,
    "administrative_service": ADMINISTRATIVE,
    "administrative": ADMINISTRATIVE,
    "low": ADMINISTRATIVE,
}

# Tier -> risk impact, for promoting a resilience gap into the risk register.
_TIER_TO_RISK_IMPACT: dict[str, str] = {
    MISSION_CRITICAL: "critical",
    BUSINESS_CRITICAL: "high",
    OPERATIONAL: "medium",
    ADMINISTRATIVE: "low",
}


def criticality_value(attributes: Mapping[str, Any] | None) -> str | None:
    """The raw criticality option key stored on a card, or ``None``."""
    if not attributes:
        return None
    value = attributes.get(semantics.field_key("criticality"))
    if value is None or isinstance(value, (dict, list)):
        return None
    text = str(value).strip()
    return text or None


def criticality_tier(value: Any) -> str | None:
    """Resolve a stored option key to a tier; ``None`` when nothing is recorded."""
    if value is None:
        return None
    text = str(value).strip()
    if not text or text.lower() == NOT_ASSESSED:
        return None
    return _KEY_TO_TIER.get(text.lower(), UNKNOWN)


def card_criticality_tier(attributes: Mapping[str, Any] | None) -> str | None:
    """The tier of a card's recorded criticality."""
    return criticality_tier(criticality_value(attributes))


def is_critical(attributes: Mapping[str, Any] | None) -> bool:
    """True when a card is mission- or business-critical."""
    return card_criticality_tier(attributes) in CRITICAL_TIERS


def risk_impact_for(attributes: Mapping[str, Any] | None, default: str = "medium") -> str:
    """Risk impact implied by a card's criticality; ``default`` when unclassified."""
    tier = card_criticality_tier(attributes)
    return _TIER_TO_RISK_IMPACT.get(tier or "", default)
