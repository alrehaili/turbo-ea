"""Physical (reverse-engineered) model fields in the pure semantic core.

Package C adds what a catalog reports about a table — native type, whether
nullability and parent optionality are known, key order, the source reference —
without moving the semantic hash of any model written before it.
"""

from __future__ import annotations

from app.services.data_model import fixtures as fx
from app.services.data_model import semantic as sm
from app.services.data_model.fixtures import sid

# Computed by main's semantic.py before these fields existed (22f7f2c04).
LOGICAL_HASH = "af600ea7eb1bd8c1bc8c6b9bf54ee5a009a799f41ea23e04474751b6b0fed9d9"
CONCEPTUAL_HASH = "2ab393f8a1090450638d37b547e4bcd40f6a47ead1c0a01927191fbcc0b5c765"

T, U = sid("phys", "orders"), sid("phys", "users")
T_ID, T_USER, U_ID = sid("phys", "orders.id"), sid("phys", "orders.user_id"), sid("phys", "u.id")
PK_T, PK_U, FK = sid("phys", "pk_orders"), sid("phys", "pk_users"), sid("phys", "fk")


def _build(ops, kind="physical") -> sm.ModelState:
    state, _ = sm.apply_ops(sm.ModelState(kind=kind), ops)
    return state


def _codes(findings) -> set[str]:
    return {f.code for f in findings}


def physical_ops(**over) -> list[dict]:
    """Two tables and a foreign key whose nullability and optionality are unknown."""
    return [
        {"op": "entity.create", "id": U, "name": "users", "namespace": "svc.db.app",
         "source_ref": {"fqn": "svc.db.app.users"}},
        {"op": "entity.create", "id": T, "name": "orders", "namespace": "svc.db.app"},
        {"op": "attribute.create", "id": U_ID, "entity_id": U, "name": "id",
         "logical_type": "integer", "nullable": False, "native_type": "bigint"},
        {"op": "attribute.create", "id": T_ID, "entity_id": T, "name": "id",
         "logical_type": "integer", "nullable": False, "native_type": "bigint"},
        {"op": "attribute.create", "id": T_USER, "entity_id": T, "name": "user_id",
         "logical_type": "integer", "nullable": True, "nullable_known": False,
         "native_type": over.get("child_type", "bigint"),
         "physical": {"ordinal_source": "array"}},
        {"op": "key.set", "id": PK_U, "entity_id": U, "kind": "primary", "name": "pk_users",
         "members": [U_ID]},
        {"op": "key.set", "id": PK_T, "entity_id": T, "kind": "primary", "name": "pk_orders",
         "members": [T_ID]},
        {"op": "relationship.create", "id": FK, "name": "orders_user", "parent_entity_id": U,
         "child_entity_id": T, "parent_min": 1, "parent_max": 1, "child_min": 0,
         "child_max": None, "referenced_key_id": PK_U,
         "fk": [{"child_attribute_id": T_USER, "parent_attribute_id": U_ID}],
         "parent_min_known": False, "source_ref": {"fk_key": "orders(user_id)->users(id)"}},
    ]  # fmt: skip


# ----------------------------------------------------------- hash stability


def test_existing_models_keep_their_hash():
    assert sm.semantic_hash(_build(fx.customer_order_ops(), "logical")) == LOGICAL_HASH
    assert sm.semantic_hash(fx.legacy_conceptual_state()) == CONCEPTUAL_HASH


def test_a_model_without_physical_fields_stays_schema_version_one():
    doc = sm.canonical(_build(fx.customer_order_ops(), "logical"))
    assert doc["schema_version"] == 1
    for collection, defaults in sm.EXTENSION_DEFAULTS.items():
        for row in doc[collection]:
            assert not set(defaults) & set(row), (collection, row)


def test_physical_fields_make_it_version_two_and_round_trip():
    state = _build(physical_ops())
    doc = sm.canonical(state)
    assert doc["schema_version"] == 2
    attrs = {a["id"]: a for a in doc["attributes"]}
    assert attrs[T_USER]["nullable_known"] is False
    assert attrs[T_USER]["native_type"] == "bigint"
    assert attrs[T_USER]["physical"] == {"ordinal_source": "array"}
    rel = doc["relationships"][0]
    assert rel["parent_min_known"] is False
    assert rel["source_ref"] == {"fk_key": "orders(user_id)->users(id)"}
    again = sm.from_canonical(doc)
    assert sm.canonical(again) == doc
    assert sm.semantic_hash(again) == sm.semantic_hash(state)


def test_a_physical_field_changes_the_hash():
    state = _build(physical_ops())
    resolved, _ = sm.apply_ops(state, [{"op": "attribute.update", "id": T_USER, "nullable": True}])
    assert sm.semantic_hash(resolved) != sm.semantic_hash(state)


# ----------------------------------------------- resolving what was unknown


def test_setting_nullable_resolves_the_unknown():
    state = _build(physical_ops())
    after, _ = sm.apply_ops(state, [{"op": "attribute.update", "id": T_USER, "nullable": True}])
    assert state.attributes[T_USER].nullable_known is False
    assert after.attributes[T_USER].nullable_known is True
    assert after.attributes[T_USER].native_type == "bigint"  # the rest is kept


def test_setting_parent_min_resolves_the_unknown():
    state = _build(physical_ops())
    after, _ = sm.apply_ops(state, [{"op": "relationship.update", "id": FK, "parent_min": 0}])
    assert after.relationships[FK].parent_min_known is True
    assert after.relationships[FK].source_ref == {"fk_key": "orders(user_id)->users(id)"}


def test_renaming_keeps_the_unknowns():
    state = _build(physical_ops())
    after, _ = sm.apply_ops(
        state,
        [
            {"op": "attribute.update", "id": T_USER, "name": "buyer_id"},
            {"op": "relationship.update", "id": FK, "name": "orders_buyer"},
        ],
    )
    assert after.attributes[T_USER].nullable_known is False
    assert after.relationships[FK].parent_min_known is False


def test_undo_restores_the_physical_fields():
    state = _build(physical_ops())
    after, _ = sm.apply_ops(
        state,
        [
            {"op": "attribute.update", "id": T_USER, "nullable": False},
            {"op": "relationship.update", "id": FK, "parent_min": 1},
        ],
    )
    undone, _ = sm.apply_ops(after, sm.inverse_ops(state, after))
    assert sm.canonical(undone) == sm.canonical(state)


def test_a_key_set_by_hand_is_verified_and_a_put_keeps_unverified():
    state = _build(physical_ops())
    unverified, _ = sm.apply_ops(
        state,
        [{"op": "key.put", "id": PK_T, "entity_id": T, "kind": "primary", "name": "pk_orders",
          "members": [T_ID], "order_verified": False, "source_ref": {"name": "orders_pkey"}}],
    )  # fmt: skip
    assert unverified.keys[PK_T].order_verified is False
    by_hand, _ = sm.apply_ops(
        unverified,
        [{"op": "key.set", "id": PK_T, "entity_id": T, "kind": "primary", "name": "pk_orders",
          "members": [T_ID]}],
    )  # fmt: skip
    assert by_hand.keys[PK_T].order_verified is True
    assert by_hand.keys[PK_T].source_ref == {"name": "orders_pkey"}


# ------------------------------------------------------------- validation


def _unmapped(kind: str, native: str | None) -> sm.ModelState:
    return _build(
        [
            {"op": "entity.create", "id": T, "name": "places"},
            {
                "op": "attribute.create",
                "id": T_ID,
                "entity_id": T,
                "name": "geo",
                "logical_type": sm.UNMAPPED_TYPE,
                "native_type": native,
            },
        ],  # fmt: skip
        kind,
    )


def test_unmapped_type_needs_a_physical_model_and_a_native_type():
    assert "DM_TYPE_UNKNOWN" not in _codes(sm.validate(_unmapped("physical", "geography")))
    assert "DM_TYPE_UNKNOWN" in _codes(sm.validate(_unmapped("physical", None)))
    assert "DM_TYPE_UNKNOWN" in _codes(sm.validate(_unmapped("logical", "geography")))


def _two(kind: str, a: tuple[str, str | None], b: tuple[str, str | None]) -> sm.ModelState:
    return _build(
        [
            {"op": "entity.create", "id": T, "name": a[0], "namespace": a[1]},
            {"op": "entity.create", "id": U, "name": b[0], "namespace": b[1]},
        ],
        kind,
    )


def test_physical_table_names_are_exact_and_per_schema():
    assert "DM_NAME_DUPLICATE" not in _codes(
        sm.validate(_two("physical", ("Users", "s.a"), ("users", "s.a")))
    )
    assert "DM_NAME_DUPLICATE" not in _codes(
        sm.validate(_two("physical", ("users", "s.a"), ("users", "s.b")))
    )
    assert "DM_NAME_DUPLICATE" in _codes(
        sm.validate(_two("physical", ("users", "s.a"), ("users", "s.a")))
    )
    assert "DM_NAME_DUPLICATE" in _codes(
        sm.validate(_two("logical", ("Users", None), ("users", None)))
    )


def test_physical_column_names_are_exact():
    state = _build(
        [
            {"op": "entity.create", "id": T, "name": "t"},
            {
                "op": "attribute.create",
                "id": T_ID,
                "entity_id": T,
                "name": "Id",
                "logical_type": "integer",
            },
            {
                "op": "attribute.create",
                "id": T_USER,
                "entity_id": T,
                "name": "id",
                "logical_type": "integer",
            },
        ],  # fmt: skip
    )
    assert "DM_NAME_DUPLICATE" not in _codes(sm.validate(state))
    state.kind = "logical"
    assert "DM_NAME_DUPLICATE" in _codes(sm.validate(state))


def test_unknowns_prove_no_nullability_contradiction():
    state = _build(physical_ops())
    codes = _codes(sm.validate(state, for_publish=True))
    assert "DM_FK_MANDATORY_NULLABLE" not in codes
    assert "DM_FK_OPTIONAL_NOT_NULL" not in codes
    known, _ = sm.apply_ops(state, [{"op": "relationship.update", "id": FK, "parent_min": 1}])
    # Optionality now known, nullability still unknown: still no contradiction.
    assert "DM_FK_MANDATORY_NULLABLE" not in _codes(sm.validate(known, for_publish=True))
    both, _ = sm.apply_ops(known, [{"op": "attribute.update", "id": T_USER, "nullable": True}])
    assert "DM_FK_MANDATORY_NULLABLE" in _codes(sm.validate(both, for_publish=True))


def test_fk_types_compare_native_types_when_both_have_one():
    same = _build(physical_ops())
    assert "DM_FK_TYPE_MISMATCH" not in _codes(sm.validate(same, for_publish=True))
    differ = _build(physical_ops(child_type="integer"))
    assert "DM_FK_TYPE_MISMATCH" in _codes(sm.validate(differ, for_publish=True))
    case_only = _build(physical_ops(child_type=" BIGINT "))
    assert "DM_FK_TYPE_MISMATCH" not in _codes(sm.validate(case_only, for_publish=True))


def test_physical_advisories_name_what_is_still_open():
    ops = physical_ops()
    ops.append(
        {"op": "key.put", "id": PK_T, "entity_id": T, "kind": "primary", "name": "pk_orders",
         "members": [T_ID], "order_verified": False}
    )  # fmt: skip
    findings = {f.code: f for f in sm.validate(_build(ops), for_publish=True)}
    assert findings["DM_NULLABILITY_UNKNOWN"].object_ids == (T_USER,)
    assert findings["DM_OPTIONALITY_UNKNOWN"].object_ids == (FK,)
    assert findings["DM_KEY_ORDER_UNVERIFIED"].object_ids == (PK_T,)
    assert all(f.severity == "info" and f.phase == "advisory" for f in findings.values())
    assert sm.blocking(findings.values()) == []
    assert "DM_TYPE_UNMAPPED" not in findings
    assert "DM_TYPE_UNMAPPED" in _codes(
        sm.validate(_unmapped("physical", "jsonb"), for_publish=True)
    )


def test_advisories_only_for_physical_models_and_on_publish_checks():
    state = _build(physical_ops())
    assert "DM_NULLABILITY_UNKNOWN" not in _codes(sm.validate(state))
    state.kind = "logical"
    assert "DM_NULLABILITY_UNKNOWN" not in _codes(sm.validate(state, for_publish=True))


def test_the_description_does_not_state_an_unknown_optionality():
    state = _build(physical_ops())
    text = sm.describe_relationship(state, state.relationships[FK])
    assert text.startswith("Each orders has at most one (whether it must is unknown) users;")
    known, _ = sm.apply_ops(state, [{"op": "relationship.update", "id": FK, "parent_min": 1}])
    assert sm.describe_relationship(known, known.relationships[FK]).startswith(
        "Each orders has exactly one users;"
    )


def test_a_column_without_a_native_type_is_a_non_blocking_warning():
    """Assessment F06: an inventory-derived physical model has no native types;
    publication stays possible, and the gap is reported, never guessed."""
    state = _build(physical_ops())
    assert "DM_NATIVE_TYPE_MISSING" not in _codes(sm.validate(state, for_publish=True))
    blank, _ = sm.apply_ops(
        state,
        [
            {"op": "attribute.update", "id": T_USER, "native_type": None},
            {"op": "attribute.update", "id": U_ID, "native_type": "  "},
        ],
    )
    findings = {f.code: f for f in sm.validate(blank, for_publish=True)}
    missing = findings["DM_NATIVE_TYPE_MISSING"]
    assert missing.severity == "warning"
    assert missing.phase == "advisory"
    assert missing.object_ids == tuple(sorted((T_USER, U_ID)))
    assert missing.message.startswith("2 column(s) have no native database type")
    assert sm.blocking(findings.values()) == []
    assert blank.attributes[T_USER].native_type is None  # nothing inferred
    # Draft edits and logical models never see it.
    assert "DM_NATIVE_TYPE_MISSING" not in _codes(sm.validate(blank))
    blank.kind = "logical"
    assert "DM_NATIVE_TYPE_MISSING" not in _codes(sm.validate(blank, for_publish=True))
