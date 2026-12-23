"""Which cost values a person may enter, change or clear.

Reading is ``cost_redaction``'s side of the same rule. There is one cost
permission, ``costs.view``, with ``card.view_costs`` on a stakeholder role as
its per-card form. It opens the amounts; it never grants an edit by itself. So
a cost value takes both: the permission to edit the card or relation, which
the caller has already asked for, and the permission to see its costs, asked
here.

* On an **existing** card or relation the stored amounts are kept and the rest
  of the edit goes through (``cost_field_filter.keep_stored_cost_values``).
* On a **new** one there is nothing to keep, so a request that carries an
  amount is refused. Dropping it silently would lose what the person typed.

A relation's costs follow its **source** card, as when reading.
"""

from __future__ import annotations

import uuid
from collections.abc import Collection
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card_type import CardType
from app.models.relation_type import RelationType
from app.models.user import User
from app.services.cost_field_filter import (
    cost_field_keys_from_card_schema,
    cost_field_keys_from_relation_schema,
)
from app.services.permission_service import PermissionService

COST_EDIT_DENIED = "You are not allowed to enter or change cost values here"


async def closed_card_costs(
    db: AsyncSession, user: User, type_key: str, card_id: uuid.UUID | None = None
) -> frozenset[str]:
    """The cost fields of ``type_key`` this person may not write on the card,
    or on a new card of the type when ``card_id`` is None."""
    schema = await db.scalar(select(CardType.fields_schema).where(CardType.key == type_key))
    keys = cost_field_keys_from_card_schema(schema)
    if not keys:
        return keys
    if card_id is not None:
        allowed = await PermissionService.can_view_costs(db, user, card_id)
    else:
        allowed = await PermissionService.has_app_permission(
            db, user, "costs.view", card_type_key=type_key
        )
    return frozenset() if allowed else keys


async def closed_relation_costs(
    db: AsyncSession, user: User, type_key: str, source_id: uuid.UUID
) -> frozenset[str]:
    """The cost attributes of a relation this person may not write."""
    schema = await db.scalar(
        select(RelationType.attributes_schema).where(RelationType.key == type_key)
    )
    keys = cost_field_keys_from_relation_schema(schema)
    if not keys or await PermissionService.can_view_costs(db, user, source_id):
        return frozenset()
    return keys


def carries_costs(attributes: Any, closed: Collection[str]) -> bool:
    """True when ``attributes`` holds an amount in one of the ``closed`` keys."""
    return isinstance(attributes, dict) and any(attributes.get(k) not in (None, "") for k in closed)


def refuse_costs(attributes: Any, closed: Collection[str]) -> None:
    """403 when a new card or relation would carry an amount it may not."""
    if carries_costs(attributes, closed):
        raise HTTPException(403, COST_EDIT_DENIED)
