"""One field, one value, any language (GD-50) — [FORK]."""

from __future__ import annotations

import pytest
from sqlalchemy import func, select

from app.models.card import Card
from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user

BASE = "/api/v1/cards"


@pytest.fixture
async def headers(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_card_type(db, key="Application", label="Application")
    return auth_headers(await create_user(db, email="admin@test.com", role="admin"))


@pytest.mark.parametrize("text", ["Payroll", "الرواتب", "نظام Payroll الجديد"])
async def test_a_text_is_stored_found_and_returned_as_written(client, db, headers, text):
    body = {"type": "Application", "name": text, "description": text, "alias": text}
    made = await client.post(BASE, json=body, headers=headers)
    assert made.status_code == 201, made.text
    card = (await client.get(f"{BASE}/{made.json()['id']}", headers=headers)).json()
    assert [card[k] for k in ("name", "description", "alias")] == [text] * 3
    assert "translations" not in card
    found = await client.get(BASE, params={"search": text}, headers=headers)
    assert [c["name"] for c in found.json()["items"]] == [text]


@pytest.mark.parametrize("value", [{"ar": {"name": "الرواتب"}}, {}, None])
async def test_the_old_translation_field_is_refused(client, db, headers, value):
    card = await create_card(db, card_type="Application", name="Kept")
    old = {"name": "New", "translations": value}
    new = {"type": "Application", **old}
    for method, path, body in (
        ("post", BASE, new),
        ("patch", f"{BASE}/{card.id}", old),
        ("post", f"{BASE}/bulk-create", {"cards": [{"row_index": 1, **new}]}),
    ):
        resp = await getattr(client, method)(path, json=body, headers=headers)
        assert resp.status_code == 422, (method, path, resp.text)
        assert "'translations' is no longer supported" in resp.text
    await db.refresh(card)
    assert card.name == "Kept"
    assert await db.scalar(select(func.count()).select_from(Card)) == 1
