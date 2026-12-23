"""Service Sustainability and HR examples for the Level 1 Conceptual Data Model.

Test fixtures only (decision D-7 in ``ConceptualDataModel-ImplementationPlan.md``):
nothing here is seed data. Each example is written by *role* (concept, context
capability, process, organisation, application, service, domain), never by card
type, so one example can be built under the NORA profile (the fork's default,
which hides ``Organization``, ``BusinessContext`` and ``DataDomain``) and under
TOGAF. ``NORA_ROLES`` / ``TOGAF_ROLES`` map roles to type keys.

Two kinds of relationship are kept apart on purpose:

* ``inventory_relations`` are enterprise facts: rows of a real relation type,
  copied from the seed definitions (``seed.RELATIONS`` + ``NORA_RELATION_TYPES``)
  so their keys and directions cannot drift from the product's metamodel.
* ``model_relationships`` are the business relationships the brief draws
  between concepts (*Supplier is party to Contract*). The inventory has no
  DataObject↔DataObject business relation type, so these are authored in the
  designer and never exist in the inventory (prompt §4.2-5, decision D-3).

Importable without a database; ``build_example`` needs the ``db`` fixture.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

# Role → card-type key. ``None`` means the profile has no visible type for the
# role, and the example's cards in that role are not built.
NORA_ROLES: dict[str, str | None] = {
    "concept": "DataObject",
    "capability": "BusinessCapability",
    "process": "BusinessProcess",
    "organization": "OrganizationalUnit",
    "application": "Application",
    "service": "GovService",
    # The NORA profile hides DataDomain (NORA_NON_DOC_TYPE_KEYS) and offers no
    # other data-domain building block: see dev/conceptual-data-model/WP-A-findings.md.
    "domain": None,
}

TOGAF_ROLES: dict[str, str | None] = {
    "concept": "DataObject",
    "capability": "BusinessCapability",
    "process": "BusinessProcess",
    "organization": "Organization",
    "application": "Application",
    "service": "BusinessContext",
    "domain": "DataDomain",
}

# (role of source, role of target) → relation-type key, per profile. A pair
# absent from a profile's table has no relation type under that profile.
NORA_RELATION_KEYS: dict[tuple[str, str], str] = {
    ("process", "capability"): "relProcessToBC",
    ("process", "concept"): "relProcessToDataObj",
    ("concept", "capability"): "relDataObjectToCapability",
    ("application", "concept"): "relAppToDataObj",
    ("concept", "application"): "relNora2DataObjectApplication",
    ("concept", "organization"): "relNora2DataObjectOrganizationalUnit",
    ("service", "concept"): "relGovServiceToDO",
    ("service", "process"): "relGovServiceToProcess",
    ("process", "application"): "relProcessToApp",
}

TOGAF_RELATION_KEYS: dict[tuple[str, str], str] = {
    ("process", "capability"): "relProcessToBC",
    ("process", "concept"): "relProcessToDataObj",
    ("concept", "capability"): "relDataObjectToCapability",
    ("application", "concept"): "relAppToDataObj",
    ("concept", "application"): "relNora2DataObjectApplication",
    ("process", "organization"): "relProcessToOrg",
    ("process", "service"): "relProcessToBizCtx",
    ("process", "application"): "relProcessToApp",
    ("concept", "domain"): "relDataObjToDataDomain",
}

PROFILES: dict[str, tuple[dict[str, str | None], dict[tuple[str, str], str]]] = {
    "nora": (NORA_ROLES, NORA_RELATION_KEYS),
    "togaf": (TOGAF_ROLES, TOGAF_RELATION_KEYS),
}


@dataclass(frozen=True)
class ExampleCard:
    ref: str
    role: str
    name: str
    description: str | None = None
    attributes: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ExampleRelation:
    source: str
    target: str
    attributes: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ModelRelationship:
    """A business relationship drawn in the designer, not an inventory fact."""

    source: str
    target: str
    name: str


@dataclass(frozen=True)
class Example:
    key: str
    cards: tuple[ExampleCard, ...]
    inventory_relations: tuple[ExampleRelation, ...]
    model_relationships: tuple[ModelRelationship, ...]

    def card(self, ref: str) -> ExampleCard:
        return next(c for c in self.cards if c.ref == ref)


SERVICE_SUSTAINABILITY = Example(
    key="service",
    cards=(
        ExampleCard("service", "capability", "Service Sustainability"),
        ExampleCard("supplier_mgmt", "process", "Supplier Management"),
        ExampleCard(
            "supplier",
            "concept",
            "Supplier",
            "A party that supplies office products.",
            {"dataSensitivity": "internal"},
        ),
        ExampleCard("contract", "concept", "Contract", "An agreement with a supplier."),
        ExampleCard("product", "concept", "Product", "An office product covered by a contract."),
        ExampleCard("delivery", "concept", "Delivery", "A shipment governed by a contract."),
        ExampleCard("supply_chain", "domain", "Supply Chain"),
    ),
    inventory_relations=(
        ExampleRelation("supplier_mgmt", "service"),
        ExampleRelation("supplier_mgmt", "supplier", {"crudRead": True, "crudUpdate": True}),
        ExampleRelation("contract", "service"),
        ExampleRelation("supplier", "supply_chain"),
        ExampleRelation("contract", "supply_chain"),
    ),
    model_relationships=(
        ModelRelationship("supplier", "contract", "is party to"),
        ModelRelationship("contract", "product", "covers"),
        ModelRelationship("contract", "delivery", "governs"),
    ),
)

HR = Example(
    key="hr",
    cards=(
        ExampleCard("hr_cap", "capability", "Human Resources Management"),
        ExampleCard("onboarding", "process", "Employee Onboarding"),
        ExampleCard("hr_org", "organization", "Human Resources Department"),
        ExampleCard("hr_app", "application", "Workforce Records System"),
        ExampleCard(
            "employee",
            "concept",
            "Employee",
            "A person employed by the organisation.",
            {"isPersonalData": True, "dataOwner": "Human Resources"},
        ),
        ExampleCard("hire_service", "service", "Hire an Employee"),
    ),
    inventory_relations=(
        ExampleRelation("onboarding", "hr_cap"),
        ExampleRelation("onboarding", "employee", {"crudCreate": True, "crudRead": True}),
        # Two relation types between one pair, in opposite directions: the
        # application is the authoritative source (it creates the record) and
        # the record is used in the application. Discovery must keep both.
        ExampleRelation("hr_app", "employee", {"crudCreate": True, "crudUpdate": True}),
        ExampleRelation("employee", "hr_app"),
        ExampleRelation("employee", "hr_org"),  # ownership (NORA)
        ExampleRelation("onboarding", "hr_org"),  # ownership (TOGAF)
        ExampleRelation("onboarding", "hr_app"),
        ExampleRelation("hire_service", "employee"),  # NORA only
        ExampleRelation("onboarding", "hire_service"),  # TOGAF only
    ),
    model_relationships=(),
)

EXAMPLES: dict[str, Example] = {e.key: e for e in (SERVICE_SUSTAINABILITY, HR)}


#: Not seeded any more; a workspace created before GovOrg still holds them.
EXISTING_WORKSPACE_RELATIONS: list[dict] = [
    {
        "key": "relGovServiceToDO",
        "label": "uses",
        "reverse_label": "is used by",
        "source_type_key": "GovService",
        "target_type_key": "DataObject",
        "cardinality": "n:m",
        "attributes_schema": [],
    },
    {
        "key": "relNora2DataObjectApplication",
        "label": "is used in",
        "reverse_label": "uses",
        "source_type_key": "DataObject",
        "target_type_key": "Application",
        "cardinality": "n:m",
        "attributes_schema": [],
    },
    {
        "key": "relNora2DataObjectOrganizationalUnit",
        "label": "is owned by",
        "reverse_label": "owns",
        "source_type_key": "DataObject",
        "target_type_key": "OrganizationalUnit",
        "cardinality": "n:1",
        "attributes_schema": [],
    },
]


def relation_definitions() -> dict[str, dict]:
    """The relation types the examples use, by key."""
    from app.services import seed

    return {r["key"]: r for r in [*seed.RELATIONS, *EXISTING_WORKSPACE_RELATIONS]}


@dataclass(frozen=True)
class PlannedRelation:
    type_key: str
    source: str
    target: str
    attributes: dict[str, Any]


def plan(example: Example, profile: str) -> tuple[list[ExampleCard], list[PlannedRelation]]:
    """The cards and relations ``example`` has under ``profile``.

    A card whose role has no type under the profile is dropped, and so is any
    relation touching it or whose role pair has no relation type there.
    """
    roles, keys = PROFILES[profile]
    cards = [c for c in example.cards if roles.get(c.role)]
    present = {c.ref: c for c in cards}
    relations = []
    for rel in example.inventory_relations:
        src, tgt = present.get(rel.source), present.get(rel.target)
        if src is None or tgt is None:
            continue
        type_key = keys.get((src.role, tgt.role))
        if type_key is None:
            continue
        relations.append(PlannedRelation(type_key, rel.source, rel.target, dict(rel.attributes)))
    return cards, relations


async def build_example(db, example: Example, profile: str = "nora") -> dict[str, Any]:
    """Insert ``example`` under ``profile``; return ``{ref: Card}``.

    Card types and relation types are created only when the test database
    does not already hold them; relation types copy the shipped definition.
    """
    from sqlalchemy import select

    from app.models.card_type import CardType
    from app.models.relation_type import RelationType
    from tests.conftest import (
        create_card,
        create_card_type,
        create_relation,
        create_relation_type,
    )

    roles, _ = PROFILES[profile]
    cards, relations = plan(example, profile)
    defs = relation_definitions()

    async def ensure_type(key: str) -> None:
        found = await db.execute(select(CardType.key).where(CardType.key == key))
        if found.scalar_one_or_none() is None:
            await create_card_type(db, key=key, label=key, built_in=True, has_hierarchy=True)

    for type_key in sorted({roles[c.role] for c in cards}):
        await ensure_type(type_key)

    for type_key in sorted({r.type_key for r in relations}):
        found = await db.execute(select(RelationType.key).where(RelationType.key == type_key))
        if found.scalar_one_or_none() is None:
            d = defs[type_key]
            await create_relation_type(
                db,
                key=type_key,
                label=d["label"],
                reverse_label=d.get("reverse_label"),
                source_type_key=d["source_type_key"],
                target_type_key=d["target_type_key"],
                cardinality=d.get("cardinality", "n:m"),
                attributes_schema=d.get("attributes_schema", []),
                built_in=True,
            )

    built: dict[str, Any] = {}
    for c in cards:
        built[c.ref] = await create_card(
            db,
            card_type=roles[c.role],
            name=c.name,
            description=c.description,
            attributes=dict(c.attributes),
        )
    for r in relations:
        await create_relation(
            db,
            type_key=r.type_key,
            source_id=built[r.source].id,
            target_id=built[r.target].id,
            attributes=r.attributes,
        )
    return built
