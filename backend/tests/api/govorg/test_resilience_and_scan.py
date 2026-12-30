"""Shared features on a GovOrg workspace: the Resilience report, Change Impact, the
risk proposed from a gap, and the AI building blocks in the compliance scan."""

from __future__ import annotations

import copy

import pytest
from sqlalchemy import select

from app.models.card_type import CardType
from app.models.compliance_regulation import ComplianceRegulation
from app.models.turbolens import TurboLensComplianceFinding
from app.services.compliance_scanner import (
    ai_building_blocks,
    detect_ai_bearing_cards,
    load_scan_targets,
    run_compliance_scan,
)
from tests.conftest import create_analysis_run
from tests.seams import ai_settings

RESILIENCE = "/reports/resilience"
CRITICAL = {"criticality": "critical"}


@pytest.fixture
async def services(ws):
    """Two critical applications on one product, owned by one unit."""
    cards = {
        "portal": await ws.card("Application", "Portal", CRITICAL),
        "billing": await ws.card("Application", "Billing", {"criticality": "high"}),
        "wiki": await ws.card("Application", "Wiki", {"criticality": "medium"}),
        "open": await ws.card("Application", "Open", {"criticality": "notAssessed"}),
        "java": await ws.card("TechnologyProduct", "Java"),
        "cluster": await ws.card("InfrastructureCluster", "Cluster", CRITICAL),
        "unit": await ws.card("OrganizationalUnit", "Digital Unit"),
        "service": await ws.card("GovService", "Permits"),
    }
    for app in ("portal", "billing"):
        await ws.link(cards[app], 233, cards["java"])
        await ws.link(cards["unit"], 159, cards[app])
        # The service depends on the application, not the other way round.
        await ws.link(cards["service"], 174, cards[app])
    return cards


async def _without_targets(ws) -> None:
    """A workspace that has not applied 1.10.0: applications have no recovery targets."""
    row = (await ws.db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
    schema = copy.deepcopy(row.fields_schema)
    for section in schema:
        section["fields"] = [f for f in section["fields"] if f["key"] not in ("rto", "rpo")]
    row.fields_schema = schema
    await ws.db.flush()


class TestResilience:
    async def test_critical_applications_and_what_they_share(self, ws, services):
        body = await ws.get("reader", RESILIENCE)
        assert [(r["name"], r["criticality"]) for r in body["critical_services"]] == [
            ("Billing", "high"),
            ("Portal", "critical"),
        ]
        # Neither the unit that owns both nor the service on top is a point of failure.
        assert [(s["name"], s["dependents"]) for s in body["spofs"]] == [
            ("Java", ["Billing", "Portal"])
        ]

    async def test_a_target_without_a_field_is_not_missing(self, ws, services):
        await _without_targets(ws)
        body = await ws.get("reader", RESILIENCE)
        assert body["recovery_targets_available"] is False
        assert body["rto_rpo_gaps"] == []
        assert body["summary"]["rto_rpo_gaps"] == 0

    async def test_a_gap_is_a_target_nobody_recorded(self, ws, services):
        services["portal"].attributes = {**CRITICAL, "rto": 4, "recoveryTier": "notAssessed"}
        await ws.db.flush()
        body = await ws.get("reader", RESILIENCE)
        assert body["recovery_targets_available"] is True
        assert [(g["name"], g["missing"]) for g in body["rto_rpo_gaps"]] == [
            ("Billing", ["rto", "rpo"]),
            ("Portal", ["rpo"]),
        ]
        rows = {r["name"]: r for r in body["critical_services"]}
        assert (rows["Portal"]["rto"], rows["Portal"]["rpo"]) == (4, None)
        assert rows["Portal"]["recovery_tier"] == "notAssessed"

    async def test_zero_is_a_target(self, ws, services):
        services["portal"].attributes = {**CRITICAL, "rto": 0, "rpo": 0.25}
        await ws.db.flush()
        body = await ws.get("reader", RESILIENCE)
        assert [g["name"] for g in body["rto_rpo_gaps"]] == ["Billing"]
        assert body["summary"]["rto_rpo_gaps"] == 1

    async def test_the_proposed_risk_says_what_is_recorded_and_suggests_nothing(self, ws, services):
        async def proposed(app: str) -> str:
            path = f"/risks/promote/resilience/{services[app].id}"
            return (await ws.call("admin", "POST", path, {}))["description"]

        services["portal"].attributes = {**CRITICAL, "rto": 0, "recoveryTier": "tier1"}
        await ws.db.flush()
        text = await proposed("portal")
        assert text.startswith("No RPO defined for critical service 'Portal'.")
        assert "Recorded: RTO 0 hours; recovery tier: Tier 1 – Recover First." in text
        assert "Recorded" not in await proposed("billing")

    async def test_a_hidden_application_is_left_out(self, ws, services):
        from tests.api.govorg.test_reports import _hide

        await _hide(ws, "Application")
        body = await ws.get("reader", RESILIENCE)
        assert body["critical_services"] == body["spofs"] == []

    async def test_it_needs_the_report_permission(self, ws, services):
        await ws.get("outsider", RESILIENCE, status=403)

    @pytest.mark.parametrize(
        ("service", "impact"), [("portal", "critical"), ("billing", "high"), ("open", "medium")]
    )
    async def test_the_proposed_risk_weighs_the_criticality(self, ws, services, service, impact):
        path = f"/risks/promote/resilience/{services[service].id}"
        assert (await ws.call("admin", "POST", path, {}))["initial_impact"] == impact
        await ws.call("reader", "POST", path, {}, status=403)


async def test_change_impact_counts_critical_cards(ws, services):
    body = await ws.get(
        "admin", f"/reports/impact?card_id={services['java'].id}&depth=1&mode=directed"
    )
    assert body["summary"]["critical_count"] == 2
    assert body["summary"]["by_criticality_tier"] == {
        "mission_critical": 1,
        "business_critical": 1,
    }
    assert {r["name"]: r["criticality"] for r in body["affected"] if r["is_critical"]} == {
        "Portal": "critical",
        "Billing": "high",
    }


@pytest.fixture
async def ai_cards(ws):
    return {
        kind: await ws.card(kind, f"Sample {kind}")
        for kind in ("AIUseCase", "AIModel", "AIAgent", "AIKnowledgeBase")
    }


class TestAiInTheComplianceScan:
    async def test_every_ai_building_block_is_a_target(self, ws, ai_cards):
        gone = await ws.card("AIAgent", "Archived agent", status="ARCHIVED")
        await ws.card("Objective", "Not scanned")
        found = {c.id: c for c in await load_scan_targets(ws.db)}
        assert set(found) == {str(c.id) for c in ai_cards.values()}
        assert str(gone.id) not in found

    async def test_the_type_alone_makes_a_card_ai(self, ws, ai_cards):
        """Without a model, and unless a person said otherwise."""
        ai_cards["AIModel"].attributes = {"hasAiFeatures": False}
        await ws.db.flush()
        await ws.card("Application", "Plain")
        cards = await load_scan_targets(ws.db)
        expected = {str(ai_cards[k].id) for k in ("AIUseCase", "AIAgent", "AIKnowledgeBase")}
        assert set(ai_building_blocks(cards)) == expected
        scope = await detect_ai_bearing_cards(ws.db, cards)
        assert set(scope) == expected
        assert all(entry["subtype_match"] for entry in scope.values())

    async def test_the_model_is_not_asked_what_the_type_says(self, ws, ai_cards, fake_call_ai):
        await ai_settings(ws.db)
        plain = await ws.card("Application", "Plain")
        fake_call_ai.queue([])
        scope = await detect_ai_bearing_cards(ws.db, await load_scan_targets(ws.db))
        assert set(scope) == {str(c.id) for c in ai_cards.values()}
        ((prompt, _, _),) = fake_call_ai.calls
        assert str(plain.id) in prompt
        assert str(ai_cards["AIAgent"].id) not in prompt

    @pytest.mark.parametrize(("key", "per_card"), [("eu_ai_act", True), ("local_rule", False)])
    async def test_a_scan_shows_them_to_every_regulation(
        self, ws, ai_cards, fake_call_ai, key, per_card
    ):
        await ai_settings(ws.db)
        ws.db.add(ComplianceRegulation(key=key, label=key, is_enabled=True, sort_order=1))
        run = await create_analysis_run(ws.db)
        fake_call_ai.queue([])
        await run_compliance_scan(ws.db, run.id, None, regulations=[key])
        assert str(ai_cards["AIAgent"].id) in fake_call_ai.calls[-1][0]
        rows = (await ws.db.execute(select(TurboLensComplianceFinding))).scalars().all()
        # The EU AI Act promises a finding for every AI card; no other rule does.
        assert {r.card_id for r in rows} == (
            {c.id for c in ai_cards.values()} if per_card else set()
        )
