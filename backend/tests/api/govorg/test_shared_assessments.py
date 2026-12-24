"""The shared assessment store through the acceptance scenarios of FC05."""

from __future__ import annotations

import uuid
from datetime import timedelta

import pytest

from app.models.architecture_assessment import ArchitectureAssessment
from app.services import assessment_kinds
from app.services.govorg_reports.change import ALIGNMENT_CRITERIA
from tests.api.govorg.test_reports import _hide, _row

STORE = "/architecture-assessments"


async def _create(ws, today, kind, subject=None, related=None, who="practitioner", **more):
    body = {
        "kind": kind,
        "title": f"{kind} of the quarter",
        "scope": "The whole subject",
        "as_of": today.isoformat(),
        **more,
    }
    if subject is not None:
        body["subject_card_id"] = str(subject.id)
    if related is not None:
        body["related_card_id"] = str(related.id)
    return (await ws.call(who, "POST", STORE, body, 201))["id"]


async def _answer(ws, found, results: dict[str, str]):
    for order, (criterion, result) in enumerate(results.items()):
        body = {"criterion": criterion, "result": result, "sort_order": order}
        if result != "not_assessed":
            body["evidence"] = "Reviewed with the owner"
        await ws.call("practitioner", "POST", f"{STORE}/{found}/items", body, 201)


async def _change(ws, found, criterion, result):
    items = (await ws.get("practitioner", f"{STORE}/{found}"))["items"]
    item = next(i for i in items if i["criterion"] == criterion)
    body = {"result": result, "evidence": "Reviewed again"}
    await ws.call("practitioner", "PATCH", f"{STORE}/{found}/items/{item['id']}", body)


async def _decide(ws, found, decision="approved", note=None, status=200):
    await ws.call("practitioner", "POST", f"{STORE}/{found}/submit")
    await ws.call("reviewer", "POST", f"{STORE}/{found}/review", {"decision": "accept"})
    return await ws.call(
        "approver",
        "POST",
        f"{STORE}/{found}/decide",
        {"decision": decision, **({"note": note} if note else {})},
        status,
    )


class TestSteps:
    async def test_prepared_reviewed_and_decided_by_three_people(self, ws, sample, today):
        body = {"kind": "standards", "title": "T", "scope": "S", "as_of": today.isoformat()}
        for who in ("reader", "reviewer", "approver", "admin"):
            await ws.call(who, "POST", STORE, body, 403)
        found = await _create(ws, today, "standards")
        path = f"{STORE}/{found}"
        await ws.refused("practitioner", "POST", f"{path}/submit", None, 422, "no_items")
        bare = {"criterion": "Naming", "result": "compliant"}
        await ws.refused("practitioner", "POST", f"{path}/items", bare, 422, "evidence_required")
        bare["result"] = "not_applicable"
        await ws.refused("practitioner", "POST", f"{path}/items", bare, 422, "reason_required")
        bare["result"] = "approved_exception"
        await ws.refused("practitioner", "POST", f"{path}/items", bare, 422, "exception_required")
        await _answer(ws, found, {"Naming": "compliant"})
        await ws.call("practitioner", "POST", f"{path}/submit")
        await ws.refused("practitioner", "PATCH", path, {"title": "Changed"}, 409, "not_editable")
        await ws.call("practitioner", "POST", f"{path}/review", {"decision": "accept"}, 403)
        await ws.refused(
            "approver", "POST", f"{path}/decide", {"decision": "approved"}, 409, "not_reviewed"
        )
        await ws.call("reviewer", "POST", f"{path}/review", {"decision": "accept"})
        await ws.call("admin", "POST", f"{path}/decide", {"decision": "approved"}, 403)
        # The same person may hold both rights, never both parts.
        await ws.role(
            "reviewer",
            {"inventory.view": True, "assessments.view": True, "governance.approve_step": True},
        )
        await ws.refused(
            "reviewer", "POST", f"{path}/decide", {"decision": "approved"}, 403, "not_independent"
        )
        done = await ws.call("approver", "POST", f"{path}/decide", {"decision": "approved"})
        assert done["status"] == "approved"
        assert [s["step"] for s in done["signatures"]] == [
            *("prepared", "submitted", "reviewed", "approved"),
        ]

    async def test_a_new_approval_replaces_the_one_of_the_same_scope(self, ws, sample, today):
        first = await _create(ws, today, "standards")
        await _answer(ws, first, {"Naming": "compliant"})
        await _decide(ws, first)
        second = await _create(ws, today, "standards")
        await _answer(ws, second, {"Naming": "non_compliant"})
        await _decide(ws, second, "conditional", "Rename by June")
        rows = {r["id"]: r["status"] for r in await _list(ws)}
        assert rows == {first: "superseded", second: "conditional"}

    async def test_a_hidden_subject_hides_the_assessment(self, ws, sample, today):
        found = await _create(ws, today, "ai_readiness", sample["uc1"])
        await _hide(ws, "AIUseCase")
        await ws.get("reader", f"{STORE}/{found}", 404)
        assert await _list(ws, "reader") == []


async def _list(ws, who="practitioner") -> list[dict]:
    found = await ws.get(who, STORE)
    return found["items"] if isinstance(found, dict) else found


class TestProjectAlignment:
    """AC-01: assess a proposed digital project."""

    async def test_open_criteria_prevent_an_unconditional_approval(self, ws, sample, today):
        await ws.call(
            "practitioner",
            "POST",
            STORE,
            {
                "kind": "project_alignment",
                "title": "T",
                "scope": "S",
                "as_of": today.isoformat(),
                "subject_card_id": str(sample["app1"].id),
            },
            422,
        )
        found = await _create(ws, today, "project_alignment", sample["prj1"])
        some = dict.fromkeys(ALIGNMENT_CRITERIA[:-1], "compliant")
        await _answer(ws, found, some)
        path = f"{STORE}/{found}"
        await ws.refused("practitioner", "POST", f"{path}/submit", None, 422, "criteria_missing")
        await _answer(ws, found, {ALIGNMENT_CRITERIA[-1]: "not_assessed"})
        await ws.call("practitioner", "POST", f"{path}/submit")
        await ws.call("reviewer", "POST", f"{path}/review", {"decision": "accept"})
        await ws.refused(
            "approver",
            "POST",
            f"{path}/decide",
            {"decision": "approved"},
            409,
            "unresolved_findings",
        )
        await ws.refused(
            "approver",
            "POST",
            f"{path}/decide",
            {"decision": "conditional"},
            422,
            "reason_required",
        )
        before = dict(sample["prj1"].attributes)
        done = await ws.call(
            "approver",
            "POST",
            f"{path}/decide",
            {"decision": "conditional", "note": "Check the standards before the design"},
        )
        assert done["status"] == "conditional"
        # An architecture decision is no funding, procurement or start of the project.
        await ws.db.refresh(sample["prj1"])
        assert sample["prj1"].attributes == before
        assert sample["prj1"].architecture_state == "current"

    async def test_alignment_is_not_claimed_without_the_facts(self, ws, today):
        project = await ws.card("Project", "Isolated project", {"projectStatus": "proposed"})
        found = await _create(ws, today, "project_alignment", project)
        await _answer(ws, found, dict.fromkeys(ALIGNMENT_CRITERIA, "compliant"))
        path = f"{STORE}/{found}/submit"
        await ws.refused("practitioner", "POST", path, None, 422, "no_trace")
        objective = await ws.card("Objective", "Any objective")
        await ws.link(project, 23, objective)
        # Using a card is no change.
        cloud = await ws.card("CloudEnvironment", "Any cloud")
        await ws.link(project, 286, cloud)
        await ws.refused("practitioner", "POST", path, None, 422, "no_change")
        application = await ws.card("Application", "Any application")
        await ws.link(project, 681, application)
        await ws.call("practitioner", "POST", path)


class TestEvidencePack:
    """AC-04: the mapping alone proves nothing."""

    async def test_only_an_approved_card_answers_a_requirement(self, ws, sample, today):
        empty = await ws.get("reader", "/reports/govorg/dga-evidence")
        assert empty["summary"]["source_items"] == empty["summary"]["mapped"] == 734
        assert empty["summary"]["not_assessed"] == 734
        assert empty["summary"]["readiness_pct"] is None
        keys = [r["id"] for r in empty["requirements"][:3]]

        found = await _create(ws, today, "dga_evidence")
        path = f"{STORE}/{found}/requirements"
        answer = {"criteria": keys[:1], "result": "compliant", "evidence": "Approved register"}
        await ws.refused("practitioner", "PUT", path, answer, 422, "artifact_required")
        draft = str(sample["gap1"].id)
        await ws.refused(
            "practitioner", "PUT", path, {**answer, "card_id": draft}, 422, "artifact_required"
        )
        await ws.refused(
            "practitioner",
            "PUT",
            path,
            {**answer, "criteria": ["Invented"]},
            422,
            "unknown_requirement",
        )
        answer["card_id"] = str(sample["app1"].id)
        await ws.call("practitioner", "PUT", path, answer, 204)
        missing = {"criteria": keys[1:2], "result": "non_compliant", "evidence": "No artifact yet"}
        await ws.call("practitioner", "PUT", path, missing, 204)

        prepared = await ws.get("reader", "/reports/govorg/dga-evidence?draft=true")
        assert prepared["summary"]["evidenced"] == 1
        assert prepared["summary"]["readiness_pct"] is None, "nobody approved it yet"
        assert (await ws.get("reader", "/reports/govorg/dga-evidence"))["pack"] is None

        await _decide(ws, found)
        pack = await ws.get("reader", "/reports/govorg/dga-evidence")
        assert (pack["summary"]["applicable"], pack["summary"]["readiness_pct"]) == (2, 50.0)
        # An artifact that is no longer approved is no evidence any more.
        sample["app1"].approval_status = "BROKEN"
        await ws.db.flush()
        pack = await ws.get("reader", "/reports/govorg/dga-evidence")
        assert pack["summary"]["readiness_pct"] == 0.0


class TestCardAssessments:
    @pytest.mark.parametrize("swap", [False, True])
    async def test_a_pair_is_one_subject(self, ws, sample, today, swap):
        one, two = sample["app1"], sample["app2"]
        pair = (two, one) if swap else (one, two)
        await ws.refused(
            "practitioner",
            "POST",
            STORE,
            {
                "kind": "application_overlap",
                "title": "T",
                "scope": "S",
                "as_of": today.isoformat(),
                "subject_card_id": str(one.id),
            },
            422,
            "pair_required",
        )
        found = await _create(ws, today, "application_overlap", *pair)
        row = await ws.db.get(ArchitectureAssessment, uuid.UUID(found))
        assert str(row.subject_card_id) < str(row.related_card_id)
        answers = dict.fromkeys(assessment_kinds.CRITERIA["application_overlap"], "non_compliant")
        await _answer(ws, found, answers)
        path = f"{STORE}/{found}"
        await ws.refused(
            "practitioner", "POST", f"{path}/submit", None, 422, "recommendation_required"
        )
        await ws.call("practitioner", "PATCH", path, {"recommendation": "consolidate"})
        await ws.refused(
            "practitioner", "POST", f"{path}/submit", None, 422, "function_not_confirmed"
        )
        await _change(ws, found, "overlap_function", "compliant")
        await _decide(ws, found)
        report = await ws.get("reader", "/reports/govorg/application-overlap")
        assert report["pairs"][0]["assessment"]["recommendation"] == "consolidate"
        assert report["summary"]["decided"] == 1

    async def test_open_source_needs_a_verified_licence(self, ws, sample, today):
        """AC-07."""
        found = await _create(ws, today, "open_source", sample["tp4"])
        criteria = assessment_kinds.CRITERIA["open_source"]
        await _answer(ws, found, dict.fromkeys(criteria, "compliant"))
        path = f"{STORE}/{found}/submit"
        await ws.refused("practitioner", "POST", path, None, 422, "license_unknown")
        sample["tp4"].attributes = {
            **sample["tp4"].attributes,
            "licenseReference": "Commercial contract 12",
        }
        await ws.db.flush()
        await _decide(ws, found)
        report = await ws.get("reader", "/reports/govorg/open-source")
        product = _row(report["products"], "Sample Search Engine 4 (fictional)")
        assert product["assessment"]["status"] == "approved"

    async def test_an_agent_without_a_boundary_stops_an_ai_use_case(self, ws, sample, today):
        """AC-08."""
        found = await _create(ws, today, "ai_readiness", sample["uc3"])
        criteria = assessment_kinds.CRITERIA["ai_readiness"]
        await _answer(ws, found, dict.fromkeys(criteria, "compliant"))
        path = f"{STORE}/{found}/submit"
        await ws.refused("practitioner", "POST", path, None, 422, "agent_boundary_missing")
        sample["ag2"].attributes = {
            **sample["ag2"].attributes,
            "humanOversight": "humanApprovalRequired",
            "executionBoundaries": "Only records of the reviewed list",
        }
        await ws.db.flush()
        await _change(ws, found, "ai_evaluation", "not_assessed")
        answer = await _decide(ws, found, status=409)
        assert answer["detail"]["code"] == "unresolved_findings"
        await ws.call(
            "approver",
            "POST",
            f"{STORE}/{found}/decide",
            {"decision": "conditional", "note": "Evaluate before production"},
        )

    async def test_a_security_assessment_names_a_securable_card(self, ws, sample, today):
        body = {
            "kind": "security_alignment",
            "title": "T",
            "scope": "S",
            "as_of": today.isoformat(),
            "subject_card_id": str(sample["obj1"].id),
        }
        await ws.refused("practitioner", "POST", STORE, body, 422, "wrong_subject")
        found = await _create(ws, today, "security_alignment", sample["ent1"])
        criteria = assessment_kinds.CRITERIA["security_alignment"]
        await _answer(ws, found, dict.fromkeys(criteria, "compliant"))
        await _decide(ws, found)
        report = await ws.get("reader", "/reports/govorg/security-alignment")
        assert _row(report["assets"], sample["ent1"].name)["assessment"]["status"] == "approved"


class TestExecutiveValue:
    async def test_a_decision_moves_the_figures(self, ws, sample, today):
        """AC-05: the denominators stay visible beside each percentage."""
        found = await _create(ws, today, "project_alignment", sample["prj1"])
        answers = dict.fromkeys(ALIGNMENT_CRITERIA, "compliant")
        await _answer(ws, found, {**answers, ALIGNMENT_CRITERIA[-1]: "not_assessed"})
        await _decide(ws, found, "conditional", "Close the open criterion")
        value = await ws.get("admin", "/reports/govorg/executive-value")
        assert value["alignment"] == {
            "assessed": 1,
            "assessed_pct": 50.0,
            "approved": 0,
            "conditional": 1,
            "rejected": 0,
            "not_assessed": 1,
        }
        kpi = sample["kpi1"]
        kpi.attributes = {**kpi.attributes, "actualValue": 95}
        other = sample["kpi2"]
        other.attributes = {k: v for k, v in other.attributes.items() if k != "actualValue"}
        await ws.db.flush()
        value = await ws.get("admin", "/reports/govorg/executive-value")
        assert value["kpi_summary"] == {"kpis": 2, "assessed": 1, "met": 1, "met_pct": 100.0}


async def test_an_exception_backs_a_result_only_while_it_holds(ws, sample, today):
    from tests.api.govorg.test_standards import _exception, _standard

    standard = await _standard(ws, "Databases", "restricted", product_category="dbms")
    waiver = await _exception(ws, standard, sample["sv3"], expiry_date=today + timedelta(days=30))
    found = await _create(ws, today, "standards")
    item = {
        "criterion": "Database of the old system",
        "result": "approved_exception",
        "card_id": str(sample["app1"].id),
        "exception_id": str(waiver.id),
    }
    path = f"{STORE}/{found}/items"
    await ws.refused("practitioner", "POST", path, item, 422, "exception_required")
    item["card_id"] = str(sample["sv3"].id)
    await ws.call("practitioner", "POST", path, item, 201)
    waiver.expiry_date = today - timedelta(days=1)
    await ws.db.flush()
    await ws.refused(
        "practitioner", "POST", f"{STORE}/{found}/submit", None, 422, "exception_required"
    )
