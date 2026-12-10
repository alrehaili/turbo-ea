"""ArchiMate elements for the fork's own built-in card types (NORA).

Upstream's migration 186 mapped the TOGAF types; this fills the rest, from the
table in ``app/services/archimate_nora.py`` (copied inline: a migration imports
no app code; ``test_archimate_nora.py`` pins the two together). Only built-in
rows whose element is still NULL are written, so a mapping an administrator
chose is kept. The downgrade clears only rows still carrying this default.

[FORK]

Revision ID: 1189
Revises: 187
Create Date: 2026-12-11
"""

from typing import Union

from sqlalchemy import text

from alembic import op

revision: str = "1189"
down_revision: Union[str, None] = "187"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

TYPE_ELEMENTS: dict[str, str] = {
    "Vision": "goal",
    "Mission": "goal",
    "Pillar": "goal",
    "KPI": "outcome",
    "Project": "work-package",
    "Mandate": "driver",
    "Policy": "principle",
    "SecurityControl": "requirement",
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
    "Beneficiary": "business-actor",
    "Persona": "business-role",
    "BeneficiaryPersona": "business-role",
    "BeneficiaryJourney": "value-stream",
    "Journey": "value-stream",
    "Phase": "value-stream",
    "Step": "business-process",
    "Channel": "business-interface",
    "JourneyImprovement": "work-package",
    "ApplicationModule": "application-component",
    "ApplicationFunction": "application-function",
    "DataExchange": "application-process",
    "DataAttribute": "data-object",
    "DataProduct": "product",
    "DataDomain": "grouping",
    "DataTerm": "meaning",
    "DataDictionary": "artifact",
    "DataVault": "artifact",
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
    "SecurityService": "technology-service",
    "SecuritySoftware": "system-software",
    "SecurityHardware": "device",
    "SecurityFunction": "technology-function",
}


def backfill(conn) -> None:
    """The guarded backfill on ``conn`` (a sync connection). Idempotent."""
    for key, element in TYPE_ELEMENTS.items():
        conn.execute(
            text(
                "UPDATE card_types SET archimate_element = :element "
                "WHERE key = :key AND built_in = true AND archimate_element IS NULL"
            ),
            {"element": element, "key": key},
        )


def unfill(conn) -> None:
    """Clear the elements this migration wrote, where they are unchanged."""
    for key, element in TYPE_ELEMENTS.items():
        conn.execute(
            text(
                "UPDATE card_types SET archimate_element = NULL "
                "WHERE key = :key AND built_in = true AND archimate_element = :element"
            ),
            {"element": element, "key": key},
        )


def upgrade() -> None:
    backfill(op.get_bind())


def downgrade() -> None:
    unfill(op.get_bind())
