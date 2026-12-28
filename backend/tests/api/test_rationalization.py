"""Integration tests for the /rationalization endpoints.

Application Rationalization Assessments — TIME-framework portfolio decisions.

[FORK FEATURE]
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.benefit import Benefit
from app.models.event import Event
from app.models.rationalization import AssessmentDecision
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_user,
)


@pytest.fixture
async def rat_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_card_type(
        db,
        key="Application",
        label="Application",
        fields_schema=[
            {
                "section": "Portfolio",
                "fields": [
                    {
                        "key": "timeModel",
                        "label": "TIME model",
                        "type": "single_select",
                        "options": [
                            {"key": key, "label": key.title()}
                            for key in ("tolerate", "invest", "migrate", "eliminate")
                        ],
                    },
                    {"key": "costTotalAnnual", "label": "Annual cost", "type": "cost"},
                ],
            }
        ],
    )
    await create_card_type(db, key="Initiative", label="Initiative")
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    app = await create_card(
        db,
        card_type="Application",
        name="Legacy CRM",
        user_id=admin.id,
        attributes={"costTotalAnnual": 90000},
    )
    successor = await create_card(db, card_type="Application", name="New CRM", user_id=admin.id)
    await db.flush()
    return {
        "admin": admin,
        "member": member,
        "viewer": viewer,
        "app": app,
        "successor": successor,
    }


async def _create_assessment(client, user, **kwargs):
    payload = {"name": "Q3 Rationalization", **kwargs}
    resp = await client.post(
        "/api/v1/rationalization/assessments", json=payload, headers=auth_headers(user)
    )
    return resp


class TestAssessmentCrud:
    async def test_create_and_get_assessment(self, client, db, rat_env):
        admin = rat_env["admin"]
        resp = await _create_assessment(client, admin, target_savings=500000)
        assert resp.status_code == 201
        cid = resp.json()["id"]

        resp = await client.get(
            f"/api/v1/rationalization/assessments/{cid}", headers=auth_headers(admin)
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["name"] == "Q3 Rationalization"
        assert data["summary"]["target_savings"] == 500000
        assert data["decisions"] == []

    async def test_list_assessments_rollup(self, client, db, rat_env):
        admin = rat_env["admin"]
        cid = (await _create_assessment(client, admin)).json()["id"]
        await client.post(
            f"/api/v1/rationalization/assessments/{cid}/decisions",
            json={
                "card_id": str(rat_env["app"].id),
                "time_decision": "eliminate",
                "planned_savings": 120000,
            },
            headers=auth_headers(admin),
        )
        resp = await client.get("/api/v1/rationalization/assessments", headers=auth_headers(admin))
        assert resp.status_code == 200
        row = next(c for c in resp.json() if c["id"] == cid)
        assert row["decision_count"] == 1
        assert row["planned_savings_total"] == 120000

    async def test_viewer_cannot_create(self, client, db, rat_env):
        resp = await _create_assessment(client, rat_env["viewer"])
        assert resp.status_code == 403

    async def test_viewer_can_view(self, client, db, rat_env):
        cid = (await _create_assessment(client, rat_env["admin"])).json()["id"]
        resp = await client.get(
            f"/api/v1/rationalization/assessments/{cid}", headers=auth_headers(rat_env["viewer"])
        )
        assert resp.status_code == 200

    async def test_invalid_status_rejected(self, client, db, rat_env):
        resp = await _create_assessment(client, rat_env["admin"], status="bogus")
        assert resp.status_code == 400


class TestDecisions:
    async def test_decision_lifecycle_and_summary(self, client, db, rat_env):
        admin = rat_env["admin"]
        cid = (await _create_assessment(client, admin)).json()["id"]

        resp = await client.post(
            f"/api/v1/rationalization/assessments/{cid}/decisions",
            json={
                "card_id": str(rat_env["app"].id),
                "time_decision": "migrate",
                "successor_id": str(rat_env["successor"].id),
                "planned_savings": 60000,
                "progress": 25,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        decision = resp.json()
        assert decision["card"]["name"] == "Legacy CRM"
        assert decision["successor"]["name"] == "New CRM"
        # Entered once, on the card.
        assert decision["annual_cost"] == 90000
        did = decision["id"]

        # Update the decision.
        resp = await client.patch(
            f"/api/v1/rationalization/decisions/{did}",
            json={"time_decision": "eliminate", "progress": 100},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["time_decision"] == "eliminate"

        # Assessment summary reflects the decision mix.
        resp = await client.get(
            f"/api/v1/rationalization/assessments/{cid}", headers=auth_headers(admin)
        )
        summary = resp.json()["summary"]
        assert summary["decision_count"] == 1
        assert summary["by_decision"]["eliminate"] == 1
        assert summary["planned_savings_total"] == 60000

        # Delete it.
        resp = await client.delete(
            f"/api/v1/rationalization/decisions/{did}", headers=auth_headers(admin)
        )
        assert resp.status_code == 204

    async def test_invalid_time_decision_rejected(self, client, db, rat_env):
        admin = rat_env["admin"]
        cid = (await _create_assessment(client, admin)).json()["id"]
        resp = await client.post(
            f"/api/v1/rationalization/assessments/{cid}/decisions",
            json={"card_id": str(rat_env["app"].id), "time_decision": "nuke"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400

    async def test_decision_on_missing_assessment_404(self, client, db, rat_env):
        resp = await client.post(
            "/api/v1/rationalization/assessments/00000000-0000-0000-0000-000000000000/decisions",
            json={"card_id": str(rat_env["app"].id)},
            headers=auth_headers(rat_env["admin"]),
        )
        assert resp.status_code == 404


BASE = "/api/v1/rationalization"


async def _call(client, user, method, path, body=None, status=200):
    resp = await client.request(method, f"{BASE}{path}", json=body, headers=auth_headers(user))
    assert resp.status_code == status, resp.text
    return resp.json() if resp.content else None


async def _assessment(client, user, **kwargs) -> str:
    body = {"name": "Review", "status": "active", **kwargs}
    return (await _call(client, user, "POST", "/assessments", body, 201))["id"]


async def _decide(client, user, aid, card, status=201, **kwargs):
    body = {"card_id": str(card.id), **kwargs}
    return await _call(client, user, "POST", f"/assessments/{aid}/decisions", body, status)


class TestWhatIsRefused:
    async def test_an_application_is_listed_once(self, client, db, rat_env):
        admin, app = rat_env["admin"], rat_env["app"]
        aid = await _assessment(client, admin)
        await _decide(client, admin, aid, app, planned_savings=10)
        refused = await _decide(client, admin, aid, app, 409, planned_savings=10)
        assert refused["detail"]["code"] == "already_listed"
        # Another assessment may review it again.
        await _decide(client, admin, await _assessment(client, admin), app)
        found = await _call(client, admin, "GET", f"/assessments/{aid}")
        assert found["summary"]["planned_savings_total"] == 10

    async def test_each_place_takes_its_own_kind_of_card(self, client, db, rat_env):
        admin, app = rat_env["admin"], rat_env["app"]
        initiative = await create_card(db, card_type="Initiative", name="Retire CRM")
        archived = await create_card(db, card_type="Application", name="Gone", status="ARCHIVED")
        await db.commit()
        aid = await _assessment(client, admin)

        async def code(card, **kwargs):
            return (await _decide(client, admin, aid, card, 422, **kwargs))["detail"]["code"]

        assert await code(initiative) == "not_an_application"
        assert await code(archived) == "card_archived"
        assert await code(app, successor_id=str(app.id)) == "own_successor"
        assert await code(app, successor_id=str(initiative.id)) == "successor_not_an_application"
        assert await code(app, initiative_id=str(app.id)) == "not_an_initiative"

        made = await _decide(client, admin, aid, app, initiative_id=str(initiative.id))
        assert made["initiative"]["name"] == "Retire CRM"
        refused = await _call(
            client, admin, "PATCH", f"/decisions/{made['id']}", {"successor_id": str(app.id)}, 422
        )
        assert refused["detail"]["code"] == "own_successor"

    async def test_amounts_names_and_nulls(self, client, db, rat_env):
        admin, app = rat_env["admin"], rat_env["app"]
        aid = await _assessment(client, admin)
        made = await _decide(client, admin, aid, app)
        await _decide(client, admin, aid, rat_env["successor"], 422, planned_savings=-1)
        for body in ({"name": "  "}, {"name": None}, {"status": None}, {"target_savings": -5}):
            await _call(client, admin, "PATCH", f"/assessments/{aid}", body, 422)
        for body in ({"time_decision": None}, {"progress": None}, {"planned_savings": -5}):
            await _call(client, admin, "PATCH", f"/decisions/{made['id']}", body, 422)
        await _call(
            client, admin, "POST", "/assessments", {"name": "x", "status": "completed"}, 400
        )

    async def test_a_viewer_changes_nothing(self, client, db, rat_env):
        admin, viewer, app = rat_env["admin"], rat_env["viewer"], rat_env["app"]
        aid = await _assessment(client, admin)
        made = await _decide(client, admin, aid, app)
        await _decide(client, viewer, aid, rat_env["successor"], 403)
        await _call(client, viewer, "PATCH", f"/assessments/{aid}", {"name": "x"}, 403)
        await _call(client, viewer, "DELETE", f"/assessments/{aid}", None, 403)
        await _call(client, viewer, "PATCH", f"/decisions/{made['id']}", {"progress": 5}, 403)
        await _call(client, viewer, "DELETE", f"/decisions/{made['id']}", None, 403)


class TestCompleting:
    async def test_the_decision_reaches_the_card_and_the_assessment_is_locked(
        self, client, db, rat_env
    ):
        admin, app, other = rat_env["admin"], rat_env["app"], rat_env["successor"]
        aid = await _assessment(client, admin)
        made = await _decide(client, admin, aid, app, time_decision="eliminate")
        await _decide(client, admin, aid, other)  # Undecided: its card is left alone.
        done = await _call(client, admin, "PATCH", f"/assessments/{aid}", {"status": "completed"})
        assert (done["status"], done["cards_updated"]) == ("completed", 1)
        await db.refresh(app)
        await db.refresh(other)
        assert app.attributes == {"costTotalAnnual": 90000, "timeModel": "eliminate"}
        assert "timeModel" not in (other.attributes or {})
        logged = await db.scalars(
            select(Event).where(Event.card_id == app.id, Event.event_type == "card.updated")
        )
        assert len(list(logged)) == 1

        for method, path, body in (
            ("PATCH", f"/decisions/{made['id']}", {"time_decision": "invest"}),
            ("DELETE", f"/decisions/{made['id']}", None),
            ("PATCH", f"/assessments/{aid}", {"name": "Other"}),
        ):
            refused = await _call(client, admin, method, path, body, 409)
            assert refused["detail"]["code"] == "assessment_closed"
        third = await create_card(db, card_type="Application", name="Third")
        await db.commit()
        await _decide(client, admin, aid, third, 409)

        # Reopening allows changes again, and starting over does not.
        await _call(client, admin, "PATCH", f"/assessments/{aid}", {"status": "draft"}, 409)
        await _call(client, admin, "PATCH", f"/assessments/{aid}", {"status": "active"})
        await _call(client, admin, "PATCH", f"/decisions/{made['id']}", {"progress": 5})

    async def test_the_cost_of_the_day_is_kept(self, client, db, rat_env):
        admin, app = rat_env["admin"], rat_env["app"]
        aid = await _assessment(client, admin)
        await _decide(client, admin, aid, app)

        async def cost():
            found = await _call(client, admin, "GET", f"/assessments/{aid}")
            return found["decisions"][0]["annual_cost"]

        async def set_cost(value):
            app.attributes = {**app.attributes, "costTotalAnnual": value}
            await db.commit()

        await set_cost(70000)
        assert await cost() == 70000
        await _call(client, admin, "PATCH", f"/assessments/{aid}", {"status": "archived"})
        await set_cost(10)
        assert await cost() == 70000
        await _call(client, admin, "PATCH", f"/assessments/{aid}", {"status": "active"})
        assert await cost() == 10

    async def test_it_needs_the_right_to_edit_the_cards(self, client, db, rat_env):
        await create_role(
            db,
            key="planner",
            label="Planner",
            permissions={
                "inventory.view": True,
                "rationalization.view": True,
                "rationalization.manage": True,
            },
        )
        planner = await create_user(db, email="planner@test.com", role="planner")
        await db.commit()
        app = rat_env["app"]
        aid = await _assessment(client, planner)
        await _decide(client, planner, aid, app, time_decision="invest")
        refused = await _call(
            client, planner, "PATCH", f"/assessments/{aid}", {"status": "completed"}, 403
        )
        assert refused["detail"]["code"] == "cannot_edit_cards"
        assert refused["detail"]["cards"] == "Legacy CRM"
        found = await _call(client, planner, "GET", f"/assessments/{aid}")
        assert found["status"] == "active"


class TestCostsKeptFromWhoCannotSeeThem:
    async def test_saving_does_not_clear_a_hidden_amount(self, client, db, rat_env):
        await create_role(
            db,
            key="nocost",
            label="No cost",
            permissions={
                "inventory.view": True,
                "rationalization.view": True,
                "rationalization.manage": True,
            },
        )
        nocost = await create_user(db, email="nocost@test.com", role="nocost")
        await db.commit()
        admin, app = rat_env["admin"], rat_env["app"]
        aid = await _assessment(client, admin, target_savings=500)
        made = await _decide(client, admin, aid, app, planned_savings=60)
        body = {"planned_savings": None, "progress": 10}
        shown = await _call(client, nocost, "PATCH", f"/decisions/{made['id']}", body)
        assert (shown["cost_visible"], shown["annual_cost"], shown["planned_savings"]) == (
            False,
            None,
            None,
        )
        body = {"name": "Renamed", "target_savings": None}
        await _call(client, nocost, "PATCH", f"/assessments/{aid}", body)
        kept = await _call(client, admin, "GET", f"/assessments/{aid}")
        assert (kept["name"], kept["target_savings"]) == ("Renamed", 500)
        assert kept["decisions"][0]["planned_savings"] == 60

        await _call(client, admin, "PATCH", f"/decisions/{made['id']}", {"planned_savings": 61})
        path = f"/assessments/{aid}/history"
        assert (await _call(client, admin, "GET", path))[0]["changes"] == {
            "planned_savings": {"old": 60, "new": 61}
        }
        assert (await _call(client, nocost, "GET", path))[0]["changes"] == {"planned_savings": {}}
        listed = await _call(client, nocost, "GET", "/assessments")
        assert listed[0]["planned_savings_total"] is None


class TestHistoryAndDeleting:
    async def test_every_change_is_recorded_once(self, client, db, rat_env):
        admin, app = rat_env["admin"], rat_env["app"]
        aid = await _assessment(client, admin)
        made = await _decide(client, admin, aid, app, time_decision="migrate")
        path = f"/decisions/{made['id']}"
        await _call(client, admin, "PATCH", path, {"time_decision": "invest", "notes": "Why"})
        await _call(client, admin, "PATCH", path, {"time_decision": "invest"})  # No change.
        await _call(client, admin, "DELETE", path, None, 204)
        history = await _call(client, rat_env["viewer"], "GET", f"/assessments/{aid}/history")
        assert [h["action"] for h in history] == [
            "decision_removed",
            "decision_updated",
            "decision_added",
            "assessment_created",
        ]
        assert history[1]["changes"] == {
            "time_decision": {"old": "migrate", "new": "invest"},
            "notes": {},
        }
        assert history[1]["card"]["name"] == "Legacy CRM"
        assert history[1]["user_display_name"] == admin.display_name

    async def test_only_a_draft_or_an_empty_one_is_deleted_by_its_owner(self, client, db, rat_env):
        admin, member, app = rat_env["admin"], rat_env["member"], rat_env["app"]
        theirs = await _assessment(client, admin, status="draft")
        refused = await _call(client, member, "DELETE", f"/assessments/{theirs}", None, 403)
        assert refused["detail"]["code"] == "not_yours_to_delete"

        own = await _assessment(client, member)
        await _decide(client, member, own, app)
        refused = await _call(client, member, "DELETE", f"/assessments/{own}", None, 409)
        assert refused["detail"]["code"] == "archive_instead"
        empty = await _assessment(client, member)
        await _call(client, member, "DELETE", f"/assessments/{empty}", None, 204)
        await _call(client, admin, "DELETE", f"/assessments/{theirs}", None, 204)

    async def test_a_decision_a_benefit_names_stays(self, client, db, rat_env):
        admin, app = rat_env["admin"], rat_env["app"]
        aid = await _assessment(client, admin, status="draft")
        made = await _decide(client, admin, aid, app)
        db.add(
            Benefit(
                reference="BEN-T1",
                title="Savings",
                benefit_type="non_financial",
                measurement="qualitative",
                decision_kind="rationalization",
                decision_id=uuid.UUID(made["id"]),
            )
        )
        await db.commit()
        for path in (f"/decisions/{made['id']}", f"/assessments/{aid}"):
            refused = await _call(client, admin, "DELETE", path, None, 409)
            assert refused["detail"]["code"] == "named_by_benefit"
        assert await db.get(AssessmentDecision, uuid.UUID(made["id"])) is not None


async def test_the_portfolio_is_for_the_metamodel_that_scores_fit(client, db, rat_env):
    await _call(client, rat_env["admin"], "GET", "/portfolio", None, 404)
