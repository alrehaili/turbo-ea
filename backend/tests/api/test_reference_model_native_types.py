"""Native NORA technology cards count toward technology reference-model coverage
(fix plan Part 05): the browse overview, the model summary, unmapped inventory
and the NORA reference-model report agree on one base of cards."""

from __future__ import annotations

import pytest

from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user

TRM_FIELD = {"key": "trmCode", "label": "TRM Code", "type": "text"}


def _schema(*fields):
    return [{"section": "NORA Alignment", "fields": list(fields)}]


@pytest.fixture
async def tech(db, client):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    admin = await create_user(db, email="admin@test.com", role="admin")
    # Exact NORA: the generic ITComponent is hidden, Server is native.
    await create_card_type(
        db,
        key="ITComponent",
        label="IT Component",
        built_in=True,
        is_hidden=True,
        fields_schema=_schema(
            {
                "key": "hostingModel",
                "label": "Hosting",
                "type": "single_select",
                "options": [{"key": "onPremise", "label": "On premise"}],
            },
            TRM_FIELD,
        ),
    )
    await create_card_type(db, key="Server", label="Server", fields_schema=_schema(TRM_FIELD))
    await create_card_type(db, key="Datacenter", label="Datacenter")
    await create_card(db, card_type="Server", name="App Server", attributes={"trmCode": "TRM-1"})
    await create_card(db, card_type="Server", name="Odd Server", attributes={"trmCode": "X-9"})
    await create_card(db, card_type="ITComponent", name="Legacy Box")
    await create_card(db, card_type="Datacenter", name="DC One")
    await db.flush()
    resp = await client.post(
        "/api/v1/reference-models",
        json={"domain": "technology", "name": "National TRM"},
        headers=auth_headers(admin),
    )
    model = resp.json()
    await client.post(
        f"/api/v1/reference-models/{model['id']}/items",
        json={"code": "TRM-1", "name": "Compute"},
        headers=auth_headers(admin),
    )
    resp = await client.post(
        f"/api/v1/reference-models/{model['id']}/publish", headers=auth_headers(admin)
    )
    assert resp.status_code == 200, resp.text
    return {"admin": admin, "model": model}


async def test_overview_counts_native_cards(client, db, tech):
    resp = await client.get(
        "/api/v1/reference-models/overview", headers=auth_headers(tech["admin"])
    )
    trm = next(m for m in resp.json()["models"] if m["domain"] == "technology")
    assert "Server" in trm["card_types"] and trm["card_type"] == "ITComponent"
    # Two servers and the legacy component; never the data center.
    assert trm["total_cards"] == 3
    assert trm["mapped_cards"] == 1
    assert trm["unmatched_cards"] == 1
    assert trm["uncoded_cards"] == 1


async def test_summary_and_unmapped_agree(client, db, tech):
    mid = tech["model"]["id"]
    summary = (
        await client.get(
            f"/api/v1/reference-models/{mid}/summary", headers=auth_headers(tech["admin"])
        )
    ).json()
    assert summary["totals"]["total_cards"] == 3
    assert summary["totals"]["mapped_cards"] == 1
    unmapped = (
        await client.get(
            f"/api/v1/reference-models/{mid}/unmapped-inventory",
            headers=auth_headers(tech["admin"]),
        )
    ).json()
    names = sorted(c["name"] for c in unmapped["cards"])
    assert names == ["Legacy Box", "Odd Server"]
    # total = mapped + unmapped
    assert summary["totals"]["total_cards"] == summary["totals"]["mapped_cards"] + len(names)


async def test_nora_report_uses_the_same_base(client, db, tech):
    resp = await client.get("/api/v1/reports/reference-models", headers=auth_headers(tech["admin"]))
    trm = next(m for m in resp.json()["models"] if m["key"] == "trm")
    assert trm["card_type_hidden"] is True
    assert "Server" in trm["card_types"]
    rm = trm["reference_model"]
    assert rm["total_cards"] == 3
    assert (rm["mapped"], rm["unmatched"], rm["uncoded"]) == (1, 1, 1)
    assert rm["illustrative"] is False


async def test_a_published_starter_is_marked_illustrative(client, db, tech):
    from app.services.reference_models import seed_reference_model_starters

    await seed_reference_model_starters(db)
    listed = (
        await client.get(
            "/api/v1/reference-models?domain=business", headers=auth_headers(tech["admin"])
        )
    ).json()["models"]
    starter = next(m for m in listed if m["key"] == "nea_business_preview")
    assert starter["illustrative"] is True
    own = (
        await client.get(
            "/api/v1/reference-models?domain=technology", headers=auth_headers(tech["admin"])
        )
    ).json()["models"]
    assert all(m["illustrative"] is False for m in own)
