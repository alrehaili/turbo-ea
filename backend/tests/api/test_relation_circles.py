"""Circles by meaning: families, indirect ways, the parent and successor of a
card, every writer of those two, and the report of circles that may exist."""

from __future__ import annotations

import asyncio
import uuid
from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings
from app.models.card import Card
from app.models.card_type import CardType
from app.models.migration import Migration, StagedRecord
from app.models.relation_type import RelationType
from app.services import govorg_metamodel, rollback_service
from app.services.card_write_service import _check_parent_not_descendant
from app.services.catalogue_common import relink_pre_existing
from app.services.migration.apply import _apply_card_pass
from app.services.permission_service import PermissionService
from app.services.relation_rules import RelationRuleError, RelationRules
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)

PAST, SOON = ((date.today() + timedelta(days=d)).isoformat() for d in (-30, 30))
CONTRIBUTES, REPLACES, SUPERSEDES = "contributes", "replaces", "supersedes"
DEPENDS, CALLS, TALKS, OWNS = "dependsOn", "calls", "talksTo", "owns"
REPORT = "/api/v1/reports/circular-relations"


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions={"inventory.view": True})
    await create_role(
        db, key="analyst", label="Analyst", permissions={"reports.ea_dashboard": True}
    )
    admin = await create_user(db, email="admin@test.com", role="admin")
    db.add(AppSettings(id="default", general_settings={"frameworkProfile": "govorg"}))
    for key in ("Goal", "Unit"):
        await create_card_type(db, key=key, label=key, has_hierarchy=True)
    for key, policy, family, source in (
        (CONTRIBUTES, "prevent", "contribution", "Goal"),
        (REPLACES, "prevent", "replacement", "Goal"),
        (SUPERSEDES, "prevent", "replacement", "Goal"),
        (DEPENDS, "warn", "dependency", "Goal"),
        (CALLS, "warn", "dependency", "Goal"),
        (TALKS, "allow", "interaction", "Goal"),
        (OWNS, "prevent", "structure", "Unit"),
    ):
        await create_relation_type(
            db,
            key=key,
            label=key,
            source_type_key=source,
            target_type_key="Goal",
            cycle_policy=policy,
            cycle_family=family,
        )
    cards = {
        name: await create_card(db, card_type="Goal", name=name, user_id=admin.id)
        for name in ("a", "b", "c", "d")
    }
    unit = await create_card(db, card_type="Unit", name="unit", user_id=admin.id)
    await db.commit()
    return SimpleNamespace(admin=admin, headers=auth_headers(admin), unit=unit, **cards)


async def _link(db, key, source, target, **kwargs):
    return await create_relation(
        db, type_key=key, source_id=source.id, target_id=target.id, **kwargs
    )


async def _check(db, key, source, target, **kwargs):
    rules = await RelationRules.load(db, [key])
    await rules.check(db, key, source.id, target.id, **kwargs)


async def _refused(db, key, source, target, **kwargs) -> str:
    with pytest.raises(RelationRuleError) as caught:
        await _check(db, key, source, target, **kwargs)
    return caught.value.code


class TestRelations:
    async def test_an_indirect_way_over_two_types_of_one_family(self, db, env):
        await _link(db, REPLACES, env.a, env.b)
        await _link(db, SUPERSEDES, env.b, env.c)
        await _link(db, REPLACES, env.c, env.d)
        assert await _refused(db, REPLACES, env.d, env.a) == "relation_cycle"
        await _check(db, REPLACES, env.a, env.d)  # A shortcut is not a circle.

    async def test_another_family_does_not_count(self, db, env):
        await _link(db, REPLACES, env.a, env.b)
        await _check(db, CONTRIBUTES, env.b, env.a)

    async def test_an_ended_link_does_not_count_and_a_planned_one_does(self, db, env):
        await _link(db, REPLACES, env.a, env.b, lifecycle={"endOfLife": PAST})
        await _check(db, REPLACES, env.b, env.a)
        await _link(db, REPLACES, env.c, env.d, lifecycle={"plan": SOON})
        assert await _refused(db, REPLACES, env.d, env.c) == "relation_cycle"
        # A link that is history itself closes nothing.
        await _check(db, REPLACES, env.d, env.c, lifecycle={"endOfLife": PAST})

    async def test_reopening_a_link_is_judged_again(self, db, env):
        ended = await _link(db, REPLACES, env.a, env.b, lifecycle={"endOfLife": PAST})
        await _link(db, REPLACES, env.b, env.a)
        code = await _refused(db, REPLACES, env.a, env.b, lifecycle={}, existing=ended)
        assert code == "relation_cycle"

    async def test_an_archived_card_still_leads_on(self, db, env):
        await _link(db, REPLACES, env.a, env.b)
        await _link(db, REPLACES, env.b, env.c)
        env.b.status = "ARCHIVED"
        await db.flush()
        assert await _refused(db, REPLACES, env.c, env.a) == "relation_cycle"

    async def test_a_link_about_to_be_removed_does_not_count(self, db, env):
        old = await _link(db, REPLACES, env.a, env.b)
        await _check(db, REPLACES, env.b, env.a, ignore=[old.id])

    @pytest.mark.parametrize("key", [DEPENDS, CALLS, TALKS])
    async def test_a_circle_that_may_exist_is_stored(self, client, db, env, key):
        await _link(db, key, env.a, env.b)
        body = {"type": key, "source_id": str(env.b.id), "target_id": str(env.a.id)}
        resp = await client.post("/api/v1/relations", json=body, headers=env.headers)
        assert resp.status_code == 201

    @pytest.mark.parametrize("key", [REPLACES, DEPENDS, TALKS])
    async def test_no_card_is_linked_to_itself_whatever_the_policy(self, client, db, env, key):
        body = {"type": key, "source_id": str(env.a.id), "target_id": str(env.a.id)}
        resp = await client.post("/api/v1/relations", json=body, headers=env.headers)
        assert (resp.status_code, resp.json()["detail"]["code"]) == (422, "relation_self_link")

    async def test_a_link_to_an_own_child_counts_the_hierarchy(self, db, env):
        env.b.parent_id, env.c.parent_id = env.a.id, env.b.id
        await db.flush()
        # c is part of b, which is part of a: a cannot contribute to c.
        assert await _refused(db, CONTRIBUTES, env.a, env.c) == "relation_cycle"
        await _check(db, CONTRIBUTES, env.c, env.a)
        await _check(db, REPLACES, env.a, env.c)

    async def test_the_successor_of_a_card_replaces_it(self, db, env):
        env.a.successor_id = env.b.id
        await db.flush()
        assert await _refused(db, REPLACES, env.a, env.b) == "relation_cycle"
        await _check(db, REPLACES, env.b, env.a)

    async def test_ends_of_different_types_are_not_searched(self, db, env, monkeypatch):
        async def fail(*args, **kwargs):
            raise AssertionError("nothing leads from a Goal to a Unit")

        monkeypatch.setattr(RelationRules, "_leads_to", fail)
        await _check(db, OWNS, env.unit, env.a)

    async def test_a_type_without_a_family_stands_alone(self, db, env):
        for key in ("alone", "alone2"):
            await create_relation_type(
                db, key=key, source_type_key="Goal", target_type_key="Goal", cycle_policy="prevent"
            )
        await _link(db, "alone", env.a, env.b)
        await _check(db, "alone2", env.b, env.a)
        assert await _refused(db, "alone", env.b, env.a) == "relation_cycle"

    async def test_two_people_cannot_each_add_half_a_circle(self, test_engine, db, env):
        """Two real connections: the second waits, then sees the first link."""
        tag = uuid.uuid4().hex[:8]
        async with AsyncSession(test_engine, expire_on_commit=False) as setup:
            await create_relation_type(
                setup, key=tag, source_type_key=tag, target_type_key=tag, cycle_policy="prevent"
            )
            x, y = [await create_card(setup, card_type=tag, name=n) for n in ("x", "y")]
            await setup.commit()
        try:

            async def add(session, source, target):
                rules = await RelationRules.load(session, [tag])
                await rules.check(session, tag, source.id, target.id)
                await create_relation(
                    session, type_key=tag, source_id=source.id, target_id=target.id
                )

            async with AsyncSession(test_engine) as one, AsyncSession(test_engine) as two:
                await add(one, x, y)
                waiting = asyncio.create_task(add(two, y, x))
                await asyncio.sleep(0.5)
                assert not waiting.done()
                await one.commit()
                with pytest.raises(RelationRuleError):
                    await asyncio.wait_for(waiting, 10)
        finally:
            async with AsyncSession(test_engine) as cleanup:
                await cleanup.execute(delete(Card).where(Card.type == tag))
                await cleanup.execute(delete(RelationType).where(RelationType.key == tag))
                await cleanup.commit()


# ── The parent and the successor of a card, one adapter per writer ──


async def _patch(client, db, env, card, field, value):
    resp = await client.patch(
        f"/api/v1/cards/{card.id}", json={field: str(value.id)}, headers=env.headers
    )
    assert resp.status_code in (200, 400, 409)


async def _bulk_patch(client, db, env, card, field, value):
    body = {"ids": [str(card.id)], "updates": {field: str(value.id)}}
    resp = await client.patch("/api/v1/cards/bulk", json=body, headers=env.headers)
    assert resp.status_code in (200, 400, 409)


async def _rollback(client, db, env, card, field, value):
    op = {"op": "restore_card_fields", "card_id": str(card.id), "fields": {field: str(value.id)}}
    out = await rollback_service._apply_restore_card_fields(db, op)
    assert out["status"] in ("ok", "skipped", "applied")
    await db.flush()


async def _catalogue(client, db, env, card, field, value):
    await relink_pre_existing(
        db,
        pre_existing={"C"},
        by_id={"C": {"id": "C", "parent_id": "P"}},
        created_in_batch={"P"},
        card_ids={"C": str(card.id), "P": str(value.id)},
        user_id=env.admin.id,
    )


async def _migration(client, db, env, card, field, value):
    migration = Migration(name="x", source_type="leanix", file_hash="d" * 64, status="staged")
    db.add(migration)
    await db.flush()
    for source_id, target, action in (("P", value, "skip"), ("C", card, "update")):
        db.add(
            StagedRecord(
                migration_id=migration.id,
                source_type="leanix",
                entity_kind="card",
                source_id=source_id,
                parent_source_id="P" if source_id == "C" else None,
                target_id=target.id,
                action=action,
                source_data={"payload": {"type": card.type, "name": card.name}},
            )
        )
    await db.flush()
    counts = await _apply_card_pass(db, migration, env.admin)
    assert counts["updated"] + counts["errors"] == 1
    await db.flush()


PARENT_WRITERS = [_patch, _bulk_patch, _rollback, _catalogue, _migration]


async def _stored(db, card, field):
    return (
        await db.execute(select(getattr(Card, field)).where(Card.id == card.id))
    ).scalar_one_or_none()


@pytest.mark.parametrize("write", PARENT_WRITERS)
class TestEveryParentWriter:
    async def test_a_parent_that_fits_is_stored(self, client, db, env, write):
        await write(client, db, env, env.a, "parent_id", env.b)
        assert await _stored(db, env.a, "parent_id") == env.b.id

    async def test_a_parent_below_the_card_is_refused(self, client, db, env, write):
        env.b.parent_id, env.c.parent_id = env.a.id, env.b.id
        await db.commit()
        await write(client, db, env, env.a, "parent_id", env.c)
        assert await _stored(db, env.a, "parent_id") is None

    async def test_a_parent_that_contributes_to_the_card_is_refused(self, client, db, env, write):
        await _link(db, CONTRIBUTES, env.b, env.c)
        await _link(db, CONTRIBUTES, env.c, env.a)
        await db.commit()
        await write(client, db, env, env.a, "parent_id", env.b)
        assert await _stored(db, env.a, "parent_id") is None


@pytest.mark.parametrize("write", [_patch, _rollback])
async def test_a_successor_the_card_replaces_is_refused(client, db, env, write):
    await _link(db, REPLACES, env.a, env.b)
    await db.commit()
    await write(client, db, env, env.a, "successor_id", env.b)
    assert await _stored(db, env.a, "successor_id") is None
    await write(client, db, env, env.b, "successor_id", env.a)
    assert await _stored(db, env.b, "successor_id") == env.a.id


async def test_the_refusal_names_the_parent(client, db, env):
    env.b.parent_id = env.a.id
    await db.commit()
    resp = await client.patch(
        f"/api/v1/cards/{env.a.id}", json={"parent_id": str(env.b.id)}, headers=env.headers
    )
    assert resp.status_code == 409
    detail = resp.json()["detail"]
    assert (detail["code"], detail["params"]) == ("parent_cycle", {"card": "b"})


async def test_another_metamodel_keeps_its_answer(db, env):
    row = (await db.execute(select(AppSettings))).scalar_one()
    row.general_settings = {}
    for rt in (await db.execute(select(RelationType))).scalars():
        rt.cycle_policy = "allow"
    env.b.parent_id = env.a.id
    await db.flush()
    with pytest.raises(Exception, match="descendant") as caught:
        await _check_parent_not_descendant(db, {env.a.id}, env.b.id)
    assert caught.value.status_code == 400
    await RelationRules.check_native_link(db, "parent_id", {env.a.id}, env.b.id)
    await RelationRules.check_native_link(db, "parent_id", {env.a.id}, None)


# ── The report ─────────────────────────────────────────────────────────


class TestReport:
    async def _get(self, client, headers):
        resp = await client.get(REPORT, headers=headers)
        assert resp.status_code == 200
        return resp.json()

    async def test_only_circles_worth_a_look_forbidden_ones_first(self, client, db, env):
        await _link(db, DEPENDS, env.a, env.b)
        await _link(db, CALLS, env.b, env.a)
        await _link(db, TALKS, env.c, env.d)
        await _link(db, TALKS, env.d, env.c)
        await _link(db, DEPENDS, env.b, env.c)
        # Older than the rule: the successor and the relation say the opposite.
        env.c.successor_id = env.d.id
        await _link(db, REPLACES, env.c, env.d)
        await db.flush()
        body = await self._get(client, env.headers)
        assert body["total"] == 2
        assert [c["policy"] for c in body["circles"]] == ["prevent", "warn"]
        forbidden, warned = body["circles"]
        assert {c["name"] for c in forbidden["cards"]} == {"c", "d"}
        assert sorted(forbidden["links"]) == [REPLACES, "successor_id"]
        names = [c["name"] for c in warned["cards"]]
        assert (sorted(names), warned["size"]) == (["a", "b"], 2)
        # Each link leads from the card at its place to the next one.
        assert dict(zip(names, warned["links"], strict=True)) == {"a": DEPENDS, "b": CALLS}
        assert warned["cards"][0]["type"] == "Goal"

    async def test_a_child_that_its_parent_contributes_to(self, client, db, env):
        env.b.parent_id = env.a.id
        await _link(db, CONTRIBUTES, env.a, env.b)
        [circle] = (await self._get(client, env.headers))["circles"]
        names = [c["name"] for c in circle["cards"]]
        assert dict(zip(names, circle["links"], strict=True)) == {
            "a": CONTRIBUTES,
            "b": "parent_id",
        }

    @pytest.mark.parametrize("why", ["ended", "archived", "hidden type"])
    async def test_what_does_not_count(self, client, db, env, why):
        await _link(db, DEPENDS, env.a, env.b)
        await _link(
            db, DEPENDS, env.b, env.a, lifecycle={"endOfLife": PAST} if why == "ended" else {}
        )
        if why == "archived":
            env.b.status = "ARCHIVED"
        if why == "hidden type":
            rt = await db.execute(select(RelationType).where(RelationType.key == DEPENDS))
            rt.scalar_one().is_hidden = True
        await db.flush()
        assert await self._get(client, env.headers) == {"total": 0, "circles": []}

    async def test_a_hidden_card_is_not_named(self, client, db, env):
        await _link(db, DEPENDS, env.a, env.b)
        await _link(db, DEPENDS, env.b, env.a)
        analyst = await create_user(db, email="an@test.com", role="analyst")
        headers = auth_headers(analyst)
        assert (await self._get(client, headers))["total"] == 1
        goal = (await db.execute(select(CardType).where(CardType.key == "Goal"))).scalar_one()
        goal.role_permissions = {"analyst": {"inventory.view": False}}
        await db.flush()
        PermissionService.invalidate_type_permission_cache()
        assert await self._get(client, headers) == {"total": 0, "circles": []}

    async def test_the_report_permission_is_needed(self, client, db, env):
        viewer = await create_user(db, email="v@test.com", role="viewer")
        resp = await client.get(REPORT, headers=auth_headers(viewer))
        assert resp.status_code == 403


# ── The setting ────────────────────────────────────────────────────────


class TestPolicyIsConfigurable:
    URL = "/api/v1/metamodel/relation-types"

    async def test_it_is_allow_until_an_administrator_changes_it(self, client, db, env):
        body = {"key": "x", "label": "x", "source_type_key": "Goal", "target_type_key": "Goal"}
        made = await client.post(self.URL, json=body, headers=env.headers)
        assert (made.status_code, made.json()["cycle_policy"]) == (201, "allow")
        body = {**body, "key": "y", "cycle_policy": "warn"}
        made = await client.post(self.URL, json=body, headers=env.headers)
        assert made.json()["cycle_policy"] == "warn"
        changed = await client.patch(
            f"{self.URL}/y", json={"cycle_policy": "prevent"}, headers=env.headers
        )
        assert (changed.json()["cycle_policy"], changed.json()["cycle_family"]) == ("prevent", None)
        await _link(db, "y", env.a, env.b)
        assert await _refused(db, "y", env.b, env.a) == "relation_cycle"

    @pytest.mark.parametrize("value", ["never", None, True])
    async def test_another_value_is_refused(self, client, db, env, value):
        resp = await client.patch(
            f"{self.URL}/{TALKS}", json={"cycle_policy": value}, headers=env.headers
        )
        assert resp.status_code == 400


def test_the_shipped_definition_covers_every_link_that_can_close_a_circle():
    relations = govorg_metamodel.shipped_release().relations.values()
    same_type = [r for r in relations if r["source_type_key"] == r["target_type_key"]]
    assert all(r["cycle_family"] for r in same_type)
    by_policy: dict[str, set[str]] = {}
    for r in same_type:
        by_policy.setdefault(r["cycle_policy"], set()).add(r["label"])
    assert by_policy == {
        "prevent": {"Contributes To", "Replaces", "Evolves From", "Derived From"},
        "warn": {
            "Depends On",
            "Uses",
            "Calls",
            "Invokes",
            "Accessible Through",
            "Fulfilled Through",
        },
        "allow": {"Interacts With", "Aligns With", "Replicates To"},
    }
    assert {r["cycle_policy"] for r in relations if r["label"] in ("Contains", "Includes")} == {
        "prevent"
    }
