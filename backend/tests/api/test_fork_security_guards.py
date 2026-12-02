"""Regression tests for the fork's security gaps found when CI was re-enabled.

- Five read routes (framework profile, strategy house, governance settings, the
  viewpoint list and a single viewpoint) answered without a login.
- The NORA settings writes, the architecture-standard writes, three NORA
  downloads and the closed registration route wrote nothing to the Security &
  admin log.

DB-backed: skipped locally without PostgreSQL, run in CI.
"""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.core.permissions import VIEWER_PERMISSIONS
from app.models.audit_log import AuditLogEntry
from app.models.standard import Standard
from tests.conftest import auth_headers, create_role, create_user

API = "/api/v1"


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    return {"admin": admin, "h": auth_headers(admin), "viewer_h": auth_headers(viewer)}


async def _rows(db, action: str) -> list[AuditLogEntry]:
    await db.rollback()
    result = await db.execute(
        select(AuditLogEntry)
        .where(AuditLogEntry.action == action)
        .order_by(AuditLogEntry.created_at)
    )
    return list(result.scalars().all())


# ── Reads that used to answer anonymously ─────────────────────────────────

READ_ROUTES = [
    "/settings/framework-profile",
    "/settings/strategy-house",
    "/settings/governance",
    "/viewpoints",
]


@pytest.mark.parametrize("path", READ_ROUTES)
async def test_read_routes_refuse_an_anonymous_caller(client, db, env, path):
    resp = await client.get(f"{API}{path}")
    assert resp.status_code == 401


@pytest.mark.parametrize("path", READ_ROUTES)
async def test_read_routes_still_serve_a_signed_in_viewer(client, db, env, path):
    resp = await client.get(f"{API}{path}", headers=env["viewer_h"])
    assert resp.status_code == 200


async def test_a_single_viewpoint_refuses_an_anonymous_caller(client, db, env):
    resp = await client.get(f"{API}/viewpoints/V-1")
    assert resp.status_code == 401
    signed_in = await client.get(f"{API}/viewpoints/NOPE", headers=env["viewer_h"])
    assert signed_in.status_code == 404


# ── Settings writes ───────────────────────────────────────────────────────


async def test_strategy_house_change_is_audited(client, db, env):
    resp = await client.patch(
        f"{API}/settings/strategy-house", json={"vision": "A digital state"}, headers=env["h"]
    )
    assert resp.status_code == 200
    rows = await _rows(db, "admin.settings.updated")
    assert [r.target_id for r in rows] == ["strategy-house"]
    assert rows[0].details["changes"]["vision"] == {"old": None, "new": "A digital state"}
    assert rows[0].actor_user_id == env["admin"].id


async def test_strategy_house_resave_without_change_records_nothing(client, db, env):
    body = {"vision": "Same", "mission": "Same"}
    await client.patch(f"{API}/settings/strategy-house", json=body, headers=env["h"])
    await client.patch(f"{API}/settings/strategy-house", json=body, headers=env["h"])
    assert len(await _rows(db, "admin.settings.updated")) == 1


async def test_strategy_house_write_is_admin_only(client, db, env):
    resp = await client.patch(
        f"{API}/settings/strategy-house", json={"vision": "x"}, headers=env["viewer_h"]
    )
    assert resp.status_code == 403
    assert await _rows(db, "admin.settings.updated") == []


async def test_governance_change_is_audited_with_flat_values(client, db, env):
    resp = await client.patch(
        f"{API}/settings/governance",
        json={"enabled": True, "type_chains": {"Application": ["admin", "viewer"]}},
        headers=env["h"],
    )
    assert resp.status_code == 200
    rows = await _rows(db, "admin.settings.updated")
    assert [r.target_id for r in rows] == ["governance"]
    changes = rows[0].details["changes"]
    assert changes["governance_mode"]["new"] is True
    assert changes["type_governance_chains"]["new"] == ["Application: admin > viewer"]


async def test_bootstrap_carries_the_rejection_comment_rule(client, db, env):
    """Card detail and the inventory read the rule from bootstrap to ask for a
    comment before a reject is sent; it was never in the payload, so the
    dialogs never asked."""
    before = await client.get(f"{API}/settings/bootstrap")
    assert before.json()["require_rejection_comment"] is False

    resp = await client.patch(
        f"{API}/settings/governance",
        json={"require_rejection_comment": True},
        headers=env["h"],
    )
    assert resp.status_code == 200
    after = await client.get(f"{API}/settings/bootstrap")
    assert after.json()["require_rejection_comment"] is True


async def test_governance_rejects_an_empty_chain_without_recording(client, db, env):
    resp = await client.patch(f"{API}/settings/governance", json={"chain": [" "]}, headers=env["h"])
    assert resp.status_code == 400
    assert await _rows(db, "admin.settings.updated") == []


async def test_framework_profile_switch_is_audited(client, db, env, monkeypatch):
    # The stored profile falls back to SEED_PROFILE; pin it so the switch is a change.
    monkeypatch.setattr("app.config.settings.SEED_PROFILE", "nora")
    resp = await client.patch(
        f"{API}/settings/framework-profile", json={"profile": "togaf"}, headers=env["h"]
    )
    assert resp.status_code == 200
    rows = await _rows(db, "admin.settings.updated")
    assert [r.target_id for r in rows] == ["framework-profile"]
    assert rows[0].details["changes"]["framework_profile"] == {"old": "nora", "new": "togaf"}


# ── Architecture standards ───────────────────────────────────────────────


async def test_standard_lifecycle_is_audited(client, db, env):
    created = await client.post(
        f"{API}/metamodel/standards", json={"title": "Use TLS 1.3"}, headers=env["h"]
    )
    assert created.status_code == 201
    sid = created.json()["id"]

    updated = await client.patch(
        f"{API}/metamodel/standards/{sid}", json={"title": "Use TLS 1.3+"}, headers=env["h"]
    )
    assert updated.status_code == 200
    deleted = await client.delete(f"{API}/metamodel/standards/{sid}", headers=env["h"])
    assert deleted.status_code == 204

    # `_rows` rolls back first, which expires what an earlier call returned,
    # so each set of rows is read before the next query.
    created_rows = await _rows(db, "admin.metamodel.standard.created")
    assert [r.target_label for r in created_rows] == ["Use TLS 1.3"]
    updated_rows = await _rows(db, "admin.metamodel.standard.updated")
    assert updated_rows[0].details["changes"]["title"] == {
        "old": "Use TLS 1.3",
        "new": "Use TLS 1.3+",
    }
    deleted_rows = await _rows(db, "admin.metamodel.standard.deleted")
    assert [r.target_id for r in deleted_rows] == [sid]
    assert (await db.execute(select(Standard))).scalars().all() == []


async def test_standard_update_with_nothing_changed_records_nothing(client, db, env):
    sid = (
        await client.post(f"{API}/metamodel/standards", json={"title": "Same"}, headers=env["h"])
    ).json()["id"]
    await client.patch(f"{API}/metamodel/standards/{sid}", json={"title": "Same"}, headers=env["h"])
    assert await _rows(db, "admin.metamodel.standard.updated") == []


async def test_deleting_a_missing_standard_is_404(client, db, env):
    resp = await client.delete(
        f"{API}/metamodel/standards/00000000-0000-0000-0000-000000000000", headers=env["h"]
    )
    assert resp.status_code == 404
    assert await _rows(db, "admin.metamodel.standard.deleted") == []


async def test_standard_writes_are_admin_only(client, db, env):
    resp = await client.post(
        f"{API}/metamodel/standards", json={"title": "x"}, headers=env["viewer_h"]
    )
    assert resp.status_code == 403
    assert await _rows(db, "admin.metamodel.standard.created") == []


# ── Downloads and registration ───────────────────────────────────────────


async def test_nora_template_export_is_audited(client, db, env):
    resp = await client.get(
        f"{API}/migration/export/nora-template?domain=business", headers=env["h"]
    )
    assert resp.status_code == 200
    rows = await _rows(db, "access.export.nora_template")
    assert len(rows) == 1
    assert rows[0].category == "access"
    assert rows[0].details["context"]["domain"] == "business"
    assert rows[0].details["context"]["size_bytes"] == len(resp.content)


async def test_nora_template_export_rejects_an_unknown_domain(client, db, env):
    resp = await client.get(f"{API}/migration/export/nora-template?domain=nope", headers=env["h"])
    assert resp.status_code == 400
    assert await _rows(db, "access.export.nora_template") == []


async def test_nora_template_export_is_admin_only(client, db, env):
    resp = await client.get(
        f"{API}/migration/export/nora-template?domain=business", headers=env["viewer_h"]
    )
    assert resp.status_code == 403


async def test_a_registration_attempt_is_refused_and_recorded(client, db, env):
    resp = await client.post(
        f"{API}/auth/register",
        json={"email": "new@test.com", "display_name": "New", "password": "Str0ngPassword"},
    )
    assert resp.status_code == 403
    rows = await _rows(db, "auth.register.failed")
    assert len(rows) == 1
    assert rows[0].outcome == "failure"
    assert rows[0].subject_email == "new@test.com"
    assert rows[0].details == {"reason": "registration_disabled"}
