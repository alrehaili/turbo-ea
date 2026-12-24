"""The technology standards check on GovOrg data (GD-33, FC05-11, AC-07)."""

from __future__ import annotations

from datetime import timedelta

import pytest

from app.models.tech_standard import StandardApplicability, StandardException, TechStandard
from app.services import semantics

BASE = "/tech-standards"
MANAGE = {
    "inventory.view": True,
    "reports.ea_dashboard": True,
    "assessments.view": True,
    "tech_standards.view": True,
    "tech_standards.manage": True,
}


@pytest.fixture
async def landscape(ws):
    """One application on Java, one on Python, both used in production."""
    java = await ws.card(
        "TechnologyProduct",
        "Java 17",
        {"productCategory": "programmingLanguage", "productVersionModel": "17"},
    )
    python = await ws.card(
        "TechnologyProduct",
        "Python 3",
        {"productCategory": "programmingLanguage", "productVersionModel": "3.12"},
    )
    portal = await ws.card("Application", "Portal")
    engine = await ws.card("Application", "Engine")
    host = await ws.card("Server", "srv-1", {"environment": ["production"]})
    for application, product in ((portal, java), (engine, python)):
        await ws.link(application, 233, product)
        await ws.link(application, 190, host)
    return {"java": java, "python": python, "portal": portal, "engine": engine, "host": host}


async def _standard(ws, name, status, **scope):
    row = TechStandard(name=name, category="technology", status=status, mandate="mandatory")
    ws.db.add(row)
    await ws.db.flush()
    if scope:
        ws.db.add(StandardApplicability(standard_id=row.id, **scope))
        await ws.db.flush()
    return row


async def _results(ws, who="reader") -> dict[str, dict]:
    found = await ws.get(who, f"{BASE}/compliance-scan")
    return {row["asset"]["name"]: row for row in found["deployments"]}, found


async def _exception(ws, standard, card, **values):
    row = StandardException(
        standard_id=standard.id, card_id=card.id, status="approved", justification="x", **values
    )
    ws.db.add(row)
    await ws.db.flush()
    return row


class TestCheck:
    async def test_nothing_scoped_gives_no_figure(self, ws, landscape):
        await _standard(ws, "Unscoped", "preferred")
        rows, found = await _results(ws)
        assert {r["result"] for r in rows.values()} == {"not_assessed"}
        assert found.get("compliance_pct") is None

    async def test_preferring_one_language_says_nothing_about_another(self, ws, landscape):
        await _standard(ws, "Java", "preferred", product_id=landscape["java"].id)
        rows, found = await _results(ws)
        assert rows["Portal"]["result"] == "compliant"
        assert (rows["Engine"]["result"], rows["Engine"]["reason"]) == (
            "not_assessed",
            "no_standard",
        )

    async def test_the_closest_scope_decides(self, ws, landscape):
        await _standard(ws, "Languages", "prohibited", product_category="programmingLanguage")
        await _standard(ws, "Java", "approved", product_id=landscape["java"].id)
        rows, _ = await _results(ws)
        assert (rows["Portal"]["result"], rows["Engine"]["result"]) == (
            "compliant",
            "non_compliant",
        )
        # The support date of the vendor stands beside the result and never feeds it.
        landscape["java"].attributes = {
            **landscape["java"].attributes,
            "supportEndDate": "2001-01-01",
        }
        await ws.db.flush()
        rows, _ = await _results(ws)
        assert rows["Portal"]["result"] == "compliant"
        assert rows["Portal"]["vendor_support_end"] == "2001-01-01"

    async def test_a_version_written_differently_is_not_assessed(self, ws, landscape):
        await _standard(
            ws,
            "Java 8",
            "prohibited",
            product_id=landscape["java"].id,
            version_from="8",
            version_to="8",
        )
        for version, result in (
            ("8.0.1", "non_compliant"),
            ("8", "non_compliant"),
            ("8u202", "not_assessed"),
            ("17", "not_assessed"),
        ):
            landscape["java"].attributes = {
                "productCategory": "programmingLanguage",
                "productVersionModel": version,
            }
            await ws.db.flush()
            rows, _ = await _results(ws)
            assert rows["Portal"]["result"] == result, version

    async def test_exceptions_by_date_and_limits(self, ws, landscape, today):
        standard = await _standard(
            ws, "Languages", "restricted", product_category="programmingLanguage"
        )
        waiver = await _exception(ws, standard, landscape["portal"])
        rows, _ = await _results(ws)
        assert rows["Portal"]["result"] == "non_compliant", "no end date covers nothing"
        waiver.expiry_date = today - timedelta(days=2)
        await ws.db.flush()
        assert (await _results(ws))[0]["Portal"]["result"] == "non_compliant"
        waiver.expiry_date = today + timedelta(days=30)
        await ws.db.flush()
        rows, found = await _results(ws)
        assert rows["Portal"]["result"] == "approved_exception"
        assert rows["Portal"]["exception_id"] == str(waiver.id)
        assert rows["Engine"]["result"] == "non_compliant"
        waiver.product_version = "11"
        await ws.db.flush()
        assert (await _results(ws))[0]["Portal"]["result"] == "non_compliant"

    async def test_a_hidden_asset_is_left_out(self, ws, landscape):
        from tests.api.govorg.test_reports import _hide

        await _standard(ws, "Java", "approved", product_id=landscape["java"].id)
        await _hide(ws, "Application")
        _, found = await _results(ws)
        assert "Portal" not in str(found)


class TestScopeEditor:
    async def test_scopes_come_from_the_metamodel(self, ws, landscape):
        await ws.role("reviewer", MANAGE)
        options = await ws.get("reviewer", f"{BASE}/scope-options")
        assert "programmingLanguage" in str(options)
        standard = await _standard(ws, "Java", "approved")
        path = f"{BASE}/{standard.id}/scopes"
        body = {"scopes": [{"product_category": "programmingLanguage", "version_from": "17"}]}
        await ws.call("reader", "PUT", path, body, 403)
        await ws.call("reviewer", "PUT", path, body)
        wrong = {"scopes": [{"product_category": "notACategory"}]}
        answer = await ws.call("reviewer", "PUT", path, wrong, status=None)
        assert "detail" in answer
        semantics.use_profile(None)
        await ws.call("reviewer", "PUT", path, body, 404)


class TestExceptionRules:
    async def _request(self, ws, landscape, **values):
        standard = await _standard(ws, "Java", "restricted", product_id=landscape["java"].id)
        body = {"card_id": str(landscape["portal"].id), "justification": "Needed", **values}
        return await ws.call("practitioner2", "POST", f"{BASE}/{standard.id}/exceptions", body, 201)

    @pytest.fixture(autouse=True)
    async def roles(self, ws):
        await ws.role("practitioner", MANAGE)
        await ws.role("approver", {**MANAGE, "tech_standards.approve_exception": True})

    async def test_an_exception_needs_an_end_date(self, ws, landscape, today):
        found = await self._request(ws, landscape)
        path = f"{BASE}/exceptions/{found['id']}"
        answer = await ws.call("approver", "POST", f"{path}/decision?action=approve", status=None)
        assert "detail" in answer
        soon = (today + timedelta(days=90)).isoformat()
        await ws.call("practitioner2", "PATCH", path, {"expiry_date": soon})
        approved = await ws.call("approver", "POST", f"{path}/decision?action=approve")
        assert (approved["status"], approved["expiry_date"]) == ("approved", soon)
        rows, _ = await _results(ws)
        assert rows["Portal"]["result"] == "approved_exception"

        # Never extended in place; made shorter with a reason.
        later = (today + timedelta(days=200)).isoformat()
        for change in ({"expiry_date": later, "expiry_reason": "More time"}, {"expiry_date": None}):
            answer = await ws.call("approver", "PATCH", path, change, status=None)
            assert "detail" in answer, change
        earlier = (today + timedelta(days=30)).isoformat()
        shorter = await ws.call(
            "approver", "PATCH", path, {"expiry_date": earlier, "expiry_reason": "Moved sooner"}
        )
        assert shorter["expiry_date"] == earlier


class TestRecordingTheCheck:
    async def test_a_restricted_reader_does_not_record_it(self, ws, landscape):
        from tests.api.govorg.test_reports import _hide

        await _standard(ws, "Java", "approved", product_id=landscape["java"].id)
        body = {"title": "Check of the quarter", "scope": "All deployments"}
        path = "/architecture-assessments/from-standards-check"
        await ws.call("admin", "POST", path, body, 403)
        found = await ws.call("practitioner", "POST", path, body, 201)
        assert found["result_counts"]["compliant"] == 1
        assert found["result_counts"]["not_assessed"] == 1
        assert found["item_count"] == 2

        await _hide(ws, "Server")
        await ws.role("reader", {**MANAGE, "assessments.manage": True})
        await ws.call("reader", "POST", path, body, 403)
