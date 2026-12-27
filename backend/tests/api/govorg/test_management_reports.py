"""Governance gate, strategic coverage, candidates, domains and their dashboard figures."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.models.arb_review import ArbReview
from app.models.architecture_assessment import (
    ArchitectureAssessment,
    ArchitectureGap,
    CapabilityAssessment,
)
from app.models.audit_log import AuditLogEntry
from app.models.ea_review_applicability import EaReviewApplicability
from app.models.risk import Risk
from app.models.risk_governance_link import RiskGovernanceLink
from app.models.tech_standard import StandardException, TechStandard
from tests.api.govorg.test_reporting_integrity import _change
from tests.api.govorg.test_reports import _hide

COVERAGE = "/reports/govorg/strategic-coverage"
DIGITAL = "/reports/govorg/digitization"
CHANGES = "/reports/govorg/changes"
VALUE = "/reports/govorg/executive-value"
FIGURES = "/reports/executive/ea-indicators"
RULES = "/settings/govorg-reporting-rules"
RATIFIED = {
    "candidate_max_level": 1,
    "candidate_ratified": True,
    "gate_ratified": True,
    "gap_min_importance": "high",
    "exception_min_risk": "high",
}
EXECUTIVE = {
    "inventory.view": True,
    "reports.ea_dashboard": True,
    "reports.executive_dashboard": True,
}


def _by_name(rows) -> dict[str, dict]:
    return {row["name"]: row for row in rows}


async def _project(ws, name, status="active", start="2026-01-01", needs=None, review=None):
    project = await ws.card("Project", name, {"projectStatus": status, "startDate": start})
    if needs:
        ws.db.add(
            EaReviewApplicability(
                card_id=project.id, decision=needs, criteria_reference="GD-35", justification="x"
            )
        )
    if review:
        ws.db.add(
            ArbReview(
                title=name,
                subject_card_id=project.id,
                status=review,
                decided_at=datetime(2025, 12, 1, tzinfo=timezone.utc),
            )
        )
    await ws.db.flush()
    return project


class TestGate:
    async def test_the_states_add_up_and_the_dashboard_shows_the_same(self, ws):
        await _project(ws, "Approved", needs="required", review="approved")
        await _project(ws, "Bypassed", needs="required")
        await _project(ws, "Still in review", needs="required", review="deferred")
        await _project(ws, "Against the board", needs="required", review="rejected")
        await _project(ws, "Not needed", needs="not_required")
        await _project(ws, "Nobody decided")
        await _project(ws, "Given up", "cancelled", needs="required")

        found = await ws.get("admin", VALUE)
        states = {row["name"]: row["gate"] for row in found["projects"]}
        assert states == {
            "Approved": "approved",
            "Bypassed": "bypassed",
            "Still in review": "review_overdue",
            "Against the board": "went_ahead_rejected",
            "Not needed": "exempt",
            "Nobody decided": "undetermined",
        }
        gate = found["gate"]
        assert sum(gate["states"].values()) == gate["projects"] == found["governance"]["projects"]
        assert (gate["compliance_pct"], gate["confirmed_bypass"]) == (25.0, 2)

        figure = (await ws.get("admin", FIGURES))["bypasses"]
        assert (figure["value"], figure["reached"], figure["undetermined"]) == (2, 4, 1)
        assert figure["rule_ratified"] is False

    async def test_one_project_says_where_it_stands(self, ws):
        project = await _project(ws, "Bypassed", needs="required")
        found = await ws.get("reader", f"/reports/govorg/project-alignment/{project.id}")
        assert found["gate"] == "bypassed"

    async def test_conditions_are_the_text_of_the_latest_decision(self, ws):
        project = await _project(ws, "Conditional", needs="required", review="approved")

        def decided(status, on, note):
            return ArchitectureAssessment(
                kind="project_alignment",
                title="Alignment",
                scope="Project",
                as_of=on,
                subject_card_id=project.id,
                rule_version="1",
                status=status,
                decision_note=note,
                signatures=[],
            )

        ws.db.add(decided("conditional", date(2026, 2, 1), "Name a data owner"))
        await ws.db.flush()
        [row] = (await ws.get("admin", VALUE))["projects"]
        assert row["conditions"] == {"text": "Name a data owner", "as_of": "2026-02-01"}
        await ws.role("reader", EXECUTIVE)
        [row] = (await ws.get("reader", VALUE))["projects"]
        assert row["conditions"] is None

        ws.db.add(decided("approved", date(2026, 3, 1), None))
        await ws.db.flush()
        [row] = (await ws.get("admin", VALUE))["projects"]
        assert row["conditions"] is None


async def _capability(ws, name, kind="strategic", **kwargs):
    values = {"capabilityType": kind} if kind else {}
    return await ws.card(
        "BusinessCapability", name, {**values, "strategicImportance": "critical"}, **kwargs
    )


class TestStrategicCoverage:
    async def test_each_capability_once_in_its_strongest_class(self, ws):
        objective = await ws.card("Objective", "Goal")
        project = await ws.card("Project", "Delivers", {"projectStatus": "active"})
        stopped = await ws.card("Project", "Stopped", {"projectStatus": "cancelled"})
        for work in (project, stopped):
            await ws.link(work, 23, objective)
        both = await _capability(ws, "Both ways")
        await ws.link(both, 21, objective)
        await _change(ws, project, both, "enhancesModifies")
        changed = await _capability(ws, "Changed")
        await _change(ws, project, changed, "enhancesModifies")
        realized = await _capability(ws, "Realized")
        process = await ws.card("BusinessProcess", "Issue")
        await ws.link(realized, 60, process)
        await _change(ws, project, process, "enhancesModifies")
        abandoned = await _capability(ws, "Abandoned")
        await _change(ws, stopped, abandoned, "enhancesModifies")
        await _capability(ws, "Child", parent_id=both.id)
        served = await _capability(ws, "Service delivery", "operational")
        await ws.link(served, 21, objective)
        await _capability(ws, "Finance", "supporting")
        await _capability(ws, "Unknown type", None)

        found = await ws.get("reader", COVERAGE)
        rows = _by_name(found["capabilities"])
        assert {name: row["class"] for name, row in rows.items()} == {
            "Both ways": "direct",
            "Changed": "indirect",
            "Realized": "indirect",
            "Abandoned": "none",
            "Child": "inherited_only",
            "Service delivery": "direct",
            "Finance": "none",
            "Unknown type": "none",
        }
        [path] = rows["Realized"]["paths"]
        assert (path["through"]["name"], path["project"]["name"]) == ("Issue", "Delivers")
        assert path["objective"]["name"] == "Goal"
        assert rows["Child"]["covered_parent"]["name"] == "Both ways"
        # Two facts: what kind it is, and how important it is.
        assert (rows["Service delivery"]["capability_type"], rows["Finance"]["importance"]) == (
            "operational",
            "critical",
        )
        summary = found["summary"]
        assert sum(summary[key] for key in ("direct", "indirect", "inherited_only", "none")) == 8
        assert sum(kind["capabilities"] for kind in found["by_type"].values()) == 8
        # Only the strategic ones can be a gap; an inherited link does not close it.
        assert (summary["strategic"], summary["strategic_covered"]) == (5, 3)
        assert (summary["strategic_gaps"], summary["strategic_pct"]) == (2, 60.0)
        assert summary["type_unknown"] == 1

        figure = (await ws.get("admin", FIGURES))["strategic_coverage"]
        assert (figure["value"], figure["covered"], figure["strategic"]) == (60.0, 3, 5)

    async def test_by_owning_unit(self, ws):
        unit = await ws.card("OrganizationalUnit", "Licensing")
        await ws.card("OrganizationalUnit", "Owns nothing")
        objective = await ws.card("Objective", "Goal")
        owned = await _capability(ws, "Owned")
        await _capability(ws, "Nobody's")
        await ws.link(unit, 44, owned)
        await ws.link(unit, 4, objective)
        await ws.link(owned, 21, objective)
        [mine, nobody] = (await ws.get("reader", COVERAGE))["by_unit"]
        assert (mine["unit"]["name"], mine["capabilities"], mine["direct"]) == ("Licensing", 1, 1)
        assert (mine["objectives"], mine["projects"]) == (1, 0)
        assert (nobody["unit"], nobody["none"], nobody["objectives"]) == (None, 1, None)

    async def test_a_hidden_objective_covers_nothing(self, ws):
        capability = await _capability(ws, "Served")
        await ws.link(capability, 21, await ws.card("Objective", "Secret goal"))
        await _hide(ws, "Objective")
        found = await ws.get("reader", COVERAGE)
        assert found["capabilities"][0]["class"] == "none"
        assert "Secret goal" not in str(found)
        assert found["restricted"] is True


class TestDigitalizationCandidates:
    async def test_the_projects_of_a_candidate_direct_and_indirect(self, ws):
        project = await ws.card(
            "Project",
            "Digital handling",
            {"projectStatus": "approved", "completionEndDate": "2027-09-30"},
        )
        stopped = await ws.card("Project", "Stopped", {"projectStatus": "cancelled"})
        process = await ws.card("BusinessProcess", "Handle complaints", {"automationLevel": "0"})
        service = await ws.card(
            "GovService", "Complain", {"automationLevel": "1", "serviceStatus": "active"}
        )
        alone = await ws.card("BusinessProcess", "Inspect", {"automationLevel": "1"})
        await ws.card("BusinessProcess", "Automated", {"automationLevel": "4"})
        await ws.card("BusinessProcess", "Unknown level", {"automationLevel": "notAssessed"})
        await ws.link(service, 65, process)
        await _change(ws, project, process, "enhancesModifies")
        await _change(ws, stopped, alone, "enhancesModifies")

        found = await ws.get("reader", DIGITAL)
        rows = _by_name(found["candidates"])
        assert set(rows) == {"Handle complaints", "Complain", "Inspect"}
        [direct] = rows["Handle complaints"]["direct"]
        assert (direct["name"], direct["action"], direct["delivery_status"]) == (
            "Digital handling",
            "enhancesModifies",
            "proposed",
        )
        assert (direct["status"], direct["end_date"]) == ("approved", "2027-09-30")
        # A project on its way does not make it digital.
        assert rows["Handle complaints"]["automation"] == "0"
        [indirect] = rows["Complain"]["indirect"]
        assert (rows["Complain"]["direct"], indirect["through"]["name"]) == (
            [],
            "Handle complaints",
        )
        assert (rows["Inspect"]["direct"], rows["Inspect"]["indirect"]) == ([], [])
        assert rows["Complain"]["eligibility"] == "recorded"
        assert rows["Inspect"]["eligibility"] == "not_recorded"
        assert found["level_unknown"][0]["name"] == "Unknown level"
        summary = found["candidate_summary"]
        assert (summary["with_project"], summary["only_indirect"]) == (1, 1)
        assert (summary["without_project"], summary["eligibility_unknown"]) == (1, 2)
        assert summary["rule_ratified"] is False

        figure = (await ws.get("admin", FIGURES))["digitalization"]
        assert (figure["value"], figure["with_project"]) == (3, 1)

    async def test_the_ratified_rule_decides_the_level(self, ws):
        await ws.card("BusinessProcess", "Level two", {"automationLevel": "2"})
        assert (await ws.get("reader", DIGITAL))["candidates"] == []
        await ws.call("admin", "PATCH", RULES, {**RATIFIED, "candidate_max_level": 2})
        found = await ws.get("reader", DIGITAL)
        assert [row["name"] for row in found["candidates"]] == ["Level two"]
        assert found["candidate_summary"]["rule_ratified"] is True


class TestChangesByDomain:
    async def test_the_domains_add_up_and_an_empty_one_has_no_target(self, ws):
        project = await ws.card("Project", "Renewal", {"projectStatus": "active"})
        app = await ws.card("Application", "Portal")
        await _change(ws, project, app, "enhancesModifies", "delivered")
        await ws.card("Application", "New app", architecture_state="target")
        await ws.card("DataObject", "New data", architecture_state="target")

        found = await ws.get("reader", CHANGES)
        domains = {row["domain"]: row for row in found["domains"]}
        assert sum(row["changes"] for row in domains.values()) == found["summary"]["changes"] == 3
        shown = domains["Application"]
        assert (shown["changes"], shown["delivered"], shown["untraced"]) == (2, 1, 1)
        assert domains["Technology"]["changes"] == 0
        assert domains["Technology"]["target_recorded"] is False
        assert domains["Data"]["target_recorded"] is True
        assert "AI" in domains
        assert _by_name(found["changes"])["New data"]["domain"] == "Data"


class TestFiguresWithoutARule:
    async def _gap(self, ws, name, importance):
        card = await ws.card("BusinessCapability", name, {"strategicImportance": importance})
        assessed = CapabilityAssessment(
            card_id=card.id,
            assessed_on=date(2026, 1, 1),
            scope="All",
            rule_version="1",
            current_coverage="met",
            signatures=[],
        )
        ws.db.add(assessed)
        await ws.db.flush()
        ws.db.add(
            ArchitectureGap(
                reference=f"GAP-{name}",
                card_id=card.id,
                basis="maturity",
                status="open",
                assessment_id=assessed.id,
                current_coverage="met",
            )
        )
        await ws.db.flush()

    async def _exception(self, ws, level, days=-10, status="approved"):
        standard = TechStandard(name=f"Standard {level} {days} {status}")
        ws.db.add(standard)
        await ws.db.flush()
        row = StandardException(
            standard_id=standard.id,
            justification="x",
            status=status,
            expiry_date=date.today() + timedelta(days=days),
        )
        ws.db.add(row)
        await ws.db.flush()
        if level:
            risk = Risk(
                reference=f"R-{level}{days}{status}"[:16],
                title="Risk",
                description="",
                category="technology",
                source_type="manual",
                initial_probability="medium",
                initial_impact="medium",
                initial_level="medium",
                residual_level=level,
                status="identified",
            )
            ws.db.add(risk)
            await ws.db.flush()
            ws.db.add(RiskGovernanceLink(risk_id=risk.id, instrument="exception", record_id=row.id))
            await ws.db.flush()

    async def test_they_stay_not_available_until_a_threshold_is_ratified(self, ws):
        await self._gap(ws, "Critical", "critical")
        await self._gap(ws, "Low", "low")
        await self._gap(ws, "Not recorded", None)
        for level, days, status in (
            *(("high", -10, "approved"), ("critical", -5, "remediation_submitted")),
            *(("low", -10, "approved"), (None, -10, "approved")),
            *(("high", 10, "approved"), ("high", -10, "withdrawn")),
        ):
            await self._exception(ws, level, days, status)

        found = await ws.get("admin", FIGURES)
        for key in ("significant_gaps", "overdue_exceptions"):
            assert found[key] == {
                "status": "not_available",
                "reason": "rule_not_ratified",
                "value": None,
            }
        await ws.call("admin", "PATCH", RULES, RATIFIED)
        found = await ws.get("admin", FIGURES)
        gaps, exceptions = found["significant_gaps"], found["overdue_exceptions"]
        assert (gaps["value"], gaps["open"], gaps["unknown"]) == (1, 3, 1)
        assert (exceptions["value"], exceptions["open"], exceptions["unknown"]) == (2, 4, 1)

    async def test_nothing_recorded_is_not_available(self, ws):
        found = await ws.get("admin", FIGURES)
        reasons = {key: found[key]["reason"] for key in ("strategic_coverage", "bypasses")}
        assert reasons == {
            "strategic_coverage": "no_strategic_capability",
            "bypasses": "no_projects",
        }
        assert found["digitalization"]["value"] is None

    async def test_who_may_read_the_figures(self, ws):
        await ws.get("reader", FIGURES, 403)
        await ws.role("reader", EXECUTIVE)
        await ws.get("reader", FIGURES)


class TestRules:
    async def test_only_an_administrator_sets_them_and_it_is_logged(self, ws):
        assert (await ws.get("admin", RULES))["gap_min_importance"] is None
        await ws.get("reader", RULES, 403)
        await ws.call("reader", "PATCH", RULES, RATIFIED, 403)
        assert await ws.call("admin", "PATCH", RULES, RATIFIED) == RATIFIED
        assert await ws.get("admin", RULES) == RATIFIED
        rows = await ws.db.execute(
            select(AuditLogEntry).where(AuditLogEntry.target_id == "govorg-reporting-rules")
        )
        [entry] = rows.scalars().all()
        assert entry.details["changes"]["gap_min_importance"] == {"old": None, "new": "high"}

    @pytest.mark.parametrize(
        "wrong",
        [{"candidate_max_level": 4}, {"gap_min_importance": "urgent"}, {"exception_min_risk": ""}],
    )
    async def test_an_unknown_value_is_refused(self, ws, wrong):
        await ws.call("admin", "PATCH", RULES, {**RATIFIED, **wrong}, 422)
