"""Data Attribute cards for the NexaTech demo Data Objects ([FORK]).

The demo landscape ships Data Objects (Customer Data, Sales Order, …) but no
Data Attribute cards, so the Data Model Designer's *Import from inventory* had
nothing to turn into columns: every imported entity started empty. This seeder
gives each demo Data Object a handful of attribute cards and links them with
the Data Object → Data Attribute relation type, so an import has real columns
to propose.

It runs once per database (``seed_markers``), on ``SEED_DATA_MODELS`` or
``SEED_DEMO`` installs, and only adds:

* a Data Object it cannot find by name (renamed or deleted) is skipped;
* an attribute card that already exists by name is reused, not duplicated;
* a link that already exists is left alone.

Nothing is written when the Data Attribute card type, or every Data Object →
Data Attribute relation type, is missing or hidden on this install.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services.card_write_service import find_relation
from app.services.relation_orientation import orient_endpoints
from app.services.seed_markers import demo_seed_completed, mark_demo_seed_completed

SEEDER_KEY = "data_attributes"
OBJECT_TYPE = "DataObject"
ATTRIBUTE_TYPE = "DataAttribute"
# Preferred first: the TOGAF profile's type, then the NORA profile's.
RELATION_TYPES = ("relDataObjectToAttribute", "relNora2DataObjectDataAttribute")

# Data Object name -> (attribute name, description)
ATTRIBUTES: dict[str, tuple[tuple[str, str], ...]] = {
    "Product Master Data": (
        ("Part Number", "Unique engineering part number."),
        ("Part Revision", "Revision letter of the released part."),
        ("Product Description", "Short commercial description of the product."),
        ("Product Classification", "Classification code used for reporting."),
        ("Unit of Measure", "Base unit the product is stocked and sold in."),
    ),
    "Bill of Materials": (
        ("BOM Number", "Identifier of the bill of materials."),
        ("BOM Parent Part", "Part number the bill of materials builds."),
        ("BOM Component Part", "Part number of one component line."),
        ("BOM Component Quantity", "Quantity of the component per parent unit."),
        ("BOM View", "Engineering, manufacturing or service view."),
    ),
    "Customer Data": (
        ("Customer Number", "Unique customer account number."),
        ("Customer Name", "Legal name of the customer."),
        ("Customer Email", "Main contact e-mail address."),
        ("Billing Address", "Address invoices are sent to."),
        ("Payment Terms", "Agreed payment terms code."),
    ),
    "Sales Order": (
        ("Sales Order Number", "Unique sales order number."),
        ("Sales Order Date", "Date the order was placed."),
        ("Ordering Customer", "Customer number that placed the order."),
        ("Order Total Amount", "Total order value in the order currency."),
        ("Order Status", "Open, confirmed, shipped or closed."),
    ),
    "Purchase Order": (
        ("Purchase Order Number", "Unique purchase order number."),
        ("Supplier Number", "Supplier the order is placed with."),
        ("Purchase Order Date", "Date the order was issued."),
        ("Requested Delivery Date", "Date the goods are needed."),
        ("Purchase Order Amount", "Total order value in the order currency."),
    ),
    "Production Order": (
        ("Production Order Number", "Unique production order number."),
        ("Produced Part", "Part number being manufactured."),
        ("Planned Quantity", "Quantity planned for the order."),
        ("Production Start Date", "Scheduled start of production."),
        ("Work Center", "Work center the order runs on."),
    ),
    "Device Telemetry Data": (
        ("Telemetry Device ID", "Device the reading came from."),
        ("Reading Timestamp", "Time the reading was taken."),
        ("Sensor Type", "Temperature, humidity, vibration, voltage, …"),
        ("Reading Value", "Measured value."),
        ("Reading Unit", "Unit of the measured value."),
    ),
    "Firmware Binary": (
        ("Firmware Version", "Semantic version of the firmware image."),
        ("Target Hardware Model", "Hardware model the image runs on."),
        ("Image Checksum", "SHA-256 checksum of the image."),
        ("Signing Key ID", "Key the image was signed with."),
        ("Release Date", "Date the image was released."),
    ),
    "Test Results": (
        ("Test Run ID", "Unique identifier of the test run."),
        ("Tested Serial Number", "Serial number of the unit under test."),
        ("Test Procedure", "Procedure the run followed."),
        ("Test Outcome", "Pass or fail."),
        ("Test Timestamp", "Time the run finished."),
    ),
    "Quality Report": (
        ("Quality Report Number", "Unique quality report number."),
        ("Defect Code", "Code of the defect found."),
        ("Affected Part", "Part number the report concerns."),
        ("Severity", "Minor, major or critical."),
        ("Report Date", "Date the report was raised."),
    ),
    "Employee Data": (
        ("Employee Number", "Unique personnel number."),
        ("Employee Name", "Full name of the employee."),
        ("Employee Email", "Work e-mail address."),
        ("Hire Date", "Date the employee joined."),
        ("Job Title", "Current job title."),
        ("Department", "Organizational unit the employee belongs to."),
    ),
    "Financial Transaction": (
        ("Transaction ID", "Unique ledger transaction identifier."),
        ("Posting Date", "Date the transaction was posted."),
        ("General Ledger Account", "Account the amount is posted to."),
        ("Cost Center", "Cost center the amount is allocated to."),
        ("Transaction Amount", "Posted amount in the company currency."),
    ),
    "Inventory Record": (
        ("Stocked Part", "Part number held in stock."),
        ("Warehouse Location", "Warehouse and bin the stock is in."),
        ("Quantity on Hand", "Quantity currently in stock."),
        ("Reorder Point", "Quantity that triggers replenishment."),
        ("Last Count Date", "Date of the last physical count."),
    ),
    "IoT Device Registry": (
        ("Device ID", "Unique identifier of the device."),
        ("Device Serial Number", "Manufacturer serial number."),
        ("Device Model", "Hardware model of the device."),
        ("Installed Firmware Version", "Firmware version currently installed."),
        ("Registration Date", "Date the device was registered."),
    ),
    "Maintenance Record": (
        ("Maintenance Order Number", "Unique maintenance order number."),
        ("Maintained Asset", "Asset the work was done on."),
        ("Maintenance Type", "Preventive or corrective."),
        ("Maintenance Date", "Date the work was done."),
        ("Technician", "Technician who did the work."),
    ),
}


async def _relation_type(db: AsyncSession) -> RelationType | None:
    rows = (
        (
            await db.execute(
                select(RelationType).where(
                    RelationType.key.in_(RELATION_TYPES), RelationType.is_hidden.is_(False)
                )
            )
        )
        .scalars()
        .all()
    )
    by_key = {rt.key: rt for rt in rows}
    return next((by_key[k] for k in RELATION_TYPES if k in by_key), None)


async def seed_demo_data_attributes(db: AsyncSession) -> dict:
    """Link Data Attribute cards to the demo Data Objects once. The caller commits."""
    if await demo_seed_completed(db, SEEDER_KEY):
        return {"skipped": True, "reason": "already seeded"}
    attr_type = (
        await db.execute(select(CardType).where(CardType.key == ATTRIBUTE_TYPE))
    ).scalar_one_or_none()
    if attr_type is None or attr_type.is_hidden:
        return {"skipped": True, "reason": "the Data Attribute card type is not in use"}
    rt = await _relation_type(db)
    if rt is None:
        return {"skipped": True, "reason": "no Data Object → Data Attribute relation type in use"}

    objects = {
        c.name: c
        for c in (
            await db.execute(
                select(Card).where(
                    Card.type == OBJECT_TYPE,
                    Card.status == "ACTIVE",
                    Card.name.in_(list(ATTRIBUTES)),
                )
            )
        ).scalars()
    }
    if not objects:
        return {"skipped": True, "reason": "none of the demo Data Objects is present"}

    wanted = {name for name in objects for name, _ in ATTRIBUTES[name]}
    existing = {
        c.name: c
        for c in (
            await db.execute(select(Card).where(Card.type == ATTRIBUTE_TYPE, Card.name.in_(wanted)))
        ).scalars()
    }
    cards_created = links_created = 0
    for obj_name, obj in objects.items():
        for attr_name, description in ATTRIBUTES[obj_name]:
            card = existing.get(attr_name)
            if card is None:
                card = Card(
                    id=uuid.uuid4(),
                    type=ATTRIBUTE_TYPE,
                    name=attr_name,
                    description=description,
                    status="ACTIVE",
                    approval_status="APPROVED",
                    attributes={},
                    lifecycle={},
                )
                db.add(card)
                await db.flush()
                existing[attr_name] = card
                cards_created += 1
            source_id, target_id = await orient_endpoints(db, rt, obj.id, card.id)
            if await find_relation(db, rt.key, source_id, target_id) is not None:
                continue
            db.add(Relation(type=rt.key, source_id=source_id, target_id=target_id))
            await db.flush()
            links_created += 1

    await mark_demo_seed_completed(db, SEEDER_KEY)
    await db.flush()
    return {
        "skipped": False,
        "objects": len(objects),
        "cards_created": cards_created,
        "links_created": links_created,
    }
