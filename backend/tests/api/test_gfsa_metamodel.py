"""A GFSA workspace end to end: install, repair, upgrade, lock, approve, import."""

from __future__ import annotations

import copy
import dataclasses

import pytest
from sqlalchemy import func, select

from app.models.app_settings import AppSettings
from app.models.audit_log import AuditLogEntry
from app.models.card import Card
from app.models.card_type import CardType
from app.models.card_type_category import CardTypeCategory
from app.models.metamodel_release import MetamodelRelease
from app.models.relation_type import RelationType
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.services import gfsa_metamodel as gfsa
from app.services.workspace_io import apply_bundle, build_bundle, diff_bundle, parse_bundle
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_role,
    create_user,
)

API = "/api/v1/metamodel"


@pytest.fixture
async def gfsa_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions={"inventory.view": True})
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    await gfsa.ensure_installed(db)
    return {"admin": admin, "headers": auth_headers(admin), "viewer": auth_headers(viewer)}


async def _type(db, key: str) -> CardType:
    return (
        await db.execute(
            select(CardType).where(CardType.key == key).execution_options(populate_existing=True)
        )
    ).scalar_one()


async def _count(db, model) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


def _next_release(monkeypatch, **changes) -> gfsa.Release:
    """Ship a release 9.0.0 whose Vision differs from the installed one."""
    current = gfsa.shipped_release()
    types = copy.deepcopy(current.types)
    types["Vision"].update(changes)
    release = dataclasses.replace(current, version="9.0.0", content_hash="f" * 64, types=types)
    monkeypatch.setattr(gfsa, "shipped_release", lambda: release)
    return release


class TestInstall:
    async def test_a_fresh_database_gets_the_definition_and_nothing_else(self, db, gfsa_env):
        types = (await db.execute(select(CardType))).scalars().all()
        assert {t.key for t in types} == set(gfsa.shipped_release().types)
        assert {t.source_profile for t in types} == {"gfsa"}
        assert await _count(db, RelationType) == 472
        assert await gfsa.stored_profile(db) == "gfsa"
        ai = (
            await db.execute(select(CardTypeCategory).where(CardTypeCategory.key == "AI"))
        ).scalar_one()
        assert ai.built_in
        release = await gfsa.installed_release(db)
        assert (release.version, release.origin) == ("1.1.0", "installation")
        roles = (
            await db.execute(
                select(StakeholderRoleDefinition).where(
                    StakeholderRoleDefinition.key == "accountable_owner"
                )
            )
        ).scalars()
        assert all(r.permissions["card.edit"] and r.counts_for_quality for r in roles)

    async def test_the_second_start_changes_nothing(self, db, gfsa_env):
        before = (await _type(db, "Application")).updated_at
        await gfsa.ensure_installed(db)
        assert (await gfsa.status(db))["changes"] == []
        assert (await _type(db, "Application")).updated_at == before
        assert await _count(db, MetamodelRelease) == 1

    @pytest.mark.parametrize("profile", ["nora", "gfsa"])
    async def test_a_database_with_another_metamodel_is_never_converted(
        self, db, monkeypatch, profile
    ):
        monkeypatch.setattr(gfsa.settings, "SEED_PROFILE", profile)
        await create_card_type(db, key="Application", built_in=True)
        assert await gfsa.should_run(db) is False

    async def test_an_empty_database_needs_the_setting(self, db, monkeypatch):
        monkeypatch.setattr(gfsa.settings, "SEED_PROFILE", "nora")
        assert await gfsa.should_run(db) is False
        monkeypatch.setattr(gfsa.settings, "SEED_PROFILE", " GFSA ")
        assert await gfsa.should_run(db) is True

    async def test_a_gfsa_database_stays_one_whatever_the_setting(self, db, gfsa_env, monkeypatch):
        monkeypatch.setattr(gfsa.settings, "SEED_PROFILE", "nora")
        assert await gfsa.should_run(db) is True


class TestRepair:
    async def test_structure_comes_back_and_the_workspace_keeps_its_own(self, db, gfsa_env):
        vision = await _type(db, "Vision")
        schema = copy.deepcopy(vision.fields_schema)
        schema[0]["fields"][0]["label"] = "Changed"
        schema[0]["fields"].append({"key": "mine", "label": "Mine", "type": "text"})
        vision.fields_schema = schema
        vision.label = "Other"
        vision.icon = "home"
        vision.is_hidden = True
        role = (
            await db.execute(
                select(StakeholderRoleDefinition).where(
                    StakeholderRoleDefinition.card_type_key == "Vision",
                    StakeholderRoleDefinition.key == "responsible",
                )
            )
        ).scalar_one()
        role.is_archived = True
        role.permissions = {"card.view": True}
        await db.flush()

        found = {(c["kind"], c["key"]): c for c in (await gfsa.status(db))["changes"]}
        assert set(found) == {("type", "Vision"), ("role", "Vision.responsible")}
        assert set(found["type", "Vision"]["parts"]) == {
            "label",
            "is_hidden",
            "fields: Vision Statement",
        }

        await gfsa.ensure_installed(db)
        vision = await _type(db, "Vision")
        assert (vision.label, vision.icon, vision.is_hidden) == ("Vision", "home", False)
        assert [f["key"] for f in vision.fields_schema[0]["fields"]][-1] == "mine"
        assert vision.fields_schema[0]["fields"][0]["label"] == "Vision Statement"
        await db.refresh(role)
        assert role.is_archived is False
        assert role.permissions == {"card.view": True}
        assert (await gfsa.status(db))["changes"] == []


class TestRelease:
    async def test_a_new_release_waits_for_an_administrator(
        self, client, db, gfsa_env, monkeypatch
    ):
        _next_release(monkeypatch, label="Vision 2")
        await gfsa.ensure_installed(db)
        assert (await _type(db, "Vision")).label == "Vision"

        headers = gfsa_env["headers"]
        body = (await client.get(f"{API}/release", headers=headers)).json()
        assert (body["installed"], body["shipped"], body["pending"]) == ("1.1.0", "9.0.0", True)
        assert [(c["key"], c["parts"]) for c in body["changes"]] == [("Vision", ["label"])]

        stale = await client.post(
            f"{API}/release/apply", json={"version": "1.1.0"}, headers=headers
        )
        assert stale.status_code == 409

        done = await client.post(f"{API}/release/apply", json={"version": "9.0.0"}, headers=headers)
        assert done.status_code == 200
        body = done.json()
        assert body["pending"] is False
        assert body["changes"] == []
        assert body["history"][0]["origin"] == "administrator"
        assert body["history"][0]["applied_by"] == gfsa_env["admin"].display_name
        assert (await _type(db, "Vision")).label == "Vision 2"
        entry = (
            await db.execute(
                select(AuditLogEntry).where(
                    AuditLogEntry.action == "admin.metamodel.release.applied"
                )
            )
        ).scalar_one()
        assert entry.details["changes"]["version"] == {"old": "1.1.0", "new": "9.0.0"}

    async def test_a_type_the_release_drops_is_reported_with_its_cards_and_kept(
        self, client, db, gfsa_env, monkeypatch
    ):
        await create_card(db, card_type="Vision", name="V")
        current = gfsa.shipped_release()
        types = {k: v for k, v in current.types.items() if k != "Vision"}
        relations = {
            k: r
            for k, r in current.relations.items()
            if "Vision" not in (r["source_type_key"], r["target_type_key"])
        }
        release = dataclasses.replace(
            current, version="2.0.0", content_hash="e" * 64, types=types, relations=relations
        )
        monkeypatch.setattr(gfsa, "shipped_release", lambda: release)
        await gfsa.apply_release(db, "2.0.0", gfsa_env["admin"])
        extra = {e["key"]: e for e in (await gfsa.status(db))["outside_definition"]}
        assert extra["Vision"] == {
            "kind": "type",
            "key": "Vision",
            "label": "Vision",
            "reason": "retired",
            "cards": 1,
        }
        assert (await _type(db, "Vision")).label == "Vision"

    async def test_local_items_are_labelled(self, db, gfsa_env):
        await create_card_type(db, key="Mine", label="Mine")
        await create_card_type(db, key="Upstream", label="Upstream", built_in=True)
        vision = await _type(db, "Vision")
        schema = copy.deepcopy(vision.fields_schema)
        schema[0]["fields"].append({"key": "extra", "label": "Extra", "type": "text"})
        vision.fields_schema = schema
        await db.flush()
        status = await gfsa.status(db)
        assert {e["key"]: e["reason"] for e in status["outside_definition"]} == {
            "Mine": "local",
            "Upstream": "platform",
        }
        assert status["local_fields"] == [
            {"type": "Vision", "type_label": "Vision", "key": "extra", "label": "Extra"}
        ]
        assert status["changes"] == []

    async def test_only_a_metamodel_administrator_sees_or_applies_it(self, client, db, gfsa_env):
        headers = gfsa_env["viewer"]
        assert (await client.get(f"{API}/release", headers=headers)).status_code == 403
        denied = await client.post(
            f"{API}/release/apply", json={"version": "1.1.0"}, headers=headers
        )
        assert denied.status_code == 403

    async def test_another_workspace_has_no_release(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="a@test.com", role="admin")
        resp = await client.get(f"{API}/release", headers=auth_headers(admin))
        assert resp.status_code == 404


class TestLock:
    async def test_the_type_editor(self, client, db, gfsa_env):
        headers = gfsa_env["headers"]
        shown = (await client.get(f"{API}/types/Vision", headers=headers)).json()
        assert (shown["source_profile"], shown["source_ref"]) == ("gfsa", "ST-01")

        same = await client.patch(f"{API}/types/Vision", json=shown, headers=headers)
        assert same.status_code == 200, same.text

        locked = await client.patch(f"{API}/types/Vision", json={"label": "Dream"}, headers=headers)
        assert locked.status_code == 409
        assert locked.json()["detail"]["error"] == "metamodel_locked"
        assert locked.json()["detail"]["items"] == ["label"]

        shown["fields_schema"][0]["fields"].append({"key": "mine", "label": "Mine", "type": "text"})
        added = await client.patch(
            f"{API}/types/Vision", json={"fields_schema": shown["fields_schema"]}, headers=headers
        )
        assert added.status_code == 200
        assert (await gfsa.status(db))["changes"] == []

        assert (await client.delete(f"{API}/types/Vision", headers=headers)).status_code == 409
        assert (await _type(db, "Vision")).is_hidden is False

    async def test_the_relation_type_editor(self, client, db, gfsa_env):
        headers = gfsa_env["headers"]
        rows = (await client.get(f"{API}/relation-types", headers=headers)).json()
        shown = next(r for r in rows if r["attributes_schema"])
        path = f"{API}/relation-types/{shown['key']}"
        same = await client.patch(path, json=shown, headers=headers)
        assert same.status_code == 200, same.text
        assert (await gfsa.status(db))["changes"] == []
        assert (await client.patch(path, json={"label": "X"}, headers=headers)).status_code == 409
        assert (await client.delete(path, headers=headers)).status_code == 409

    async def test_a_retired_type_cannot_be_created_and_a_local_one_can(self, client, db, gfsa_env):
        headers = gfsa_env["headers"]
        body = {"key": "ITComponent", "label": "IT Component"}
        assert (await client.post(f"{API}/types", json=body, headers=headers)).status_code == 409
        body = {"key": "Shuttle", "label": "Shuttle"}
        created = await client.post(f"{API}/types", json=body, headers=headers)
        assert created.status_code == 201
        assert created.json()["source_profile"] is None

    async def test_definition_roles_stay(self, client, db, gfsa_env):
        headers = gfsa_env["headers"]
        role = f"{API}/types/Vision/stakeholder-roles/observer"
        assert (await client.delete(role, headers=headers)).status_code == 409
        assert (await client.post(f"{role}/archive", headers=headers)).status_code == 409
        renamed = await client.patch(role, json={"label": "Watcher"}, headers=headers)
        assert renamed.status_code == 409
        coloured = await client.patch(role, json={"color": "#112233"}, headers=headers)
        assert coloured.status_code == 200

    async def test_the_profile_cannot_be_switched(self, client, db, gfsa_env):
        resp = await client.patch(
            "/api/v1/settings/framework-profile",
            json={"profile": "nora"},
            headers=gfsa_env["headers"],
        )
        assert resp.status_code == 409
        assert await gfsa.stored_profile(db) == "gfsa"


class TestApproval:
    async def _readiness(self, client, card, headers) -> dict:
        resp = await client.get(f"/api/v1/cards/{card.id}/approval-readiness", headers=headers)
        return resp.json()

    async def test_a_draft_saves_with_gaps_and_approval_lists_them(self, client, db, gfsa_env):
        headers = gfsa_env["headers"]
        created = await client.post(
            "/api/v1/cards", json={"type": "Vision", "name": "Vision 2030"}, headers=headers
        )
        assert created.status_code == 201
        card = await db.get(Card, created.json()["id"])
        blockers = (await self._readiness(client, card, headers))["blockers"]
        assert {f["label"] for f in blockers["missing_required_fields"]} >= {
            "Vision Statement",
            "Vision Scope",
            "Description",
        }
        assert "gfsaRel001" in {r["key"] for r in blockers["missing_relations"]}
        refused = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve", headers=headers
        )
        assert refused.status_code == 400

        unit = await create_card(db, card_type="OrganizationalUnit", name="EA Office")
        await create_relation(db, type_key="gfsaRel001", source_id=unit.id, target_id=card.id)
        filled = await client.patch(
            f"/api/v1/cards/{card.id}",
            json={
                "description": "d",
                "attributes": {"visionStatement": "s", "visionScope": "all"},
            },
            headers=headers,
        )
        assert filled.status_code == 200, filled.text
        assert (await self._readiness(client, card, headers))["can_approve"] is True

    async def test_every_conditional_rule_asks_only_when_it_applies(self, client, db, gfsa_env):
        """Each rule of the definition, on a real card of its type."""
        from app.services import approval_rules

        checked = 0
        for definition in gfsa.shipped_release().types.values():
            for rule in definition["approval_rules"]:
                when = rule.get("when") or {}
                if when.get("any_filled"):
                    trigger = {when["any_filled"][0]: "x"}
                elif when.get("field"):
                    trigger = {when["field"]: "some other value"}
                else:
                    trigger = {}
                card = await create_card(
                    db, card_type=definition["key"], name=rule["id"], attributes=trigger
                )
                fields, relations = await approval_rules.missing(db, card)
                wanted = set(rule.get("require_fields") or []) - set(trigger)
                assert wanted <= set(fields), rule["id"]
                if links := rule.get("require_any_relation"):
                    shown = [{e["key"] for e in (r, *r.get("alternatives", ()))} for r in relations]
                    assert {link["key"] for link in links} in shown, rule["id"]
                if trigger:
                    card.attributes = {}
                    fields, _ = await approval_rules.missing(db, card)
                    others = {
                        k
                        for r in definition["approval_rules"]
                        if not r.get("when")
                        for k in r.get("require_fields") or []
                    }
                    assert set(fields) <= others, rule["id"]
                checked += 1
        assert checked == 29

    async def test_one_of_the_alternative_links_is_enough(self, db, gfsa_env):
        from app.services import approval_rules

        definition, links = next(
            (t, r["require_any_relation"])
            for t in gfsa.shipped_release().types.values()
            for r in t["approval_rules"]
            if len(r.get("require_any_relation") or []) > 1 and not r.get("when")
        )
        link = links[-1]
        relation = gfsa.shipped_release().relations[link["key"]]
        card = await create_card(db, card_type=definition["key"], name="Subject")
        other = await create_card(db, card_type=relation["source_type_key"], name="Other")
        _, before = await approval_rules.missing(db, card)
        await create_relation(db, type_key=link["key"], source_id=other.id, target_id=card.id)
        _, after = await approval_rules.missing(db, card)
        assert len(after) == len(before) - 1


class TestProjectChanges:
    async def test_a_change_link_never_edits_the_architecture(self, client, db, gfsa_env):
        """GD-14: a proposed or delivered change is a statement by the project."""
        relation = next(
            r
            for r in gfsa.shipped_release().relations.values()
            if r["source_type_key"] == "Project"
            and r["target_type_key"] == "Application"
            and any(a["key"] == "deliveryStatus" for a in r["attributes_schema"])
        )
        project = await create_card(db, card_type="Project", name="P")
        app = await create_card(db, card_type="Application", name="A", architecture_state="current")
        values = {
            a["key"]: a["options"][-1]["key"]
            for a in relation["attributes_schema"]
            if a.get("options")
        }
        resp = await client.post(
            "/api/v1/relations",
            json={
                "type": relation["key"],
                "source_id": str(project.id),
                "target_id": str(app.id),
                "attributes": values,
            },
            headers=gfsa_env["headers"],
        )
        assert resp.status_code == 201, resp.text
        await db.refresh(app)
        assert (app.architecture_state, app.change_type, app.lifecycle) == ("current", None, {})
        assert app.approval_status == "DRAFT"


class TestImport:
    async def test_a_bundle_round_trips_between_gfsa_workspaces(self, db, gfsa_env):
        raw = await build_bundle(db)
        with parse_bundle(raw) as bundle:
            assert bundle.manifest["metamodel"]["version"] == "1.1.0"
            result = await apply_bundle(db, bundle, gfsa_env["admin"])
        sections = {s.sheet: s for s in result.sections}
        assert (sections["CardTypes"].created, sections["CardTypes"].updated) == (0, 0)
        assert (sections["RelationTypes"].created, sections["RelationTypes"].updated) == (0, 0)
        assert (await gfsa.status(db))["changes"] == []

    async def test_the_new_columns_travel(self, db, gfsa_env):
        raw = await build_bundle(db)
        key, limited = next(
            (k, r) for k, r in gfsa.shipped_release().relations.items() if r["exclusive_group"]
        )
        row = (await db.execute(select(RelationType).where(RelationType.key == key))).scalar_one()
        row.exclusive_group = None
        row.max_sources_per_target = None
        await db.flush()
        with parse_bundle(raw) as bundle:
            await apply_bundle(db, bundle, gfsa_env["admin"])
        await db.refresh(row)
        assert row.exclusive_group == limited["exclusive_group"]
        assert row.max_sources_per_target == limited["max_sources_per_target"]

    @pytest.mark.parametrize(
        "manifest",
        [{}, {"metamodel": None}, {"metamodel": {"profile": "gfsa", "version": "9", "hash": "x"}}],
    )
    async def test_another_metamodel_or_release_is_refused(self, db, gfsa_env, manifest):
        raw = await build_bundle(db)
        with parse_bundle(raw) as bundle:
            bundle.manifest.pop("metamodel")
            bundle.manifest.update(manifest)
            with pytest.raises(gfsa.ImportRefusedError):
                await diff_bundle(db, bundle, gfsa_env["admin"])
            with pytest.raises(gfsa.ImportRefusedError):
                await apply_bundle(db, bundle, gfsa_env["admin"])

    async def test_a_gfsa_bundle_is_refused_elsewhere(self, db, gfsa_env):
        with pytest.raises(gfsa.ImportRefusedError):
            row = await db.get(AppSettings, "default")
            row.general_settings = {**row.general_settings, "frameworkProfile": "nora"}
            await db.flush()
            await gfsa.check_bundle(db, {"metamodel": {"profile": "gfsa"}})
        await gfsa.check_bundle(db, {})

    async def test_an_import_cannot_bring_a_retired_type_back(self, db, gfsa_env):
        await create_card_type(db, key="ITComponent", label="IT Component")
        with pytest.raises(gfsa.ImportRefusedError, match="ITComponent"):
            await gfsa.protect_import(db)
