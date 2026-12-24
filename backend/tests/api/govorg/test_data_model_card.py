"""A Data Model card and its designer model, and the trace between levels (GD-28)."""

from __future__ import annotations

import uuid

import pytest

from tests.api.govorg.test_reports import _hide

API = "/data-models"
MODELLER = {
    "inventory.view": True,
    "inventory.edit": True,
    "inventory.create": True,
    "data_models.view": True,
    "data_models.create": True,
    "data_models.edit": True,
    "data_models.publish": True,
    "data_models.manage": True,
    "reports.ea_dashboard": True,
}


@pytest.fixture
async def modeller(ws):
    await ws.role("practitioner", MODELLER)
    await ws.role("reader", {"inventory.view": True, "data_models.view": True})
    return ws


async def _model(ws, kind="logical", **extra):
    body = {"name": f"Model {uuid.uuid4().hex[:5]}", "kind": kind, **extra}
    return await ws.call("practitioner", "POST", API, body, 201)


async def _run(ws, model_id, *ops, status=200):
    revision = (await ws.get("practitioner", f"{API}/{model_id}"))["revision"]
    body = {
        "expected_revision": revision,
        "idempotency_key": uuid.uuid4().hex,
        "ops": list(ops),
    }
    return await ws.call("practitioner", "POST", f"{API}/{model_id}/commands", body, status)


async def _entity(ws, model, name) -> str:
    key = str(uuid.uuid4())
    await _run(ws, model["id"], {"op": "entity.create", "id": key, "name": name})
    return key


def _link(source, target_model, target, kind):
    return {
        "op": "link.create",
        "id": str(uuid.uuid4()),
        "entity_id": source,
        "to_model_id": target_model["id"],
        "to_entity_id": target,
        "kind": kind,
    }


async def test_one_card_one_model(modeller):
    ws = modeller
    card = await ws.card("DataModel", "Licensing model")
    model = await _model(ws)
    path = f"{API}/{model['id']}/card"
    await ws.call("reader", "PUT", path, {"card_id": str(card.id)}, 403)
    other = await ws.card("Application", "No model card")
    await ws.call("practitioner", "PUT", path, {"card_id": str(other.id)}, 422)
    await ws.call("practitioner", "PUT", path, {"card_id": str(uuid.uuid4())}, 404)
    await ws.call("practitioner", "PUT", path, {"card_id": str(card.id)})
    second = await _model(ws)
    await ws.call(
        "practitioner", "PUT", f"{API}/{second['id']}/card", {"card_id": str(card.id)}, 409
    )

    shown = await ws.get("practitioner", f"{API}/for-card/{card.id}")
    assert shown["model"]["id"] == model["id"] and shown["is_model_card"] is True
    # The name belongs to the card once they are linked.
    await ws.call("practitioner", "PATCH", f"{API}/{model['id']}", {"name": "Other"}, 409)
    await ws.call("practitioner", "DELETE", path)
    assert (await ws.get("practitioner", f"{API}/for-card/{card.id}"))["model"] is None
    assert (await ws.get("practitioner", f"{API}/{model['id']}"))["id"] == model["id"]


async def test_a_hidden_card_is_not_found(modeller):
    ws = modeller
    card = await ws.card("DataModel", "Hidden model")
    await _hide(ws, "DataModel")
    await ws.get("reader", f"{API}/for-card/{card.id}", 404)


async def test_a_table_implements_a_logical_entity_or_a_concept(modeller):
    ws = modeller
    conceptual, logical, physical = [
        await _model(ws, kind) for kind in ("conceptual", "logical", "physical")
    ]
    concept = await _entity(ws, conceptual, "Licence")
    entity = await _entity(ws, logical, "Licence record")
    chained = await _entity(ws, physical, "licence")
    direct = await _entity(ws, physical, "licence_archive")
    await _run(ws, logical["id"], _link(entity, conceptual, concept, "refines"))
    await _run(ws, physical["id"], _link(chained, logical, entity, "implements"))
    await _run(ws, physical["id"], _link(direct, conceptual, concept, "implements"))
    # A logical entity does not implement, and a link never points down.
    await _run(ws, logical["id"], _link(entity, conceptual, concept, "implements"), status=422)
    await _run(ws, logical["id"], _link(entity, physical, chained, "refines"), status=422)

    trace = str(await ws.get("practitioner", f"{API}/{conceptual['id']}/trace"))
    for name in ("Licence record", "'licence'", "licence_archive"):
        assert name in trace

    report = await ws.get("practitioner", "/reports/govorg/data-model-trace")
    assert "licence_archive" in str(report) or report["summary"]["concepts"] == 0
