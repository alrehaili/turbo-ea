"""What a Data Model Designer command batch puts on the Security & admin log.

Pure: builds two semantic states by hand and compares the items
``command_items`` reads off their diff. No database.
"""

from __future__ import annotations

from dataclasses import replace

from app.services.audit_log import validate_details
from app.services.data_model.audit import command_items
from app.services.data_model.semantic import (
    Attribute,
    Entity,
    FkPair,
    Key,
    ModelState,
    Relationship,
    Trace,
    diff,
)


def _base() -> ModelState:
    s = ModelState(kind="logical")
    s.entities = {
        "c": Entity("c", "Customer", "A buyer."),
        "o": Entity("o", "Order", None),
    }
    s.attributes = {
        "c.id": Attribute("c.id", "c", "customer_id", "identifier", nullable=False, ordinal=0),
        "c.mail": Attribute("c.mail", "c", "email", "text", ordinal=1),
        "o.id": Attribute("o.id", "o", "order_id", "identifier", nullable=False, ordinal=0),
        "o.cid": Attribute("o.cid", "o", "customer_id", "identifier", nullable=False, ordinal=1),
    }
    s.keys = {
        "c.pk": Key("c.pk", "c", "primary", "pk_customer", ("c.id",)),
        "o.pk": Key("o.pk", "o", "primary", "pk_order", ("o.id",)),
    }
    s.relationships = {
        "places": Relationship(
            "places",
            "places",
            "c",
            "o",
            referenced_key_id="c.pk",
            fk_name="fk_places",
            fk=(FkPair("o.cid", "c.id"),),
        )
    }
    s.traces = {"t1": Trace("t1", "c", "card-1", "realizes_concept")}
    return s


def _items(before: ModelState, after: ModelState) -> list[dict]:
    return command_items(before, after, diff(before, after))


def test_no_change_gives_no_items():
    s = _base()
    assert _items(s, s.copy()) == []


def test_entity_added_with_its_attributes_and_keys_is_one_line():
    before = _base()
    after = before.copy()
    after.entities["p"] = Entity("p", "Product", None)
    after.attributes["p.id"] = Attribute("p.id", "p", "product_id", "identifier")
    after.keys["p.pk"] = Key("p.pk", "p", "primary", "pk_product", ("p.id",))
    after.traces["t2"] = Trace("t2", "p", "card-2", "described_by")
    assert _items(before, after) == [
        {"kind": "data_entity.added", "entity": "Product"},
        # A card link made for a new entity is listed: the entity line does not say it.
        {"kind": "data_trace.added", "entity": "Product", "mapping": "described_by"},
    ]


def test_entity_removed_takes_everything_of_it_along():
    before = _base()
    after = before.copy()
    del after.entities["o"]
    for aid in ("o.id", "o.cid"):
        del after.attributes[aid]
    del after.keys["o.pk"]
    del after.relationships["places"]
    assert _items(before, after) == [{"kind": "data_entity.removed", "entity": "Order"}]


def test_entity_removed_also_folds_its_card_links():
    before = _base()
    after = before.copy()
    del after.entities["c"]
    for aid in ("c.id", "c.mail"):
        del after.attributes[aid]
    del after.keys["c.pk"]
    del after.relationships["places"]
    del after.traces["t1"]
    assert _items(before, after) == [{"kind": "data_entity.removed", "entity": "Customer"}]


def test_entity_rename_and_definition():
    before = _base()
    after = before.copy()
    after.entities["c"] = Entity("c", "Client", "Someone who buys.")
    after.entities["o"] = Entity("o", "Order", "A purchase.")
    assert _items(before, after) == [
        {"kind": "data_entity.renamed", "old": "Customer", "new": "Client"},
        {
            "kind": "data_entity.changed",
            "entity": "Client",
            "property": "definition",
            "old": "A buyer.",
            "new": "Someone who buys.",
        },
        {
            "kind": "data_entity.changed",
            "entity": "Order",
            "property": "definition",
            "old": None,
            "new": "A purchase.",
        },
    ]


def test_long_definition_is_shortened():
    before = _base()
    after = before.copy()
    after.entities["c"] = Entity("c", "Customer", "x" * 500)
    (entry,) = _items(before, after)
    assert len(entry["new"]) == 200
    assert entry["new"].endswith("…")
    assert entry["new"][:199] == "x" * 199


def test_definition_at_the_limit_is_kept_whole():
    before = _base()
    after = before.copy()
    after.entities["c"] = Entity("c", "Customer", "y" * 200)
    (entry,) = _items(before, after)
    assert entry["new"] == "y" * 200


def test_attribute_added_removed_on_existing_entities():
    before = _base()
    after = before.copy()
    after.attributes["c.phone"] = Attribute("c.phone", "c", "phone", "text", ordinal=2)
    del after.attributes["c.mail"]
    assert _items(before, after) == [
        {
            "kind": "data_attribute.added",
            "attribute": "phone",
            "entity": "Customer",
            "type": "text",
        },
        {"kind": "data_attribute.removed", "attribute": "email", "entity": "Customer"},
    ]


def test_attribute_changes_name_each_property():
    before = _base()
    after = before.copy()
    after.attributes["c.mail"] = Attribute(
        "c.mail", "c", "email_address", "long_text", nullable=False, ordinal=1, definition="Mail"
    )
    assert _items(before, after) == [
        {
            "kind": "data_attribute.renamed",
            "entity": "Customer",
            "old": "email",
            "new": "email_address",
        },
        {
            "kind": "data_attribute.changed",
            "attribute": "email_address",
            "entity": "Customer",
            "property": "logical_type",
            "old": "text",
            "new": "long_text",
        },
        {
            "kind": "data_attribute.changed",
            "attribute": "email_address",
            "entity": "Customer",
            "property": "nullable",
            "old": True,
            "new": False,
        },
        {
            "kind": "data_attribute.changed",
            "attribute": "email_address",
            "entity": "Customer",
            "property": "definition",
            "old": None,
            "new": "Mail",
        },
    ]


def test_attribute_position_alone_is_not_reported():
    before = _base()
    after = before.copy()
    after.attributes["c.mail"] = replace(before.attributes["c.mail"], ordinal=0)
    after.attributes["c.id"] = replace(before.attributes["c.id"], ordinal=1)
    assert _items(before, after) == []


def test_keys_added_removed_and_changed():
    before = _base()
    after = before.copy()
    after.keys["c.ak"] = Key("c.ak", "c", "alternate", "ak_email", ("c.mail",))
    after.keys["c.pk"] = Key("c.pk", "c", "primary", "pk_client", ("c.id", "c.mail"))
    del after.keys["o.pk"]
    assert _items(before, after) == [
        {
            "kind": "data_key.added",
            "key": "ak_email",
            "entity": "Customer",
            "members": ["email"],
        },
        {"kind": "data_key.removed", "key": "pk_order", "entity": "Order"},
        {
            "kind": "data_key.changed",
            "key": "pk_client",
            "entity": "Customer",
            "property": "name",
            "old": "pk_customer",
            "new": "pk_client",
        },
        {
            "kind": "data_key.changed",
            "key": "pk_client",
            "entity": "Customer",
            "property": "members",
            "old": ["customer_id"],
            "new": ["customer_id", "email"],
        },
    ]


def test_relationship_added_and_removed():
    before = _base()
    after = before.copy()
    del after.relationships["places"]
    after.relationships["refers"] = Relationship("refers", "refers", "c", "c")
    assert _items(before, after) == [
        {
            "kind": "data_relationship.added",
            "relationship": "refers",
            "parent": "Customer",
            "child": "Customer",
        },
        {
            "kind": "data_relationship.removed",
            "relationship": "places",
            "parent": "Customer",
            "child": "Order",
        },
    ]


def test_relationship_to_a_new_entity_is_listed():
    before = _base()
    after = before.copy()
    after.entities["p"] = Entity("p", "Product", None)
    after.relationships["sells"] = Relationship("sells", "sells", "p", "o")
    assert _items(before, after) == [
        {"kind": "data_entity.added", "entity": "Product"},
        {
            "kind": "data_relationship.added",
            "relationship": "sells",
            "parent": "Product",
            "child": "Order",
        },
    ]


def test_relationship_changes_name_each_property():
    before = _base()
    before.keys["c.ak"] = Key("c.ak", "c", "alternate", "ak_email", ("c.mail",))
    after = before.copy()
    after.relationships["places"] = Relationship(
        "places",
        "makes",
        "c",
        "o",
        parent_min=0,
        parent_max=1,
        child_min=1,
        child_max=None,
        identifying=True,
        referenced_key_id="c.ak",
        fk_name="fk_makes",
        fk=(FkPair("o.cid", "c.mail"),),
    )
    items = _items(before, after)
    assert [(i["property"], i["old"], i["new"]) for i in items] == [
        ("name", "places", "makes"),
        ("parent_cardinality", "exactly one", "zero or one"),
        ("child_cardinality", "zero or many", "one or many"),
        ("identifying", False, True),
        ("referenced_key", "pk_customer", "ak_email"),
        ("fk_name", "fk_places", "fk_makes"),
        ("fk_columns", ["customer_id → customer_id"], ["customer_id → email"]),
    ]
    assert {i["kind"] for i in items} == {"data_relationship.changed"}
    assert {i["relationship"] for i in items} == {"makes"}


def test_relationship_referenced_key_cleared_reads_none():
    before = _base()
    after = before.copy()
    after.relationships["places"] = replace(before.relationships["places"], referenced_key_id=None)
    assert _items(before, after) == [
        {
            "kind": "data_relationship.changed",
            "relationship": "places",
            "property": "referenced_key",
            "old": "pk_customer",
            "new": None,
        }
    ]


def test_trace_removed_names_the_entity_not_the_card():
    before = _base()
    after = before.copy()
    del after.traces["t1"]
    items = _items(before, after)
    assert items == [
        {"kind": "data_trace.removed", "entity": "Customer", "mapping": "realizes_concept"}
    ]
    assert "card-1" not in str(items)


def test_every_item_passes_the_audit_contract():
    before = _base()
    after = before.copy()
    after.entities["c"] = Entity("c", "Client", None)
    after.keys["c.pk"] = Key("c.pk", "c", "primary", "pk_customer", ("c.id", "c.mail"))
    after.relationships["places"] = replace(before.relationships["places"], fk=())
    items = _items(before, after)
    assert len(items) == 4
    assert validate_details({"items": items}) == {"items": items}


def test_conceptual_item_kinds_cover_lifecycle_and_do_not_name_inventory_cards():
    from app.services.data_model.semantic import ConceptRelationship, ContextRef, EntityLink, Group

    before = ModelState(kind="conceptual")
    before.entities = {"e": Entity("e", "Supplier", None)}
    added = before.copy()
    added.groups["g"] = Group("g", "Supply", None, 0, "secret-domain-id")
    added.context_refs["c"] = ContextRef("c", "secret-card-id", "context", 0)
    added.links["l"] = EntityLink("l", "e", "target-model", "target-entity", "refines")
    added.concept_relationships["r"] = ConceptRelationship(
        "r", "uses", source_context_id="c", target_entity_id="e"
    )
    items = _items(before, added)
    assert {i["kind"] for i in items} == {
        "data_group.added",
        "data_context.added",
        "data_link.added",
        "data_concept_relationship.added",
    }
    assert validate_details({"items": items}) == {"items": items}
    assert "secret-card-id" not in str(items) and "secret-domain-id" not in str(items)
    changed = added.copy()
    changed.groups["g"] = replace(
        added.groups["g"],
        name="Suppliers",
        description="Definition",
        domain_card_id=None,
        ordinal=2,
    )
    changed.entities["e"] = replace(added.entities["e"], group_id="g")
    changed.context_refs["c"] = replace(added.context_refs["c"], role="scope")
    changed.links["l"] = replace(added.links["l"], to_revision_number=1)
    changed.concept_relationships["r"] = replace(
        added.concept_relationships["r"], name="needs", source_cardinality=None
    )
    items = _items(added, changed)
    assert {i["kind"] for i in items} >= {
        "data_group.renamed",
        "data_group.changed",
        "data_group.member_added",
        "data_context.changed",
        "data_link.changed",
        "data_concept_relationship.changed",
    }
    assert any(i.get("property") == "order" and i["old"] == 0 and i["new"] == 2 for i in items)
    assert validate_details({"items": items}) == {"items": items}
    removed = _items(added, before)
    assert {i["kind"] for i in removed} == {
        "data_group.removed",
        "data_context.removed",
        "data_link.removed",
    }
    assert validate_details({"items": removed}) == {"items": removed}


def test_inventory_relationship_accept_detach_and_redesign_have_distinct_audit_items():
    from app.services.data_model.semantic import ConceptRelationship

    before = ModelState(kind="conceptual")
    before.concept_relationships["r"] = ConceptRelationship(
        "r",
        "uses",
        source_entity_id="a",
        target_entity_id="b",
        origin="inventory",
        inventory_fingerprint="old",
    )
    accepted = before.copy()
    accepted.concept_relationships["r"] = replace(
        before.concept_relationships["r"], inventory_fingerprint="new"
    )
    assert _items(before, accepted) == [
        {"kind": "data_concept_relationship.accepted", "relationship": "uses"}
    ]
    detached = accepted.copy()
    detached.concept_relationships["r"] = replace(
        accepted.concept_relationships["r"], origin="manual", inventory_fingerprint=None
    )
    assert _items(accepted, detached) == [
        {"kind": "data_concept_relationship.detached", "relationship": "uses"}
    ]
    redesigned = detached.copy()
    redesigned.concept_relationships["r"] = replace(
        detached.concept_relationships["r"], target_entity_id="c"
    )
    assert _items(detached, redesigned) == [
        {"kind": "data_concept_relationship.redesigned", "relationship": "uses"}
    ]
    assert validate_details({"items": _items(detached, redesigned)})
