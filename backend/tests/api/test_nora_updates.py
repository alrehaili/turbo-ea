"""Previewing and applying the NORA updates over the API."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.models.app_settings import AppSettings
from app.models.audit_log import AuditLogEntry
from app.models.card import Card
from app.models.card_type import CardType
from app.services import nora_updates
from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user

API = "/api/v1/metamodel/nora-updates"


def _schema(update: str, key: str) -> list[dict]:
    if update == "weights":
        shipped = nora_updates.definition()["weights"]["types"][key]
        fields = [{"key": k, "label": k, "type": "text", "weight": w} for k, w in shipped.items()]
        return [{"section": "Details", "fields": fields}]
    sections = nora_updates.definition()["layout"]["types"][key]
    keys = [k.lstrip("~") for _, ks in sections for k in ks]
    fields = [{"key": k, "label": k, "type": "text", "weight": 1} for k in keys]
    return [{"section": "NORA Alignment", "fields": fields}]


@pytest.fixture
async def nora_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions={"inventory.view": True})
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    db.add(AppSettings(id="default", general_settings={"frameworkProfile": "nora"}))
    await create_card_type(
        db,
        key="DataObject",
        label="Data Object",
        fields_schema=_schema("layout", "DataObject"),
    )
    await create_card_type(
        db, key="Storage", label="Storage", fields_schema=_schema("weights", "Storage")
    )
    await db.flush()
    return {"admin": auth_headers(admin), "viewer": auth_headers(viewer)}


async def _preview(client, headers, name: str) -> dict:
    resp = await client.get(API, headers=headers)
    assert resp.status_code == 200, resp.text
    return next(u for u in resp.json() if u["update"] == name)


async def _type(db, key: str) -> CardType:
    query = select(CardType).where(CardType.key == key)
    return (await db.execute(query.execution_options(populate_existing=True))).scalar_one()


async def test_only_an_administrator_of_a_nora_workspace_sees_them(client, db, nora_env):
    assert (await client.get(API, headers=nora_env["viewer"])).status_code == 403
    body = {"digest": "0" * 64}
    denied = await client.post(f"{API}/layout/apply", json=body, headers=nora_env["viewer"])
    assert denied.status_code == 403
    unknown = await client.post(f"{API}/other/apply", json=body, headers=nora_env["admin"])
    assert unknown.status_code == 404
    row = (await db.execute(select(AppSettings))).scalar_one()
    row.general_settings = {"frameworkProfile": "govorg"}
    await db.flush()
    assert (await client.get(API, headers=nora_env["admin"])).status_code == 404


async def test_the_layout_changes_the_type_and_no_card(client, db, nora_env):
    admin = nora_env["admin"]
    values = {"dataClassification": "secret", "isPersonalData": True, "piiFlag": True}
    card = await create_card(db, card_type="DataObject", name="Licence", attributes=values)
    stamp = card.updated_at
    shown = await _preview(client, admin, "layout")
    assert shown["pending"] is True
    data = next(t for t in shown["types"] if t["key"] == "DataObject")
    assert data["hidden_fields"] == ["piiFlag"]
    assert "NORA Alignment" not in data["sections"]

    stale = await client.post(f"{API}/layout/apply", json={"digest": "0" * 64}, headers=admin)
    assert stale.status_code == 409
    done = await client.post(f"{API}/layout/apply", json={"digest": shown["digest"]}, headers=admin)
    assert done.status_code == 200, done.text
    assert done.json()["pending"] is False

    ct = await _type(db, "DataObject")
    assert [s["section"] for s in ct.fields_schema] == data["sections"]
    held = (
        await db.execute(
            select(Card).where(Card.id == card.id).execution_options(populate_existing=True)
        )
    ).scalar_one()
    assert held.attributes == values
    assert held.updated_at == stamp
    entries = (await db.execute(select(AuditLogEntry.action))).scalars().all()
    assert "admin.metamodel.type.updated" in entries

    again = await client.post(
        f"{API}/layout/apply", json={"digest": shown["digest"]}, headers=admin
    )
    assert again.status_code == 409
    # The other update is still offered: they are applied one by one.
    assert (await _preview(client, admin, "weights"))["pending"] is True


async def test_a_value_only_the_duplicate_holds_keeps_it_visible(client, db, nora_env):
    await create_card(db, card_type="DataObject", name="Old", attributes={"piiFlag": True})
    shown = await _preview(client, nora_env["admin"], "layout")
    data = next(t for t in shown["types"] if t["key"] == "DataObject")
    assert data["kept_visible"] == ["piiFlag"]
    assert data["hidden_fields"] == []


async def test_the_weights_give_the_scores_they_previewed(client, db, nora_env):
    admin = nora_env["admin"]
    values = {"capitalCost": "1", "operatingCost": "2"}
    card = await create_card(db, card_type="Storage", name="Array", attributes=values)
    shown = await _preview(client, admin, "weights")
    storage = next(t for t in shown["types"] if t["key"] == "Storage")
    assert {w["new"] for w in storage["weights"]} == {1}
    scores = storage["scores"]
    # Costs alone counted for most of the score.
    assert (scores["cards"], scores["up"], scores["down"]) == (1, 0, 1)

    done = await client.post(
        f"{API}/weights/apply", json={"digest": shown["digest"]}, headers=admin
    )
    assert done.status_code == 200, done.text
    row = await db.execute(select(Card.data_quality).where(Card.id == card.id))
    assert round(row.scalar_one(), 1) == scores["after"]


async def test_section_names_wait_for_the_layout_and_keep_an_own_name(client, db, nora_env):
    admin = nora_env["admin"]
    spec = nora_updates.definition()["layout"]["types"]

    def sections(key: str) -> list[dict]:
        return [
            {
                "section": name,
                "translations": {},
                "fields": [
                    {"key": k.lstrip("~"), "label": k.lstrip("~"), "type": "text", "weight": 1}
                    for k in keys
                ],
            }
            for name, keys in spec[key]
        ]

    own = sections("Interface")
    own[1]["section"] = "How we connect"
    await create_card_type(
        db, key="Application", label="Application", fields_schema=sections("Application")
    )
    await create_card_type(db, key="Interface", label="Interface", fields_schema=own)
    values = {"rto": "4h", "costCapex": 5}
    card = await create_card(db, card_type="Application", name="App", attributes=values)
    stamp, score = card.updated_at, card.data_quality

    # The layout update makes the sections, so it comes first.
    assert (await _preview(client, admin, "names"))["pending"] is False
    early = await client.post(f"{API}/names/apply", json={"digest": "0" * 64}, headers=admin)
    assert early.status_code == 409
    row = (await db.execute(select(AppSettings))).scalar_one()
    row.general_settings = {"frameworkProfile": "nora", "noraUpdates": {"layout": 1}}
    await db.flush()

    shown = await _preview(client, admin, "names")
    found = {t["key"]: t for t in shown["types"]}
    assert set(found) == {"Application", "Interface"}
    assert found["Interface"]["kept_sections"] == ["How we connect"]
    assert found["Interface"]["section_names"] == []

    denied = await client.post(
        f"{API}/names/apply", json={"digest": shown["digest"]}, headers=nora_env["viewer"]
    )
    assert denied.status_code == 403
    done = await client.post(f"{API}/names/apply", json={"digest": shown["digest"]}, headers=admin)
    assert done.status_code == 200, done.text
    assert done.json()["pending"] is False
    app = await _type(db, "Application")
    assert [s["section"] for s in app.fields_schema] == found["Application"]["sections"]
    assert (await _type(db, "Interface")).fields_schema[1]["section"] == "How we connect"
    held = (
        await db.execute(
            select(Card).where(Card.id == card.id).execution_options(populate_existing=True)
        )
    ).scalar_one()
    assert (held.attributes, held.updated_at, held.data_quality) == (values, stamp, score)
    # One entry: the type whose names stayed was not written.
    query = select(AuditLogEntry.target_id).where(
        AuditLogEntry.action == "admin.metamodel.type.updated"
    )
    assert (await db.execute(query)).scalars().all() == ["Application"]
    again = await client.post(f"{API}/names/apply", json={"digest": shown["digest"]}, headers=admin)
    assert again.status_code == 409
