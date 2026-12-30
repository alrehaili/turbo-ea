"""Integration tests for the NEA alignment / evidence-pack export
([FORK] — noraPlan.md WP5.3)."""

from __future__ import annotations

import pytest

from app.core.permissions import MEMBER_PERMISSIONS
from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user


@pytest.fixture
async def nea_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    await db.flush()
    return {"admin": admin, "member": member}


class TestNeaEvidencePack:
    async def test_generate_download_list_delete(self, client, db, nea_env):
        admin = nea_env["admin"]
        # Seed a capability with a BRM code so coverage is non-trivial.
        await create_card_type(
            db,
            key="BusinessCapability",
            label="Business Capability",
            fields_schema=[
                {
                    "section": "Codes",
                    "fields": [
                        {"key": "brmCode", "label": "BRM code", "type": "text"},
                        {"key": "brmLevel", "label": "BRM level", "type": "text"},
                    ],
                }
            ],
        )
        await create_card(
            db,
            card_type="BusinessCapability",
            name="Citizen Services",
            attributes={"brmCode": "BRM-1", "brmLevel": "businessArea"},
        )
        await create_card(db, card_type="BusinessCapability", name="Unmapped Cap")
        await db.flush()

        # Generate.
        resp = await client.post(
            "/api/v1/nea-evidence-packs", json={"title": "Q3 pack"}, headers=auth_headers(admin)
        )
        assert resp.status_code == 201
        pack = resp.json()
        assert pack["status"] == "ready"
        assert pack["file_size"] > 0
        # 1 of 2 capabilities mapped → 50% BRM coverage.
        assert pack["summary"]["brm_coverage"] == 50.0
        assert pack["summary"]["capabilities"] == 2

        # Download returns a real xlsx.
        dl = await client.get(
            f"/api/v1/nea-evidence-packs/{pack['id']}/download", headers=auth_headers(admin)
        )
        assert dl.status_code == 200
        assert dl.content[:2] == b"PK"  # zip/xlsx magic
        assert len(dl.content) > 100

        # List shows it.
        lst = await client.get("/api/v1/nea-evidence-packs", headers=auth_headers(admin))
        assert any(p["id"] == pack["id"] for p in lst.json())

        # Delete.
        d = await client.delete(
            f"/api/v1/nea-evidence-packs/{pack['id']}", headers=auth_headers(admin)
        )
        assert d.status_code == 204

    async def test_generate_on_empty_landscape_still_ready(self, client, db, nea_env):
        # No cards, no maturity, no standards — must not crash.
        resp = await client.post(
            "/api/v1/nea-evidence-packs", json={}, headers=auth_headers(nea_env["admin"])
        )
        assert resp.status_code == 201
        assert resp.json()["status"] == "ready"
        # Nothing here can record a BRM code: not available, which is not 0.
        assert resp.json()["summary"]["brm_coverage"] is None
        # File writes aren't transactional — delete so no stray file is left on disk.
        await client.delete(
            f"/api/v1/nea-evidence-packs/{resp.json()['id']}",
            headers=auth_headers(nea_env["admin"]),
        )

    async def test_member_can_view_but_not_generate(self, client, db, nea_env):
        member = nea_env["member"]
        # nora.view is granted to member → can list.
        lst = await client.get("/api/v1/nea-evidence-packs", headers=auth_headers(member))
        assert lst.status_code == 200
        # nora.manage is not → cannot generate.
        gen = await client.post("/api/v1/nea-evidence-packs", json={}, headers=auth_headers(member))
        assert gen.status_code == 403


class TestEvidencePackPopulation:
    """Assessment F08: the pack keeps counting hidden card types, and says so."""

    async def test_overview_labels_hidden_type_cards(self, client, db, nea_env):
        from io import BytesIO

        from openpyxl import load_workbook

        await create_card_type(db, key="Application", label="Application")
        await create_card_type(db, key="Platform", label="Platform", is_hidden=True)
        await create_card(db, card_type="Application", name="Visible App")
        await create_card(db, card_type="Platform", name="Hidden Platform")
        await create_card(db, card_type="Platform", name="Old Platform", status="ARCHIVED")
        await db.flush()

        resp = await client.post(
            "/api/v1/nea-evidence-packs", json={}, headers=auth_headers(nea_env["admin"])
        )
        assert resp.status_code == 201
        pack = resp.json()
        summary = pack["summary"]
        # Inclusion policy unchanged: the hidden-type card is still counted.
        assert summary["cards_total"] == 2
        assert summary["cards_hidden_types"] == 1
        assert summary["cards_visible_types"] == 1
        assert summary["state_current"] == 2

        dl = await client.get(
            f"/api/v1/nea-evidence-packs/{pack['id']}/download",
            headers=auth_headers(nea_env["admin"]),
        )
        rows = {
            r[0]: r[1]
            for r in load_workbook(BytesIO(dl.content))["Overview"].iter_rows(values_only=True)
            if r and r[0]
        }
        assert "hidden card types included" in rows["Card population"]
        assert rows["Cards counted (non-archived)"] == 2
        assert rows["  of which in hidden card types"] == 1
        await client.delete(
            f"/api/v1/nea-evidence-packs/{pack['id']}", headers=auth_headers(nea_env["admin"])
        )


class TestFiguresMatchTheApplication:
    """What the pages record and count is what the workbook says."""

    async def _workbook(self, client, admin):
        from io import BytesIO

        from openpyxl import load_workbook

        resp = await client.post("/api/v1/nea-evidence-packs", json={}, headers=auth_headers(admin))
        assert resp.json()["status"] == "ready"
        url = f"/api/v1/nea-evidence-packs/{resp.json()['id']}"
        content = (await client.get(f"{url}/download", headers=auth_headers(admin))).content
        # File writes aren't transactional: leave no stray file behind.
        await client.delete(url, headers=auth_headers(admin))
        return resp.json()["summary"], load_workbook(BytesIO(content))

    async def test_a_card_approval_is_in_the_history(self, client, db, nea_env):
        admin = nea_env["admin"]
        await create_card_type(db, key="Application", label="Application")
        card = await create_card(db, card_type="Application", name="Licensing Portal")
        for action in ("approve", "reject", "reset"):
            done = await client.post(
                f"/api/v1/cards/{card.id}/approval-status",
                params={"action": action},
                headers=auth_headers(admin),
            )
            assert done.status_code == 200

        _, book = await self._workbook(client, admin)
        rows = [r[1:] for r in book["Approval History"].iter_rows(min_row=2, values_only=True)]
        assert {(event, detail, name) for event, _user, detail, name in rows} == {
            ("card.approval_status.approve", "APPROVED", "Licensing Portal"),
            ("card.approval_status.reject", "REJECTED", "Licensing Portal"),
            ("card.approval_status.reset", "DRAFT", "Licensing Portal"),
        }

    async def test_progress_is_the_one_of_the_program_page(self, client, db, nea_env):
        from app.models.nora_program import EaProgramDeliverable

        admin = nea_env["admin"]
        # Without a setting the first methodology is active: two of its own rows,
        # one of the other methodology and one of the practice checklist.
        for stage_no, key, status in (
            (1, "s1_scope", "approved"),
            (2, "s2_vision", "notStarted"),
            (1, "p1_approve_scope", "approved"),
            (-1, "practice_mandates", "notStarted"),
        ):
            db.add(EaProgramDeliverable(stage_no=stage_no, key=key, title=key, status=status))
        await db.flush()

        page = (await client.get("/api/v1/nora-program", headers=auth_headers(admin))).json()
        summary, book = await self._workbook(client, admin)
        assert summary["program_progress"] == page["summary"]["progress"] == 50
        stages = {r[1]: r[0] for r in book["Program Status"].iter_rows(min_row=2, values_only=True)}
        assert stages == {
            "s1_scope": 1,
            "s2_vision": 2,
            "practice_mandates": "Practice checklist",
        }
