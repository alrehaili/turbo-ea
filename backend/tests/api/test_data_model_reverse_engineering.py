"""Reverse engineering: catalog selection -> physical draft model (NDMO C).

The OpenMetadata side is the catalog suite's fake transport; nothing leaves
the test process.
"""

from __future__ import annotations

import pytest
from sqlalchemy import event, func, select

from app.models.audit_log import AuditLogEntry
from app.models.data_model import (
    DataModel,
    DataModelAttribute,
    DataModelEntity,
    DataModelObservation,
    DataModelView,
)
from app.services.data_model import reverse_engineering as reverse
from tests.api.test_catalog import _scoped
from tests.api.test_catalog import env as catalog_env  # noqa: F401 (fixture)
from tests.api.test_catalog import fake as catalog_fake  # noqa: F401 (fixture)
from tests.conftest import auth_headers, create_role, create_user
from tests.services import catalog_fixtures as fx

BASE = "/api/v1/data-models/reverse-engineering"
MODELLER = {
    "catalog.view": True,
    "data_models.view": True,
    "data_models.edit": True,
    "data_models.import": True,
}


@pytest.fixture
def fake(catalog_fake):  # noqa: F811
    return catalog_fake


@pytest.fixture
async def env(db, catalog_env):  # noqa: F811
    await create_role(db, key="modeller", label="Modeller", permissions=MODELLER)
    await create_role(
        db,
        key="no_edit",
        label="Import only",
        permissions={**MODELLER, "data_models.edit": False},
    )
    return {
        **catalog_env,
        "modeller": await create_user(db, email="modeller@test.com", role="modeller"),
        "no_edit": await create_user(db, email="noedit@test.com", role="no_edit"),
    }


def _source(cid, tables=("reviews",), closure="none"):
    return {
        "connection_id": cid,
        "schema_id": fx.SCHEMA["id"],
        "table_ids": [fx.tid(t) for t in tables],
        "closure": closure,
    }


async def _count(db, model) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


async def _preview(client, who, cid, **kw):
    return await client.post(f"{BASE}/preview", json=_source(cid, **kw), headers=auth_headers(who))


async def _apply(client, who, cid, content_hash, key="apply-key-0001", **kw):
    body = {
        **_source(cid),
        "content_hash": content_hash,
        "name": "App schema (observed)",
        "idempotency_key": key,
        **kw,
    }
    return await client.post(f"{BASE}/apply", json=body, headers=auth_headers(who))


class TestPreview:
    async def test_counts_findings_and_writes_nothing(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        models = [DataModel, DataModelEntity, DataModelObservation, AuditLogEntry]
        before = [await _count(db, m) for m in models]
        flushes: list[int] = []
        listener = lambda *a: flushes.append(1)  # noqa: E731
        event.listen(db.sync_session, "before_flush", listener)
        try:
            resp = await _preview(client, env["modeller"], cid)
        finally:
            event.remove(db.sync_session, "before_flush", listener)
        assert resp.status_code == 200, resp.text
        out = resp.json()
        assert out["counts"]["tables"] == 4 and out["counts"]["relationships"] == 9
        assert out["counts"]["boundary"] == 3
        assert len(out["content_hash"]) == 64
        assert out["blocking"] == []
        assert {"DM_NULLABILITY_UNKNOWN", "DM_OPTIONALITY_UNKNOWN"} <= {
            f["code"] for f in out["advisories"]
        }
        assert flushes == []
        assert [await _count(db, m) for m in models] == before
        assert fake.requests and all(r.method == "GET" for r in fake.requests)

    @pytest.mark.parametrize("who", ["explorer", "member", "viewer", "catalog_only"])
    async def test_needs_catalog_view_and_import(self, client, env, fake, who):
        cid = await _scoped(client, env, fake)
        resp = await _preview(client, env[who], cid)
        assert resp.status_code == 403
        assert fake.requests == []

    async def test_rejects_a_malformed_selection_before_any_upstream_call(self, client, env, fake):
        cid = await _scoped(client, env, fake)
        h = auth_headers(env["modeller"])
        bad = {**_source(cid), "table_ids": ["not-a-uuid-not-a-uuid-not-a-uuid-123"]}
        resp = await client.post(f"{BASE}/preview", json=bad, headers=h)
        assert resp.status_code == 422
        resp = await client.post(
            f"{BASE}/preview", json={**_source(cid), "table_ids": []}, headers=h
        )
        assert resp.status_code == 422
        assert fake.requests == []

    async def test_a_table_outside_the_scope_is_refused(self, client, env, fake):
        cid = await _scoped(client, env, fake)
        body = {**_source(cid), "table_ids": ["00000000-0000-4000-8000-000000000000"]}
        resp = await client.post(
            f"{BASE}/preview", json=body, headers=auth_headers(env["modeller"])
        )
        assert resp.status_code == 403
        assert resp.json()["detail"]["code"] == "CATALOG_SCOPE_DENIED"


class TestApply:
    async def test_creates_one_observed_physical_model(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        content_hash = (await _preview(client, env["modeller"], cid)).json()["content_hash"]
        resp = await _apply(client, env["modeller"], cid, content_hash)
        assert resp.status_code == 201, resp.text
        out = resp.json()
        assert (out["kind"], out["architecture_state"], out["status"]) == (
            "physical",
            "observed",
            "draft",
        )
        assert out["replayed"] is False and out["counts"]["tables"] == 4
        assert await _count(db, DataModel) == 1
        model = (await db.execute(select(DataModel))).scalar_one()
        assert model.owner_id == env["modeller"].id

        # Every table is on the Main view, so the workspace shows them all.
        view = (await db.execute(select(DataModelView))).scalar_one()
        entities = (await db.execute(select(DataModelEntity))).scalars().all()
        assert set(view.elements) == {str(e.id) for e in entities} and len(entities) == 4

        content = await client.get(
            f"/api/v1/data-models/{out['id']}/content",
            headers=auth_headers(env["modeller"]),
        )
        assert content.status_code == 200
        body = content.json()
        assert body["schema_version"] == 2
        team = next(a for a in body["attributes"] if a["name"] == "team_id")
        assert team["nullable_known"] is False and team["native_type"] == "bigint"

        obs = (await db.execute(select(DataModelObservation))).scalar_one()
        assert obs.model_id == model.id and obs.content_hash == content_hash
        assert obs.connection_label == "Demo catalog" and obs.provider == "openmetadata"
        assert obs.scope["tables"] == [fx.tid("reviews")]
        assert "catalog.example" not in repr(obs.snapshot)
        assert obs.created_by == env["modeller"].id

        entry = (
            await db.execute(
                select(AuditLogEntry).where(
                    AuditLogEntry.action == "admin.data_model.reverse_engineered"
                )
            )
        ).scalar_one()
        assert entry.target_id == str(model.id)
        assert "catalog.example" not in str(entry.details)

    async def test_a_repeated_key_returns_the_first_model(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        content_hash = (await _preview(client, env["modeller"], cid)).json()["content_hash"]
        first = (await _apply(client, env["modeller"], cid, content_hash)).json()
        fake.requests.clear()
        again = await _apply(client, env["modeller"], cid, content_hash)
        assert again.status_code == 201
        assert again.json()["id"] == first["id"] and again.json()["replayed"] is True
        assert fake.requests == []  # answered without reading the catalog again
        assert await _count(db, DataModel) == 1
        other = await _apply(client, env["modeller"], cid, content_hash, key="apply-key-0002")
        assert other.json()["id"] != first["id"]
        assert await _count(db, DataModel) == 2

    async def test_another_persons_key_is_theirs(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        content_hash = (await _preview(client, env["modeller"], cid)).json()["content_hash"]
        mine = (await _apply(client, env["modeller"], cid, content_hash)).json()
        theirs = (await _apply(client, env["admin"], cid, content_hash)).json()
        assert theirs["id"] != mine["id"] and theirs["replayed"] is False

    async def test_a_changed_catalog_is_409_and_creates_nothing(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        content_hash = (await _preview(client, env["modeller"], cid)).json()["content_hash"]
        reviews = next(t for t in fake.tables if t["name"] == "reviews")
        reviews["version"] = 9.9
        resp = await _apply(client, env["modeller"], cid, content_hash)
        assert resp.status_code == 409
        assert resp.json()["detail"]["code"] == "PREVIEW_STALE"
        assert await _count(db, DataModel) == 0
        assert await _count(db, DataModelObservation) == 0

    async def test_a_failure_mid_apply_leaves_no_row(self, client, db, env, fake, monkeypatch):
        cid = await _scoped(client, env, fake)
        content_hash = (await _preview(client, env["modeller"], cid)).json()["content_hash"]
        real = reverse.build_state

        def broken(graph, model_id):
            state, report = real(graph, model_id)
            eid = next(iter(state.entities))
            state.entities[eid] = state.entities[eid].__class__(eid, "")
            return state, report

        monkeypatch.setattr(reverse, "build_state", broken)
        resp = await _apply(client, env["modeller"], cid, content_hash)
        assert resp.status_code == 422
        assert resp.json()["detail"]["code"] == "DM_VALIDATION_FAILED"
        for m in (DataModel, DataModelView, DataModelEntity, DataModelAttribute):
            assert await _count(db, m) == 0, m
        assert await _count(db, DataModelObservation) == 0

    @pytest.mark.parametrize("who", ["explorer", "no_edit", "member", "viewer"])
    async def test_needs_edit_import_and_catalog_view(self, client, db, env, fake, who):
        cid = await _scoped(client, env, fake)
        resp = await _apply(client, env[who], cid, "a" * 64)
        assert resp.status_code == 403
        assert fake.requests == []
        assert await _count(db, DataModel) == 0

    @pytest.mark.parametrize(
        "change",
        [
            {"name": ""},
            {"expected": "short"},
            {"idempotency_key": "x"},
            {"layout": {"t": {"x": 1}} | {str(i): {} for i in range(1_001)}},
        ],
    )
    async def test_rejects_bad_input(self, client, env, fake, change):
        cid = await _scoped(client, env, fake)
        content_hash = change.pop("expected", "a" * 64)
        resp = await _apply(client, env["modeller"], cid, content_hash, **change)
        assert resp.status_code == 422
        assert fake.requests == []

    async def test_uses_the_explorer_layout(self, client, db, env, fake):
        cid = await _scoped(client, env, fake)
        preview = (await _preview(client, env["modeller"], cid)).json()
        graph = await client.get(
            f"/api/v1/catalog/connections/{cid}/graph?schema={fx.SCHEMA['id']}"
            f"&tables={fx.tid('reviews')}",
            headers=auth_headers(env["modeller"]),
        )
        reviews = next(t for t in graph.json()["tables"] if t["name"] == "reviews")
        resp = await _apply(
            client,
            env["modeller"],
            cid,
            preview["content_hash"],
            layout={reviews["id"]: {"x": 42, "y": 7}},
        )
        assert resp.status_code == 201, resp.text
        view = (await db.execute(select(DataModelView))).scalar_one()
        entity = (
            await db.execute(select(DataModelEntity).where(DataModelEntity.name == "reviews"))
        ).scalar_one()
        assert view.elements[str(entity.id)] == {"x": 42.0, "y": 7.0, "collapsed": False}
