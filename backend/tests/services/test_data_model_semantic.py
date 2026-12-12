"""Data Model Designer POC — pure semantic core (no database).

Covers the POC's hard invariants that live below the API: ordered composite
keys and FKs, per-end optionality, row-endpoint stability under rename and
reorder, one validator, canonical hashing, grouped undo and copy remapping.
"""

from __future__ import annotations

import random
from dataclasses import replace

import pytest

from app.services.data_model import fixtures as fx
from app.services.data_model import semantic as sm
from app.services.data_model.fixtures import sid


def _build(ops=None, kind="logical") -> sm.ModelState:
    state, _ = sm.apply_ops(sm.ModelState(kind=kind), ops or fx.customer_order_ops())
    return state


def _codes(findings) -> set[str]:
    return {f.code for f in findings}


@pytest.fixture
def model() -> sm.ModelState:
    return _build()


# --- fixture shape -----------------------------------------------------------


def test_fixture_is_structurally_and_publish_valid(model):
    findings = sm.validate(model, for_publish=True)
    assert sm.blocking(findings) == []
    assert len(model.attributes_of(sid("Customer"))) == 20
    assert len(model.entities) == 7 and len(model.relationships) == 8


def test_parallel_relationships_are_distinct_objects(model):
    pair = [
        r
        for r in model.relationships.values()
        if (r.parent_entity_id, r.child_entity_id) == (sid("Customer"), sid("Order"))
    ]
    assert sorted(r.name for r in pair) == ["places", "referred"]
    assert len({r.id for r in pair}) == 2


def test_apply_ops_never_mutates_its_input(model):
    snapshot = sm.canonical(model)
    sm.apply_ops(model, [{"op": "entity.update", "id": sid("Customer"), "name": "Client"}])
    assert sm.canonical(model) == snapshot


# --- row endpoints -----------------------------------------------------------


def test_rename_and_reorder_keep_ids_and_fk_members(model):
    rel_before = model.relationships[sid("rel", "returns")]
    ops = [
        {"op": "attribute.update", "id": sid("OrderLine", "line_number"), "name": "line_no"},
        {"op": "attribute.move", "id": sid("OrderLine", "line_number"), "ordinal": 0},
        {"op": "attribute.move", "id": sid("OrderLine", "quantity"), "ordinal": 0},
        {"op": "entity.update", "id": sid("OrderLine"), "name": "Order Line"},
    ]
    after, _ = sm.apply_ops(model, ops)
    assert sm.blocking(sm.validate(after, for_publish=True)) == []
    assert after.relationships[sid("rel", "returns")] == rel_before
    assert after.keys[sid("OrderLine", "key", "pk_order_line")].members == (
        sid("OrderLine", "order_id"),
        sid("OrderLine", "line_number"),
    )
    assert after.attributes[sid("OrderLine", "line_number")].name == "line_no"
    assert [a.name for a in after.attributes_of(sid("OrderLine"))][:2] == ["quantity", "line_no"]


def test_attribute_cannot_move_to_another_entity(model):
    a = model.attributes[sid("Order", "total_amount")]
    with pytest.raises(sm.CommandError) as exc:
        sm.apply_ops(
            model,
            [{"op": "attribute.put", **{**a.__dict__, "entity_id": sid("Customer")}}],
        )
    assert _codes(exc.value.findings) == {"DM_ATTRIBUTE_ENTITY_FIXED"}


# --- keys and FKs ------------------------------------------------------------


def test_composite_fk_order_is_enforced(model):
    swapped = [
        {
            "child_attribute_id": sid("ReturnRequest", "line_number"),
            "parent_attribute_id": sid("OrderLine", "line_number"),
        },
        {
            "child_attribute_id": sid("ReturnRequest", "order_id"),
            "parent_attribute_id": sid("OrderLine", "order_id"),
        },
    ]
    after, _ = sm.apply_ops(
        model, [{"op": "relationship.update", "id": sid("rel", "returns"), "fk": swapped}]
    )
    assert "DM_FK_ORDER" in _codes(sm.validate(after))


def test_fk_arity_must_match_the_referenced_key(model):
    after, _ = sm.apply_ops(
        model,
        [
            {
                "op": "relationship.update",
                "id": sid("rel", "returns"),
                "fk": [
                    {
                        "child_attribute_id": sid("ReturnRequest", "order_id"),
                        "parent_attribute_id": sid("OrderLine", "order_id"),
                    }
                ],
            }
        ],
    )
    assert "DM_FK_ARITY" in _codes(sm.validate(after))


def test_fk_must_reference_a_key_on_the_parent(model):
    after, _ = sm.apply_ops(
        model,
        [
            {
                "op": "relationship.update",
                "id": sid("rel", "places"),
                "referenced_key_id": sid("Order", "key", "pk_order"),
            }
        ],
    )
    assert "DM_FK_KEY_WRONG_ENTITY" in _codes(sm.validate(after))


def test_fk_member_on_the_wrong_side_is_refused(model):
    after, _ = sm.apply_ops(
        model,
        [
            {
                "op": "relationship.update",
                "id": sid("rel", "places"),
                "fk": [
                    {
                        "child_attribute_id": sid("Customer", "email"),
                        "parent_attribute_id": sid("Customer", "customer_id"),
                    }
                ],
            }
        ],
    )
    assert "DM_FK_CHILD_FOREIGN" in _codes(sm.validate(after))


@pytest.mark.parametrize(
    "members,code",
    [
        ([sid("Order", "order_id")], "DM_KEY_MEMBER_FOREIGN"),
        ([sid("Customer", "email"), sid("Customer", "email")], "DM_KEY_DUP_MEMBER"),
        ([], "DM_KEY_EMPTY"),
    ],
)
def test_key_membership_rules(model, members, code):
    after, _ = sm.apply_ops(
        model,
        [
            {
                "op": "key.set",
                "id": sid("Customer", "key", "ak_customer_email"),
                "entity_id": sid("Customer"),
                "kind": "alternate",
                "name": "ak_customer_email",
                "members": members,
            }
        ],
    )
    assert code in _codes(sm.validate(after))


def test_second_primary_key_is_refused(model):
    after, _ = sm.apply_ops(
        model,
        [
            {
                "op": "key.set",
                "entity_id": sid("Customer"),
                "kind": "primary",
                "name": "pk2",
                "members": [sid("Customer", "email")],
            }
        ],
    )
    assert "DM_PK_MULTIPLE" in _codes(sm.validate(after))


def test_attribute_in_a_key_or_fk_cannot_be_deleted(model):
    for aid in (sid("Customer", "email"), sid("Order", "customer_id")):
        with pytest.raises(sm.CommandError) as exc:
            sm.apply_ops(model, [{"op": "attribute.delete", "id": aid}])
        assert _codes(exc.value.findings) == {"DM_ATTRIBUTE_REFERENCED"}


def test_entity_in_a_relationship_needs_explicit_cascade(model):
    with pytest.raises(sm.CommandError):
        sm.apply_ops(model, [{"op": "entity.delete", "id": sid("ReturnRequest")}])
    after, _ = sm.apply_ops(
        model, [{"op": "entity.delete", "id": sid("ReturnRequest"), "cascade": True}]
    )
    assert sid("rel", "returns") not in after.relationships
    assert not [a for a in after.attributes.values() if a.entity_id == sid("ReturnRequest")]
    assert sm.blocking(sm.validate(after)) == []


def test_duplicate_ids_and_unknown_ops_are_refused(model):
    with pytest.raises(sm.CommandError) as exc:
        sm.apply_ops(model, [{"op": "entity.create", "id": sid("Customer"), "name": "X"}])
    assert _codes(exc.value.findings) == {"DM_ID_EXISTS"}
    with pytest.raises(sm.CommandError) as exc:
        sm.apply_ops(model, [{"op": "entity.explode"}])
    assert _codes(exc.value.findings) == {"DM_OP_UNKNOWN"}
    with pytest.raises(sm.CommandError) as exc:
        sm.apply_ops(model, [{"op": "entity.update", "id": "not-a-uuid"}])
    assert _codes(exc.value.findings) == {"DM_ID_INVALID"}


def test_names_are_unique_case_insensitively(model):
    after, _ = sm.apply_ops(model, [{"op": "entity.create", "name": "customer"}])
    assert "DM_NAME_DUPLICATE" in _codes(sm.validate(after))
    after, _ = sm.apply_ops(
        model,
        [
            {
                "op": "attribute.create",
                "entity_id": sid("Order"),
                "name": "TOTAL_AMOUNT",
                "logical_type": "money",
            }
        ],
    )
    assert "DM_NAME_DUPLICATE" in _codes(sm.validate(after))


# --- optionality and publish rules --------------------------------------------


@pytest.mark.parametrize(
    "change,code",
    [
        ({"parent_min": 0}, "DM_FK_OPTIONAL_NOT_NULL"),
        ({"parent_max": None}, "DM_FK_PARENT_MAX"),
        ({"identifying": True}, "DM_IDENTIFYING_NOT_IN_PK"),
        ({"parent_min": -1}, "DM_CARDINALITY_INVALID"),
        ({"child_min": 3, "child_max": 2}, "DM_CARDINALITY_INVALID"),
    ],
)
def test_relationship_rules(model, change, code):
    after, _ = sm.apply_ops(
        model, [{"op": "relationship.update", "id": sid("rel", "places"), **change}]
    )
    assert code in _codes(sm.validate(after, for_publish=True))


def test_nullable_fk_on_mandatory_parent_blocks_publish_only(model):
    after, _ = sm.apply_ops(
        model, [{"op": "attribute.update", "id": sid("Order", "customer_id"), "nullable": True}]
    )
    assert "DM_FK_MANDATORY_NULLABLE" not in _codes(sm.validate(after))
    assert "DM_FK_MANDATORY_NULLABLE" in _codes(sm.validate(after, for_publish=True))


def test_type_mismatch_and_missing_pk_block_publish(model):
    after, _ = sm.apply_ops(
        model,
        [
            {"op": "attribute.update", "id": sid("Order", "customer_id"), "logical_type": "text"},
            {"op": "entity.create", "name": "Loose"},
        ],
    )
    codes = _codes(sm.validate(after, for_publish=True))
    assert {"DM_FK_TYPE_MISMATCH", "DM_PK_MISSING"} <= codes
    assert sm.blocking(sm.validate(after)) == []  # a draft may be incomplete


def test_many_to_many_must_be_resolved_in_a_logical_model():
    state = _build(fx.conceptual_ops(), kind="logical")
    rid = sid("rel", "concept-places")
    after, _ = sm.apply_ops(state, [{"op": "relationship.update", "id": rid, "parent_max": None}])
    assert "DM_MANY_TO_MANY" in _codes(sm.validate(after, for_publish=True))


def test_conceptual_model_needs_no_keys():
    state = _build(fx.conceptual_ops(), kind="conceptual")
    assert sm.blocking(sm.validate(state, for_publish=True)) == []


def test_identifying_self_relationship_is_refused(model):
    after, _ = sm.apply_ops(
        model, [{"op": "relationship.update", "id": sid("rel", "parent_of"), "identifying": True}]
    )
    assert "DM_IDENTIFYING_SELF" in _codes(sm.validate(after))


# --- Crow's Foot ---------------------------------------------------------------


@pytest.mark.parametrize(
    "lo,hi,marker,phrase",
    [
        (0, 1, "zero-one", "zero or one"),
        (1, 1, "one-one", "exactly one"),
        (0, None, "zero-many", "zero or many"),
        (1, None, "one-many", "one or many"),
        (2, 5, "one-many", "between 2 and 5"),
    ],
)
def test_crowsfoot_markers_and_phrases(lo, hi, marker, phrase):
    assert sm.crowsfoot_marker(lo, hi) == marker
    assert sm.end_phrase(lo, hi) == phrase


def test_verbal_reading_keeps_direction(model):
    assert (
        sm.describe_relationship(model, model.relationships[sid("rel", "places")])
        == "Each Order has exactly one Customer; each Customer has zero or many Order."
    )
    assert sm.describe_relationship(model, model.relationships[sid("rel", "parent_of")]).startswith(
        "Each Customer has zero or one Customer"
    )


# --- canonical form and hash -----------------------------------------------------


def test_hash_ignores_op_order_and_excludes_card_ids(model):
    ops = fx.customer_order_ops()
    # Entities, keys and relationships in another order; attribute creation
    # order is the attribute order, which *is* semantics, so it stays.
    ents, attrs, keys, rels = ops[:7], ops[7:-18], ops[-18:-8], ops[-8:]
    shuffled = ents[::-1] + attrs + keys[::-1] + rels[::-1]
    assert sm.semantic_hash(_build(shuffled)) == sm.semantic_hash(model)
    traced, _ = sm.apply_ops(
        model,
        [
            {
                "op": "trace.create",
                "entity_id": sid("Customer"),
                "card_id": sid("card", 1),
                "mapping_kind": "realizes_concept",
            }
        ],
    )
    assert sm.semantic_hash(traced) == sm.semantic_hash(model)
    assert sm.canonical(traced) != sm.canonical(model)


def test_canonical_round_trip_is_lossless(model):
    again = sm.from_canonical(sm.canonical(model))
    assert sm.canonical(again) == sm.canonical(model)
    assert sm.semantic_hash(again) == sm.semantic_hash(model)


def test_any_semantic_change_changes_the_hash(model):
    after, _ = sm.apply_ops(
        model, [{"op": "relationship.update", "id": sid("rel", "places"), "child_min": 1}]
    )
    assert sm.semantic_hash(after) != sm.semantic_hash(model)


# --- undo (inverse ops) ------------------------------------------------------------


def _random_batch(state: sm.ModelState, rnd: random.Random) -> list[dict]:
    ops: list[dict] = []
    for _ in range(rnd.randint(1, 6)):
        attrs = list(state.attributes.values())
        a = rnd.choice(attrs)
        choice = rnd.randrange(8)
        if choice == 0:
            ops.append(
                {"op": "attribute.update", "id": a.id, "name": f"{a.name}_r{rnd.randrange(99)}"}
            )
        elif choice == 1:
            ops.append({"op": "attribute.move", "id": a.id, "ordinal": rnd.randrange(25)})
        elif choice == 2:
            ops.append(
                {
                    "op": "attribute.create",
                    "entity_id": a.entity_id,
                    "name": f"n{rnd.randrange(10**6)}",
                    "logical_type": "text",
                    "ordinal": rnd.randrange(5),
                }
            )
        elif choice == 3:
            ops.append(
                {
                    "op": "relationship.update",
                    "id": rnd.choice(list(state.relationships)),
                    "child_min": rnd.choice([0, 1]),
                }
            )
        elif choice == 4:
            ops.append({"op": "relationship.delete", "id": rnd.choice(list(state.relationships))})
            break
        elif choice == 5:
            ops.append({"op": "entity.create", "name": f"E{rnd.randrange(10**6)}"})
        elif choice == 6:
            ops.append(
                {"op": "entity.delete", "id": rnd.choice(list(state.entities)), "cascade": True}
            )
            break
        else:
            ops.append(
                {"op": "entity.update", "id": a.entity_id, "definition": f"d{rnd.randrange(99)}"}
            )
    return ops


def test_inverse_ops_restore_the_exact_state_property():
    rnd = random.Random(1212)
    base = _build()
    checked = 0
    for _ in range(300):
        ops = _random_batch(base, rnd)
        try:
            after, _ = sm.apply_ops(base, ops)
        except sm.CommandError:
            continue
        undo = sm.inverse_ops(base, after)
        restored, _ = sm.apply_ops(after, undo)
        assert sm.canonical(restored) == sm.canonical(base), ops
        redo = sm.inverse_ops(after, restored)
        again, _ = sm.apply_ops(restored, redo)
        assert sm.canonical(again) == sm.canonical(after), ops
        checked += 1
    assert checked > 200


# --- copy ---------------------------------------------------------------------------


def test_copy_remaps_every_id_and_internal_fk(model):
    selection = [sid("Order"), sid("OrderLine")]
    ops, idmap, external = sm.plan_copy(model, selection)
    after, created = sm.apply_ops(model, ops)
    assert sm.blocking(sm.validate(after, for_publish=True)) == []
    assert not set(created) & (set(model.entities) | set(model.attributes))
    copied = [r for r in after.relationships.values() if r.id not in model.relationships]
    assert [r.name for r in copied] == ["contains"]
    rel = copied[0]
    assert rel.parent_entity_id == idmap[sid("Order")]
    assert rel.referenced_key_id == idmap[sid("Order", "key", "pk_order")]
    assert rel.fk[0].child_attribute_id == idmap[sid("OrderLine", "order_id")]
    assert set(external) == {sid("rel", n) for n in ("places", "referred", "ordered_as", "returns")}
    # The original is untouched.
    assert {k: v for k, v in after.relationships.items() if k in model.relationships} == (
        model.relationships
    )


def test_trace_mapping_kinds_are_validated(model):
    after, _ = sm.apply_ops(
        model,
        [
            {
                "op": "trace.create",
                "entity_id": sid("Customer"),
                "card_id": sid("c"),
                "mapping_kind": "same_as",
            }
        ],
    )
    assert "DM_TRACE_KIND" in _codes(sm.validate(after))


def test_scaled_fixture_is_valid_and_deterministic():
    ops = fx.scaled_ops(25, 15, 35)
    state = _build(ops)
    assert len(state.entities) == 25 and len(state.relationships) == 35
    assert len(state.attributes) == 25 * 15 + 35
    assert sm.blocking(sm.validate(state, for_publish=True)) == []
    assert sm.semantic_hash(_build(fx.scaled_ops(25, 15, 35))) == sm.semantic_hash(state)


def test_reorder_sets_an_exact_permutation(model):
    eid = sid("Product")
    order = [a.id for a in model.attributes_of(eid)][::-1]
    after, _ = sm.apply_ops(model, [{"op": "entity.reorder", "id": eid, "attribute_ids": order}])
    assert [a.id for a in after.attributes_of(eid)] == order
    with pytest.raises(sm.CommandError) as exc:
        sm.apply_ops(model, [{"op": "entity.reorder", "id": eid, "attribute_ids": order[:-1]}])
    assert _codes(exc.value.findings) == {"DM_ORDER_MISMATCH"}


def test_records_are_immutable(model):
    e = model.entities[sid("Customer")]
    with pytest.raises(AttributeError):
        e.name = "x"  # type: ignore[misc]
    assert replace(e, name="x").id == e.id


# ── Alternate keys and the relationships that reference them (the designer's
#    key sheet and relationship edit sheet rely on these rules) ─────────────


def _point_places_at_email(model):
    """``places`` moved from Customer's PK to its email alternate key, with
    Order gaining the matching column: one atomic batch, as the sheet sends."""
    return sm.apply_ops(
        model,
        [
            {
                "op": "attribute.create",
                "id": sid("Order", "customer_email"),
                "entity_id": sid("Order"),
                "name": "customer_email",
                "logical_type": "text",
                "nullable": False,
            },
            {
                "op": "relationship.update",
                "id": sid("rel", "places"),
                "referenced_key_id": sid("Customer", "key", "ak_customer_email"),
                "fk": [
                    {
                        "child_attribute_id": sid("Order", "customer_email"),
                        "parent_attribute_id": sid("Customer", "email"),
                    }
                ],
            },
        ],
    )


def test_a_relationship_can_be_repointed_at_an_alternate_key_and_undone(model):
    after, _ = _point_places_at_email(model)
    assert sm.blocking(sm.validate(after)) == []
    rel = after.relationships[sid("rel", "places")]
    assert rel.referenced_key_id == sid("Customer", "key", "ak_customer_email")
    # The server-built inverse restores the original exactly.
    restored, _ = sm.apply_ops(after, sm.inverse_ops(model, after))
    assert sm.canonical(restored) == sm.canonical(model)


def test_a_referenced_alternate_key_cannot_be_deleted(model):
    after, _ = _point_places_at_email(model)
    with pytest.raises(sm.CommandError) as exc:
        sm.apply_ops(
            after, [{"op": "key.delete", "id": sid("Customer", "key", "ak_customer_email")}]
        )
    assert {f.code for f in exc.value.findings} == {"DM_KEY_REFERENCED"}
    # An unreferenced alternate key goes.
    gone, _ = sm.apply_ops(
        after, [{"op": "key.delete", "id": sid("Customer", "key", "ak_customer_number")}]
    )
    assert sid("Customer", "key", "ak_customer_number") not in gone.keys


def test_changing_a_referenced_keys_members_breaks_its_fk_and_is_blocked(model):
    after, _ = _point_places_at_email(model)
    widened, _ = sm.apply_ops(
        after,
        [
            {
                "op": "key.set",
                "id": sid("Customer", "key", "ak_customer_email"),
                "entity_id": sid("Customer"),
                "kind": "alternate",
                "name": "ak_customer_email",
                "members": [sid("Customer", "email"), sid("Customer", "customer_number")],
            }
        ],
    )
    assert "DM_FK_ARITY" in _codes(sm.blocking(sm.validate(widened)))


def test_a_composite_alternate_key_keeps_its_member_order(model):
    key_id = sid("Customer", "key", "ak_name")
    after, created = sm.apply_ops(
        model,
        [
            {
                "op": "key.set",
                "id": key_id,
                "entity_id": sid("Customer"),
                "kind": "alternate",
                "name": "ak_name",
                "members": [sid("Customer", "last_name"), sid("Customer", "first_name")],
            }
        ],
    )
    assert created == [key_id]
    assert after.keys[key_id].members == (
        sid("Customer", "last_name"),
        sid("Customer", "first_name"),
    )
    assert sm.blocking(sm.validate(after)) == []
    reordered, _ = sm.apply_ops(
        after,
        [
            {
                "op": "key.set",
                "id": key_id,
                "entity_id": sid("Customer"),
                "kind": "alternate",
                "name": "ak_name",
                "members": [sid("Customer", "first_name"), sid("Customer", "last_name")],
            }
        ],
    )
    assert reordered.keys[key_id].members[0] == sid("Customer", "first_name")
