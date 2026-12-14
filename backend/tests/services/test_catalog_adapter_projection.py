"""OpenMetadata adapter and graph projection: pure, on sanitized fixtures."""

from __future__ import annotations

import copy

import pytest

from app.services.catalog import fqn as fqns
from app.services.catalog import projection
from app.services.catalog.errors import CatalogError
from app.services.catalog.openmetadata.adapter import MalformedTableError, adapt_table
from tests.services import catalog_fixtures as fx

CONN = "99999999-9999-4999-8999-999999999999"


def _index(raws=None):
    tables = [adapt_table(r) for r in (raws or fx.app_tables())]
    return {t.fqn: t for t in tables}


def _project(names, closure="none", max_tables=50, raws=None):
    index = _index(raws)
    selected = [index[f"{fx.APP}.{n}"] for n in names]
    return projection.project(
        connection_id=CONN,
        selected=selected,
        index=index,
        in_scope_fqn=lambda f: fqns.is_within(f, fx.SCHEMA["fqn"]),
        closure=closure,
        limits=projection.Limits(max_tables=max_tables),
        source_link=lambda t: f"https://catalog.example/table/{t.fqn}",
    )


# ---------------------------------------------------------------- FQN


def test_fqn_split_honours_quotes():
    assert fqns.split('svc."a.b".schema.t') == ["svc", "a.b", "schema", "t"]
    assert fqns.parent('svc."a.b".schema.t') == 'svc."a.b".schema'
    assert fqns.is_within('svc."a.b".schema.t', 'svc."a.b".schema')
    # A quoted dot never moves a table into a look-alike schema.
    assert not fqns.is_within('svc."a.b".schema.t', "svc.a")
    assert not fqns.is_within("svc.a.schema2.t", "svc.a.schema")


@pytest.mark.parametrize("bad", ["", ".a", "a..b", 'a."b', "a.", None])
def test_fqn_split_rejects_malformed(bad):
    with pytest.raises(ValueError):
        fqns.split(bad)


# ---------------------------------------------------------------- adapter


def test_nullability_rules():
    t = adapt_table(fx.reviews())
    by = {c.name: c for c in t.columns}
    assert (by["id"].nullable, by["id"].nullable_basis) == (False, "source")
    assert (by["title"].nullable, by["title"].nullable_basis) == (False, "source")
    assert (by["score"].nullable, by["score"].nullable_basis) == (True, "source")
    # UNIQUE says nothing about nulls: unknown, never guessed.
    assert (by["ref_code"].nullable, by["ref_code"].nullable_basis) == (None, "unknown")


def test_composite_pk_member_is_not_null_by_pk_rule():
    t = adapt_table(fx.orders())
    by = {c.name: c for c in t.columns}
    assert (by["region"].nullable, by["region"].nullable_basis) == (False, "pk_rule")
    assert t.keys[0].kind == "primary"
    assert t.keys[0].columns == ("number", "region")
    assert t.keys[0].order_verified is False


def test_ordinal_from_array_when_source_has_none():
    t = adapt_table(fx.people())
    assert [(c.name, c.ordinal, c.ordinal_basis) for c in t.columns] == [
        ("id", 1, "array_order"),
        ("email", 2, "array_order"),
        ("team_id", 3, "array_order"),
    ]
    assert t.constraints_reported is False


def test_length_only_for_character_types_and_native_type_verbatim():
    by = {c.name: c for c in adapt_table(fx.reviews()).columns}
    assert by["id"].length is None  # bigint dataLength=1 is ignored
    assert by["title"].length == 200
    assert by["title"].native_type == "character varying(200)"
    assert (by["score"].precision, by["score"].scale) == (5, 2)


def test_foreign_keys_map_by_index_and_keep_relationship_hint():
    t = adapt_table(fx.order_lines())
    (fk,) = t.foreign_keys
    assert fk.child_columns == ("region", "number")
    assert fk.parent_columns == ("region", "number")
    assert fk.parent_fqn == f"{fx.APP}.orders"
    assert len(adapt_table(fx.reviews()).foreign_keys) == 9


def test_fk_with_mismatched_arrays_is_a_finding_not_a_guess():
    raw = fx.reviews()
    raw["tableConstraints"][0]["referredColumns"].append(f"{fx.APP}.people.email")
    t = adapt_table(raw)
    assert len(t.foreign_keys) == 8
    assert [f.code for f in t.findings] == ["SRC_FK_AMBIGUOUS"]


def test_fk_with_mixed_parents_or_unknown_column_is_dropped():
    raw = fx.order_lines()
    raw["tableConstraints"][1]["referredColumns"] = [
        f"{fx.APP}.orders.region",
        f"{fx.APP}.people.id",
    ]
    assert adapt_table(raw).foreign_keys == ()
    raw = fx.order_lines()
    raw["tableConstraints"][1]["columns"] = ["region", "nope"]
    assert adapt_table(raw).foreign_keys == ()


def test_duplicate_fk_is_reported_once():
    raw = fx.teams()
    raw["tableConstraints"].append(copy.deepcopy(raw["tableConstraints"][0]))
    t = adapt_table(raw)
    assert len(t.foreign_keys) == 1
    assert [f.code for f in t.findings] == ["SRC_FK_DUPLICATE"]


@pytest.mark.parametrize("drop", ["id", "fullyQualifiedName", "name", "columns"])
def test_missing_required_field_is_malformed(drop):
    raw = fx.teams()
    del raw[drop]
    with pytest.raises(MalformedTableError):
        adapt_table(raw)


# ---------------------------------------------------------------- projection


def test_smoke_sample_is_four_nodes_and_nine_distinct_edges():
    g = _project(["reviews"])
    names = sorted(t["name"] for t in g["tables"])
    assert names == ["people", "projects", "reviews", "teams"]
    assert len({t["id"] for t in g["tables"]}) == 4
    rels = g["relationships"]
    assert len(rels) == 9
    assert len({r["id"] for r in rels}) == 9
    mappings = {(tuple(r["child_columns"]), tuple(r["parent_columns"])) for r in rels}
    assert len(mappings) == 9
    by_table = {t["id"]: t["name"] for t in g["tables"]}
    to_people = [r for r in rels if by_table[r["parent_table_id"]] == "people"]
    assert sorted(r["child_columns"][0] for r in to_people) == sorted(fx.PEOPLE_FKS)
    assert {r["parallel_count"] for r in to_people} == {6}
    assert sorted(r["parallel_index"] for r in to_people) == list(range(6))
    (self_edge,) = [r for r in rels if r["self_reference"]]
    assert self_edge["child_columns"] == ["parent_review_id"]
    assert g["counts"] == {
        "selected": 1,
        "closure": 0,
        "boundary": 3,
        "relationships": 9,
        "columns": 14,
    }


def test_boundary_stub_shows_only_referenced_columns():
    g = _project(["reviews"])
    people = next(t for t in g["tables"] if t["name"] == "people")
    assert people["role"] == "boundary"
    assert [c["name"] for c in people["columns"]] == ["id"]
    assert people["column_count"] == 3


def test_endpoint_optionality_is_unknown_when_nullability_is():
    g = _project(["reviews"])
    by_col = {r["child_columns"][0]: r for r in g["relationships"]}
    assert by_col["created_by"]["parent_optionality"] == "mandatory"
    assert by_col["owner_id"]["parent_optionality"] == "optional"
    assert by_col["team_id"]["parent_optionality"] == "unknown"  # UNIQUE: unknown nulls
    assert by_col["team_id"]["child_max"] == "one"
    assert by_col["team_id"]["child_max_basis"] == "source"
    assert by_col["created_by"]["child_max"] == "many"
    codes = {f["code"]: f for f in g["findings"]}
    assert codes["SRC_FK_ENDPOINT_UNKNOWN"]["count"] == 1
    assert codes["SRC_NULLABILITY_UNKNOWN"]["count"] == 2  # ref_code, team_id


def test_closure_adds_parents_and_keeps_out_of_scope_unnamed():
    g = _project(["reviews"], closure="parents")
    roles = {t["name"]: t["role"] for t in g["tables"]}
    assert roles == {
        "reviews": "selected",
        "people": "closure",
        "projects": "closure",
        "teams": "closure",
    }
    projects = next(t for t in g["tables"] if t["name"] == "projects")
    assert projects["foreign_keys_out_of_scope"] == 1
    blob = repr(g)
    assert "secret_ledger" not in blob and "demo_db.vault" not in blob
    assert any(f["code"] == "SRC_FK_OUT_OF_SCOPE" for f in g["findings"])


def test_closure_over_the_cap_is_refused_not_truncated():
    with pytest.raises(CatalogError) as exc:
        _project(["reviews"], closure="parents", max_tables=2)
    assert exc.value.code == "CATALOG_LIMIT_EXCEEDED"


def test_composite_fk_keeps_its_ordered_mapping_and_unverified_order():
    g = _project(["order_lines", "orders"])
    (rel,) = g["relationships"]
    assert rel["child_columns"] == ["region", "number"]
    assert rel["parent_columns"] == ["region", "number"]
    orders = next(t for t in g["tables"] if t["name"] == "orders")
    assert orders["keys"][0]["order_verified"] is False
    assert any(f["code"] == "SRC_KEY_ORDER_UNVERIFIED" for f in g["findings"])


def test_ids_and_hash_are_deterministic_and_ignore_fetch_time():
    a, b = _project(["reviews"]), _project(["reviews"])
    assert a["content_hash"] == b["content_hash"]
    assert [t["id"] for t in a["tables"]] == [t["id"] for t in b["tables"]]


def test_hash_moves_with_the_source_version():
    raws = fx.app_tables()
    base = _project(["reviews"], raws=raws)["content_hash"]
    raws = fx.app_tables()
    raws[2]["version"] = 0.3
    assert _project(["reviews"], raws=raws)["content_hash"] != base


def test_unmapped_type_keeps_its_text():
    g = _project(["projects"])
    geo = next(c for c in g["tables"][0]["columns"] if c["name"] == "geo")
    assert geo["native_type"] == "geography(Point,4326)"
    assert geo["type_mapped"] is False and geo["logical_hint"] is None


def test_unsupported_features_are_listed():
    g = _project(["teams"])
    assert "check_constraints" in g["unsupported"]
    assert "referential_actions" in g["unsupported"]


# ------------------------------------------------- source links: managers only


def test_source_links_are_withheld_from_a_viewer():
    from app.services.catalog.service import withhold_source_links

    graph = {"tables": [{"id": "a", "source_link": "https://om/table/x"}, {"id": "b"}]}
    lineage = {"state": "edges", "source_link": "https://om/table/x"}
    assert withhold_source_links(graph, may_open=False) == {
        "tables": [{"id": "a", "source_link": None}, {"id": "b", "source_link": None}]
    }
    assert withhold_source_links(lineage, may_open=False) == {
        "state": "edges",
        "source_link": None,
    }


def test_source_links_stay_for_a_manager():
    from app.services.catalog.service import withhold_source_links

    graph = {"tables": [{"id": "a", "source_link": "https://om/table/x"}]}
    lineage = {"state": "edges", "source_link": "https://om/table/x"}
    assert withhold_source_links(copy.deepcopy(graph), may_open=True) == graph
    assert withhold_source_links(copy.deepcopy(lineage), may_open=True) == lineage


def test_withholding_leaves_a_body_without_links_alone():
    from app.services.catalog.service import withhold_source_links

    assert withhold_source_links({"state": "unavailable"}, may_open=False) == {
        "state": "unavailable"
    }
