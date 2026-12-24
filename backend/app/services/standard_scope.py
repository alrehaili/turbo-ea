"""Writing where a standard applies, and what a waiver is limited to (GovOrg).

The categories, usage roles and environments are the lists of the metamodel, so
an administrator who extends one extends it here too.

[FORK]
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation_type import RelationType
from app.models.tech_standard import StandardApplicability
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.deployment_compliance import (
    CATEGORY_FIELD,
    ENVIRONMENT_FIELD,
    ROLE_ATTRIBUTE,
)
from app.services.standard_rules import parse_version, same_version

TEXTS = ("version_from", "version_to", "product_category", "usage_role", "environment")


def _options(fields: Iterable[dict[str, Any]], key: str) -> list[dict[str, Any]]:
    for spec in fields:
        if spec.get("key") == key:
            return [
                {
                    "key": o["key"],
                    "label": o.get("label") or o["key"],
                    "translations": o.get("translations") or {},
                }
                for o in spec.get("options") or []
            ]
    return []


async def options(db: AsyncSession) -> dict[str, list[dict[str, Any]]]:
    """The lists a scope chooses from, with their translations."""
    schema = await db.scalar(
        select(CardType.fields_schema).where(
            CardType.key == semantics.type_key("technology_product")
        )
    )
    role = await db.scalar(
        select(RelationType.attributes_schema).where(
            RelationType.key == semantics.link_keys("deployment_product")[0]
        )
    )
    host = await db.scalar(
        select(RelationType.attributes_schema).where(
            RelationType.key == semantics.link_keys("application_host")[0]
        )
    )
    fields = [f for section in schema or [] for f in section.get("fields") or []]
    return {
        "categories": _options(fields, CATEGORY_FIELD),
        "usage_roles": _options(role or [], ROLE_ATTRIBUTE),
        "environments": [
            o for o in _options(host or [], ENVIRONMENT_FIELD) if o["key"] != "notSpecified"
        ],
    }


def _refuse(message: str) -> HTTPException:
    return HTTPException(422, message)


async def check_values(db: AsyncSession, values: dict[str, Any], scope: CardReadScope) -> None:
    """Refuse a category, role or environment outside its list, and a product
    that is not a readable Technology Product."""
    known = await options(db)
    for key, name in (
        ("product_category", "categories"),
        ("usage_role", "usage_roles"),
        ("environment", "environments"),
    ):
        value = values.get(key)
        if value is not None and value not in {o["key"] for o in known[name]}:
            raise _refuse(f"Unknown value for {key}: {value}")
    product_id = values.get("product_id")
    if product_id is not None:
        found = await db.scalar(
            select(Card.id).where(
                Card.id == product_id,
                Card.type == semantics.type_key("technology_product"),
                Card.status == "ACTIVE",
                *scope.where(Card, mode="module"),
            )
        )
        if found is None:
            raise HTTPException(404, "Technology product not found")


def _check_row(row: dict[str, Any]) -> None:
    if (row.get("product_id") is None) == (row.get("product_category") is None):
        raise _refuse("Choose a product or a product category, not both")
    low, high = row.get("version_from"), row.get("version_to")
    if not (low and high and same_version(low, high)):
        # A name such as "2019 R2" has no order, so it can only be matched whole.
        if any(v and parse_version(v) is None for v in (low, high)):
            raise _refuse(
                "A version range needs numbers. For one named version use it at both ends"
            )
        first, last = parse_version(low), parse_version(high)
        if first and last and first[: len(last)] > last:
            raise _refuse("The first version is after the last one")
    if row.get("valid_from") and row.get("valid_to") and row["valid_from"] > row["valid_to"]:
        raise _refuse("The first day is after the last one")


async def replace_scopes(
    db: AsyncSession, standard_id: uuid.UUID, rows: list[dict[str, Any]], scope: CardReadScope
) -> None:
    """Set the scopes of a standard. One about a product the caller may not see
    was not shown to them, so it is kept. Flushes, never commits."""
    for row in rows:
        for key in TEXTS:
            row[key] = (row.get(key) or "").strip() or None
        _check_row(row)
        await check_values(db, row, scope)
    current = list(
        (
            await db.execute(
                select(StandardApplicability).where(
                    StandardApplicability.standard_id == standard_id
                )
            )
        )
        .scalars()
        .all()
    )
    hidden = await scope.hidden_card_ids(db, [r.product_id for r in current], mode="module")
    for old in current:
        if old.product_id not in hidden:
            await db.delete(old)
    db.add_all(StandardApplicability(standard_id=standard_id, **row) for row in rows)
    await db.flush()


def scope_row(row: StandardApplicability, cards: dict[uuid.UUID, dict]) -> dict[str, Any]:
    return {
        "product": cards.get(row.product_id) if row.product_id else None,
        "product_category": row.product_category,
        "version_from": row.version_from,
        "version_to": row.version_to,
        "usage_role": row.usage_role,
        "environment": row.environment,
        "valid_from": row.valid_from.isoformat() if row.valid_from else None,
        "valid_to": row.valid_to.isoformat() if row.valid_to else None,
        "excluded": row.excluded,
    }
