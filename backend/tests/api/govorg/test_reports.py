"""The GovOrg reports: figures on the fictional organization, on an empty workspace,
for a reader who may not see everything, and for one who may not see amounts."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from sqlalchemy import event, text

from app.models.architecture_assessment import (
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
)
from app.services import semantics
from app.services.permission_service import PermissionService

BASE = "/reports/govorg"
REPORTS = (
    "strategic-coverage",
    *("strategy-contribution", "mandates", "capabilities", "time", "replacements", "changes"),
    *("technology-exposure", "cloud", "data-ownership", "data-model-trace", "integration"),
    *("inventory-readiness", "digitization", "application-overlap", "open-source"),
    *("infrastructure-concentration", "security-alignment", "ai-readiness", "dga-evidence"),
)
VIEWS = ("journeys", "mandates", "hosting", "security", "modules", "circuits")


def _names(rows) -> list[str]:
    return [row["name"] for row in rows]


def _row(rows, name: str) -> dict:
    return next(row for row in rows if row["name"] == name)


def _percentages(value, path="") -> dict[str, object]:
    found = {}
    if isinstance(value, dict):
        for key, inner in value.items():
            if key.endswith("pct"):
                found[f"{path}/{key}"] = inner
            found.update(_percentages(inner, f"{path}/{key}"))
    return found


async def _assess(ws, subject, status: str, results: list[str], about=None) -> None:
    """An architecture assessment of one card, as the store would leave it."""
    row = ArchitectureAssessment(
        kind="standards",
        title="Assessment",
        scope="Whole mandate",
        as_of=date(2026, 11, 1),
        subject_card_id=subject.id,
        rule_version="1",
        status=status,
        signatures=[],
    )
    ws.db.add(row)
    await ws.db.flush()
    ws.db.add_all(
        ArchitectureAssessmentItem(
            assessment_id=row.id,
            sort_order=order,
            criterion=f"Criterion {order}",
            card_id=(about or subject).id,
            result=result,
        )
        for order, result in enumerate(results)
    )
    await ws.db.flush()


async def _hide(ws, *types: str) -> None:
    """The reader role may no longer see these card types."""
    for key in types:
        await ws.db.execute(
            text(
                "UPDATE card_types SET role_permissions = "
                '\'{"reader": {"inventory.view": false}}\'::jsonb WHERE key = :key'
            ),
            {"key": key},
        )
    PermissionService.invalidate_type_permission_cache()


class TestEveryReport:
    async def test_an_empty_workspace_invents_no_figure(self, ws):
        """FC05: nothing recorded is unknown, never zero or complete."""
        for name in REPORTS:
            found = await ws.get("reader", f"{BASE}/{name}")
            invented = {k: v for k, v in _percentages(found).items() if v is not None}
            assert invented == {}, name
        for view in VIEWS:
            assert (await ws.get("reader", f"{BASE}/views/{view}"))["rows"] == []

    async def test_who_may_open_them(self, ws):
        for name in (*REPORTS, "executive-value"):
            await ws.get("outsider", f"{BASE}/{name}", 403)
        # The executive figures and the assessments ask for more than the reports.
        await ws.get("reader", f"{BASE}/executive-value", 403)
        await ws.get("reader", f"{BASE}/views/unknown", 422)
        semantics.use_profile(None)
        for name in REPORTS:
            await ws.get("admin", f"{BASE}/{name}", 404)

    async def test_a_hidden_card_is_not_named_anywhere(self, ws, sample):
        await _hide(ws, "Application", "Server", "Project", "DataObject", "Objective")
        secret = [
            card.name
            for card in sample.values()
            if card.type in ("Application", "Server", "Project", "DataObject", "Objective")
        ]
        paths = [*(f"{BASE}/{n}" for n in REPORTS), *(f"{BASE}/views/{v}" for v in VIEWS)]
        for path in paths:
            shown = str(await ws.get("reader", path))
            leaked = [name for name in secret if f"'{name}'" in shown]
            assert leaked == [], path
        await ws.get("reader", f"{BASE}/project-alignment/{sample['prj1'].id}", 404)
        everything = str(await ws.get("admin", f"{BASE}/time"))
        assert "Licensing Platform" in everything


class TestStrategy:
    async def test_direct_and_inherited_contribution(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/strategy-contribution")
        row = _row(found["objectives"], "Improve beneficiary satisfaction")
        assert row["status"] == "evidenced"
        assert row["projects"][0]["paths"][0]["initiative"]["name"].startswith("Digital")
        assert row["kpis"][0]["actual"] == 82
        assert found["summary"]["projects_traced"] == 2

        # Without its project the objective only inherits; without anything it is not assessed.
        await ws.db.execute(
            text("DELETE FROM relations WHERE source_id IN (:a, :b)"),
            {"a": sample["prj2"].id, "b": sample["ini1"].id},
        )
        found = await ws.get("reader", f"{BASE}/strategy-contribution")
        states = {row["name"]: row["status"] for row in found["objectives"]}
        assert states["Increase furniture exports"] == "not_assessed"
        assert states["Shorten licence issuance"] == "evidenced"
        assert _names(found["projects_without_objective"]) == ["Smart quality inspection pilot"]

    async def test_mandates_by_day_and_accountable_unit(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/mandates?as_of=2026-12-01")
        mandate = found["mandates"][0]
        assert (mandate["state"], mandate["responsibility"], mandate["covered"]) == (
            "effective",
            "assigned",
            True,
        )
        early = await ws.get("reader", f"{BASE}/mandates?as_of=2019-12-31")
        assert early["mandates"][0]["state"] == "future"
        assert early["summary"]["eligible"] == 0
        assert early["summary"]["coverage_pct"] is None

        await ws.link(sample["ou_it"], 43, sample["man1"])
        both = await ws.get("reader", f"{BASE}/mandates?as_of=2026-12-01")
        assert both["mandates"][0]["responsibility"] == "ambiguous"
        assert both["summary"]["covered"] == 0

    async def test_a_covered_mandate_is_not_an_assessed_one(self, ws, sample):
        """The report showed every mandate with a known validity as assessed."""
        found = await ws.get("reader", f"{BASE}/mandates?as_of=2026-12-01")
        assert found["summary"]["coverage_pct"] == 100.0
        assert found["mandates"][0]["assessment"] == "not_assessed"
        assert found["mandates"][0]["effectiveness"] == "not_assessed"
        summary = found["summary"]
        assert (summary["assessed"], summary["partially_assessed"]) == (0, 0)
        assert (summary["not_assessed"], summary["assessment_pct"]) == (1, 0.0)

    @pytest.mark.parametrize(
        ("status", "results", "expected"),
        [
            ("draft", [], "partially_assessed"),
            ("submitted", ["compliant"], "partially_assessed"),
            ("rejected", ["compliant"], "partially_assessed"),
            ("approved", [], "partially_assessed"),
            ("conditional", ["compliant", "not_assessed"], "partially_assessed"),
            ("conditional", ["compliant", "non_compliant"], "assessed"),
            ("approved", ["compliant"], "assessed"),
            ("superseded", ["compliant"], "not_assessed"),
        ],
    )
    async def test_how_far_a_mandate_was_assessed(self, ws, sample, status, results, expected):
        await _assess(ws, sample["man1"], status, results)
        found = await ws.get("reader", f"{BASE}/mandates?as_of=2026-12-01")
        assert found["mandates"][0]["assessment"] == expected
        assert found["summary"][expected] == 1
        assert found["summary"]["assessment_pct"] == (100.0 if expected == "assessed" else 0.0)
        # An assessment is about conformity to its criteria, not about effectiveness.
        assert found["mandates"][0]["effectiveness"] == "not_assessed"

    async def test_an_unfinished_assessment_does_not_undo_a_decided_one(self, ws, sample):
        await _assess(ws, sample["man1"], "approved", ["compliant"])
        await _assess(ws, sample["man1"], "draft", [])
        found = await ws.get("reader", f"{BASE}/mandates?as_of=2026-12-01")
        assert found["mandates"][0]["assessment"] == "assessed"
        # Not yet made on an earlier day.
        early = await ws.get("reader", f"{BASE}/mandates?as_of=2026-10-01")
        assert early["mandates"][0]["assessment"] == "not_assessed"

    async def test_an_assessment_of_another_card_is_not_one_of_the_mandate(self, ws, sample):
        await _assess(ws, sample["ou_it"], "approved", ["compliant"], about=sample["man1"])
        found = await ws.get("reader", f"{BASE}/mandates?as_of=2026-12-01")
        assert found["mandates"][0]["assessment"] == "not_assessed"

    async def test_a_reader_without_assessments_is_told_nothing_about_them(self, ws, sample):
        await _assess(ws, sample["man1"], "approved", ["compliant"])
        await ws.role("reader", {"inventory.view": True, "reports.ea_dashboard": True})
        found = await ws.get("reader", f"{BASE}/mandates?as_of=2026-12-01")
        assert found["sees_assessments"] is False
        assert found["mandates"][0]["assessment"] is None
        for key in ("assessed", "partially_assessed", "not_assessed", "assessment_pct"):
            assert found["summary"][key] is None
        assert found["summary"]["coverage_pct"] == 100.0

    async def test_recorded_maturity_is_not_a_confirmed_one(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/capabilities")
        row = _row(found["capabilities"], "Licensing management")
        assert (row["recorded_level"], row["confirmed_level"]) == (3, None)
        assert row["realization"] == "approved"
        assert found["summary"]["maturity"]["not_assessed"] == 5
        assert found["summary"]["coverage_pct"] == 40.0

    async def test_kpis_and_benefits_need_their_own_rights(self, ws, sample):
        found = await ws.get("admin", f"{BASE}/executive-value")
        kpi = _row(found["kpis"], "Beneficiary satisfaction rate")
        assert (kpi["result"], kpi["change"]) == ("not_met", 8.0)
        assert found["kpi_summary"] == {"kpis": 2, "assessed": 2, "met": 0, "met_pct": 0.0}
        assert found["governance"]["undetermined"] == 2
        assert found["governance"]["on_time_pct"] is None
        assert found["alignment"]["not_assessed"] == 2
        await ws.get("admin", f"{BASE}/executive-value?period=nonsense", 422)

        role = {
            "inventory.view": True,
            "reports.ea_dashboard": True,
            "reports.executive_dashboard": True,
        }
        await ws.role("reader", role)
        limited = await ws.get("reader", f"{BASE}/executive-value")
        assert limited["benefits"] is None


class TestApplications:
    async def test_a_time_proposal_is_not_a_decision(self, ws, sample):
        found = await ws.get("admin", f"{BASE}/time")
        rows = {row["name"]: row for row in found["applications"]}
        legacy, platform = rows["Legacy Permit System"], rows["Licensing Platform"]
        assert (legacy["proposal"], legacy["decision"]) == ("eliminate", "eliminate")
        assert _names(legacy["alternatives"]) == ["Licensing Platform"]
        # Technical fit 3 is neither low nor high, so the rule does not decide.
        assert (platform["proposal"], platform["decision"]) == ("review", "invest")
        assert rows["Integration Hub"]["proposal"] == "review"
        assert "business_fit" in rows["Integration Hub"]["missing"]
        wide = await ws.get("admin", f"{BASE}/time?low_max=2&high_min=3")
        assert _row(wide["applications"], "Licensing Platform")["proposal"] == "invest"
        await ws.get("admin", f"{BASE}/time?low_max=3&high_min=3", 422)
        await ws.db.refresh(sample["app1"])
        assert sample["app1"].attributes["timeDecision"] == "invest"

    async def test_amounts_need_the_cost_permission(self, ws, sample):
        hidden = _row(
            (await ws.get("reader", f"{BASE}/time"))["applications"], "Licensing Platform"
        )
        assert (hidden["annual_cost"], hidden["cost_visible"]) == (None, False)
        assert "850000" not in str(await ws.get("reader", f"{BASE}/time"))
        await ws.stakeholder(sample["app1"], "reader")
        shown = _row((await ws.get("reader", f"{BASE}/time"))["applications"], "Licensing Platform")
        role = await ws.grants("Application", "responsible", "card.view_costs")
        assert shown["annual_cost"] == (850000 if role else None)

    async def test_what_a_replacement_leaves_open(self, ws, sample):
        found = (await ws.get("reader", f"{BASE}/replacements"))["replacements"]
        rows = {row["predecessor"]["name"]: row for row in found}
        assert _names(rows["PostgreSQL 13"]["not_moved"]) == ["Legacy Permit System"]
        assert "dependents_not_moved" in rows["PostgreSQL 13"]["open_points"]
        assert rows["Legacy Permit System"]["open_points"] == ["no_retirement_date"]

        sample["app2"].lifecycle = {"active": "2012-01-01", "endOfLife": "2027-06-30"}
        await ws.db.flush()
        found = (await ws.get("reader", f"{BASE}/replacements"))["replacements"]
        legacy = next(r for r in found if r["predecessor"]["name"] == "Legacy Permit System")
        assert (legacy["retirement_date"], legacy["open_points"]) == ("2027-06-30", [])

    async def test_overlap_names_what_is_shared(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/application-overlap")
        (pair,) = found["pairs"]
        assert {pair["first"]["name"], pair["second"]["name"]} == {
            "Licensing Platform",
            "Legacy Permit System",
        }
        assert (pair["basis"], _names(pair["shared"])) == (
            "functional",
            ["Issue a factory licence"],
        )
        assert pair["assessment"] is None
        assert found["summary"]["comparable"] == 3

    async def test_a_platform_is_not_open_because_a_component_is(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/open-source")
        hub = _row(found["applications"], "Integration Hub")
        assert (hub["model"], hub["verified"]) == ("openSource", True)
        assert _row(found["applications"], "Quality Lab System")["model"] is None
        dual = _row(found["products"], "Sample Search Engine 4 (fictional)")
        assert (dual["model"], dual["verified"]) == ("dualLicensed", False)


class TestChange:
    async def test_only_the_delivery_status_makes_a_change_delivered(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/changes")
        assert {row["delivery"] for row in found["changes"]} == {"not_stated"}
        before = sample["mod2"].architecture_state

        relation = await ws.changes(sample["prj1"], sample["app1"])
        relation.attributes = {
            "changeAction": "enhancesModifies",
            "architectureState": "target",
            "deliveryStatus": "delivered",
        }
        sample["prj1"].attributes = {**sample["prj1"].attributes, "projectStatus": "completed"}
        await ws.db.flush()
        found = await ws.get("reader", f"{BASE}/changes")
        rows = {row["name"]: row for row in found["changes"]}
        assert rows["Licensing Platform"]["delivery"] == "delivered"
        assert rows["Licensing Platform"]["projects"][0]["evidence_missing"] is True
        # A completed project states nothing about its other changes.
        assert rows["Document management"]["delivery"] != "delivered"
        await ws.db.refresh(sample["mod2"])
        assert sample["mod2"].architecture_state == before

    async def test_alignment_facts_of_a_project(self, ws, sample):
        path = f"{BASE}/project-alignment/{sample['prj1'].id}"
        found = await ws.get("reader", path)
        assert "Strategy Office" in _names(found["owners"])
        assert len(found["changes"]) == 4
        assert found["risks"] is None and found["gaps"] == []
        assert not (found["can_manage"] or found["can_review"] or found["can_approve"])
        assert (await ws.get("practitioner", path))["can_manage"] is True
        # The wildcard gives an administrator no part in it.
        assert (await ws.get("admin", path))["can_approve"] is False
        await ws.get("reader", f"{BASE}/project-alignment/{sample['app1'].id}", 404)


class TestTechnology:
    async def test_support_windows(self, ws, sample, today):
        found = await ws.get("reader", f"{BASE}/technology-exposure")
        states = {row["product"]["name"]: row["state"] for row in found["exposures"]}
        assert states["PostgreSQL 13"] == "unsupported"
        assert states["PostgreSQL 18"] == "later"
        assert states["Lab Suite 7 (fictional)"] == "unknown"

        soon = (today + timedelta(days=100)).isoformat()
        sample["tp1"].attributes = {**sample["tp1"].attributes, "supportEndDate": soon}
        # An extended end counts only with its source.
        late = {"extendedSupportEndDate": (today + timedelta(days=900)).isoformat()}
        sample["tp2"].attributes = {**sample["tp2"].attributes, **late}
        await ws.db.flush()
        rows = (await ws.get("reader", f"{BASE}/technology-exposure"))["exposures"]
        states = {row["product"]["name"]: row["state"] for row in rows}
        assert states["PostgreSQL 18"] not in ("later", "unknown", "unsupported")
        assert states["PostgreSQL 13"] == "unsupported"
        sample["tp2"].attributes = {
            **sample["tp2"].attributes,
            "supportInformationReference": "Contract 7",
        }
        await ws.db.flush()
        rows = (await ws.get("reader", f"{BASE}/technology-exposure"))["exposures"]
        states = {row["product"]["name"]: row["state"] for row in rows}
        assert states["PostgreSQL 13"] != "unsupported"
        await ws.get("reader", f"{BASE}/technology-exposure?first=365&second=180", 422)

    async def test_infrastructure_reached_through_others_shows_its_path(self, ws, sample):
        """GD-36."""
        found = await ws.get("reader", f"{BASE}/infrastructure-concentration")
        site = _row(found["scopes"], "Riyadh primary data center")
        platform = _row(site["applications"], "Licensing Platform")
        steps = [s["card"]["name"] for s in platform["path"]["steps"]]
        assert steps[-1] == "Licensing Platform" and len(steps) > 1
        assert site["assets"] and all(all(s["assets"].values()) for s in found["scopes"])
        assert site["virtual_servers"]["cpu"] == 32
        assert site["physical_servers"] == {"count": 1, "cpu": None, "ram_gb": None, "missing": 1}
        stored = await ws.db.execute(
            text("SELECT count(*) FROM relations WHERE source_id = :s AND target_id = :t"),
            {"s": sample["dc1"].id, "t": sample["app1"].id},
        )
        assert stored.scalar_one() == 0

    async def test_cloud_demand_and_reuse(self, ws, sample):
        """AC-06: a second project is pointed to what exists; nothing is approved for it."""
        other = await ws.card(
            "CloudEnvironment",
            "Second private cloud",
            {**sample["cl1"].attributes, "cloudServiceModel": ["iaas"]},
        )
        await ws.link(
            sample["prj2"], 285, sample["cl1"], {"funding": "notFunded", "demandStatus": "proposed"}
        )
        found = await ws.get("reader", f"{BASE}/cloud")
        (demand,) = found["demand"]
        assert _names(demand["alternatives"]) == [other.name]
        assert demand["position"] == "defer"
        assert {"capacity", "not_funded", "assessment", "start"} <= set(demand["open_points"])
        relation = await ws.relation("REL-285", sample["prj2"], sample["cl1"])
        relation.attributes = {
            "funding": "approved",
            "demandStatus": "approved",
            "assessmentReference": "A-1",
            "expectedStart": "2027-01-15",
        }
        await ws.db.flush()
        (demand,) = (await ws.get("reader", f"{BASE}/cloud"))["demand"]
        # Funded and assessed, yet nobody recorded that there is room.
        assert demand["open_points"] == ["capacity"]
        assert demand["position"] == "conditional"


class TestDataAndIntegration:
    async def test_owner_and_source_are_never_inferred(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/data-ownership")
        applicant = _row(found["data"], "Applicant")
        assert _names(applicant["owners"]) == ["Data Management Office"]
        assert applicant["sources"] == [] and "source" in applicant["missing"]
        inherited = _row(applicant["attributes"], "Applicant national ID")
        assert inherited["owner_inherited"] is True

        await ws.link(sample["ent1"], 133, sample["app3"])
        licence = _row(
            (await ws.get("reader", f"{BASE}/data-ownership"))["data"], "Factory licence"
        )
        assert licence["source_conflict"] == "conflict"

    async def test_interfaces_are_listed_once(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/integration")
        assert _names(found["interfaces"]) == ["Commercial register lookup", "Lab results exchange"]
        first = found["interfaces"][0]
        assert (_names(first["producers"]), _names(first["consumers"])) == (
            ["Integration Hub"],
            ["Licensing Platform"],
        )
        assert first["reach"] == ["national"] and first["missing"] == ["documentation"]


class TestServicesSecurityAndAI:
    async def test_not_assessed_automation_is_not_level_zero(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/digitization")
        assert _row(found["services"], "Report a quality concern")["automation"] is None
        services = found["distribution"]["services"]
        assert (services["assessed"], services["total"], services["levels"]["0"]) == (2, 3, 0)
        licence = _row(found["processes"], "Issue a factory licence")
        # Supports and Automates are two facts.
        assert _names(licence["supported_by"]) == ["Legacy Permit System"]
        assert _names(licence["automated_by"]) == ["Licensing Platform"]

    async def test_a_declared_protection_is_no_proof(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/security-alignment")
        platform = _row(found["assets"], "Licensing Platform")
        assert "Perimeter firewall" in _names(platform["protections"])
        assert platform["assessment"] is None
        assert platform["risks"] is None or platform["risks"] == []
        assert _row(found["assets"], "Applicant")["can_be_secured"] is False

    async def test_an_agent_that_may_change_data_needs_a_boundary(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/ai-readiness")
        rows = {row["name"]: row for row in found["use_cases"]}
        assert _names(rows["Correct licence records"]["unbounded_agents"]) == [
            "Record correction agent"
        ]
        assert rows["Answer licensing questions"]["unbounded_agents"] == []
        model = _row(rows["Answer licensing questions"]["solution"], "Arabic language model")
        assert [s["card"]["name"] for s in model["path"]["steps"]] == [
            "Licensing assistant",
            "Arabic language model",
        ]


class TestReadiness:
    async def test_drafts_are_listed_apart_from_the_eligible(self, ws, sample):
        found = await ws.get("reader", f"{BASE}/inventory-readiness")
        summary = found["summary"]
        assert summary["cards"] == len(sample)
        assert summary["drafts"] == 3
        assert summary["eligible"] == len(sample) - 3
        assert summary["ready_pct"] == round(summary["ready"] / summary["eligible"] * 100, 1)
        draft = _row(found["cards"], "Field Inspection App (incomplete)")
        assert draft["eligible"] is False and draft["ready"] is False
        # Without an ownership scope the owners are asked for.
        assert "Business Owner" in str(draft["findings"])
        capability = _row(found["cards"], "Export promotion (incomplete)")
        assert "missing_relation" in {f["kind"] for f in capability["findings"]}


class TestReadinessCost:
    async def test_the_rules_of_all_types_are_read_together(self, ws, sample):
        """They were read once or twice per card type: 545 statements on a small
        workspace, more than a second for one page."""
        statements: list[str] = []
        bind = ws.db.sync_session.get_bind()

        def _record(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)

        event.listen(bind, "before_cursor_execute", _record)
        try:
            found = await ws.get("reader", f"{BASE}/inventory-readiness")
        finally:
            event.remove(bind, "before_cursor_execute", _record)
        assert len(found["types"]) > 10
        for table in ("tag_groups", "stakeholder_role_definitions"):
            assert sum(f"FROM {table}" in statement for statement in statements) <= 2, table
