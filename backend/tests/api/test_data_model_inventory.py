"""Import from inventory — ``POST /data-models/{id}/inventory-proposal``.

The proposal is a read: each picked card with its attribute cards, shaped by
the caller's read scope. A hidden, archived or missing pick is 404; a hidden
attribute card is left out; a relation not in effect today does not count.
"""

from __future__ import annotations

import uuid

from sqlalchemy import func, select

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.card_type import CardType
from app.models.data_model import DataModelEntity
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)

API = "/api/v1/data-models"


async def _env(db, client):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    admin = await create_user(db, email="inv-admin@test.example", role="admin")
    member = await create_user(db, email="inv-member@test.example", role="member")
    viewer = await create_user(db, email="inv-viewer@test.example", role="viewer")
    await create_card_type(db, key="DataObject", label="Data Object")
    await create_card_type(db, key="DataAttribute", label="Data Attribute")
    await create_card_type(db, key="Application", label="Application")
    await create_relation_type(
        db,
        key="relDataObjectToAttribute",
        source_type_key="DataObject",
        target_type_key="DataAttribute",
    )
    await create_relation_type(
        db,
        key="relAttributeDescribes",
        source_type_key="DataAttribute",
        target_type_key="DataObject",
    )
    await create_relation_type(
        db, key="relAppToData", source_type_key="Application", target_type_key="DataObject"
    )
    customer = await create_card(db, card_type="DataObject", name="Customer", description="A buyer")
    order = await create_card(db, card_type="DataObject", name="Order")
    email = await create_card(db, card_type="DataAttribute", name="email", description="Contact")
    birth = await create_card(db, card_type="DataAttribute", name="Birth date")
    total = await create_card(db, card_type="DataAttribute", name="total")
    retired = await create_card(db, card_type="DataAttribute", name="fax")
    archived = await create_card(db, card_type="DataAttribute", name="pager", status="ARCHIVED")
    crm = await create_card(db, card_type="Application", name="CRM")
    rel = "relDataObjectToAttribute"
    await create_relation(db, type_key=rel, source_id=customer.id, target_id=email.id)
    # A second relation type to the same attribute: listed once.
    await create_relation(
        db, type_key="relAttributeDescribes", source_id=email.id, target_id=customer.id
    )
    # Linked only through a relation type that runs from the attribute: still listed.
    await create_relation(
        db, type_key="relAttributeDescribes", source_id=birth.id, target_id=customer.id
    )
    await create_relation(db, type_key=rel, source_id=order.id, target_id=total.id)
    await create_relation(
        db,
        type_key=rel,
        source_id=customer.id,
        target_id=retired.id,
        lifecycle={"endOfLife": "2000-01-01"},
    )
    await create_relation(db, type_key=rel, source_id=customer.id, target_id=archived.id)
    # Not an attribute: an application using the data.
    await create_relation(db, type_key="relAppToData", source_id=crm.id, target_id=customer.id)
    await db.commit()
    ids = {
        "customer": str(customer.id),
        "order": str(order.id),
        "email": str(email.id),
        "birth": str(birth.id),
        "total": str(total.id),
        "crm": str(crm.id),
    }
    h = {
        "admin": auth_headers(admin),
        "member": auth_headers(member),
        "viewer": auth_headers(viewer),
    }
    r = await client.post(API, json={"name": "Import target"}, headers=h["admin"])
    assert r.status_code == 201, r.text
    return ids, h, r.json()["id"]


async def _propose(client, mid, h, card_ids):
    return await client.post(
        f"{API}/{mid}/inventory-proposal", json={"card_ids": card_ids}, headers=h
    )


async def test_proposes_each_picked_card_with_its_attribute_cards(client, db):
    ids, h, mid = await _env(db, client)
    r = await _propose(client, mid, h["member"], [ids["order"], ids["customer"], ids["order"]])
    assert r.status_code == 200, r.text
    assert r.json() == [
        {
            "card": {
                "id": ids["order"],
                "type": "DataObject",
                "name": "Order",
                "description": None,
            },
            "attributes": [{"card_id": ids["total"], "name": "total", "description": None}],
        },
        {
            "card": {
                "id": ids["customer"],
                "type": "DataObject",
                "name": "Customer",
                "description": "A buyer",
            },
            # Sorted by name, case-insensitive; no retired relation, no archived card.
            "attributes": [
                {"card_id": ids["birth"], "name": "Birth date", "description": None},
                {"card_id": ids["email"], "name": "email", "description": "Contact"},
            ],
        },
    ]


async def test_a_card_without_attributes_proposes_an_empty_list(client, db):
    ids, h, mid = await _env(db, client)
    r = await _propose(client, mid, h["admin"], [ids["crm"]])
    assert r.status_code == 200
    assert r.json()[0]["attributes"] == []


async def test_proposing_writes_nothing(client, db):
    ids, h, mid = await _env(db, client)
    await _propose(client, mid, h["admin"], [ids["customer"]])
    count = (await db.execute(select(func.count()).select_from(DataModelEntity))).scalar_one()
    assert count == 0


async def test_a_viewer_may_not_propose(client, db):
    ids, h, mid = await _env(db, client)
    r = await _propose(client, mid, h["viewer"], [ids["customer"]])
    assert r.status_code == 403
    assert (
        await client.post(f"{API}/{mid}/inventory-proposal", json={"card_ids": [ids["customer"]]})
    ).status_code == 401


async def test_a_missing_or_archived_pick_is_404(client, db):
    ids, h, mid = await _env(db, client)
    r = await _propose(client, mid, h["admin"], [ids["customer"], str(uuid.uuid4())])
    assert r.status_code == 404 and r.json()["detail"]["code"] == "DM_CARD_NOT_FOUND"
    gone = await create_card(db, card_type="DataObject", name="Old", status="ARCHIVED")
    await db.commit()
    assert (await _propose(client, mid, h["admin"], [str(gone.id)])).status_code == 404


async def test_an_unknown_model_is_404(client, db):
    ids, h, _mid = await _env(db, client)
    r = await _propose(client, str(uuid.uuid4()), h["admin"], [ids["customer"]])
    assert r.status_code == 404


async def test_rejects_an_empty_or_oversized_pick(client, db):
    ids, h, mid = await _env(db, client)
    assert (await _propose(client, mid, h["admin"], [])).status_code == 422
    assert (await _propose(client, mid, h["admin"], ["not-a-uuid"])).status_code == 422
    too_many = [str(uuid.uuid4()) for _ in range(51)]
    assert (await _propose(client, mid, h["admin"], too_many)).status_code == 422


async def test_hidden_cards_do_not_exist_for_the_caller(client, db):
    ids, h, mid = await _env(db, client)
    attr = (await db.execute(select(CardType).where(CardType.key == "DataAttribute"))).scalar_one()
    attr.role_permissions = {"member": {"inventory.view": False}}
    await db.commit()
    PermissionService.invalidate_type_permission_cache()
    try:
        r = await _propose(client, mid, h["member"], [ids["customer"]])
        assert r.status_code == 200
        assert r.json()[0]["attributes"] == []
        assert ids["email"] not in r.text and "Birth date" not in r.text
        # Non-vacuity: the admin still sees them.
        admin = await _propose(client, mid, h["admin"], [ids["customer"]])
        assert ids["email"] in admin.text

        obj = (await db.execute(select(CardType).where(CardType.key == "DataObject"))).scalar_one()
        obj.role_permissions = {"member": {"inventory.view": False}}
        await db.commit()
        PermissionService.invalidate_type_permission_cache()
        r = await _propose(client, mid, h["member"], [ids["customer"]])
        assert r.status_code == 404
        assert "Customer" not in r.text
    finally:
        PermissionService.invalidate_type_permission_cache()
