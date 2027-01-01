"""Data Model Designer POC — API and persistence integration tests.

Runs only against an isolated PostgreSQL (the POC cluster). Covers the POC's
persistence, concurrency, publication, view, security, metamodel and
transfer criteria end to end through the HTTP routes.
"""

from __future__ import annotations

import asyncio
import os
import uuid

import pytest
from sqlalchemy import func, select
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.audit_log import AuditLogEntry
from app.models.base import Base
from app.models.card import Card
from app.models.card_type import CardType
from app.models.data_model import (
    DataModel,
    DataModelKeyMember,
    DataModelRevision,
    DataModelTrace,
    PublishedRevisionImmutableError,
)
from app.models.relation import Relation
from app.models.role import Role
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.data_model import fixtures as fx
from app.services.data_model import semantic as sm
from app.services.data_model import service
from app.services.data_model.fixtures import sid
from app.services.permission_service import PermissionService
from tests.conftest import auth_headers, create_card, create_card_type, create_role, create_user

API = "/api/v1/data-models"


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_role(db, key="outsider", label="Outsider", permissions={"inventory.view": True})
    users = {
        "admin": await create_user(db, email="dm-admin@test.example", role="admin"),
        "member": await create_user(db, email="dm-member@test.example", role="member"),
        "viewer": await create_user(db, email="dm-viewer@test.example", role="viewer"),
        "outsider": await create_user(db, email="dm-out@test.example", role="outsider"),
    }
    await create_card_type(db, key="DataObject", label="Data Object")
    await create_card_type(db, key="Secret", label="Secret")
    cards = {
        "customer": await create_card(db, card_type="DataObject", name="Customer Data"),
        "hidden": await create_card(db, card_type="Secret", name="Hidden Concept"),
    }
    await db.commit()
    return {"users": users, "cards": cards, "h": {k: auth_headers(u) for k, u in users.items()}}


async def _new_model(client, h, name="Sales design", kind="logical"):
    r = await client.post(API, json={"name": name, "kind": kind}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


async def _command(client, h, mid, rev, ops, key=None):
    return await client.post(
        f"{API}/{mid}/commands",
        json={"expected_revision": rev, "idempotency_key": key or uuid.uuid4().hex, "ops": ops},
        headers=h,
    )


async def _seeded(client, h):
    m = await _new_model(client, h)
    r = await _command(client, h, m["id"], 0, fx.customer_order_ops())
    assert r.status_code == 200, r.text
    return m["id"]


def _hash_of(content: dict) -> str:
    return sm.semantic_hash(sm.from_canonical({**content, "traces": []}))


# --- persistence -------------------------------------------------------------------


async def test_save_reload_has_identical_semantic_hash(client, env):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    expected = sm.semantic_hash(sm.apply_ops(sm.ModelState(), fx.customer_order_ops())[0])
    content = (await client.get(f"{API}/{mid}/content", headers=h)).json()
    assert content["revision"] == 1
    assert _hash_of(content) == expected
    assert content["descriptions"][sid("rel", "places")].startswith("Each Order has exactly one")


async def test_failed_command_writes_nothing(client, env, db):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    before = (await client.get(f"{API}/{mid}/content", headers=h)).json()
    bad = [
        {"op": "entity.update", "id": sid("Customer"), "name": "Client"},
        {"op": "attribute.create", "entity_id": sid("Order"), "name": "x", "logical_type": "blob"},
    ]
    r = await _command(client, h, mid, 1, bad)
    assert r.status_code == 422
    assert r.json()["detail"]["code"] == "DM_VALIDATION_FAILED"
    assert {f["code"] for f in r.json()["detail"]["findings"]} == {"DM_TYPE_UNKNOWN"}
    r = await _command(
        client, h, mid, 1, [{"op": "attribute.delete", "id": sid("Customer", "email")}]
    )
    assert r.json()["detail"]["code"] == "DM_COMMAND_REJECTED"
    after = (await client.get(f"{API}/{mid}/content", headers=h)).json()
    assert after == before


async def test_stale_revision_conflicts_and_retry_is_idempotent(client, env):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    ops_a = [{"op": "entity.update", "id": sid("Product"), "name": "Item"}]
    ops_b = [{"op": "entity.update", "id": sid("Product"), "definition": "other"}]
    first = await _command(client, h, mid, 1, ops_a, key="client-a-0001")
    assert first.status_code == 200 and first.json()["revision"] == 2
    second = await _command(client, h, mid, 1, ops_b, key="client-b-0001")
    assert second.status_code == 409
    assert second.json()["detail"] == {
        "code": "DM_REVISION_CONFLICT",
        "message": "The model changed since you loaded it",
        "current_revision": 2,
        "expected_revision": 1,
    }
    retry = await _command(client, h, mid, 1, ops_a, key="client-a-0001")
    assert retry.status_code == 200
    assert retry.json()["replayed"] is True and retry.json()["revision"] == 2
    reused = await _command(client, h, mid, 1, ops_b, key="client-a-0001")
    assert reused.json()["detail"]["code"] == "DM_IDEMPOTENCY_REUSED"
    content = (await client.get(f"{API}/{mid}/content", headers=h)).json()
    assert content["revision"] == 2
    product = next(e for e in content["entities"] if e["id"] == sid("Product"))
    assert (product["name"], product["definition"]) == ("Item", "Something offered for sale.")


async def test_concurrent_writers_one_wins_one_conflicts(test_engine):
    """Two real transactions on separate connections race on the same token."""
    tag = uuid.uuid4().hex[:8]
    async with AsyncSession(test_engine, expire_on_commit=False) as s:
        role = await create_role(s, key=f"r{tag}", label="R", permissions={"*": True})
        user = await create_user(s, email=f"race-{tag}@test.example", role=f"r{tag}")
        model = await service.create_model(
            s, user, name=f"race {tag}", kind="logical", description=None
        )
        await service.execute_commands(
            s,
            user,
            CardReadScope.everything(),
            model.id,
            expected_revision=0,
            idempotency_key=f"seed-{tag}",
            ops=fx.customer_order_ops(),
        )
        await s.commit()
    try:

        async def writer(n: int):
            async with AsyncSession(test_engine, expire_on_commit=False) as s:
                try:
                    res = await service.execute_commands(
                        s,
                        user,
                        CardReadScope.everything(),
                        model.id,
                        expected_revision=1,
                        idempotency_key=f"w{n}-{tag}",
                        ops=[
                            {"op": "entity.update", "id": sid("Order"), "definition": f"writer {n}"}
                        ],
                    )
                    await asyncio.sleep(0.05)  # hold the row lock while the other waits
                    await s.commit()
                    return res["revision"]
                except service.ServiceError as exc:
                    await s.rollback()
                    return exc.code

        outcomes = sorted(map(str, await asyncio.gather(writer(1), writer(2))))
        assert outcomes == ["2", "DM_REVISION_CONFLICT"]
    finally:
        # These rows were really committed: leave none behind, or the user (who
        # holds every permission) reads as an extra admin to later tests.
        async with AsyncSession(test_engine) as s:
            await s.delete(await s.get(DataModel, model.id))
            await s.flush()
            await s.delete(await s.get(User, user.id))
            await s.flush()
            await s.delete(await s.get(Role, role.id))
            await s.commit()


async def test_database_refuses_cross_model_key_member(client, env, db):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    other = await _new_model(client, h, name="Other")
    db.add(
        DataModelKeyMember(
            model_id=uuid.UUID(other["id"]),
            key_id=uuid.UUID(sid("Customer", "key", "pk_customer")),
            ordinal=5,
            attribute_id=uuid.UUID(sid("Customer", "email")),
        )
    )
    with pytest.raises(IntegrityError):
        await db.flush()
    await db.rollback()
    assert mid


async def test_undo_restores_the_previous_revision_content(client, env):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    before = (await client.get(f"{API}/{mid}/content", headers=h)).json()
    r = await _command(
        client,
        h,
        mid,
        1,
        [
            {"op": "attribute.update", "id": sid("Customer", "email"), "name": "email_address"},
            {"op": "attribute.move", "id": sid("Customer", "email"), "ordinal": 19},
            {"op": "entity.delete", "id": sid("ReturnRequest"), "cascade": True},
        ],
    )
    assert r.status_code == 200, r.text
    undo = await _command(client, h, mid, 2, r.json()["inverse_ops"])
    assert undo.status_code == 200, undo.text
    after = (await client.get(f"{API}/{mid}/content", headers=h)).json()
    assert {k: v for k, v in after.items() if k != "revision"} == {
        k: v for k, v in before.items() if k != "revision"
    }


async def test_copy_plan_applies_with_fresh_ids(client, env):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    plan = (
        await client.post(
            f"{API}/{mid}/copy-plan",
            json={"entity_ids": [sid("Order"), sid("OrderLine")]},
            headers=h,
        )
    ).json()
    assert len(plan["external_relationship_ids"]) == 4
    r = await _command(client, h, mid, 1, plan["ops"])
    assert r.status_code == 200, r.text
    content = (await client.get(f"{API}/{mid}/content", headers=h)).json()
    assert len(content["entities"]) == 9 and len(content["relationships"]) == 9


# --- views ---------------------------------------------------------------------------


async def test_views_change_layout_only_and_share_semantics(client, env):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    model = (await client.get(f"{API}/{mid}", headers=h)).json()
    main = model["views"][0]
    second = (await client.post(f"{API}/{mid}/views", json={"name": "Orders"}, headers=h)).json()
    everything = fx.grid_layout([sid(n) for n in ("Customer", "Order", "OrderLine", "Product")])
    r = await client.patch(
        f"{API}/{mid}/views/{main['id']}",
        json={"expected_view_revision": 0, "elements": everything},
        headers=h,
    )
    assert r.status_code == 200
    r = await client.patch(
        f"{API}/{mid}/views/{second['id']}",
        json={
            "expected_view_revision": 0,
            "elements": {sid("Order"): {"x": 5, "y": 5}, sid("OrderLine"): {"x": 400, "y": 5}},
        },
        headers=h,
    )
    assert r.status_code == 200
    hash_before = _hash_of((await client.get(f"{API}/{mid}/content", headers=h)).json())

    # Hide an occurrence and move another: layout only.
    r = await client.patch(
        f"{API}/{mid}/views/{main['id']}",
        json={
            "expected_view_revision": 1,
            "elements": {sid("Product"): None, sid("Order"): {"x": 999, "y": 1}},
        },
        headers=h,
    )
    assert r.status_code == 200 and sid("Product") not in r.json()["elements"]
    full = (await client.get(f"{API}/{mid}/content", headers=h)).json()
    assert full["revision"] == 1 and _hash_of(full) == hash_before
    assert any(e["id"] == sid("Product") for e in full["entities"])

    # Stale view token and foreign entity are refused.
    stale = await client.patch(
        f"{API}/{mid}/views/{main['id']}",
        json={"expected_view_revision": 1, "elements": {}},
        headers=h,
    )
    assert stale.status_code == 409
    foreign = await client.patch(
        f"{API}/{mid}/views/{main['id']}",
        json={"expected_view_revision": 2, "elements": {str(uuid.uuid4()): {"x": 0, "y": 0}}},
        headers=h,
    )
    assert foreign.status_code == 422

    # A grid edit appears in both views.
    await _command(
        client,
        h,
        mid,
        1,
        [{"op": "attribute.update", "id": sid("Order", "total_amount"), "name": "order_total"}],
    )
    for v in (main, second):
        c = (
            await client.get(f"{API}/{mid}/content", params={"view_id": v["id"]}, headers=h)
        ).json()
        names = {a["name"] for a in c["attributes"] if a["entity_id"] == sid("Order")}
        assert "order_total" in names and "total_amount" not in names
    # A bounded view carries far-end stubs, not the whole model.
    c = (
        await client.get(f"{API}/{mid}/content", params={"view_id": second["id"]}, headers=h)
    ).json()
    assert {e["name"] for e in c["entities"]} >= {"Order", "OrderLine", "Customer"}
    assert not [a for a in c["attributes"] if a["entity_id"] == sid("Segment")]

    # Deleting an entity from the model removes its occurrences everywhere.
    await _command(
        client, h, mid, 2, [{"op": "entity.delete", "id": sid("OrderLine"), "cascade": True}]
    )
    model = (await client.get(f"{API}/{mid}", headers=h)).json()
    assert all(sid("OrderLine") not in v["elements"] for v in model["views"])


# --- publication --------------------------------------------------------------------


async def test_publish_is_gated_and_baseline_is_immutable(client, env, db):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    await _command(
        client, h, mid, 1, [{"op": "entity.create", "id": sid("Loose"), "name": "Loose"}]
    )
    blocked = await client.post(f"{API}/{mid}/publish", headers=h)
    assert blocked.status_code == 422
    assert {f["code"] for f in blocked.json()["detail"]["findings"]} == {"DM_PK_MISSING"}
    await _command(client, h, mid, 2, [{"op": "entity.delete", "id": sid("Loose")}])
    pub = await client.post(f"{API}/{mid}/publish", headers=h)
    assert pub.status_code == 201
    baseline = (await client.get(f"{API}/{mid}/revisions/1", headers=h)).json()

    await _command(
        client, h, mid, 3, [{"op": "entity.update", "id": sid("Customer"), "name": "Client"}]
    )
    again = (await client.get(f"{API}/{mid}/revisions/1", headers=h)).json()
    assert again == baseline
    assert any(e["name"] == "Customer" for e in again["semantic"]["entities"])
    assert _hash_of(again["semantic"]) == baseline["semantic_hash"]

    rev = (
        await db.execute(
            select(DataModelRevision).where(DataModelRevision.model_id == uuid.UUID(mid))
        )
    ).scalar_one()
    rev.semantic_hash = "0" * 64
    with pytest.raises(PublishedRevisionImmutableError):
        await db.flush()
    await db.rollback()


# --- security -----------------------------------------------------------------------


async def test_role_matrix(client, env):
    h = env["h"]
    mid = await _seeded(client, h["admin"])
    op = [{"op": "entity.update", "id": sid("Order"), "definition": "x"}]
    # Viewer reads but cannot write, publish or export.
    assert (await client.get(f"{API}/{mid}/content", headers=h["viewer"])).status_code == 200
    assert (await _command(client, h["viewer"], mid, 1, op)).status_code == 403
    assert (await client.post(f"{API}/{mid}/publish", headers=h["viewer"])).status_code == 403
    assert (await client.get(f"{API}/{mid}/export", headers=h["viewer"])).status_code == 403
    assert (await client.post(API, json={"name": "x"}, headers=h["viewer"])).status_code == 403
    # Member edits and exports but does not publish or import.
    assert (await _command(client, h["member"], mid, 1, op)).status_code == 200
    assert (await client.post(f"{API}/{mid}/publish", headers=h["member"])).status_code == 403
    assert (
        await client.post(f"{API}/import", json={"bundle": {}}, headers=h["member"])
    ).status_code == 403
    # An outsider can enumerate nothing.
    for url in (
        "",
        f"/{mid}",
        f"/{mid}/content",
        f"/{mid}/export",
        f"/{mid}/revisions/1",
        f"/{mid}/search?q=cust",
    ):
        r = await client.get(f"{API}{url}", headers=h["outsider"])
        assert r.status_code == 403, url
        assert "Customer" not in r.text
    assert (await client.get(API)).status_code == 401


async def test_hidden_card_trace_is_invisible_and_unwritable(client, env, db):
    h = env["h"]
    mid = await _seeded(client, h["admin"])
    # Plain ids: a route's rollback expires ORM objects in the shared test session.
    customer_id, hidden_id = str(env["cards"]["customer"].id), str(env["cards"]["hidden"].id)
    r = await _command(
        client,
        h["admin"],
        mid,
        1,
        [
            {
                "op": "trace.create",
                "id": sid("t1"),
                "entity_id": sid("Customer"),
                "card_id": customer_id,
                "mapping_kind": "realizes_concept",
            },
            {
                "op": "trace.create",
                "id": sid("t2"),
                "entity_id": sid("Order"),
                "card_id": hidden_id,
                "mapping_kind": "realizes_concept",
            },
        ],
    )
    assert r.status_code == 200, r.text
    ct = (await db.execute(select(CardType).where(CardType.key == "Secret"))).scalar_one()
    ct.role_permissions = {"member": {"inventory.view": False}}
    await db.commit()
    PermissionService.invalidate_type_permission_cache()

    for url in (f"/{mid}/content", f"/{mid}/export"):
        r = await client.get(f"{API}{url}", headers=h["member"])
        assert r.status_code == 200
        assert hidden_id not in r.text and "Hidden Concept" not in r.text, url
        assert customer_id in r.text
    admin_view = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).text
    assert hidden_id in admin_view  # non-vacuity

    # The member can neither delete the trace it never saw nor add one to the hidden card.
    r = await _command(client, h["member"], mid, 2, [{"op": "trace.delete", "id": sid("t2")}])
    assert r.status_code == 404
    r = await _command(
        client,
        h["member"],
        mid,
        2,
        [
            {
                "op": "trace.create",
                "entity_id": sid("Product"),
                "card_id": hidden_id,
                "mapping_kind": "described_by",
            }
        ],
    )
    assert r.status_code == 404 and r.json()["detail"]["code"] == "DM_CARD_NOT_FOUND"


async def test_trace_mapping_leaves_the_ea_repository_untouched(client, env, db):
    h = env["h"]["admin"]
    customer = env["cards"]["customer"]
    snap = lambda c: (c.name, c.type, c.attributes, c.status, c.updated_at)  # noqa: E731
    before = snap(await db.get(Card, customer.id, populate_existing=True))
    counts = [
        (await db.execute(select(func.count()).select_from(m))).scalar()
        for m in (Card, Relation, CardType)
    ]
    mid = await _seeded(client, h)
    r = await _command(
        client,
        h,
        mid,
        1,
        [
            {
                "op": "trace.create",
                "entity_id": sid("Customer"),
                "card_id": str(customer.id),
                "mapping_kind": "realizes_concept",
            }
        ],
    )
    assert r.status_code == 200
    assert snap(await db.get(Card, customer.id, populate_existing=True)) == before
    assert [
        (await db.execute(select(func.count()).select_from(m))).scalar()
        for m in (Card, Relation, CardType)
    ] == counts
    assert (await db.execute(select(func.count()).select_from(DataModelTrace))).scalar() == 1


# --- transfer -------------------------------------------------------------------------


def _import_db_url() -> str:
    u = os.getenv("POSTGRES_USER", "turboea")
    p = os.getenv("POSTGRES_PASSWORD", "turboea")
    host, port = os.getenv("POSTGRES_HOST", "localhost"), os.getenv("POSTGRES_PORT", "5432")
    name = os.getenv("TEST_IMPORT_POSTGRES_DB", "turboea_poc_import")
    return f"postgresql+asyncpg://{u}:{p}@{host}:{port}/{name}"


async def _ensure_import_db() -> None:
    """Create the second, empty database the transfer test imports into.

    CI's Postgres service starts with the test database only, so the test
    makes its own target rather than depending on a pre-provisioned one.
    """
    from sqlalchemy import text

    name = make_url(_import_db_url()).database
    admin = create_async_engine(
        _import_db_url().rsplit("/", 1)[0] + "/" + os.getenv("TEST_POSTGRES_DB", "turboea_test"),
        poolclass=NullPool,
        isolation_level="AUTOCOMMIT",
    )
    try:
        async with admin.connect() as conn:
            exists = await conn.scalar(
                text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": name}
            )
            if not exists:
                await conn.execute(text(f'CREATE DATABASE "{name}"'))
    finally:
        await admin.dispose()


async def test_export_import_into_a_fresh_instance(client, env):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    customer, hidden = env["cards"]["customer"], env["cards"]["hidden"]
    await _command(
        client,
        h,
        mid,
        1,
        [
            {
                "op": "trace.create",
                "id": sid("tr"),
                "entity_id": sid("Customer"),
                "card_id": str(customer.id),
                "mapping_kind": "realizes_concept",
            },
            # The target has no Secret card: this trace must be reported, not kept.
            {
                "op": "trace.create",
                "id": sid("tr2"),
                "entity_id": sid("Order"),
                "card_id": str(hidden.id),
                "mapping_kind": "described_by",
            },
        ],
    )
    view = (await client.get(f"{API}/{mid}", headers=h)).json()["views"][0]
    await client.patch(
        f"{API}/{mid}/views/{view['id']}",
        json={
            "expected_view_revision": 0,
            "elements": fx.grid_layout([sid("Customer"), sid("Order")]),
        },
        headers=h,
    )
    assert (await client.post(f"{API}/{mid}/publish", headers=h)).status_code == 201
    bundle = (await client.get(f"{API}/{mid}/export", headers=h)).json()
    assert bundle["format"] == "turboea.data-model" and bundle["format_version"] == 1

    await _ensure_import_db()
    engine = create_async_engine(_import_db_url(), poolclass=NullPool)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)
    except OSError as exc:  # pragma: no cover - isolated POC cluster only
        pytest.skip(f"import database unavailable: {exc}")
    try:
        async with AsyncSession(engine, expire_on_commit=False) as s:
            await create_role(s, key="admin", label="Admin", permissions={"*": True})
            importer = await create_user(s, email="importer@target.example", role="admin")
            await create_card_type(s, key="DataObject", label="Data Object")
            await create_card(s, card_type="DataObject", name="Other Data")
            target_card = await create_card(s, card_type="DataObject", name="Customer Data")
            await s.commit()
            assert target_card.id != customer.id

            result = await service.import_model(s, importer, CardReadScope.everything(), bundle)
            await s.commit()
            assert result["semantic_hash"] == bundle["semantic_hash"]
            assert result["traces_resolved"] == 1
            assert [(u["type"], u["name"]) for u in result["unresolved_cards"]] == [
                ("Secret", "Hidden Concept")
            ]

            model = await service.get_model(s, uuid.UUID(mid))
            content = await service.read_content(s, CardReadScope.everything(), model)
            assert _hash_of(content) == bundle["semantic_hash"]
            assert [t["card_id"] for t in content["traces"]] == [str(target_card.id)]
            exported_again = await service.export_model(s, CardReadScope.everything(), model)
            # The view token is instance-local; identity, name and layout travel.
            strip = lambda vs: [{k: v[k] for k in ("id", "name", "elements")} for v in vs]  # noqa: E731
            assert strip(exported_again["views"]) == strip(bundle["views"])
            assert (
                exported_again["revisions"][0]["semantic_hash"]
                == bundle["revisions"][0]["semantic_hash"]
            )
            # Canary: the source instance's card id survives nowhere.
            stored = str((await s.execute(select(DataModelRevision.semantic))).scalars().all())
            stored += str((await s.execute(select(DataModelTrace.card_id))).scalars().all())
            for source_id in (str(customer.id), str(hidden.id)):
                assert source_id not in str(exported_again) and source_id not in stored

            # Re-import is an explicit collision, never a silent merge.
            with pytest.raises(service.ServiceError) as exc:
                await service.import_model(s, importer, CardReadScope.everything(), bundle)
            assert (exc.value.status, exc.value.code) == (409, "DM_ID_COLLISION")
            await s.rollback()
            tampered = {
                **bundle,
                "model": {**bundle["model"], "id": str(uuid.uuid4())},
                "semantic_hash": "f" * 64,
            }
            with pytest.raises(service.ServiceError) as exc:
                await service.import_model(s, importer, CardReadScope.everything(), tampered)
            assert exc.value.code == "DM_HASH_MISMATCH"
            for broken in (
                {"format": "x"},
                {**bundle, "format_version": 99},
                {**bundle, "model": {"id": "nope"}},
            ):
                with pytest.raises(service.ServiceError) as exc:
                    await service.import_model(s, importer, CardReadScope.everything(), broken)
                assert exc.value.status == 422
    finally:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
        await engine.dispose()


async def test_import_collision_in_the_same_instance_is_explicit(client, env):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    bundle = (await client.get(f"{API}/{mid}/export", headers=h)).json()
    fake = str(uuid.uuid4())
    bundle["semantic"]["traces"] = [
        {
            "id": sid("t9"),
            "entity_id": sid("Customer"),
            "card_id": fake,
            "mapping_kind": "realizes_concept",
            "rationale": None,
            "card": {"type": "DataObject", "name": "Nowhere"},
        }
    ]
    bundle["model"]["id"] = str(uuid.uuid4())
    # Same semantic ids already exist in this instance → collision is reported first.
    r = await client.post(f"{API}/import", json={"bundle": bundle}, headers=h)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "DM_ID_COLLISION"


# --- Security & admin log ------------------------------------------------------------


async def _audit(db, action: str, model_id: str) -> list[AuditLogEntry]:
    rows = await db.execute(
        select(AuditLogEntry)
        .where(AuditLogEntry.action == action, AuditLogEntry.target_id == model_id)
        .order_by(AuditLogEntry.created_at, AuditLogEntry.id)
    )
    return list(rows.scalars().all())


async def test_create_and_edit_are_on_the_security_log(client, env, db):
    h = env["h"]["member"]
    m = await _new_model(client, h, name="Audited design")
    (created,) = await _audit(db, "admin.data_model.created", m["id"])
    assert created.category == "admin"
    assert created.actor_email == "dm-member@test.example"
    assert (created.target_type, created.target_label) == ("data_model", "Audited design")
    assert created.details == {"context": {"kind": "logical", "revision": 0}}

    ops = fx.customer_order_ops()
    assert (await _command(client, h, m["id"], 0, ops)).status_code == 200
    (seeded,) = await _audit(db, "admin.data_model.edited", m["id"])
    items = seeded.details["items"]
    # Seven entities, then their relationships; the entities' own columns and
    # keys are folded into the entity lines.
    assert items[0] == {"kind": "data_entity.added", "entity": "Customer"}
    assert sum(i["kind"] == "data_entity.added" for i in items) == 7
    assert not any(i["kind"] in ("data_attribute.added", "data_key.added") for i in items)
    assert {"kind": "data_relationship.added", "relationship": "places"}.items() <= next(
        i for i in items if i.get("relationship") == "places"
    ).items()
    assert seeded.details["context"] == {
        "kind": "logical",
        "revision": 1,
        "operations": len(ops),
    }

    rename = [{"op": "entity.update", "id": sid("Customer"), "name": "Client"}]
    assert (await _command(client, h, m["id"], 1, rename, key="audit-rename-1")).status_code == 200
    rows = await _audit(db, "admin.data_model.edited", m["id"])
    assert rows[-1].details["items"] == [
        {"kind": "data_entity.renamed", "old": "Customer", "new": "Client"}
    ]
    assert rows[-1].details["context"]["revision"] == 2

    # A replayed batch changes nothing and records nothing; nor does a rejected one.
    replay = await _command(client, h, m["id"], 1, rename, key="audit-rename-1")
    assert replay.json()["replayed"] is True
    bad = [{"op": "attribute.delete", "id": sid("Client", "nope")}]
    assert (await _command(client, h, m["id"], 2, bad)).status_code == 422
    assert len(await _audit(db, "admin.data_model.edited", m["id"])) == 2


async def test_a_large_batch_is_capped_on_the_log(client, env, db):
    h = env["h"]["admin"]
    m = await _new_model(client, h)
    ops = [{"op": "entity.create", "id": sid("Bulk", n), "name": f"E{n:03}"} for n in range(230)]
    assert (await _command(client, h, m["id"], 0, ops)).status_code == 200
    (row,) = await _audit(db, "admin.data_model.edited", m["id"])
    items = row.details["items"]
    assert len(items) == 201
    assert items[-1] == {"kind": "more", "count": 30}


async def test_viewer_edit_is_refused_and_not_logged(client, env, db):
    mid = await _seeded(client, env["h"]["admin"])
    op = [{"op": "entity.update", "id": sid("Order"), "definition": "x"}]
    assert (await _command(client, env["h"]["viewer"], mid, 1, op)).status_code == 403
    assert len(await _audit(db, "admin.data_model.edited", mid)) == 1


async def test_publish_is_on_the_security_log(client, env, db):
    h = env["h"]["admin"]
    mid = await _seeded(client, h)
    # A member may not publish; a blocked publish records nothing either.
    assert (
        await client.post(f"{API}/{mid}/publish", headers=env["h"]["member"])
    ).status_code == 403
    await _command(
        client, h, mid, 1, [{"op": "entity.create", "id": sid("Loose"), "name": "Loose"}]
    )
    assert (await client.post(f"{API}/{mid}/publish", headers=h)).status_code == 422
    assert await _audit(db, "admin.data_model.published", mid) == []

    await _command(client, h, mid, 2, [{"op": "entity.delete", "id": sid("Loose")}])
    assert (await client.post(f"{API}/{mid}/publish", headers=h)).status_code == 201
    (row,) = await _audit(db, "admin.data_model.published", mid)
    assert row.actor_email == "dm-admin@test.example"
    assert row.details == {"context": {"kind": "logical", "revision": 3, "published_revision": 1}}


async def test_import_is_on_the_security_log(client, env, db):
    h = env["h"]["admin"]
    state, _ = sm.apply_ops(
        sm.ModelState(kind="conceptual"),
        [
            {"op": "entity.create", "id": sid("Imp", "a"), "name": "Imported A"},
            {"op": "entity.create", "id": sid("Imp", "b"), "name": "Imported B"},
        ],
    )
    model_id = str(uuid.uuid4())
    bundle = {
        "format": service.EXPORT_FORMAT,
        "format_version": service.EXPORT_FORMAT_VERSION,
        "model": {"id": model_id, "name": "From elsewhere", "kind": "conceptual"},
        "semantic": sm.canonical(state),
        "semantic_hash": sm.semantic_hash(state),
        "views": [],
        "revisions": [],
    }
    # Refused for a member, and nothing recorded.
    r = await client.post(f"{API}/import", json={"bundle": bundle}, headers=env["h"]["member"])
    assert r.status_code == 403
    r = await client.post(f"{API}/import", json={"bundle": bundle}, headers=h)
    assert r.status_code == 201, r.text
    (row,) = await _audit(db, "admin.data_model.imported", model_id)
    assert row.target_label == "From elsewhere"
    assert row.details["context"] == {
        "kind": "conceptual",
        "revision": 0,
        "entities": 2,
        "card_links": 0,
        "unresolved_cards": 0,
    }
    # A malformed bundle is refused and leaves no row.
    r = await client.post(f"{API}/import", json={"bundle": {**bundle, "format": "x"}}, headers=h)
    assert r.status_code == 422
    assert len(await _audit(db, "admin.data_model.imported", model_id)) == 1


# --- per-model access ------------------------------------------------------------------


async def _restrict(client, h, mid, shares=(), **extra):
    return await client.put(
        f"{API}/{mid}/access",
        json={"access": "restricted", "shares": list(shares), **extra},
        headers=h,
    )


async def test_new_model_is_open_and_owned_by_its_creator(client, env):
    h = env["h"]
    m = await _new_model(client, h["member"], name="Mine")
    assert (m["access"], m["my_access"]) == ("open", "manage")
    listed = (await client.get(API, headers=h["viewer"])).json()
    assert [(x["name"], x["my_access"]) for x in listed] == [("Mine", "edit")]
    access = (await client.get(f"{API}/{m['id']}/access", headers=h["member"])).json()
    assert access["owner"]["display_name"] == env["users"]["member"].display_name
    assert access["shares"] == [] and access["can_change_owner"] is False


async def test_restricted_model_is_hidden_from_anyone_not_shared(client, env, db):
    h = env["h"]
    m = await _new_model(client, h["member"], name="Secret design")
    mid = m["id"]
    r = await _restrict(client, h["member"], mid)
    assert r.status_code == 200, r.text
    assert r.json()["access"] == "restricted"

    # The viewer no longer sees it anywhere: list, detail, content, revisions, export.
    assert (await client.get(API, headers=h["viewer"])).json() == []
    for url in ("", "/content", "/search?q=x", "/revisions/1", "/access"):
        r = await client.get(f"{API}/{mid}{url}", headers=h["viewer"])
        assert r.status_code == 404, url
        assert "Secret design" not in r.text
    op = [{"op": "entity.create", "id": sid("Hidden"), "name": "Hidden"}]
    assert (await _command(client, h["admin"], mid, 0, op)).status_code == 200
    other = await create_user(db, email="dm-member2@test.example", role="member")
    await db.commit()
    h2 = auth_headers(other)
    assert (await _command(client, h2, mid, 1, op)).status_code == 404
    assert (await client.post(f"{API}/{mid}/publish", headers=h2)).status_code in (403, 404)
    # The owner and an administrator still see it.
    assert (await client.get(f"{API}/{mid}", headers=h["member"])).status_code == 200
    admin_list = (await client.get(API, headers=h["admin"])).json()
    assert [(x["name"], x["my_access"]) for x in admin_list] == [("Secret design", "manage")]


async def test_view_share_reads_but_cannot_edit(client, env, db):
    h = env["h"]
    mid = await _seeded(client, h["admin"])
    other = await create_user(db, email="dm-share-view@test.example", role="member")
    await db.commit()
    h2 = auth_headers(other)
    r = await _restrict(client, h["admin"], mid, [{"user_id": str(other.id), "level": "view"}])
    assert r.status_code == 200
    assert [s["level"] for s in r.json()["shares"]] == ["view"]

    detail = (await client.get(f"{API}/{mid}", headers=h2)).json()
    assert detail["my_access"] == "view"
    assert (await client.get(f"{API}/{mid}/content", headers=h2)).status_code == 200
    op = [{"op": "entity.update", "id": sid("Order"), "definition": "x"}]
    r = await _command(client, h2, mid, 1, op)
    assert r.status_code == 403
    assert r.json()["detail"]["code"] == "DM_ACCESS_DENIED"
    view = detail["views"][0]
    r = await client.patch(
        f"{API}/{mid}/views/{view['id']}",
        json={"expected_view_revision": 0, "elements": {}},
        headers=h2,
    )
    assert r.status_code == 403
    # Not the owner: may not read or change who it is shared with.
    assert (await client.get(f"{API}/{mid}/access", headers=h2)).status_code == 403
    assert (await _restrict(client, h2, mid)).status_code == 403


async def test_edit_share_edits_within_the_role_ceiling(client, env, db):
    h = env["h"]
    mid = await _seeded(client, h["admin"])
    editor = await create_user(db, email="dm-share-edit@test.example", role="member")
    await db.commit()
    shares = [
        {"user_id": str(editor.id), "level": "edit"},
        # The viewer's role has no data_models.edit: an Edit share cannot lift it.
        {"user_id": str(env["users"]["viewer"].id), "level": "edit"},
    ]
    assert (await _restrict(client, h["admin"], mid, shares)).status_code == 200
    op = [{"op": "entity.update", "id": sid("Order"), "definition": "x"}]
    assert (await _command(client, auth_headers(editor), mid, 1, op)).status_code == 200
    assert (await _command(client, h["viewer"], mid, 2, op)).status_code == 403
    listed = (await client.get(API, headers=h["viewer"])).json()
    assert [x["my_access"] for x in listed] == ["edit"]


async def test_only_an_admin_changes_the_owner(client, env, db):
    h = env["h"]
    # Read what the test needs before any request: a request commits the
    # shared session, and touching an expired object afterwards is IO.
    member_name = env["users"]["member"].display_name
    m = await _new_model(client, h["member"], name="Handover")
    mid = m["id"]
    heir = await create_user(db, email="dm-heir@test.example", role="member")
    heir_id, heir_name, heir_headers = str(heir.id), heir.display_name, auth_headers(heir)
    await db.commit()
    r = await _restrict(client, h["member"], mid, change_owner=True, owner_id=heir_id)
    assert r.status_code == 403
    assert r.json()["detail"]["code"] == "DM_OWNER_ADMIN_ONLY"

    r = await _restrict(
        client,
        h["admin"],
        mid,
        # The new owner listed as a share is dropped: they hold the model already.
        [{"user_id": heir_id, "level": "view"}],
        change_owner=True,
        owner_id=heir_id,
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["owner"]["id"] == heir_id and body["shares"] == []
    assert (await client.get(f"{API}/{mid}", headers=h["member"])).status_code == 404
    heir_view = (await client.get(f"{API}/{mid}", headers=heir_headers)).json()
    assert heir_view["my_access"] == "manage"

    rows = await _audit(db, "admin.data_model.access_changed", mid)
    assert rows[-1].details["changes"] == {
        "access": {"old": "open", "new": "restricted"},
        "owner": {"old": member_name, "new": heir_name},
    }


async def test_sharing_changes_are_on_the_security_log(client, env, db):
    h = env["h"]
    m = await _new_model(client, h["member"], name="Logged sharing")
    mid = m["id"]
    a = await create_user(db, email="dm-a@test.example", role="member")
    b = await create_user(db, email="dm-b@test.example", role="member")
    await db.commit()
    await _restrict(client, h["member"], mid, [{"user_id": str(a.id), "level": "view"}])
    await _restrict(
        client,
        h["member"],
        mid,
        [{"user_id": str(a.id), "level": "edit"}, {"user_id": str(b.id), "level": "view"}],
    )
    # Saving the same list again changes nothing and records nothing.
    await _restrict(
        client,
        h["member"],
        mid,
        [{"user_id": str(a.id), "level": "edit"}, {"user_id": str(b.id), "level": "view"}],
    )
    rows = await _audit(db, "admin.data_model.access_changed", mid)
    assert len(rows) == 2
    assert rows[0].details["items"] == [
        {"kind": "data_share.added", "user": a.display_name, "level": "view"}
    ]
    assert rows[1].details["items"] == [
        {"kind": "data_share.added", "user": b.display_name, "level": "view"},
        {"kind": "data_share.changed", "user": a.display_name, "old": "view", "new": "edit"},
    ]
    assert "changes" not in rows[1].details


async def test_access_update_rejects_bad_input(client, env, db):
    h = env["h"]["admin"]
    member = str(env["users"]["member"].id)
    mid = (await _new_model(client, h))["id"]
    ghost = str(uuid.uuid4())
    r = await _restrict(client, h, mid, [{"user_id": ghost, "level": "view"}])
    assert r.status_code == 422 and r.json()["detail"]["code"] == "DM_SHARE_USER_UNKNOWN"
    r = await _restrict(
        client, h, mid, [{"user_id": member, "level": "view"}, {"user_id": member, "level": "edit"}]
    )
    assert r.status_code == 422 and r.json()["detail"]["code"] == "DM_SHARE_DUPLICATE"
    r = await _restrict(client, h, mid, [{"user_id": member, "level": "owner"}])
    assert r.status_code == 422
    r = await client.put(f"{API}/{mid}/access", json={"access": "secret"}, headers=h)
    assert r.status_code == 422
    access = (await client.get(f"{API}/{mid}/access", headers=h)).json()
    assert (access["access"], access["shares"]) == ("open", [])


# --- deletion --------------------------------------------------------------------------


async def test_owner_deletes_a_model_and_the_log_keeps_its_name(client, env, db):
    h = env["h"]
    mid = await _seeded(client, h["member"])
    r = await client.delete(f"{API}/{mid}", headers=h["member"])
    assert r.status_code == 204, r.text
    assert (await client.get(f"{API}/{mid}", headers=h["admin"])).status_code == 404
    assert (await client.get(API, headers=h["admin"])).json() == []
    (row,) = await _audit(db, "admin.data_model.deleted", mid)
    assert row.target_label == "Sales design"
    assert row.actor_email == "dm-member@test.example"
    assert row.details["context"]["linked_models"] == 0
    assert (await client.delete(f"{API}/{mid}", headers=h["member"])).status_code == 404


async def test_only_the_owner_or_an_admin_deletes(client, env, db):
    h = env["h"]
    mid = (await _new_model(client, h["admin"], name="Not yours"))["id"]
    # Open to every editor, but not theirs to delete; a viewer may not edit at all.
    r = await client.delete(f"{API}/{mid}", headers=h["member"])
    assert (r.status_code, r.json()["detail"]["code"]) == (403, "DM_ACCESS_DENIED")
    assert (await client.delete(f"{API}/{mid}", headers=h["viewer"])).status_code == 403
    await _restrict(client, h["admin"], mid)
    assert (await client.delete(f"{API}/{mid}", headers=h["member"])).status_code == 404
    assert (await client.get(f"{API}/{mid}", headers=h["admin"])).status_code == 200
    assert await _audit(db, "admin.data_model.deleted", mid) == []


async def test_a_published_model_needs_the_right_to_publish(client, env, db):
    h = env["h"]
    mid = await _seeded(client, h["member"])
    assert (await client.post(f"{API}/{mid}/publish", headers=h["admin"])).status_code == 201
    assert (await client.delete(f"{API}/{mid}", headers=h["member"])).status_code == 403
    assert (await client.delete(f"{API}/{mid}", headers=h["admin"])).status_code == 204
    left = await db.execute(
        select(func.count())
        .select_from(DataModelRevision)
        .where(DataModelRevision.model_id == uuid.UUID(mid))
    )
    assert left.scalar_one() == 0
    (row,) = await _audit(db, "admin.data_model.deleted", mid)
    assert row.details["context"]["published_revision"] == 1


async def test_deleting_a_linked_model_removes_the_link_and_moves_the_other_draft(client, env, db):
    h = env["h"]["admin"]
    target = (await _new_model(client, h, name="Concepts", kind="conceptual"))["id"]
    concept, entity = sid("del", "c"), sid("del", "l")
    ops = [{"op": "entity.create", "id": concept, "name": "Customer"}]
    assert (await _command(client, h, target, 0, ops)).status_code == 200
    source = (await _new_model(client, h, name="Logical"))["id"]
    ops = [
        {"op": "entity.create", "id": entity, "name": "Customer"},
        {
            "op": "link.create",
            "id": sid("del", "link"),
            "entity_id": entity,
            "to_model_id": target,
            "to_entity_id": concept,
            "kind": "refines",
        },
    ]
    assert (await _command(client, h, source, 0, ops)).status_code == 200

    assert (await client.delete(f"{API}/{target}", headers=h)).status_code == 204
    content = (await client.get(f"{API}/{source}/content", headers=h)).json()
    # An empty section is left out of the canonical content.
    assert content["revision"] == 2 and "links" not in content
    rename = [{"op": "entity.update", "id": entity, "name": "Client"}]
    assert (await _command(client, h, source, 1, rename)).status_code == 409
    assert (await _command(client, h, source, 2, rename)).status_code == 200
    (row,) = await _audit(db, "admin.data_model.deleted", target)
    assert row.details["context"]["linked_models"] == 1


async def test_deleting_a_model_keeps_its_card(client, env, db):
    h = env["h"]["admin"]
    await create_card_type(db, key="DataModel", label="Data Model")
    card = await create_card(db, card_type="DataModel", name="Licensing model")
    await db.commit()
    mid = (await _new_model(client, h, name="Working title"))["id"]
    r = await client.put(f"{API}/{mid}/card", json={"card_id": str(card.id)}, headers=h)
    assert r.status_code == 200, r.text
    assert (await client.delete(f"{API}/{mid}", headers=h)).status_code == 204
    of_card = (await client.get(f"{API}/for-card/{card.id}", headers=h)).json()
    assert (of_card["model"], of_card["can_link"]) == (None, True)
    history = (await client.get(f"/api/v1/cards/{card.id}/history", headers=h)).json()
    assert "card.data_model.unlinked" in [e["event_type"] for e in history]
    (row,) = await _audit(db, "admin.data_model.deleted", mid)
    assert row.target_label == "Licensing model"
