"""Board decisions: lock, recording with confirmation, replacement and void (WP-3).

[FORK]
"""

from __future__ import annotations

import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.core.permissions import VIEWER_PERMISSIONS
from app.models.arb_review import ArbReview
from app.models.decision_implementation import DecisionImplementation
from app.models.event import Event
from app.models.governance_transition import GovernanceTransition
from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user

API = "/api/v1/arb"
TODAY = date.today()
LAST_MONTH = (TODAY - timedelta(days=30)).isoformat()


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    board = {**VIEWER_PERMISSIONS, "arb.view": True, "arb.manage": True}
    await create_role(db, key="board", label="Board", permissions=board)
    for key, permission in (
        ("secretary", "arb.record_decision"),
        ("confirmer", "arb.confirm_record"),
        ("auditor", "arb.void_decision"),
    ):
        await create_role(
            db,
            key=key,
            label=key,
            permissions={**VIEWER_PERMISSIONS, "arb.view": True, permission: True},
        )
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_card_type(db, key="Application", label="Application")
    users = {
        name: await create_user(db, email=f"{name}@test.com", role=role)
        for name, role in {
            "admin": "admin",
            "raiser": "board",
            "chair": "board",
            "secretary": "secretary",
            "confirmer": "confirmer",
            "auditor": "auditor",
            "viewer": "viewer",
        }.items()
    }
    card = await create_card(db, card_type="Application", name="CRM", user_id=users["admin"].id)
    return {**users, "card": card}


async def _raise(client, env, **extra) -> str:
    body = {"title": "Review", "subject_card_id": str(env["card"].id), **extra}
    resp = await client.post(API, json=body, headers=auth_headers(env["raiser"]))
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


async def _post(client, user, rid, step, **body):
    return await client.post(f"{API}/{rid}/{step}", json=body, headers=auth_headers(user))


async def _decided(client, env, outcome="approved", rid=None, **extra) -> str:
    rid = rid or await _raise(client, env)
    resp = await _post(
        client, env["chair"], rid, "decide", outcome=outcome, reason="Agreed", **extra
    )
    assert resp.status_code == 200, resp.text
    return rid


def _refused(resp, status, code):
    assert (resp.status_code, resp.json()["detail"]["code"]) == (status, code), resp.text


def _minutes(env, **changes):
    return {
        "outcome": "approved",
        "reason": "Approved in the meeting",
        "decided_on": LAST_MONTH,
        "decision_makers": [{"user_id": str(env["chair"].id)}, {"name": "External member"}],
        "committee": "Architecture Review Board",
        "evidence": [{"kind": "reference", "text": "Minutes 12"}],
        **changes,
    }


class TestDecide:
    async def test_a_decision_names_its_maker_and_its_day(self, client, env):
        rid = await _decided(client, env)
        body = (await client.get(f"{API}/{rid}", headers=auth_headers(env["viewer"]))).json()
        assert body["status"] == "approved" and body["in_force"] is True
        assert body["origin"] == "decided"
        assert body["decision_date"] == TODAY.isoformat()
        assert body["decision_date_is_entry"] is False
        assert body["decision_makers"] == [
            {"user_id": str(env["chair"].id), "name": env["chair"].display_name}
        ]
        assert body["recorded_by"] is None
        assert not any(body["actions"].values())

    @pytest.mark.parametrize("outcome", ["approved", "rejected"])
    async def test_a_reason_is_needed(self, client, env, outcome):
        rid = await _raise(client, env)
        resp = await _post(client, env["chair"], rid, "decide", outcome=outcome, reason=" ")
        _refused(resp, 422, "reason_required")

    async def test_whoever_raised_it_does_not_decide(self, client, env):
        rid = await _raise(client, env)
        resp = await _post(client, env["raiser"], rid, "decide", outcome="approved", reason="ok")
        _refused(resp, 403, "self_approval")

    async def test_needs_the_permission(self, client, env):
        rid = await _raise(client, env)
        resp = await _post(client, env["viewer"], rid, "decide", outcome="approved", reason="ok")
        assert resp.status_code == 403

    async def test_a_deferral_needs_a_reason_and_keeps_the_review_open(self, client, env):
        rid = await _raise(client, env)
        _refused(await _post(client, env["chair"], rid, "defer"), 422, "reason_required")
        resp = await _post(client, env["chair"], rid, "defer", reason="No quorum")
        assert resp.json()["status"] == "deferred"
        assert resp.json()["actions"]["decide"] is True
        _refused(
            await _post(client, env["chair"], rid, "defer", reason="x"), 409, "already_deferred"
        )


class TestLock:
    async def test_a_decided_review_never_changes(self, client, db, env):
        rid = await _decided(client, env)
        h = auth_headers(env["raiser"])
        _refused(
            await client.patch(f"{API}/{rid}", json={"title": "New"}, headers=h),
            409,
            "review_decided",
        )
        _refused(await client.delete(f"{API}/{rid}", headers=h), 409, "review_decided")
        for step, body in (
            ("decide", {"outcome": "rejected", "reason": "no"}),
            ("defer", {"reason": "later"}),
        ):
            _refused(await _post(client, env["chair"], rid, step, **body), 409, "review_decided")
        _refused(
            await _post(client, env["secretary"], rid, "record", **_minutes(env)),
            409,
            "review_decided",
        )

    async def test_an_edit_before_the_decision_keeps_what_was_there(self, client, db, env):
        rid = await _raise(client, env)
        resp = await client.patch(
            f"{API}/{rid}", json={"title": "Better title"}, headers=auth_headers(env["raiser"])
        )
        assert resp.status_code == 200
        event = (
            await db.execute(select(Event).where(Event.event_type == "arb_review.updated"))
        ).scalar_one()
        assert event.data["changes"] == {"title": {"old": "Review", "new": "Better title"}}
        assert event.card_id == env["card"].id

    async def test_deleting_an_open_review_leaves_its_history(self, client, db, env):
        rid = await _raise(client, env)
        resp = await client.delete(f"{API}/{rid}", headers=auth_headers(env["raiser"]))
        assert resp.status_code == 204
        rows = await db.execute(
            select(GovernanceTransition.to_status)
            .where(GovernanceTransition.record_id == uuid.UUID(rid))
            .order_by(GovernanceTransition.occurred_at)
        )
        assert rows.scalars().all() == ["scheduled", "deleted"]


class TestRecord:
    async def test_it_counts_only_after_somebody_else_confirms(self, client, db, env):
        rid = await _raise(client, env)
        due = (TODAY - timedelta(days=5)).isoformat()
        resp = await _post(
            client,
            env["secretary"],
            rid,
            "record",
            **_minutes(env, implementation_due_date=due),
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["status"] == "recorded" and body["in_force"] is False
        assert body["decision_date"] is None and body["proposed_date"] == LAST_MONTH
        assert body["recorded_by"]["id"] == str(env["secretary"].id)
        assert [m["name"] for m in body["decision_makers"]] == [
            env["chair"].display_name,
            "External member",
        ]
        resp = await _post(client, env["confirmer"], rid, "confirm", decision="confirm")
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["status"] == "approved" and body["in_force"] is True
        assert body["origin"] == "recorded" and body["decision_date"] == LAST_MONTH
        assert body["confirmed_by"]["id"] == str(env["confirmer"].id)
        # Neither the secretary nor the confirming person took the decision.
        assert body["decided_by"] is None and body["proposed"] is None
        impl = (
            await db.execute(
                select(DecisionImplementation).where(
                    DecisionImplementation.decision_id == uuid.UUID(rid)
                )
            )
        ).scalar_one()
        assert (impl.due_date.isoformat(), impl.due_date_basis) == (due, "recorded")

    async def test_the_recorder_does_not_confirm(self, client, db, env):
        rid = await _raise(client, env)
        await _post(client, env["secretary"], rid, "record", **_minutes(env))
        review = await db.get(ArbReview, uuid.UUID(rid))
        review.recorded_by = env["confirmer"].id
        await db.flush()
        resp = await _post(client, env["confirmer"], rid, "confirm", decision="confirm")
        _refused(resp, 403, "self_confirmation")

    async def test_a_returned_record_leaves_the_review_open(self, client, env):
        rid = await _raise(client, env)
        await _post(client, env["secretary"], rid, "record", **_minutes(env))
        _refused(
            await _post(client, env["confirmer"], rid, "confirm", decision="return"),
            422,
            "reason_required",
        )
        resp = await _post(
            client, env["confirmer"], rid, "confirm", decision="return", reason="Wrong date"
        )
        body = resp.json()
        assert body["status"] == "scheduled" and body["proposed"] is None
        assert body["decision_makers"] == [] and body["recorded_by"] is None

    @pytest.mark.parametrize(
        ("changes", "code"),
        [
            ({"decided_on": None}, "decision_date_required"),
            ({"decided_on": (TODAY + timedelta(days=2)).isoformat()}, "future_date"),
            ({"evidence": []}, "decision_evidence_required"),
            ({"decision_makers": []}, "decision_makers_required"),
            ({"reason": ""}, "reason_required"),
        ],
    )
    async def test_an_incomplete_record_is_refused(self, client, env, changes, code):
        rid = await _raise(client, env)
        resp = await _post(client, env["secretary"], rid, "record", **_minutes(env, **changes))
        _refused(resp, 422, code)

    async def test_a_decision_maker_who_raised_the_review_is_refused(self, client, env):
        rid = await _raise(client, env)
        makers = [{"user_id": str(env["raiser"].id)}]
        resp = await _post(
            client, env["secretary"], rid, "record", **_minutes(env, decision_makers=makers)
        )
        _refused(resp, 403, "self_approval")

    async def test_administrator_rights_are_not_enough(self, client, env):
        rid = await _raise(client, env)
        for step, body in (
            ("record", _minutes(env)),
            ("confirm", {"decision": "confirm"}),
            ("void", {"reason": "x"}),
        ):
            assert (await _post(client, env["admin"], rid, step, **body)).status_code == 403


class TestReplace:
    async def _second(self, client, env, first, kind="replacement"):
        return await _raise(client, env, supersedes_id=first, supersede_kind=kind)

    async def test_the_earlier_approval_needs_a_statement(self, client, env):
        second = await self._second(client, env, await _decided(client, env))
        resp = await _post(client, env["chair"], second, "decide", outcome="rejected", reason="no")
        _refused(resp, 422, "earlier_approval_required")

    @pytest.mark.parametrize(
        ("said", "still"), [("remains_valid", True), ("no_longer_valid", False)]
    )
    async def test_the_statement_decides(self, client, env, said, still):
        first = await _decided(client, env)
        second = await self._second(client, env, first)
        await _decided(client, env, "rejected", rid=second, earlier_approval=said)
        body = (await client.get(f"{API}/{first}", headers=auth_headers(env["viewer"]))).json()
        assert body["in_force"] is still
        assert body["status"] == "approved" and body["decision_notes"] == "Agreed"
        assert body["replaced_on"] == (None if still else TODAY.isoformat())
        assert [r["id"] for r in body["later"]] == [second]

    async def test_a_correction_always_replaces(self, client, env):
        first = await _decided(client, env)
        second = await self._second(client, env, first, "correction")
        await _decided(client, env, rid=second)
        body = (await client.get(f"{API}/{first}", headers=auth_headers(env["viewer"]))).json()
        assert (body["in_force"], body["replaced_kind"]) == (False, "correction")

    async def test_one_open_replacement_at_a_time(self, client, env):
        first = await _decided(client, env)
        await self._second(client, env, first)
        resp = await client.post(
            API, json={"title": "X", "supersedes_id": first}, headers=auth_headers(env["raiser"])
        )
        _refused(resp, 409, "replacement_exists")

    async def test_only_a_decision_in_force_is_replaced(self, client, env):
        open_review = await _raise(client, env)
        resp = await client.post(
            API,
            json={"title": "X", "supersedes_id": open_review},
            headers=auth_headers(env["raiser"]),
        )
        _refused(resp, 409, "earlier_not_in_force")


class TestVoid:
    async def test_it_stays_readable_and_counts_nowhere(self, client, env):
        rid = await _decided(client, env)
        _refused(await _post(client, env["auditor"], rid, "void"), 422, "reason_required")
        resp = await _post(client, env["auditor"], rid, "void", reason="Entered twice")
        body = resp.json()
        assert body["status"] == "approved" and body["in_force"] is False
        assert body["void_reason"] == "Entered twice"
        _refused(
            await _post(client, env["auditor"], rid, "void", reason="again"),
            409,
            "already_voided",
        )

    async def test_the_replaced_decision_is_in_force_again(self, client, env):
        first = await _decided(client, env)
        second = await _raise(client, env, supersedes_id=first)
        await _decided(client, env, rid=second, earlier_approval="no_longer_valid")
        await _post(client, env["auditor"], second, "void", reason="Wrong project")
        body = (await client.get(f"{API}/{first}", headers=auth_headers(env["viewer"]))).json()
        assert body["in_force"] is True and body["replaced_kind"] is None

    async def test_not_by_whoever_took_it(self, client, db, env):
        rid = await _decided(client, env)
        review = await db.get(ArbReview, uuid.UUID(rid))
        review.decision_makers = [{"user_id": str(env["auditor"].id), "name": "A"}]
        await db.flush()
        resp = await _post(client, env["auditor"], rid, "void", reason="x")
        _refused(resp, 403, "not_independent")

    async def test_an_open_review_is_not_voided(self, client, env):
        rid = await _raise(client, env)
        _refused(await _post(client, env["auditor"], rid, "void", reason="x"), 409, "not_decided")
