"""Deterministic synthetic fixtures for the Data Model Designer POC.

Synthetic Customer/Order data only. Ids are UUIDv5 of a namespace + path, so
every run (tests, benchmarks, renderer comparison) sees the same semantic ids.
"""

from __future__ import annotations

import random
import uuid

NS = uuid.UUID("6b1f7f0e-3c55-4c55-9a1f-0d6a2a0b7c11")


def sid(*parts: object) -> str:
    return str(uuid.uuid5(NS, "/".join(str(p) for p in parts)))


def _attr(entity: str, name: str, t: str, nullable: bool = False, definition=None) -> dict:
    return {
        "op": "attribute.create",
        "id": sid(entity, name),
        "entity_id": sid(entity),
        "name": name,
        "logical_type": t,
        "nullable": nullable,
        "definition": definition,
    }


def _entity(name: str, definition: str) -> dict:
    return {"op": "entity.create", "id": sid(name), "name": name, "definition": definition}


def _key(entity: str, kind: str, name: str, *members: str) -> dict:
    return {
        "op": "key.set",
        "id": sid(entity, "key", name),
        "entity_id": sid(entity),
        "kind": kind,
        "name": name,
        "members": [sid(entity, m) for m in members],
    }


def _rel(name, parent, child, key, pairs, pmin=1, pmax=1, cmin=0, cmax=None, ident=False):
    return {
        "op": "relationship.create",
        "id": sid("rel", name),
        "name": name,
        "parent_entity_id": sid(parent),
        "child_entity_id": sid(child),
        "parent_min": pmin,
        "parent_max": pmax,
        "child_min": cmin,
        "child_max": cmax,
        "identifying": ident,
        "referenced_key_id": sid(parent, "key", key),
        "fk_name": f"fk_{name}",
        "fk": [
            {"child_attribute_id": sid(child, c), "parent_attribute_id": sid(parent, p)}
            for c, p in pairs
        ],
    }


CUSTOMER_EXTRA = [
    ("first_name", "text"),
    ("last_name", "text"),
    ("display_name", "text"),
    ("phone", "text"),
    ("street", "text"),
    ("city", "text"),
    ("region", "text"),
    ("postal_code", "text"),
    ("country_code", "text"),
    ("birth_date", "date"),
    ("created_on", "timestamp"),
    ("credit_limit", "money"),
    ("loyalty_points", "integer"),
    ("is_active", "boolean"),
    ("preferred_language", "text"),
    ("tax_number", "text"),
]


def customer_order_ops() -> list[dict]:
    """The POC's minimum logical fixture, as one creation command."""
    ops = [
        _entity("Customer", "A party that buys products."),
        _entity("Order", "A request by a customer to buy products."),
        _entity("OrderLine", "One product line within an order."),
        _entity("Product", "Something offered for sale."),
        _entity("Segment", "A marketing grouping of customers."),
        _entity("SegmentMembership", "Associates a customer with a segment."),
        _entity("ReturnRequest", "A return of one order line."),
    ]
    # Customer: 20 attributes (PK, alternate key, self-reference FK, 16 others).
    ops += [
        _attr("Customer", "customer_id", "identifier"),
        _attr("Customer", "email", "text"),
        _attr("Customer", "parent_customer_id", "identifier", nullable=True),
        _attr("Customer", "customer_number", "text"),
    ]
    ops += [_attr("Customer", n, t, nullable=True) for n, t in CUSTOMER_EXTRA]
    ops += [
        _attr("Order", "order_id", "identifier"),
        _attr("Order", "customer_id", "identifier"),
        _attr("Order", "referrer_customer_id", "identifier", nullable=True),
        _attr("Order", "ordered_at", "timestamp"),
        _attr("Order", "total_amount", "money"),
        _attr("OrderLine", "order_id", "identifier"),
        _attr("OrderLine", "line_number", "integer"),
        _attr("OrderLine", "product_id", "identifier"),
        _attr("OrderLine", "quantity", "integer"),
        _attr("Product", "product_id", "identifier"),
        _attr("Product", "sku", "text"),
        _attr("Product", "name", "text"),
        _attr("Segment", "segment_id", "identifier"),
        _attr("Segment", "label", "text"),
        _attr("SegmentMembership", "customer_id", "identifier"),
        _attr("SegmentMembership", "segment_id", "identifier"),
        _attr("SegmentMembership", "joined_on", "date", nullable=True),
        _attr("ReturnRequest", "return_id", "identifier"),
        _attr("ReturnRequest", "order_id", "identifier"),
        _attr("ReturnRequest", "line_number", "integer"),
        _attr("ReturnRequest", "reason", "text", nullable=True),
    ]
    ops += [
        _key("Customer", "primary", "pk_customer", "customer_id"),
        _key("Customer", "alternate", "ak_customer_email", "email"),
        _key("Customer", "alternate", "ak_customer_number", "customer_number"),
        _key("Order", "primary", "pk_order", "order_id"),
        _key("OrderLine", "primary", "pk_order_line", "order_id", "line_number"),
        _key("Product", "primary", "pk_product", "product_id"),
        _key("Product", "alternate", "ak_product_sku", "sku"),
        _key("Segment", "primary", "pk_segment", "segment_id"),
        _key("SegmentMembership", "primary", "pk_segment_membership", "customer_id", "segment_id"),
        _key("ReturnRequest", "primary", "pk_return", "return_id"),
    ]
    ops += [
        # Two relationships between the same pair (Customer → Order).
        _rel("places", "Customer", "Order", "pk_customer", [("customer_id", "customer_id")]),
        _rel(
            "referred",
            "Customer",
            "Order",
            "pk_customer",
            [("referrer_customer_id", "customer_id")],
            pmin=0,
        ),
        # Self-reference, optional.
        _rel(
            "parent_of",
            "Customer",
            "Customer",
            "pk_customer",
            [("parent_customer_id", "customer_id")],
            pmin=0,
        ),
        # Identifying: OrderLine's PK includes order_id.
        _rel(
            "contains",
            "Order",
            "OrderLine",
            "pk_order",
            [("order_id", "order_id")],
            cmin=1,
            ident=True,
        ),
        _rel("ordered_as", "Product", "OrderLine", "pk_product", [("product_id", "product_id")]),
        # Associative entity resolving Customer ↔ Segment many-to-many.
        _rel(
            "member",
            "Customer",
            "SegmentMembership",
            "pk_customer",
            [("customer_id", "customer_id")],
            ident=True,
        ),
        _rel(
            "groups",
            "Segment",
            "SegmentMembership",
            "pk_segment",
            [("segment_id", "segment_id")],
            ident=True,
        ),
        # Ordered composite FK onto OrderLine's composite PK.
        _rel(
            "returns",
            "OrderLine",
            "ReturnRequest",
            "pk_order_line",
            [("order_id", "order_id"), ("line_number", "line_number")],
            cmax=1,
        ),
    ]
    return ops


def conceptual_ops() -> list[dict]:
    return [
        _entity("Customer (concept)", "Someone we sell to."),
        _entity("Order (concept)", "A purchase commitment."),
        {
            "op": "relationship.create",
            "id": sid("rel", "concept-places"),
            "name": "places",
            "parent_entity_id": sid("Customer (concept)"),
            "child_entity_id": sid("Order (concept)"),
            "parent_min": 1,
            "parent_max": 1,
            "child_min": 0,
            "child_max": None,
        },
    ]


def legacy_conceptual_state(ops: list[dict] | None = None):
    """The conceptual model :func:`conceptual_ops` describes, as one stored
    before 2.74.0: it holds a legacy relationship, which a conceptual model no
    longer creates (plan §11.8 Q3) but still loads, renames, deletes and undoes.
    Built the way the store loads it — rows first, the level rules only for the
    commands that follow (``ops``)."""
    from app.services.data_model import semantic

    state, _ = semantic.apply_ops(semantic.ModelState(kind="logical"), conceptual_ops())
    state.kind = "conceptual"
    if ops:
        state, _ = semantic.apply_ops(state, ops)
    return state


def scaled_ops(
    entities: int, attrs_per_entity: int, relationships: int, *, seed: int = 20261212
) -> list[dict]:
    """Deterministic large logical model: every entity gets an ``id`` PK.

    Relationship i links a random earlier entity (parent) to a later one
    (child) through a dedicated nullable FK attribute on the child, so the
    attribute count is ``entities * attrs_per_entity`` plus one per FK.
    """
    rnd = random.Random(seed)
    tag = f"scaled-{entities}-{attrs_per_entity}-{relationships}-{seed}"
    names = [f"Entity{n:04d}" for n in range(entities)]
    types = ["text", "integer", "decimal", "date", "timestamp", "boolean", "money"]
    ops: list[dict] = []
    for name in names:
        ops.append({"op": "entity.create", "id": sid(tag, name), "name": name, "definition": None})
        ops.append(
            {
                "op": "attribute.create",
                "id": sid(tag, name, "id"),
                "entity_id": sid(tag, name),
                "name": "id",
                "logical_type": "identifier",
                "nullable": False,
            }
        )
        for a in range(1, attrs_per_entity):
            ops.append(
                {
                    "op": "attribute.create",
                    "id": sid(tag, name, f"a{a}"),
                    "entity_id": sid(tag, name),
                    "name": f"attribute_{a:02d}",
                    "logical_type": rnd.choice(types),
                    "nullable": rnd.random() < 0.5,
                }
            )
        ops.append(
            {
                "op": "key.set",
                "id": sid(tag, name, "pk"),
                "entity_id": sid(tag, name),
                "kind": "primary",
                "name": f"pk_{name.lower()}",
                "members": [sid(tag, name, "id")],
            }
        )
    for r in range(relationships):
        child_idx = rnd.randrange(1, entities)
        parent_idx = rnd.randrange(0, child_idx)
        parent, child = names[parent_idx], names[child_idx]
        fk_attr = sid(tag, child, f"fk{r}")
        ops.append(
            {
                "op": "attribute.create",
                "id": fk_attr,
                "entity_id": sid(tag, child),
                "name": f"{parent.lower()}_id_{r}",
                "logical_type": "identifier",
                "nullable": True,
            }
        )
        ops.append(
            {
                "op": "relationship.create",
                "id": sid(tag, "rel", r),
                "name": f"rel_{r}",
                "parent_entity_id": sid(tag, parent),
                "child_entity_id": sid(tag, child),
                "parent_min": 0,
                "parent_max": 1,
                "child_min": 0,
                "child_max": None,
                "referenced_key_id": sid(tag, parent, "pk"),
                "fk": [
                    {"child_attribute_id": fk_attr, "parent_attribute_id": sid(tag, parent, "id")}
                ],
            }
        )
    return ops


def grid_layout(entity_ids: list[str], columns: int = 10) -> dict[str, dict]:
    return {
        eid: {"x": (i % columns) * 320.0, "y": (i // columns) * 420.0, "collapsed": False}
        for i, eid in enumerate(entity_ids)
    }
