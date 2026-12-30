"""Activating and deactivating building blocks: what stops it, what follows from it,
and that it survives a restart, an update and an import."""

from __future__ import annotations

from datetime import date

import pytest
from sqlalchemy import select

from app.models.card_type import CardType
from app.models.conformance_policy import ConformancePolicy
from app.models.data_collection import CollectionAssignment, CollectionRound
from app.models.relation_type import RelationType
from app.models.servicenow import SnowConnection, SnowMapping
from app.models.survey import Survey
from app.models.viewpoint_definition import ViewpointDefinition
from app.models.web_portal import WebPortal
from app.services import govorg_metamodel

TYPES = "/metamodel/types"
RELATIONS = "/metamodel/relation-types"
#: Nothing needs a licence, and it needs only the owning unit.
LICENSE = f"{TYPES}/License"


async def _switch(ws, key: str, active: bool, status: int = 200):
    return await ws.call("admin", "PATCH", f"{TYPES}/{key}", {"is_hidden": not active}, status)


async def _refused(ws, key: str, active: bool) -> list[dict]:
    detail = (await _switch(ws, key, active, 409))["detail"]
    assert detail["error"] == "type_activation_blocked"
    # The dialog reads the same reasons before anybody tries.
    shown = await ws.get("admin", f"{TYPES}/{key}/activation")
    assert (shown["active"], shown["blockers"]) == (not active, detail["blockers"])
    return detail["blockers"]


async def _keys(ws, path: str, query: str = "") -> set[str]:
    return {row["key"] for row in await ws.get("admin", path + query)}


class TestSwitch:
    async def test_everything_is_active_until_somebody_says_otherwise(self, ws):
        assert len(await _keys(ws, TYPES)) == 55
        assert await ws.get("admin", f"{LICENSE}/activation") == {
            "key": "License",
            "active": True,
            "blockers": [],
        }

    async def test_it_leaves_and_comes_back_with_its_settings(self, ws):
        types, relations = await _keys(ws, TYPES), await _keys(ws, RELATIONS)
        shown = await ws.get("admin", LICENSE)
        shown["fields_schema"][-1]["fields"].append(
            {"key": "ours", "label": "Ours", "type": "text"}
        )
        edit = {"color": "#123456", "fields_schema": shown["fields_schema"]}
        kept = await ws.call("admin", "PATCH", LICENSE, edit)

        await _switch(ws, "License", False)
        assert types - await _keys(ws, TYPES) == {"License"}
        gone = relations - await _keys(ws, RELATIONS)
        assert ws.rel["REL-247"] in gone
        rows = await ws.get("admin", f"{RELATIONS}?include_hidden=true")
        ends = {r["key"]: {r["source_type_key"], r["target_type_key"]} for r in rows}
        assert gone == {key for key, pair in ends.items() if "License" in pair}

        back = await _switch(ws, "License", True)
        assert (back["color"], back["fields_schema"]) == ("#123456", kept["fields_schema"])
        assert await _keys(ws, TYPES) == types
        assert await _keys(ws, RELATIONS) == relations

    async def test_only_a_metamodel_administrator_switches_or_asks(self, ws):
        await ws.call("reader", "PATCH", LICENSE, {"is_hidden": True}, 403)
        await ws.get("reader", f"{LICENSE}/activation", 403)
        await ws.get("admin", f"{TYPES}/Nope/activation", 404)

    async def test_a_relation_type_follows_its_building_blocks(self, ws):
        await _switch(ws, "License", False)
        path = f"{RELATIONS}/{ws.rel['REL-247']}"
        await ws.refused("admin", "POST", f"{path}/restore", None, 409, "card_type_inactive")
        assert (await ws.call("admin", "PATCH", path, {"is_hidden": False}))["is_hidden"] is True

    async def test_a_type_the_workspace_added_is_hidden_as_before(self, ws):
        body = {"key": "Local", "label": "Local", "category": "Application"}
        await ws.call("admin", "POST", TYPES, body, None)
        await ws.card("Local", "In use")
        assert (await _switch(ws, "Local", False))["is_hidden"] is True


class TestWhatStopsIt:
    async def test_cards_archived_ones_too(self, ws):
        await ws.card("License", "One")
        await ws.card("License", "Old", status="ARCHIVED")
        (cards,) = await _refused(ws, "License", False)
        assert (cards["reason"], cards["count"], cards["archived"]) == ("cards", 2, 1)

    async def test_a_building_block_that_needs_it(self, ws):
        (needed,) = await _refused(ws, "Phase", False)
        assert needed == {
            "reason": "required_by",
            "count": 1,
            "items": [{"key": "Step", "label": "Step"}],
        }
        await _switch(ws, "Step", False)
        await _switch(ws, "Phase", False)
        # And back in the other order.
        (missing,) = await _refused(ws, "Step", True)
        assert (missing["reason"], [i["key"] for i in missing["items"]]) == ("needs", ["Phase"])
        await _switch(ws, "Phase", True)
        await _switch(ws, "Step", True)

    async def test_a_module(self, ws):
        await _switch(ws, "Activity", False)
        (module,) = await _refused(ws, "BusinessProcess", False)
        assert (module["reason"], module["items"]) == ("module", [{"key": "bpm", "label": "BPM"}])
        await ws.call("admin", "PATCH", "/settings/bpm-enabled", {"enabled": False})
        # Turning a module off deactivates nothing by itself.
        assert "BusinessProcess" in await _keys(ws, TYPES)
        await _switch(ws, "BusinessProcess", False)
        await ws.refused(
            "admin", "PATCH", "/settings/bpm-enabled", {"enabled": True}, 409, "card_type_inactive"
        )
        await _switch(ws, "BusinessProcess", True)
        await ws.call("admin", "PATCH", "/settings/bpm-enabled", {"enabled": True})

    async def test_what_people_or_systems_are_asked_for(self, ws):
        unit = await ws.card("OrganizationalUnit", "Unit")
        link = SnowConnection(name="Source", instance_url="https://example.com")
        ask = CollectionRound(name="Round", due_date=date(2027, 1, 31))
        ws.db.add_all([link, ask])
        await ws.db.flush()

        def collection(status: str) -> CollectionAssignment:
            return CollectionAssignment(
                round_id=ask.id,
                unit_card_id=unit.id,
                type_keys=["License"],
                content="blank",
                status=status,
            )

        def mapping(active: bool) -> SnowMapping:
            return SnowMapping(
                connection_id=link.id, card_type_key="License", snow_table="t", is_active=active
            )

        # Finished, unpublished or switched off: nobody is waiting for it.
        idle = [
            Survey(name="Draft", target_type_key="License", status="draft"),
            WebPortal(name="Draft", slug="draft", card_type="License", is_published=False),
            collection("imported"),
            mapping(False),
        ]
        ws.db.add_all(idle)
        await ws.db.flush()
        assert (await ws.get("admin", f"{LICENSE}/activation"))["blockers"] == []

        live = [
            Survey(name="Open survey", target_type_key="License", status="active"),
            WebPortal(name="Portal", slug="live", card_type="License", is_published=True),
            collection("sent"),
            mapping(True),
        ]
        ws.db.add_all(live)
        await ws.db.flush()
        found = await _refused(ws, "License", False)
        assert [(b["reason"], b["count"], [i["label"] for i in b["items"]]) for b in found] == [
            ("survey", 1, ["Open survey"]),
            ("portal", 1, ["Portal"]),
            ("collection", 1, []),
            ("servicenow", 1, []),
        ]


class TestNothingIsAddedToIt:
    async def test_no_card_survey_portal_or_sync(self, ws):
        link = SnowConnection(name="Source", instance_url="https://example.com")
        ws.db.add(link)
        await ws.db.flush()
        await _switch(ws, "License", False)
        for path, body in (
            ("/cards", {"type": "License", "name": "New"}),
            ("/surveys", {"name": "S", "target_type_key": "License"}),
            ("/web-portals", {"name": "P", "slug": "p", "card_type": "License"}),
            (
                "/servicenow/mappings",
                {
                    "connection_id": str(link.id),
                    "card_type_key": "License",
                    "snow_table": "t",
                    "field_mappings": [],
                },
            ),
        ):
            await ws.refused("admin", "POST", path, body, 409, "card_type_inactive")
        row = {"row_index": 0, "type": "License", "name": "New"}
        done = await ws.call("admin", "POST", "/cards/bulk-create", {"cards": [row]})
        assert (done["created"], done["failed"]) == (0, 1)
        assert "License" in done["results"][0]["error"]
        await _switch(ws, "License", True)
        await ws.call("admin", "POST", "/cards", {"type": "License", "name": "New"}, 201)

    async def test_what_was_prepared_before_is_not_sent_or_published(self, ws):
        survey = Survey(name="S", target_type_key="License", status="draft")
        portal = WebPortal(name="P", slug="p", card_type="License", is_published=False)
        ws.db.add_all([survey, portal])
        await ws.db.flush()
        await _switch(ws, "License", False)
        for method, path, body in (
            ("POST", f"/surveys/{survey.id}/send", {}),
            ("PATCH", f"/web-portals/{portal.id}", {"is_published": True}),
        ):
            await ws.refused("admin", method, path, body, 409, "card_type_inactive")


class TestItStays:
    async def test_after_a_restart_and_an_update(self, ws):
        await _switch(ws, "License", False)
        await govorg_metamodel.ensure_installed(ws.db)
        assert "License" not in await _keys(ws, TYPES)
        assert (await ws.get("admin", "/metamodel/release"))["changes"] == []
        version = govorg_metamodel.shipped_release().version
        await ws.call("admin", "POST", "/metamodel/release/apply", {"version": version})
        assert "License" not in await _keys(ws, TYPES)
        assert ws.rel["REL-247"] not in await _keys(ws, RELATIONS)

    async def test_unless_it_has_cards_again(self, ws):
        """An import or a restore may bring them; they must not be out of reach."""
        await _switch(ws, "Step", False)
        await _switch(ws, "Phase", False)
        await ws.card("Step", "Imported")
        await ws.db.commit()
        await govorg_metamodel.ensure_installed(ws.db)
        rows = await ws.db.execute(
            select(CardType.key)
            .where(CardType.is_hidden.is_(True))
            .execution_options(populate_existing=True)
        )
        # The phase a step needs comes back with it.
        assert rows.scalars().all() == []
        hidden = await ws.db.execute(select(RelationType.key).where(RelationType.is_hidden))
        assert hidden.scalars().all() == []


class TestItExemptsFromNothing:
    async def test_the_evidence_pack_counts_every_requirement(self, ws):
        path = "/reports/govorg/dga-evidence"
        before = await ws.get("reader", path)
        assert not any(r["inactive"] for r in before["requirements"])
        await _switch(ws, "License", False)
        after = await ws.get("reader", path)
        assert after["summary"] == before["summary"]
        assert after["summary"]["source_items"] == after["summary"]["not_assessed"] == 734
        named = [r["inactive"] for r in after["requirements"] if r["inactive"]]
        assert named and all(set(i) == {"License"} for i in named)
        assert named[0]["License"]["en"] == "License"
        assert named[0]["License"]["ar"]

    async def test_a_viewpoint_does_not_look_complete_without_it(self, ws):
        ws.db.add(
            ViewpointDefinition(
                code="TEC-99",
                name_en="v",
                name_ar="v",
                domain="technology",
                level="logical",
                type="list",
                building_blocks=["License", "Application"],
                status="available",
                sort_order=1,
            )
        )
        await ws.card("Application", "Portal")
        await _switch(ws, "License", False)
        body = await ws.get("admin", "/viewpoints/coverage")
        (view,) = [v for v in body["viewpoints"] if v["code"] == "TEC-99"]
        assert (view["data"], view["blocks_counted"]) == ("partial", 2)

    async def test_a_conformance_rule_is_still_evaluated(self, ws):
        rule = {"id": "own", "card_type": "License", "kind": "owner"}
        ws.db.add(ConformancePolicy(version=99, name="P", status="active", rules=[rule]))
        await ws.db.flush()
        await _switch(ws, "License", False)
        body = await ws.get("admin", "/conformance/report")
        (row,) = [r for r in body["rules"] if r["id"] == "own"]
        assert (row["status"], row["total"]) == ("evaluated", 0)


class TestTheNewFields:
    @pytest.mark.parametrize(
        ("kind", "key", "good", "bad"),
        [
            ("Application", "rto", 0, -1),
            ("Application", "rpo", 0.25, "soon"),
            ("Application", "numberOfUsers", 0, 2.5),
            ("Application", "recoveryTier", "notAssessed", "tier9"),
            ("DataObject", "personalData", "yes", "maybe"),
            ("DataObject", "retentionPeriod", 7, -7),
        ],
    )
    async def test_saved_refused_and_cleared(self, ws, kind, key, good, bad):
        card = await ws.card(kind, "Sample")
        path = f"/cards/{card.id}"
        score = (await ws.get("admin", path))["data_quality"]
        saved = await ws.call("admin", "PATCH", path, {"attributes": {key: good}})
        assert saved["attributes"][key] == good
        assert saved["data_quality"] == score
        await ws.call("admin", "PATCH", path, {"attributes": {key: bad}}, 422)
        assert (await ws.get("admin", path))["attributes"][key] == good
        cleared = await ws.call("admin", "PATCH", path, {"attributes": {}})
        assert key not in cleared["attributes"]

    async def test_a_value_from_before_the_limit_does_not_block_other_edits(self, ws):
        card = await ws.card("Application", "Old", {"rto": -1})
        path = f"/cards/{card.id}"
        both = {"attributes": {"rto": -1, "rpo": 4}}
        assert (await ws.call("admin", "PATCH", path, both))["attributes"]["rpo"] == 4
        await ws.call("admin", "PATCH", path, {"attributes": {"rto": -2}}, 422)

    async def test_only_an_administrator_is_offered_the_executive_indicator(self, ws):
        async def readonly(who: str) -> bool:
            kpi = next(t for t in await ws.get(who, TYPES) if t["key"] == "KPI")
            fields = [f for s in kpi["fields_schema"] for f in s["fields"]]
            return next(bool(f.get("readonly")) for f in fields if f["key"] == "metricKey")

        assert await readonly("reader") is True
        assert await readonly("admin") is False

    async def test_reports_keep_no_answer_and_zero_apart(self, ws):
        await ws.card("Application", "Unknown")
        await ws.card("Application", "Nobody", {"numberOfUsers": 0})
        found = await ws.get("admin", "/rationalization/portfolio")
        users = {r["name"]: r["number_of_users"] for r in found["applications"]}
        assert users == {"Unknown": None, "Nobody": 0}

        # Personal data is a fact of its own: a public register may hold it.
        public = {"informationClassification": "public", "personalData": "yes"}
        await ws.card("DataObject", "Register", {**public, "retentionPeriod": 0})
        await ws.card("DataObject", "Plans", {"informationClassification": "confidential"})
        await ws.card("DataObject", "Map", {"personalData": "no"})
        found = await ws.get("admin", "/reports/govorg/data-ownership")
        rows = {r["name"]: (r["personal_data"], r["retention_years"]) for r in found["data"]}
        assert rows == {"Register": ("yes", 0), "Plans": (None, None), "Map": ("no", None)}
        assert found["summary"]["personal_data"] == 1
        assert found["summary"]["personal_data_not_assessed"] == 1
