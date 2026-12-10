"""[FORK] The ArchiMate element each of the fork's own built-in card types is
drawn as (NORA, the Saudi Government reference architecture types).

Upstream's mapping (migration 186, the ``archimate_element`` keys on
``seed.TYPES``) covers the TOGAF types only. This table covers the rest, and is
the one source for both ways a database gets it:

* a fresh install — ``seed.py`` stamps these onto ``TYPES`` (and
  ``nora_profile`` onto the types it creates) wherever a type carries no
  element of its own, so ``seed_metamodel`` inserts them;
* an existing install — migration ``1189`` copies this table inline (a
  migration imports no app code) and fills only built-in rows whose element is
  still NULL, so an administrator's own choice is never overwritten.

``test_archimate_nora.py`` pins the migration's copy to this one.
"""

from __future__ import annotations

# Card type key → ArchiMate 4 element id (``services/archimate.ARCHIMATE_ELEMENTS``).
NORA_TYPE_ELEMENTS: dict[str, str] = {
    # Strategy and motivation
    "Vision": "goal",
    "Mission": "goal",
    "Pillar": "goal",
    "KPI": "outcome",
    "Project": "work-package",
    "Mandate": "driver",
    "Policy": "principle",
    "SecurityControl": "requirement",
    # Business
    "ProcessesGroup": "business-function",
    "Activity": "business-process",
    "OrganizationalUnit": "business-actor",
    "Position": "business-role",
    "Role": "business-role",
    "ServiceProvider": "business-actor",
    "GovService": "business-service",
    "Product": "product",
    "ModelTemplate": "business-object",
    "License": "business-object",
    # Beneficiary experience
    "Beneficiary": "business-actor",
    "Persona": "business-role",
    "BeneficiaryPersona": "business-role",
    "BeneficiaryJourney": "value-stream",
    "Journey": "value-stream",
    "Phase": "value-stream",
    "Step": "business-process",
    "Channel": "business-interface",
    "JourneyImprovement": "work-package",
    # Application
    "ApplicationModule": "application-component",
    "ApplicationFunction": "application-function",
    "DataExchange": "application-process",
    # Data
    "DataAttribute": "data-object",
    "DataProduct": "product",
    "DataDomain": "grouping",
    "DataTerm": "meaning",
    "DataDictionary": "artifact",
    "DataVault": "artifact",
    # Technology
    "Datacenter": "facility",
    "Location": "location",
    "PhysicalHost": "device",
    "Server": "node",
    "Storage": "device",
    "NetworkDevice": "device",
    "NetworkCircuit": "communication-network",
    "ContainerizationEngine": "system-software",
    "InfrastructureService": "technology-service",
    "InfrastructureManagementTool": "system-software",
    "PeripheralDevice": "device",
    # Security
    "SecurityService": "technology-service",
    "SecuritySoftware": "system-software",
    "SecurityHardware": "device",
    "SecurityFunction": "technology-function",
}


def stamp_types(types: list[dict]) -> None:
    """Give every type in ``types`` named here its element, in place, unless
    the type already carries one (upstream's own mapping wins)."""
    for t in types:
        element = NORA_TYPE_ELEMENTS.get(t.get("key", ""))
        if element and not t.get("archimate_element"):
            t["archimate_element"] = element
