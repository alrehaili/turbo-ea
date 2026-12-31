"""A GovOrg workspace end to end: install, repair, upgrade, lock, approve, import."""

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
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.services import govorg_metamodel as govorg
from app.services.workspace_io import apply_bundle, build_bundle, diff_bundle, parse_bundle
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_role,
    create_user,
)

SHIPPED = govorg.shipped_release().version
API = "/api/v1/metamodel"


@pytest.fixture
async def govorg_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions={"inventory.view": True})
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    await govorg.ensure_installed(db)
    return {"admin": admin, "headers": auth_headers(admin), "viewer": auth_headers(viewer)}


async def _type(db, key: str) -> CardType:
    return (
        await db.execute(
            select(CardType).where(CardType.key == key).execution_options(populate_existing=True)
        )
    ).scalar_one()


async def _count(db, model) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


def _next_release(monkeypatch, **changes) -> govorg.Release:
    """Ship a release 9.0.0 whose Vision differs from the installed one."""
    current = govorg.shipped_release()
    types = copy.deepcopy(current.types)
    types["Vision"].update(changes)
    release = dataclasses.replace(current, version="9.0.0", content_hash="f" * 64, types=types)
    monkeypatch.setattr(govorg, "shipped_release", lambda: release)
    return release


class TestInstall:
    async def test_a_fresh_database_gets_the_definition_and_nothing_else(self, db, govorg_env):
        types = (await db.execute(select(CardType))).scalars().all()
        assert {t.key for t in types} == set(govorg.shipped_release().types)
        assert {t.source_profile for t in types} == {"govorg"}
        assert await _count(db, RelationType) == 472
        assert await govorg.stored_profile(db) == "govorg"
        ai = (
            await db.execute(select(CardTypeCategory).where(CardTypeCategory.key == "AI"))
        ).scalar_one()
        assert ai.built_in
        release = await govorg.installed_release(db)
        assert (release.version, release.origin) == (SHIPPED, "installation")
        roles = (
            await db.execute(
                select(StakeholderRoleDefinition).where(
                    StakeholderRoleDefinition.key == "accountable_owner"
                )
            )
        ).scalars()
        assert all(r.permissions["card.edit"] and r.counts_for_quality for r in roles)

    async def test_the_second_start_changes_nothing(self, db, govorg_env):
        before = (await _type(db, "Application")).updated_at
        await govorg.ensure_installed(db)
        assert (await govorg.status(db))["changes"] == []
        assert (await _type(db, "Application")).updated_at == before
        assert await _count(db, MetamodelRelease) == 1

    @pytest.mark.parametrize("profile", ["nora", "govorg", "togaf"])
    async def test_a_database_with_another_metamodel_is_never_converted(
        self, db, monkeypatch, profile
    ):
        monkeypatch.setattr(govorg.settings, "SEED_PROFILE", profile)
        await create_card_type(db, key="Application", built_in=True)
        assert await govorg.should_run(db) is False

    async def test_an_empty_database_gets_it_unless_another_is_asked_for(self, db, monkeypatch):
        monkeypatch.setattr(govorg.settings, "SEED_PROFILE", "togaf")
        assert await govorg.should_run(db) is False
        monkeypatch.setattr(govorg.settings, "SEED_PROFILE", " GovOrg ")
        assert await govorg.should_run(db) is True

    async def test_a_govorg_database_stays_one_whatever_the_setting(
        self, db, govorg_env, monkeypatch
    ):
        monkeypatch.setattr(govorg.settings, "SEED_PROFILE", "nora")
        assert await govorg.should_run(db) is True


class TestRepair:
    async def test_structure_comes_back_and_the_workspace_keeps_its_own(self, db, govorg_env):
        vision = await _type(db, "Vision")
        schema = copy.deepcopy(vision.fields_schema)
        schema[0]["fields"][0]["label"] = "Changed"
        schema[0]["fields"].append({"key": "mine", "label": "Mine", "type": "text"})
        vision.fields_schema = schema
        vision.label = "Other"
        vision.icon = "home"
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

        found = {(c["kind"], c["key"]): c for c in (await govorg.status(db))["changes"]}
        assert set(found) == {("type", "Vision"), ("role", "Vision.responsible")}
        assert set(found["type", "Vision"]["parts"]) == {
            "label",
            "fields: Vision Statement",
        }

        await govorg.ensure_installed(db)
        vision = await _type(db, "Vision")
        assert (vision.label, vision.icon, vision.is_hidden) == ("Vision", "home", False)
        assert [f["key"] for f in vision.fields_schema[0]["fields"]][-1] == "mine"
        assert vision.fields_schema[0]["fields"][0]["label"] == "Vision Statement"
        await db.refresh(role)
        assert role.is_archived is False
        assert role.permissions == {"card.view": True}
        assert (await govorg.status(db))["changes"] == []


class TestRelease:
    async def test_a_conflicting_local_field_holds_the_release_back(self, client, db, govorg_env):
        """The workspace's text RTO is not turned into the number of the definition."""
        app = await _type(db, "Application")
        schema = copy.deepcopy(app.fields_schema)
        for section in schema:
            section["fields"] = [f for f in section["fields"] if f["key"] != "rto"]
        own = {"key": "rto", "label": "Our RTO", "type": "text"}
        schema[0]["fields"].append(own)
        app.fields_schema = schema
        await db.commit()

        headers = govorg_env["headers"]
        body = (await client.get(f"{API}/release", headers=headers)).json()
        assert body["conflicts"] == [
            {
                "type": "Application",
                "type_label": "Application",
                "key": "rto",
                "label": "Our RTO",
            }
        ]
        refused = await client.post(
            f"{API}/release/apply", json={"version": SHIPPED}, headers=headers
        )
        assert refused.status_code == 409
        assert "Application: Our RTO (rto)" in refused.json()["detail"]
        assert own in (await _type(db, "Application")).fields_schema[0]["fields"]

    async def test_a_new_release_waits_for_an_administrator(
        self, client, db, govorg_env, monkeypatch
    ):
        _next_release(monkeypatch, label="Vision 2")
        await govorg.ensure_installed(db)
        assert (await _type(db, "Vision")).label == "Vision"

        headers = govorg_env["headers"]
        body = (await client.get(f"{API}/release", headers=headers)).json()
        assert (body["installed"], body["shipped"], body["pending"]) == (SHIPPED, "9.0.0", True)
        assert [(c["key"], c["parts"]) for c in body["changes"]] == [("Vision", ["label"])]

        stale = await client.post(
            f"{API}/release/apply", json={"version": SHIPPED}, headers=headers
        )
        assert stale.status_code == 409

        done = await client.post(f"{API}/release/apply", json={"version": "9.0.0"}, headers=headers)
        assert done.status_code == 200
        body = done.json()
        assert body["pending"] is False
        assert body["changes"] == []
        assert body["history"][0]["origin"] == "administrator"
        assert body["history"][0]["applied_by"] == govorg_env["admin"].display_name
        assert (await _type(db, "Vision")).label == "Vision 2"
        entry = (
            await db.execute(
                select(AuditLogEntry).where(
                    AuditLogEntry.action == "admin.metamodel.release.applied"
                )
            )
        ).scalar_one()
        assert entry.details["changes"]["version"] == {"old": SHIPPED, "new": "9.0.0"}

    async def test_renamed_sections_keep_what_the_workspace_added(self, client, db, govorg_env):
        """1.9.0 renames sections: as 1.8.0 left them, with the workspace's own additions."""
        old_names = {"Portfolio Assessment": "Assessment"}
        app = await _type(db, "Application")
        schema = copy.deepcopy(app.fields_schema)
        names = [s["section"] for s in schema]
        at = names.index("Portfolio Assessment")
        schema[at]["section"] = "Assessment"
        schema[at]["translations"] = {"ar": "التقييم"}
        schema[at]["fields"].append({"key": "mine", "label": "Mine", "type": "text"})
        schema.append({"section": "Ours", "fields": [{"key": "own", "label": "Own"}]})
        app.fields_schema = schema
        order = ["description", f"custom:{at}", "relations"]
        config = {old_names.get(k, k): v for k, v in app.section_config.items()}
        app.section_config = {**config, f"custom:{at}": {"hidden": True}, "__order": order}
        installed = await govorg.installed_release(db)
        installed.version, installed.content_hash = "1.8.0", "0" * 64
        values = {"businessFit": "3", "mine": "kept"}
        card = await create_card(db, card_type="Application", name="App", attributes=values)
        await db.flush()

        headers = govorg_env["headers"]
        shown = (await client.get(f"{API}/release", headers=headers)).json()
        assert shown["pending"] is True
        assert [(c["key"], c["parts"]) for c in shown["changes"]] == [
            ("Application", ["section renamed: Assessment → Portfolio Assessment"])
        ]
        assert {f["label"] for f in shown["local_fields"]} == {"Mine", "Own"}
        # A preview and a start change nothing.
        await govorg.ensure_installed(db)
        assert (await _type(db, "Application")).fields_schema[at]["section"] == "Assessment"

        done = await client.post(f"{API}/release/apply", json={"version": SHIPPED}, headers=headers)
        assert done.status_code == 200, done.text
        assert (done.json()["pending"], done.json()["changes"]) == (False, [])
        app = await _type(db, "Application")
        assert [s["section"] for s in app.fields_schema] == [*names, "Ours"]
        assert app.fields_schema[at]["fields"][-1]["key"] == "mine"
        assert app.fields_schema[at]["translations"]["ar"] == "تقييم محفظة التطبيقات"
        assert app.section_config[f"custom:{at}"] == {"hidden": True}
        placed = app.section_config["__order"]
        assert (placed[:2], placed[-1]) == (order[:2], "relations")
        assert "Assessment" not in app.section_config
        await db.refresh(card)
        assert card.attributes == values

        # A section the workspace now calls by the old name is its own.
        app.fields_schema = [
            *app.fields_schema,
            {"section": "Assessment", "fields": [{"key": "later", "label": "Later"}]},
        ]
        await db.flush()
        await govorg.ensure_installed(db)
        again = await _type(db, "Application")
        assert again.fields_schema[-1]["section"] == "Assessment"

    async def test_new_attributes_reach_an_older_database_and_keep_its_relationships(
        self, db, govorg_env
    ):
        """1.6.0 gives "Application Uses Data Entity" its operations on data."""
        key = "govorgRel119"
        found = await db.execute(select(RelationType).where(RelationType.key == key))
        uses = found.scalar_one()
        shipped = copy.deepcopy(uses.attributes_schema)
        mine = {"key": "mine", "label": "Mine", "type": "text"}
        uses.attributes_schema = [mine]
        app = await create_card(db, card_type="Application", name="App")
        data = await create_card(db, card_type="DataObject", name="Data")
        held = Relation(type=key, source_id=app.id, target_id=data.id, attributes={"mine": "kept"})
        db.add(held)
        await db.flush()

        await govorg.apply_release(db, SHIPPED, govorg_env["admin"])
        await db.refresh(uses)
        await db.refresh(held)
        assert {a["key"] for a in uses.attributes_schema} == {a["key"] for a in shipped} | {"mine"}
        assert held.attributes == {"mine": "kept"}

    async def test_a_type_the_release_drops_is_reported_with_its_cards_and_kept(
        self, client, db, govorg_env, monkeypatch
    ):
        await create_card(db, card_type="Vision", name="V")
        current = govorg.shipped_release()
        types = {k: v for k, v in current.types.items() if k != "Vision"}
        relations = {
            k: r
            for k, r in current.relations.items()
            if "Vision" not in (r["source_type_key"], r["target_type_key"])
        }
        release = dataclasses.replace(
            current, version="2.0.0", content_hash="e" * 64, types=types, relations=relations
        )
        monkeypatch.setattr(govorg, "shipped_release", lambda: release)
        await govorg.apply_release(db, "2.0.0", govorg_env["admin"])
        extra = {e["key"]: e for e in (await govorg.status(db))["outside_definition"]}
        assert extra["Vision"] == {
            "kind": "type",
            "key": "Vision",
            "label": "Vision",
            "reason": "retired",
            "cards": 1,
        }
        assert (await _type(db, "Vision")).label == "Vision"

    async def test_local_items_are_labelled(self, db, govorg_env):
        await create_card_type(db, key="Mine", label="Mine")
        await create_card_type(db, key="Upstream", label="Upstream", built_in=True)
        vision = await _type(db, "Vision")
        schema = copy.deepcopy(vision.fields_schema)
        schema[0]["fields"].append({"key": "extra", "label": "Extra", "type": "text"})
        vision.fields_schema = schema
        await db.flush()
        status = await govorg.status(db)
        assert {e["key"]: e["reason"] for e in status["outside_definition"]} == {
            "Mine": "local",
            "Upstream": "platform",
        }
        assert status["local_fields"] == [
            {"type": "Vision", "type_label": "Vision", "key": "extra", "label": "Extra"}
        ]
        assert status["changes"] == []

    async def test_only_a_metamodel_administrator_sees_or_applies_it(self, client, db, govorg_env):
        headers = govorg_env["viewer"]
        assert (await client.get(f"{API}/release", headers=headers)).status_code == 403
        denied = await client.post(
            f"{API}/release/apply", json={"version": SHIPPED}, headers=headers
        )
        assert denied.status_code == 403

    async def test_another_workspace_has_no_release(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="a@test.com", role="admin")
        resp = await client.get(f"{API}/release", headers=auth_headers(admin))
        assert resp.status_code == 404


class TestLock:
    async def test_the_type_editor(self, client, db, govorg_env):
        headers = govorg_env["headers"]
        shown = (await client.get(f"{API}/types/Vision", headers=headers)).json()
        assert (shown["source_profile"], shown["source_ref"]) == ("govorg", "ST-01")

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
        assert (await govorg.status(db))["changes"] == []

        assert (await client.delete(f"{API}/types/Vision", headers=headers)).status_code == 409
        assert (await _type(db, "Vision")).is_hidden is False

    async def test_how_a_section_is_shown_is_the_workspaces(
        self, client, db, govorg_env, monkeypatch
    ):
        """Columns, their fields and Hidden from filters: saved, and kept by the
        repair at start and by the next release."""
        headers = govorg_env["headers"]
        path = f"{API}/types/Vision"
        schema = (await client.get(path, headers=headers)).json()["fields_schema"]
        schema[0] |= {"columns": 2, "hideInFilters": True}
        schema[0]["fields"][0]["column"] = 1

        async def shown() -> tuple:
            section = (await client.get(path, headers=headers)).json()["fields_schema"][0]
            return (
                section.get("columns"),
                section.get("hideInFilters"),
                section["fields"][0].get("column"),
            )

        body = {"fields_schema": schema}
        refused = await client.patch(path, json=body, headers=govorg_env["viewer"])
        assert refused.status_code == 403
        saved = await client.patch(path, json=body, headers=headers)
        assert saved.status_code == 200, saved.text
        assert await shown() == (2, True, 1)
        assert (await govorg.status(db))["changes"] == []

        await govorg.ensure_installed(db)
        assert await shown() == (2, True, 1)
        _next_release(monkeypatch, label="Vision 2")
        done = await client.post(f"{API}/release/apply", json={"version": "9.0.0"}, headers=headers)
        assert done.status_code == 200
        assert await shown() == (2, True, 1)

        # Switched off again, and the structure stays locked.
        schema[0]["columns"] = 1
        del schema[0]["hideInFilters"]
        await client.patch(path, json={"fields_schema": schema}, headers=headers)
        assert (await shown())[:2] == (1, None)
        schema[0]["fields"][0]["label"] = "Dream"
        locked = await client.patch(path, json={"fields_schema": schema}, headers=headers)
        assert locked.status_code == 409

    async def test_the_relation_type_editor(self, client, db, govorg_env):
        headers = govorg_env["headers"]
        rows = (await client.get(f"{API}/relation-types", headers=headers)).json()
        shown = next(r for r in rows if r["attributes_schema"])
        path = f"{API}/relation-types/{shown['key']}"
        same = await client.patch(path, json=shown, headers=headers)
        assert same.status_code == 200, same.text
        assert (await govorg.status(db))["changes"] == []
        assert (await client.patch(path, json={"label": "X"}, headers=headers)).status_code == 409
        moved = {"purpose": "data" if shown["purpose"] != "data" else "use"}
        assert (await client.patch(path, json=moved, headers=headers)).status_code == 409
        assert (await client.delete(path, headers=headers)).status_code == 409

    async def test_the_release_lists_what_built_in_features_hold(self, client, db, govorg_env):
        body = (await client.get(f"{API}/release", headers=govorg_env["headers"])).json()
        held = {r["ref"]: r["held_in"] for r in body["native_relationships"]}
        assert len(held) == 14
        assert (held["REL-017"], held["REL-173"], held["REL-120"]) == (
            "hierarchy",
            "successor",
            "data_model",
        )

    async def test_a_local_type_takes_a_known_purpose_only(self, client, db, govorg_env):
        headers = govorg_env["headers"]
        body = {
            "key": "mine",
            "label": "watches",
            "source_type_key": "Vision",
            "target_type_key": "Application",
        }
        bad = await client.post(
            f"{API}/relation-types", json={**body, "purpose": "misc"}, headers=headers
        )
        assert bad.status_code == 400
        made = await client.post(
            f"{API}/relation-types", json={**body, "purpose": "data"}, headers=headers
        )
        assert (made.status_code, made.json()["purpose"]) == (201, "data"), made.text
        path = f"{API}/relation-types/mine"
        wrong = await client.patch(path, json={"purpose": "misc"}, headers=headers)
        assert wrong.status_code == 400
        cleared = await client.patch(path, json={"purpose": None}, headers=headers)
        assert (cleared.status_code, cleared.json()["purpose"]) == (200, None)

    async def test_a_retired_type_cannot_be_created_and_a_local_one_can(
        self, client, db, govorg_env
    ):
        headers = govorg_env["headers"]
        body = {"key": "ITComponent", "label": "IT Component"}
        assert (await client.post(f"{API}/types", json=body, headers=headers)).status_code == 409
        body = {"key": "Shuttle", "label": "Shuttle"}
        created = await client.post(f"{API}/types", json=body, headers=headers)
        assert created.status_code == 201
        assert created.json()["source_profile"] is None

    async def test_definition_roles_stay(self, client, db, govorg_env):
        headers = govorg_env["headers"]
        role = f"{API}/types/Vision/stakeholder-roles/observer"
        assert (await client.delete(role, headers=headers)).status_code == 409
        assert (await client.post(f"{role}/archive", headers=headers)).status_code == 409
        renamed = await client.patch(role, json={"label": "Watcher"}, headers=headers)
        assert renamed.status_code == 409
        coloured = await client.patch(role, json={"color": "#112233"}, headers=headers)
        assert coloured.status_code == 200

    async def test_the_profile_cannot_be_switched(self, client, db, govorg_env):
        resp = await client.patch(
            "/api/v1/settings/framework-profile",
            json={"profile": "nora"},
            headers=govorg_env["headers"],
        )
        assert resp.status_code == 405, "there is nothing to switch to any more"
        assert await govorg.stored_profile(db) == "govorg"


class TestApproval:
    async def _readiness(self, client, card, headers) -> dict:
        resp = await client.get(f"/api/v1/cards/{card.id}/approval-readiness", headers=headers)
        return resp.json()

    async def test_a_draft_saves_with_gaps_and_approval_lists_them(self, client, db, govorg_env):
        headers = govorg_env["headers"]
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
        assert "govorgRel001" in {r["key"] for r in blockers["missing_relations"]}
        refused = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve", headers=headers
        )
        assert refused.status_code == 400

        unit = await create_card(db, card_type="OrganizationalUnit", name="EA Office")
        await create_relation(db, type_key="govorgRel001", source_id=unit.id, target_id=card.id)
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

    async def test_every_conditional_rule_asks_only_when_it_applies(self, client, db, govorg_env):
        """Each rule of the definition, on a real card of its type."""
        from app.services import approval_rules

        checked = 0
        for definition in govorg.shipped_release().types.values():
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

    async def test_one_of_the_alternative_links_is_enough(self, db, govorg_env):
        from app.services import approval_rules

        definition, links = next(
            (t, r["require_any_relation"])
            for t in govorg.shipped_release().types.values()
            for r in t["approval_rules"]
            if len(r.get("require_any_relation") or []) > 1 and not r.get("when")
        )
        link = links[-1]
        relation = govorg.shipped_release().relations[link["key"]]
        card = await create_card(db, card_type=definition["key"], name="Subject")
        other = await create_card(db, card_type=relation["source_type_key"], name="Other")
        _, before = await approval_rules.missing(db, card)
        await create_relation(db, type_key=link["key"], source_id=other.id, target_id=card.id)
        _, after = await approval_rules.missing(db, card)
        assert len(after) == len(before) - 1


class TestProjectChanges:
    async def test_a_change_link_never_edits_the_architecture(self, client, db, govorg_env):
        """GD-14: a proposed or delivered change is a statement by the project."""
        relation = next(
            r
            for r in govorg.shipped_release().relations.values()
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
            headers=govorg_env["headers"],
        )
        assert resp.status_code == 201, resp.text
        await db.refresh(app)
        assert (app.architecture_state, app.change_type, app.lifecycle) == ("current", None, {})
        assert app.approval_status == "DRAFT"


class TestImport:
    async def test_a_bundle_round_trips_between_govorg_workspaces(self, db, govorg_env):
        raw = await build_bundle(db)
        with parse_bundle(raw) as bundle:
            assert bundle.manifest["metamodel"]["version"] == SHIPPED
            result = await apply_bundle(db, bundle, govorg_env["admin"])
        sections = {s.sheet: s for s in result.sections}
        assert (sections["CardTypes"].created, sections["CardTypes"].updated) == (0, 0)
        assert (sections["RelationTypes"].created, sections["RelationTypes"].updated) == (0, 0)
        assert (await govorg.status(db))["changes"] == []

    async def test_the_new_columns_travel(self, db, govorg_env):
        raw = await build_bundle(db)
        key, limited = next(
            (k, r) for k, r in govorg.shipped_release().relations.items() if r["exclusive_group"]
        )
        row = (await db.execute(select(RelationType).where(RelationType.key == key))).scalar_one()
        row.exclusive_group = None
        row.max_sources_per_target = None
        row.purpose = None
        await db.flush()
        with parse_bundle(raw) as bundle:
            await apply_bundle(db, bundle, govorg_env["admin"])
        await db.refresh(row)
        assert row.exclusive_group == limited["exclusive_group"]
        assert row.max_sources_per_target == limited["max_sources_per_target"]
        assert row.purpose == limited["purpose"]

    @pytest.mark.parametrize(
        "manifest",
        [
            {},
            {"metamodel": None},
            {"metamodel": {"profile": "govorg", "version": "9", "hash": "x"}},
        ],
    )
    async def test_another_metamodel_or_release_is_refused(self, db, govorg_env, manifest):
        raw = await build_bundle(db)
        with parse_bundle(raw) as bundle:
            bundle.manifest.pop("metamodel")
            bundle.manifest.update(manifest)
            with pytest.raises(govorg.ImportRefusedError):
                await diff_bundle(db, bundle, govorg_env["admin"])
            with pytest.raises(govorg.ImportRefusedError):
                await apply_bundle(db, bundle, govorg_env["admin"])

    async def test_a_govorg_bundle_is_refused_elsewhere(self, db, govorg_env):
        with pytest.raises(govorg.ImportRefusedError):
            row = await db.get(AppSettings, "default")
            row.general_settings = {**row.general_settings, "frameworkProfile": "nora"}
            await db.flush()
            await govorg.check_bundle(db, {"metamodel": {"profile": "govorg"}})
        await govorg.check_bundle(db, {})

    async def test_an_import_cannot_bring_a_retired_type_back(self, db, govorg_env):
        await create_card_type(db, key="ITComponent", label="IT Component")
        with pytest.raises(govorg.ImportRefusedError, match="ITComponent"):
            await govorg.protect_import(db)
