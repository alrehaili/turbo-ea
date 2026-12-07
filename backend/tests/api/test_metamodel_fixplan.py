"""Relation-type impact propagation (Part 03) and the read-only legacy-asset
reconciliation (Part 02) on the metamodel API."""

from __future__ import annotations

import pytest

from app.core.permissions import VIEWER_PERMISSIONS
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    await create_card_type(db, key="Application", label="Application", category="Application")
    await create_card_type(db, key="ITComponent", label="IT Component", category="Technology")
    await create_relation_type(db, key="relAppToITC")
    return {"admin": admin, "viewer": viewer}


class TestImpactPropagation:
    async def test_patch_sets_and_clears(self, client, env):
        headers = auth_headers(env["admin"])
        resp = await client.patch(
            "/api/v1/metamodel/relation-types/relAppToITC",
            json={"impact_propagation": "target_to_source"},
            headers=headers,
        )
        assert resp.status_code == 200
        assert resp.json()["impact_propagation"] == "target_to_source"
        resp = await client.patch(
            "/api/v1/metamodel/relation-types/relAppToITC",
            json={"impact_propagation": None},
            headers=headers,
        )
        assert resp.status_code == 200
        assert resp.json()["impact_propagation"] is None

    async def test_rejects_unknown_value(self, client, env):
        resp = await client.patch(
            "/api/v1/metamodel/relation-types/relAppToITC",
            json={"impact_propagation": "sideways"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_viewer_cannot_change_it(self, client, env):
        resp = await client.patch(
            "/api/v1/metamodel/relation-types/relAppToITC",
            json={"impact_propagation": "both"},
            headers=auth_headers(env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_create_takes_it(self, client, env):
        resp = await client.post(
            "/api/v1/metamodel/relation-types",
            json={
                "key": "relITCToApp2",
                "label": "Hosts",
                "source_type_key": "ITComponent",
                "target_type_key": "Application",
                "impact_propagation": "source_to_target",
            },
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["impact_propagation"] == "source_to_target"


class TestLegacyReconciliation:
    async def test_lists_hidden_types_with_candidates(self, client, db, env):
        await create_card_type(
            db, key="LegacyApp", label="Legacy App", category="Application", is_hidden=True
        )
        await create_card_type(db, key="Orphan", label="Orphan", category="Nowhere", is_hidden=True)
        await create_card_type(db, key="Empty", label="Empty", is_hidden=True)
        await create_card_type(db, key="Service", label="Service", category="Application")
        legacy = await create_card(db, card_type="LegacyApp", name="Old CRM")
        await create_card(db, card_type="LegacyApp", name="Gone", status="ARCHIVED")
        await create_card(db, card_type="Orphan", name="Lonely")
        target = await create_card(db, name="New CRM")
        await create_relation_type(
            db, key="relLegacy", source_type_key="LegacyApp", target_type_key="Application"
        )
        await create_relation(db, type_key="relLegacy", source_id=legacy.id, target_id=target.id)

        resp = await client.get(
            "/api/v1/metamodel/legacy-reconciliation", headers=auth_headers(env["admin"])
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["read_only"] is True
        rows = {r["type"]: r for r in body["types"]}
        assert set(rows) == {"LegacyApp", "Orphan"}  # "Empty" has no ACTIVE cards
        assert rows["LegacyApp"]["card_count"] == 1
        assert rows["LegacyApp"]["relation_count"] == 1
        assert rows["LegacyApp"]["sample"] == [{"id": str(legacy.id), "name": "Old CRM"}]
        assert rows["LegacyApp"]["candidates"] == ["Application", "Service"]
        assert rows["LegacyApp"]["mapping"] == "ambiguous"
        assert rows["Orphan"]["mapping"] == "unmapped"
        assert body["total_cards"] == 2

    async def test_single_candidate(self, client, db, env):
        await create_card_type(
            db, key="OldServer", label="Old Server", category="Technology", is_hidden=True
        )
        await create_card(db, card_type="OldServer", name="Box")
        resp = await client.get(
            "/api/v1/metamodel/legacy-reconciliation", headers=auth_headers(env["admin"])
        )
        (row,) = resp.json()["types"]
        assert row["candidates"] == ["ITComponent"]
        assert row["mapping"] == "single_candidate"

    async def test_requires_metamodel_admin(self, client, env):
        resp = await client.get(
            "/api/v1/metamodel/legacy-reconciliation", headers=auth_headers(env["viewer"])
        )
        assert resp.status_code == 403
