"""Capability assessments and gaps: who may take which step, and what is kept (GD-32, AC-09)."""

from __future__ import annotations

from datetime import timedelta

import pytest
from sqlalchemy import select, text

from app.models.architecture_assessment import CapabilityAssessment
from app.models.card import Card
from app.services import semantics
from tests.conftest import auth_headers

EVIDENCE = "Process measurements of the quarter"


@pytest.fixture
async def capability(ws):
    card = await ws.card("BusinessCapability", "Licensing management")
    await ws.stakeholder(card, "owner")
    return card


async def _draft(ws, card, today, *, level=2, target=4, who="practitioner", **more):
    body = {
        "assessed_on": today.isoformat(),
        "scope": "Whole capability",
        "current_level": level,
        "evidence": EVIDENCE,
        **({"target_level": target, "target_source": "Approved target 2028"} if target else {}),
        **more,
    }
    answer = await ws.call(who, "POST", f"/cards/{card.id}/capability-assessments", body, 201)
    # now() is the same for the whole test, so the newest row is found by its status.
    return next(a["id"] for a in answer["assessments"] if a["status"] == "draft")


async def _confirmed(ws, card, today, *, approve=True, confirm_as="owner", **kwargs):
    """Prepare, submit, review and confirm, each step by its own person."""
    found = await _draft(ws, card, today, **kwargs)
    path = f"/capability-assessments/{found}"
    await ws.call(kwargs.get("who", "practitioner"), "POST", f"{path}/submit")
    await ws.call("reviewer", "POST", f"{path}/review", {"decision": "accept"})
    await ws.call(confirm_as, "POST", f"{path}/confirm")
    if approve:
        await ws.call("approver", "POST", f"{path}/approve-target")
    return found


async def _gap(ws, card, basis="maturity", **more):
    return await ws.call(
        "practitioner",
        "POST",
        "/architecture-gaps",
        {"card_id": str(card.id), "basis": basis, **more},
        201,
    )


class TestSteps:
    async def test_each_step_has_its_own_person(self, ws, capability, today):
        path = f"/cards/{capability.id}/capability-assessments"
        empty = await ws.get("reader", path)
        assert empty["latest_recorded"] == {"level": None, "assessed_on": None, "confirmed": False}
        assert empty["latest_confirmed"] is None

        found = await _draft(ws, capability, today)
        step = f"/capability-assessments/{found}"
        await ws.refused("practitioner", "POST", f"{step}/confirm", None, 403, "owner_only")
        await ws.refused("owner", "POST", f"{step}/confirm", None, 409, "not_reviewed")
        await ws.call("reader", "POST", f"{step}/submit", status=403)
        await ws.call("practitioner", "POST", f"{step}/submit")
        await ws.refused("practitioner", "POST", f"{step}/submit", None, 409, "not_a_draft")
        await ws.call("practitioner", "POST", f"{step}/review", {"decision": "accept"}, 403)
        await ws.refused(
            "reviewer", "POST", f"{step}/review", {"decision": "return"}, 422, "reason_required"
        )
        await ws.call(
            "reviewer", "POST", f"{step}/review", {"decision": "return", "note": "Add a source"}
        )
        await ws.call("practitioner2", "PATCH", step, {"evidence": f"{EVIDENCE}, audited"})
        await ws.call("practitioner2", "POST", f"{step}/submit")
        await ws.call("reviewer", "POST", f"{step}/review", {"decision": "accept"})
        shown = await ws.call("owner", "POST", f"{step}/confirm")

        assert shown["latest_confirmed"]["level"] == 2
        assert shown["latest_confirmed"]["confirmed_by"]["display_name"] == "Owner"
        assert shown["latest_recorded"] == {
            "level": 2,
            "assessed_on": today.isoformat(),
            "confirmed": True,
        }
        await ws.db.refresh(capability)
        assert capability.attributes["maturity"] == "2"
        assert capability.attributes["maturityJustification"] == f"{EVIDENCE}, audited"
        steps = [s["step"] for s in shown["assessments"][0]["signatures"]]
        assert "prepared" in steps and steps[-1] == "confirmed" and steps.count("submitted") == 2
        history = await ws.get("reader", f"{step}/history")
        assert "confirmed" in {h["to_status"] for h in history}

    async def test_an_administrator_has_no_part_without_a_named_right(self, ws, capability, today):
        found = await _draft(ws, capability, today)
        step = f"/capability-assessments/{found}"
        await ws.call("practitioner", "POST", f"{step}/submit")
        await ws.call("admin", "POST", f"{step}/review", {"decision": "accept"}, 403)
        await ws.call("reviewer", "POST", f"{step}/review", {"decision": "accept"})
        await ws.refused("admin", "POST", f"{step}/confirm", None, 403, "owner_only")
        await ws.call("admin", "POST", f"{step}/approve-target", status=403)
        shown = await ws.get("admin", f"/cards/{capability.id}/capability-assessments")
        assert not (shown["can_review"] or shown["can_confirm"] or shown["can_approve"])

    async def test_viewing_as_a_role_gives_no_part(self, ws, capability, today, client):
        found = await _draft(ws, capability, today)
        await ws.call("practitioner", "POST", f"/capability-assessments/{found}/submit")
        admin = auth_headers(ws.people["admin"])
        answer = await client.post(
            "/api/v1/auth/impersonate", json={"role": "reviewer"}, headers=admin
        )
        assert answer.status_code == 200, answer.text
        token = answer.json().get("access_token") or client.cookies.get("access_token")
        answer = await client.post(
            f"/api/v1/capability-assessments/{found}/review",
            json={"decision": "accept"},
            headers={"Authorization": f"Bearer {token}"} if token else {},
        )
        client.cookies.clear()
        assert answer.status_code == 403

    async def test_the_approver_of_the_target_had_no_other_part(self, ws, capability, today):
        ws.people["reviewer"].role = "approver"
        await ws.db.flush()
        found = await _draft(ws, capability, today)
        step = f"/capability-assessments/{found}"
        await ws.call("practitioner", "POST", f"{step}/submit")
        ws.people["reviewer"].role = "reviewer"
        await ws.db.flush()
        await ws.call("reviewer", "POST", f"{step}/review", {"decision": "accept"})
        ws.people["reviewer"].role = "approver"
        await ws.db.flush()
        await ws.refused("reviewer", "POST", f"{step}/approve-target", None, 403, "not_independent")

    async def test_whoever_approved_the_target_does_not_confirm(self, ws, capability, today):
        await ws.stakeholder(capability, "approver")
        found = await _draft(ws, capability, today)
        step = f"/capability-assessments/{found}"
        await ws.call("practitioner", "POST", f"{step}/submit")
        await ws.call("reviewer", "POST", f"{step}/review", {"decision": "accept"})
        await ws.call("approver", "POST", f"{step}/approve-target")
        await ws.refused("approver", "POST", f"{step}/confirm", None, 403, "not_independent")

    @pytest.mark.parametrize(
        ("change", "status", "code"),
        [
            ({"scope": "   "}, 422, "scope_required"),
            ({"assessed_on": "2999-01-01"}, 422, "future_date"),
        ],
    )
    async def test_a_draft_needs_its_scope_and_a_past_date(
        self, ws, capability, today, change, status, code
    ):
        body = {"assessed_on": today.isoformat(), "scope": "All", "current_level": 1, **change}
        path = f"/cards/{capability.id}/capability-assessments"
        await ws.refused("practitioner", "POST", path, body, status, code)

    async def test_nothing_assessed_and_no_evidence_are_refused(self, ws, capability, today):
        found = await _draft(ws, capability, today, level=None, target=None, evidence=None)
        step = f"/capability-assessments/{found}"
        await ws.refused("practitioner", "POST", f"{step}/submit", None, 422, "nothing_assessed")
        await ws.call("practitioner", "PATCH", step, {"current_level": 1})
        await ws.refused("practitioner", "POST", f"{step}/submit", None, 422, "evidence_required")
        body = {"assessed_on": today.isoformat(), "scope": "Again"}
        path = f"/cards/{capability.id}/capability-assessments"
        await ws.refused("practitioner2", "POST", path, body, 409, "draft_exists")
        await ws.call("reader", "DELETE", step, status=403)
        await ws.call("practitioner", "DELETE", step, status=204)

    async def test_only_an_active_capability_is_assessed(self, ws, today):
        application = await ws.card("Application", "Not a capability")
        body = {"assessed_on": today.isoformat(), "scope": "All", "current_level": 1}
        path = f"/cards/{application.id}/capability-assessments"
        await ws.refused("practitioner", "POST", path, body, 422, "not_a_capability")

    async def test_reading_needs_the_permission_and_the_metamodel(self, ws, capability):
        path = f"/cards/{capability.id}/capability-assessments"
        await ws.get("outsider", path, 403)
        semantics.use_profile(None)
        await ws.get("admin", path, 404)
        await ws.get("admin", "/architecture-gaps", 404)


class TestDelegation:
    async def _delegate(self, ws, card, until, who="owner", to="delegate", status=201):
        body = {
            "user_id": str(ws.people[to].id),
            "valid_until": until.isoformat(),
            "reason": "Leave of the owner",
        }
        return await ws.call(who, "POST", f"/cards/{card.id}/assessment-delegations", body, status)

    async def test_a_delegate_confirms_for_the_owner(self, ws, capability, today):
        await self._delegate(ws, capability, today, who="admin", status=403)
        await self._delegate(ws, capability, today - timedelta(days=1), status=422)
        await self._delegate(ws, capability, today)
        await _confirmed(ws, capability, today, confirm_as="delegate", approve=False)
        shown = await ws.get("reader", f"/cards/{capability.id}/capability-assessments")
        assert shown["latest_confirmed"]["confirmed_by"]["display_name"] == "Delegate"
        assert shown["latest_confirmed"]["confirmed_for"]["display_name"] == "Owner"

    async def test_a_delegate_who_prepared_it_is_refused(self, ws, capability, today):
        await self._delegate(ws, capability, today, to="practitioner")
        found = await _draft(ws, capability, today)
        step = f"/capability-assessments/{found}"
        await ws.call("practitioner", "POST", f"{step}/submit")
        await ws.call("reviewer", "POST", f"{step}/review", {"decision": "accept"})
        await ws.refused("practitioner", "POST", f"{step}/confirm", None, 403, "not_independent")

    async def test_an_ended_delegation_gives_nothing(self, ws, capability, today):
        shown = await self._delegate(ws, capability, today)
        found = await _draft(ws, capability, today)
        step = f"/capability-assessments/{found}"
        await ws.call("practitioner", "POST", f"{step}/submit")
        await ws.call("reviewer", "POST", f"{step}/review", {"decision": "accept"})
        revoke = f"/assessment-delegations/{shown['delegations'][0]['id']}/revoke"
        await ws.refused("delegate", "POST", revoke, None, 403, "owner_only")
        await ws.call("owner", "POST", revoke)
        await ws.refused("owner", "POST", revoke, None, 409, "revoked")
        await ws.refused("delegate", "POST", f"{step}/confirm", None, 403, "owner_only")

        await self._delegate(ws, capability, today)
        await ws.db.execute(
            text("UPDATE assessment_delegations SET valid_until = :d WHERE revoked_at IS NULL"),
            {"d": today - timedelta(days=1)},
        )
        await ws.refused("delegate", "POST", f"{step}/confirm", None, 403, "owner_only")


class TestRecordedAndConfirmed:
    async def test_an_edit_of_the_card_leaves_the_assessment_confirmed(self, ws, capability, today):
        found = await _confirmed(ws, capability, today, level=3)
        await ws.db.refresh(capability)
        capability.attributes = {**capability.attributes, "maturity": "5"}
        await ws.db.flush()
        shown = await ws.get("reader", f"/cards/{capability.id}/capability-assessments")
        assert shown["latest_recorded"]["level"] == 5
        assert shown["latest_recorded"]["confirmed"] is False
        assert shown["latest_confirmed"]["level"] == 3
        assert shown["latest_confirmed"]["assessment_id"] == found

    async def test_a_new_assessment_replaces_and_keeps_the_earlier_one(self, ws, capability, today):
        first = await _confirmed(ws, capability, today)
        second = await _confirmed(ws, capability, today, level=3)
        rows = (await ws.db.execute(select(CapabilityAssessment))).scalars().all()
        assert {str(r.id): (r.status, r.current_level) for r in rows} == {
            first: ("superseded", 2),
            second: ("confirmed", 3),
        }
        await ws.refused(
            "practitioner",
            "PATCH",
            f"/capability-assessments/{first}",
            {"current_level": 5},
            409,
            "not_a_draft",
        )


class TestGaps:
    async def test_a_gap_needs_a_confirmed_level_and_an_approved_target(
        self, ws, capability, today
    ):
        body = {"card_id": str(capability.id), "basis": "maturity"}
        path = "/architecture-gaps"
        await ws.refused("practitioner", "POST", path, body, 409, "current_not_confirmed")
        found = await _draft(ws, capability, today)
        await ws.refused("practitioner", "POST", path, body, 409, "current_not_confirmed")
        step = f"/capability-assessments/{found}"
        await ws.call("practitioner", "POST", f"{step}/submit")
        await ws.call("reviewer", "POST", f"{step}/review", {"decision": "accept"})
        await ws.call("owner", "POST", f"{step}/confirm")
        await ws.refused("practitioner", "POST", path, body, 409, "target_not_approved")
        await ws.call("approver", "POST", f"{step}/approve-target")
        await ws.call("reader", "POST", path, body, 403)
        gap = await ws.call("practitioner", "POST", path, body, 201)
        assert gap["original"]["gap"] == 2
        assert gap["reference"].startswith("GAP-")
        await ws.refused("practitioner", "POST", path, body, 409, "gap_exists")

    async def test_a_met_target_is_no_gap(self, ws, capability, today):
        await _confirmed(ws, capability, today, level=4, target=4)
        body = {"card_id": str(capability.id), "basis": "maturity"}
        await ws.refused("practitioner", "POST", "/architecture-gaps", body, 422, "no_gap")

    async def test_a_finished_project_never_closes_a_gap(self, ws, capability, today):
        """AC-09."""
        await _confirmed(ws, capability, today)
        gap = await _gap(ws, capability)
        path = f"/architecture-gaps/{gap['id']}"
        project = await ws.card("Project", "Renewal", {"projectStatus": "active"})
        linked = await ws.call(
            "practitioner", "PUT", f"{path}/projects", {"project_id": str(project.id)}
        )
        assert [p["id"] for p in linked["projects"]] == [str(project.id)]
        await ws.refused(
            "practitioner",
            "PUT",
            f"{path}/projects",
            {"project_id": str(capability.id)},
            422,
            "not_a_project",
        )

        answer = await ws.call(
            "admin",
            "PATCH",
            f"/cards/{project.id}",
            {"attributes": {"projectStatus": "completed"}},
        )
        assert answer["attributes"]["projectStatus"] == "completed"
        assert (await ws.get("reader", path))["status"] == "open"
        await ws.refused(
            "practitioner",
            "POST",
            f"{path}/submit-closure",
            {"evidence": "The project is finished"},
            409,
            "reassessment_required",
        )

        # Part of the way: one of the two levels is left and the gap stays open.
        await _confirmed(ws, capability, today, level=3, approve=False)
        half = await ws.get("reader", path)
        assert (half["status"], half["original"]["gap"]) == ("open", 2)
        assert half["progress"]["remaining_gap"] == 1
        assert half["progress"]["improvement"] == 1
        assert half["progress"]["target_met"] is False
        await ws.refused(
            "practitioner",
            "POST",
            f"{path}/submit-closure",
            {"evidence": "Nearly"},
            409,
            "target_not_met",
        )

        await _confirmed(ws, capability, today, level=4, approve=False)
        await ws.call(
            "practitioner", "POST", f"{path}/submit-closure", {"evidence": "Reassessed at 4"}
        )
        await ws.call(
            "practitioner", "POST", f"{path}/decide-closure", {"decision": "approve"}, 403
        )
        await ws.call("admin", "POST", f"{path}/decide-closure", {"decision": "approve"}, 403)
        closed = await ws.call(
            "approver", "POST", f"{path}/decide-closure", {"decision": "approve"}
        )
        assert closed["status"] == "closed"
        assert closed["original"] == gap["original"]

    async def test_a_target_changes_only_by_an_approved_revision(self, ws, capability, today):
        await _confirmed(ws, capability, today)
        gap = await _gap(ws, capability)
        path = f"/architecture-gaps/{gap['id']}"
        revision = {"target_level": 3, "source": "Board decision 12", "reason": "New priorities"}
        await ws.call("practitioner", "POST", f"{path}/target-revisions", revision, 201)
        await ws.refused(
            "practitioner", "POST", f"{path}/target-revisions", revision, 409, "revision_exists"
        )
        await _confirmed(ws, capability, today, level=3, approve=False)
        await ws.refused(
            "practitioner",
            "POST",
            f"{path}/submit-closure",
            {"evidence": "At 3"},
            409,
            "revision_waiting",
        )
        decide = f"{path}/target-revisions/decide"
        await ws.refused("approver", "POST", decide, {"decision": "reject"}, 422, "reason_required")
        shown = await ws.call(
            "approver", "POST", decide, {"decision": "reject", "note": "Keep the target"}
        )
        assert shown["target"]["level"] == 4
        await ws.call("practitioner", "POST", f"{path}/target-revisions", revision, 201)
        shown = await ws.call("approver", "POST", decide, {"decision": "approve"})
        assert shown["target"]["level"] == 3
        assert shown["original"]["target_level"] == 4
        assert shown["progress"]["target_met"] is True
        assert {r["status"] for r in shown["target_revisions"]} >= {"rejected", "approved"}

    async def test_a_coverage_gap_needs_a_finding_and_has_no_number(self, ws, capability, today):
        await _confirmed(
            ws,
            capability,
            today,
            level=None,
            target=None,
            current_coverage="not_met",
            target_criteria="Every step is recorded",
            target_source="Approved target 2028",
        )
        body = {"card_id": str(capability.id), "basis": "coverage"}
        await ws.refused(
            "practitioner", "POST", "/architecture-gaps", body, 422, "finding_required"
        )
        gap = await _gap(ws, capability, "coverage", finding="Two steps are on paper")
        assert gap["original"]["gap"] is None
        assert gap["progress"]["remaining_gap"] is None
        await ws.refused(
            "practitioner",
            "POST",
            "/architecture-gaps",
            {"card_id": str(capability.id), "basis": "maturity"},
            422,
            "no_levels",
        )

    async def test_a_withdrawn_gap_is_not_a_closed_one(self, ws, capability, today):
        await _confirmed(ws, capability, today)
        gap = await _gap(ws, capability)
        path = f"/architecture-gaps/{gap['id']}"
        await ws.call("practitioner", "POST", f"{path}/withdraw", {"reason": "Merged"}, 403)
        await ws.call("approver", "POST", f"{path}/withdraw", {"reason": "Merged with another"})
        assert (await ws.get("reader", path))["status"] == "withdrawn"
        closed = await ws.get("reader", "/architecture-gaps?status=closed")
        assert closed == []


class TestHiddenAndHeld:
    async def test_a_hidden_capability_does_not_exist(self, ws, capability, today):
        await _confirmed(ws, capability, today)
        gap = await _gap(ws, capability)
        await ws.db.execute(
            text(
                "UPDATE card_types SET role_permissions = "
                '\'{"reader": {"inventory.view": false}}\'::jsonb '
                "WHERE key = 'BusinessCapability'"
            )
        )
        from app.services.permission_service import PermissionService

        PermissionService.invalidate_type_permission_cache()
        ws.people["reader"].email = "hidden@example.com"
        await ws.get("reader", f"/cards/{capability.id}/capability-assessments", 404)
        await ws.get("reader", f"/architecture-gaps/{gap['id']}", 404)
        listed = await ws.get("reader", "/architecture-gaps")
        assert "Licensing management" not in str(listed)
        assert listed == []

    async def test_a_card_with_a_record_is_archived_not_deleted(self, ws, capability, today):
        await _confirmed(ws, capability, today)
        refused = await ws.call("admin", "DELETE", f"/cards/{capability.id}", status=None)
        assert await ws.db.get(Card, capability.id) is not None
        assert "detail" in refused
        free = await ws.card("BusinessCapability", "Nothing recorded")
        await ws.call("admin", "DELETE", f"/cards/{free.id}")
