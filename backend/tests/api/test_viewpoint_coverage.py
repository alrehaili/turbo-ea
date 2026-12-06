"""GET /viewpoints/coverage (fix plan Part 08).

The View Library read "67/67 ready" from the catalogue's stored status, so an
empty repository looked ready. Coverage is measured from readable cards and
reported next to renderer availability, never folded into it.
"""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.models.card_type import CardType
from app.models.viewpoint_definition import ViewpointDefinition
from app.services.permission_service import PermissionService
from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user


@pytest.fixture
async def catalogue(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="analyst", label="Analyst", permissions={"inventory.view": True})
    await create_role(db, key="nobody", label="Nobody", permissions={})
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="Interface", label="Interface")
    await create_card_type(db, key="ITComponent", label="IT Component", is_hidden=True)
    for i, (code, blocks) in enumerate(
        (
            ("APP-01", ["Application", "Interface"]),
            ("APP-02", ["Application"]),
            ("STR-01", ["Vision", "Mission"]),
            ("TEC-01", ["ITComponent", "Application"]),
        )
    ):
        db.add(
            ViewpointDefinition(
                code=code,
                name_en=code,
                name_ar=code,
                domain="applications",
                level="logical",
                type="list",
                building_blocks=blocks,
                status="available",
                sort_order=i,
            )
        )
    await db.flush()
    return {
        "admin": await create_user(db, email="admin@test.com", role="admin"),
        "analyst": await create_user(db, email="analyst@test.com", role="analyst"),
        "nobody": await create_user(db, email="nobody@test.com", role="nobody"),
    }


async def _coverage(client, user):
    resp = await client.get("/api/v1/viewpoints/coverage", headers=auth_headers(user))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    return body, {v["code"]: v for v in body["viewpoints"]}


async def test_an_empty_repository_is_not_covered(client, db, catalogue):
    body, by_code = await _coverage(client, catalogue["admin"])
    # Every renderer exists; no viewpoint has data.
    assert body["summary"] == {
        "viewpoints": 4,
        "renderer_available": 4,
        "data": {"complete": 0, "partial": 0, "empty": 3, "not_measurable": 1},
        "measurable": 3,
    }
    assert by_code["STR-01"]["data"] == "not_measurable"
    assert [b["excluded"] for b in by_code["STR-01"]["blocks"]] == [
        "not_a_card_type",
        "not_a_card_type",
    ]
    assert by_code["TEC-01"]["blocks"][0] == {
        "key": "ITComponent",
        "cards": None,
        "excluded": "hidden_type",
    }


async def test_counts_active_cards_per_block(client, db, catalogue):
    await create_card(db, card_type="Application", name="ERP")
    await create_card(db, card_type="Application", name="Old", status="ARCHIVED")
    await create_card(db, card_type="ITComponent", name="Server")
    _, by_code = await _coverage(client, catalogue["admin"])
    assert by_code["APP-02"]["data"] == "complete"
    assert by_code["APP-01"]["data"] == "partial"
    assert by_code["APP-01"]["blocks"][0]["cards"] == 1  # the archived card is not counted
    assert by_code["APP-01"]["blocks_with_cards"] == 1
    assert by_code["APP-01"]["blocks_counted"] == 2
    # The hidden ITComponent block stays excluded; Application alone decides.
    assert by_code["TEC-01"]["data"] == "complete"
    await create_card(db, card_type="Interface", name="API")
    body, by_code = await _coverage(client, catalogue["admin"])
    assert by_code["APP-01"]["data"] == "complete"
    assert body["summary"]["data"]["complete"] == 3


async def test_cards_the_reader_cannot_read_are_not_counted(client, db, catalogue):
    await create_card(db, card_type="Application", name="ERP")
    await create_card(db, card_type="Interface", name="API")
    iface = (await db.execute(select(CardType).where(CardType.key == "Interface"))).scalar_one()
    iface.role_permissions = {"analyst": {"inventory.view": False}}
    await db.flush()
    PermissionService.invalidate_type_permission_cache()
    _, by_code = await _coverage(client, catalogue["analyst"])
    assert by_code["APP-01"]["blocks"][1]["cards"] == 0
    assert by_code["APP-01"]["data"] == "partial"
    # A reader with no inventory access sees no counts at all.
    _, by_code = await _coverage(client, catalogue["nobody"])
    assert by_code["APP-02"]["blocks"][0]["cards"] == 0


async def test_requires_sign_in(client, db, catalogue):
    resp = await client.get("/api/v1/viewpoints/coverage")
    assert resp.status_code == 401
