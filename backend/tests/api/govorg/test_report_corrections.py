"""What the reports count, and what they must not: one test for each correction of
the production readiness review (findings F01 to F09)."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.models.kpi_measurement import KpiMeasurement
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services import executive_dashboard, service_trace
from app.services.kpi_measurement_service import target_state


def _names(rows) -> list[str]:
    return [row["name"] for row in rows]


def _row(rows, name: str) -> dict:
    return next(row for row in rows if row["name"] == name)


class TestKpiScorecard:
    """F01."""

    async def _measure(self, ws, kpi, value: float, status: str) -> None:
        ws.db.add(
            KpiMeasurement(
                kpi_card_id=kpi.id,
                kind="period",
                period_type="month",
                source="manual",
                period_key="2026-10",
                period_start=date(2026, 10, 1),
                period_end=date(2026, 10, 31),
                value=value,
                status=status,
                recorded_by=ws.people["practitioner"].id,
            )
        )
        await ws.db.flush()

    async def test_the_recorded_values_and_what_was_verified(self, ws):
        values = {"baselineValue": 65, "actualValue": 75, "targetValue": 95}
        verified = await ws.card(
            "KPI", "A", {**values, "measurementUnit": "percentage", "polarity": "ascending"}
        )
        waiting = await ws.card("KPI", "B", values)
        other = await ws.card("KPI", "C", values)
        await ws.card("KPI", "D", {**values, "actualValue": 0})
        await ws.card("KPI", "E", {"targetValue": 95})
        await self._measure(ws, verified, 75, "verified")
        await self._measure(ws, waiting, 75, "submitted")
        # The verified value is not the one on the card.
        await self._measure(ws, other, 70, "verified")

        found = await ws.get("reader", "/reports/kpi-scorecard")
        a, b, c, d, e = found["kpis"]
        assert (a["baseline"], a["actual"], a["target"]) == (65, 75, 95)
        assert (a["unit"], a["progress"], a["measurement"]) == ("percentage", 33.3, "verified")
        assert (b["measurement"], b["period"]["status"]) == ("recorded", "submitted")
        assert (c["measurement"], c["period"]["value"]) == ("recorded", 70)
        assert (d["actual"], d["measurement"], d["period"]) == (0, "recorded", None)
        assert (e["actual"], e["progress"], e["measurement"]) == (None, None, "not_measured")
        assert found["summary"] == {"kpis": 5, "measured": 4, "verified": 1}

    async def test_who_may_read_it(self, ws):
        await ws.card("KPI", "A")
        await ws.role("outsider", {"reports.ea_dashboard": True})
        await ws.get("outsider", "/reports/kpi-scorecard", 403)

    async def test_the_executive_target_reads_the_same_unit_and_direction(self, ws):
        kpi = await ws.card(
            "KPI", "A", {"targetValue": 9, "measurementUnit": "days", "polarity": "descending"}
        )
        state = target_state(kpi, None)
        assert (state["unit"], state["direction"]) == ("days", "lowerIsBetter")
        # A target nobody ratified stays unratified.
        assert state["status"] == "unratified"


@pytest.fixture
async def portfolio(ws):
    """Two objectives; one project on both, one through an initiative, one cancelled."""
    first = await ws.card("Objective", "Objective 1")
    second = await ws.card("Objective", "Objective 2")
    initiative = await ws.card("Initiative", "Initiative")
    running = {"projectStatus": "active", "budget": 100}
    shared = await ws.card("Project", "Shared", running)
    through = await ws.card("Project", "Through", {"projectStatus": "completed", "budget": 20})
    dropped = await ws.card("Project", "Dropped", {"projectStatus": "cancelled", "budget": 7})
    await ws.card("Project", "Alone", {"projectStatus": "proposed", "budget": 3})
    for objective in (first, second):
        await ws.link(shared, 23, objective)
    await ws.link(first, 19, initiative)
    await ws.link(initiative, 24, through)
    await ws.link(dropped, 23, first)
    return {"dropped": dropped, "shared": shared}


class TestCancelledProjects:
    """F02."""

    async def test_the_strategy_map_counts_each_active_project_once(self, ws, portfolio):
        found = await ws.get("admin", "/reports/strategy-map")
        assert found["summary"]["initiative_count"] == 2
        assert found["summary"]["total_budget"] == 120
        assert found["summary"]["cancelled_count"] == 1
        first = _row(found["objectives"], "Objective 1")
        assert _names(first["initiatives"]) == ["Shared", "Through"]
        assert first["initiatives"][0]["delivery_status"] == "active"
        # Its history stays visible, apart from what counts.
        assert _names(first["cancelled"]) == ["Dropped"]
        second = _row(found["objectives"], "Objective 2")
        assert (_names(second["initiatives"]), second["cancelled"]) == (["Shared"], [])

    async def test_the_reports_agree(self, ws, portfolio):
        strategy = (await ws.get("admin", "/reports/strategy-map"))["summary"]
        evidence = (await ws.get("admin", "/reports/govorg/strategy-contribution"))["summary"]
        cascade = await ws.get("admin", "/reports/strategy-cascade")
        assert strategy["initiative_count"] == evidence["projects_traced"] == 2
        assert strategy["cancelled_count"] == evidence["cancelled"] == 1
        assert cascade["summary"]["cancelled"] == 1
        assert cascade["summary"]["projects"] == evidence["projects"] == 3
        assert cascade["summary"]["initiatives"] == 1
        assert _names(cascade["unaligned_initiatives"]) == ["Alone"]
        assert "Dropped" not in str(cascade)

    async def test_an_ended_link_no_longer_contributes(self, ws, portfolio):
        late = await ws.card("Objective", "Objective 3")
        await ws.link(portfolio["shared"], 23, late, endOfLife="2020-01-01")
        found = await ws.get("admin", "/reports/strategy-map")
        assert _row(found["objectives"], "Objective 3")["initiatives"] == []

    async def test_the_delivery_drill_down_leaves_them_out_too(self, portfolio):
        cards = [portfolio["dropped"], portfolio["shared"]]
        rows = executive_dashboard.delivery_rows(cards, {}, today=date(2026, 12, 1), stale=30)
        assert _names(rows) == ["Shared"]


class TestDataDomains:
    """F03."""

    async def test_data_is_grouped_by_its_recorded_domains(self, ws):
        people, finance = [await ws.card("DataDomain", n) for n in ("People", "Finance")]
        both = await ws.card("DataObject", "Both")
        one = await ws.card("DataObject", "One")
        await ws.card("DataObject", "None")
        ended = await ws.card("DataObject", "Ended")
        for domain, data in ((people, both), (finance, both), (people, one)):
            await ws.link(domain, 138, data)
        await ws.link(people, 138, ended, endOfLife="2020-01-01")

        found = await ws.get("reader", "/reports/data-flow")
        domains = {row["name"]: row["domains"] for row in found["data_objects"]}
        assert domains == {
            "Both": ["Finance", "People"],
            "One": ["People"],
            "None": [],
            "Ended": [],
        }
        assert {r["domain"]: r["count"] for r in found["by_domain"]} == {"People": 2, "Finance": 1}
        summary = found["summary"]
        assert (summary["data_objects"], summary["domains"], summary["ungrouped"]) == (4, 2, 2)


class TestTechnologyLandscape:
    """F04 and F05."""

    async def test_direct_indirect_shared_and_missing_containment(self, ws):
        north, south = [await ws.card("Datacenter", n) for n in ("North", "South")]
        cluster = await ws.card("InfrastructureCluster", "Cluster")
        host = await ws.card("PhysicalHost", "Host")
        server = await ws.card("Server", "Server", architecture_state="target")
        engine = await ws.card("ContainerizationEngine", "Engine")
        await ws.card("Storage", "Loose")
        await ws.card("TechnologyProduct", "Product")
        for source, ref, target in (
            (north, 181, cluster),
            (cluster, 187, host),
            (cluster, 188, server),
            (host, 186, server),
            (north, 177, server),
            (south, 177, server),
            (engine, 210, server),
        ):
            await ws.link(source, ref, target)

        found = await ws.get("reader", "/reports/technology-landscape")
        shown = {
            dc["name"]: [(c["name"], c["depth"]) for c in dc["components"]]
            for dc in found["data_centers"]
        }
        assert shown == {
            "North": [("Cluster", 1), ("Host", 2), ("Server", 3), ("Engine", 4)],
            "South": [("Server", 1), ("Engine", 2)],
        }
        assert _names(found["unassigned"]) == ["Loose"]
        assert _names(found["not_placeable"]) == ["Product"]
        summary = found["summary"]
        assert (summary["located"], summary["placements"], summary["unassigned"]) == (4, 6, 1)
        # The current assets stand in the same sites in the concentration report.
        concentration = await ws.get("reader", "/reports/govorg/infrastructure-concentration")
        assert "Cluster" in str(concentration) and "Host" in str(concentration)


class TestServiceTraceability:
    """F07."""

    async def test_only_dependencies_lead_further(self, ws):
        service, other = [await ws.card("GovService", n) for n in ("Service", "Other service")]
        unit = await ws.card("OrganizationalUnit", "Unit")
        app = await ws.card("Application", "App")
        data = await ws.card("DataObject", "Data")
        elsewhere = await ws.card("Application", "Elsewhere")
        project = await ws.card("Project", "Project", {"projectStatus": "active"})
        dropped = await ws.card("Project", "Dropped", {"projectStatus": "cancelled"})
        for source, ref, target in (
            (unit, 46, service),
            (unit, 46, other),
            (unit, 159, elsewhere),
            (service, 174, app),
            (app, 119, data),
            (project, 691, service),
            (project, 681, elsewhere),
            (dropped, 691, service),
        ):
            await ws.link(source, ref, target)

        found = await ws.get("reader", f"/reports/service-traceability?card_id={service.id}")
        cards = {c["name"]: c for layer in found["layers"] for c in layer["cards"]}
        assert {name: (c["hops"], c["role"]) for name, c in cards.items()} == {
            "App": (1, "dependency"),
            "Data": (2, "dependency"),
            "Unit": (1, "ownership"),
            "Project": (1, "change"),
        }
        assert found["other"] == []
        assert found["scope"]["cancelled_projects"] == 1
        steps = cards["Data"]["path"]["steps"]
        assert [(s["card"]["name"], s["relation"], s["reverse"]) for s in steps] == [
            ("App", ws.rel["REL-174"], False),
            ("Data", ws.rel["REL-119"], False),
        ]
        assert cards["Unit"]["path"]["steps"][0]["reverse"] is True
        assert "Other service" not in str(found) and "Elsewhere" not in str(found)

    @pytest.mark.parametrize(
        ("kind", "purpose", "role"),
        [
            ("OrganizationalUnit", None, "ownership"),
            ("Project", None, "change"),
            ("Policy", "ownership", "context"),
            ("AIUseCase", "change", "context"),
            ("Application", None, "dependency"),
        ],
    )
    async def test_what_a_relationship_says_about_the_card(self, ws, kind, purpose, role):
        service, card = await ws.card("GovService", "Service"), await ws.card(kind, "Card")
        relation = Relation(type="x", source_id=service.id, target_id=card.id)
        assert service_trace.role_of(relation, card, (None, purpose)) == role

    async def test_a_relationship_that_ended_is_not_a_dependency(self, ws):
        service = await ws.card("GovService", "Service")
        app = await ws.card("Application", "App")
        await ws.link(service, 174, app, endOfLife="2020-01-01")
        found = await ws.get("reader", f"/reports/service-traceability?card_id={service.id}")
        assert all(layer["cards"] == [] for layer in found["layers"])


class TestCapabilityApplications:
    """F08."""

    async def test_a_module_is_not_an_application(self, ws):
        capability = await ws.card("BusinessCapability", "Capability")
        second = await ws.card("BusinessCapability", "Second")
        direct, behind = [await ws.card("Application", n) for n in ("Direct", "Behind")]
        module, own = [await ws.card("ApplicationModule", n) for n in ("Module", "Own module")]
        await ws.link(direct, 152, capability)
        await ws.link(direct, 152, second)
        await ws.link(module, 153, capability)
        await ws.link(behind, 140, module)
        # A module of an application that supports it directly adds nothing.
        await ws.link(own, 153, capability)
        await ws.link(direct, 140, own)

        found = await ws.get("reader", "/reports/govorg/capabilities")
        row = _row(found["capabilities"], "Capability")
        assert _names(row["applications"]) == ["Direct"]
        assert _names(row["parts"]) == ["Module", "Own module"]
        assert _names(row["applications_through_parts"]) == ["Behind"]
        steps = row["applications_through_parts"][0]["path"]["steps"]
        assert [s["card"]["name"] for s in steps] == ["Module", "Behind"]
        assert found["summary"]["applications"] == 1

        heat = await ws.get("reader", "/reports/capability-heatmap")
        items = heat["items"] if isinstance(heat, dict) else heat
        assert _row(items, "Capability")["app_count"] == len(row["applications"])


class TestProjectAlignment:
    """F09."""

    async def test_only_used_leaves_out_what_is_also_changed(self, ws):
        project = await ws.card("Project", "Project", {"projectStatus": "active"})
        both, used, changed = [
            await ws.card("Application", n) for n in ("Both", "Only used", "Only changed")
        ]
        await ws.link(project, 581, both)
        await ws.link(project, 581, used)
        await ws.link(project, 681, both, {"deliveryStatus": "delivered"})
        await ws.link(project, 681, changed, {"deliveryStatus": "proposed"})

        path = f"/reports/govorg/project-alignment/{project.id}"
        found = await ws.get("reader", path)
        assert found["summary"] == {
            "affected": 3,
            "changed": 2,
            "changed_and_used": 1,
            "only_used": 1,
            "delivered": 1,
        }
        assert _names(found["only_used"]) == ["Only used"]
        # Both relationships stay visible.
        assert _names(found["uses"]) == ["Both", "Only used"]
        assert {c["card"]["name"]: c["also_used"] for c in found["changes"]} == {
            "Both": True,
            "Only changed": False,
        }
        assert found["project"]["cancelled"] is False
        # A cancelled project keeps its history, the objective it was for included.
        await ws.link(project, 23, await ws.card("Objective", "Objective"))
        project.attributes = {"projectStatus": "cancelled"}
        await ws.db.flush()
        found = await ws.get("reader", path)
        assert found["project"]["cancelled"] is True
        assert _names(found["objectives"]) == ["Objective"]


class TestFreshness:
    """Never confirmed is not overdue."""

    async def test_the_two_are_counted_apart(self, ws):
        now = datetime.now(timezone.utc)
        for name, days in (("Old", 200), ("Recent", 5), ("Never", None)):
            card = await ws.card("Application", name)
            card.last_confirmed_at = days and now - timedelta(days=days)
        await ws.db.flush()
        summary = (await ws.get("reader", "/reports/freshness?stale_days=90"))["summary"]
        assert (summary["stale"], summary["never_confirmed"], summary["overdue"]) == (2, 1, 1)
        assert summary["confirmed"] == 1


class TestReadiness:
    """A draft is no failure, and a data model card has no state of its own."""

    async def test_a_data_model_card_is_not_called_current(self, ws):
        for kind in ("Application", "DataModel"):
            await ws.card(kind, kind)
        summary = (await ws.get("reader", "/reports/govorg/inventory-readiness"))["summary"]
        assert (summary["cards"], summary["unconfirmed_current"]) == (2, 1)


class TestOperationsOnData:
    """F06: what an application does with a data entity is recorded, never assumed."""

    ANSWERS = {
        "createsData": "no",
        "readsData": "yes",
        "updatesData": "unknown",
    }

    async def _uses(self, ws, attributes: dict) -> tuple[str, dict]:
        app, data = await ws.card("Application", "App"), await ws.card("DataObject", "Data")
        ends = {"source_id": str(app.id), "target_id": str(data.id)}
        body = {"type": ws.rel["REL-119"], **ends, "attributes": attributes}
        return app.id, body

    async def test_yes_no_and_unknown_are_stored_and_an_empty_one_stays_empty(self, ws):
        app_id, body = await self._uses(ws, self.ANSWERS)
        made = await ws.call("admin", "POST", "/relations", body, 201)
        (read,) = await ws.get("reader", f"/relations?card_id={app_id}")
        assert read["attributes"] == self.ANSWERS
        changed = {**self.ANSWERS, "deletesData": "no"}
        await ws.call("admin", "PATCH", f"/relations/{made['id']}", {"attributes": changed}, 200)
        (read,) = await ws.get("reader", f"/relations?card_id={app_id}")
        assert read["attributes"] == changed

    @pytest.mark.parametrize("value", [True, "maybe", "Yes"])
    async def test_any_other_answer_is_refused(self, ws, value):
        _, body = await self._uses(ws, {"readsData": value})
        await ws.refused("admin", "POST", "/relations", body, 422, "relation_attribute_invalid")

    async def test_a_reader_cannot_record_one(self, ws):
        _, body = await self._uses(ws, self.ANSWERS)
        await ws.call("reader", "POST", "/relations", body, 403)

    async def test_no_other_relationship_has_them(self, ws):
        operations = {"createsData", "readsData", "updatesData", "deletesData"}
        rows = (await ws.db.execute(select(RelationType))).scalars().all()
        holders = {
            rt.key for rt in rows if operations & {a["key"] for a in rt.attributes_schema or []}
        }
        assert holders == {ws.rel["REL-119"]}
        schema = next(rt for rt in rows if rt.key in holders).attributes_schema
        assert {a["key"] for a in schema} == operations
        for attribute in schema:
            assert [o["key"] for o in attribute["options"]] == ["yes", "no", "unknown"]
            assert attribute["required"] is False
