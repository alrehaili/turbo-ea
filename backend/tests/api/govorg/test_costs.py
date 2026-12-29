"""Amounts need the cost permission, for reading and for entering (GD-29)."""

from __future__ import annotations

import pytest

from app.models.relation import Relation

MEMBER = {
    "inventory.view": True,
    "inventory.create": True,
    "inventory.edit": True,
    "inventory.bulk_edit": True,
    "relations.manage": True,
    "relations.view": True,
    "reports.ea_dashboard": True,
    "reports.portfolio": True,
    "reports.cost": True,
    "bpm.view": True,
    "ppm.view": True,
}
SECRET = 850000


@pytest.fixture
async def money(ws, sample):
    """A member who edits but does not see costs, and one who does."""
    await ws.role("practitioner", MEMBER)
    await ws.role("reviewer", {**MEMBER, "costs.view": True})
    relation = await ws.link(
        sample["prj2"], 285, sample["cl1"], {"incrementalAnnualCost": SECRET, "funding": "approved"}
    )
    return sample, relation


async def test_no_report_or_graph_shows_an_amount(ws, money):
    sample, relation = money
    paths = (
        f"/cards/{sample['app1'].id}",
        "/cards?type=Application&page_size=100",
        f"/relations?card_id={sample['prj2'].id}",
        "/reports/dependencies",
        "/reports/portfolio?type=Application&x_axis=businessFit&y_axis=technicalFit",
        "/reports/matrix?row_type=Project&col_type=CloudEnvironment",
        "/reports/capability-heatmap",
        "/reports/govorg/cloud",
        "/rationalization/portfolio",
        "/reports/bpm/process-map",
    )
    seen = 0
    for path in paths:
        closed = await ws.call("practitioner", "GET", path, status=None)
        assert str(SECRET) not in str(closed), path
        opened = await ws.call("reviewer", "GET", path, status=None)
        seen += str(SECRET) in str(opened)
    assert seen >= 4, "the same readers with the permission do see it"


async def test_an_editor_without_access_keeps_the_stored_amount(ws, money):
    sample, relation = money
    card = sample["app1"]
    changed = {**card.attributes, "annualOperatingCost": 1, "criticality": "high"}
    await ws.call("practitioner", "PATCH", f"/cards/{card.id}", {"attributes": changed})
    await ws.db.refresh(card)
    assert card.attributes["annualOperatingCost"] == SECRET
    assert card.attributes["criticality"] == "high"

    cleared = {k: v for k, v in card.attributes.items() if k != "annualOperatingCost"}
    await ws.call("practitioner", "PATCH", f"/cards/{card.id}", {"attributes": cleared})
    await ws.db.refresh(card)
    assert card.attributes["annualOperatingCost"] == SECRET

    bulk = {
        "ids": [str(card.id)],
        "updates": {
            "attributes": {**card.attributes, "annualOperatingCost": 2, "criticality": "low"}
        },
    }
    await ws.call("practitioner", "PATCH", "/cards/bulk", bulk)
    await ws.db.refresh(card)
    assert (card.attributes["annualOperatingCost"], card.attributes["criticality"]) == (
        SECRET,
        "low",
    )

    body = {"attributes": {"incrementalAnnualCost": 3, "funding": "notFunded"}}
    await ws.call("practitioner", "PATCH", f"/relations/{relation.id}", body)
    row = await ws.db.get(Relation, relation.id, populate_existing=True)
    assert row.attributes["incrementalAnnualCost"] == SECRET
    assert row.attributes["funding"] == "notFunded"


async def test_a_new_record_with_an_amount_is_refused(ws, money):
    sample, _ = money
    card = {
        "type": "Application",
        "name": "New",
        "attributes": {"annualOperatingCost": 5, "costBasis": "estimated"},
    }
    await ws.call("practitioner", "POST", "/cards", card, 403)
    await ws.call("reviewer", "POST", "/cards", card, 201)
    link = {
        "type": ws.rel["REL-285"],
        "source_id": str(sample["prj1"].id),
        "target_id": str(sample["cl1"].id),
        "attributes": {"incrementalAnnualCost": 5},
    }
    await ws.call("practitioner", "POST", "/relations", link, 403)
    link["attributes"] = {"funding": "approved"}
    await ws.call("practitioner", "POST", "/relations", link, 201)


async def test_the_matrix_cannot_be_filtered_by_a_hidden_amount(ws, money):
    """A filter would let a reader find the amount by trying values."""
    path = (
        "/reports/matrix?row_type=Project&col_type=CloudEnvironment"
        "&attr_filters=%7B%22incrementalAnnualCost%22%3A%5B%22850000%22%5D%7D"
    )
    answer = await ws.call("practitioner", "GET", path, status=None)
    assert str(SECRET) not in str(answer)


async def test_whole_landscape_files_need_every_amount(ws, money):
    everything = {"admin.export_workspace": True, "admin.import_workspace": True}
    await ws.role("practitioner", {**MEMBER, **everything})
    answer = await ws.call("practitioner", "GET", "/workspace/export", status=None)
    assert "detail" in answer
