"""How a change travels along each relation type (fix plan Part 03).

Every relation type carries ``impact_propagation`` — admin-editable data, not
code — saying which way a change to one end reaches the other:

* ``source_to_target`` — a change to the source card affects the target
  (a security control protecting an application, a datacenter hosting it);
* ``target_to_source`` — a change to the target affects the source (an
  application *uses* an IT component: changing the component affects the app);
* ``both`` — either end affects the other (an application and its interface);
* ``none`` — context only: ownership, strategic alignment, categorisation;
* ``NULL`` — not assessed. Directed impact never walks an unassessed relation;
  it counts it, so the result states how much it could not judge.

``DEFAULT_PROPAGATION`` holds the shipped defaults for the built-in relation
keys. They are applied only where the column is still NULL (seed and migration
1185), so an admin's choice is never overwritten. Migration 1185 keeps its own
copy of this map, as migrations must not import application code.
"""

from __future__ import annotations

SOURCE_TO_TARGET = "source_to_target"
TARGET_TO_SOURCE = "target_to_source"
BOTH = "both"
NONE = "none"

PROPAGATION_VALUES = (SOURCE_TO_TARGET, TARGET_TO_SOURCE, BOTH, NONE)

DEFAULT_PROPAGATION: dict[str, str] = {
    # Applications and the technology / data / interfaces they rely on.
    "relAppToITC": TARGET_TO_SOURCE,
    "relAppToInterface": BOTH,
    "relAppToDataObj": BOTH,
    "relAppToDataVault": TARGET_TO_SOURCE,
    "relAppToNetworkCircuit": TARGET_TO_SOURCE,
    "relInterfaceToDataObj": BOTH,
    "relInterfaceToITC": TARGET_TO_SOURCE,
    "relPlatformToApp": BOTH,
    "relPlatformToITC": BOTH,
    "relITCToPlatform": BOTH,
    "relDataProductToDataObj": TARGET_TO_SOURCE,
    # What an application or process delivers to.
    "relAppToBC": SOURCE_TO_TARGET,
    "relProcessToBC": SOURCE_TO_TARGET,
    "relDataProductToBC": SOURCE_TO_TARGET,
    "relAppToPersona": SOURCE_TO_TARGET,
    "relAppToJourney": SOURCE_TO_TARGET,
    "relAppToBeneficiary": SOURCE_TO_TARGET,
    # Processes and services and what they run on.
    "relProcessToApp": TARGET_TO_SOURCE,
    "relProcessToITC": TARGET_TO_SOURCE,
    "relProcessToDataObj": TARGET_TO_SOURCE,
    "relProcessDependency": TARGET_TO_SOURCE,
    "relProcessCalls": TARGET_TO_SOURCE,
    "relGovServiceToApp": TARGET_TO_SOURCE,
    "relGovServiceToProcess": TARGET_TO_SOURCE,
    # Providers, hosting and protection.
    "relProviderToApp": SOURCE_TO_TARGET,
    "relProviderToITC": SOURCE_TO_TARGET,
    "relDatacenterToApp": SOURCE_TO_TARGET,
    "relNetworkCircuitToDatacenter": SOURCE_TO_TARGET,
    "relDatacenterToProvider": TARGET_TO_SOURCE,
    "relSecurityServiceToProvider": TARGET_TO_SOURCE,
    "relSecCtrlToApp": SOURCE_TO_TARGET,
    "relSecCtrlToData": SOURCE_TO_TARGET,
    "relSecCtrlToITC": SOURCE_TO_TARGET,
    "relSecurityFunctionToApp": SOURCE_TO_TARGET,
    "relSecurityFunctionToITComponent": SOURCE_TO_TARGET,
    # Context only: strategy, ownership, categorisation, location.
    "relObjectiveToBC": NONE,
    "relPlatformToObjective": NONE,
    "relInitiativeToObjective": NONE,
    "relInitiativeToPlatform": NONE,
    "relInitiativeToBC": NONE,
    "relInitiativeToApp": NONE,
    "relInitiativeToInterface": NONE,
    "relInitiativeToDataObj": NONE,
    "relInitiativeToITC": NONE,
    "relOrgToObjective": NONE,
    "relOrgToInitiative": NONE,
    "relOrgToBizCtx": NONE,
    "relOrgToApp": NONE,
    "relOrgToITC": NONE,
    "relOrgToGovService": NONE,
    "relOrgToPosition": NONE,
    "relAppToBizCtx": NONE,
    "relDataObjToDataDomain": NONE,
    "relDataVaultToDomain": NONE,
    "relITCToTechCat": NONE,
    "relProviderToInitiative": NONE,
    "relBizCtxToBC": NONE,
    "relProcessToOrg": NONE,
    "relProcessToInitiative": NONE,
    "relProcessToObjective": NONE,
    "relProcessToBizCtx": NONE,
    "relPersonaToOrg": NONE,
    "relPersonaToCapability": NONE,
    "relPersonaToJourney": NONE,
    "relBeneficiaryToPersona": NONE,
    "relJourneyToCapability": NONE,
    "relJourneyToContext": NONE,
    "relJourneyToPersona": NONE,
    "relJourneyToImprovement": NONE,
    "relGovServiceToTemplate": NONE,
    "relGovServiceToPersona": NONE,
    "relGovServiceToJourney": NONE,
    "relDataTermToAttribute": NONE,
    "relDataObjectToAttribute": NONE,
    "relDataObjectToCapability": NONE,
    "relDataVaultToLocation": NONE,
    "relDatacenterToLocation": NONE,
    "relITComponentToLocation": NONE,
    "relSecurityFunctionToLocation": NONE,
    "relPositionToMandate": NONE,
}


def propagates(propagation: str | None, *, from_source: bool) -> bool | None:
    """Whether a change at one end of a relation reaches the other end.

    ``from_source`` is True when the changed card is the relation's source.
    Returns None for an unassessed relation type (``propagation`` NULL or an
    unknown value), so the caller can count it rather than guess.
    """
    if propagation == BOTH:
        return True
    if propagation == NONE:
        return False
    if propagation == SOURCE_TO_TARGET:
        return from_source
    if propagation == TARGET_TO_SOURCE:
        return not from_source
    return None
