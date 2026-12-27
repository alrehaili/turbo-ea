"""The reports that show one fact show it alike (MR1: D4 to D6, D8, D10)."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from app.models.arb_review import ArbReview
from app.models.ea_review_applicability import EaReviewApplicability
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services import semantics

GAPS = "/reports/gap-analysis"
CHANGES = "/reports/govorg/changes"
ACTIONS = {
    "introduces": "create",
    "enhancesModifies": "modify",
    "replaces": "replace",
    "retires": "retire",
}


async def _change(ws, project, card, action, delivery="proposed"):
    found = await ws.db.execute(
        select(RelationType.key).where(
            RelationType.key.in_(semantics.link_keys("project_change")),
            RelationType.source_type_key == project.type,
            RelationType.target_type_key == card.type,
        )
    )
    row = Relation(
        type=found.scalar_one(),
        source_id=project.id,
        target_id=card.id,
        attributes={"changeAction": action, "deliveryStatus": delivery},
    )
    ws.db.add(row)
    await ws.db.flush()


def _kinds(gaps) -> dict[str, str]:
    return {row["name"]: kind for kind, rows in gaps["buckets"].items() for row in rows}


def _actions(changes) -> dict[str, list[str]]:
    return {row["name"]: row["actions"] for row in changes["changes"]}


async def _app(ws, name, state="current", **kwargs):
    return await ws.card("Application", name, architecture_state=state, **kwargs)


class TestOneChangeCalculation:
    async def test_both_reports_list_and_classify_the_same_changes(self, ws):
        project = await ws.card("Project", "Renewal", {"projectStatus": "active"})
        for action in ACTIONS:
            await _change(ws, project, await _app(ws, f"Current {action}"), action)
        # The case of the review: retired by its project, but not a current card.
        old = await _app(ws, "Case system", "transition")
        await _change(ws, project, old, "retires")
        await _app(ws, "Planned, no project", "target")
        await _app(ws, "Interim, nothing recorded", "transition")
        await _app(ws, "Untouched")

        gaps, changes = await ws.get("reader", GAPS), await ws.get("reader", CHANGES)
        kinds, actions = _kinds(gaps), _actions(changes)
        assert kinds == {
            **{f"Current {action}": kind for action, kind in ACTIONS.items()},
            "Case system": "retire",
            "Planned, no project": "create",
            "Interim, nothing recorded": "not_recorded",
        }
        assert kinds.keys() == actions.keys()
        for name, kind in kinds.items():
            assert [ACTIONS[a] for a in actions[name]] == ([] if kind == "not_recorded" else [kind])
        assert gaps["summary"]["total_changes"] == changes["summary"]["changes"] == 7
        assert gaps["summary"]["untraceable"] == changes["summary"]["untraced"] == 2

    async def test_a_cancelled_project_changes_nothing(self, ws):
        cancelled = await ws.card("Project", "Stopped", {"projectStatus": "cancelled"})
        await _change(ws, cancelled, await _app(ws, "Still in use"), "retires")
        planned = await _app(ws, "Still planned", "target")
        await _change(ws, cancelled, planned, "introduces")
        gaps, changes = await ws.get("reader", GAPS), await ws.get("reader", CHANGES)
        assert _kinds(gaps) == {"Still planned": "create"}
        assert [r["name"] for r in gaps["untraceable"]] == ["Still planned"]
        assert _actions(changes) == {"Still planned": ["introduces"]}

    async def test_project_status_is_not_the_kind_of_change(self, ws):
        project = await ws.card(
            "Project", "Renewal", {"projectStatus": "suspended", "priority": "high"}
        )
        other = await ws.card("Project", "Second", {"projectStatus": "active"})
        card = await _app(ws, "Portal")
        await _change(ws, project, card, "enhancesModifies", "delivered")
        await _change(ws, other, card, "retires", "delivered")
        found = await ws.get("reader", GAPS)
        row = found["buckets"]["retire"][0]
        assert [(w["name"], w["status"], w["kind"], w["priority"]) for w in row["initiatives"]] == [
            ("Renewal", "suspended", "modify", "high"),
            ("Second", "active", "retire", None),
        ]
        # Nobody records a priority for a change, so none is made up.
        assert row["priority"] is None
        assert (row["delivery"], found["summary"]["delivered"]) == ("delivered", 1)

    async def test_the_new_card_names_the_one_it_succeeds(self, ws):
        old = await _app(ws, "Old")
        await _app(ws, "New", "target", successor_id=old.id)
        gaps, changes = await ws.get("reader", GAPS), await ws.get("reader", CHANGES)
        assert _kinds(gaps) == {"New": "replace"}
        assert gaps["buckets"]["replace"][0]["replaces"]["name"] == "Old"
        assert changes["changes"][0]["baseline"]["name"] == "Old"

    async def test_a_hidden_card_is_in_neither(self, ws):
        from tests.api.govorg.test_reports import _hide

        project = await ws.card("Project", "Renewal", {"projectStatus": "active"})
        await _change(ws, project, await _app(ws, "Secret"), "retires")
        await _hide(ws, "Application")
        gaps, changes = await ws.get("reader", GAPS), await ws.get("reader", CHANGES)
        assert (_kinds(gaps), _actions(changes)) == ({}, {})
        await ws.get("outsider", GAPS, status=403)


class TestOneProjectPopulation:
    @pytest.mark.parametrize("status", ["cancelled", "completed", "suspended", "active"])
    async def test_executive_governance_and_ea_value_count_the_same_projects(self, ws, status):
        for name, state in (("Running", "active"), ("Other", status)):
            project = await ws.card("Project", name, {"projectStatus": state})
            ws.db.add(
                EaReviewApplicability(
                    card_id=project.id,
                    decision="required",
                    criteria_reference="v1",
                    justification="x",
                )
            )
            ws.db.add(
                ArbReview(
                    title=name,
                    subject_card_id=project.id,
                    status="approved",
                    decided_at=datetime.now(timezone.utc),
                )
            )
        await ws.db.flush()
        page = await ws.get("admin", "/reports/executive/governance")
        value = await ws.get("admin", "/reports/govorg/executive-value")
        coverage = page["activity"]["review_coverage"]
        counted = 1 if status == "cancelled" else 2
        assert coverage["population"] == value["governance"]["projects"] == counted
        assert coverage["requiring_review"] == value["governance"]["required"] == counted
        assert coverage["cancelled"] == 2 - counted
        # The review of the cancelled project happened and stays counted as activity.
        assert page["activity"]["arb"]["approved"] == 2
