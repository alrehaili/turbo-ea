"""The Service Sustainability and HR test fixtures agree with the shipped metamodel.

``tests/conceptual_examples.py`` holds the Level 1 Conceptual Data Model
examples (test fixtures only, decision D-7). These checks need no database:
they prove that every relation the examples would insert uses a relation type
the product ships, in that type's own direction, with attribute keys the type
defines — so a later discovery test built on them tests real NORA semantics.
"""

from __future__ import annotations

import pytest

from app.services.nora_profile import NORA_HIDDEN_TYPE_KEYS
from tests.conceptual_examples import (
    EXAMPLES,
    SERVICE_SUSTAINABILITY,
    HR,
    PROFILES,
    plan,
    relation_definitions,
)

PROFILE_NAMES = sorted(PROFILES)


@pytest.mark.parametrize("profile", PROFILE_NAMES)
@pytest.mark.parametrize("example_key", sorted(EXAMPLES))
def test_every_relation_is_a_shipped_type_in_its_own_direction(example_key, profile):
    example = EXAMPLES[example_key]
    roles, _ = PROFILES[profile]
    defs = relation_definitions()
    cards, relations = plan(example, profile)
    by_ref = {c.ref: c for c in cards}

    assert relations, "an example with no inventory relation tests nothing"
    for rel in relations:
        definition = defs[rel.type_key]
        assert definition["source_type_key"] == roles[by_ref[rel.source].role], rel
        assert definition["target_type_key"] == roles[by_ref[rel.target].role], rel
        allowed = {a["key"] for a in definition.get("attributes_schema") or []}
        assert set(rel.attributes) <= allowed, rel


@pytest.mark.parametrize("profile", PROFILE_NAMES)
def test_the_profile_tables_only_name_types_the_profile_keeps(profile):
    roles, keys = PROFILES[profile]
    defs = relation_definitions()
    for (src_role, tgt_role), type_key in keys.items():
        definition = defs[type_key]
        assert (definition["source_type_key"], definition["target_type_key"]) == (
            roles[src_role],
            roles[tgt_role],
        ), type_key


def test_nora_roles_avoid_the_types_the_nora_profile_hides():
    roles, keys = PROFILES["nora"]
    used = {t for t in roles.values() if t}
    assert not used & set(NORA_HIDDEN_TYPE_KEYS)
    defs = relation_definitions()
    for type_key in keys.values():
        d = defs[type_key]
        assert d["source_type_key"] not in NORA_HIDDEN_TYPE_KEYS, type_key
        assert d["target_type_key"] not in NORA_HIDDEN_TYPE_KEYS, type_key


def test_nora_has_no_domain_so_the_domain_cards_drop_out():
    cards, relations = plan(SERVICE_SUSTAINABILITY, "nora")
    assert "supply_chain" not in {c.ref for c in cards}
    assert all("supply_chain" not in (r.source, r.target) for r in relations)
    togaf_cards, togaf_relations = plan(SERVICE_SUSTAINABILITY, "togaf")
    assert "supply_chain" in {c.ref for c in togaf_cards}
    assert {r.type_key for r in togaf_relations if r.target == "supply_chain"} == {
        "relDataObjToDataDomain"
    }


@pytest.mark.parametrize("profile", PROFILE_NAMES)
def test_hr_keeps_two_relation_types_between_one_pair(profile):
    _, relations = plan(HR, profile)
    between = sorted(
        (r.type_key, r.source, r.target)
        for r in relations
        if {r.source, r.target} == {"hr_app", "employee"}
    )
    assert between == [
        ("relAppToDataObj", "hr_app", "employee"),
        ("relNora2DataObjectApplication", "employee", "hr_app"),
    ]


def test_business_relationships_between_concepts_are_not_inventory_relations():
    defs = relation_definitions()
    concept_to_concept = {
        k
        for k, d in defs.items()
        if d["source_type_key"] == "DataObject" and d["target_type_key"] == "DataObject"
    }
    # The only shipped DataObject→DataObject type is succession, not a
    # business relationship such as "is party to".
    assert concept_to_concept == {"relDataObjectSuccessor"}
    for profile in PROFILE_NAMES:
        _, relations = plan(SERVICE_SUSTAINABILITY, profile)
        drawn = {(m.source, m.target) for m in SERVICE_SUSTAINABILITY.model_relationships}
        assert not drawn & {(r.source, r.target) for r in relations}


def test_the_profile_decides_which_role_owns_the_ownership_relation():
    _, nora = plan(HR, "nora")
    _, togaf = plan(HR, "togaf")
    assert ("relNora2DataObjectOrganizationalUnit", "employee", "hr_org") in {
        (r.type_key, r.source, r.target) for r in nora
    }
    assert ("relProcessToOrg", "onboarding", "hr_org") in {
        (r.type_key, r.source, r.target) for r in togaf
    }
    assert "relProcessToOrg" not in {r.type_key for r in nora}


@pytest.mark.parametrize("profile", PROFILE_NAMES)
@pytest.mark.parametrize("example_key", sorted(EXAMPLES))
async def test_build_example_inserts_every_planned_relation(db, example_key, profile):
    from sqlalchemy import select

    from app.models.relation import Relation
    from tests.conceptual_examples import build_example

    example = EXAMPLES[example_key]
    roles, _ = PROFILES[profile]
    built = await build_example(db, example, profile)
    cards, relations = plan(example, profile)

    assert set(built) == {c.ref for c in cards}
    for c in cards:
        assert built[c.ref].type == roles[c.role]
        assert built[c.ref].name == c.name
    rows = (await db.execute(select(Relation))).scalars().all()
    stored = {(r.type, r.source_id, r.target_id): r.attributes for r in rows}
    expected = {
        (r.type_key, built[r.source].id, built[r.target].id): r.attributes for r in relations
    }
    assert stored == expected


async def test_build_example_reuses_types_already_there(db):
    from sqlalchemy import func, select

    from app.models.card_type import CardType
    from app.models.relation_type import RelationType
    from tests.conceptual_examples import build_example

    await build_example(db, HR, "nora")
    types_before = (await db.execute(select(func.count()).select_from(CardType))).scalar_one()
    rels_before = (await db.execute(select(func.count()).select_from(RelationType))).scalar_one()
    await build_example(db, SERVICE_SUSTAINABILITY, "nora")
    types_after = (await db.execute(select(func.count()).select_from(CardType))).scalar_one()
    rels_after = (await db.execute(select(func.count()).select_from(RelationType))).scalar_one()
    # Service adds no role type HR lacks under NORA, and one relation type
    # (relDataObjectToCapability) that HR does not use.
    assert types_after == types_before
    assert rels_after == rels_before + 1
