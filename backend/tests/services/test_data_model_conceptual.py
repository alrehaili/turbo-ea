"""Conceptual (Level 1) semantics: context cards, groups, semantic relationships, links.

Pure tests — no database. They pin the op-based level rules (D-5), the group
rules of Gate A amendment GA-1a, the schema-version / hash stability of every
model that does not use the new fields, and the role registry's filtering.
"""

from __future__ import annotations

import pytest

from app.services.data_model import discovery
from app.services.data_model import fixtures as fx
from app.services.data_model import roles as dm_roles
from app.services.data_model import semantic as sm
from app.services.data_model.fixtures import sid

CARD_A = sid("card", "a")
CARD_B = sid("card", "b")
CARD_DOM = sid("card", "domain")
OTHER_MODEL = sid("model", "other")


def _conceptual(ops: list[dict] | None = None) -> sm.ModelState:
    return fx.legacy_conceptual_state(ops)


def _apply(state: sm.ModelState, ops: list[dict]) -> sm.ModelState:
    return sm.apply_ops(state, ops)[0]


def _rejected(state: sm.ModelState, ops: list[dict]) -> str:
    with pytest.raises(sm.CommandError) as exc:
        sm.apply_ops(state, ops)
    return exc.value.findings[0].code


def _invalid(state: sm.ModelState, ops: list[dict]) -> set[str]:
    """The blocking structural findings a batch leaves (the service refuses it)."""
    after, _ = sm.apply_ops(state, ops)
    return {f.code for f in sm.blocking(sm.validate(after))}


CUSTOMER = sid("Customer (concept)")
ORDER = sid("Order (concept)")
PLACES = sid("rel", "concept-places")


# --------------------------------------------------------------------- level rules


@pytest.mark.parametrize(
    "op",
    [
        {"op": "attribute.create", "entity_id": CUSTOMER, "name": "x", "logical_type": "text"},
        {"op": "key.set", "entity_id": CUSTOMER, "kind": "primary", "name": "pk", "members": []},
        {"op": "entity.reorder", "id": CUSTOMER, "attribute_ids": []},
        {"op": "relationship.update", "id": PLACES, "identifying": True},
        {"op": "relationship.update", "id": PLACES, "fk_name": "fk_order_customer"},
    ],
)
def test_a_conceptual_model_refuses_structure(op):
    assert _rejected(_conceptual(), [op]) == "DM_CONCEPTUAL_KEYS"


def test_a_conceptual_model_creates_no_legacy_relationship():
    """Q3: new Level 1 relationships live in their own table only."""
    op = {
        "op": "relationship.create",
        "name": "has",
        "parent_entity_id": CUSTOMER,
        "child_entity_id": ORDER,
    }
    assert _rejected(_conceptual(), [op]) == "DM_CONCEPTUAL_RELATIONSHIP"


def test_a_legacy_relationship_can_still_be_renamed_deleted_and_undone():
    state = _conceptual()
    renamed = _apply(state, [{"op": "relationship.update", "id": PLACES, "name": "buys"}])
    assert renamed.relationships[PLACES].name == "buys"
    gone = _apply(renamed, [{"op": "relationship.delete", "id": PLACES}])
    assert PLACES not in gone.relationships
    back = _apply(gone, sm.inverse_ops(renamed, gone))
    assert back.relationships == renamed.relationships


def test_a_conceptual_model_still_restores_legacy_structure():
    """``put`` twins are undo / import, never new structure (D-5)."""
    legacy = sm.Attribute(sid("legacy"), CUSTOMER, "legacy_col", "text")
    state = _apply(_conceptual(), [{"op": "attribute.put", **legacy.__dict__}])
    assert state.attributes[sid("legacy")].name == "legacy_col"
    # And the legacy row never blocks an unrelated edit.
    state = _apply(state, [{"op": "entity.update", "id": ORDER, "definition": "A promise."}])
    assert state.entities[ORDER].definition == "A promise."
    assert sm.blocking(sm.validate(state)) == []


@pytest.mark.parametrize(
    "op",
    [
        {"op": "group.create", "name": "Parties"},
        {"op": "context.create", "card_id": CARD_A, "role": "context"},
        {"op": "entity.create", "name": "X", "group_id": sid("g")},
        {
            "op": "concept_relationship.create",
            "name": "places",
            "source_entity_id": sid("Customer"),
            "target_entity_id": sid("Order"),
        },
        {"op": "concept_relationship.delete", "id": sid("crel")},
    ],
)
def test_conceptual_fields_belong_to_conceptual_models(op):
    logical, _ = sm.apply_ops(sm.ModelState(kind="logical"), fx.customer_order_ops())
    assert _rejected(logical, [op]) == "DM_CONCEPTUAL_ONLY"


CREL = sid("crel", "places")


def _crel(**fields) -> dict:
    return {
        "op": "concept_relationship.create",
        "id": CREL,
        "name": "places",
        "source_entity_id": CUSTOMER,
        "target_entity_id": ORDER,
        **fields,
    }


def _inventory(**fields) -> dict:
    return _crel(
        **{
            "origin": "inventory",
            "relation_type": "relCustOrder",
            "inventory_source_card_id": CARD_A,
            "inventory_target_card_id": CARD_B,
            "inventory_fingerprint": "f" * 64,
            **fields,
        }
    )


def test_an_unstated_cardinality_stays_unstated():
    """Follow-up 2: never stored as 0..* placeholders."""
    state = _apply(_conceptual(), [_crel()])
    rel = state.concept_relationships[CREL]
    assert (rel.source_cardinality, rel.target_cardinality) == (None, None)
    stated = _apply(
        state,
        [
            {
                "op": "concept_relationship.update",
                "id": CREL,
                "source_cardinality": "1",
                "target_cardinality": "0..*",
            }
        ],
    )
    rel = stated.concept_relationships[CREL]
    assert (rel.source_cardinality, rel.target_cardinality) == ("1", "0..*")
    bad = {"op": "concept_relationship.update", "id": CREL, "source_cardinality": "2..3"}
    assert "DM_CARDINALITY_INVALID" in _invalid(state, [bad])


def test_concept_relationship_fields_round_trip_and_undo():
    state = _conceptual()
    after = _apply(state, [_crel(reverse_name="  is placed by ", definition="A purchase.")])
    rel = after.concept_relationships[CREL]
    assert (rel.reverse_name, rel.directed, rel.origin) == ("is placed by", True, "manual")
    assert _apply(after, sm.inverse_ops(state, after)).concept_relationships == {}
    changed = _apply(
        after,
        [{"op": "concept_relationship.update", "id": CREL, "directed": False, "name": "orders"}],
    )
    undone = _apply(changed, sm.inverse_ops(after, changed))
    assert undone.concept_relationships == after.concept_relationships
    gone = _apply(after, [{"op": "concept_relationship.delete", "id": CREL}])
    assert _apply(gone, sm.inverse_ops(after, gone)).concept_relationships == (
        after.concept_relationships
    )


def test_several_and_opposite_relationships_between_one_pair():
    """Q1: a pair may hold several relationships, in either direction."""
    ops = [
        _crel(),
        _crel(id=sid("crel", "pays"), name="pays for"),
        _crel(
            id=sid("crel", "back"),
            name="is billed to",
            source_entity_id=ORDER,
            target_entity_id=CUSTOMER,
        ),
    ]
    state = _apply(_conceptual(), ops)
    assert len(state.concept_relationships) == 3
    assert sm.blocking(sm.validate(state)) == []
    # One inventory relation is accepted once only.
    twice = [_inventory(), _inventory(id=sid("crel", "again"), name="again")]
    assert "DM_RELATIONSHIP_DUPLICATE" in _invalid(_conceptual(), twice)


def test_each_end_is_exactly_one_entity_or_context_card():
    ref = sid("ctx", "a")
    state = _apply(_conceptual(), [{"op": "context.create", "id": ref, "card_id": CARD_A}])
    both = _crel(source_context_id=ref)
    assert "DM_END_INVALID" in _invalid(state, [both])
    none = _crel(source_entity_id=None)
    assert "DM_END_INVALID" in _invalid(state, [none])
    missing = _crel(target_entity_id=sid("nowhere"))
    assert "DM_REF_MISSING" in _invalid(state, [missing])
    # Entity to context, context to entity: fine, typed or not.
    ok = _apply(state, [_crel(source_entity_id=None, source_context_id=ref)])
    assert ok.concept_relationships[CREL].source_end == ref
    # Cardinality is for two entities only (Q4).
    card = _crel(source_entity_id=None, source_context_id=ref, target_cardinality="1")
    assert "DM_CARDINALITY_CONTEXT" in _invalid(state, [card])


def test_two_context_ends_need_a_relation_type():
    a, b = sid("ctx", "a"), sid("ctx", "b")
    state = _apply(
        _conceptual(),
        [
            {"op": "context.create", "id": a, "card_id": CARD_A},
            {"op": "context.create", "id": b, "card_id": CARD_B},
        ],
    )
    pair = _crel(
        source_entity_id=None, target_entity_id=None, source_context_id=a, target_context_id=b
    )
    assert "DM_CONTEXT_PAIR_UNTYPED" in _invalid(state, [pair])
    typed = _apply(state, [{**pair, "relation_type": "relX"}])
    assert typed.concept_relationships[CREL].relation_type == "relX"


def test_provenance_rules():
    state = _conceptual()
    # Inventory-backed: typed, both cards, a fingerprint.
    # An inventory relationship is always typed.
    assert "DM_PROVENANCE_INVALID" in _invalid(state, [_inventory(relation_type=None)])
    assert "DM_PROVENANCE_INVALID" in _invalid(state, [_inventory(origin="guessed")])
    # Manual: no provenance at all.
    fake = _crel(inventory_source_card_id=CARD_A)
    assert "DM_PROVENANCE_INVALID" in _invalid(state, [fake])
    # A typed relationship is directed.
    assert "DM_DIRECTION_INVALID" in _invalid(state, [_crel(relation_type="r", directed=False)])


def test_an_inventory_relationship_keeps_its_ends_until_detached():
    state = _apply(_conceptual(), [_inventory()])
    move = {"op": "concept_relationship.update", "id": CREL, "source_entity_id": ORDER}
    assert _rejected(state, [move]) == "DM_INVENTORY_FIXED"
    named = _apply(state, [{"op": "concept_relationship.update", "id": CREL, "name": "buys"}])
    assert named.concept_relationships[CREL].origin == "inventory"
    detached = _apply(
        state, [{"op": "concept_relationship.update", "id": CREL, "detach_inventory": True}]
    )
    rel = detached.concept_relationships[CREL]
    assert (rel.origin, rel.inventory_source_card_id, rel.inventory_fingerprint) == (
        "manual",
        None,
        None,
    )
    assert rel.relation_type == "relCustOrder"  # the design stays
    back = _apply(detached, sm.inverse_ops(state, detached))
    assert back.concept_relationships == state.concept_relationships


def test_deleting_an_end_needs_cascade_and_undo_restores_both():
    ref = sid("ctx", "a")
    state = _apply(
        _conceptual(),
        [
            {"op": "context.create", "id": ref, "card_id": CARD_A},
            _crel(),
            _crel(
                id=sid("crel", "ctx"), name="governs", source_entity_id=None, source_context_id=ref
            ),
        ],
    )
    assert _rejected(state, [{"op": "entity.delete", "id": CUSTOMER}]) == (
        "DM_ENTITY_IN_RELATIONSHIP"
    )
    assert _rejected(state, [{"op": "context.delete", "id": ref}]) == ("DM_CONTEXT_IN_RELATIONSHIP")
    gone = _apply(state, [{"op": "context.delete", "id": ref, "cascade": True}])
    assert set(gone.concept_relationships) == {CREL}
    back = _apply(gone, sm.inverse_ops(state, gone))
    assert back.concept_relationships == state.concept_relationships
    assert back.context_refs == state.context_refs


def test_a_reference_is_not_repointed_to_another_card():
    ref = sid("ctx", "a")
    state = _apply(_conceptual(), [{"op": "context.create", "id": ref, "card_id": CARD_A}])
    put = {"op": "context.put", "id": ref, "card_id": CARD_B, "role": "context", "ordinal": 0}
    assert _rejected(state, [put]) == "DM_REFERENCE_IMMUTABLE"


# --------------------------------------------------------------------- context cards


def test_context_cards_create_update_delete_and_undo():
    state = _conceptual()
    ref = sid("ctx", "a")
    after = _apply(state, [{"op": "context.create", "id": ref, "card_id": CARD_A}])
    assert after.context_refs[ref] == sm.ContextRef(ref, CARD_A, "context", 0)
    after2 = _apply(after, [{"op": "context.update", "id": ref, "role": "scope", "ordinal": 2}])
    assert (after2.context_refs[ref].role, after2.context_refs[ref].ordinal) == ("scope", 2)
    assert _apply(after2, sm.inverse_ops(after, after2)).context_refs == after.context_refs
    gone = _apply(after2, [{"op": "context.delete", "id": ref}])
    assert gone.context_refs == {}
    assert _apply(gone, sm.inverse_ops(after2, gone)).context_refs == after2.context_refs
    assert _apply(after, sm.inverse_ops(state, after)).context_refs == {}


def test_context_card_rules():
    state = _apply(
        _conceptual(),
        [
            {"op": "context.create", "id": sid("c1"), "card_id": CARD_A, "role": "scope"},
            {"op": "context.create", "id": sid("c2"), "card_id": CARD_A},
            {"op": "context.create", "id": sid("c3"), "card_id": CARD_B, "role": "scope"},
            {"op": "context.create", "id": sid("c4"), "card_id": CARD_DOM, "role": "owner"},
        ],
    )
    codes = {f.code for f in sm.blocking(sm.validate(state))}
    assert codes == {"DM_CONTEXT_DUPLICATE", "DM_SCOPE_MULTIPLE", "DM_CONTEXT_ROLE"}
    assert _rejected(_conceptual(), [{"op": "context.update", "id": sid("nope")}]) == (
        "DM_CONTEXT_MISSING"
    )
    assert _rejected(
        _conceptual(), [{"op": "context.create", "card_id": CARD_A, "ordinal": "1"}]
    ) == ("DM_VALUE_INVALID")


# --------------------------------------------------------------------- groups (GA-1a)

GROUP = sid("group", "parties")


def _grouped() -> sm.ModelState:
    return _apply(
        _conceptual(),
        [
            {"op": "group.create", "id": GROUP, "name": " Parties ", "description": "Who"},
            {"op": "entity.update", "id": CUSTOMER, "group_id": GROUP},
        ],
    )


def test_groups_create_rename_reorder_and_hold_members():
    state = _grouped()
    assert state.groups[GROUP] == sm.Group(GROUP, "Parties", "Who", 0, None)
    assert state.entities[CUSTOMER].group_id == GROUP
    assert state.entities[ORDER].group_id is None  # ungrouped is allowed
    state = _apply(
        state,
        [{"op": "group.update", "id": GROUP, "name": "Trading parties", "ordinal": 3}],
    )
    assert (state.groups[GROUP].name, state.groups[GROUP].ordinal) == ("Trading parties", 3)
    # A cross-group relationship is fine: Order sits in another group.
    other = sid("group", "commitments")
    state = _apply(
        state,
        [
            {"op": "group.create", "id": other, "name": "Commitments"},
            {"op": "entity.update", "id": ORDER, "group_id": other},
        ],
    )
    assert sm.blocking(sm.validate(state)) == []
    assert PLACES in state.relationships


def test_deleting_a_group_ungroups_its_members_and_undo_restores_them():
    before = _grouped()
    after = _apply(before, [{"op": "group.delete", "id": GROUP}])
    assert after.groups == {}
    assert set(after.entities) == set(before.entities)  # nothing else goes with it
    assert after.entities[CUSTOMER].group_id is None
    assert sm.blocking(sm.validate(after)) == []
    restored = _apply(after, sm.inverse_ops(before, after))
    assert restored.groups == before.groups
    assert restored.entities == before.entities


def test_undoing_a_new_group_removes_it_and_its_membership():
    base = _conceptual()
    after = _grouped()
    undone = _apply(after, sm.inverse_ops(base, after))
    assert undone.groups == {} and undone.entities == base.entities


def test_group_rules():
    state = _apply(
        _grouped(),
        [
            {"op": "group.create", "id": sid("g2"), "name": "parties"},
            {"op": "group.create", "id": sid("g3"), "name": ""},
            {"op": "entity.update", "id": ORDER, "group_id": sid("ghost")},
        ],
    )
    codes = sorted(f.code for f in sm.blocking(sm.validate(state)))
    assert codes == ["DM_NAME_DUPLICATE", "DM_NAME_INVALID", "DM_REF_MISSING"]
    assert _rejected(_conceptual(), [{"op": "group.delete", "id": GROUP}]) == "DM_GROUP_MISSING"


def test_a_domain_association_is_explicit_and_clearable():
    state = _apply(_grouped(), [{"op": "group.update", "id": GROUP, "domain_card_id": CARD_DOM}])
    assert state.groups[GROUP].domain_card_id == CARD_DOM
    # A rename that does not name the association keeps it.
    state = _apply(state, [{"op": "group.update", "id": GROUP, "name": "Renamed"}])
    assert state.groups[GROUP].domain_card_id == CARD_DOM
    state = _apply(state, [{"op": "group.update", "id": GROUP, "domain_card_id": None}])
    assert state.groups[GROUP].domain_card_id is None


# --------------------------------------------------------------------- cross-model links


def _logical_with_link(kind: str = "refines") -> sm.ModelState:
    logical, _ = sm.apply_ops(sm.ModelState(kind="logical"), fx.customer_order_ops())
    return _apply(
        logical,
        [
            {
                "op": "link.create",
                "id": sid("link"),
                "entity_id": sid("Customer"),
                "to_model_id": OTHER_MODEL,
                "to_entity_id": CUSTOMER,
                "kind": kind,
                "to_revision_number": 1,
            }
        ],
    )


def test_a_logical_entity_refines_a_conceptual_one():
    state = _logical_with_link()
    assert state.links[sid("link")].to_revision_number == 1
    assert sm.blocking(sm.validate(state)) == []
    # Deleting the entity takes its links with it (cascade), and undo brings them back.
    after = _apply(state, [{"op": "entity.delete", "id": sid("Customer"), "cascade": True}])
    assert after.links == {}
    assert _apply(after, sm.inverse_ops(state, after)).links == state.links


def test_a_link_kind_must_start_at_its_level():
    codes = {f.code for f in sm.blocking(sm.validate(_logical_with_link("implements")))}
    assert codes == {"DM_LINK_KIND"}
    link = {
        "op": "link.create",
        "entity_id": CUSTOMER,
        "to_model_id": OTHER_MODEL,
        "to_entity_id": CUSTOMER,
        "kind": "refines",
    }
    assert _rejected(_conceptual(), [link]) == "DM_LINK_KIND"


# --------------------------------------------------------------------- canonical form & hash


def test_models_without_conceptual_fields_keep_their_form_and_hash():
    logical, _ = sm.apply_ops(sm.ModelState(kind="logical"), fx.customer_order_ops())
    doc = sm.canonical(logical)
    assert doc["schema_version"] == 1
    assert not {"context_refs", "groups", "links"} & set(doc)
    for collection, defaults in sm.CONCEPTUAL_DEFAULTS.items():
        for row in doc[collection]:
            assert not set(defaults) & set(row), (collection, row)


def test_conceptual_fields_make_it_version_three_and_round_trip():
    state = _apply(
        _grouped(),
        [
            {"op": "context.create", "id": sid("c1"), "card_id": CARD_A},
            _crel(directed=False),
        ],
    )
    doc = sm.canonical(state)
    assert doc["schema_version"] == 3
    assert doc["context_refs"][0]["card_id"] == CARD_A
    assert doc["groups"][0]["name"] == "Parties"
    assert doc["concept_relationships"][0]["directed"] is False
    again = sm.from_canonical(doc)
    assert sm.canonical(again) == doc
    assert sm.semantic_hash(again) == sm.semantic_hash(state)


def test_card_references_and_links_stay_out_of_the_hash():
    base = _grouped()
    with_refs = _apply(
        base,
        [
            {"op": "context.create", "id": sid("c1"), "card_id": CARD_A},
            {"op": "group.update", "id": GROUP, "domain_card_id": CARD_DOM},
            _inventory(),
        ],
    )
    # A transfer changes these card ids; the hash must not move (Q6).
    remapped = _apply(
        base,
        [
            {"op": "context.create", "id": sid("c1"), "card_id": CARD_B},
            {"op": "group.update", "id": GROUP, "domain_card_id": CARD_A},
            _inventory(inventory_source_card_id=CARD_DOM, inventory_target_card_id=CARD_A),
        ],
    )
    assert sm.semantic_hash(with_refs) == sm.semantic_hash(remapped)
    assert sm.canonical(base, include_card_refs=False)["schema_version"] == 3
    logical = _logical_with_link()
    plain, _ = sm.apply_ops(sm.ModelState(kind="logical"), fx.customer_order_ops())
    assert sm.semantic_hash(logical) == sm.semantic_hash(plain)
    # A group, a member or a semantic field is meaning: the hash moves.
    renamed = _apply(base, [{"op": "group.update", "id": GROUP, "name": "Other"}])
    assert sm.semantic_hash(renamed) != sm.semantic_hash(base)


@pytest.mark.parametrize(
    "op",
    [
        {"op": "concept_relationship.update", "id": CREL, "name": "orders"},
        {"op": "concept_relationship.update", "id": CREL, "reverse_name": "is placed by"},
        {"op": "concept_relationship.update", "id": CREL, "source_cardinality": "1"},
        {"op": "concept_relationship.update", "id": CREL, "directed": False},
        {"op": "concept_relationship.update", "id": CREL, "relation_type": "relX"},
        {"op": "concept_relationship.update", "id": CREL, "target_entity_id": CUSTOMER},
        {"op": "concept_relationship.delete", "id": CREL},
        {"op": "context.update", "id": sid("c1"), "role": "scope"},
        {"op": "group.update", "id": GROUP, "domain_card_id": None},
        {"op": "entity.update", "id": CUSTOMER, "group_id": None},
    ],
)
def test_every_semantic_change_moves_the_conceptual_hash(op):
    base = _apply(
        _grouped(),
        [
            {"op": "context.create", "id": sid("c1"), "card_id": CARD_A},
            {"op": "group.update", "id": GROUP, "domain_card_id": CARD_DOM},
            _crel(),
        ],
    )
    assert sm.semantic_hash(_apply(base, [op])) != sm.semantic_hash(base)


def test_accepted_provenance_is_in_the_hash_but_its_card_ids_are_not():
    base = _apply(_grouped(), [_inventory()])
    accepted = _apply(
        base, [{"op": "concept_relationship.update", "id": CREL, "inventory_fingerprint": "e" * 64}]
    )
    assert sm.semantic_hash(accepted) != sm.semantic_hash(base)
    detached = _apply(
        base, [{"op": "concept_relationship.update", "id": CREL, "detach_inventory": True}]
    )
    assert sm.semantic_hash(detached) != sm.semantic_hash(base)


def test_the_conceptual_hash_form_is_versioned_and_existing_hashes_stay():
    plain = _conceptual()  # no conceptual content: the pre-2.74 form
    assert "hash_form" not in sm.canonical(plain, include_card_refs=False)
    grouped = _grouped()
    assert sm.canonical(grouped, include_card_refs=False)["hash_form"] == "conceptual-1"
    assert "hash_form" not in sm.canonical(grouped)  # the stored document


# --------------------------------------------------------------------- copy, advisories


def test_copying_a_concept_copies_no_structure():
    state = _grouped()
    ops, idmap, external = sm.plan_copy(
        state, [CUSTOMER, ORDER], id_factory=iter([sid("copy", str(n)) for n in range(10)]).__next__
    )
    kinds = [o["op"] for o in ops]
    # A legacy relationship is not copied into a conceptual model (Q3).
    assert kinds == ["entity.create", "entity.create"]
    assert ops[0]["group_id"] == GROUP
    copied = _apply(state, ops)
    assert sm.blocking(sm.validate(copied)) == []
    assert external == [PLACES]  # named as not copied


def test_copying_concepts_copies_their_manual_relationships_only():
    ref = sid("ctx", "a")
    state = _apply(
        _conceptual(),
        [
            {"op": "context.create", "id": ref, "card_id": CARD_A},
            _crel(definition="Buys."),
            _inventory(id=sid("crel", "inv"), name="orders"),
            _crel(
                id=sid("crel", "ctx"), name="governs", source_entity_id=None, source_context_id=ref
            ),
        ],
    )
    ops, idmap, external = sm.plan_copy(
        state, [CUSTOMER, ORDER], id_factory=iter([sid("cp", str(n)) for n in range(20)]).__next__
    )
    made = [o for o in ops if o["op"] == "concept_relationship.create"]
    # Manual ones are copied (a context end stays: the copy is in this model);
    # an inventory-backed one never gains a second, fabricated copy (Q7).
    assert sorted(o["name"] for o in made) == ["governs", "places"]
    assert {o.get("origin", "manual") for o in made} == {"manual"}
    by_name = {o["name"]: o for o in made}
    assert by_name["places"]["source_entity_id"] == idmap[CUSTOMER]
    assert by_name["governs"]["source_context_id"] == ref
    assert not any(k.startswith("inventory_") and o.get(k) for o in made for k in o)
    assert external == [PLACES, sid("crel", "inv")]  # the legacy one too
    assert sm.blocking(sm.validate(_apply(state, ops))) == []


def test_conceptual_publish_advisories_are_information_only():
    state = _apply(
        _grouped(),
        [
            {"op": "group.create", "id": sid("empty"), "name": "Empty"},
            {
                "op": "trace.create",
                "entity_id": CUSTOMER,
                "card_id": CARD_A,
                "mapping_kind": "realizes_concept",
            },
        ],
    )
    findings = [f for f in sm.validate(state, for_publish=True) if f.phase == "advisory"]
    by_code = {f.code: f.object_ids for f in findings}
    assert by_code["DM_CONCEPT_UNTRACED"] == (ORDER,)
    assert by_code["DM_GROUP_EMPTY"] == (sid("empty"),)
    assert all(f.severity == "info" for f in findings)
    assert sm.blocking(sm.validate(state, for_publish=True)) == []


# --------------------------------------------------------------------- role registry

TYPES = {
    "DataObject",
    "BusinessCapability",
    "BusinessProcess",
    "GovService",
    "OrganizationalUnit",
    "Application",
    "Policy",
}
RELS = {
    "relProcessToDataObj": ("BusinessProcess", "DataObject"),
    "relGovServiceToDO": ("GovService", "DataObject"),
    "relNora2PolicyDataObject": ("Policy", "DataObject"),
    "relDataObjToDataDomain": ("DataObject", "DataDomain"),
}


def test_the_defaults_follow_the_live_metamodel():
    """Under NORA, DataDomain / BusinessContext / Organization are hidden: dropped."""
    roles = dm_roles.effective(None, TYPES, RELS)
    assert roles["concept_types"] == ["DataObject"]
    assert roles["domain_types"] == []
    assert "BusinessContext" not in roles["context_types"]
    assert "GovService" in roles["context_types"]
    # relGovServiceToDO is in the default (GA-2); a relation to a hidden type is not.
    assert roles["eligible_relation_types"] == ["relProcessToDataObj", "relGovServiceToDO"]
    assert roles["configured"] is False


def test_a_stored_registry_keeps_one_role_per_type_and_eligible_pairs_only():
    stored = {
        "concept_types": ["DataObject", "Ghost"],
        "domain_types": ["DataObject"],
        "context_types": ["BusinessProcess", "Policy"],
        "eligible_relation_types": ["relNora2PolicyDataObject", "relGovServiceToDO"],
    }
    roles = dm_roles.effective(stored, TYPES, RELS)
    assert roles["concept_types"] == ["DataObject"]
    assert roles["domain_types"] == []
    assert roles["context_types"] == ["BusinessProcess", "Policy"]
    assert roles["eligible_relation_types"] == ["relNora2PolicyDataObject"]
    assert dm_roles.role_of(roles, "Policy") == "context"
    assert dm_roles.role_of(roles, "Application") is None


def test_validation_names_every_problem():
    errors = dm_roles.validate(
        {
            "concept_types": ["DataObject", "Ghost"],
            "domain_types": ["DataObject"],
            "context_types": ["Application"],
            "eligible_relation_types": ["relGovServiceToDO", "relNope"],
        },
        TYPES,
        RELS,
    )
    assert [(e["field"], e["key"]) for e in errors] == [
        ("concept_types", "Ghost"),
        ("domain_types", "DataObject"),
        ("eligible_relation_types", "relGovServiceToDO"),
        ("eligible_relation_types", "relNope"),
    ]


@pytest.mark.parametrize(
    ("a", "b", "kind"),
    [
        ("concept", "concept", "concept-concept"),
        ("context", "concept", "concept-context"),
        ("concept", "context", "concept-context"),
        ("domain", "concept", "concept-domain"),
        ("context", "context", "context-context"),
    ],
)
def test_relation_kind_names_the_pair_whichever_way_it_runs(a, b, kind):
    assert discovery.relation_kind(a, b) == kind
