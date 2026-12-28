"""One assessment and one board decision for a project (WP-1 to WP-3).

[FORK]
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.models.app_settings import AppSettings
from app.models.architecture_assessment import (
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
)
from app.models.ea_review_applicability import EaReviewApplicability
from app.models.role import Role
from app.models.todo import Todo
from app.services import governance_settings
from app.services.govorg_reports.change import ALIGNMENT_CRITERIA
from tests.conftest import auth_headers, create_user

VALUE = "/reports/govorg/executive-value"
TODAY = datetime.now(timezone.utc).date()
SOON = (TODAY + timedelta(days=30)).isoformat()
READ = {
    "inventory.view": True,
    "reports.ea_dashboard": True,
    "reports.executive_dashboard": True,
    "assessments.view": True,
    "arb.view": True,
}
BOARD = {
    "raiser": {**READ, "arb.manage": True},
    "chair": {**READ, "arb.decide": True},
    "secretary": {**READ, "arb.record_decision": True},
    "confirmer": {**READ, "arb.confirm_record": True},
    "auditor": {**READ, "arb.void_decision": True},
    "verifier": {**READ, "governance.verify_implementation": True},
    "worker": READ,
}


@pytest.fixture
async def board(ws):
    """The people of the board, and the connected workflow switched on."""
    for name, permissions in BOARD.items():
        ws.db.add(Role(key=f"b_{name}", label=name, permissions=permissions, color="#757575"))
        await ws.db.flush()
        user = await create_user(ws.db, email=f"{name}@board.test", role=f"b_{name}")
        ws.people[name], ws.headers[name] = user, auth_headers(user)
    await _switch(ws, True)
    return ws


async def _switch(ws, active: bool, on: date | None = None):
    row = await ws.db.get(AppSettings, "default")
    if row is None:
        row = AppSettings(id="default", general_settings={})
        ws.db.add(row)
    general = dict(row.general_settings or {})
    held = governance_settings.workflow_of(general)
    at = f"{(on or TODAY).isoformat()}T00:00:00+00:00"
    step = {"active": active, "at": at, "by": "A", "reason": "r"}
    general[governance_settings.WORKFLOW] = {"active": active, "history": [*held.history, step]}
    row.general_settings = general
    await ws.db.flush()


async def _project(ws, need: str | None = "required", start="2026-06-01", status="active"):
    values = {"projectStatus": status, "startDate": start}
    project = await ws.card("Project", f"Project {uuid.uuid4().hex[:6]}", values)
    if need:
        ws.db.add(
            EaReviewApplicability(
                card_id=project.id,
                decision=need,
                criteria_reference="C",
                justification="J",
                decided_at=datetime.now(timezone.utc),
            )
        )
    await ws.db.flush()
    return project


async def _assessment(ws, project, status="reviewed", result="compliant", reviewed_on=None):
    at = datetime.combine(reviewed_on or TODAY, datetime.min.time(), timezone.utc)
    row = ArchitectureAssessment(
        kind="project_alignment",
        title="Alignment",
        scope="Whole project",
        as_of=TODAY,
        subject_card_id=project.id,
        rule_version="v",
        status=status,
        created_by=ws.people["practitioner"].id,
        reviewed_by=ws.people["reviewer"].id if status == "reviewed" else None,
        reviewed_at=at if status == "reviewed" else None,
        signatures=[],
    )
    ws.db.add(row)
    await ws.db.flush()
    for position, criterion in enumerate(ALIGNMENT_CRITERIA):
        ws.db.add(
            ArchitectureAssessmentItem(
                assessment_id=row.id,
                criterion=criterion,
                result=result,
                evidence="E",
                sort_order=position,
            )
        )
    await ws.db.flush()
    return row


async def _raise(ws, project, assessment=None, **more) -> str:
    body = {"title": "Review", "subject_card_id": str(project.id), **more}
    if assessment is not None:
        body["assessment_id"] = str(assessment.id)
    return (await ws.call("raiser", "POST", "/arb", body, 201))["id"]


def _condition(ws, **changes):
    return {
        "text": "Publish the interface",
        "evidence_required": "Approved interface document",
        "owner_id": str(ws.people["worker"].id),
        "due_date": SOON,
        "criterion": "reuse",
        **changes,
    }


def _decision(outcome="approved", **more):
    return {"outcome": outcome, "reason": "Agreed", **more}


async def _value_of(ws, project) -> dict:
    found = await ws.get("chair", VALUE)
    return next(p for p in found["projects"] if p["id"] == str(project.id))


class TestOneDecision:
    async def test_the_board_decides_both_records(self, board):
        project = await _project(board)
        row = await _assessment(board, project)
        rid = await _raise(board, project, row)
        body = await board.call("chair", "POST", f"/arb/{rid}/decide", _decision())
        assert body["status"] == "approved"
        assert body["governance"]["assessment"]["status"] == "approved"
        assert body["governance"]["warnings"] == []
        found = await _value_of(board, project)
        assert (found["outcome"], found["alignment"]) == ("approved", "approved")
        assert (found["gate"], found["approval"]) == ("approved_late", "valid")

    @pytest.mark.parametrize(
        ("need", "status", "code"),
        [
            (None, "reviewed", "applicability_undetermined"),
            ("required", None, "assessment_required"),
            ("required", "draft", "assessment_not_reviewed"),
            ("required", "submitted", "assessment_not_reviewed"),
        ],
    )
    async def test_what_an_approval_needs(self, board, need, status, code):
        project = await _project(board, need)
        row = await _assessment(board, project, status) if status else None
        rid = await _raise(board, project, row)
        path = f"/arb/{rid}/decide"
        await board.refused("chair", "POST", path, _decision(), 409, code)
        assert (await board.get("chair", f"/arb/{rid}"))["governance"]["missing"] == [code]

    async def test_a_rejection_needs_no_assessment(self, board):
        project = await _project(board)
        rid = await _raise(board, project)
        body = await board.call("chair", "POST", f"/arb/{rid}/decide", _decision("rejected"))
        assert body["status"] == "rejected"

    async def test_an_exempt_project_may_be_approved_with_a_warning(self, board):
        project = await _project(board, "not_required")
        rid = await _raise(board, project)
        body = await board.call("chair", "POST", f"/arb/{rid}/decide", _decision())
        assert body["governance"]["warnings"] == ["exempt_decided"]

    async def test_open_findings_prevent_a_plain_approval(self, board):
        project = await _project(board)
        rid = await _raise(board, project, await _assessment(board, project, result="not_assessed"))
        path = f"/arb/{rid}/decide"
        await board.refused("chair", "POST", path, _decision(), 409, "unresolved_findings")
        held = await board.get("chair", f"/arb/{rid}")
        assert (held["status"], held["governance"]["assessment"]["status"]) == (
            "scheduled",
            "reviewed",
        )

    async def test_only_the_named_authority_decides(self, board):
        project = await _project(board)
        rid = await _raise(board, project, await _assessment(board, project))
        for who in ("admin", "raiser"):
            await board.call(who, "POST", f"/arb/{rid}/decide", _decision(), 403)

    async def test_the_reviewer_of_the_assessment_does_not_decide(self, board):
        project = await _project(board)
        row = await _assessment(board, project)
        row.reviewed_by = board.people["chair"].id
        rid = await _raise(board, project, row)
        assert (await board.get("chair", f"/arb/{rid}"))["actions"]["decide"] is False
        path = f"/arb/{rid}/decide"
        await board.refused("chair", "POST", path, _decision(), 403, "not_independent")

    async def test_the_separate_approval_is_closed(self, board):
        project = await _project(board)
        row = await _assessment(board, project)
        path = f"/architecture-assessments/{row.id}/decide"
        body = {"decision": "approved"}
        await board.refused("approver", "POST", path, body, 409, "decided_by_board")
        await _switch(board, False, TODAY + timedelta(days=1))
        await board.call("approver", "POST", path, body)

    async def test_a_deferral_can_return_the_assessment(self, board):
        project = await _project(board)
        rid = await _raise(board, project, await _assessment(board, project))
        body = {"reason": "Clarify the data", "return_assessment": True}
        found = await board.call("chair", "POST", f"/arb/{rid}/defer", body)
        assert found["status"] == "deferred"
        assert found["governance"]["assessment"]["status"] == "draft"

    async def test_an_assessment_belongs_to_one_review_of_its_project(self, board):
        project, other = await _project(board), await _project(board)
        row = await _assessment(board, project)
        rid = await _raise(board, project, row)
        link = {"assessment_id": str(row.id)}
        second = await _raise(board, project)
        await board.refused(
            "raiser", "PUT", f"/arb/{second}/assessment", link, 409, "assessment_taken"
        )
        third = await _raise(board, other)
        await board.refused(
            "raiser", "PUT", f"/arb/{third}/assessment", link, 422, "subject_differs"
        )
        freed = await board.call("raiser", "PUT", f"/arb/{rid}/assessment", {"assessment_id": None})
        assert freed["governance"]["assessment"] is None


class TestNewVersion:
    async def test_a_rejected_assessment_is_kept(self, board):
        project = await _project(board)
        row = await _assessment(board, project)
        rid = await _raise(board, project, row)
        await board.call("chair", "POST", f"/arb/{rid}/decide", _decision("rejected"))
        path = f"/architecture-assessments/{row.id}"
        body = {"title": "Other"}
        await board.refused("practitioner", "PATCH", path, body, 409, "start_new_version")
        copy = await board.call("practitioner", "POST", f"{path}/new-version", status=201)
        assert copy["status"] == "draft" and len(copy["items"]) == len(ALIGNMENT_CRITERIA)
        assert (await board.get("chair", path))["decision_note"] == "Agreed"
        await board.refused("practitioner", "POST", f"{path}/new-version", None, 409, "open_exists")


class TestEarlierApproval:
    async def _again(self, ws, project, outcome, **more):
        rid = await _raise(ws, project, await _assessment(ws, project))
        return rid, _decision(outcome, **more)

    async def test_an_approval_nobody_named_still_needs_a_statement(self, board):
        project = await _project(board, start="2027-06-01", status="approved")
        first = await _raise(board, project, await _assessment(board, project))
        await board.call("chair", "POST", f"/arb/{first}/decide", _decision())
        second, body = await self._again(board, project, "rejected")
        path = f"/arb/{second}/decide"
        await board.refused("chair", "POST", path, body, 422, "earlier_approval_required")
        body["earlier_approval"] = "remains_valid"
        found = await board.call("chair", "POST", path, body)
        assert found["earlier"]["id"] == first and found["earlier"]["in_force"] is True
        assert (await _value_of(board, project))["outcome"] == "approved"

    async def test_a_replaced_approval_takes_its_assessment_with_it(self, board):
        project = await _project(board)
        first = await _raise(board, project, await _assessment(board, project))
        await board.call("chair", "POST", f"/arb/{first}/decide", _decision())
        second, body = await self._again(
            board, project, "rejected", earlier_approval="no_longer_valid"
        )
        await board.call("chair", "POST", f"/arb/{second}/decide", body)
        old = await board.get("chair", f"/arb/{first}")
        assert old["governance"]["assessment"]["status"] == "superseded"
        assert (await _value_of(board, project))["approval"] == "replaced"
        await board.call("auditor", "POST", f"/arb/{second}/void", {"reason": "Wrong project"})
        old = await board.get("chair", f"/arb/{first}")
        assert old["in_force"] is True
        assert old["governance"]["assessment"]["status"] == "approved"


class TestConditions:
    async def _conditional(self, ws, **changes):
        project = await _project(ws)
        row = await _assessment(ws, project, result="not_assessed")
        rid = await _raise(ws, project, row)
        body = _decision("conditional", conditions=[_condition(ws, **changes)])
        return project, await ws.call("chair", "POST", f"/arb/{rid}/decide", body)

    async def test_an_approval_with_conditions_needs_one(self, board):
        project = await _project(board)
        rid = await _raise(board, project, await _assessment(board, project))
        path = f"/arb/{rid}/decide"
        for conditions, code in (
            ([], "conditions_required"),
            ([_condition(board, evidence_required=" ")], "condition_incomplete"),
            ([_condition(board, owner_id=None)], "condition_incomplete"),
            ([_condition(board, due_date="2020-01-01")], "condition_due_date"),
            (
                [_condition(board, owner_id=str(board.people["outsider"].id))],
                "condition_owner_no_access",
            ),
        ):
            body = _decision("conditional", conditions=conditions)
            await board.refused("chair", "POST", path, body, 422, code)

    async def test_it_closes_only_by_independent_verification(self, board):
        project, review = await self._conditional(board)
        (condition,) = review["conditions"]
        assert (condition["state"], condition["owner"]["id"]) == (
            "open",
            str(board.people["worker"].id),
        )
        base = f"/arb_cond/{condition['id']}"
        work = await board.get("worker", f"{base}/implementation")
        action = work["actions"][0]["id"]
        proof = {"note": "Done", "evidence": [{"kind": "reference", "text": "Letter 5"}]}
        await board.call("worker", "POST", f"{base}/actions/{action}/complete", proof)
        await board.call("worker", "POST", f"{base}/implementation/submit", {"note": "Ready"})
        after = await board.get("chair", f"/arb/{review['id']}")
        assert after["conditions"][0]["state"] == "awaiting_verification"
        check = {
            "outcome": "verified",
            "attestation": {"examined": "Letter", "demonstrates": "Published", "confirmed": True},
        }
        await board.call("verifier", "POST", f"{base}/implementation/verify", check)
        after = await board.get("chair", f"/arb/{review['id']}")
        assert after["status"] == "conditional"
        assert after["conditions"][0]["state"] == "closed"
        found = await board.get("chair", VALUE)
        assert found["conditions"]["closed_early"] == 1
        assert found["conditions"]["closure_pct"] is None
        # The board's own implementation plan is another record (Q8).
        plan = await board.get("raiser", f"/arb/{review['id']}/implementation")
        assert plan["actions"] == []

    async def test_a_waiver_needs_authority_and_a_reason(self, board):
        _, review = await self._conditional(board)
        path = f"/arb/{review['id']}/conditions/{review['conditions'][0]['id']}/waive"
        await board.call("raiser", "POST", path, {"reason": "x"}, 403)
        await board.refused("chair", "POST", path, {"reason": " "}, 422, "reason_required")
        found = await board.call("chair", "POST", path, {"reason": "Scope removed"})
        assert found["conditions"][0]["state"] == "waived"
        left = await board.db.execute(select(Todo).where(Todo.source_kind == "arb_cond"))
        assert left.scalars().all() == []
        figures = (await board.get("chair", VALUE))["conditions"]
        assert (figures["waived"], figures["closed"]) == (1, 0)

    async def test_the_work_goes_on_after_deactivation(self, board):
        _, review = await self._conditional(board)
        await _switch(board, False, TODAY + timedelta(days=1))
        body = {"title": "Changed"}
        await board.refused("raiser", "PATCH", f"/arb/{review['id']}", body, 409, "review_decided")
        condition = review["conditions"][0]["id"]
        change = {"due_date": (TODAY + timedelta(days=60)).isoformat(), "reason": "Agreed"}
        path = f"/arb_cond/{condition}/implementation/due-date"
        work = await board.call("raiser", "PUT", path, change)
        assert work["implementation"]["original_due_date"] == SOON
        assert work["actions"][0]["due_date"] == change["due_date"]


class TestRecorded:
    def _minutes(self, ws, on: date, **more):
        return _decision(
            decided_on=on.isoformat(),
            decision_makers=[{"name": "Committee"}],
            evidence=[{"kind": "reference", "text": "Minutes 3"}],
            **more,
        )

    async def test_from_before_the_activation_needs_no_assessment(self, board):
        project = await _project(board, start="2026-04-01")
        rid = await _raise(board, project)
        body = self._minutes(board, date(2026, 3, 10))
        await board.call("secretary", "POST", f"/arb/{rid}/record", body)
        assert (await _value_of(board, project))["gate"] == "review_overdue"
        await board.call("confirmer", "POST", f"/arb/{rid}/confirm", {"decision": "confirm"})
        found = await _value_of(board, project)
        assert (found["gate"], found["reviewed_on"]) == ("approved", "2026-03-10")
        assert "decided_without_assessment" in found["warnings"]

    async def test_it_is_no_way_around_the_workflow(self, board):
        project = await _project(board)
        rid = await _raise(board, project)
        path = f"/arb/{rid}/record"
        body = self._minutes(board, TODAY)
        await board.refused("secretary", "POST", path, body, 409, "assessment_required")


class TestSettings:
    PATH = "/settings/project-governance"

    async def test_activation_and_date_are_changed_apart(self, board):
        await _switch(board, False)
        await board.call("chair", "GET", self.PATH, status=403)
        path = f"{self.PATH}/effective-date"
        body = {"effective_date": "2027-01-01", "basis": "Decision 7", "reason": "Agreed"}
        found = await board.call("admin", "PATCH", path, body)
        assert (found["active"], found["effective_date"]) == (False, "2027-01-01")
        path = f"{self.PATH}/activation"
        await board.refused("admin", "PATCH", path, {"active": True}, 422, "reason_required")
        found = await board.call("admin", "PATCH", path, {"active": True, "reason": "Go"})
        assert found["active"] is True and found["activation_history"][-1]["reason"] == "Go"

    async def test_without_a_decision_maker_it_stays_off(self, ws):
        body = {"active": True, "reason": "Go"}
        path = f"{self.PATH}/activation"
        await ws.refused("admin", "PATCH", path, body, 409, "no_decision_maker")


async def test_an_older_project_is_a_group_of_its_own(board):
    old, called = await _project(board, None), await _project(board)
    row = await board.db.get(AppSettings, "default")
    row.general_settings = {
        **row.general_settings,
        governance_settings.EFFECTIVE_DATE: {"date": "2026-07-01", "basis": "D", "history": []},
    }
    await board.db.flush()
    found = await board.get("chair", VALUE)
    assert (found["governance"]["predates"], found["governance"]["required"]) == (1, 1)
    assert found["governance"]["on_time_pct"] is None
    assert found["gate"]["confirmed_bypass"] == 0
    for project, review in ((old, "predates"), (called, "ungoverned")):
        listed = next(p for p in found["projects"] if p["id"] == str(project.id))
        assert (listed["review"], listed["gate"], listed["late"]) == (review, "predates", None)
