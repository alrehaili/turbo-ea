"""Integration tests for the EA maturity self-assessment API
([FORK] — noraPlan.md WP5.2)."""

from __future__ import annotations

import pytest

from app.core.permissions import MEMBER_PERMISSIONS
from app.services.maturity import DEFAULT_MATURITY_DIMENSIONS, seed_maturity_dimensions
from tests.conftest import auth_headers, create_role, create_user


@pytest.fixture
async def maturity_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(
        db,
        key="ea_working_team",
        label="EA Working Team",
        permissions={
            **MEMBER_PERMISSIONS,
            "maturity.view": True,
            "maturity.manage": True,
            "grc.manage": True,
        },
    )
    admin = await create_user(db, email="admin@test.com", role="admin")
    worker = await create_user(db, email="worker@test.com", role="ea_working_team")
    await seed_maturity_dimensions(db)
    await db.flush()
    return {"admin": admin, "worker": worker}


async def _create(client, user, title="Baseline"):
    resp = await client.post(
        "/api/v1/maturity/assessments", json={"title": title}, headers=auth_headers(user)
    )
    assert resp.status_code == 201
    return resp.json()


async def _score_all(client, user, a, level=3):
    for s in a["scores"]:
        r = await client.patch(
            f"/api/v1/maturity/assessments/{a['id']}/scores/{s['id']}",
            json={"level": level, "target_level": 4},
            headers=auth_headers(user),
        )
        assert r.status_code == 200


async def _move(client, user, aid, status, reason=None):
    body = {"status": status}
    if reason is not None:
        body["reason"] = reason
    return await client.patch(
        f"/api/v1/maturity/assessments/{aid}", json=body, headers=auth_headers(user)
    )


async def _complete_and_submit(client, user):
    a = await _create(client, user)
    await _score_all(client, user, a)
    r = await _move(client, user, a["id"], "submitted")
    assert r.status_code == 200
    return a["id"]


class TestMaturityDimensions:
    async def test_seed_and_list(self, client, db, maturity_env):
        resp = await client.get(
            "/api/v1/maturity/dimensions", headers=auth_headers(maturity_env["worker"])
        )
        assert resp.status_code == 200
        assert len(resp.json()) == len(DEFAULT_MATURITY_DIMENSIONS)

    async def test_seed_idempotent(self, db, maturity_env):
        assert await seed_maturity_dimensions(db) == 0

    async def test_custom_dimension_lifecycle(self, client, db, maturity_env):
        worker = maturity_env["worker"]
        resp = await client.post(
            "/api/v1/maturity/dimensions",
            json={"name": "Cloud Adoption", "weight": 2},
            headers=auth_headers(worker),
        )
        assert resp.status_code == 201
        did = resp.json()["id"]
        assert resp.json()["built_in"] is False

        resp = await client.delete(
            f"/api/v1/maturity/dimensions/{did}", headers=auth_headers(worker)
        )
        assert resp.status_code == 204

    async def test_builtin_cannot_be_deleted(self, client, db, maturity_env):
        worker = maturity_env["worker"]
        dims = (
            await client.get("/api/v1/maturity/dimensions", headers=auth_headers(worker))
        ).json()
        resp = await client.delete(
            f"/api/v1/maturity/dimensions/{dims[0]['id']}", headers=auth_headers(worker)
        )
        assert resp.status_code == 400


class TestMaturityAssessments:
    async def test_create_seeds_scores_per_dimension(self, client, db, maturity_env):
        resp = await client.post(
            "/api/v1/maturity/assessments",
            json={"title": "2026 Baseline"},
            headers=auth_headers(maturity_env["worker"]),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["status"] == "draft"
        assert len(body["scores"]) == len(DEFAULT_MATURITY_DIMENSIONS)
        assert all(s["level"] == 0 for s in body["scores"])

    async def test_score_update_and_submit_computes_overall(self, client, db, maturity_env):
        worker = maturity_env["worker"]
        a = (
            await client.post(
                "/api/v1/maturity/assessments",
                json={"title": "Baseline"},
                headers=auth_headers(worker),
            )
        ).json()
        aid = a["id"]
        # Score two dimensions.
        for score, level in zip(a["scores"][:2], (4, 2)):
            r = await client.patch(
                f"/api/v1/maturity/assessments/{aid}/scores/{score['id']}",
                json={"level": level, "target_level": 5},
                headers=auth_headers(worker),
            )
            assert r.status_code == 200

        r = await client.patch(
            f"/api/v1/maturity/assessments/{aid}",
            json={"status": "submitted"},
            headers=auth_headers(worker),
        )
        assert r.status_code == 200
        # (4 + 2) / (5 * 2) * 100 = 60.0 — unscored rows ignored.
        assert r.json()["overall_score"] == 60.0

    async def test_approval_requires_governance(self, client, db, maturity_env):
        worker, admin = maturity_env["worker"], maturity_env["admin"]
        aid = await _complete_and_submit(client, worker)
        # Worker manages but lacks governance.approve_step.
        r = await client.patch(
            f"/api/v1/maturity/assessments/{aid}",
            json={"status": "approved"},
            headers=auth_headers(worker),
        )
        assert r.status_code == 403
        assert r.json()["detail"]["code"] == "approval_forbidden"
        # Admin wildcard approves someone else's submitted assessment.
        r = await client.patch(
            f"/api/v1/maturity/assessments/{aid}",
            json={"status": "approved"},
            headers=auth_headers(admin),
        )
        assert r.status_code == 200
        assert r.json()["approved_by"] == str(admin.id)
        assert r.json()["coverage"]["complete"] is True

    async def test_promote_score_to_opportunity(self, client, db, maturity_env):
        worker = maturity_env["worker"]
        a = (
            await client.post(
                "/api/v1/maturity/assessments",
                json={"title": "Baseline"},
                headers=auth_headers(worker),
            )
        ).json()
        score = a["scores"][0]
        await client.patch(
            f"/api/v1/maturity/assessments/{a['id']}/scores/{score['id']}",
            json={"level": 1, "target_level": 4},
            headers=auth_headers(worker),
        )
        r = await client.post(
            f"/api/v1/maturity/assessments/{a['id']}/scores/{score['id']}/promote-opportunity",
            json={"domain": "BA", "priority": "high"},
            headers=auth_headers(worker),
        )
        assert r.status_code == 201
        assert r.json()["source"] == "maturity"

        # It shows up in the opportunity registry.
        opps = (
            await client.get("/api/v1/improvement-opportunities", headers=auth_headers(worker))
        ).json()
        assert any(o["source"] == "maturity" for o in opps)

    async def test_member_without_manage_cannot_create(self, client, db, maturity_env):
        member = await create_user(db, email="m2@test.com", role="member")
        await db.flush()
        r = await client.post(
            "/api/v1/maturity/assessments",
            json={"title": "X"},
            headers=auth_headers(member),
        )
        assert r.status_code == 403


class TestMaturityOverview:
    async def test_overview_radar_and_trend(self, client, db, maturity_env):
        worker = maturity_env["worker"]
        a = (
            await client.post(
                "/api/v1/maturity/assessments",
                json={"title": "Baseline", "assessment_date": "2026-01-01"},
                headers=auth_headers(worker),
            )
        ).json()
        for score, level in zip(a["scores"][:3], (3, 4, 2)):
            await client.patch(
                f"/api/v1/maturity/assessments/{a['id']}/scores/{score['id']}",
                json={"level": level, "target_level": 5},
                headers=auth_headers(worker),
            )
        await client.patch(
            f"/api/v1/maturity/assessments/{a['id']}",
            json={"status": "submitted"},
            headers=auth_headers(worker),
        )

        resp = await client.get("/api/v1/maturity/overview", headers=auth_headers(worker))
        assert resp.status_code == 200
        data = resp.json()
        assert data["summary"]["assessments"] == 1
        assert len(data["radar"]) == len(DEFAULT_MATURITY_DIMENSIONS)
        assert len(data["trend"]) == 1
        assert data["trend"][0]["overall_score"] is not None
        # Three dimensions scored below their target of 5.
        assert data["summary"]["below_target"] == 3


class TestAutomatedSuggestions:
    """[FORK] Automated maturity assessment — advisory suggestions + evidence."""

    async def test_create_prefills_suggestions_and_evidence(self, client, db, maturity_env):
        resp = await client.post(
            "/api/v1/maturity/assessments",
            json={"title": "Auto Baseline"},
            headers=auth_headers(maturity_env["worker"]),
        )
        assert resp.status_code == 201
        for s in resp.json()["scores"]:
            # Advisory: the confirmed level stays unassessed.
            assert s["level"] == 0
            assert "suggested_level" in s and "evidence" in s
            assert 0 <= s["suggested_level"] <= 5

    async def test_indicators_endpoint_covers_builtin_dimensions(self, client, db, maturity_env):
        resp = await client.get(
            "/api/v1/maturity/indicators", headers=auth_headers(maturity_env["worker"])
        )
        assert resp.status_code == 200
        body = resp.json()
        for key, _, _ in DEFAULT_MATURITY_DIMENSIONS:
            assert key in body
            assert "indicators" in body[key] and "suggested_level" in body[key]

    async def test_refresh_suggestions_draft_only(self, client, db, maturity_env):
        worker = maturity_env["worker"]
        a = (
            await client.post(
                "/api/v1/maturity/assessments",
                json={"title": "Refresh"},
                headers=auth_headers(worker),
            )
        ).json()
        aid = a["id"]

        # Confirm one level, then refresh — the confirmed level must survive.
        sid = a["scores"][0]["id"]
        r = await client.patch(
            f"/api/v1/maturity/assessments/{aid}/scores/{sid}",
            json={"level": 3},
            headers=auth_headers(worker),
        )
        assert r.status_code == 200

        r = await client.post(
            f"/api/v1/maturity/assessments/{aid}/refresh-suggestions",
            headers=auth_headers(worker),
        )
        assert r.status_code == 200
        refreshed = {s["id"]: s for s in r.json()["scores"]}
        assert refreshed[sid]["level"] == 3

        # Not allowed once submitted.
        r = await client.patch(
            f"/api/v1/maturity/assessments/{aid}",
            json={"status": "submitted"},
            headers=auth_headers(worker),
        )
        assert r.status_code == 200
        r = await client.post(
            f"/api/v1/maturity/assessments/{aid}/refresh-suggestions",
            headers=auth_headers(worker),
        )
        assert r.status_code == 400


class TestMaturityLifecycle:
    """Fix plan Part 04: approval integrity, transitions, coverage, history."""

    async def test_draft_cannot_jump_to_approved(self, client, db, maturity_env):
        a = await _create(client, maturity_env["worker"])
        await _score_all(client, maturity_env["worker"], a)
        r = await _move(client, maturity_env["admin"], a["id"], "approved")
        assert r.status_code == 409
        assert r.json()["detail"]["code"] == "invalid_transition"

    async def test_incomplete_assessment_cannot_be_approved(self, client, db, maturity_env):
        worker, admin = maturity_env["worker"], maturity_env["admin"]
        a = await _create(client, worker)
        first = a["scores"][0]
        await client.patch(
            f"/api/v1/maturity/assessments/{a['id']}/scores/{first['id']}",
            json={"level": 4},
            headers=auth_headers(worker),
        )
        r = await _move(client, worker, a["id"], "submitted")
        assert r.status_code == 200
        body = r.json()
        # A partial submission keeps a score but says how partial it is.
        assert body["overall_score"] == 80.0
        assert body["coverage"] == {
            "assessed": 1,
            "total": len(DEFAULT_MATURITY_DIMENSIONS),
            "assessed_weight": 1,
            "total_weight": len(DEFAULT_MATURITY_DIMENSIONS),
            "complete": False,
        }
        r = await _move(client, admin, a["id"], "approved")
        assert r.status_code == 409
        assert r.json()["detail"]["code"] == "incomplete_assessment"

    async def test_creator_cannot_approve_own_assessment(self, client, db, maturity_env):
        admin = maturity_env["admin"]
        aid = await _complete_and_submit(client, admin)
        r = await _move(client, admin, aid, "approved")
        assert r.status_code == 403
        assert r.json()["detail"]["code"] == "self_approval"

    async def test_scores_and_content_locked_after_submission(self, client, db, maturity_env):
        worker, admin = maturity_env["worker"], maturity_env["admin"]
        aid = await _complete_and_submit(client, worker)
        detail = (
            await client.get(f"/api/v1/maturity/assessments/{aid}", headers=auth_headers(worker))
        ).json()
        score_id = detail["scores"][0]["id"]
        r = await client.patch(
            f"/api/v1/maturity/assessments/{aid}/scores/{score_id}",
            json={"level": 5},
            headers=auth_headers(worker),
        )
        assert r.status_code == 409
        assert r.json()["detail"]["code"] == "assessment_locked"

        assert (await _move(client, admin, aid, "approved")).status_code == 200
        approved_score = (
            await client.get(f"/api/v1/maturity/assessments/{aid}", headers=auth_headers(admin))
        ).json()["overall_score"]
        for body in ({"title": "Edited"}, {"notes": "x"}):
            r = await client.patch(
                f"/api/v1/maturity/assessments/{aid}", json=body, headers=auth_headers(admin)
            )
            assert r.status_code == 409
        r = await client.patch(
            f"/api/v1/maturity/assessments/{aid}/scores/{score_id}",
            json={"level": 1},
            headers=auth_headers(admin),
        )
        assert r.status_code == 409
        after = (
            await client.get(f"/api/v1/maturity/assessments/{aid}", headers=auth_headers(admin))
        ).json()
        assert after["status"] == "approved"
        assert after["overall_score"] == approved_score
        assert after["scores"][0]["level"] == 3

    async def test_reopen_needs_reason_revokes_approval_and_keeps_history(
        self, client, db, maturity_env
    ):
        worker, admin = maturity_env["worker"], maturity_env["admin"]
        aid = await _complete_and_submit(client, worker)
        assert (await _move(client, admin, aid, "approved")).status_code == 200

        r = await _move(client, worker, aid, "draft")
        assert r.status_code == 422
        assert r.json()["detail"]["code"] == "reopen_reason_required"
        r = await _move(client, worker, aid, "draft", reason="too short")
        assert r.status_code == 422

        r = await _move(client, worker, aid, "draft", reason="Evidence for domain 3 was wrong")
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "draft"
        assert body["approved_by"] is None
        assert body["approved_at"] is None

        hist = (
            await client.get(
                f"/api/v1/maturity/assessments/{aid}/history", headers=auth_headers(worker)
            )
        ).json()
        assert hist["recorded"] is True
        moves = [(t["from_status"], t["to_status"]) for t in hist["transitions"]]
        assert moves == [("draft", "submitted"), ("submitted", "approved"), ("approved", "draft")]
        approval = hist["transitions"][1]
        assert approval["actor"]["id"] == str(admin.id)
        assert hist["transitions"][2]["reason"] == "Evidence for domain 3 was wrong"

        # Now editable again, and must be re-approved after resubmission.
        detail = (
            await client.get(f"/api/v1/maturity/assessments/{aid}", headers=auth_headers(worker))
        ).json()
        r = await client.patch(
            f"/api/v1/maturity/assessments/{aid}/scores/{detail['scores'][0]['id']}",
            json={"level": 5},
            headers=auth_headers(worker),
        )
        assert r.status_code == 200

    async def test_submitted_can_be_returned_to_draft_without_reason(
        self, client, db, maturity_env
    ):
        worker = maturity_env["worker"]
        aid = await _complete_and_submit(client, worker)
        r = await _move(client, worker, aid, "draft")
        assert r.status_code == 200
        assert r.json()["status"] == "draft"

    async def test_approved_assessment_cannot_be_deleted(self, client, db, maturity_env):
        worker, admin = maturity_env["worker"], maturity_env["admin"]
        aid = await _complete_and_submit(client, worker)
        assert (await _move(client, admin, aid, "approved")).status_code == 200
        r = await client.delete(f"/api/v1/maturity/assessments/{aid}", headers=auth_headers(worker))
        assert r.status_code == 409
        assert r.json()["detail"]["code"] == "assessment_approved"

    async def test_history_requires_maturity_view(self, client, db, maturity_env):
        aid = await _complete_and_submit(client, maturity_env["worker"])
        await create_role(db, key="outsider", label="Outsider", permissions={})
        outsider = await create_user(db, email="outsider@test.com", role="outsider")
        await db.flush()
        r = await client.get(
            f"/api/v1/maturity/assessments/{aid}/history", headers=auth_headers(outsider)
        )
        assert r.status_code == 403

    async def test_overview_trend_carries_coverage(self, client, db, maturity_env):
        worker = maturity_env["worker"]
        await _complete_and_submit(client, worker)
        data = (await client.get("/api/v1/maturity/overview", headers=auth_headers(worker))).json()
        assert data["trend"][0]["coverage"]["complete"] is True
        assert data["summary"]["coverage"]["assessed"] == len(DEFAULT_MATURITY_DIMENSIONS)
