"""Versioned conformance policies and their per-rule report (fix plan Part 08)."""

from __future__ import annotations

import pytest

from app.models.conformance_policy import ConformancePolicy
from app.models.stakeholder import Stakeholder
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)

FIELDS = [
    {
        "section": "General",
        "fields": [
            {"key": "costCenter", "type": "text"},
            {
                "key": "criticality",
                "type": "single_select",
                "options": [{"key": "high"}, {"key": "low"}],
            },
        ],
    }
]


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="reader",
        label="Reader",
        permissions={"reports.ea_dashboard": True, "inventory.view": True},
    )
    await create_role(db, key="nobody", label="Nobody", permissions={})
    admin = await create_user(db, email="admin@test.com", role="admin")
    reader = await create_user(db, email="reader@test.com", role="reader")
    nobody = await create_user(db, email="nobody@test.com", role="nobody")
    await create_card_type(db, key="Application", label="Application", fields_schema=FIELDS)
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_relation_type(
        db, key="relAppToITC", source_type_key="Application", target_type_key="ITComponent"
    )
    good = await create_card(
        db,
        name="Good",
        description="Has one",
        attributes={"costCenter": "CC1", "criticality": "high"},
    )
    bad = await create_card(db, name="Bad", attributes={"criticality": "bogus"})
    await create_card(db, name="Archived", status="ARCHIVED")
    itc = await create_card(db, card_type="ITComponent", name="Server")
    await create_relation(db, type_key="relAppToITC", source_id=good.id, target_id=itc.id)
    db.add(Stakeholder(card_id=good.id, user_id=admin.id, role="responsible"))
    policy = ConformancePolicy(
        version=1,
        name="Baseline v1",
        status="active",
        rules=[
            {
                "id": "desc",
                "card_type": "Application",
                "kind": "required_field",
                "field": "description",
            },
            {
                "id": "cc",
                "card_type": "Application",
                "kind": "required_field",
                "field": "costCenter",
            },
            {
                "id": "crit",
                "card_type": "Application",
                "kind": "controlled_value",
                "field": "criticality",
            },
            {"id": "own", "card_type": "Application", "kind": "owner"},
            {
                "id": "rel",
                "card_type": "Application",
                "kind": "relation",
                "relation_type": "relAppToITC",
            },
            {"id": "fresh", "card_type": "Application", "kind": "freshness", "max_age_days": 30},
            {
                "id": "nofield",
                "card_type": "Application",
                "kind": "required_field",
                "field": "missing",
            },
            {"id": "notype", "card_type": "Nope", "kind": "owner"},
            {
                "id": "norel",
                "card_type": "Application",
                "kind": "relation",
                "relation_type": "relNope",
            },
        ],
    )
    db.add(policy)
    await db.flush()
    return {
        "admin": admin,
        "reader": reader,
        "nobody": nobody,
        "good": good,
        "bad": bad,
        "policy": policy,
    }


def _rule(report: dict, rid: str) -> dict:
    return next(r for r in report["rules"] if r["id"] == rid)


class TestReport:
    async def test_evaluates_each_rule_separately(self, client, env):
        resp = await client.get("/api/v1/conformance/report", headers=auth_headers(env["reader"]))
        assert resp.status_code == 200
        report = resp.json()
        assert report["policy"]["version"] == 1
        assert report["scope"]["combined_score"] is None
        bad_id = str(env["bad"].id)
        for rid in ("desc", "cc", "crit", "own", "rel"):
            row = _rule(report, rid)
            assert row["status"] == "evaluated", rid
            # Archived cards are out of scope: two ACTIVE applications.
            assert (row["total"], row["passed"], row["failed"]) == (2, 1, 1), rid
            assert row["failing_card_ids"] == [bad_id], rid
        fresh = _rule(report, "fresh")
        assert (fresh["total"], fresh["passed"]) == (2, 2)
        assert _rule(report, "nofield")["reason"] == "field_absent"
        assert _rule(report, "notype")["reason"] == "card_type_absent"
        assert _rule(report, "norel")["reason"] == "relation_type_absent"
        summary = report["summary"]
        assert summary["rules"] == 9
        assert summary["rules_evaluated"] == 6
        assert summary["rules_not_applicable"] == 3
        assert summary["rules_fully_met"] == 1

    async def test_requires_dashboard_permission(self, client, env):
        resp = await client.get("/api/v1/conformance/report", headers=auth_headers(env["nobody"]))
        assert resp.status_code == 403

    async def test_404_without_any_policy(self, client, db, env):
        env["policy"].status = "retired"
        await db.flush()
        resp = await client.get("/api/v1/conformance/report", headers=auth_headers(env["reader"]))
        assert resp.status_code == 404


class TestPolicyVersions:
    async def test_create_draft_then_activate_retires_previous(self, client, env):
        headers = auth_headers(env["admin"])
        resp = await client.post(
            "/api/v1/conformance/policies",
            json={
                "name": "Baseline v2",
                "rules": [{"id": "o", "card_type": "Application", "kind": "owner"}],
            },
            headers=headers,
        )
        assert resp.status_code == 201
        draft = resp.json()
        assert (draft["version"], draft["status"]) == (2, "draft")

        resp = await client.post(
            f"/api/v1/conformance/policies/{draft['id']}/activate", headers=headers
        )
        assert resp.status_code == 200
        assert resp.json()["status"] == "active"

        listed = (await client.get("/api/v1/conformance/policies", headers=headers)).json()
        assert [(p["version"], p["status"]) for p in listed] == [(2, "active"), (1, "retired")]

        again = await client.post(
            f"/api/v1/conformance/policies/{draft['id']}/activate", headers=headers
        )
        assert again.status_code == 409

    @pytest.mark.parametrize(
        "rules",
        [
            [],
            [{"id": "x", "card_type": "Application", "kind": "bogus"}],
            [{"id": "x", "card_type": "Application", "kind": "required_field"}],
            [{"id": "x", "card_type": "Application", "kind": "relation"}],
            [{"id": "x", "card_type": "Application", "kind": "freshness", "max_age_days": 0}],
            [
                {"id": "x", "card_type": "Application", "kind": "owner"},
                {"id": "x", "card_type": "Application", "kind": "owner"},
            ],
        ],
    )
    async def test_rejects_malformed_rules(self, client, env, rules):
        resp = await client.post(
            "/api/v1/conformance/policies",
            json={"name": "Bad", "rules": rules},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_only_metamodel_admins_write(self, client, env):
        headers = auth_headers(env["reader"])
        resp = await client.post(
            "/api/v1/conformance/policies",
            json={"name": "X", "rules": [{"id": "o", "card_type": "A", "kind": "owner"}]},
            headers=headers,
        )
        assert resp.status_code == 403
        resp = await client.post(
            f"/api/v1/conformance/policies/{env['policy'].id}/activate", headers=headers
        )
        assert resp.status_code == 403

    async def test_activate_unknown_is_404(self, client, env):
        resp = await client.post(
            "/api/v1/conformance/policies/00000000-0000-0000-0000-000000000000/activate",
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 404


async def test_report_counts_only_cards_the_reader_may_see(client, db, env):
    await create_role(db, key="blind", label="Blind", permissions={"reports.ea_dashboard": True})
    blind = await create_user(db, email="blind@test.com", role="blind")
    resp = await client.get("/api/v1/conformance/report", headers=auth_headers(blind))
    assert resp.status_code == 200
    assert all(r["total"] == 0 for r in resp.json()["rules"])
