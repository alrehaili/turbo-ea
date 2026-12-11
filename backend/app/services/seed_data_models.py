"""Sample data models for the Data Model Designer.

``SEED_DATA_MODELS=true`` (or ``SEED_DEMO=true``) installs three small logical
models on first startup, so ``/data-models`` has something to open:

* **Customer orders**: a composite, identifying key (order line) and an
  alternate key (customer e-mail);
* **Human resources**: a self-relationship (an employee's manager) and
  optional ends;
* **الخدمات الحكومية** (government services): Arabic names, to show text
  direction inside the left-to-right canvas.

Each model is built as ordinary semantic operations and checked by
``semantic.validate`` before anything is written, so a sample can never be a
model the editor itself would refuse. The seeder runs once per database
(``seed_markers``): deleting a sample never brings it back, and a model whose
name already exists is left alone.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.data_model import DataModel, DataModelView
from app.services.data_model import semantic, store
from app.services.seed_markers import demo_seed_completed, mark_demo_seed_completed

SEEDER_KEY = "data_models"

# (attribute key, name, logical type, nullable)
Attr = tuple[str, str, str, bool]


@dataclass(frozen=True)
class SampleEntity:
    key: str
    name: str
    definition: str
    attributes: tuple[Attr, ...]
    primary_key: tuple[str, ...]
    position: tuple[int, int]
    alternate_keys: tuple[tuple[str, ...], ...] = ()


@dataclass(frozen=True)
class SampleRelationship:
    name: str
    child: str
    parent: str
    # (child attribute key, parent attribute key), in the parent key's order
    fk: tuple[tuple[str, str], ...]
    parent_min: int = 1
    parent_max: int | None = 1
    child_min: int = 0
    child_max: int | None = None
    identifying: bool = False


@dataclass(frozen=True)
class SampleModel:
    name: str
    description: str
    entities: tuple[SampleEntity, ...]
    relationships: tuple[SampleRelationship, ...] = field(default=())
    kind: str = "logical"


SAMPLES: tuple[SampleModel, ...] = (
    SampleModel(
        name="Customer orders",
        description="Sample model: customers place orders for products, one line per product.",
        entities=(
            SampleEntity(
                "customer",
                "Customer",
                "A person or organisation that buys from us.",
                (
                    ("customer_id", "customer_id", "identifier", False),
                    ("name", "name", "text", False),
                    ("email", "email", "text", False),
                    ("created_at", "created_at", "timestamp", False),
                ),
                ("customer_id",),
                (60, 60),
                alternate_keys=(("email",),),
            ),
            SampleEntity(
                "order",
                "Order",
                "A customer's request to buy one or more products.",
                (
                    ("order_id", "order_id", "identifier", False),
                    ("customer_id", "customer_id", "identifier", False),
                    ("ordered_at", "ordered_at", "timestamp", False),
                    ("status", "status", "text", False),
                ),
                ("order_id",),
                (460, 60),
            ),
            SampleEntity(
                "product",
                "Product",
                "Something we sell.",
                (
                    ("product_id", "product_id", "identifier", False),
                    ("name", "name", "text", False),
                    ("unit_price", "unit_price", "money", False),
                ),
                ("product_id",),
                (60, 340),
            ),
            SampleEntity(
                "line",
                "Order line",
                "One product on an order, with its quantity.",
                (
                    ("order_id", "order_id", "identifier", False),
                    ("line_no", "line_no", "integer", False),
                    ("product_id", "product_id", "identifier", False),
                    ("quantity", "quantity", "integer", False),
                ),
                ("order_id", "line_no"),
                (460, 340),
            ),
        ),
        relationships=(
            SampleRelationship("places", "order", "customer", (("customer_id", "customer_id"),)),
            SampleRelationship(
                "contains",
                "line",
                "order",
                (("order_id", "order_id"),),
                child_min=1,
                identifying=True,
            ),
            SampleRelationship("is ordered as", "line", "product", (("product_id", "product_id"),)),
        ),
    ),
    SampleModel(
        name="Human resources",
        description="Sample model: employees work in departments and report to a manager.",
        entities=(
            SampleEntity(
                "department",
                "Department",
                "An organisational unit.",
                (
                    ("department_id", "department_id", "identifier", False),
                    ("name", "name", "text", False),
                ),
                ("department_id",),
                (60, 60),
            ),
            SampleEntity(
                "employee",
                "Employee",
                "A person employed by the organisation.",
                (
                    ("employee_id", "employee_id", "identifier", False),
                    ("department_id", "department_id", "identifier", False),
                    ("manager_id", "manager_id", "identifier", True),
                    ("full_name", "full_name", "text", False),
                    ("hire_date", "hire_date", "date", False),
                ),
                ("employee_id",),
                (460, 60),
            ),
            SampleEntity(
                "position",
                "Position",
                "A role an employee holds, with its grade.",
                (
                    ("position_id", "position_id", "identifier", False),
                    ("employee_id", "employee_id", "identifier", True),
                    ("title", "title", "text", False),
                    ("grade", "grade", "integer", True),
                ),
                ("position_id",),
                (460, 380),
            ),
        ),
        relationships=(
            SampleRelationship(
                "works in", "employee", "department", (("department_id", "department_id"),)
            ),
            SampleRelationship(
                "reports to",
                "employee",
                "employee",
                (("manager_id", "employee_id"),),
                parent_min=0,
            ),
            SampleRelationship(
                "holds",
                "position",
                "employee",
                (("employee_id", "employee_id"),),
                parent_min=0,
                child_max=1,
            ),
        ),
    ),
    SampleModel(
        name="الخدمات الحكومية",
        description="نموذج تجريبي: جهات حكومية تقدم خدمات يطلبها المستفيدون.",
        entities=(
            SampleEntity(
                "agency",
                "الجهة الحكومية",
                "جهة تقدم خدمة أو أكثر.",
                (
                    ("agency_id", "رقم_الجهة", "identifier", False),
                    ("name", "اسم_الجهة", "text", False),
                ),
                ("agency_id",),
                (60, 60),
            ),
            SampleEntity(
                "service",
                "الخدمة",
                "خدمة تقدمها جهة حكومية.",
                (
                    ("service_id", "رقم_الخدمة", "identifier", False),
                    ("agency_id", "رقم_الجهة", "identifier", False),
                    ("name", "اسم_الخدمة", "text", False),
                    ("fee", "الرسوم", "money", True),
                ),
                ("service_id",),
                (460, 60),
            ),
            SampleEntity(
                "request",
                "الطلب",
                "طلب يقدمه مستفيد للحصول على خدمة.",
                (
                    ("request_id", "رقم_الطلب", "identifier", False),
                    ("service_id", "رقم_الخدمة", "identifier", False),
                    ("submitted_at", "تاريخ_التقديم", "timestamp", False),
                    ("status", "الحالة", "text", False),
                ),
                ("request_id",),
                (460, 340),
            ),
        ),
        relationships=(
            SampleRelationship("تقدم", "service", "agency", (("agency_id", "agency_id"),)),
            SampleRelationship("يُطلب عبر", "request", "service", (("service_id", "service_id"),)),
        ),
    ),
)


def build(sample: SampleModel) -> tuple[semantic.ModelState, dict[str, dict]]:
    """The sample as a validated semantic state plus its view layout.

    Raises ``ValueError`` when the sample would not pass structural validation.
    """
    ids: dict[str, str] = {}

    def oid(*parts: str) -> str:
        return ids.setdefault("/".join(parts), str(uuid.uuid4()))

    ops: list[dict] = []
    layout: dict[str, dict] = {}
    for e in sample.entities:
        eid = oid("e", e.key)
        ops.append({"op": "entity.create", "id": eid, "name": e.name, "definition": e.definition})
        for akey, name, logical_type, nullable in e.attributes:
            ops.append(
                {
                    "op": "attribute.create",
                    "id": oid("a", e.key, akey),
                    "entity_id": eid,
                    "name": name,
                    "logical_type": logical_type,
                    "nullable": nullable,
                }
            )
        ops.append(
            {
                "op": "key.set",
                "id": oid("k", e.key, "pk"),
                "entity_id": eid,
                "kind": "primary",
                "name": f"PK_{e.name}",
                "members": [oid("a", e.key, m) for m in e.primary_key],
            }
        )
        for n, members in enumerate(e.alternate_keys, start=1):
            ops.append(
                {
                    "op": "key.set",
                    "id": oid("k", e.key, f"ak{n}"),
                    "entity_id": eid,
                    "kind": "alternate",
                    "name": f"AK{n}_{e.name}",
                    "members": [oid("a", e.key, m) for m in members],
                }
            )
        layout[eid] = {"x": e.position[0], "y": e.position[1], "collapsed": False}
    for r in sample.relationships:
        ops.append(
            {
                "op": "relationship.create",
                "name": r.name,
                "parent_entity_id": oid("e", r.parent),
                "child_entity_id": oid("e", r.child),
                "parent_min": r.parent_min,
                "parent_max": r.parent_max,
                "child_min": r.child_min,
                "child_max": r.child_max,
                "identifying": r.identifying,
                "referenced_key_id": oid("k", r.parent, "pk"),
                "fk": [
                    {
                        "child_attribute_id": oid("a", r.child, c),
                        "parent_attribute_id": oid("a", r.parent, p),
                    }
                    for c, p in r.fk
                ],
            }
        )
    state, _created = semantic.apply_ops(semantic.ModelState(kind=sample.kind), ops)
    errors = semantic.blocking(semantic.validate(state))
    if errors:
        detail = "; ".join(f"{f.code}: {f.message}" for f in errors)
        raise ValueError(f"Sample data model {sample.name!r} is invalid: {detail}")
    return state, layout


async def seed_sample_data_models(db: AsyncSession) -> dict:
    """Install the sample models once per database. The caller commits."""
    if await demo_seed_completed(db, SEEDER_KEY):
        return {"skipped": True, "reason": "already seeded"}
    existing = set((await db.execute(select(DataModel.name))).scalars())
    created: list[str] = []
    for sample in SAMPLES:
        if sample.name in existing:
            continue
        state, layout = build(sample)
        model = DataModel(
            name=sample.name,
            kind=sample.kind,
            description=sample.description,
            revision=1,
        )
        db.add(model)
        await db.flush()
        await store.persist(db, model.id, semantic.ModelState(kind=sample.kind), state)
        db.add(DataModelView(model_id=model.id, name="Main", elements=layout))
        created.append(sample.name)
    await mark_demo_seed_completed(db, SEEDER_KEY)
    await db.flush()
    return {"skipped": False, "created": created}
