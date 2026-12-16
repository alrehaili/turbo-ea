"""A conceptual model's card references and links travel with a workspace transfer.

Groups (with an explicit domain association), context cards, a relationship's
source relation and a logical entity's link to a conceptual one go through the
generic entity engine; the published revision's snapshot — which names cards in
its trace mappings, context cards, groups, source relations and captured labels
— is translated by ``rewrite_data_model_revision_row``. The inventory is wiped
between export and import, so every card lands under a new id.
"""

from __future__ import annotations

import pytest
from sqlalchemy import delete, select

from app.models.card import Card
from app.models.data_model import (
    DataModel,
    DataModelContextRef,
    DataModelEntityLink,
    DataModelGroup,
    DataModelRelationship,
    DataModelRevision,
)
from app.services.card_read_scope import CardReadScope
from app.services.data_model import semantic as sm
from app.services.data_model import service, state_cache, store
from app.services.data_model.fixtures import sid
from app.services.workspace_io import apply_bundle, build_bundle, parse_bundle
from tests.conftest import create_card, create_card_type, create_user

pytestmark = pytest.mark.asyncio

SUPPLIER = sid("cdm", "Supplier")
CONTRACT = sid("cdm", "Contract")
GROUP = sid("cdm", "group")
REL = sid("cdm", "is party to")
CTX = sid("cdm", "ctx")


async def _seed(db):
    user = await create_user(db, email="cdm-transfer@test.com", role="admin")
    for key in ("DataObject", "DataDomain", "BusinessProcess"):
        await create_card_type(db, key=key, label=key)
    supplier = await create_card(db, card_type="DataObject", name="Supplier", user_id=user.id)
    contract = await create_card(db, card_type="DataObject", name="Contract", user_id=user.id)
    domain = await create_card(db, card_type="DataDomain", name="Supply chain", user_id=user.id)
    process = await create_card(
        db, card_type="BusinessProcess", name="Manage suppliers", user_id=user.id
    )
    scope = CardReadScope.everything()
    concept = await service.create_model(
        db, user, name="Food sustainability", kind="conceptual", description=None
    )
    ops = [
        {"op": "group.create", "id": GROUP, "name": "Supply", "domain_card_id": str(domain.id)},
        {"op": "entity.create", "id": SUPPLIER, "name": "Supplier", "group_id": GROUP},
        {"op": "entity.create", "id": CONTRACT, "name": "Contract", "group_id": GROUP},
        {
            "op": "relationship.create",
            "id": REL,
            "name": "is party to",
            "parent_entity_id": SUPPLIER,
            "child_entity_id": CONTRACT,
            "cardinality_known": False,
            "source_relation": {
                "type": "relSupplierContract",
                "source_id": str(supplier.id),
                "target_id": str(contract.id),
            },
        },
        {"op": "context.create", "id": CTX, "card_id": str(process.id)},
        {
            "op": "trace.create",
            "entity_id": SUPPLIER,
            "card_id": str(supplier.id),
            "mapping_kind": "realizes_concept",
        },
    ]
    await service.execute_commands(
        db, user, scope, concept.id, expected_revision=0, idempotency_key="cdm-seed", ops=ops
    )
    await service.publish(db, user, concept.id)
    logical = await service.create_model(
        db, user, name="Supply logical", kind="logical", description=None
    )
    await service.execute_commands(
        db,
        user,
        scope,
        logical.id,
        expected_revision=0,
        idempotency_key="cdm-logical",
        ops=[
            {"op": "entity.create", "id": sid("cdm", "SupplierRow"), "name": "Supplier"},
            {
                "op": "link.create",
                "id": sid("cdm", "link"),
                "entity_id": sid("cdm", "SupplierRow"),
                "to_model_id": str(concept.id),
                "to_entity_id": SUPPLIER,
                "kind": "refines",
                "to_revision_number": 1,
            },
        ],
    )
    return user, concept, logical


async def test_a_conceptual_model_transfers_with_every_reference_translated(db):
    # The role registry is not part of this test: ``context.create`` needs the
    # process type to hold a role, which the default registry gives it.
    user, concept, logical = await _seed(db)
    old_ids = {c.name: str(c.id) for c in (await db.execute(select(Card))).scalars()}
    hash_before = sm.semantic_hash(await store.load_state(db, concept.id, "conceptual"))

    raw = await build_bundle(db)
    await db.execute(delete(DataModelRevision))
    await db.execute(delete(DataModel))
    await db.execute(delete(Card))
    await db.flush()
    state_cache.clear()
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0 and result.total_conflict == 0, result.as_dict()

    new_ids = {c.name: str(c.id) for c in (await db.execute(select(Card))).scalars()}
    assert set(new_ids.values()).isdisjoint(old_ids.values())

    state = await store.load_state(db, concept.id, "conceptual")
    assert sm.semantic_hash(state) == hash_before
    assert state.groups[GROUP].domain_card_id == new_ids["Supply chain"]
    assert state.entities[SUPPLIER].group_id == GROUP
    assert [c.card_id for c in state.context_refs.values()] == [new_ids["Manage suppliers"]]
    rel = state.relationships[REL]
    assert rel.source_relation == {
        "type": "relSupplierContract",
        "source_id": new_ids["Supplier"],
        "target_id": new_ids["Contract"],
    }
    assert rel.cardinality_known is False

    link = (await db.execute(select(DataModelEntityLink))).scalar_one()
    assert (str(link.to_model_id), str(link.to_entity_id)) == (str(concept.id), SUPPLIER)
    assert link.created_by == user.id

    rev = (
        await db.execute(select(DataModelRevision).where(DataModelRevision.model_id == concept.id))
    ).scalar_one()
    snap = rev.semantic
    assert snap["context_refs"][0]["card_id"] == new_ids["Manage suppliers"]
    assert snap["groups"][0]["domain_card_id"] == new_ids["Supply chain"]
    assert snap["relationships"][0]["source_relation"]["source_id"] == new_ids["Supplier"]
    assert set(snap["card_labels"]) == {
        new_ids[n] for n in ("Supplier", "Contract", "Supply chain", "Manage suppliers")
    }
    assert sm.semantic_hash(sm.from_canonical(snap)) == rev.semantic_hash
    # The canary: no source card id survives anywhere in the snapshot.
    text = repr(snap)
    assert not [n for n, i in old_ids.items() if i in text]


async def test_a_card_that_does_not_travel_clears_the_reference_not_the_row(db):
    user, concept, _logical = await _seed(db)
    raw = await build_bundle(db)
    bundle = parse_bundle(raw)
    await db.execute(delete(DataModelRevision))
    await db.execute(delete(DataModel))
    await db.execute(delete(Card))
    await db.flush()
    state_cache.clear()
    bundle.sheets["Cards"] = [r for r in bundle.sheets["Cards"] if r.get("name") != "Supply chain"]
    result = await apply_bundle(db, bundle, user)
    assert result.total_failed == 0, result.as_dict()
    group = (await db.execute(select(DataModelGroup))).scalar_one()
    assert group.name == "Supply" and group.domain_card_id is None
    assert (await db.execute(select(DataModelContextRef))).scalar_one() is not None
    assert (await db.execute(select(DataModelRelationship))).scalar_one().source_card_id
