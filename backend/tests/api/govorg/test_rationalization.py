"""Application rationalization on GovOrg: the portfolio, and decisions reaching the cards."""

from __future__ import annotations

from .conftest import READ

BASE = "/rationalization"
PLANNER = {
    **READ,
    "rationalization.view": True,
    "rationalization.manage": True,
    "inventory.edit": True,
}


def _row(found, name: str) -> dict:
    return next(row for row in found["applications"] if row["name"] == name)


async def test_a_proposal_is_not_a_decision(ws, sample):
    found = await ws.get("admin", f"{BASE}/portfolio")
    legacy, platform = _row(found, "Legacy Permit System"), _row(found, "Licensing Platform")
    assert (legacy["proposal"], legacy["decision"]) == ("eliminate", "eliminate")
    assert [c["name"] for c in legacy["alternatives"]] == ["Licensing Platform"]
    assert (legacy["annual_cost"], legacy["cost_basis"]) == (300000, "estimated")
    # Technical fit 3 is neither low nor high, so the rule does not decide.
    assert (platform["proposal"], platform["decision"]) == ("review", "invest")
    assert "business_fit" in _row(found, "Integration Hub")["missing"]
    wide = await ws.get("admin", f"{BASE}/portfolio?low_max=2&high_min=3")
    assert _row(wide, "Licensing Platform")["proposal"] == "invest"
    await ws.get("admin", f"{BASE}/portfolio?low_max=3&high_min=3", 422)
    await ws.db.refresh(sample["app1"])
    assert sample["app1"].attributes["timeDecision"] == "invest"


async def test_the_portfolio_follows_the_register_permission(ws, sample):
    await ws.get("reader", f"{BASE}/portfolio", 403)
    await ws.get("admin", "/reports/govorg/time", 404)
    await ws.role("reader", {**READ, "rationalization.view": True})
    found = await ws.get("reader", f"{BASE}/portfolio")
    hidden = _row(found, "Licensing Platform")
    assert (hidden["annual_cost"], hidden["cost_basis"], hidden["cost_visible"]) == (
        None,
        None,
        False,
    )
    assert "850000" not in str(found)
    await ws.stakeholder(sample["app1"], "reader")
    shown = _row(await ws.get("reader", f"{BASE}/portfolio"), "Licensing Platform")
    granted = await ws.grants("Application", "responsible", "card.view_costs")
    assert shown["annual_cost"] == (850000 if granted else None)


async def test_a_decision_goes_from_the_assessment_to_the_card(ws, sample):
    await ws.role("practitioner", PLANNER)
    made = await ws.call(
        "practitioner", "POST", f"{BASE}/assessments", {"name": "FY27", "status": "active"}, 201
    )
    path = f"{BASE}/assessments/{made['id']}"
    decision = await ws.call(
        "practitioner",
        "POST",
        f"{path}/decisions",
        {
            "card_id": str(sample["app2"].id),
            "time_decision": "migrate",
            "initiative_id": str(sample["prj1"].id),
        },
        201,
    )
    assert (decision["business_fit"], decision["technical_fit"]) == (2, 1)
    assert decision["proposal"] == "eliminate"
    listed = _row(await ws.get("admin", f"{BASE}/portfolio"), "Legacy Permit System")
    assert listed["assessments"] == [{"id": made["id"], "name": "FY27"}]
    assert listed["decision"] == "eliminate"

    done = await ws.call("practitioner", "PATCH", path, {"status": "completed"})
    assert done["cards_updated"] == 1
    after = _row(await ws.get("admin", f"{BASE}/portfolio"), "Legacy Permit System")
    # A changed decision is a change of the card, so its approval has to be given again.
    assert (after["decision"], after["decision_approved"]) == ("migrate", False)
    assert after["assessments"] == []
