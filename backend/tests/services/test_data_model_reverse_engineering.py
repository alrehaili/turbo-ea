"""Catalog projection -> physical draft model (NDMO Package C), no database.

Built from the same projection the explorer draws, so what the draft says is
what the diagram showed: unknowns stay unknown, nothing is invented.
"""

from __future__ import annotations

import copy
import math
import uuid

from app.services.data_model import reverse_engineering as re_
from app.services.data_model import semantic as sm
from tests.services.test_catalog_adapter_projection import _project

MODEL = uuid.UUID("12345678-1234-4123-8123-123456789abc")


def _build(names, closure="none"):
    graph = _project(names, closure=closure)
    state, report = re_.build_state(graph, MODEL)
    return graph, state, report


def _entity(state, name):
    return next(e for e in state.entities.values() if e.name == name)


def _attr(state, table, name):
    eid = _entity(state, table).id
    return next(a for a in state.attributes.values() if a.entity_id == eid and a.name == name)


def _rel(state, child_column):
    return next(
        r
        for r in state.relationships.values()
        if r.name.endswith(f"_{child_column}_fkey") and r.name.startswith("reviews_")
    )


def test_tables_become_entities_with_their_schema_and_source():
    graph, state, report = _build(["reviews"])
    reviews = _entity(state, "reviews")
    assert reviews.namespace == "demo_svc.demo_db.app"
    assert reviews.source_ref["fqn"] == "demo_svc.demo_db.app.reviews"
    assert reviews.source_ref["role"] == "selected"
    assert "boundary" not in reviews.source_ref
    people = _entity(state, "people")
    assert people.source_ref["boundary"] is True and people.source_ref["role"] == "boundary"
    assert report["tables"] == 4
    assert (report["selected"], report["boundary"], report["closure"]) == (1, 3, 0)
    assert report["columns"] == 14  # boundary stubs are not counted
    assert report["relationships"] == 9


def test_ids_are_stable_per_model_and_differ_between_models():
    graph = _project(["reviews"])
    a, _ = re_.build_state(graph, MODEL)
    b, _ = re_.build_state(copy.deepcopy(graph), MODEL)
    c, _ = re_.build_state(graph, uuid.uuid4())
    assert sm.canonical(a) == sm.canonical(b)
    assert set(a.entities).isdisjoint(c.entities)
    table_id = next(t["id"] for t in graph["tables"] if t["name"] == "reviews")
    assert _entity(a, "reviews").id == re_.derived_id(MODEL, "table", table_id)


def test_columns_keep_order_native_type_and_unknown_nullability():
    _, state, report = _build(["reviews"])
    eid = _entity(state, "reviews").id
    attrs = sorted(
        (a for a in state.attributes.values() if a.entity_id == eid), key=lambda a: a.ordinal
    )
    assert [a.ordinal for a in attrs] == list(range(14))
    assert attrs[0].name == "id" and attrs[1].name == "title"
    title = _attr(state, "reviews", "title")
    assert (title.native_type, title.logical_type) == ("character varying(200)", "text")
    assert (title.nullable, title.nullable_known) == (False, True)
    assert title.physical["length"] == 200
    score = _attr(state, "reviews", "score")
    assert (score.nullable, score.nullable_known) == (True, True)
    assert (score.physical["precision"], score.physical["scale"]) == (5, 2)
    team = _attr(state, "reviews", "team_id")  # UNIQUE: the source does not say
    assert (team.nullable, team.nullable_known) == (True, False)
    payload = _attr(state, "reviews", "payload")
    assert (payload.native_type, payload.logical_type) == ("jsonb", sm.UNMAPPED_TYPE)
    assert report["nullability_unknown"] == 2
    assert report["types_unmapped"] == 1


def test_an_unmapped_native_type_keeps_its_text():
    _, state, _ = _build(["projects"])
    geo = _attr(state, "projects", "geo")
    assert geo.native_type == "geography(Point,4326)"
    assert geo.logical_type == sm.UNMAPPED_TYPE


def test_a_missing_native_type_is_a_visible_placeholder():
    graph = _project(["projects"])
    col = next(c for c in graph["tables"][0]["columns"] if c["name"] == "geo")
    col["native_type"] = col["data_type"] = None
    state, _ = re_.build_state(graph, MODEL)
    geo = _attr(state, "projects", "geo")
    assert geo.native_type == re_.NATIVE_TYPE_NOT_REPORTED
    assert geo.physical["native_type_reported"] is False
    vault = _attr(state, "projects", "vault_id")
    assert "native_type_reported" not in vault.physical


def test_keys_carry_kind_order_flag_and_a_generated_name():
    _, state, report = _build(["order_lines", "orders"])
    orders = _entity(state, "orders")
    (pk,) = [k for k in state.keys.values() if k.entity_id == orders.id]
    assert pk.kind == "primary" and pk.name == "orders_pkey"
    assert pk.order_verified is False
    assert pk.source_ref == {"name_generated": True}
    assert [state.attributes[m].name for m in pk.members] == ["number", "region"]
    assert report["primary_keys"] == 2
    assert report["key_order_unverified"] >= 1
    _, rstate, rreport = _build(["reviews"])
    alternates = [k for k in rstate.keys.values() if k.kind == "alternate"]
    assert {k.name for k in alternates} >= {"reviews_ref_code_key", "reviews_team_id_key"}
    assert rreport["alternate_keys"] == len(
        [k for k in alternates if k.entity_id == _entity(rstate, "reviews").id]
    )


def test_a_composite_fk_follows_the_parent_key_order_pair_by_pair():
    _, state, _ = _build(["order_lines", "orders"])
    (rel,) = state.relationships.values()
    key = state.keys[rel.referenced_key_id]
    names = [
        (state.attributes[p.child_attribute_id].name, state.attributes[p.parent_attribute_id].name)
        for p in rel.fk
    ]
    # The key lists (number, region); every child column stays with its own parent.
    assert names == [("number", "number"), ("region", "region")]
    assert tuple(p.parent_attribute_id for p in rel.fk) == key.members
    assert not sm.blocking(sm.validate(state, for_publish=True))


def test_optionality_is_kept_or_marked_unknown_never_guessed():
    _, state, report = _build(["reviews"])
    created = _rel(state, "created_by")
    assert (created.parent_min, created.parent_min_known) == (1, True)
    owner = _rel(state, "owner_id")
    assert (owner.parent_min, owner.parent_min_known) == (0, True)
    team = _rel(state, "team_id")
    assert team.parent_min_known is False
    assert team.child_max == 1 and created.child_max is None
    assert team.source_ref["relationship_type"] == "ONE_TO_ONE"
    assert report["optionality_unknown"] == 1


def test_a_self_reference_and_parallel_fks_all_map():
    _, state, _ = _build(["reviews"])
    reviews = _entity(state, "reviews")
    parent = _rel(state, "parent_review_id")
    assert parent.parent_entity_id == parent.child_entity_id == reviews.id
    to_people = [
        r for r in state.relationships.values() if r.parent_entity_id == _entity(state, "people").id
    ]
    assert len(to_people) == 6
    assert len({r.name for r in to_people}) == 6
    assert all(r.referenced_key_id for r in to_people)


def test_an_fk_without_a_reported_parent_key_keeps_its_columns_and_no_mapping():
    graph = _project(["order_lines", "orders"])
    orders = next(t for t in graph["tables"] if t["name"] == "orders")
    orders["keys"] = []
    state, report = re_.build_state(graph, MODEL)
    (rel,) = state.relationships.values()
    assert rel.referenced_key_id is None and rel.fk == ()
    assert rel.source_ref["child_columns"] == ["region", "number"]
    assert rel.source_ref["parent_columns"] == ["region", "number"]
    assert rel.source_ref["parent_key_reported"] is False
    assert report["relationships_without_key"] == 1
    assert not sm.blocking(sm.validate(state))


def test_a_key_or_fk_naming_a_column_that_is_not_there_is_left_out():
    graph = _project(["order_lines", "orders"])
    orders = next(t for t in graph["tables"] if t["name"] == "orders")
    orders["keys"][0]["column_ids"].append("not-a-column")
    lines = next(t for t in graph["tables"] if t["name"] == "order_lines")
    lines["keys"].append({"id": "x", "kind": "check", "column_ids": [], "order_verified": True})
    state, _ = re_.build_state(graph, MODEL)
    assert not any(k.entity_id == _entity(state, "orders").id for k in state.keys.values())
    assert len([k for k in state.keys.values()]) == 1  # order_lines' own PK only
    (rel,) = state.relationships.values()
    assert rel.referenced_key_id is None
    assert not sm.blocking(sm.validate(state))


def test_closure_parents_are_full_tables():
    _, state, report = _build(["reviews"], closure="parents")
    people = _entity(state, "people")
    assert people.source_ref["role"] == "closure"
    cols = [a for a in state.attributes.values() if a.entity_id == people.id]
    assert len(cols) == 3
    assert report["closure"] == 3 and report["boundary"] == 0


def test_every_fixture_selection_is_a_valid_model():
    for names, closure in (
        (["reviews"], "none"),
        (["reviews"], "parents"),
        (["projects"], "none"),
        (["order_lines", "orders"], "none"),
        (["people", "projects", "reviews", "teams", "orders", "order_lines"], "none"),
    ):
        _, state, _ = _build(names, closure)
        assert not sm.blocking(sm.validate(state)), names


def test_the_preview_reports_counts_and_findings_without_blocking():
    graph = _project(["reviews"])
    out = re_.preview(graph)
    assert out["content_hash"] == graph["content_hash"]
    assert out["counts"]["tables"] == 4
    assert out["blocking"] == []
    codes = {f["code"] for f in out["advisories"]}
    assert {"DM_NULLABILITY_UNKNOWN", "DM_OPTIONALITY_UNKNOWN", "DM_TYPE_UNMAPPED"} <= codes
    assert len(out["advisories"]) == len(
        {(f["code"], tuple(f["object_ids"])) for f in out["advisories"]}
    )
    assert {f["code"] for f in out["source_findings"]} >= {"SRC_NULLABILITY_UNKNOWN"}
    assert "check_constraints" in out["unsupported"]


def test_the_preview_names_what_would_block():
    graph = _project(["reviews"])
    graph["tables"][0]["name"] = ""
    assert {f["code"] for f in re_.preview(graph)["blocking"]} == {"DM_NAME_INVALID"}


def test_the_snapshot_carries_no_link_to_the_catalog_server():
    graph = _project(["reviews"])
    graph.update(upstream={"calls": 3}, limits={"max_tables": 50}, source_link="https://x")
    snap = re_.snapshot_of(graph)
    assert "catalog.example" not in repr(snap)
    assert "upstream" not in snap and "limits" not in snap and "source_link" not in snap
    assert snap["content_hash"] == graph["content_hash"]
    assert len(snap["tables"]) == len(graph["tables"])
    assert "catalog.example" in repr(graph)  # the caller's graph is left as it was


def test_layout_uses_the_explorer_positions_and_a_grid_otherwise():
    graph = _project(["reviews"])
    first, second = graph["tables"][0]["id"], graph["tables"][1]["id"]
    out = re_.layout_elements(
        MODEL,
        graph,
        {first: {"x": 10, "y": -5.5}, second: {"x": math.inf, "y": 1}, "other": {"x": 1}},
    )
    assert list(out) == [re_.derived_id(MODEL, "table", t["id"]) for t in graph["tables"]]
    assert out[re_.derived_id(MODEL, "table", first)] == {"x": 10.0, "y": -5.5, "collapsed": False}
    assert out[re_.derived_id(MODEL, "table", second)] == {
        "x": 320.0,
        "y": 0.0,
        "collapsed": False,
    }
    grid = re_.layout_elements(MODEL, graph, None)
    ids = list(grid)
    assert grid[ids[0]]["x"] == 0.0 and grid[ids[3]] == {"x": 960.0, "y": 0.0, "collapsed": False}
    many = {"tables": [{"id": str(i)} for i in range(re_.GRID_COLUMNS + 1)]}
    last = re_.layout_elements(MODEL, many, {"8": {"x": True, "y": 2}})
    assert last[re_.derived_id(MODEL, "table", "8")] == {"x": 0.0, "y": 420.0, "collapsed": False}
