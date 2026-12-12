"""The demo Data Attribute seeder ([FORK]): what it adds, and what it leaves alone."""

from __future__ import annotations

from sqlalchemy import select

from app.models.card import Card
from app.models.relation import Relation
from app.services import seed_data_attributes as sda
from app.services.card_read_scope import CardReadScope
from app.services.data_model import inventory
from app.services.seed_markers import demo_seed_completed
from tests.conftest import create_card, create_card_type, create_relation_type


async def _metamodel(db, *, attr_hidden=False, rel_hidden=False, rel_key=sda.RELATION_TYPES[0]):
    await create_card_type(db, key="DataObject", label="Data Object")
    await create_card_type(db, key="DataAttribute", label="Data Attribute", is_hidden=attr_hidden)
    await create_relation_type(
        db,
        key=rel_key,
        label="has attribute",
        source_type_key="DataObject",
        target_type_key="DataAttribute",
        is_hidden=rel_hidden,
    )


async def _attributes_of(db, obj_id):
    rows = await db.execute(
        select(Card.name)
        .join(Relation, Relation.target_id == Card.id)
        .where(Relation.source_id == obj_id, Card.type == "DataAttribute")
    )
    return sorted(rows.scalars())


async def test_links_each_demo_object_to_its_attributes_once(db):
    await _metamodel(db)
    customer = await create_card(db, card_type="DataObject", name="Customer Data")
    employee = await create_card(db, card_type="DataObject", name="Employee Data")
    other = await create_card(db, card_type="DataObject", name="Not In The Demo")

    result = await sda.seed_demo_data_attributes(db)

    want_c = sorted(n for n, _ in sda.ATTRIBUTES["Customer Data"])
    want_e = sorted(n for n, _ in sda.ATTRIBUTES["Employee Data"])
    assert result == {
        "skipped": False,
        "objects": 2,
        "cards_created": len(want_c) + len(want_e),
        "links_created": len(want_c) + len(want_e),
    }
    assert await _attributes_of(db, customer.id) == want_c
    assert await _attributes_of(db, employee.id) == want_e
    assert await _attributes_of(db, other.id) == []
    card = (await db.execute(select(Card).where(Card.name == "Customer Email"))).scalar_one()
    assert (card.status, card.approval_status, card.description) == (
        "ACTIVE",
        "APPROVED",
        "Main contact e-mail address.",
    )
    assert await demo_seed_completed(db, sda.SEEDER_KEY)
    assert await sda.seed_demo_data_attributes(db) == {
        "skipped": True,
        "reason": "already seeded",
    }


async def test_the_import_proposes_the_seeded_attributes(db):
    await _metamodel(db)
    order = await create_card(db, card_type="DataObject", name="Sales Order")
    await sda.seed_demo_data_attributes(db)
    [proposal] = await inventory.inventory_proposal(db, CardReadScope.everything(), [order.id])
    assert sorted(a["name"] for a in proposal["attributes"]) == sorted(
        n for n, _ in sda.ATTRIBUTES["Sales Order"]
    )


async def test_reuses_an_attribute_card_and_a_link_that_already_exist(db):
    await _metamodel(db)
    customer = await create_card(db, card_type="DataObject", name="Customer Data")
    email = await create_card(db, card_type="DataAttribute", name="Customer Email")
    db.add(Relation(type=sda.RELATION_TYPES[0], source_id=customer.id, target_id=email.id))
    await db.flush()

    result = await sda.seed_demo_data_attributes(db)

    n = len(sda.ATTRIBUTES["Customer Data"])
    assert (result["cards_created"], result["links_created"]) == (n - 1, n - 1)
    emails = (await db.execute(select(Card).where(Card.name == "Customer Email"))).scalars().all()
    assert [c.id for c in emails] == [email.id]


async def test_falls_back_to_the_nora_relation_type(db):
    await _metamodel(db, rel_key=sda.RELATION_TYPES[1])
    customer = await create_card(db, card_type="DataObject", name="Customer Data")
    await sda.seed_demo_data_attributes(db)
    types = set(
        (await db.execute(select(Relation.type).where(Relation.source_id == customer.id))).scalars()
    )
    assert types == {sda.RELATION_TYPES[1]}


async def test_skips_an_archived_demo_object(db):
    await _metamodel(db)
    await create_card(db, card_type="DataObject", name="Customer Data", status="ARCHIVED")
    assert await sda.seed_demo_data_attributes(db) == {
        "skipped": True,
        "reason": "none of the demo Data Objects is present",
    }
    assert not await demo_seed_completed(db, sda.SEEDER_KEY)


async def test_writes_nothing_when_the_attribute_type_is_hidden(db):
    await _metamodel(db, attr_hidden=True)
    await create_card(db, card_type="DataObject", name="Customer Data")
    result = await sda.seed_demo_data_attributes(db)
    assert result == {"skipped": True, "reason": "the Data Attribute card type is not in use"}
    assert (await db.execute(select(Card).where(Card.type == "DataAttribute"))).first() is None


async def test_writes_nothing_when_every_relation_type_is_hidden(db):
    await _metamodel(db, rel_hidden=True)
    await create_card(db, card_type="DataObject", name="Customer Data")
    result = await sda.seed_demo_data_attributes(db)
    assert result == {
        "skipped": True,
        "reason": "no Data Object → Data Attribute relation type in use",
    }
    assert (await db.execute(select(Card).where(Card.type == "DataAttribute"))).first() is None


def test_every_demo_object_name_is_in_the_demo_seed():
    from app.services import seed_demo

    demo = {d["name"] for d in seed_demo.DATA_OBJECTS}
    assert set(sda.ATTRIBUTES) <= demo
    names = [n for attrs in sda.ATTRIBUTES.values() for n, _ in attrs]
    assert len(names) == len(set(names)), "attribute names repeat across objects"
