"""Approved decisions carry an implementation disposition, and the ones still
waiting for a plan form a work queue (fix plan Part 06)."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.core.permissions import MEMBER_PERMISSIONS
from app.models.arb_review import ArbReview
from app.models.architecture_decision import ArchitectureDecision
from app.models.card_type import CardType
from app.models.decision_implementation import DecisionImplementation
from app.services.permission_service import PermissionService
from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user

API = "/api/v1"


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="outsider", label="Outsider", permissions={"inventory.view": True})
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="Secret", label="Secret")
    raiser = await create_user(db, email="raiser@test.com", role="admin")
    chair = await create_user(db, email="chair@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    outsider = await create_user(db, email="outsider@test.com", role="outsider")
    app = await create_card(db, card_type="Application", name="Billing", user_id=raiser.id)
    secret = await create_card(db, card_type="Secret", name="Zephyr", user_id=raiser.id)
    ct = (await db.execute(select(CardType).where(CardType.key == "Secret"))).scalar_one()
    ct.role_permissions = {"member": {"inventory.view": False}}
    await db.flush()
    PermissionService.invalidate_type_permission_cache()
    return {
        "raiser": raiser,
        "chair": chair,
        "member": member,
        "outsider": outsider,
        "app": app,
        "secret": secret,
    }


async def _review(db, raiser, subject=None, title="Review") -> ArbReview:
    r = ArbReview(
        title=title,
        status="scheduled",
        created_by=raiser.id,
        subject_card_id=subject.id if subject else None,
    )
    db.add(r)
    await db.flush()
    return r


async def _approve(client, user, rid, **extra):
    return await client.patch(
        f"{API}/arb/{rid}",
        json={"status": "approved", "decision_notes": "Agreed", **extra},
        headers=auth_headers(user),
    )


async def _impl(db, rid):
    return (
        await db.execute(
            select(DecisionImplementation).where(DecisionImplementation.decision_id == rid)
        )
    ).scalar_one_or_none()


async def _queue(client, user):
    r = await client.get(f"{API}/decisions/implementation-queue", headers=auth_headers(user))
    return r


class TestApprovalDisposition:
    async def test_approval_without_plan_is_a_tracked_obligation(self, client, db, env):
        r = await _review(db, env["raiser"], env["app"])
        resp = await _approve(client, env["chair"], r.id)
        assert resp.status_code == 200, resp.text
        impl = await _impl(db, r.id)
        assert impl.disposition == "required"
        body = (
            await client.get(f"{API}/arb/{r.id}/implementation", headers=auth_headers(env["chair"]))
        ).json()
        assert body["state"] == "no_plan"
        assert body["disposition"]["value"] == "required"
        q = (await _queue(client, env["chair"])).json()["items"]
        assert [(i["id"], i["disposition"]) for i in q] == [(str(r.id), "required")]

    async def test_not_required_needs_a_reason_and_leaves_the_queue(self, client, db, env):
        r = await _review(db, env["raiser"], env["app"])
        resp = await _approve(client, env["chair"], r.id, implementation_disposition="not_required")
        assert resp.status_code == 422
        assert resp.json()["detail"]["code"] == "disposition_reason_required"
        resp = await _approve(
            client,
            env["chair"],
            r.id,
            implementation_disposition="not_required",
            implementation_rationale="Policy clarification only, nothing to build.",
        )
        assert resp.status_code == 200, resp.text
        body = (
            await client.get(f"{API}/arb/{r.id}/implementation", headers=auth_headers(env["chair"]))
        ).json()
        assert body["state"] == "not_required"
        assert body["disposition"]["reason"].startswith("Policy clarification")
        assert (await _queue(client, env["chair"])).json()["items"] == []

    async def test_not_required_with_a_deadline_is_refused(self, client, db, env):
        r = await _review(db, env["raiser"])
        resp = await _approve(
            client,
            env["chair"],
            r.id,
            implementation_disposition="not_required",
            implementation_rationale="Nothing to do here at all.",
            implementation_due_date=(date.today() + timedelta(days=10)).isoformat(),
        )
        assert resp.status_code == 422
        assert resp.json()["detail"]["code"] == "due_date_without_implementation"

    async def test_disposition_only_with_approval(self, client, db, env):
        r = await _review(db, env["raiser"])
        resp = await client.patch(
            f"{API}/arb/{r.id}",
            json={
                "status": "deferred",
                "implementation_disposition": "required",
                "delay_attribution": "governance",
                "delay_reason": "Board did not meet",
            },
            headers=auth_headers(env["chair"]),
        )
        assert resp.status_code == 422
        assert resp.json()["detail"]["code"] == "disposition_only_on_approval"

    async def test_approval_with_deadline_is_required(self, client, db, env):
        r = await _review(db, env["raiser"])
        due = (date.today() + timedelta(days=10)).isoformat()
        resp = await _approve(client, env["chair"], r.id, implementation_due_date=due)
        assert resp.status_code == 200, resp.text
        assert (await _impl(db, r.id)).disposition == "required"


class TestDispositionRoute:
    async def test_actions_exist_blocks_not_required_and_vice_versa(self, client, db, env):
        r = await _review(db, env["raiser"])
        await _approve(client, env["chair"], r.id)
        resp = await client.post(
            f"{API}/arb/{r.id}/actions",
            json={
                "description": "Cut over",
                "assigned_to": str(env["member"].id),
                "due_date": (date.today() + timedelta(days=5)).isoformat(),
            },
            headers=auth_headers(env["chair"]),
        )
        assert resp.status_code == 201, resp.text
        resp = await client.put(
            f"{API}/arb/{r.id}/implementation/disposition",
            json={"disposition": "not_required", "reason": "Changed our minds about it."},
            headers=auth_headers(env["chair"]),
        )
        assert resp.status_code == 409
        assert resp.json()["detail"]["code"] == "actions_exist"
        # With actions the decision is in progress and out of the queue.
        assert (await _queue(client, env["chair"])).json()["items"] == []

    async def test_no_actions_on_a_decision_that_needs_none(self, client, db, env):
        r = await _review(db, env["raiser"])
        await _approve(client, env["chair"], r.id)
        resp = await client.put(
            f"{API}/arb/{r.id}/implementation/disposition",
            json={"disposition": "not_required", "reason": "Informational decision only."},
            headers=auth_headers(env["chair"]),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["state"] == "not_required"
        resp = await client.post(
            f"{API}/arb/{r.id}/actions",
            json={
                "description": "x",
                "assigned_to": str(env["member"].id),
                "due_date": date.today().isoformat(),
            },
            headers=auth_headers(env["chair"]),
        )
        assert resp.status_code == 409
        assert resp.json()["detail"]["code"] == "disposition_not_required"
        # Switching back to required puts it back in the queue.
        resp = await client.put(
            f"{API}/arb/{r.id}/implementation/disposition",
            json={"disposition": "required"},
            headers=auth_headers(env["chair"]),
        )
        assert resp.json()["state"] == "no_plan"
        assert len((await _queue(client, env["chair"])).json()["items"]) == 1

    async def test_only_approved_decisions_and_managers(self, client, db, env):
        r = await _review(db, env["raiser"])
        resp = await client.put(
            f"{API}/arb/{r.id}/implementation/disposition",
            json={"disposition": "required"},
            headers=auth_headers(env["chair"]),
        )
        assert resp.status_code == 409
        assert resp.json()["detail"]["code"] == "decision_not_approved"
        await _approve(client, env["chair"], r.id)
        resp = await client.put(
            f"{API}/arb/{r.id}/implementation/disposition",
            json={"disposition": "required"},
            headers=auth_headers(env["outsider"]),
        )
        assert resp.status_code == 403

    async def test_invalid_value_rejected(self, client, db, env):
        r = await _review(db, env["raiser"])
        await _approve(client, env["chair"], r.id)
        resp = await client.put(
            f"{API}/arb/{r.id}/implementation/disposition",
            json={"disposition": "maybe"},
            headers=auth_headers(env["chair"]),
        )
        assert resp.status_code == 422


class TestQueue:
    async def test_legacy_approvals_are_listed_as_not_assessed(self, client, db, env):
        # Approved before dispositions existed: no implementation row at all.
        r = await _review(db, env["raiser"], title="Old review")
        r.status = "approved"
        r.decided_at = datetime.now(timezone.utc) - timedelta(days=400)
        adr = ArchitectureDecision(
            reference_number=f"ADR-{uuid.uuid4().hex[:6]}",
            title="Old ADR",
            status="signed",
            created_by=env["raiser"].id,
            signed_at=datetime.now(timezone.utc) - timedelta(days=300),
            signatories=[],
        )
        db.add(adr)
        await db.flush()
        items = (await _queue(client, env["chair"])).json()["items"]
        assert [(i["title"], i["kind"], i["disposition"]) for i in items] == [
            ("Old review", "arb", "not_assessed"),
            ("Old ADR", "adr", "not_assessed"),
        ]
        assert items[1]["reference"] == adr.reference_number
        assert items[0]["link"] == f"/arb?review={r.id}"

    async def test_hidden_subject_is_not_listed(self, client, db, env):
        hidden = await _review(db, env["raiser"], env["secret"], title="Hidden")
        shown = await _review(db, env["raiser"], env["app"], title="Shown")
        for r in (hidden, shown):
            r.status = "approved"
        await db.flush()
        titles = [i["title"] for i in (await _queue(client, env["member"])).json()["items"]]
        assert titles == ["Shown"]
        titles = [i["title"] for i in (await _queue(client, env["chair"])).json()["items"]]
        assert sorted(titles) == ["Hidden", "Shown"]

    async def test_without_decision_view_it_is_403(self, client, db, env):
        assert (await _queue(client, env["outsider"])).status_code == 403
