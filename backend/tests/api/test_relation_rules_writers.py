"""Every way of writing a relation is refused by the same relationship rules."""

from __future__ import annotations

import asyncio
import uuid
from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings
from app.models.card import Card
from app.models.card_type import CardType
from app.models.migration import IdentityMap, Migration, StagedRecord
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services import card_write_service, element_relation_sync, semantics
from app.services.catalogue_common import add_relation_once
from app.services.migration.apply import _apply_relation_pass
from app.services.relation_rules import RelationRuleError, RelationRules
from app.services.rollback_service import _apply_recreate_relation, _apply_restore_card
from app.services.survey_apply import apply_relation_change
from app.services.workspace_io import schema
from app.services.workspace_io.applier import SectionResult, _apply_relations
from app.services.workspace_io.bundle import WorkspaceBundle
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)

TODAY = date.today()
PAST, SOON, LATER = ((TODAY + timedelta(days=d)).isoformat() for d in (-400, 200, 400))
OWNS, OTHER_OWNS, REPLACES, USES = "owns", "alsoOwns", "replaces", "uses"
FILLER = "filler"


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    admin = await create_user(db, email="admin@test.com", role="admin")
    db.add(AppSettings(id="default", general_settings={"frameworkProfile": "govorg"}))
    await create_card_type(db, key="Unit", label="Unit")
    await create_card_type(db, key="Application", label="Application")
    group = {"exclusive_group": "parent"}
    await create_relation_type(
        db,
        key=OWNS,
        label="Owns",
        source_type_key="Unit",
        target_type_key="Application",
        max_sources_per_target=1,
        translations={"reverse_label": {"ar": "مملوك من"}},
        attributes_schema=[
            {"key": "level", "label": "Level", "type": "single_select", "options": [{"key": "a"}]}
        ],
        **group,
    )
    await create_relation_type(
        db,
        key=OTHER_OWNS,
        label="Also owns",
        source_type_key="Unit",
        target_type_key="Application",
        **group,
    )
    await create_relation_type(
        db,
        key=REPLACES,
        label="Replaces",
        source_type_key="Application",
        target_type_key="Application",
        cycle_policy="prevent",
    )
    await create_relation_type(
        db, key=USES, label="Uses", source_type_key="Unit", target_type_key="Application"
    )
    await create_relation_type(
        db, key=FILLER, label="Filler", source_type_key="Unit", target_type_key="Application"
    )
    cards = {}
    for name, type_key in (
        ("unit", "Unit"),
        ("unit2", "Unit"),
        ("app", "Application"),
        ("app2", "Application"),
        ("app3", "Application"),
    ):
        cards[name] = await create_card(db, card_type=type_key, name=name, user_id=admin.id)
    return SimpleNamespace(admin=admin, headers=auth_headers(admin), **cards)


async def _rows(db, type_key: str) -> set[tuple[uuid.UUID, uuid.UUID]]:
    rows = await db.execute(
        select(Relation.source_id, Relation.target_id).where(Relation.type == type_key)
    )
    return {(s, t) for s, t in rows.all()}


# ── One adapter per writer: try to store the relation, swallow a refusal ──


async def _single(client, db, env, key, source, target, monkeypatch):
    await client.post(
        "/api/v1/relations",
        json={"type": key, "source_id": str(source.id), "target_id": str(target.id)},
        headers=env.headers,
    )


async def _bulk(client, db, env, key, source, target, monkeypatch):
    # A second row that always lands: a batch that fails whole is rolled back,
    # and with it the cards this test has not committed.
    ops = [
        {
            "row_index": i,
            "action": "upsert",
            "type": type_key,
            "source": {"id": str(from_id)},
            "target": {"id": str(to_id)},
        }
        for i, (type_key, from_id, to_id) in enumerate(
            [(key, source.id, target.id), (FILLER, env.unit.id, env.app.id)]
        )
    ]
    resp = await client.post(
        "/api/v1/relations/bulk", json={"operations": ops}, headers=env.headers
    )
    assert resp.status_code == 200


async def _service(client, db, env, key, source, target, monkeypatch):
    """The path of the extension bridge."""
    try:
        await card_write_service.upsert_relation(
            db,
            card_write_service.WriteActor.from_user(env.admin),
            type_key=key,
            source_id=source.id,
            target_id=target.id,
        )
    except RelationRuleError:
        pass


async def _scenario(client, db, env, key, source, target, monkeypatch):
    made = await client.post("/api/v1/scenarios", json={"name": "S"}, headers=env.headers)
    sid = made.json()["id"]
    payload = {"relation_type": key, "source_id": str(source.id), "target_id": str(target.id)}
    added = await client.post(
        f"/api/v1/scenarios/{sid}/changes",
        json={"op": "add_relation", "payload": payload},
        headers=env.headers,
    )
    if added.status_code == 201:
        merged = await client.post(f"/api/v1/scenarios/{sid}/merge", headers=env.headers)
        assert merged.status_code == 200


async def _survey(client, db, env, key, source, target, monkeypatch):
    held = await _rows(db, key)
    answer = [{"id": str(t)} for s, t in held if s == source.id] + [{"id": str(target.id)}]
    try:
        await apply_relation_change(
            db,
            source,
            {"relation_type_key": key, "direction": "outgoing"},
            answer,
            env.admin.id,
        )
    except RelationRuleError:
        pass


async def _workspace(client, db, env, key, source, target, monkeypatch):
    row = {
        "type": key,
        "source_type": source.type,
        "source_ref": source.name,
        "target_type": target.type,
        "target_ref": target.name,
    }
    bundle = WorkspaceBundle(manifest={}, sheets={schema.SHEET_RELATIONS: [row]})
    result = SectionResult(sheet=schema.SHEET_RELATIONS)
    await _apply_relations(db, bundle, result, False)
    assert result.created + result.conflict == 1
    assert len(result.errors) == result.conflict


async def _migration(client, db, env, key, source, target, monkeypatch):
    migration = Migration(name="x", source_type="leanix", file_hash="c" * 64, status="staged")
    db.add(migration)
    for native, card in (("from", source), ("to", target)):
        db.add(
            IdentityMap(
                source_type="leanix", source_id=native, entity_kind="card", target_id=card.id
            )
        )
    await db.flush()
    staged = StagedRecord(
        migration_id=migration.id,
        source_type="leanix",
        entity_kind="relation",
        source_id="rel",
        card_type_key=key,
        action="create",
        source_data={"from_entity_id": "from", "to_entity_id": "to", "tea_type": key},
    )
    db.add(staged)
    await db.flush()
    counts = await _apply_relation_pass(db, migration, env.admin)
    assert counts["created"] + counts["errors"] == 1
    assert bool(staged.error_message) == bool(counts["errors"])


async def _catalogue(client, db, env, key, source, target, monkeypatch):
    await add_relation_once(db, relation_type=key, source_id=source.id, target_id=target.id)


async def _process_link(client, db, env, key, source, target, monkeypatch):
    link = (semantics.Link(key),)
    monkeypatch.setitem(semantics._LINKS, "process_application", (link, link))
    await element_relation_sync.sync_element_relations(
        db, source.id, {"application_id": {target.id}}
    )


async def _rollback(client, db, env, key, source, target, monkeypatch):
    op = {
        "op": "recreate_relation",
        "relation_id": str(uuid.uuid4()),
        "type": key,
        "source_id": str(source.id),
        "target_id": str(target.id),
        card_write_service.RELATION_SNAPSHOT_KEY: {"attributes": {}},
    }
    await _apply_recreate_relation(db, op)


WRITERS = [
    _single,
    _bulk,
    _service,
    _scenario,
    _survey,
    _workspace,
    _migration,
    _catalogue,
    _process_link,
    _rollback,
]


@pytest.mark.parametrize("write", WRITERS)
class TestEveryWriter:
    async def test_a_relation_that_fits_is_stored(self, client, db, env, write, monkeypatch):
        await write(client, db, env, OWNS, env.unit, env.app, monkeypatch)
        assert await _rows(db, OWNS) == {(env.unit.id, env.app.id)}

    async def test_a_second_owner_is_refused(self, client, db, env, write, monkeypatch):
        await create_relation(db, type_key=OWNS, source_id=env.unit.id, target_id=env.app.id)
        await write(client, db, env, OWNS, env.unit2, env.app, monkeypatch)
        assert await _rows(db, OWNS) == {(env.unit.id, env.app.id)}

    async def test_another_member_of_the_group_is_refused(
        self, client, db, env, write, monkeypatch
    ):
        await create_relation(db, type_key=OWNS, source_id=env.unit.id, target_id=env.app.id)
        await write(client, db, env, OTHER_OWNS, env.unit2, env.app, monkeypatch)
        assert await _rows(db, OTHER_OWNS) == set()

    async def test_the_wrong_card_types_are_refused(self, client, db, env, write, monkeypatch):
        await write(client, db, env, USES, env.app, env.app2, monkeypatch)
        assert await _rows(db, USES) == set()

    async def test_a_card_is_not_linked_to_itself(self, client, db, env, write, monkeypatch):
        await write(client, db, env, REPLACES, env.app, env.app, monkeypatch)
        assert await _rows(db, REPLACES) == set()

    async def test_a_circle_is_refused(self, client, db, env, write, monkeypatch):
        chain = {(env.app.id, env.app2.id), (env.app2.id, env.app3.id)}
        for source, target in chain:
            await create_relation(db, type_key=REPLACES, source_id=source, target_id=target)
        await write(client, db, env, REPLACES, env.app3, env.app, monkeypatch)
        assert await _rows(db, REPLACES) == chain


class TestDates:
    async def _add(self, client, env, unit, **lifecycle):
        return await client.post(
            "/api/v1/relations",
            json={
                "type": OWNS,
                "source_id": str(unit.id),
                "target_id": str(env.app.id),
                "lifecycle": lifecycle,
            },
            headers=env.headers,
        )

    @pytest.mark.parametrize(
        "first, second, status",
        [
            ({"active": PAST, "endOfLife": PAST}, {}, 201),
            ({"plan": SOON}, {}, 201),
            ({"endOfLife": SOON}, {"active": SOON}, 201),
            ({"endOfLife": LATER}, {"active": SOON}, 409),
            ({"active": SOON}, {}, 409),
        ],
    )
    async def test_only_owners_at_the_same_time_collide(
        self, client, db, env, first, second, status
    ):
        assert (await self._add(client, env, env.unit, **first)).status_code == 201
        assert (await self._add(client, env, env.unit2, **second)).status_code == status

    async def test_reopening_an_ended_relation_is_checked(self, client, db, env):
        ended = await create_relation(
            db,
            type_key=OWNS,
            source_id=env.unit.id,
            target_id=env.app.id,
            lifecycle={"endOfLife": PAST},
        )
        await create_relation(db, type_key=OWNS, source_id=env.unit2.id, target_id=env.app.id)
        url = f"/api/v1/relations/{ended.id}"
        refused = await client.patch(url, json={"lifecycle": {}}, headers=env.headers)
        assert refused.status_code == 409
        kept = await client.patch(url, json={"description": "was"}, headers=env.headers)
        assert kept.status_code == 200
        assert kept.json()["lifecycle"] == {"endOfLife": PAST}


class TestMessages:
    async def test_the_answer_names_the_card_and_the_link_in_every_language(self, client, db, env):
        await create_relation(db, type_key=OWNS, source_id=env.unit.id, target_id=env.app.id)
        body = {"type": OWNS, "source_id": str(env.unit2.id), "target_id": str(env.app.id)}
        resp = await client.post("/api/v1/relations", json=body, headers=env.headers)
        assert resp.status_code == 409
        detail = resp.json()["detail"]
        assert detail["code"] == "relation_limit_reached"
        assert detail["params"] == {
            "card": "app",
            "relation": {"en": "Reverse Owns", "ar": "مملوك من"},
            "limit": 1,
        }
        assert "app" in detail["message"]

    async def test_a_bulk_row_carries_the_code_and_the_others_land(self, client, db, env):
        await create_relation(db, type_key=OWNS, source_id=env.unit.id, target_id=env.app.id)
        ops = [
            {
                "row_index": i,
                "action": "upsert",
                "type": OWNS,
                "source": {"id": str(env.unit2.id)},
                "target": {"id": str(target.id)},
            }
            for i, target in enumerate((env.app, env.app2, env.app3))
        ]
        resp = await client.post(
            "/api/v1/relations/bulk", json={"operations": ops}, headers=env.headers
        )
        results = resp.json()["results"]
        assert [r["status"] for r in results] == ["failed", "upserted", "upserted"]
        assert results[0]["error_code"] == "relation_limit_reached"
        assert results[0]["error_params"]["limit"] == 1
        assert results[1]["error_code"] is None

    @pytest.mark.parametrize("attributes", [{"level": "z"}, {"unknown": 1}])
    async def test_an_attribute_that_does_not_fit(self, client, db, env, attributes):
        body = {
            "type": OWNS,
            "source_id": str(env.unit.id),
            "target_id": str(env.app.id),
            "attributes": attributes,
        }
        resp = await client.post("/api/v1/relations", json=body, headers=env.headers)
        assert resp.status_code == 422
        assert resp.json()["detail"]["code"] == "relation_attribute_invalid"

    async def test_an_unknown_and_a_hidden_type(self, client, db, env):
        ends = {"source_id": str(env.unit.id), "target_id": str(env.app.id)}
        resp = await client.post(
            "/api/v1/relations", json={"type": "nope", **ends}, headers=env.headers
        )
        assert resp.json()["detail"]["code"] == "relation_type_unknown"
        rt = (await db.execute(select(RelationType).where(RelationType.key == USES))).scalar_one()
        rt.is_hidden = True
        await db.flush()
        resp = await client.post(
            "/api/v1/relations", json={"type": USES, **ends}, headers=env.headers
        )
        assert resp.json()["detail"]["code"] == "relation_type_hidden"
        # A copy of data that already exists may still carry it.
        rules = await RelationRules.load(db)
        await rules.check(db, USES, env.unit.id, env.app.id, allow_hidden=True)


class TestReplacingAnOwner:
    async def test_a_survey_answer_that_swaps_the_owner(self, db, env):
        await create_relation(db, type_key=OWNS, source_id=env.unit.id, target_id=env.app.id)
        field = {"relation_type_key": OWNS, "direction": "incoming"}
        answer = [{"id": str(env.unit2.id)}]
        assert await apply_relation_change(db, env.app, field, answer, env.admin.id)
        await db.flush()
        assert await _rows(db, OWNS) == {(env.unit2.id, env.app.id)}

    async def _scenario(self, client, env, *changes) -> str:
        made = await client.post("/api/v1/scenarios", json={"name": "S"}, headers=env.headers)
        sid = made.json()["id"]
        for op, payload in changes:
            resp = await client.post(
                f"/api/v1/scenarios/{sid}/changes",
                json={"op": op, "payload": payload},
                headers=env.headers,
            )
            assert resp.status_code == 201
        return f"/api/v1/scenarios/{sid}/merge"

    def _link(self, unit, app) -> dict:
        return {"relation_type": OWNS, "source_id": str(unit.id), "target_id": str(app.id)}

    async def test_a_scenario_that_adds_before_it_removes(self, client, db, env):
        old = await create_relation(db, type_key=OWNS, source_id=env.unit.id, target_id=env.app.id)
        url = await self._scenario(
            client,
            env,
            ("add_relation", self._link(env.unit2, env.app)),
            ("remove_relation", {"relation_id": str(old.id)}),
        )
        preview = (await client.post(f"{url}?dry_run=true", headers=env.headers)).json()
        assert (preview["applied"], preview["conflicts"]) == (2, 0)
        assert await _rows(db, OWNS) == {(env.unit.id, env.app.id)}
        merged = (await client.post(url, headers=env.headers)).json()
        assert [r["op"] for r in merged["results"]] == ["add_relation", "remove_relation"]
        assert await _rows(db, OWNS) == {(env.unit2.id, env.app.id)}

    async def test_a_preview_sees_two_owners_of_the_same_scenario(self, client, db, env):
        url = await self._scenario(
            client,
            env,
            ("add_relation", self._link(env.unit, env.app)),
            ("add_relation", self._link(env.unit2, env.app)),
        )
        preview = (await client.post(f"{url}?dry_run=true", headers=env.headers)).json()
        assert [r["outcome"] for r in preview["results"]] == ["applied", "conflict"]
        assert preview["results"][0]["reason"] is None
        assert preview["results"][1]["reason"]["code"] == "relation_limit_reached"
        assert await _rows(db, OWNS) == set()


class TestArchivedCards:
    @pytest.fixture
    async def former_owner(self, db, env):
        await create_relation(db, type_key=OWNS, source_id=env.unit.id, target_id=env.app.id)
        env.unit.status = "ARCHIVED"
        await db.flush()
        return env.unit

    async def test_an_archived_owner_makes_room_and_cannot_come_back(
        self, client, db, env, former_owner
    ):
        body = {"type": OWNS, "source_id": str(env.unit2.id), "target_id": str(env.app.id)}
        assert (
            await client.post("/api/v1/relations", json=body, headers=env.headers)
        ).status_code == 201

        one = await client.post(f"/api/v1/cards/{former_owner.id}/restore", headers=env.headers)
        assert one.status_code == 409
        assert one.json()["detail"]["code"] == "relation_limit_reached"
        many = await client.post(
            "/api/v1/cards/bulk-restore",
            json={"card_ids": [str(former_owner.id)]},
            headers=env.headers,
        )
        assert many.status_code == 409
        op = {"op": "restore_card", "card_id": str(former_owner.id)}
        assert (await _apply_restore_card(db, op))["status"] == "skipped"
        assert former_owner.status == "ARCHIVED"

    async def test_an_archived_owner_nobody_replaced_comes_back(
        self, client, db, env, former_owner
    ):
        resp = await client.post(f"/api/v1/cards/{former_owner.id}/restore", headers=env.headers)
        assert resp.status_code == 200


class TestOtherMetamodels:
    async def test_only_stored_limits_apply(self, client, db, env):
        row = (await db.execute(select(AppSettings))).scalar_one()
        row.general_settings = {}
        await db.flush()
        rules = await RelationRules.load(db)
        assert rules.strict is False
        # Accepted as before: other ends, unknown values, an unknown type.
        await rules.check(db, USES, env.app.id, env.app.id, attributes={"x": 1})
        await rules.check(db, "nope", env.app.id, env.app.id)
        await create_relation(db, type_key=OWNS, source_id=env.unit.id, target_id=env.app.id)
        with pytest.raises(RelationRuleError):
            await rules.check(db, OWNS, env.unit2.id, env.app.id)

    async def test_govorg_applies_the_cardinality_to_every_path(self, client, db, env):
        await create_relation_type(
            db, key="one", source_type_key="Unit", target_type_key="Application", cardinality="1:1"
        )
        await create_relation(db, type_key="one", source_id=env.unit.id, target_id=env.app.id)
        for source, target in ((env.unit, env.app2), (env.unit2, env.app)):
            body = {"type": "one", "source_id": str(source.id), "target_id": str(target.id)}
            resp = await client.post("/api/v1/relations", json=body, headers=env.headers)
            assert resp.status_code == 409


async def test_two_people_cannot_both_add_the_only_owner(test_engine, db):
    """Two real connections: the second waits for the first, then is refused."""
    tag = uuid.uuid4().hex[:8]
    unit, app, rel = f"Unit{tag}", f"App{tag}", f"owns{tag}"
    async with AsyncSession(test_engine, expire_on_commit=False) as setup:
        await create_card_type(setup, key=unit, label="Unit")
        await create_card_type(setup, key=app, label="App")
        await create_relation_type(
            setup, key=rel, source_type_key=unit, target_type_key=app, max_sources_per_target=1
        )
        owners = [await create_card(setup, card_type=unit, name=f"U{i}") for i in range(2)]
        target = await create_card(setup, card_type=app, name="A")
        await setup.commit()
    try:

        async def add(session, owner):
            rules = await RelationRules.load(session, [rel])
            await rules.check(session, rel, owner.id, target.id)
            session.add(Relation(type=rel, source_id=owner.id, target_id=target.id))
            await session.flush()

        async with (
            AsyncSession(test_engine) as first,
            AsyncSession(test_engine) as second,
        ):
            await add(first, owners[0])
            waiting = asyncio.create_task(add(second, owners[1]))
            await asyncio.sleep(0.5)
            assert not waiting.done()
            await first.commit()
            with pytest.raises(RelationRuleError):
                await asyncio.wait_for(waiting, 10)
        count = select(func.count()).select_from(Relation).where(Relation.type == rel)
        assert (await db.execute(count)).scalar_one() == 1
    finally:
        async with AsyncSession(test_engine) as cleanup:
            await cleanup.execute(delete(Card).where(Card.type.in_([unit, app])))
            await cleanup.execute(delete(RelationType).where(RelationType.key == rel))
            await cleanup.execute(delete(CardType).where(CardType.key.in_([unit, app])))
            await cleanup.commit()
