"""Integration tests for NORA plateaus + segment scopes
([FORK] — noraPlan.md WP5.4)."""

from __future__ import annotations

from datetime import date

import pytest

from app.core.permissions import MEMBER_PERMISSIONS
from app.services.nora_landscape import NOT_STARTED, dates_out_of_order, phase_as_of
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
async def landscape_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    await db.flush()
    return {"admin": admin, "member": member}


def test_phase_as_of_pure():
    lc = {"active": "2025-01-01", "phaseOut": "2028-01-01"}
    assert phase_as_of(lc, date(2026, 6, 1)) == "active"
    assert phase_as_of(lc, date(2029, 1, 1)) == "phaseOut"
    assert phase_as_of(None, date(2026, 1, 1)) is None


class TestPhaseAsOf:
    """The plateau resolver's date semantics (fix plan Part 07)."""

    def test_before_go_live_is_not_active(self):
        # Every date still ahead: the card has not started — it used to read
        # as its earliest dated phase, i.e. Active before go-live.
        assert phase_as_of({"active": "2030-01-01"}, date(2026, 1, 1)) == NOT_STARTED
        assert phase_as_of({"plan": "2030-01-01"}, date(2026, 1, 1)) == NOT_STARTED

    def test_boundaries_are_inclusive(self):
        lc = {"plan": "2025-01-01", "active": "2026-01-01", "endOfLife": "2028-01-01"}
        assert phase_as_of(lc, date(2024, 12, 31)) == NOT_STARTED
        assert phase_as_of(lc, date(2025, 1, 1)) == "plan"
        assert phase_as_of(lc, date(2025, 12, 31)) == "plan"
        assert phase_as_of(lc, date(2026, 1, 1)) == "active"
        assert phase_as_of(lc, date(2027, 12, 31)) == "active"
        assert phase_as_of(lc, date(2028, 1, 1)) == "endOfLife"

    def test_missing_and_unreadable_dates_are_unknown(self):
        assert phase_as_of({}, date(2026, 1, 1)) is None
        assert phase_as_of({"active": ""}, date(2026, 1, 1)) is None
        assert phase_as_of({"active": "soon"}, date(2026, 1, 1)) is None
        # An unreadable phase is skipped; the readable one still places the card.
        assert phase_as_of({"plan": "soon", "active": "2025-01-01"}, date(2026, 1, 1)) == "active"

    def test_iso_timestamps_are_read_as_dates(self):
        assert phase_as_of({"active": "2026-01-01T10:00:00"}, date(2026, 1, 1)) == "active"

    def test_inconsistent_sequence_takes_the_most_advanced_arrived_phase(self):
        lc = {"active": "2027-01-01", "endOfLife": "2025-01-01"}
        assert phase_as_of(lc, date(2026, 1, 1)) == "endOfLife"
        assert dates_out_of_order(lc) is True
        assert dates_out_of_order({"active": "2025-01-01", "endOfLife": "2025-01-01"}) is False
        assert dates_out_of_order({"plan": "2024-01-01", "endOfLife": "2030-01-01"}) is False
        assert dates_out_of_order(None) is False


class TestSegments:
    async def test_resolve_hierarchy_and_related(self, client, db, landscape_env):
        admin = landscape_env["admin"]
        await create_card_type(
            db, key="BusinessCapability", label="Capability", category="Business"
        )
        await create_card_type(db, key="Application", label="Application", category="Application")
        await create_relation_type(
            db,
            key="relCapToApp",
            label="is supported by",
            source_type_key="BusinessCapability",
            target_type_key="Application",
        )
        root = await create_card(db, card_type="BusinessCapability", name="Payments")
        child = await create_card(
            db, card_type="BusinessCapability", name="Card Payments", parent_id=root.id
        )
        app = await create_card(db, card_type="Application", name="Payment Gateway")
        await create_relation(db, type_key="relCapToApp", source_id=child.id, target_id=app.id)
        await db.flush()

        seg = (
            await client.post(
                "/api/v1/nora-segments",
                json={"name": "Payments segment", "root_card_id": str(root.id)},
                headers=auth_headers(admin),
            )
        ).json()

        res = (
            await client.get(
                f"/api/v1/nora-segments/{seg['id']}/cards", headers=auth_headers(admin)
            )
        ).json()
        names = {c["name"] for c in res["cards"]}
        assert names == {"Payments", "Card Payments", "Payment Gateway"}
        # Grouped into two EA layers.
        by_cat = {layer["category"]: [c["name"] for c in layer["cards"]] for layer in res["layers"]}
        assert by_cat["Business"] == ["Card Payments", "Payments"]
        assert by_cat["Application"] == ["Payment Gateway"]

    async def test_related_type_narrowing(self, client, db, landscape_env):
        admin = landscape_env["admin"]
        await create_card_type(db, key="BusinessCapability", label="Capability")
        await create_card_type(db, key="Application", label="Application")
        await create_card_type(db, key="DataObject", label="Data Object")
        await create_relation_type(
            db,
            key="relCapToApp",
            label="supported by",
            source_type_key="BusinessCapability",
            target_type_key="Application",
        )
        await create_relation_type(
            db,
            key="relCapToData",
            label="uses",
            source_type_key="BusinessCapability",
            target_type_key="DataObject",
        )
        root = await create_card(db, card_type="BusinessCapability", name="Root")
        app = await create_card(db, card_type="Application", name="App1")
        data = await create_card(db, card_type="DataObject", name="Data1")
        await create_relation(db, type_key="relCapToApp", source_id=root.id, target_id=app.id)
        await create_relation(db, type_key="relCapToData", source_id=root.id, target_id=data.id)
        await db.flush()

        seg = (
            await client.post(
                "/api/v1/nora-segments",
                json={
                    "name": "Apps only",
                    "root_card_id": str(root.id),
                    "related_type_keys": ["Application"],
                },
                headers=auth_headers(admin),
            )
        ).json()
        res = (
            await client.get(
                f"/api/v1/nora-segments/{seg['id']}/cards", headers=auth_headers(admin)
            )
        ).json()
        names = {c["name"] for c in res["cards"]}
        # Root always kept; DataObject filtered out; Application kept.
        assert names == {"Root", "App1"}

    async def test_member_cannot_create(self, client, db, landscape_env):
        r = await client.post(
            "/api/v1/nora-segments",
            json={"name": "X"},
            headers=auth_headers(landscape_env["member"]),
        )
        assert r.status_code == 403


class TestPlateaus:
    async def test_crud_and_landscape(self, client, db, landscape_env):
        admin = landscape_env["admin"]
        await create_card_type(db, key="Application", label="Application")
        await create_card(
            db,
            card_type="Application",
            name="Legacy",
            lifecycle={"active": "2024-01-01", "phaseOut": "2028-01-01"},
        )
        await create_card(
            db,
            card_type="Application",
            name="Future",
            lifecycle={"plan": "2030-01-01"},
        )
        await create_card(
            db,
            card_type="Application",
            name="Go-live later",
            lifecycle={"active": "2027-01-01"},
        )
        await create_card(
            db,
            card_type="Application",
            name="Backwards",
            lifecycle={"active": "2027-01-01", "endOfLife": "2025-01-01"},
        )
        await create_card(db, card_type="Application", name="Undated", lifecycle={})
        await db.flush()

        plateau = (
            await client.post(
                "/api/v1/nora-plateaus",
                json={"name": "2026 Interim", "target_date": "2026-06-01"},
                headers=auth_headers(admin),
            )
        ).json()

        land = (
            await client.get(
                f"/api/v1/nora-plateaus/{plateau['id']}/landscape", headers=auth_headers(admin)
            )
        ).json()
        assert land["total"] == 5
        # Legacy is active as of 2026. Future and Go-live later have not started
        # (every date still ahead) — neither may read as Active or Plan.
        assert land["phases"]["active"] == 1
        assert land["phases"]["plan"] == 0
        assert land["phases"]["not_started"] == 2
        assert land["phases"]["endOfLife"] == 1
        assert land["phases"]["unknown"] == 1
        assert sum(land["phases"].values()) == land["total"]
        assert land["inconsistent_dates"] == 1
        assert land["basis"] == "projected_from_current_dates"

        # List + delete.
        lst = await client.get("/api/v1/nora-plateaus", headers=auth_headers(admin))
        assert len(lst.json()) == 1
        d = await client.delete(
            f"/api/v1/nora-plateaus/{plateau['id']}", headers=auth_headers(admin)
        )
        assert d.status_code == 204

    async def test_member_cannot_create(self, client, db, landscape_env):
        r = await client.post(
            "/api/v1/nora-plateaus",
            json={"name": "X"},
            headers=auth_headers(landscape_env["member"]),
        )
        assert r.status_code == 403
