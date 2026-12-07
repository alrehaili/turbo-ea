"""Relation types say how a change propagates along them (fix plan Part 03).

``relation_types.impact_propagation`` — ``source_to_target`` /
``target_to_source`` / ``both`` / ``none``, or NULL for "not assessed". The
built-in keys receive their shipped defaults only where the column is NULL, so
nothing an admin set is touched; custom relation types stay NULL until an admin
assesses them. Directed impact analysis never walks an unassessed relation.

[FORK]

Revision ID: 1185
Revises: 1184
Create Date: 2026-12-07
"""

from typing import Union

import sqlalchemy as sa

from alembic import op

revision: str = "1185"
down_revision: Union[str, None] = "1184"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

# Copy of app.services.impact_semantics.DEFAULT_PROPAGATION at this revision.
DEFAULTS = {
    "relAppToITC": "target_to_source",
    "relAppToInterface": "both",
    "relAppToDataObj": "both",
    "relAppToDataVault": "target_to_source",
    "relAppToNetworkCircuit": "target_to_source",
    "relInterfaceToDataObj": "both",
    "relInterfaceToITC": "target_to_source",
    "relPlatformToApp": "both",
    "relPlatformToITC": "both",
    "relITCToPlatform": "both",
    "relDataProductToDataObj": "target_to_source",
    "relAppToBC": "source_to_target",
    "relProcessToBC": "source_to_target",
    "relDataProductToBC": "source_to_target",
    "relAppToPersona": "source_to_target",
    "relAppToJourney": "source_to_target",
    "relAppToBeneficiary": "source_to_target",
    "relProcessToApp": "target_to_source",
    "relProcessToITC": "target_to_source",
    "relProcessToDataObj": "target_to_source",
    "relProcessDependency": "target_to_source",
    "relProcessCalls": "target_to_source",
    "relGovServiceToApp": "target_to_source",
    "relGovServiceToProcess": "target_to_source",
    "relProviderToApp": "source_to_target",
    "relProviderToITC": "source_to_target",
    "relDatacenterToApp": "source_to_target",
    "relNetworkCircuitToDatacenter": "source_to_target",
    "relDatacenterToProvider": "target_to_source",
    "relSecurityServiceToProvider": "target_to_source",
    "relSecCtrlToApp": "source_to_target",
    "relSecCtrlToData": "source_to_target",
    "relSecCtrlToITC": "source_to_target",
    "relSecurityFunctionToApp": "source_to_target",
    "relSecurityFunctionToITComponent": "source_to_target",
    "relObjectiveToBC": "none",
    "relPlatformToObjective": "none",
    "relInitiativeToObjective": "none",
    "relInitiativeToPlatform": "none",
    "relInitiativeToBC": "none",
    "relInitiativeToApp": "none",
    "relInitiativeToInterface": "none",
    "relInitiativeToDataObj": "none",
    "relInitiativeToITC": "none",
    "relOrgToObjective": "none",
    "relOrgToInitiative": "none",
    "relOrgToBizCtx": "none",
    "relOrgToApp": "none",
    "relOrgToITC": "none",
    "relOrgToGovService": "none",
    "relOrgToPosition": "none",
    "relAppToBizCtx": "none",
    "relDataObjToDataDomain": "none",
    "relDataVaultToDomain": "none",
    "relITCToTechCat": "none",
    "relProviderToInitiative": "none",
    "relBizCtxToBC": "none",
    "relProcessToOrg": "none",
    "relProcessToInitiative": "none",
    "relProcessToObjective": "none",
    "relProcessToBizCtx": "none",
    "relPersonaToOrg": "none",
    "relPersonaToCapability": "none",
    "relPersonaToJourney": "none",
    "relBeneficiaryToPersona": "none",
    "relJourneyToCapability": "none",
    "relJourneyToContext": "none",
    "relJourneyToPersona": "none",
    "relJourneyToImprovement": "none",
    "relGovServiceToTemplate": "none",
    "relGovServiceToPersona": "none",
    "relGovServiceToJourney": "none",
    "relDataTermToAttribute": "none",
    "relDataObjectToAttribute": "none",
    "relDataObjectToCapability": "none",
    "relDataVaultToLocation": "none",
    "relDatacenterToLocation": "none",
    "relITComponentToLocation": "none",
    "relSecurityFunctionToLocation": "none",
    "relPositionToMandate": "none",
}


def upgrade() -> None:
    op.add_column(
        "relation_types",
        sa.Column("impact_propagation", sa.String(20), nullable=True),
    )
    rt = sa.table(
        "relation_types",
        sa.column("key", sa.Text),
        sa.column("impact_propagation", sa.String),
    )
    for key, value in DEFAULTS.items():
        op.execute(
            rt.update()
            .where(rt.c.key == key, rt.c.impact_propagation.is_(None))
            .values(impact_propagation=value)
        )


def downgrade() -> None:
    op.drop_column("relation_types", "impact_propagation")
