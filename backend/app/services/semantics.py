"""Which card type, relation type or field plays a role in this workspace.

Feature code asks for a **role** ("the delivery work", "the owning
organization") instead of naming a card type. The standard metamodel and the
GovOrg metamodel give some roles to different types: delivery is ``Initiative``
in one and ``Project`` in the other. Without this module every feature that
names a type that GovOrg does not have would quietly show nothing.

* :func:`type_key` / :func:`type_keys` — the card type(s) of a role. A role
  the metamodel does not have gives ``None`` / ``()``: a query over ``()``
  finds nothing, which is the truth.
* :func:`links` — the relation types that say one thing, as :class:`Link`\\ s
  that read in the order of the link's name whichever way the relation runs.
  The first is the one a feature records.
* :func:`field_key` — the field that holds a value on the role's card type.

A type both metamodels share under one key (``Application``,
``BusinessProcess``, …) is not a role and is still named directly.

The profile is process-wide and set once, at start, before the first request
(:func:`use_profile`). It cannot change afterwards: a GovOrg database refuses a
switch, and another database never becomes one. ``scripts/govorg/check_names.py``
fails on a new hard-coded name.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any, Literal

from app.services import type_groups as groups

GOVORG = "govorg"

TypeRole = Literal[
    "delivery",
    "delivery_containers",
    "organization",
    "organizations",
    "provider",
    "technology_product",
    "technology_category",
    "infrastructure",
    "end_of_life",
    "technology_landscape",
    "technology_classified",
    "ai",
    "security_classified",
    "platform",
    "business_context",
    "integration",
    "data_exchange",
    "activity",
    "business_role",
]

#: role → (standard metamodel, GovOrg metamodel).
_TYPES: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    # The work that delivers changes and carries budget, cost and reports (GD-15).
    "delivery": (("Initiative",), ("Project",)),
    # Never themselves an architecture change to trace.
    "delivery_containers": (("Initiative", "Project"), ("Initiative", "Project")),
    "organization": (("Organization",), ("OrganizationalUnit",)),
    # For a filter: under the NORA profile both exist.
    "organizations": (tuple(groups.ORGANIZATION_TYPE_KEYS), ("OrganizationalUnit",)),
    "provider": (("Provider",), ("ServiceProvider",)),
    # The product, not the installed asset (GD-11).
    "technology_product": (("ITComponent",), ("TechnologyProduct",)),
    # GovOrg records the category as a field of the product.
    "technology_category": (("TechCategory",), ()),
    "infrastructure": (
        tuple(groups.INFRASTRUCTURE_TYPE_KEYS),
        (
            "TechnologyProduct",
            *groups.NORA_TECH_COMPONENT_TYPE_KEYS,
            "InfrastructureCluster",
            "CloudEnvironment",
        ),
    ),
    "end_of_life": (
        tuple(groups.EOL_TYPE_KEYS),
        (
            "Application",
            "TechnologyProduct",
            *groups.NORA_TECH_COMPONENT_TYPE_KEYS,
        ),
    ),
    "technology_landscape": (
        tuple(groups.TECH_LANDSCAPE_TYPE_KEYS),
        (
            "TechnologyProduct",
            "Datacenter",
            "NetworkCircuit",
            "InfrastructureCluster",
            "CloudEnvironment",
            *groups.NORA_TECH_COMPONENT_TYPE_KEYS,
            *groups.SECURITY_TYPE_KEYS,
        ),
    ),
    # What the technology / security reference models classify.
    "technology_classified": (
        ("ITComponent", *groups.NORA_TECH_COMPONENT_TYPE_KEYS),
        ("TechnologyProduct", *groups.NORA_TECH_COMPONENT_TYPE_KEYS),
    ),
    # Building blocks that are AI by definition, whatever their subtype says.
    "ai": ((), ("AIUseCase", "AIModel", "AIAgent", "AIKnowledgeBase")),
    "security_classified": (
        ("SecurityControl", *groups.SECURITY_TYPE_KEYS),
        tuple(groups.SECURITY_TYPE_KEYS),
    ),
    "platform": (("Platform",), ()),
    "business_context": (("BusinessContext",), ()),
    "integration": (("Interface", "DataExchange"), ("Interface",)),
    "data_exchange": (("DataExchange",), ()),
    # A piece of work inside one process, and the role that performs it.
    "activity": ((), ("Activity",)),
    "business_role": ((), ("Role",)),
}


@dataclass(frozen=True)
class Link:
    """One relation type, read as ``first → second`` of the link's name."""

    key: str
    #: The relation is stored the other way round: its source is ``second``.
    flipped: bool = False
    #: What a feature that records the link must say with it.
    attributes: tuple[tuple[str, str], ...] = ()

    def ends(self, relation: Any) -> tuple[uuid.UUID, uuid.UUID]:
        """``(first, second)`` of a stored relation."""
        if self.flipped:
            return relation.target_id, relation.source_id
        return relation.source_id, relation.target_id

    def stored[T](self, first: T, second: T) -> tuple[T, T]:
        """``(source_id, target_id)`` for ``first → second``."""
        return (second, first) if self.flipped else (first, second)


LinkRole = Literal[
    "process_application",
    "process_supported_by",
    "process_automated_by",
    "process_capability",
    "process_organization",
    "process_context",
    "process_data",
    "process_product",
    "process_call",
    "process_activity",
    "context_capability",
    "objective_capability",
    "objective_kpi",
    "objective_pillar",
    "domain_data",
    "delivery_objective",
    "delivery_capability",
    "delivery_application",
    "delivery_data",
    "delivery_interface",
    "delivery_product",
    "delivery_platform",
    "application_capability",
    "application_interface",
    "application_product",
    "provider_application",
    "provider_product",
    "deployment_product",
    "application_host",
    "product_category",
    "project_change",
    "initiative_project",
    "objective_initiative",
]

# A GovOrg project change is only a proposal until someone records its delivery (GD-14).
_PROPOSED = (
    ("changeAction", "introduces"),
    ("architectureState", "target"),
    ("deliveryStatus", "proposed"),
)

_LINKS: dict[str, tuple[tuple[Link, ...], tuple[Link, ...]]] = {
    "process_application": (
        (Link("relProcessToApp"),),
        # For reading only: Supports and Automates are two different facts, and
        # a pair may hold both. What a step says is recorded through the two
        # roles below, never by choosing one of these.
        (Link("govorgRel729", True), Link("relNora2ApplicationBusinessProcess", True)),
    ),
    # The application helps without doing the work / performs at least one step.
    "process_supported_by": ((), (Link("govorgRel729", True),)),
    "process_automated_by": ((), (Link("relNora2ApplicationBusinessProcess", True),)),
    "process_capability": ((Link("relProcessToBC"),), (Link("govorgRel060", True),)),
    "process_organization": ((Link("relProcessToOrg"),), (Link("govorgRel045", True),)),
    "process_context": ((Link("relProcessToBizCtx"),), ()),
    "process_data": (
        (Link("relProcessToDataObj"),),
        (Link("relProcessToDataObj"), Link("govorgRel126")),
    ),
    "process_product": ((Link("relProcessToITC"),), ()),
    "process_call": ((Link("relProcessCalls"),), (Link("relProcessCalls"),)),
    # An activity belongs to one process (REL-078).
    "process_activity": ((), (Link("govorgRel078"),)),
    "context_capability": ((Link("relBizCtxToBC"),), ()),
    "objective_capability": ((Link("relObjectiveToBC"),), (Link("govorgRel021", True),)),
    "objective_kpi": ((Link("relObjectiveToKPI"),), (Link("govorgRel030"),)),
    "objective_pillar": ((Link("relObjectiveToPillar"),), (Link("relNora2PillarObjective", True),)),
    # A data domain groups its data; at most one domain for each in GovOrg.
    "domain_data": ((Link("relDataObjToDataDomain", True),), (Link("govorgRel138"),)),
    "delivery_objective": ((Link("relInitiativeToObjective"),), (Link("govorgRel023"),)),
    "delivery_capability": (
        (Link("relInitiativeToBC"),),
        (Link("govorgRel689", attributes=_PROPOSED),),
    ),
    "delivery_application": (
        (Link("relInitiativeToApp"),),
        (Link("govorgRel681", attributes=_PROPOSED),),
    ),
    "delivery_data": (
        (Link("relInitiativeToDataObj"),),
        (Link("govorgRel700", attributes=_PROPOSED),),
    ),
    "delivery_interface": (
        (Link("relInitiativeToInterface"),),
        (Link("govorgRel684", attributes=_PROPOSED),),
    ),
    "delivery_product": (
        (Link("relInitiativeToITC"),),
        (Link("govorgRel719", attributes=_PROPOSED),),
    ),
    "delivery_platform": ((Link("relInitiativeToPlatform"),), ()),
    "application_capability": ((Link("relAppToBC"),), (Link("relAppToBC"),)),
    "application_interface": (
        (Link("relAppToInterface"),),
        (Link("govorgRel143"), Link("govorgRel167")),
    ),
    "application_product": (
        (Link("relAppToITC"),),
        (Link("govorgRel233"), Link("govorgRel232")),
    ),
    "provider_application": (
        (Link("relProviderToApp"),),
        (Link("govorgRel163"), Link("govorgRel165")),
    ),
    "provider_product": ((Link("relProviderToITC"),), (Link("govorgRel808"),)),
    # An asset actually uses a product: an application is developed with it or
    # uses it, a server runs it, an appliance is based on it. A dependency
    # between products or a project's plan is no use.
    "deployment_product": (
        (),
        tuple(Link(f"govorgRel{number}") for number in (*range(232, 245), 374)),
    ),
    # Where an application runs; the relationship may name the environment.
    "application_host": (
        (),
        (Link("govorgRel190"), Link("govorgRel191"), Link("govorgRel283")),
    ),
    # GovOrg records the category as a field of the product.
    "product_category": ((Link("relITCToTechCat"),), ()),
    # A project changes a card. What it uses is never read as a change (GD-14).
    "project_change": ((), tuple(Link(f"govorgRel{number}") for number in range(681, 722))),
    "initiative_project": ((), (Link("relNora2InitiativeProject"),)),
    "objective_initiative": ((), (Link("govorgRel019"),)),
}

FieldRole = Literal[
    "delivery_budget",
    "delivery_actual",
    "delivery_end",
    "delivery_status",
    "annual_cost",
    "criticality",
    "cost_basis",
    "time_decision",
    "kpi_actual",
    "kpi_unit",
    "kpi_direction",
    "process_maturity",
    "information_classification",
]

_FIELDS: dict[str, tuple[str, str]] = {
    "delivery_budget": ("costBudget", "budget"),
    # GovOrg has no actual cost field: the amount is read from the cost lines.
    "delivery_actual": ("costActual", ""),
    "delivery_end": ("endDate", "completionEndDate"),
    "delivery_status": ("initiativeStatus", "projectStatus"),
    "annual_cost": ("costTotalAnnual", "annualOperatingCost"),
    "criticality": ("businessCriticality", "criticality"),
    # Whether the annual cost is actual, estimated or budgeted; only GovOrg says.
    "cost_basis": ("", "costBasis"),
    "time_decision": ("timeModel", "timeDecision"),
    "kpi_actual": ("currentValue", "actualValue"),
    "kpi_unit": ("unit", "measurementUnit"),
    "kpi_direction": ("direction", "polarity"),
    "process_maturity": ("maturity", "processMaturity"),
    # The official classification of the information; never a sensitivity.
    "information_classification": ("dataClassification", "informationClassification"),
}

#: Around the concepts of a conceptual data model (plan §3.2, §11.2).
_CONCEPT_CONTEXT: tuple[tuple[str, ...], tuple[str, ...]] = (
    (
        *("BusinessCapability", "BusinessProcess", "BusinessContext", "GovService"),
        *("Organization", "OrganizationalUnit", "Application"),
    ),
    ("BusinessCapability", "BusinessProcess", "GovService", "OrganizationalUnit", "Application"),
)
_CONCEPT_LINKS: tuple[tuple[str, ...], tuple[str, ...]] = (
    (
        "relDataObjToDataDomain",
        "relDataObjectToCapability",
        "relProcessToDataObj",
        "relAppToDataObj",
        "relNora2DataObjectApplication",
        "relNora2DataObjectOrganizationalUnit",
        "relGovServiceToDO",
        "relProcessToBC",
        "relProcessToOrg",
        "relProcessToApp",
        "relAppToBC",
        "relOrgToApp",
        "relBizCtxToBC",
        "relProcessToBizCtx",
        "relGovServiceToProcess",
    ),
    (
        "relProcessToDataObj",
        "relGovServiceToDO",
        "relAppToBC",
        "govorgRel138",  # Data Domain contains Data Object
        "govorgRel064",  # Business Capability uses Data Object
        "govorgRel126",  # Business Process produces Data Object
        "govorgRel127",  # Service produces Data Object
        "govorgRel119",  # Application uses Data Object
        "govorgRel128",  # Application produces Data Object
        "govorgRel133",  # Data Object has authoritative source Application
        "govorgRel049",  # Organizational Unit owns Data Object
        "govorgRel110",  # Organizational Unit produces Data Object
        "govorgRel111",  # Organizational Unit consumes Data Object
        "govorgRel112",  # Organizational Unit maintains Data Object
        "govorgRel113",  # Organizational Unit custodian of Data Object
        "govorgRel060",  # Business Capability realized through Business Process
        "govorgRel045",  # Organizational Unit owns Business Process
        "govorgRel729",  # Application supports Business Process
        "govorgRel161",  # Organizational Unit uses Application
        "govorgRel065",  # Service provided through Business Process
    ),
)

_govorg = False


def use_profile(profile: str | None) -> None:
    """Take the stored framework profile; called once, at start."""
    global _govorg
    _govorg = profile == GOVORG


def is_govorg() -> bool:
    return _govorg


def type_keys(role: TypeRole) -> tuple[str, ...]:
    """Every card type of a role; empty when the metamodel has none."""
    return _TYPES[role][_govorg]


def standard_type(role: TypeRole) -> str:
    """The standard metamodel's type, for a feature GovOrg does not have at all."""
    return _TYPES[role][0][0]


def standard_link(role: LinkRole) -> str:
    """The relation type behind :func:`standard_type`'s feature."""
    return _LINKS[role][0][0].key


def concept_context() -> tuple[tuple[str, ...], tuple[str, ...]]:
    """What a conceptual data model shows around its concepts by default: the
    card types, and the relation types discovery may return."""
    return _CONCEPT_CONTEXT[_govorg], _CONCEPT_LINKS[_govorg]


def type_key(role: TypeRole) -> str:
    """The one card type of a role that both metamodels have."""
    (key,) = type_keys(role)
    return key


def links(role: LinkRole) -> tuple[Link, ...]:
    """The relation types that say this, the one a feature records first."""
    return _LINKS[role][_govorg]


def link_keys(*roles: LinkRole) -> tuple[str, ...]:
    return tuple(link.key for role in roles for link in links(role))


def linked(role: LinkRole, relations: Iterable[Any]) -> list[tuple[uuid.UUID, uuid.UUID, Any]]:
    """``(first, second, relation)`` for the relations that say this."""
    by_key = {link.key: link for link in links(role)}
    return [(*by_key[r.type].ends(r), r) for r in relations if r.type in by_key]


def field_key(role: FieldRole) -> str:
    """The field of a role; ``""``, which no card has, when the metamodel has none."""
    return _FIELDS[role][_govorg]
