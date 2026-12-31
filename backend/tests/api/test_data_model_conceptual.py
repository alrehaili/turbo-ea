"""Conceptual (Level 1) data models through the HTTP routes (WP-B2, WP-C).

Covers: create / PATCH of a model's details, the role registry, context cards
and groups under the caller's card read scope (hidden = absent, 404 on write,
kept when not named), group layout in a view, label capture at publish,
cross-model links and their access rule, export / import, and inventory
discovery (eligible types only, in effect today, one row per relation).
"""

from __future__ import annotations

import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import delete, select

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.audit_log import AuditLogEntry
from app.models.card import Card
from app.models.card_type import CardType
from app.models.data_model import DataModel, DataModelRevision
from app.services.data_model import service, state_cache
from app.services.data_model.fixtures import sid
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)

API = "/api/v1/data-models"
YESTERDAY = (date.today() - timedelta(days=1)).isoformat()
TOMORROW = (date.today() + timedelta(days=1)).isoformat()


async def test_create_with_scope_is_atomic_and_role_checked(client, db, env):
    domain = await create_card(db, card_type="DataDomain", name="Supply chain")
    await db.commit()
    headers = env["h"]["admin"]
    response = await client.post(
        API,
        headers=headers,
        json={
            "name": "Scoped concept model",
            "kind": "conceptual",
            "description": "Procurement",
            "architecture_state": "target",
            "scope_card_id": str(domain.id),
        },
    )
    assert response.status_code == 201, response.text
    model = response.json()
    assert model["description"] == "Procurement"
    assert model["architecture_state"] == "target"
    content = (await client.get(f"{API}/{model['id']}/content", headers=headers)).json()
    assert content["context_refs"][0]["card_id"] == str(domain.id)
    assert content["context_refs"][0]["role"] == "scope"
    for kind, card_id, status in (
        ("logical", str(domain.id), 422),
        ("conceptual", env["ids"]["customer"], 422),
        ("conceptual", str(uuid.uuid4()), 404),
    ):
        response = await client.post(
            API,
            headers=headers,
            json={
                "name": "Invalid scope",
                "kind": kind,
                "scope_card_id": card_id,
            },
        )
        assert response.status_code == status, response.text
    models = (await client.get(API, headers=headers)).json()
    assert not any(model["name"] == "Invalid scope" for model in models)


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    users = {
        "admin": await create_user(db, email="cdm-admin@test.example", role="admin"),
        "member": await create_user(db, email="cdm-member@test.example", role="member"),
        "viewer": await create_user(db, email="cdm-viewer@test.example", role="viewer"),
    }
    for key in (
        "DataObject",
        "DataDomain",
        "BusinessProcess",
        "GovService",
        "Application",
        "Secret",
    ):
        await create_card_type(db, key=key, label=key)
    # Hidden under the NORA profile: never a role, whatever the defaults say.
    await create_card_type(db, key="Organization", label="Organization", is_hidden=True)
    for key, src, tgt in (
        ("relProcessToDataObj", "BusinessProcess", "DataObject"),
        ("relAppToDataObj", "Application", "DataObject"),
        ("relNora2DataObjectApplication", "DataObject", "Application"),
        ("relGovServiceToDO", "GovService", "DataObject"),
        ("relDataObjectSuccessor", "DataObject", "DataObject"),
    ):
        await create_relation_type(
            db, key=key, label=f"{key} label", source_type_key=src, target_type_key=tgt
        )
    c = {
        "customer": await create_card(db, card_type="DataObject", name="Customer"),
        "supplier": await create_card(db, card_type="DataObject", name="Supplier"),
        "archived": await create_card(
            db, card_type="DataObject", name="Old concept", status="ARCHIVED"
        ),
        "domain": await create_card(db, card_type="DataDomain", name="Party domain"),
        "process": await create_card(db, card_type="BusinessProcess", name="Onboard customer"),
        "app": await create_card(db, card_type="Application", name="CRM"),
        "service": await create_card(db, card_type="GovService", name="Issue permit"),
        "secret": await create_card(db, card_type="Secret", name="Classified"),
        "org": await create_card(db, card_type="Organization", name="Head office"),
    }
    ids = {k: str(v.id) for k, v in c.items()}
    rel = {}
    for name, key, s, t, lifecycle in (
        ("p_c", "relProcessToDataObj", "process", "customer", {}),
        ("a_c", "relAppToDataObj", "app", "customer", {}),
        ("c_a", "relNora2DataObjectApplication", "customer", "app", {}),
        ("g_c", "relGovServiceToDO", "service", "customer", {}),
        ("succ", "relDataObjectSuccessor", "customer", "supplier", {}),
        ("ended", "relProcessToDataObj", "process", "supplier", {"endOfLife": YESTERDAY}),
        ("planned", "relAppToDataObj", "app", "supplier", {"active": TOMORROW}),
    ):
        rel[name] = str(
            (
                await create_relation(
                    db, type_key=key, source_id=c[s].id, target_id=c[t].id, lifecycle=lifecycle
                )
            ).id
        )
    await db.commit()
    return {
        "ids": ids,
        "rel": rel,
        "users": users,
        "h": {k: auth_headers(u) for k, u in users.items()},
    }


async def _hide(db, type_key: str, role: str = "member"):
    ct = (await db.execute(select(CardType).where(CardType.key == type_key))).scalar_one()
    ct.role_permissions = {role: {"inventory.view": False}}
    await db.commit()
    PermissionService.invalidate_type_permission_cache()


async def _model(client, h, kind="conceptual", **extra):
    r = await client.post(
        API, json={"name": f"M {uuid.uuid4().hex[:6]}", "kind": kind, **extra}, headers=h
    )
    assert r.status_code == 201, r.text
    return r.json()


async def _cmd(client, h, mid, ops, rev=None):
    if rev is None:
        rev = (await client.get(f"{API}/{mid}", headers=h)).json()["revision"]
    return await client.post(
        f"{API}/{mid}/commands",
        json={"expected_revision": rev, "idempotency_key": uuid.uuid4().hex, "ops": ops},
        headers=h,
    )


async def _ok(client, h, mid, ops):
    r = await _cmd(client, h, mid, ops)
    assert r.status_code == 200, r.text
    return r.json()


def _concept(entity_id, card_id):
    return [
        {"op": "entity.create", "id": entity_id, "name": f"E {entity_id[:6]}"},
        {
            "op": "trace.create",
            "entity_id": entity_id,
            "card_id": card_id,
            "mapping_kind": "realizes_concept",
        },
    ]


# --------------------------------------------------------------------- model details


async def test_create_and_patch_details(client, env, db):
    h = env["h"]
    m = await _model(client, h["member"], description="Why", architecture_state="target")
    assert (m["architecture_state"], m["description"]) == ("target", "Why")
    r = await client.patch(
        f"{API}/{m['id']}",
        json={"name": "  Renamed  ", "architecture_state": "current"},
        headers=h["member"],
    )
    assert r.status_code == 200, r.text
    assert (r.json()["name"], r.json()["architecture_state"]) == ("Renamed", "current")
    entry = (
        await db.execute(
            select(AuditLogEntry).where(AuditLogEntry.action == "admin.data_model.details_changed")
        )
    ).scalar_one()
    assert entry.details["changes"]["architecture_state"] == {"old": "target", "new": "current"}
    # Viewers may not; "observed" belongs to reverse engineering.
    r = await client.patch(f"{API}/{m['id']}", json={"name": "x"}, headers=h["viewer"])
    assert r.status_code == 403
    r = await client.patch(
        f"{API}/{m['id']}", json={"architecture_state": "observed"}, headers=h["member"]
    )
    assert r.status_code == 422
    r = await client.post(
        API, json={"name": "x", "architecture_state": "observed"}, headers=h["member"]
    )
    assert r.status_code == 422


# --------------------------------------------------------------------- role registry


async def test_role_registry_read_write_and_validation(client, env, db):
    h = env["h"]
    r = await client.get(f"{API}/roles", headers=h["viewer"])
    assert r.status_code == 200
    roles = r.json()
    assert roles["configured"] is False
    assert "Organization" not in roles["context_types"]  # hidden type dropped
    assert roles["domain_types"] == ["DataDomain"]
    assert "relGovServiceToDO" in roles["eligible_relation_types"]
    assert "relDataObjectSuccessor" not in roles["eligible_relation_types"]

    body = {
        "concept_types": ["DataObject"],
        "domain_types": [],
        "context_types": ["BusinessProcess"],
        "eligible_relation_types": ["relProcessToDataObj"],
    }
    assert (await client.put(f"{API}/roles", json=body, headers=h["member"])).status_code == 403
    r = await client.put(f"{API}/roles", json=body, headers=h["admin"])
    assert r.status_code == 200, r.text
    assert r.json()["configured"] is True and r.json()["context_types"] == ["BusinessProcess"]
    assert (await client.get(f"{API}/roles", headers=h["viewer"])).json()["domain_types"] == []
    entry = (
        await db.execute(
            select(AuditLogEntry).where(AuditLogEntry.action == "admin.data_model.roles_changed")
        )
    ).scalar_one()
    assert entry.details["changes"]["domain_types"] == {"old": "DataDomain", "new": None}

    bad = {**body, "domain_types": ["DataObject", "Organization"]}
    r = await client.put(f"{API}/roles", json=bad, headers=h["admin"])
    assert r.status_code == 422
    assert [e["key"] for e in r.json()["detail"]["errors"]] == ["DataObject", "Organization"]


# --------------------------------------------------------------------- context cards


async def test_context_cards_follow_the_read_scope(client, env, db):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    await _ok(
        client,
        h["admin"],
        mid,
        [
            {"op": "context.create", "id": sid("ctx", "p"), "card_id": ids["process"]},
            {"op": "context.create", "id": sid("ctx", "s"), "card_id": ids["service"]},
        ],
    )
    await _hide(db, "GovService")
    content = (await client.get(f"{API}/{mid}/content", headers=h["member"])).json()
    assert [c["card"]["name"] for c in content["context_refs"]] == ["Onboard customer"]
    text = (await client.get(f"{API}/{mid}/content", headers=h["member"])).text
    assert ids["service"] not in text and "Issue permit" not in text
    admin = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).text
    assert ids["service"] in admin  # non-vacuity

    # The member cannot remove the one it never saw, nor add a hidden card.
    r = await _cmd(client, h["member"], mid, [{"op": "context.delete", "id": sid("ctx", "s")}])
    assert r.status_code == 404
    r = await _cmd(client, h["member"], mid, [{"op": "context.create", "card_id": ids["service"]}])
    assert r.status_code == 404
    # An edit that does not touch it leaves it in place.
    await _ok(
        client, h["member"], mid, [{"op": "context.update", "id": sid("ctx", "p"), "ordinal": 4}]
    )
    admin = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()
    assert len(admin["context_refs"]) == 2


@pytest.mark.parametrize("card", ["secret", "org", "customer"])
async def test_a_context_card_needs_a_context_role(client, env, card):
    """Secret has no role; Organization is hidden; a DataObject is a concept."""
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    r = await _cmd(client, h["admin"], mid, [{"op": "context.create", "card_id": ids[card]}])
    assert r.status_code == 422
    assert r.json()["detail"]["code"] == "DM_CARD_ROLE"


async def test_conceptual_ops_are_refused_in_a_logical_model(client, env):
    h = env["h"]
    mid = (await _model(client, h["admin"], kind="logical"))["id"]
    r = await _cmd(client, h["admin"], mid, [{"op": "group.create", "name": "G"}])
    assert r.status_code == 422
    assert r.json()["detail"]["findings"][0]["code"] == "DM_CONCEPTUAL_ONLY"


async def test_a_conceptual_model_refuses_keys(client, env):
    h = env["h"]
    mid = (await _model(client, h["admin"]))["id"]
    await _ok(client, h["admin"], mid, [{"op": "entity.create", "id": sid("k", "e"), "name": "E"}])
    r = await _cmd(
        client,
        h["admin"],
        mid,
        [
            {
                "op": "attribute.create",
                "entity_id": sid("k", "e"),
                "name": "id",
                "logical_type": "identifier",
            }
        ],
    )
    assert r.status_code == 422
    assert r.json()["detail"]["findings"][0]["code"] == "DM_CONCEPTUAL_KEYS"


# --------------------------------------------------------------------- groups


async def test_group_domain_association_rules_and_keep_hidden(client, env, db):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    g = sid("grp", "parties")
    r = await _cmd(
        client,
        h["admin"],
        mid,
        [{"op": "group.create", "id": g, "name": "Parties", "domain_card_id": ids["customer"]}],
    )
    assert r.json()["detail"]["code"] == "DM_DOMAIN_TYPE"
    await _ok(
        client,
        h["admin"],
        mid,
        [{"op": "group.create", "id": g, "name": "Parties", "domain_card_id": ids["domain"]}],
    )
    admin = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()
    assert admin["groups"][0]["domain_card"]["name"] == "Party domain"

    await _hide(db, "DataDomain")
    member = (await client.get(f"{API}/{mid}/content", headers=h["member"])).json()
    assert member["groups"][0]["domain_card_id"] is None
    assert "domain_card" not in member["groups"][0]
    # A rename by the member keeps the association it cannot see.
    await _ok(client, h["member"], mid, [{"op": "group.update", "id": g, "name": "People"}])
    admin = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()
    assert (admin["groups"][0]["name"], admin["groups"][0]["domain_card_id"]) == (
        "People",
        ids["domain"],
    )
    # Clearing it explicitly is changing a card it cannot see: 404.
    r = await _cmd(
        client, h["member"], mid, [{"op": "group.update", "id": g, "domain_card_id": None}]
    )
    assert r.status_code == 404


async def test_group_layout_lives_in_the_view_and_goes_with_the_group(client, env):
    h = env["h"]
    mid = (await _model(client, h["admin"]))["id"]
    g, e = sid("lay", "g"), sid("lay", "e")
    await _ok(
        client,
        h["admin"],
        mid,
        [
            {"op": "group.create", "id": g, "name": "Frame"},
            {"op": "entity.create", "id": e, "name": "Member", "group_id": g},
        ],
    )
    view = (await client.get(f"{API}/{mid}", headers=h["admin"])).json()["views"][0]
    r = await client.patch(
        f"{API}/{mid}/views/{view['id']}",
        json={
            "expected_view_revision": view["view_revision"],
            "elements": {g: {"x": 10, "y": 20, "width": 300, "height": 200}, e: {"x": 30, "y": 60}},
        },
        headers=h["admin"],
    )
    assert r.status_code == 200, r.text
    assert r.json()["elements"][g] == {
        "x": 10.0,
        "y": 20.0,
        "collapsed": False,
        "width": 300.0,
        "height": 200.0,
    }
    assert r.json()["elements"][e] == {"x": 30.0, "y": 60.0, "collapsed": False}
    bad = await client.patch(
        f"{API}/{mid}/views/{view['id']}",
        json={
            "expected_view_revision": r.json()["view_revision"],
            "elements": {sid("lay", "ghost"): {"x": 1, "y": 1}},
        },
        headers=h["admin"],
    )
    assert bad.status_code == 422
    await _ok(client, h["admin"], mid, [{"op": "group.delete", "id": g}])
    detail = (await client.get(f"{API}/{mid}", headers=h["admin"])).json()
    assert set(detail["views"][0]["elements"]) == {e}  # the member stays, ungrouped
    content = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()
    assert "group_id" not in content["entities"][0]


async def test_a_context_card_is_placed_in_the_view_and_leaves_with_it(client, env):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    ctx = sid("lay", "ctx")
    await _ok(
        client,
        h["admin"],
        mid,
        [{"op": "context.create", "id": ctx, "card_id": ids["process"]}],
    )
    view = (await client.get(f"{API}/{mid}", headers=h["admin"])).json()["views"][0]
    r = await client.patch(
        f"{API}/{mid}/views/{view['id']}",
        json={
            "expected_view_revision": view["view_revision"],
            "elements": {ctx: {"x": 5, "y": 7}},
        },
        headers=h["admin"],
    )
    assert r.status_code == 200, r.text
    assert r.json()["elements"][ctx] == {"x": 5.0, "y": 7.0, "collapsed": False}
    await _ok(client, h["admin"], mid, [{"op": "context.delete", "id": ctx}])
    detail = (await client.get(f"{API}/{mid}", headers=h["admin"])).json()
    assert ctx not in detail["views"][0]["elements"]


async def test_a_conceptual_view_brings_every_concept_placed_or_not(client, env):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    a, b, ctx = sid("sl", "a"), sid("sl", "b"), sid("sl", "ctx")
    alone = sid("sl", "alone")
    await _ok(
        client,
        h["admin"],
        mid,
        [
            {"op": "entity.create", "id": a, "name": "Placed"},
            {"op": "entity.create", "id": b, "name": "Elsewhere"},
            {"op": "entity.create", "id": alone, "name": "Unrelated"},
            {
                "op": "trace.create",
                "entity_id": alone,
                "card_id": ids["customer"],
                "mapping_kind": "realizes_concept",
            },
            {"op": "context.create", "id": ctx, "card_id": ids["process"]},
            {
                "op": "concept_relationship.create",
                "name": "relates to",
                "source_entity_id": a,
                "target_entity_id": b,
            },
        ],
    )
    detail = (await client.get(f"{API}/{mid}", headers=h["admin"])).json()
    view = detail["views"][0]
    await client.patch(
        f"{API}/{mid}/views/{view['id']}",
        json={"expected_view_revision": view["view_revision"], "elements": {a: {"x": 0, "y": 0}}},
        headers=h["admin"],
    )
    content = (
        await client.get(f"{API}/{mid}/content?view_id={view['id']}", headers=h["admin"])
    ).json()
    # The canvas gives what the view has not placed a slot, so it needs all of it.
    assert {e["id"] for e in content["entities"]} == {a, b, alone}
    assert [t["entity_id"] for t in content["traces"]] == [alone]
    assert [r["name"] for r in content["concept_relationships"]] == ["relates to"]


# --------------------------------------------------------------------- publish & revisions


async def test_publish_captures_labels_and_the_revision_shows_drift(client, env, db):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    await _ok(
        client,
        h["admin"],
        mid,
        _concept(sid("pub", "c"), ids["customer"])
        + [
            {"op": "context.create", "card_id": ids["process"]},
        ],
    )
    r = await client.post(f"{API}/{mid}/publish", headers=h["admin"])
    assert r.status_code == 201, r.text
    card = await db.get(Card, uuid.UUID(ids["process"]))
    card.name = "Onboard client"
    await db.commit()
    rev = (await client.get(f"{API}/{mid}/revisions/1", headers=h["admin"])).json()
    sem = rev["semantic"]
    assert sem["card_labels"][ids["process"]]["name"] == "Onboard customer"  # captured
    assert sem["context_refs"][0]["card"]["name"] == "Onboard client"  # live
    assert sem["schema_version"] == 3

    # A card deleted since is still named by its captured label, flagged missing.
    await db.execute(delete(Card).where(Card.id == uuid.UUID(ids["process"])))
    await db.commit()
    sem = (await client.get(f"{API}/{mid}/revisions/1", headers=h["admin"])).json()["semantic"]
    assert sem["context_refs"][0]["card_missing"] is True
    assert sem["card_labels"][ids["process"]]["name"] == "Onboard customer"


async def test_a_hidden_card_is_absent_from_a_revision(client, env, db):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    await _ok(client, h["admin"], mid, [{"op": "context.create", "card_id": ids["service"]}])
    assert (await client.post(f"{API}/{mid}/publish", headers=h["admin"])).status_code == 201
    await _hide(db, "GovService")
    text = (await client.get(f"{API}/{mid}/revisions/1", headers=h["member"])).text
    assert ids["service"] not in text and "Issue permit" not in text


# --------------------------------------------------------------------- cross-model links


async def test_links_need_view_access_and_the_right_target(client, env, db):
    h = env["h"]
    concept = (await _model(client, h["admin"]))["id"]
    await _ok(
        client,
        h["admin"],
        concept,
        [{"op": "entity.create", "id": sid("lk", "c"), "name": "Customer"}],
    )
    assert (await client.post(f"{API}/{concept}/publish", headers=h["admin"])).status_code == 201
    logical = (await _model(client, h["member"], kind="logical"))["id"]
    await _ok(
        client,
        h["member"],
        logical,
        [{"op": "entity.create", "id": sid("lk", "l"), "name": "customer"}],
    )

    def link(**extra):
        return {
            "op": "link.create",
            "id": sid("lk", "link"),
            "entity_id": sid("lk", "l"),
            "to_model_id": concept,
            "to_entity_id": sid("lk", "c"),
            "kind": "refines",
            **extra,
        }

    r = await _cmd(client, h["member"], logical, [link(to_entity_id=sid("lk", "nope"))])
    assert r.status_code == 404
    r = await _cmd(client, h["member"], logical, [link(to_revision_number=7)])
    assert r.status_code == 404
    other_logical = (await _model(client, h["admin"], kind="logical"))["id"]
    r = await _cmd(client, h["member"], logical, [link(to_model_id=other_logical)])
    assert r.json()["detail"]["code"] == "DM_LINK_KIND"
    await _ok(client, h["member"], logical, [link(to_revision_number=1)])

    links = (
        await client.get(f"{API}/{concept}/entities/{sid('lk', 'c')}/links", headers=h["viewer"])
    ).json()
    assert links["outgoing"] == []
    assert [(x["kind"], x["entity_name"]) for x in links["incoming"]] == [("refines", "customer")]

    # Restrict the conceptual model: the member no longer sees the link at all.
    r = await client.put(
        f"{API}/{concept}/access", json={"access": "restricted", "shares": []}, headers=h["admin"]
    )
    assert r.status_code == 200
    content = (await client.get(f"{API}/{logical}/content", headers=h["member"])).json()
    assert content["links"] == []
    assert concept not in (await client.get(f"{API}/{logical}/content", headers=h["member"])).text
    out = (
        await client.get(f"{API}/{logical}/entities/{sid('lk', 'l')}/links", headers=h["member"])
    ).json()
    assert out == {"outgoing": [], "incoming": []}
    r = await _cmd(client, h["member"], logical, [{"op": "link.delete", "id": sid("lk", "link")}])
    assert r.status_code == 404
    admin = (await client.get(f"{API}/{logical}/content", headers=h["admin"])).json()
    assert admin["links"][0]["to_model"]["id"] == concept  # non-vacuity


# --------------------------------------------------------------------- export / import


async def test_export_import_round_trip_keeps_groups_and_context(client, env, db):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    g = sid("rt", "g")
    await _ok(
        client,
        h["admin"],
        mid,
        [
            {"op": "group.create", "id": g, "name": "Parties", "domain_card_id": ids["domain"]},
            *_concept(sid("rt", "c"), ids["customer"]),
            {"op": "entity.update", "id": sid("rt", "c"), "group_id": g},
            {"op": "context.create", "id": sid("rt", "ctx"), "card_id": ids["process"]},
        ],
    )
    assert (await client.post(f"{API}/{mid}/publish", headers=h["admin"])).status_code == 201
    bundle = (await client.get(f"{API}/{mid}/export", headers=h["admin"])).json()
    await db.execute(delete(DataModelRevision).where(DataModelRevision.model_id == uuid.UUID(mid)))
    await db.execute(delete(DataModel).where(DataModel.id == uuid.UUID(mid)))
    await db.commit()
    state_cache.clear()
    r = await client.post(f"{API}/import", json={"bundle": bundle}, headers=h["admin"])
    assert r.status_code == 201, r.text
    content = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()
    assert content["groups"][0]["domain_card_id"] == ids["domain"]
    assert content["entities"][0]["group_id"] == g
    assert content["context_refs"][0]["card_id"] == ids["process"]
    assert _hash(content) == bundle["semantic_hash"]


def _hash(content: dict) -> str:
    # The conceptual-1 hash covers context cards and traces by their skeleton
    # (no card ids), so they stay in; display keys are stripped by the service.
    return service.shaped_hash(content, "conceptual")


# --------------------------------------------------------------------- discovery


async def _discover(client, h, mid, cards, **extra):
    return await client.post(
        f"{API}/{mid}/inventory-discovery", json={"card_ids": cards, **extra}, headers=h
    )


def _rows(body):
    return {(r["type"], r["source_id"], r["target_id"]) for r in body["relations"]}


async def test_discovery_returns_eligible_relations_in_effect(client, env, db):
    h, ids, rel = env["h"], env["ids"], env["rel"]
    mid = (await _model(client, h["admin"]))["id"]
    await _ok(
        client,
        h["admin"],
        mid,
        [
            {"op": "context.create", "card_id": ids["service"]},
        ],
    )
    picked = [ids["customer"], ids["supplier"], ids["process"], ids["app"]]
    r = await _discover(client, h["admin"], mid, picked)
    assert r.status_code == 200, r.text
    body = r.json()
    assert [(c["name"], c["role"], c["in_model"]) for c in body["cards"]] == [
        ("Customer", "concept", False),
        ("Supplier", "concept", False),
        ("Onboard customer", "context", False),
        ("CRM", "context", False),
    ]
    assert _rows(body) == {
        ("relProcessToDataObj", ids["process"], ids["customer"]),
        # Two relation types on one pair, opposite directions: two rows, each its own way.
        ("relAppToDataObj", ids["app"], ids["customer"]),
        ("relNora2DataObjectApplication", ids["customer"], ids["app"]),
        # Reaches the GovService card already in the model.
        ("relGovServiceToDO", ids["service"], ids["customer"]),
    }
    # Not eligible (successor), ended yesterday, starts tomorrow: none of them.
    for name in ("succ", "ended", "planned"):
        assert rel[name] not in r.text
    by_type = {x["type"]: x for x in body["relations"]}
    assert by_type["relGovServiceToDO"]["kind"] == "concept-context"
    assert by_type["relAppToDataObj"]["label"] == "relAppToDataObj label"
    assert body["truncated"] is False

    only_concepts = await _discover(client, h["admin"], mid, picked, include_context=False)
    assert only_concepts.json()["relations"] == []


async def test_discovery_hides_what_the_reader_cannot_see(client, env, db):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    await _ok(client, h["admin"], mid, [{"op": "context.create", "card_id": ids["service"]}])
    await _hide(db, "GovService")
    r = await _discover(client, h["member"], mid, [ids["customer"]])
    assert r.status_code == 200
    assert ids["service"] not in r.text and "Issue permit" not in r.text
    r = await _discover(client, h["member"], mid, [ids["service"]])
    assert r.status_code == 404  # a picked hidden card is a missing card


async def test_discovery_marks_what_is_already_in_the_model(client, env):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    await _ok(
        client,
        h["admin"],
        mid,
        _concept(sid("dz", "c"), ids["customer"])
        + [
            {"op": "context.create", "id": sid("dz", "ctx"), "card_id": ids["process"]},
        ],
    )
    r = (await _discover(client, h["admin"], mid, [ids["customer"], ids["process"]])).json()
    assert [c["in_model"] for c in r["cards"]] == [True, True]
    (row,) = r["relations"]
    assert row["already_in_model"] is False
    # Accepting it persists it in the model (G1-1); the server stamps provenance.
    ends = {
        ids["process"]: {"context_id": sid("dz", "ctx")},
        ids["customer"]: {"entity_id": sid("dz", "c")},
    }
    source, target = ends[row["source_id"]], ends[row["target_id"]]
    await _ok(
        client,
        h["admin"],
        mid,
        [
            {
                "op": "concept_relationship.create",
                **{f"source_{k}": v for k, v in source.items()},
                **{f"target_{k}": v for k, v in target.items()},
                "inventory": {
                    "type": row["type"],
                    "source_id": row["source_id"],
                    "target_id": row["target_id"],
                },
            },
        ],
    )
    r = (await _discover(client, h["admin"], mid, [ids["customer"]])).json()
    assert r["relations"][0]["already_in_model"] is True


@pytest.mark.parametrize(
    ("who", "card", "kind", "status"),
    [
        ("viewer", "customer", "conceptual", 403),
        ("admin", "archived", "conceptual", 404),
        ("admin", "secret", "conceptual", 422),
        ("admin", "org", "conceptual", 422),
        ("admin", "customer", "logical", 422),
    ],
)
async def test_discovery_refusals(client, env, who, card, kind, status):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"], kind=kind))["id"]
    r = await _discover(client, h[who], mid, [ids[card]])
    assert r.status_code == status, r.text


async def test_discovery_refuses_an_unknown_card_and_too_many(client, env):
    h = env["h"]
    mid = (await _model(client, h["admin"]))["id"]
    assert (await _discover(client, h["admin"], mid, [str(uuid.uuid4())])).status_code == 404
    many = [str(uuid.uuid4()) for _ in range(51)]
    assert (await _discover(client, h["admin"], mid, many)).status_code == 422


async def test_inventory_comparison_reports_drift_without_mutating_model(client, env, db):
    from app.models.relation import Relation

    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    e, ctx, rel = sid("cmp", "entity"), sid("cmp", "context"), sid("cmp", "rel")
    await _ok(
        client,
        h["admin"],
        mid,
        [
            *_concept(e, ids["customer"]),
            {"op": "context.create", "id": ctx, "card_id": ids["process"]},
            {
                "op": "concept_relationship.create",
                "id": rel,
                "source_context_id": ctx,
                "target_entity_id": e,
                "inventory": {
                    "type": "relProcessToDataObj",
                    "source_id": ids["process"],
                    "target_id": ids["customer"],
                },
            },
        ],
    )
    path = f"{API}/{mid}/inventory-comparison"
    before = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()
    comparison = (await client.get(path, headers=h["admin"])).json()
    assert comparison["matched"] == [{"relationship_id": rel}]
    live = (
        await db.execute(
            select(Relation).where(
                Relation.type == "relProcessToDataObj",
                Relation.source_id == uuid.UUID(ids["process"]),
                Relation.target_id == uuid.UUID(ids["customer"]),
            )
        )
    ).scalar_one()
    live.description = "Changed in inventory"
    await db.commit()
    comparison = (await client.get(path, headers=h["admin"])).json()
    assert comparison["changed"] == [{"relationship_id": rel, "reasons": ["inventory_changed"]}]
    after = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()
    assert before == after
    await _ok(
        client,
        h["admin"],
        mid,
        [{"op": "concept_relationship.update", "id": rel, "accept_inventory": True}],
    )
    assert (await client.get(path, headers=h["admin"])).json()["counts"]["matched"] == 1
    await db.delete(live)
    await db.commit()
    assert (await client.get(path, headers=h["admin"])).json()["missing"] == [
        {"relationship_id": rel, "reason": "deleted"}
    ]
    await _ok(
        client,
        h["admin"],
        mid,
        [{"op": "concept_relationship.update", "id": rel, "detach_inventory": True}],
    )
    assert (await client.get(path, headers=h["admin"])).json()["manual"] == [
        {"relationship_id": rel}
    ]
    # Hidden endpoints disclose neither the relationship nor its count.
    await _hide(db, "BusinessProcess")
    filtered = (await client.get(path, headers=h["member"])).json()
    assert filtered["manual"] == []
    assert rel not in str(filtered)


async def test_comparison_lists_new_relations_and_refuses_wrong_kind_and_access(client, env):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    await _ok(
        client,
        h["admin"],
        mid,
        [
            *_concept(sid("newcmp", "e"), ids["customer"]),
            {"op": "context.create", "id": sid("newcmp", "c"), "card_id": ids["app"]},
        ],
    )
    result = await client.get(f"{API}/{mid}/inventory-comparison", headers=h["viewer"])
    assert result.status_code == 200
    assert {r["type"] for r in result.json()["new"]} == {
        "relAppToDataObj",
        "relNora2DataObjectApplication",
    }
    logical = (await _model(client, h["admin"], kind="logical"))["id"]
    assert (
        await client.get(f"{API}/{logical}/inventory-comparison", headers=h["admin"])
    ).status_code == 422
    assert (await client.get(f"{API}/{mid}/inventory-comparison")).status_code == 401
    await client.put(
        f"{API}/{mid}/access", json={"access": "restricted", "shares": []}, headers=h["admin"]
    )
    assert (
        await client.get(f"{API}/{mid}/inventory-comparison", headers=h["member"])
    ).status_code == 404


async def test_card_archive_impact_names_only_viewable_data_model_dependencies(client, env):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    e, ctx = sid("impact", "e"), sid("impact", "c")
    await _ok(
        client,
        h["admin"],
        mid,
        [
            *_concept(e, ids["customer"]),
            {"op": "context.create", "id": ctx, "card_id": ids["process"]},
            {
                "op": "concept_relationship.create",
                "id": sid("impact", "r"),
                "name": "uses",
                "source_context_id": ctx,
                "target_entity_id": e,
            },
        ],
    )
    response = await client.get(
        f"/api/v1/cards/{ids['process']}/archive-impact", headers=h["admin"]
    )
    assert response.status_code == 200, response.text
    refs = response.json()["data_model_references"]
    assert len(refs) == 1 and refs[0]["id"] == mid
    assert refs[0]["context_cards"] == 1 and refs[0]["relationships"] == 1
    # The query is a warning, not a mutation.
    content = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()
    assert len(content["context_refs"]) == len(content["concept_relationships"]) == 1
    await client.put(
        f"{API}/{mid}/access", json={"access": "restricted", "shares": []}, headers=h["admin"]
    )
    response = await client.get(
        f"/api/v1/cards/{ids['process']}/archive-impact", headers=h["member"]
    )
    assert response.status_code == 200
    assert response.json()["data_model_references"] == []


async def test_published_comparison_reads_snapshot_even_after_draft_detaches(client, env):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    e, ctx, rel = sid("snapcmp", "e"), sid("snapcmp", "c"), sid("snapcmp", "r")
    await _ok(
        client,
        h["admin"],
        mid,
        [
            *_concept(e, ids["customer"]),
            {"op": "context.create", "id": ctx, "card_id": ids["process"]},
            {
                "op": "concept_relationship.create",
                "id": rel,
                "source_context_id": ctx,
                "target_entity_id": e,
                "inventory": {
                    "type": "relProcessToDataObj",
                    "source_id": ids["process"],
                    "target_id": ids["customer"],
                },
            },
        ],
    )
    assert (await client.post(f"{API}/{mid}/publish", headers=h["admin"])).status_code == 201
    snapshot = (await client.get(f"{API}/{mid}/revisions/1", headers=h["admin"])).json()
    await _ok(
        client,
        h["admin"],
        mid,
        [{"op": "concept_relationship.update", "id": rel, "detach_inventory": True}],
    )
    result = (
        await client.get(f"{API}/{mid}/inventory-comparison?revision=1", headers=h["viewer"])
    ).json()
    assert result["basis"] == {"revision": 1}
    assert result["matched"] == [{"relationship_id": rel}]
    assert (await client.get(f"{API}/{mid}/inventory-comparison", headers=h["viewer"])).json()[
        "counts"
    ]["manual"] == 1
    assert (await client.get(f"{API}/{mid}/revisions/1", headers=h["admin"])).json() == snapshot
    assert (
        await client.get(f"{API}/{mid}/inventory-comparison?revision=99", headers=h["admin"])
    ).status_code == 404


async def test_matching_manual_relationship_is_accepted_atomically_and_undo_restores_it(
    client, env
):
    h, ids = env["h"], env["ids"]
    mid = (await _model(client, h["admin"]))["id"]
    e, ctx, old, new = (sid("manualcmp", n) for n in ("e", "ctx", "old", "new"))
    await _ok(
        client,
        h["admin"],
        mid,
        [
            *_concept(e, ids["customer"]),
            {"op": "context.create", "id": ctx, "card_id": ids["process"]},
            {
                "op": "concept_relationship.create",
                "id": old,
                "name": "needs business information",
                "source_context_id": ctx,
                "target_entity_id": e,
                "relation_type": "relProcessToDataObj",
            },
        ],
    )
    comparison = (await client.get(f"{API}/{mid}/inventory-comparison", headers=h["admin"])).json()
    assert comparison["new"][0]["matches_relationship_id"] == old
    accepted = await _ok(
        client,
        h["admin"],
        mid,
        [
            {"op": "concept_relationship.delete", "id": old},
            {
                "op": "concept_relationship.create",
                "id": new,
                "name": "needs business information",
                "source_context_id": ctx,
                "target_entity_id": e,
                "inventory": {
                    "type": "relProcessToDataObj",
                    "source_id": ids["process"],
                    "target_id": ids["customer"],
                },
            },
        ],
    )
    current = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()[
        "concept_relationships"
    ]
    assert len(current) == 1 and current[0]["id"] == new and current[0]["origin"] == "inventory"
    assert current[0]["name"] == "needs business information"
    await _ok(client, h["admin"], mid, accepted["inverse_ops"])
    restored = (await client.get(f"{API}/{mid}/content", headers=h["admin"])).json()[
        "concept_relationships"
    ]
    assert len(restored) == 1 and restored[0]["id"] == old and restored[0]["origin"] == "manual"
