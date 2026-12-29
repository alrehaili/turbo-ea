"""``GET /reference-models/cards/{id}/mappings`` and the report that reads them."""

from __future__ import annotations

import uuid

import pytest

from app.core.permissions import VIEWER_PERMISSIONS
from app.models.reference_model import (
    ReferenceModel,
    ReferenceModelItem,
    ReferenceModelMapping,
)
from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user

API = "/api/v1/reference-models/cards"


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_role(db, key="outsider", label="Outsider", permissions={"inventory.view": True})
    users = {
        k: auth_headers(await create_user(db, email=f"{k}@test.com", role=k))
        for k in ("admin", "viewer", "outsider")
    }
    await create_card_type(
        db,
        key="BusinessCapability",
        label="Business Capability",
        fields_schema=[
            {"section": "Codes", "fields": [{"key": "brmCode", "label": "Code", "type": "text"}]}
        ],
    )
    return users


async def _model(db, status: str = "published") -> tuple[ReferenceModel, list[ReferenceModelItem]]:
    model = ReferenceModel(
        domain="business", key=f"m-{uuid.uuid4().hex[:6]}", name="Sample", version="1.0"
    )
    model.status = status
    db.add(model)
    await db.flush()
    items = [
        ReferenceModelItem(model_id=model.id, code=code, name=name)
        for code, name in (("B1", "Citizen services"), ("B2", "Shared administration"))
    ]
    db.add_all(items)
    await db.flush()
    return model, items


async def _map(db, model, item, card, **extra) -> None:
    db.add(ReferenceModelMapping(model_id=model.id, item_id=item.id, card_id=card.id, **extra))
    await db.flush()


async def _read(client, headers, card) -> dict:
    resp = await client.get(f"{API}/{card.id}/mappings", headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


async def test_code_and_explicit_mappings_come_with_their_names(client, db, env):
    model, (first, second) = await _model(db)
    card = await create_card(
        db, card_type="BusinessCapability", name="Licensing", attributes={"brmCode": " B1 "}
    )
    await _map(db, model, second, card, mapping_type="secondary")
    body = await _read(client, env["viewer"], card)
    assert body["domain"] == "business"
    assert body["model"]["name"] == "Sample"
    assert body["unmatched_code"] is None
    assert [(m["source"], m["item"]["code"], m["item"]["name"]) for m in body["mappings"]] == [
        ("code", "B1", "Citizen services"),
        ("explicit", "B2", "Shared administration"),
    ]
    assert body["mappings"][0]["id"] is None


async def test_one_element_reached_both_ways_is_listed_once(client, db, env):
    model, (first, _) = await _model(db)
    card = await create_card(
        db, card_type="BusinessCapability", name="Licensing", attributes={"brmCode": "B1"}
    )
    await _map(db, model, first, card)
    body = await _read(client, env["admin"], card)
    assert [m["source"] for m in body["mappings"]] == ["explicit"]


async def test_an_unknown_code_and_an_unpublished_model_are_said(client, db, env):
    await _model(db)
    draft, (item, _) = await _model(db, status="draft")
    card = await create_card(
        db, card_type="BusinessCapability", name="Licensing", attributes={"brmCode": "ZZ"}
    )
    await _map(db, draft, item, card)
    body = await _read(client, env["viewer"], card)
    assert body["mappings"] == []
    assert body["unmatched_code"] == "ZZ"
    assert body["unpublished"] == 1


async def test_a_type_no_model_classifies_has_no_domain(client, db, env):
    await create_card_type(db, key="Persona", label="Persona")
    card = await create_card(db, card_type="Persona", name="Investor")
    body = await _read(client, env["admin"], card)
    assert (body["domain"], body["model"], body["mappings"]) == (None, None, [])


async def test_who_may_not_read_is_refused(client, db, env):
    card = await create_card(db, card_type="BusinessCapability", name="Licensing")
    assert (await client.get(f"{API}/{card.id}/mappings", headers=env["outsider"])).status_code == (
        403
    )
    missing = await client.get(f"{API}/{uuid.uuid4()}/mappings", headers=env["admin"])
    assert missing.status_code == 404


async def test_the_report_counts_explicit_mappings_without_a_field(client, db, env):
    """A metamodel with no classification field is measured by its mappings, and
    without a published model it is not available, which is not zero."""

    async def brm():
        resp = await client.get("/api/v1/reports/reference-models", headers=env["admin"])
        return next(m for m in resp.json()["models"] if m["key"] == "brm")

    card = await create_card(db, card_type="BusinessCapability", name="Licensing")
    await create_card(db, card_type="BusinessCapability", name="Other")
    found = await brm()
    assert (found["available"], found["field_available"]) == (False, False)
    model, (item, _) = await _model(db)
    await _map(db, model, item, card)
    found = await brm()
    assert (found["available"], found["field_available"]) == (True, False)
    rm = found["reference_model"]
    assert (rm["mapped"], rm["total_cards"], rm["covered_items"]) == (1, 2, 1)


async def test_a_sensitivity_is_reported_beside_the_classification(client, db, env):
    def select(key, *options):
        found = [{"key": o, "label": o} for o in options]
        return {"key": key, "label": key, "type": "single_select", "options": found}

    fields = [
        select("dataClassification", "public", "secret"),
        select("dataSensitivity", "internal", "confidential"),
    ]
    await create_card_type(
        db, key="DataObject", label="Data", fields_schema=[{"section": "D", "fields": fields}]
    )
    for name, values in (
        ("both", {"dataClassification": "secret", "dataSensitivity": "confidential"}),
        ("sensitivity only", {"dataSensitivity": "internal"}),
        ("neither", {}),
    ):
        await create_card(db, card_type="DataObject", name=name, attributes=values)
    resp = await client.get("/api/v1/reports/reference-models", headers=env["admin"])
    drm = next(m for m in resp.json()["models"] if m["key"] == "drm")
    assert (drm["classified"], drm["uncategorised"]) == (1, 2)
    assert drm["related"]["distribution"] == {"internal": 1, "confidential": 1}
    assert drm["related"]["recorded"] == 2
    assert drm["related"]["without_classification"] == 1
