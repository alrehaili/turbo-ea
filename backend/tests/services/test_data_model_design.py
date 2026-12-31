"""Designing a physical model by hand, and what a model still leaves open."""

from __future__ import annotations

import pytest

from app.services.data_model import audit as dm_audit
from app.services.data_model import semantic as sm
from app.services.data_model.fixtures import sid
from app.services.data_model.overview import source_of

T, C, L = sid("design", "t"), sid("design", "c"), sid("design", "l")


def _state(kind="physical", **column) -> sm.ModelState:
    state, _ = sm.apply_ops(
        sm.ModelState(kind=kind),
        [
            {"op": "entity.create", "id": T, "name": "orders"},
            {"op": "attribute.create", "id": C, "entity_id": T, "name": "total",
             "logical_type": "decimal", **column},
        ],
    )  # fmt: skip
    return state


def _update(state, **fields):
    return sm.apply_ops(state, [{"op": "attribute.update", "id": C, **fields}])[0].attributes[C]


def test_a_table_takes_a_schema_and_gives_it_up():
    state, _ = sm.apply_ops(_state(), [{"op": "entity.update", "id": T, "namespace": " sales "}])
    assert state.entities[T].namespace == "sales"
    state, _ = sm.apply_ops(state, [{"op": "entity.update", "id": T, "name": "o"}])
    assert state.entities[T].namespace == "sales"
    state, _ = sm.apply_ops(state, [{"op": "entity.update", "id": T, "namespace": "  "}])
    assert state.entities[T].namespace is None


def test_a_column_takes_its_native_type_and_size():
    attr = _update(_state(), native_type=" numeric ", precision=12, scale=0)
    assert (attr.native_type, attr.physical) == ("numeric", {"precision": 12, "scale": 0})
    created = _state(native_type="varchar", length=1).attributes[C]
    assert (created.native_type, created.physical) == ("varchar", {"length": 1})


def test_clearing_a_size_leaves_what_the_source_reported():
    state = _state(physical={"nullable_basis": "source", "length": 40})
    assert _update(state, length=None).physical == {"nullable_basis": "source"}
    assert _update(_state(length=5), length=None).physical is None


def test_a_new_native_type_drops_the_sources_name_for_it():
    state = _state(
        native_type="NOT REPORTED", physical={"native_type_reported": False, "data_type": "X"}
    )
    assert _update(state, native_type="text").physical is None
    assert _update(state, native_type="NOT REPORTED").physical == {
        "native_type_reported": False,
        "data_type": "X",
    }


@pytest.mark.parametrize(
    "fields",
    [
        {"length": 0},
        {"length": 2_147_483_648},
        {"precision": 0},
        {"precision": 1001},
        {"scale": -1},
        {"scale": 1001},
        {"length": "12"},
        {"length": True},
        {"native_type": "x" * 201},
    ],
)
def test_a_value_out_of_range_is_refused(fields):
    with pytest.raises(sm.CommandError) as exc:
        _update(_state(), **fields)
    assert exc.value.findings[0].code == "DM_VALUE_INVALID"


def test_the_limits_themselves_are_accepted():
    state = _state()
    assert _update(state, length=2_147_483_647, precision=1000, scale=1000).physical == {
        "length": 2_147_483_647,
        "precision": 1000,
        "scale": 1000,
    }
    assert _update(state, native_type="x" * 200).native_type == "x" * 200


@pytest.mark.parametrize(
    "op",
    [
        {"op": "entity.update", "id": T, "namespace": "s"},
        {"op": "attribute.update", "id": C, "length": 4},
    ],
)
def test_a_logical_model_has_no_technical_properties(op):
    with pytest.raises(sm.CommandError) as exc:
        sm.apply_ops(_state("logical"), [op])
    assert exc.value.findings[0].code == "DM_PHYSICAL_ONLY"


def test_undo_restores_the_size_and_the_schema():
    before = _state(length=5)
    after, _ = sm.apply_ops(
        before,
        [
            {"op": "attribute.update", "id": C, "length": 9, "native_type": "char"},
            {"op": "entity.update", "id": T, "namespace": "s"},
        ],
    )
    back, _ = sm.apply_ops(after, sm.inverse_ops(before, after))
    assert back == before


def test_the_log_names_each_technical_change():
    before = _state(length=5)
    after, _ = sm.apply_ops(
        before,
        [
            {"op": "attribute.update", "id": C, "length": 9, "native_type": "char"},
            {"op": "entity.update", "id": T, "namespace": "s"},
        ],
    )
    items = dm_audit.command_items(before, after, sm.diff(before, after))
    assert {(i["property"], i.get("old"), i["new"]) for i in items} == {
        ("namespace", None, "s"),
        ("native_type", None, "char"),
        ("length", 5, 9),
    }


def _open(state) -> dict[str, tuple[str, ...]]:
    findings = sm.design_advisories(state)
    assert {f.severity for f in findings} <= {"info"}
    return {f.code: f.object_ids for f in findings}


def test_what_a_physical_model_leaves_open():
    state = _state()
    assert _open(state) == {"DM_TABLE_UNIMPLEMENTED": (T,), "DM_TABLE_KEY_MISSING": (T,)}
    done, _ = sm.apply_ops(
        state,
        [
            {"op": "key.set", "entity_id": T, "kind": "primary", "name": "pk", "members": [C]},
            {"op": "link.create", "entity_id": T, "to_model_id": L, "to_entity_id": L,
             "kind": "implements"},
        ],
    )  # fmt: skip
    assert _open(done) == {}


def test_a_table_the_source_only_referred_to_is_not_asked_for_more():
    state = sm.ModelState(kind="physical")
    state.entities[T] = sm.Entity(T, "stub", source_ref={"boundary": True})
    assert _open(state) == {}


def test_what_a_logical_model_leaves_open():
    state = _state("logical")
    assert _open(state) == {"DM_ENTITY_UNREFINED": (T,), "DM_ENTITY_UNTRACED": (T,)}
    traced, _ = sm.apply_ops(
        state,
        [{"op": "trace.create", "entity_id": T, "card_id": L, "mapping_kind": "realizes_concept"}],
    )
    assert _open(traced) == {"DM_ENTITY_UNREFINED": (T,)}


def test_a_conceptual_model_has_its_own_advisories():
    state = sm.ModelState(kind="conceptual", entities={T: sm.Entity(T, "Order")})
    assert _open(state) == {}


@pytest.mark.parametrize(
    ("scope", "expected"),
    [
        ({"schema": {"fqn": "svc.db.app"}}, ("svc", "db", "app")),
        ({"schema": {"fqn": "db.app"}}, (None, "db", "app")),
        ({"schema": {"fqn": "app"}}, (None, None, "app")),
        ({"schema": None}, (None, None, None)),
        (None, (None, None, None)),
    ],
)
def test_source_reads_the_schema_name(scope, expected):
    got = source_of("openmetadata", "Catalog", scope, None)
    assert (got["service"], got["database"], got["schema"]) == expected
    assert (got["provider"], got["connection"], got["fetched_at"]) == (
        "openmetadata",
        "Catalog",
        None,
    )
