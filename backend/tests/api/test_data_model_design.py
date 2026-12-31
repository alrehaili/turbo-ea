"""Designing a physical model, an observed model's facts, the list's facets,
the outline and the link suggestions, through the routes."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from app.models.data_model import DataModel
from app.services.data_model.fixtures import sid
from tests.api.test_catalog import _scoped
from tests.api.test_catalog import fake as catalog_fake  # noqa: F401 (fixture)
from tests.api.test_data_model_conceptual import (
    API,
    _cmd,
    _concept,
    _hide,
    _model,
    _ok,
    env,  # noqa: F401 (fixture)
)
from tests.services import catalog_fixtures as fx

T, C = sid("dsg", "t"), sid("dsg", "c")
TABLE = [
    {"op": "entity.create", "id": T, "name": "orders"},
    {"op": "attribute.create", "id": C, "entity_id": T, "name": "total", "logical_type": "decimal"},
]


async def _get(client, h, path, status=200):
    r = await client.get(f"{API}{path}", headers=h)
    assert r.status_code == status, r.text
    return r.json()


async def _codes(client, h, mid) -> dict[str, dict]:
    r = await client.post(f"{API}/{mid}/validate", json={}, headers=h)
    assert r.status_code == 200, r.text
    return {f["code"]: f for f in r.json()["findings"]}


# ------------------------------------------------------------------ physical design


async def test_a_physical_design_holds_its_technical_properties(client, env):  # noqa: F811
    h = env["h"]["member"]
    m = await _model(
        client, h, "physical", database_engine=" PostgreSQL ", database_name="services"
    )
    assert (m["database_engine"], m["database_name"]) == ("PostgreSQL", "services")
    await _ok(
        client,
        h,
        m["id"],
        [
            *TABLE,
            {"op": "entity.update", "id": T, "namespace": "sales"},
            {"op": "attribute.update", "id": C, "native_type": "numeric", "precision": 12,
             "scale": 2, "nullable": False},
        ],
    )  # fmt: skip
    content = await _get(client, h, f"/{m['id']}/content")
    assert content["entities"][0]["namespace"] == "sales"
    column = content["attributes"][0]
    assert (column["native_type"], column["nullable"]) == ("numeric", False)
    assert column["physical"] == {"precision": 12, "scale": 2}
    r = await client.patch(f"{API}/{m['id']}", json={"database_engine": ""}, headers=h)
    assert r.status_code == 200 and r.json()["database_engine"] is None


async def test_only_a_physical_model_names_a_database(client, env):  # noqa: F811
    h = env["h"]["member"]
    r = await client.post(
        API, json={"name": "x", "kind": "logical", "database_engine": "PostgreSQL"}, headers=h
    )
    assert r.status_code == 422 and r.json()["detail"]["code"] == "DM_PHYSICAL_ONLY"
    m = await _model(client, h, "logical")
    r = await client.patch(f"{API}/{m['id']}", json={"database_name": "x"}, headers=h)
    assert r.status_code == 422
    physical = await _model(client, h, "physical")
    r = await client.patch(
        f"{API}/{physical['id']}", json={"database_name": "x"}, headers=env["h"]["viewer"]
    )
    assert r.status_code == 403


async def test_the_database_travels_with_an_export(client, env, db):  # noqa: F811
    h = env["h"]["admin"]
    m = await _model(client, h, "physical", database_engine="Oracle", database_name="erp")
    bundle = await _get(client, h, f"/{m['id']}/export")
    row = (
        await db.execute(select(DataModel).where(DataModel.id == uuid.UUID(m["id"])))
    ).scalar_one()
    await db.delete(row)
    await db.commit()
    r = await client.post(f"{API}/import", json={"bundle": bundle}, headers=h)
    assert r.status_code == 201, r.text
    back = await _get(client, h, f"/{m['id']}")
    assert (back["database_engine"], back["database_name"]) == ("Oracle", "erp")


# ---------------------------------------------------------------- an observed model


@pytest.fixture
async def observed_model(client, env, catalog_fake):  # noqa: F811
    h = env["h"]["admin"]
    cid = await _scoped(client, env["users"], catalog_fake)
    source = {
        "connection_id": cid,
        "schema_id": fx.SCHEMA["id"],
        "table_ids": [fx.tid("people"), fx.tid("teams")],
        "closure": "none",
    }
    base = f"{API}/reverse-engineering"
    preview = (await client.post(f"{base}/preview", json=source, headers=h)).json()
    r = await client.post(
        f"{base}/apply",
        json={
            **source,
            "content_hash": preview["content_hash"],
            "name": "Observed",
            "idempotency_key": "observed-design-1",
        },
        headers=h,
    )
    assert r.status_code == 201, r.text
    content = await _get(client, h, f"/{r.json()['id']}/content")
    return r.json(), content


async def test_observed_facts_are_refused_until_it_is_a_design(
    client,
    env,  # noqa: F811
    observed_model,
):
    h = env["h"]["admin"]
    model, content = observed_model
    table = next(e for e in content["entities"] if e["name"] == "people")
    column = next(a for a in content["attributes"] if a["entity_id"] == table["id"])
    rename = [{"op": "entity.update", "id": table["id"], "name": "persons"}]
    retype = [{"op": "attribute.update", "id": column["id"], "native_type": "text"}]
    for ops, about in ((rename, table["id"]), (retype, column["id"])):
        r = await _cmd(client, h, model["id"], ops)
        assert r.status_code == 409
        detail = r.json()["detail"]
        assert (detail["code"], detail["object_ids"]) == ("DM_OBSERVED_LOCKED", [about])
    r = await client.patch(f"{API}/{model['id']}", json={"database_engine": "x"}, headers=h)
    assert r.status_code == 409
    # What a person adds about it, and taking a table out and back, still work.
    await _ok(client, h, model["id"], [
        {"op": "attribute.update", "id": column["id"], "definition": "Key"}])  # fmt: skip
    gone = await _ok(client, h, model["id"], [
        {"op": "entity.delete", "id": table["id"], "cascade": True}])  # fmt: skip
    await _ok(client, h, model["id"], gone["inverse_ops"])
    # Declared a design, it is edited like one.
    r = await client.patch(f"{API}/{model['id']}", json={"architecture_state": "target"}, headers=h)
    assert r.status_code == 200, r.text
    await _ok(client, h, model["id"], rename + retype)


async def test_the_list_says_where_an_observed_model_came_from(
    client,
    env,  # noqa: F811
    observed_model,
):
    model, _content = observed_model
    rows = {m["id"]: m for m in await _get(client, env["h"]["viewer"], "")}
    source = rows[model["id"]]["source"]
    assert (source["service"], source["database"], source["schema"]) == (
        "demo_svc",
        "demo_db",
        "app",
    )
    assert source["connection"] == "Demo catalog" and source["provider"] == "openmetadata"
    assert rows[model["id"]]["element_count"] == 2


# --------------------------------------------------------------- facets and outline


async def test_the_list_names_only_what_the_reader_may_read(client, env, db):  # noqa: F811
    h, ids = env["h"], env["ids"]
    m = await _model(client, h["admin"])
    e, g = sid("dsg", "concept"), sid("dsg", "group")
    await _ok(
        client,
        h["admin"],
        m["id"],
        [
            *_concept(e, ids["customer"]),
            {"op": "group.create", "id": g, "name": "Parties", "domain_card_id": ids["domain"]},
            {"op": "context.create", "card_id": ids["app"], "role": "context"},
        ],
    )

    async def row(who):
        return next(x for x in await _get(client, h[who], "") if x["id"] == m["id"])

    seen = await row("member")
    assert [a["name"] for a in seen["applications"]] == ["CRM"]
    assert [d["name"] for d in seen["domains"]] == ["Party domain"]
    assert set(seen["owner"]) == {"id", "display_name"}
    assert seen["source"] is None and seen["element_count"] == 1
    await _hide(db, "Application")
    assert (await row("member"))["applications"] == []
    assert [a["name"] for a in (await row("admin"))["applications"]] == ["CRM"]


async def test_the_outline_lists_elements_no_view_shows(client, env, db):  # noqa: F811
    h, ids = env["h"], env["ids"]
    m = await _model(client, h["admin"], "logical")
    await _ok(client, h["admin"], m["id"], [
        *TABLE,
        {"op": "trace.create", "entity_id": T, "card_id": ids["customer"],
         "mapping_kind": "realizes_concept"},
    ])  # fmt: skip
    out = await _get(client, h["member"], f"/{m['id']}/outline")
    assert out["revision"] == 1
    assert out["entities"] == [
        {"id": T, "name": "orders", "namespace": None, "group_id": None, "observed": False,
         "boundary": False, "attribute_count": 1, "has_card": True, "has_link": False}
    ]  # fmt: skip
    await _hide(db, "DataObject")
    out = await _get(client, h["member"], f"/{m['id']}/outline")
    assert out["entities"][0]["has_card"] is False


async def _restrict(client, h, mid):
    r = await client.put(
        f"{API}/{mid}/access", json={"access": "restricted", "shares": []}, headers=h
    )
    assert r.status_code == 200, r.text


async def test_a_hidden_model_has_no_outline_and_no_suggestions(client, env):  # noqa: F811
    h = env["h"]
    m = await _model(client, h["admin"], "logical")
    await _restrict(client, h["admin"], m["id"])
    for path in ("outline", "link-suggestions"):
        await _get(client, h["member"], f"/{m['id']}/{path}", 404)


# -------------------------------------------------------------- link suggestions


@pytest.fixture
async def three_levels(client, env):  # noqa: F811
    """One card named by a concept, a logical entity and a table; nothing linked."""
    h = env["h"]["admin"]
    out = {}
    for kind in ("conceptual", "logical", "physical"):
        m = await _model(client, h, kind)
        eid = sid("dsg", kind)
        await _ok(client, h, m["id"], _concept(eid, env["ids"]["customer"]))
        out[kind] = (m["id"], eid)
    return out


async def _suggested(client, h, mid) -> list[tuple]:
    body = await _get(client, h, f"/{mid}/link-suggestions")
    assert body["truncated"] is False
    return [
        (s["entity_id"], s["kind"], s["to_model"]["id"], s["to_entity_id"], s["cards"][0]["name"])
        for s in body["suggestions"]
    ]


async def test_a_shared_card_suggests_a_link_until_it_is_made(client, env, three_levels):  # noqa: F811
    h = env["h"]["admin"]
    concept, entity, table = (three_levels[k] for k in ("conceptual", "logical", "physical"))
    assert await _suggested(client, h, concept[0]) == []
    assert await _suggested(client, h, entity[0]) == [
        (entity[1], "refines", concept[0], concept[1], "Customer")
    ]
    # Through the logical entity, never straight to the concept beside it.
    assert await _suggested(client, h, table[0]) == [
        (table[1], "implements", entity[0], entity[1], "Customer")
    ]
    link = {"op": "link.create", "entity_id": table[1], "to_model_id": entity[0],
            "to_entity_id": entity[1], "kind": "implements"}  # fmt: skip
    await _ok(client, h, table[0], [link])
    assert await _suggested(client, h, table[0]) == []
    rows = {m["id"]: m for m in await _get(client, h, "")}
    assert rows[table[0]]["linked_model_ids"] == [entity[0]]
    assert rows[entity[0]]["linked_model_ids"] == [table[0]]


async def test_a_second_mapping_is_told_apart_from_a_missing_one(
    client,
    env,  # noqa: F811
    three_levels,
):
    h = env["h"]
    concept, entity = three_levels["conceptual"], three_levels["logical"]

    async def suggestions(who="admin"):
        return (await _get(client, h[who], f"/{entity[0]}/link-suggestions"))["suggestions"]

    (first,) = await suggestions()
    assert (first["additional"], first["existing"]) == (False, [])
    link = {"op": "link.create", "entity_id": entity[1], "to_model_id": concept[0],
            "to_entity_id": concept[1], "kind": "refines"}  # fmt: skip
    await _ok(client, h["admin"], entity[0], [link])
    assert await suggestions() == []

    # Another conceptual model names the same card: possible, but nothing is missing.
    other = await _model(client, h["admin"])
    await _ok(client, h["admin"], other["id"], _concept(sid("dsg", "c3"), env["ids"]["customer"]))
    (second,) = await suggestions()
    assert second["to_model"]["id"] == other["id"]
    assert second["additional"] is True
    assert [(x["model"]["id"], x["entity_id"]) for x in second["existing"]] == [concept]

    # A link to a model the reader may not open is neither named nor counted.
    await _restrict(client, h["admin"], concept[0])
    (seen,) = await suggestions("member")
    assert (seen["additional"], seen["existing"]) == (False, [])


async def test_the_same_link_is_refused_twice(client, env, three_levels):  # noqa: F811
    h = env["h"]["admin"]
    concept, entity = three_levels["conceptual"], three_levels["logical"]
    link = {"op": "link.create", "entity_id": entity[1], "to_model_id": concept[0],
            "to_entity_id": concept[1], "kind": "refines"}  # fmt: skip
    trace = {"op": "trace.create", "entity_id": entity[1], "card_id": env["ids"]["customer"],
             "mapping_kind": "realizes_concept"}  # fmt: skip
    await _ok(client, h, entity[0], [link])
    for op, code in ((link, "DM_LINK_DUPLICATE"), (trace, "DM_TRACE_DUPLICATE")):
        r = await _cmd(client, h, entity[0], [op])
        assert r.status_code == 422, r.text
        assert code in r.text


async def test_a_table_is_offered_the_concept_where_no_logical_entity_is(client, env):  # noqa: F811
    h = env["h"]["admin"]
    concept, table = await _model(client, h), await _model(client, h, "physical")
    for m, name in ((concept, "c2"), (table, "t2")):
        await _ok(client, h, m["id"], _concept(sid("dsg", name), env["ids"]["supplier"]))
    assert [s[1:3] for s in await _suggested(client, h, table["id"])] == [
        ("implements", concept["id"])
    ]


async def test_a_suggestion_never_names_what_is_hidden(client, env, db, three_levels):  # noqa: F811
    h = env["h"]
    entity, concept = three_levels["logical"][0], three_levels["conceptual"][0]
    assert len(await _suggested(client, h["member"], entity)) == 1
    await _restrict(client, h["admin"], concept)
    assert await _suggested(client, h["member"], entity) == []
    assert len(await _suggested(client, h["admin"], entity)) == 1
    await _hide(db, "DataObject")
    assert await _suggested(client, h["member"], three_levels["physical"][0]) == []


# ------------------------------------------------------------------------ findings


async def test_a_check_names_what_each_finding_is_about(client, env, db):  # noqa: F811
    h = env["h"]
    m = await _model(client, h["admin"], "physical")
    await _ok(client, h["admin"], m["id"], TABLE)
    found = await _codes(client, h["admin"], m["id"])
    assert found["DM_TABLE_KEY_MISSING"]["severity"] == "info"
    assert found["DM_NATIVE_TYPE_MISSING"]["objects"] == [
        {"id": C, "kind": "attribute", "name": "total", "entity_id": T, "entity_name": "orders"}
    ]


async def test_a_check_compares_a_concept_with_its_card(client, env, db):  # noqa: F811
    h, ids = env["h"], env["ids"]
    m = await _model(client, h["admin"])
    await _ok(client, h["admin"], m["id"], [
        *_concept(sid("dsg", "a"), ids["archived"]),
        *_concept(sid("dsg", "b"), ids["customer"]),
    ])  # fmt: skip
    found = await _codes(client, h["member"], m["id"])
    assert found["DM_CARD_ARCHIVED"]["objects"][0]["entity_id"] == sid("dsg", "a")
    assert found["DM_CARD_NAME_DIFFERS"]["objects"][0]["entity_id"] == sid("dsg", "b")
    await _hide(db, "DataObject")
    found = await _codes(client, h["member"], m["id"])
    assert not {"DM_CARD_ARCHIVED", "DM_CARD_NAME_DIFFERS"} & found.keys()
