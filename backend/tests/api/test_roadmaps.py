"""Integration tests for the /roadmaps endpoints (Transformation Roadmap).

[FORK FEATURE]
"""

from __future__ import annotations

import pytest

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from tests.conftest import (
    auth_headers,
    create_card,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)


@pytest.fixture
async def roadmap_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    return {"admin": admin, "member": member, "viewer": viewer}


class TestRoadmapData:
    async def test_groups_cards_into_lanes_by_relation(self, client, db, roadmap_env):
        admin = roadmap_env["admin"]
        # A capability (lane) and two applications (bars), one linked, one orphan.
        cap = await create_card(db, card_type="BusinessCapability", name="Finance")
        linked = await create_card(
            db, card_type="Application", name="ERP", lifecycle={"active": "2026-01-01"}
        )
        await create_card(
            db, card_type="Application", name="CRM", lifecycle={"active": "2026-02-01"}
        )
        await create_relation_type(
            db,
            key="app_to_cap",
            source_type_key="Application",
            target_type_key="BusinessCapability",
        )
        await create_relation(db, type_key="app_to_cap", source_id=linked.id, target_id=cap.id)
        await db.flush()

        resp = await client.get(
            "/api/v1/roadmaps/data?type=Application&group_by=BusinessCapability",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["lanes"]) == 1
        assert body["lanes"][0]["name"] == "Finance"
        assert [i["name"] for i in body["lanes"][0]["items"]] == ["ERP"]
        # The unlinked application falls into ungrouped.
        assert [i["name"] for i in body["ungrouped"]] == ["CRM"]

    async def test_a_card_in_several_lanes_is_listed_in_each(self, client, db, roadmap_env):
        # Fix plan Part 07: the card used to land in the first lane by name only.
        admin = roadmap_env["admin"]
        finance = await create_card(db, card_type="BusinessCapability", name="Finance")
        sales = await create_card(db, card_type="BusinessCapability", name="Sales")
        erp = await create_card(
            db, card_type="Application", name="ERP", lifecycle={"active": "2026-01-01"}
        )
        crm = await create_card(
            db, card_type="Application", name="CRM", lifecycle={"active": "2026-02-01"}
        )
        await create_relation_type(
            db,
            key="app_to_cap",
            source_type_key="Application",
            target_type_key="BusinessCapability",
        )
        await create_relation_type(
            db,
            key="cap_to_app",
            source_type_key="BusinessCapability",
            target_type_key="Application",
        )
        await create_relation(db, type_key="app_to_cap", source_id=erp.id, target_id=finance.id)
        await create_relation(db, type_key="app_to_cap", source_id=erp.id, target_id=sales.id)
        # A second relation type to the same lane lists the card there once.
        await create_relation(db, type_key="cap_to_app", source_id=finance.id, target_id=erp.id)
        await create_relation(db, type_key="app_to_cap", source_id=crm.id, target_id=sales.id)
        await db.flush()

        body = (
            await client.get(
                "/api/v1/roadmaps/data?type=Application&group_by=BusinessCapability",
                headers=auth_headers(admin),
            )
        ).json()
        lanes = {lane["name"]: [i["name"] for i in lane["items"]] for lane in body["lanes"]}
        assert lanes == {"Finance": ["ERP"], "Sales": ["CRM", "ERP"]}
        erp_rows = [i for lane in body["lanes"] for i in lane["items"] if i["name"] == "ERP"]
        assert all(r["lane_ids"] == [str(finance.id), str(sales.id)] for r in erp_rows)
        crm_row = next(i for i in body["lanes"][1]["items"] if i["name"] == "CRM")
        assert crm_row["lane_ids"] == [str(sales.id)]
        # Totals stay explainable: three rows, two cards, one in several lanes.
        assert body["card_count"] == 2
        assert body["multi_lane_count"] == 1
        assert body["relations"] == "in_effect_today"

    async def test_only_relations_in_effect_today_group_a_card(self, client, db, roadmap_env):
        admin = roadmap_env["admin"]
        old = await create_card(db, card_type="BusinessCapability", name="Old lane")
        nxt = await create_card(db, card_type="BusinessCapability", name="Next lane")
        app = await create_card(
            db, card_type="Application", name="ERP", lifecycle={"active": "2026-01-01"}
        )
        await create_relation_type(
            db,
            key="app_to_cap",
            source_type_key="Application",
            target_type_key="BusinessCapability",
        )
        await create_relation(
            db,
            type_key="app_to_cap",
            source_id=app.id,
            target_id=old.id,
            lifecycle={"active": "2020-01-01", "endOfLife": "2021-01-01"},
        )
        await create_relation(
            db,
            type_key="app_to_cap",
            source_id=app.id,
            target_id=nxt.id,
            lifecycle={"active": "2999-01-01"},
        )
        await db.flush()
        body = (
            await client.get(
                "/api/v1/roadmaps/data?type=Application&group_by=BusinessCapability",
                headers=auth_headers(admin),
            )
        ).json()
        assert body["lanes"] == []
        assert [i["name"] for i in body["ungrouped"]] == ["ERP"]

    async def test_excludes_cards_without_lifecycle(self, client, db, roadmap_env):
        admin = roadmap_env["admin"]
        await create_card(db, card_type="Application", name="NoDates", lifecycle={})
        await db.flush()
        resp = await client.get(
            "/api/v1/roadmaps/data?type=Application&group_by=BusinessCapability",
            headers=auth_headers(admin),
        )
        body = resp.json()
        assert body["lanes"] == []
        assert body["ungrouped"] == []


class TestRoadmapCrud:
    async def test_create_list_and_compute_saved(self, client, db, roadmap_env):
        admin = roadmap_env["admin"]
        await create_card(
            db, card_type="Application", name="App1", lifecycle={"active": "2026-01-01"}
        )
        await db.flush()

        created = await client.post(
            "/api/v1/roadmaps",
            headers=auth_headers(admin),
            json={
                "name": "My roadmap",
                "config": {"type": "Application", "group_by": "Organization"},
            },
        )
        assert created.status_code == 201
        rid = created.json()["id"]

        listed = await client.get("/api/v1/roadmaps", headers=auth_headers(admin))
        assert any(r["id"] == rid for r in listed.json())

        data = await client.get(f"/api/v1/roadmaps/{rid}/data", headers=auth_headers(admin))
        assert data.status_code == 200
        assert data.json()["card_type"] == "Application"
        assert data.json()["roadmap"]["name"] == "My roadmap"

    async def test_milestone_lifecycle(self, client, db, roadmap_env):
        admin = roadmap_env["admin"]
        rid = (
            await client.post(
                "/api/v1/roadmaps",
                headers=auth_headers(admin),
                json={"name": "R", "config": {}},
            )
        ).json()["id"]

        ms = await client.post(
            f"/api/v1/roadmaps/{rid}/milestones",
            headers=auth_headers(admin),
            json={"label": "Go-live", "target_date": "2026-09-01"},
        )
        assert ms.status_code == 201
        mid = ms.json()["id"]

        data = await client.get(f"/api/v1/roadmaps/{rid}/data", headers=auth_headers(admin))
        assert [m["label"] for m in data.json()["milestones"]] == ["Go-live"]

        deleted = await client.delete(
            f"/api/v1/roadmaps/milestones/{mid}", headers=auth_headers(admin)
        )
        assert deleted.status_code == 204

    async def test_viewer_cannot_create(self, client, db, roadmap_env):
        viewer = roadmap_env["viewer"]
        resp = await client.post(
            "/api/v1/roadmaps",
            headers=auth_headers(viewer),
            json={"name": "Nope", "config": {}},
        )
        assert resp.status_code == 403

    async def test_viewer_can_read(self, client, db, roadmap_env):
        viewer = roadmap_env["viewer"]
        resp = await client.get(
            "/api/v1/roadmaps/data?type=Application&group_by=Organization",
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 200
