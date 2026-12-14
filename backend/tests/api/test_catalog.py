"""Catalog API: admin connection lifecycle (S01) and the read-only explorer routes.

The OpenMetadata side is a fake transport (``tests/services/catalog_fixtures``);
nothing leaves the test process.
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import event, func, select

from app.config import settings
from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.audit_log import AuditLogEntry
from app.models.catalog_connection import CatalogConnection
from app.models.data_model import DataModel, DataModelEntity, DataModelView
from app.services.catalog import egress
from app.services.catalog.openmetadata import client as om_client
from app.services.workspace_io.schema import CONFIG_SECTIONS
from app.services.workspace_io.sections import ENTITY_SECTIONS
from tests.conftest import auth_headers, create_role, create_user
from tests.services import catalog_fixtures as fx

ORIGIN = "https://catalog.example:8585"
TOKEN = "s3cret-bot-token-value"
ADMIN = "/api/v1/admin/catalog-connections"
USER = "/api/v1/catalog/connections"


@pytest.fixture
def fake(monkeypatch):
    monkeypatch.setattr(settings, "CATALOG_ALLOWED_ORIGINS", ORIGIN)
    monkeypatch.setattr(settings, "CATALOG_DEV_HTTP_ORIGINS", "")
    monkeypatch.setattr(settings, "CATALOG_PRIVATE_ORIGINS", "")

    async def public(host, port):
        return ["93.184.216.34"]

    monkeypatch.setattr(egress, "resolver", public)
    om = fx.FakeOpenMetadata()
    monkeypatch.setattr(om_client, "default_transport", om.transport)
    return om


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_role(
        db,
        key="catalog_only",
        label="Catalog only",
        permissions={"catalog.view": True},
    )
    await create_role(
        db,
        key="explorer",
        label="Explorer",
        permissions={"catalog.view": True, "data_models.view": True},
    )
    return {
        "admin": await create_user(db, email="admin@test.com", role="admin"),
        "member": await create_user(db, email="member@test.com", role="member"),
        "viewer": await create_user(db, email="viewer@test.com", role="viewer"),
        "catalog_only": await create_user(db, email="co@test.com", role="catalog_only"),
        "explorer": await create_user(db, email="ex@test.com", role="explorer"),
    }


async def _create(client, admin, **kw):
    body = {"name": "Demo catalog", "base_url": ORIGIN, "token": TOKEN, **kw}
    return await client.post(ADMIN, json=body, headers=auth_headers(admin))


async def _scoped(client, env, fake) -> str:
    resp = await _create(client, env["admin"])
    assert resp.status_code == 201, resp.text
    cid = resp.json()["id"]
    resp = await client.patch(
        f"{ADMIN}/{cid}",
        json={"scope_schema_ids": [fx.SCHEMA["id"]]},
        headers=auth_headers(env["admin"]),
    )
    assert resp.status_code == 200, resp.text
    fake.requests.clear()
    return cid


# ---------------------------------------------------------------- admin (S01)


class TestAdminConnections:
    async def test_create_stores_encrypted_token_and_never_returns_it(self, client, db, env, fake):
        resp = await _create(client, env["admin"])
        assert resp.status_code == 201
        data = resp.json()
        assert data["has_credentials"] is True and data["origin_allowed"] is True
        assert TOKEN not in resp.text
        row = (await db.execute(select(CatalogConnection))).scalar_one()
        assert TOKEN not in str(row.credentials)
        assert row.credentials["_enc"].startswith("enc:")
        listed = await client.get(ADMIN, headers=auth_headers(env["admin"]))
        assert TOKEN not in listed.text

    async def test_create_writes_an_audit_row_without_the_credential(self, client, db, env, fake):
        await _create(client, env["admin"])
        entry = (
            await db.execute(
                select(AuditLogEntry).where(
                    AuditLogEntry.action == "admin.catalog.connection.created"
                )
            )
        ).scalar_one()
        assert entry.target_type == "catalog_connection"
        assert TOKEN not in str(entry.details)

    @pytest.mark.parametrize(
        "url",
        [
            "https://evil.example:8585",  # not on the operator's list
            "http://catalog.example:8585",  # http without the dev exception
            "https://catalog.example:8585/api/v1",  # not an origin
        ],
    )
    async def test_the_operator_list_decides_the_server(self, client, env, fake, url):
        resp = await _create(client, env["admin"], base_url=url)
        assert resp.status_code in (403, 422)
        assert resp.json()["detail"]["code"] in ("CATALOG_EGRESS_DENIED", "CATALOG_BAD_REQUEST")

    async def test_origins_list_is_the_operator_list(self, client, env, fake):
        resp = await client.get(f"{ADMIN}/origins", headers=auth_headers(env["admin"]))
        assert resp.json()["origins"] == [ORIGIN]
        assert resp.json()["locked"] is True

    async def test_max_tables_cannot_exceed_the_hard_cap(self, client, env, fake):
        resp = await _create(client, env["admin"], max_tables=settings.CATALOG_GRAPH_MAX_TABLES + 1)
        assert resp.status_code == 422

    async def test_scope_is_read_back_from_the_source(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        row = await db.get(CatalogConnection, uuid.UUID(cid))
        await db.refresh(row)
        (s,) = row.scope["schemas"]
        assert (s["fqn"], s["service_id"]) == (fx.SCHEMA["fqn"], fx.SERVICE["id"])
        entry = (
            await db.execute(
                select(AuditLogEntry).where(
                    AuditLogEntry.action == "admin.catalog.connection.updated"
                )
            )
        ).scalar_one()
        assert entry.details["changes"]["scope"]["new"] == [fx.SCHEMA["fqn"]]

    async def test_a_blank_token_keeps_the_stored_one(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        before = (await db.get(CatalogConnection, uuid.UUID(cid))).credentials
        resp = await client.patch(
            f"{ADMIN}/{cid}", json={"name": "Renamed"}, headers=auth_headers(env["admin"])
        )
        assert resp.status_code == 200
        row = await db.get(CatalogConnection, uuid.UUID(cid))
        await db.refresh(row)
        assert row.credentials == before and row.name == "Renamed"

    async def test_probe_stores_health_and_calls_only_version_and_scope(
        self, client, db, env, fake
    ):
        cid = await _scoped(client, env, fake)
        resp = await client.post(f"{ADMIN}/{cid}/test", headers=auth_headers(env["admin"]))
        assert resp.json() == {"ok": True, "api_version": "2.1.1", "scope_ok": True, "error": None}
        assert fake.paths() == [
            "/api/v1/system/version",
            f"/api/v1/databaseSchemas/{fx.SCHEMA['id']}",
        ]
        fake.status_override["/api/v1/system/version"] = 401
        resp = await client.post(f"{ADMIN}/{cid}/test", headers=auth_headers(env["admin"]))
        assert resp.json()["error"]["code"] == "CATALOG_UNAUTHORIZED"
        row = await db.get(CatalogConnection, uuid.UUID(cid))
        await db.refresh(row)
        assert row.last_check_status == "failed" and TOKEN not in (row.last_check_error or "")

    async def test_discover_reads_references_only(self, client, env, fake):
        cid = await _scoped(client, env, fake)
        resp = await client.get(f"{ADMIN}/{cid}/discover", headers=auth_headers(env["admin"]))
        assert resp.status_code == 200
        assert [s["name"] for s in resp.json()["databases"][0]["schemas"]] == ["app", "vault"]
        assert not any("Service" in p for p in fake.paths())

    async def test_delete_records_and_removes(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        resp = await client.delete(f"{ADMIN}/{cid}", headers=auth_headers(env["admin"]))
        assert resp.status_code == 200
        assert await db.get(CatalogConnection, uuid.UUID(cid)) is None

    @pytest.mark.parametrize("who", ["member", "viewer", "explorer"])
    async def test_non_admins_cannot_configure(self, client, env, fake, who):
        h = auth_headers(env[who])
        assert (await client.get(ADMIN, headers=h)).status_code == 403
        assert (await _create(client, env[who])).status_code == 403
        assert (await client.get(f"{ADMIN}/origins", headers=h)).status_code == 403


# ---------------------------------------------------------------- runtime address


@pytest.fixture
def open_mode(fake, monkeypatch):
    """No operator list: the administrator types the address at runtime."""
    monkeypatch.setattr(settings, "CATALOG_ALLOWED_ORIGINS", "")
    return fake


class TestRuntimeAddress:
    async def test_origins_says_unlocked(self, client, env, open_mode):
        resp = await client.get(f"{ADMIN}/origins", headers=auth_headers(env["admin"]))
        assert resp.status_code == 200
        assert resp.json()["locked"] is False and resp.json()["origins"] == []

    async def test_any_address_is_saved_http_or_https(self, client, db, env, open_mode):
        resp = await _create(client, env["admin"], base_url="https://om.anywhere.example/")
        assert resp.status_code == 201, resp.text
        assert resp.json()["base_url"] == "https://om.anywhere.example:443"
        assert resp.json()["origin_allowed"] is True
        resp = await _create(client, env["admin"], base_url="http://host.docker.internal:8585")
        assert resp.status_code == 201, resp.text
        assert resp.json()["base_url"] == "http://host.docker.internal:8585"

    async def test_an_address_change_is_audited(self, client, db, env, open_mode):
        resp = await _create(client, env["admin"], base_url="https://om.example")
        cid = resp.json()["id"]
        resp = await client.patch(
            f"{ADMIN}/{cid}",
            json={"base_url": "http://10.0.0.5:8585"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200 and resp.json()["base_url"] == "http://10.0.0.5:8585"
        updated = (
            await db.execute(
                select(AuditLogEntry).where(
                    AuditLogEntry.action == "admin.catalog.connection.updated"
                )
            )
        ).scalar_one()
        assert updated.details["changes"]["base_url"] == {
            "old": "https://om.example:443",
            "new": "http://10.0.0.5:8585",
        }

    @pytest.mark.parametrize(
        "url",
        ["https://om.example/api/v1", "https://u:p@om.example", "ftp://om.example", "om"],
    )
    async def test_only_a_bare_origin_is_taken(self, client, env, open_mode, url):
        resp = await _create(client, env["admin"], base_url=url)
        assert resp.status_code == 422
        assert resp.json()["detail"]["code"] == "CATALOG_BAD_REQUEST"

    async def test_a_local_server_is_reached(self, client, env, open_mode, monkeypatch):
        async def local(host, port):
            return ["192.168.65.254"]

        monkeypatch.setattr(egress, "resolver", local)
        resp = await _create(client, env["admin"], base_url="http://host.docker.internal:8585")
        cid = resp.json()["id"]
        probe = await client.post(f"{ADMIN}/{cid}/test", headers=auth_headers(env["admin"]))
        assert probe.json()["api_version"] == "2.1.1"
        assert open_mode.requests

    async def test_metadata_addresses_stay_blocked(self, client, env, open_mode, monkeypatch):
        async def metadata(host, port):
            return ["169.254.169.254"]

        monkeypatch.setattr(egress, "resolver", metadata)
        resp = await _create(client, env["admin"], base_url="http://metadata.internal")
        cid = resp.json()["id"]
        probe = await client.post(f"{ADMIN}/{cid}/test", headers=auth_headers(env["admin"]))
        assert probe.json()["ok"] is False
        assert probe.json()["error"]["code"] == "CATALOG_EGRESS_DENIED"
        assert open_mode.requests == []

    @pytest.mark.parametrize("who", ["member", "viewer", "explorer"])
    async def test_non_admins_cannot_set_an_address(self, client, env, open_mode, who):
        resp = await _create(client, env[who], base_url="http://om.local:8585")
        assert resp.status_code == 403
        resp = await client.get(f"{ADMIN}/origins", headers=auth_headers(env[who]))
        assert resp.status_code == 403


# ---------------------------------------------------------------- explorer (read-only)


class TestExplorer:
    async def test_connection_list_has_no_address_or_credential(self, client, env, fake):
        await _scoped(client, env, fake)
        resp = await client.get(USER, headers=auth_headers(env["explorer"]))
        assert resp.status_code == 200
        (c,) = resp.json()
        assert "base_url" not in c and TOKEN not in resp.text and ORIGIN not in resp.text
        assert c["schemas"] == [
            {
                "id": fx.SCHEMA["id"],
                "fqn": fx.SCHEMA["fqn"],
                "name": "app",
                "service": "demo_svc",
                "database": "demo_db",
            }
        ]

    @pytest.mark.parametrize("who", ["member", "viewer"])
    async def test_without_catalog_view_403(self, client, env, fake, who):
        cid = await _scoped(client, env, fake)
        h = auth_headers(env[who])
        assert (await client.get(USER, headers=h)).status_code == 403
        url = f"{USER}/{cid}/graph?schema={fx.SCHEMA['id']}&tables={fx.tid('reviews')}"
        assert (await client.get(url, headers=h)).status_code == 403
        assert fake.requests == []

    async def test_graph_needs_data_models_view_too(self, client, env, fake):
        cid = await _scoped(client, env, fake)
        url = f"{USER}/{cid}/graph?schema={fx.SCHEMA['id']}&tables={fx.tid('reviews')}"
        assert (await client.get(url, headers=auth_headers(env["catalog_only"]))).status_code == 403

    async def test_smoke_graph_reads_only_and_writes_nothing(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        counts = [DataModel, DataModelEntity, DataModelView, CatalogConnection, AuditLogEntry]
        before = [(await db.execute(select(func.count()).select_from(m))).scalar() for m in counts]
        flushes: list[int] = []
        listener = lambda *a: flushes.append(1)  # noqa: E731
        event.listen(db.sync_session, "before_flush", listener)
        try:
            url = f"{USER}/{cid}/graph?schema={fx.SCHEMA['id']}&tables={fx.tid('reviews')}"
            resp = await client.get(url, headers=auth_headers(env["explorer"]))
        finally:
            event.remove(db.sync_session, "before_flush", listener)
        assert resp.status_code == 200, resp.text
        g = resp.json()
        assert len(g["tables"]) == 4 and len(g["relationships"]) == 9
        assert flushes == []
        after = [(await db.execute(select(func.count()).select_from(m))).scalar() for m in counts]
        assert before == after
        assert all(r.method == "GET" for r in fake.requests)
        assert TOKEN not in resp.text

    async def test_cross_scope_table_and_schema_are_refused(self, client, env, fake):
        cid = await _scoped(client, env, fake)
        h = auth_headers(env["explorer"])
        foreign = "00000000-0000-4000-8000-000000000000"
        resp = await client.get(
            f"{USER}/{cid}/graph?schema={fx.SCHEMA['id']}&tables={foreign}", headers=h
        )
        assert resp.status_code == 403
        assert resp.json()["detail"]["code"] == "CATALOG_SCOPE_DENIED"
        assert all(foreign not in str(r.url) for r in fake.requests)
        resp = await client.get(f"{USER}/{cid}/tables?schema={fx.OTHER_SCHEMA['id']}", headers=h)
        assert resp.status_code == 403

    @pytest.mark.parametrize(
        "tables",
        ["not-a-uuid", "../../system", "00000000-0000-4000-8000-000000000001,x' OR 1=1", ","],
    )
    async def test_malformed_ids_are_rejected_before_any_call(self, client, env, fake, tables):
        cid = await _scoped(client, env, fake)
        resp = await client.get(
            f"{USER}/{cid}/graph",
            params={"schema": fx.SCHEMA["id"], "tables": tables},
            headers=auth_headers(env["explorer"]),
        )
        assert resp.status_code == 422
        assert fake.requests == []

    async def test_tampered_cursor_is_400(self, client, env, fake):
        cid = await _scoped(client, env, fake)
        h = auth_headers(env["explorer"])
        first = await client.get(
            f"{USER}/{cid}/tables", params={"schema": fx.SCHEMA["id"], "limit": 2}, headers=h
        )
        cur = first.json()["next_cursor"]
        assert cur
        bad = cur[:-2] + ("AA" if not cur.endswith("AA") else "BB")
        resp = await client.get(
            f"{USER}/{cid}/tables",
            params={"schema": fx.SCHEMA["id"], "limit": 2, "cursor": bad},
            headers=h,
        )
        assert resp.status_code == 400
        assert resp.json()["detail"]["code"] == "CATALOG_BAD_CURSOR"

    async def test_disabled_or_revoked_connection_stops(self, client, env, fake, monkeypatch):
        cid = await _scoped(client, env, fake)
        h = auth_headers(env["explorer"])
        url = f"{USER}/{cid}/graph?schema={fx.SCHEMA['id']}&tables={fx.tid('reviews')}"
        monkeypatch.setattr(settings, "CATALOG_ALLOWED_ORIGINS", "https://other.example")
        resp = await client.get(url, headers=h)
        assert resp.status_code == 403
        assert resp.json()["detail"]["code"] == "CATALOG_EGRESS_DENIED"
        monkeypatch.setattr(settings, "CATALOG_ALLOWED_ORIGINS", ORIGIN)
        await client.patch(
            f"{ADMIN}/{cid}", json={"enabled": False}, headers=auth_headers(env["admin"])
        )
        resp = await client.get(url, headers=h)
        assert resp.status_code == 409
        assert fake.requests == []

    async def test_lineage_is_scoped(self, client, env, fake):
        cid = await _scoped(client, env, fake)
        resp = await client.get(
            f"{USER}/{cid}/tables/{fx.tid('reviews')}/lineage",
            params={"schema": fx.SCHEMA["id"]},
            headers=auth_headers(env["explorer"]),
        )
        assert resp.status_code == 200
        assert resp.json()["state"] == "no_recorded_edges"
        resp = await client.get(
            f"{USER}/{cid}/tables/{uuid.uuid4()}/lineage",
            params={"schema": fx.SCHEMA["id"]},
            headers=auth_headers(env["explorer"]),
        )
        assert resp.status_code == 403


class TestSourceLinkIsForManagers:
    """'Open in the catalog' reveals the server address: managers only (owner, 14 Dec 2026)."""

    async def _graph(self, client, cid, who):
        return await client.get(
            f"{USER}/{cid}/graph",
            params={"schema": fx.SCHEMA["id"], "tables": fx.tid("reviews")},
            headers=auth_headers(who),
        )

    async def _lineage(self, client, cid, who):
        return await client.get(
            f"{USER}/{cid}/tables/{fx.tid('reviews')}/lineage",
            params={"schema": fx.SCHEMA["id"]},
            headers=auth_headers(who),
        )

    async def test_a_viewer_gets_no_link_and_no_address(self, client, env, fake):
        cid = await _scoped(client, env, fake)
        graph = await self._graph(client, cid, env["explorer"])
        assert graph.status_code == 200
        assert graph.json()["tables"]
        assert all(t["source_link"] is None for t in graph.json()["tables"])
        lineage = await self._lineage(client, cid, env["explorer"])
        assert lineage.status_code == 200
        assert lineage.json()["source_link"] is None
        assert "catalog.example" not in graph.text + lineage.text

    async def test_a_manager_gets_the_link(self, client, env, fake):
        cid = await _scoped(client, env, fake)
        graph = await self._graph(client, cid, env["admin"])
        assert graph.status_code == 200
        links = [t["source_link"] for t in graph.json()["tables"]]
        assert links and all(link and link.startswith(ORIGIN) for link in links)
        lineage = await self._lineage(client, cid, env["admin"])
        assert lineage.json()["source_link"].startswith(ORIGIN)

    async def test_manage_without_wildcard_is_enough(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        await create_role(
            db,
            key="catalog_manager",
            label="Catalog manager",
            permissions={"catalog.view": True, "catalog.manage": True, "data_models.view": True},
        )
        manager = await create_user(db, email="cm@test.com", role="catalog_manager")
        graph = await self._graph(client, cid, manager)
        assert all(t["source_link"] for t in graph.json()["tables"])


def test_catalog_connections_never_travel_in_a_workspace_bundle():
    tables = {s.model.__tablename__ for s in ENTITY_SECTIONS}
    tables |= {s.model.__tablename__ for s in CONFIG_SECTIONS}
    assert "catalog_connections" not in tables
