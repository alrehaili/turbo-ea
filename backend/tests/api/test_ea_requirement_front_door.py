"""Requirement front door (fix plan Part 12): sponsor, expected outcome,
decision route, decision links, raising an ARB review and the journey."""

from __future__ import annotations

from datetime import date

import pytest
from sqlalchemy import select

from app.core.permissions import MEMBER_PERMISSIONS
from app.models.arb_review import ArbReview
from app.models.benefit import Benefit, BenefitLink
from app.models.card_type import CardType
from app.models.roadmap import Roadmap, RoadmapMilestone
from app.services.permission_service import PermissionService
from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="team",
        label="Team",
        permissions={
            **MEMBER_PERMISSIONS,
            "nora.view": True,
            "nora.manage": True,
            "arb.manage": False,
        },
    )
    await create_role(db, key="reader", label="Reader", permissions={"nora.view": True})
    admin = await create_user(db, email="admin@test.com", role="admin", display_name="Ada")
    team = await create_user(db, email="team@test.com", role="team")
    reader = await create_user(db, email="reader@test.com", role="reader")
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="Initiative", label="Initiative")
    app_card = await create_card(db, name="Payments Hub")
    initiative = await create_card(db, card_type="Initiative", name="Cycle 2027")
    await db.flush()
    return {
        "admin": admin,
        "team": team,
        "reader": reader,
        "app": app_card,
        "initiative": initiative,
    }


async def _create(client, env, **extra):
    initiative_id = extra.pop("initiative_id", None)
    body = {"title": "Route payments via the hub", "domain": "applications", **extra}
    resp = await client.post(
        "/api/v1/ea-requirements", json=body, headers=auth_headers(env["admin"])
    )
    assert resp.status_code == 201, resp.text
    if initiative_id is None:
        return resp.json()
    patched = await client.patch(
        f"/api/v1/ea-requirements/{resp.json()['id']}",
        json={"initiative_id": initiative_id},
        headers=auth_headers(env["admin"]),
    )
    assert patched.status_code == 200, patched.text
    return patched.json()


class TestFrontDoorFields:
    async def test_create_and_update_carry_the_new_fields(self, client, env):
        req = await _create(
            client,
            env,
            sponsor_id=str(env["admin"].id),
            expected_outcome="One gateway",
            decision_route="arb",
        )
        assert req["sponsor_id"] == str(env["admin"].id)
        assert req["expected_outcome"] == "One gateway"
        assert req["decision_route"] == "arb"
        resp = await client.patch(
            f"/api/v1/ea-requirements/{req['id']}",
            json={"decision_route": "none"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["decision_route"] == "none"

    @pytest.mark.parametrize(
        "extra",
        [{"decision_route": "vote"}, {"sponsor_id": "00000000-0000-0000-0000-000000000000"}],
    )
    async def test_rejects_bad_values(self, client, env, extra):
        resp = await client.post(
            "/api/v1/ea-requirements",
            json={"title": "X", "domain": "applications", **extra},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400


class TestDecisionLinks:
    async def test_link_is_idempotent_and_sets_route(self, client, db, env):
        req = await _create(client, env)
        review = ArbReview(title="Hub review", created_by=env["admin"].id)
        db.add(review)
        await db.flush()
        headers = auth_headers(env["admin"])
        url = f"/api/v1/ea-requirements/{req['id']}/decisions"
        body = {"decision_kind": "arb", "decision_id": str(review.id)}
        first = await client.post(url, json=body, headers=headers)
        second = await client.post(url, json=body, headers=headers)
        assert first.status_code == second.status_code == 201
        assert first.json()["id"] == second.json()["id"]
        journey = (
            await client.get(f"/api/v1/ea-requirements/{req['id']}/journey", headers=headers)
        ).json()
        assert journey["requirement"]["decision_route"] == "arb"
        assert [d["id"] for d in journey["decisions"]] == [str(review.id)]
        assert journey["next_action"] == "await_decision"

        resp = await client.delete(f"{url}/{first.json()['id']}", headers=headers)
        assert resp.status_code == 204
        resp = await client.delete(f"{url}/{first.json()['id']}", headers=headers)
        assert resp.status_code == 404

    async def test_rejects_unknown_kind_and_decision(self, client, env):
        req = await _create(client, env)
        url = f"/api/v1/ea-requirements/{req['id']}/decisions"
        headers = auth_headers(env["admin"])
        bad_kind = await client.post(
            url,
            json={"decision_kind": "memo", "decision_id": str(env["app"].id)},
            headers=headers,
        )
        assert bad_kind.status_code == 400
        missing = await client.post(
            url,
            json={"decision_kind": "adr", "decision_id": str(env["app"].id)},
            headers=headers,
        )
        assert missing.status_code == 404

    async def test_reader_cannot_link(self, client, env):
        req = await _create(client, env)
        resp = await client.post(
            f"/api/v1/ea-requirements/{req['id']}/decisions",
            json={"decision_kind": "arb", "decision_id": str(env["app"].id)},
            headers=auth_headers(env["reader"]),
        )
        assert resp.status_code == 403


class TestRaiseReview:
    async def test_opens_a_review_from_the_requirement(self, client, db, env):
        req = await _create(
            client,
            env,
            description="Why",
            expected_outcome="What",
            card_ids=[str(env["app"].id)],
        )
        resp = await client.post(
            f"/api/v1/ea-requirements/{req['id']}/raise-review",
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 201
        review = (
            await db.execute(select(ArbReview).where(ArbReview.id == resp.json()["arb_review_id"]))
        ).scalar_one()
        assert review.title == "Route payments via the hub"
        assert review.summary == "Why\n\nWhat"
        assert review.subject_card_id == env["app"].id
        journey = (
            await client.get(
                f"/api/v1/ea-requirements/{req['id']}/journey",
                headers=auth_headers(env["admin"]),
            )
        ).json()
        assert journey["requirement"]["decision_route"] == "arb"
        assert len(journey["decisions"]) == 1

    async def test_needs_arb_manage(self, client, env):
        req = await _create(client, env)
        resp = await client.post(
            f"/api/v1/ea-requirements/{req['id']}/raise-review",
            headers=auth_headers(env["team"]),
        )
        assert resp.status_code == 403


class TestJourney:
    async def test_follows_initiative_milestones_and_benefits(self, client, db, env):
        initiative = env["initiative"]
        req = await _create(
            client,
            env,
            decision_route="none",
            initiative_id=str(initiative.id),
            sponsor_id=str(env["admin"].id),
        )
        roadmap = Roadmap(name="Plan")
        db.add(roadmap)
        await db.flush()
        db.add(
            RoadmapMilestone(
                roadmap_id=roadmap.id,
                label="Go live",
                target_date=date(2027, 3, 1),
                initiative_id=initiative.id,
            )
        )
        benefit = Benefit(
            reference="BEN-1",
            title="Fewer gateways",
            benefit_type="non_financial",
            measurement="qualitative",
        )
        db.add(benefit)
        await db.flush()
        db.add(BenefitLink(benefit_id=benefit.id, card_id=initiative.id, role="initiative"))
        await db.flush()
        headers = auth_headers(env["admin"])
        resp = await client.patch(
            f"/api/v1/ea-requirements/{req['id']}", json={"status": "approved"}, headers=headers
        )
        assert resp.status_code == 200, resp.text

        journey = (
            await client.get(f"/api/v1/ea-requirements/{req['id']}/journey", headers=headers)
        ).json()
        assert journey["requirement"]["sponsor_display_name"] == "Ada"
        assert journey["initiative"]["name"] == "Cycle 2027"
        assert [m["label"] for m in journey["milestones"]] == ["Go live"]
        assert journey["benefits"] == [
            {
                "id": str(benefit.id),
                "title": "Fewer gateways",
                "status": "planned",
                "via": ["initiative"],
            }
        ]
        assert journey["next_action"] == "track_delivery"

    async def test_sections_without_permission_are_withheld(self, client, db, env):
        req = await _create(client, env, initiative_id=str(env["initiative"].id))
        ct = (await db.execute(select(CardType).where(CardType.key == "Initiative"))).scalar_one()
        ct.role_permissions = {"reader": {"inventory.view": False}}
        await db.flush()
        PermissionService.invalidate_type_permission_cache()
        review = ArbReview(title="Hidden review", created_by=env["admin"].id)
        db.add(review)
        await db.flush()
        await client.post(
            f"/api/v1/ea-requirements/{req['id']}/decisions",
            json={"decision_kind": "arb", "decision_id": str(review.id)},
            headers=auth_headers(env["admin"]),
        )
        journey = (
            await client.get(
                f"/api/v1/ea-requirements/{req['id']}/journey",
                headers=auth_headers(env["reader"]),
            )
        ).json()
        assert journey["decisions"] == []
        assert journey["withheld_decisions"] == 1
        assert journey["milestones"] is None
        assert journey["benefits"] is None
        # A View deny on Initiative for the reader: withheld, not absent.
        assert journey["initiative"] is None
        assert journey["initiative_withheld"] is True

    @pytest.mark.parametrize(
        ("fields", "expected"),
        [
            ({}, "set_decision_route"),
            ({"decision_route": "adr"}, "raise_decision"),
            ({"decision_route": "none"}, "approve_requirement"),
        ],
    )
    async def test_next_action(self, client, env, fields, expected):
        req = await _create(client, env, **fields)
        journey = (
            await client.get(
                f"/api/v1/ea-requirements/{req['id']}/journey",
                headers=auth_headers(env["admin"]),
            )
        ).json()
        assert journey["next_action"] == expected

    async def test_journey_requires_nora_view(self, client, db, env):
        req = await _create(client, env)
        await create_role(db, key="none", label="None", permissions={})
        nobody = await create_user(db, email="none@test.com", role="none")
        resp = await client.get(
            f"/api/v1/ea-requirements/{req['id']}/journey", headers=auth_headers(nobody)
        )
        assert resp.status_code == 403
