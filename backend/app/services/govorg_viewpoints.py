"""The 67 EA viewpoints on the GovOrg metamodel: building blocks and the page that
shows each one (WP3.6). Names, domain and level stay those of ``seed_viewpoints``.

Two differ from the source list because GovOrg has no direct relationship: mandates
and positions meet at the unit, applications and data centers at the host.
"""

from __future__ import annotations

#: code: (building blocks, route)
GOVORG_VIEWPOINTS: dict[str, tuple[list[str], str]] = {
    "SA_OBJ_LIST": (
        ["Objective"],
        "/inventory?type=Objective",
    ),
    "SA_OBJ_PILLAR_MTX": (
        ["Objective", "Pillar"],
        "/reports/matrix?row_type=Objective&col_type=Pillar",
    ),
    "SA_STRATEGIC_HOUSE": (
        ["Vision", "Mission", "Objective", "Pillar", "KPI"],
        "/reports/strategic-house",
    ),
    "BIZ_SVC_LIST": (
        ["GovService"],
        "/inventory?type=GovService",
    ),
    "BIZ_ORG_STRUCTURE": (
        ["OrganizationalUnit"],
        "/reports/org-chart",
    ),
    "BIZ_VALUE_CHAIN": (
        ["BusinessCapability"],
        "/reports/value-chain",
    ),
    "BIZ_PROC_LIST": (
        ["BusinessProcess"],
        "/inventory?type=BusinessProcess",
    ),
    "BIZ_TEMPLATE_LIST": (
        ["ModelTemplate"],
        "/inventory?type=ModelTemplate",
    ),
    "BIZ_POLICY_LIST": (
        ["Policy"],
        "/inventory?type=Policy",
    ),
    "BIZ_ORG_SVC_MTX": (
        ["OrganizationalUnit", "GovService"],
        "/reports/matrix?row_type=OrganizationalUnit&col_type=GovService",
    ),
    "BIZ_CAP_ORG_MTX": (
        ["BusinessCapability", "OrganizationalUnit"],
        "/reports/matrix?row_type=BusinessCapability&col_type=OrganizationalUnit",
    ),
    "BIZ_INTERACTION_DIAG": (
        ["OrganizationalUnit"],
        "/reports/dependencies?type=OrganizationalUnit",
    ),
    "BIZ_MANDATE_POS_MTX": (
        ["Mandate", "Position", "OrganizationalUnit"],
        "/reports/mandate-positions",
    ),
    "BIZ_SVC_TEMPLATE_MTX": (
        ["GovService", "ModelTemplate"],
        "/reports/matrix?row_type=GovService&col_type=ModelTemplate",
    ),
    "BIZ_SVC_PROC_MTX": (
        ["GovService", "BusinessProcess"],
        "/reports/matrix?row_type=GovService&col_type=BusinessProcess",
    ),
    "BIZ_SVC_APP_MTX": (
        ["GovService", "Application"],
        "/reports/matrix?row_type=GovService&col_type=Application",
    ),
    "BIZ_PROC_DIAG": (
        ["BusinessProcess"],
        "/bpm",
    ),
    "BEN_PERSONA_CARD": (
        ["Persona"],
        "/inventory?type=Persona",
    ),
    "BEN_JOURNEY_IMPROVE_LIST": (
        ["BeneficiaryJourney", "Phase", "Step"],
        "/reports/journey-map",
    ),
    "BEN_BENEF_PERSONA_MTX": (
        ["Beneficiary", "Persona"],
        "/reports/matrix?row_type=Beneficiary&col_type=Persona",
    ),
    "BEN_SVC_PERSONA_MTX": (
        ["GovService", "Persona"],
        "/reports/matrix?row_type=GovService&col_type=Persona",
    ),
    "BEN_SVC_JOURNEY_MTX": (
        ["GovService", "BeneficiaryJourney"],
        "/reports/matrix?row_type=GovService&col_type=BeneficiaryJourney",
    ),
    "BEN_PERSONA_JOURNEY_MTX": (
        ["Persona", "BeneficiaryJourney"],
        "/reports/matrix?row_type=Persona&col_type=BeneficiaryJourney",
    ),
    "BEN_JOURNEY_MAP": (
        ["BeneficiaryJourney", "Phase", "Step"],
        "/reports/journey-map",
    ),
    "BEN_JOURNEY_PRIORITY_MTX": (
        ["BeneficiaryJourney", "Phase", "Step"],
        "/reports/journey-map",
    ),
    "DAT_ENTITIES_LAND": (
        ["DataObject"],
        "/reports/dependencies?type=DataObject",
    ),
    "DAT_OWNER_LIST": (
        ["DataObject", "OrganizationalUnit"],
        "/reports/data-ownership",
    ),
    "DAT_ENTITY_CAP_MTX": (
        ["DataObject", "BusinessCapability"],
        "/reports/matrix?row_type=DataObject&col_type=BusinessCapability",
    ),
    "DAT_ENTITY_APP_MTX": (
        ["DataObject", "Application"],
        "/reports/matrix?row_type=DataObject&col_type=Application",
    ),
    "DAT_VOCAB_LIST": (
        ["DataObject", "DataAttribute"],
        "/reports/data-ownership",
    ),
    "DAT_VAULT_LIST": (
        ["DataVault"],
        "/inventory?type=DataVault",
    ),
    "DAT_ENTITY_ATTR_MTX": (
        ["DataObject", "DataAttribute"],
        "/reports/matrix?row_type=DataObject&col_type=DataAttribute",
    ),
    "DAT_ENTITY_VAULT_MTX": (
        ["DataObject", "DataVault"],
        "/reports/matrix?row_type=DataObject&col_type=DataVault",
    ),
    "APP_LANDSCAPE": (
        ["Application"],
        "/reports/portfolio",
    ),
    "APP_CATALOG": (
        ["Application"],
        "/inventory?type=Application",
    ),
    "APP_BENEF_MTX": (
        ["Application", "Beneficiary"],
        "/reports/matrix?row_type=Application&col_type=Beneficiary",
    ),
    "APP_ORG_MTX": (
        ["Application", "OrganizationalUnit"],
        "/reports/matrix?row_type=Application&col_type=OrganizationalUnit",
    ),
    "APP_SVC_MTX": (
        ["Application", "GovService"],
        "/reports/matrix?row_type=Application&col_type=GovService",
    ),
    "APP_PROC_MTX": (
        ["Application", "BusinessProcess"],
        "/reports/matrix?row_type=Application&col_type=BusinessProcess",
    ),
    "APP_SERVER_MTX": (
        ["Application", "Server"],
        "/reports/matrix?row_type=Application&col_type=Server",
    ),
    "APP_ORG_LAND": (
        ["Application", "OrganizationalUnit"],
        "/reports/portfolio",
    ),
    "APP_MODULES_LAND": (
        ["Application", "ApplicationModule", "ApplicationFunction"],
        "/reports/application-modules",
    ),
    "APP_INTEGRATION_LAND": (
        ["Application", "Interface"],
        "/reports/interoperability",
    ),
    "APP_INTEGRATION_VIEWPOINT": (
        ["Application", "Interface"],
        "/reports/dependencies?type=Application",
    ),
    "APP_INTEGRATION_POINTS": (
        ["Interface"],
        "/inventory?type=Interface",
    ),
    "APP_SECURITY_SW_MTX": (
        ["Application", "SecuritySoftware"],
        "/reports/matrix?row_type=Application&col_type=SecuritySoftware",
    ),
    "APP_DEVTYPE_SRCTYPE": (
        ["Application"],
        "/reports/flexible-portfolio",
    ),
    "TECH_DATACENTER_DIST": (
        ["Datacenter"],
        "/reports/datacenter-distribution",
    ),
    "TECH_CAP_LAND": (
        ["TechnologyProduct"],
        "/reports/tech-stack",
    ),
    "TECH_TOOLS_CATALOG": (
        ["InfrastructureManagementTool"],
        "/inventory?type=InfrastructureManagementTool",
    ),
    "TECH_SERVICES_CATALOG": (
        ["InfrastructureService"],
        "/inventory?type=InfrastructureService",
    ),
    "TECH_DC_PROVIDER_MTX": (
        ["Datacenter", "ServiceProvider"],
        "/reports/matrix?row_type=Datacenter&col_type=ServiceProvider",
    ),
    "TECH_DC_APP_MTX": (
        ["Datacenter", "Application"],
        "/reports/datacenter-distribution",
    ),
    "TECH_NETWORK_ARCH": (
        ["NetworkDevice", "NetworkCircuit"],
        "/reports/dependencies?type=NetworkCircuit",
    ),
    "TECH_HOST_CATALOG": (
        ["PhysicalHost"],
        "/inventory?type=PhysicalHost",
    ),
    "TECH_SERVERS_CATALOG": (
        ["Server"],
        "/inventory?type=Server",
    ),
    "TECH_NETWORK_DEVICES_CATALOG": (
        ["NetworkDevice"],
        "/inventory?type=NetworkDevice",
    ),
    "TECH_STORAGE_CATALOG": (
        ["Storage"],
        "/inventory?type=Storage",
    ),
    "TECH_NETWORK_CIRCUITS": (
        ["NetworkCircuit"],
        "/reports/network-topology",
    ),
    "SEC_SERVICE_PROVIDER_MTX": (
        ["SecurityService", "ServiceProvider"],
        "/reports/matrix?row_type=SecurityService&col_type=ServiceProvider",
    ),
    "SEC_ARCHITECTURE_CAP_LAND": (
        ["SecurityHardware", "SecuritySoftware", "SecurityService"],
        "/reports/security-deployment",
    ),
    "SEC_HW_CATALOG": (
        ["SecurityHardware"],
        "/inventory?type=SecurityHardware",
    ),
    "SEC_SW_CATALOG": (
        ["SecuritySoftware"],
        "/inventory?type=SecuritySoftware",
    ),
    "SEC_SERVICES_CATALOG": (
        ["SecurityService"],
        "/inventory?type=SecurityService",
    ),
    "SEC_HW_SW_FUNC_LOCATIONS_MTX": (
        ["SecurityHardware", "SecuritySoftware", "Datacenter"],
        "/reports/security-deployment",
    ),
    "SEC_HW_SW_FUNC_APPS_MTX": (
        ["SecurityHardware", "SecuritySoftware", "Application"],
        "/reports/security-deployment",
    ),
    "SEC_HW_DC_DIST": (
        ["SecurityHardware", "Datacenter"],
        "/reports/security-deployment",
    ),
}
