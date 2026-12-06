"""One graph policy across the relation readers (fix plan Parts 02 and 03).

The card page's Relations section (``GET /relations``) and its dependency graph
(``GET /reports/dependencies``) once showed different neighbours for the same
card: the graph kept cards of hidden card types (legacy generic types under the
exact NORA profile), the list dropped them. These tests pin one default policy
— same direct neighbours, hidden types left out but counted, never a card the
reader may not read — and the impact engine's temporal contract: only relations
in effect on the analysis date are walked, and the result says what it means.
"""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.models.card_type import CardType
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_risk,
    create_role,
    create_user,
)

TODAY = date.today()
PAST = (TODAY - timedelta(days=400)).isoformat()
RECENT = (TODAY - timedelta(days=30)).isoformat()
FUTURE = (TODAY + timedelta(days=200)).isoformat()


@pytest.fixture
async def graph(db):
    """A mixed native / legacy graph around one application.

    Core App ─uses→ Sync API (Interface, native)
    Core App ─runs on→ Old Server (ITComponent, hidden legacy type)
    Core App ─runs on→ Secret Box (ITComponent hidden *and* denied to the analyst)
    Core App ─uses→ Next API (relation starts in the future)
    Core App ─uses→ Gone API (relation ended)
    Sync API ─uses→ Ledger (second hop, native)
    """
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="analyst",
        label="Analyst",
        permissions={"reports.ea_dashboard": True, "inventory.view": True},
    )
    await create_card_type(db, key="Application", label="Application", category="Application")
    await create_card_type(db, key="Interface", label="Interface", category="Application")
    await create_card_type(
        db, key="ITComponent", label="IT Component", category="Technology", is_hidden=True
    )
    await create_card_type(db, key="Vault", label="Vault", category="Technology", is_hidden=True)
    for key, src, tgt in (
        ("relAppToInterface", "Application", "Interface"),
        ("relInterfaceToApp", "Interface", "Application"),
        ("relAppToITC", "Application", "ITComponent"),
        ("relAppToVault", "Application", "Vault"),
    ):
        await create_relation_type(
            db,
            key=key,
            label="uses",
            reverse_label="used by",
            source_type_key=src,
            target_type_key=tgt,
        )
    admin = await create_user(db, email="admin@test.com", role="admin")
    analyst = await create_user(db, email="analyst@test.com", role="analyst")
    mk = lambda t, n: create_card(db, card_type=t, name=n, user_id=admin.id)  # noqa: E731
    app = await mk("Application", "Core App")
    sync = await mk("Interface", "Sync API")
    nxt = await mk("Interface", "Next API")
    gone = await mk("Interface", "Gone API")
    ledger = await mk("Application", "Ledger")
    old = await mk("ITComponent", "Old Server")
    secret = await mk("Vault", "Secret Box")
    await create_relation(db, type_key="relAppToInterface", source_id=app.id, target_id=sync.id)
    await create_relation(db, type_key="relAppToITC", source_id=app.id, target_id=old.id)
    await create_relation(db, type_key="relAppToVault", source_id=app.id, target_id=secret.id)
    await create_relation(
        db,
        type_key="relAppToInterface",
        source_id=app.id,
        target_id=nxt.id,
        lifecycle={"active": FUTURE},
    )
    await create_relation(
        db,
        type_key="relAppToInterface",
        source_id=app.id,
        target_id=gone.id,
        lifecycle={"active": PAST, "endOfLife": RECENT},
    )
    await create_relation(db, type_key="relInterfaceToApp", source_id=sync.id, target_id=ledger.id)
    # The analyst may not read Vault cards at all.
    vault = (await db.execute(select(CardType).where(CardType.key == "Vault"))).scalar_one()
    vault.role_permissions = {"analyst": {"inventory.view": False}}
    await db.flush()
    PermissionService.invalidate_type_permission_cache()
    return {
        "admin": admin,
        "analyst": analyst,
        "app": app,
        "sync": sync,
        "next": nxt,
        "gone": gone,
        "ledger": ledger,
        "old": old,
        "secret": secret,
    }


def _names(nodes, center_id) -> set[str]:
    return {n["name"] for n in nodes if n["id"] != str(center_id)}


class TestDirectNeighboursReconcile:
    async def _relations_neighbours(self, client, user, card):
        resp = await client.get(f"/api/v1/relations?card_id={card.id}", headers=auth_headers(user))
        assert resp.status_code == 200
        out = set()
        for r in resp.json():
            other = r["target"] if r["source_id"] == str(card.id) else r["source"]
            out.add(other["name"])
        return out

    async def test_list_and_graph_agree_on_direct_neighbours(self, client, db, graph):
        admin, app = graph["admin"], graph["app"]
        listed = await self._relations_neighbours(client, admin, app)
        resp = await client.get(
            f"/api/v1/reports/dependencies?center_id={app.id}&depth=1",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        body = resp.json()
        # The list returns every row (all-time); the graph too, with lifecycle.
        assert _names(body["nodes"], app.id) == listed
        assert "Old Server" not in listed
        assert "Secret Box" not in listed
        # Hidden-type neighbours are disclosed, not silently dropped.
        assert body["scope"] == {
            "hidden_types_included": False,
            "hidden_type_neighbour_count": 2,
            "hidden_type_neighbours_by_card": {str(app.id): 2},
        }

    async def test_include_hidden_types_shows_them_on_purpose(self, client, db, graph):
        admin, app = graph["admin"], graph["app"]
        resp = await client.get(
            f"/api/v1/reports/dependencies?center_id={app.id}&depth=1&include_hidden_types=true",
            headers=auth_headers(admin),
        )
        body = resp.json()
        assert {"Old Server", "Secret Box"} <= _names(body["nodes"], app.id)
        assert body["scope"]["hidden_types_included"] is True
        assert body["scope"]["hidden_type_neighbour_count"] == 0

    async def test_unreadable_cards_are_neither_shown_nor_counted(self, client, db, graph):
        analyst, app = graph["analyst"], graph["app"]
        resp = await client.get(
            f"/api/v1/reports/dependencies?center_id={app.id}&depth=1&include_hidden_types=true",
            headers=auth_headers(analyst),
        )
        names = _names(resp.json()["nodes"], app.id)
        assert "Secret Box" not in names
        assert "Old Server" in names
        resp = await client.get(
            f"/api/v1/reports/dependencies?center_id={app.id}&depth=1",
            headers=auth_headers(analyst),
        )
        # Only the readable hidden-type card is counted.
        assert resp.json()["scope"]["hidden_type_neighbour_count"] == 1
        assert resp.json()["scope"]["hidden_type_neighbours_by_card"] == {str(app.id): 1}

    async def test_whole_graph_payload_leaves_hidden_types_out(self, client, db, graph):
        resp = await client.get(
            "/api/v1/reports/dependencies", headers=auth_headers(graph["admin"])
        )
        body = resp.json()
        names = {n["name"] for n in body["nodes"]}
        assert "Old Server" not in names and "Core App" in names
        # The per-card counts let a view centred on one card disclose its own.
        assert body["scope"]["hidden_type_neighbours_by_card"] == {str(graph["app"].id): 2}


class TestImpactTemporalAndScope:
    async def _impact(self, client, user, card, **params):
        query = "&".join(f"{k}={v}" for k, v in {"depth": 2, **params}.items())
        resp = await client.get(
            f"/api/v1/reports/impact?card_id={card.id}&{query}", headers=auth_headers(user)
        )
        assert resp.status_code == 200, resp.text
        return resp.json()

    async def test_only_relations_in_effect_today_are_walked(self, client, db, graph):
        data = await self._impact(client, graph["admin"], graph["app"])
        names = {r["name"] for r in data["affected"]}
        assert names == {"Sync API", "Ledger"}
        scope = data["scope"]
        assert scope["meaning"] == "connected_context"
        assert scope["direction"] == "undirected"
        assert scope["as_of"] == TODAY.isoformat()
        assert scope["relations"] == "in_effect_on_as_of"
        assert scope["relations_not_in_effect"] == 2
        assert scope["hidden_type_neighbour_count"] == 2
        assert set(scope["limitations"]) == {"undirected_connectivity", "change_type_not_modelled"}

    async def test_future_analysis_date_walks_the_planned_relation(self, client, db, graph):
        data = await self._impact(client, graph["admin"], graph["app"], as_of=FUTURE)
        names = {r["name"] for r in data["affected"]}
        assert "Next API" in names and "Gone API" not in names
        assert data["scope"]["as_of"] == FUTURE

    async def test_past_analysis_date_walks_the_ended_relation(self, client, db, graph):
        day_before_end = (TODAY - timedelta(days=60)).isoformat()
        data = await self._impact(client, graph["admin"], graph["app"], as_of=day_before_end)
        names = {r["name"] for r in data["affected"]}
        assert "Gone API" in names and "Next API" not in names

    async def test_paths_explain_how_each_card_is_reached(self, client, db, graph):
        data = await self._impact(client, graph["admin"], graph["app"])
        rows = {r["name"]: r for r in data["affected"]}
        assert rows["Ledger"]["path"] == ["Sync API", "Ledger"]
        assert rows["Ledger"]["depth"] == 2

    async def test_cycle_terminates(self, client, db, graph):
        # Ledger -> Core App closes a cycle; every card is still listed once.
        await create_relation_type(
            db,
            key="relAppToApp",
            label="feeds",
            reverse_label="fed by",
            source_type_key="Application",
            target_type_key="Application",
        )
        await create_relation(
            db, type_key="relAppToApp", source_id=graph["ledger"].id, target_id=graph["app"].id
        )
        data = await self._impact(client, graph["admin"], graph["app"], depth=3)
        names = [r["name"] for r in data["affected"]]
        assert sorted(names) == ["Ledger", "Sync API"]

    async def test_risks_withheld_without_risks_view(self, client, db, graph):
        from app.models.risk import RiskCard

        risk = await create_risk(db, title="Ledger outage")
        db.add(RiskCard(risk_id=risk.id, card_id=graph["ledger"].id))
        await db.flush()
        admin_view = await self._impact(client, graph["admin"], graph["app"])
        assert [r["title"] for r in admin_view["risks"]] == ["Ledger outage"]
        assert admin_view["summary"]["risk_count"] == 1
        analyst_view = await self._impact(client, graph["analyst"], graph["app"])
        assert analyst_view["risks"] == []
        assert analyst_view["summary"]["risk_count"] is None
        assert analyst_view["scope"]["risks_included"] is False

    async def test_unreadable_intermediate_cuts_the_path(self, client, db, graph):
        # Secret Box (unreadable to the analyst) bridges to a card only through it.
        beyond = await create_card(
            db, card_type="Application", name="Beyond Vault", user_id=graph["admin"].id
        )
        await create_relation(
            db, type_key="relAppToVault", source_id=beyond.id, target_id=graph["secret"].id
        )
        data = await self._impact(client, graph["analyst"], graph["app"])
        names = {r["name"] for r in data["affected"]}
        assert "Beyond Vault" not in names and "Secret Box" not in names


class TestServiceTraceabilityPolicy:
    async def test_hidden_and_not_in_effect_are_left_out_and_counted(self, client, db, graph):
        app = graph["app"]
        resp = await client.get(
            f"/api/v1/reports/service-traceability?card_id={app.id}&depth=1",
            headers=auth_headers(graph["admin"]),
        )
        assert resp.status_code == 200
        body = resp.json()
        names = {c["name"] for layer in body["layers"] for c in layer["cards"]} | {
            c["name"] for c in body["other"]
        }
        assert names == {"Sync API"}
        assert body["scope"]["relations"] == "in_effect_today"
        assert body["scope"]["hidden_type_neighbour_count"] == 2
