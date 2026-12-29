"""The rules of a rationalization assessment.

An assessment is the one place a TIME decision is made. Completing it writes
each decision to the application's card and then locks the assessment; it can
be reopened. The annual cost is never entered here: while an assessment is
open it is read from the card, and completing keeps the amount of that day.

Nothing here commits: the route does, once.

[FORK FEATURE]
"""

from __future__ import annotations

import uuid
from collections.abc import Collection, Iterable
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.benefit import DECISION_RATIONALIZATION, Benefit
from app.models.card import Card
from app.models.card_type import CardType
from app.models.rationalization import (
    AssessmentDecision,
    RationalizationAssessment,
    RationalizationHistory,
)
from app.models.user import User
from app.services import card_write_service, semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports import time_fit
from app.services.permission_service import PermissionService

APPLICATION = "Application"
OPEN_STATUSES = ("draft", "active")

#: Where an assessment may go from each status. A closed one is reopened as active.
TRANSITIONS: dict[str, tuple[str, ...]] = {
    "draft": ("active", "completed", "archived"),
    "active": ("completed", "archived"),
    "completed": ("active", "archived"),
    "archived": ("active",),
}

#: What the history says the value of. Any other field is only named: a long
#: text would repeat the record, and a linked card may be hidden from a reader.
PLAIN_FIELDS = frozenset(
    {"name", "status", "target_savings", "time_decision", "planned_savings", "progress"}
)
MONEY_FIELDS = frozenset({"target_savings", "planned_savings"})


def refuse(status: int, code: str, message: str, **extra: Any) -> HTTPException:
    return HTTPException(status, {"code": code, "message": message, **extra})


def is_open(assessment: RationalizationAssessment) -> bool:
    return assessment.status in OPEN_STATUSES


def require_open(assessment: RationalizationAssessment) -> None:
    if not is_open(assessment):
        raise refuse(
            409, "assessment_closed", "This assessment is closed. Reopen it to change a decision"
        )


async def lock_assessment(
    db: AsyncSession, assessment_id: uuid.UUID
) -> RationalizationAssessment | None:
    """The assessment, held until the request ends, so that two writers cannot
    add the same application twice or decide on it while it is being closed."""
    return await db.scalar(
        select(RationalizationAssessment)
        .where(RationalizationAssessment.id == assessment_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


# --------------------------------------------------------------------------- #
# History                                                                      #
# --------------------------------------------------------------------------- #
def record(
    db: AsyncSession,
    user: User,
    assessment_id: uuid.UUID,
    action: str,
    *,
    card_id: uuid.UUID | None = None,
    changes: dict[str, dict] | None = None,
) -> None:
    db.add(
        RationalizationHistory(
            assessment_id=assessment_id,
            card_id=card_id,
            action=action,
            changes=changes or None,
            actor_id=user.id,
        )
    )


def apply_changes(row: Any, data: dict[str, Any]) -> dict[str, dict]:
    """Set ``data`` on ``row`` and return what changed, as the history keeps it."""
    changes: dict[str, dict] = {}
    for key, new in data.items():
        old = getattr(row, key)
        if old == new:
            continue
        setattr(row, key, new)
        changes[key] = {"old": old, "new": new} if key in PLAIN_FIELDS else {}
    return changes


# --------------------------------------------------------------------------- #
# Checks                                                                       #
# --------------------------------------------------------------------------- #
async def check_cards(
    db: AsyncSession,
    *,
    card_id: uuid.UUID,
    application: uuid.UUID | None = None,
    successor: uuid.UUID | None = None,
    initiative: uuid.UUID | None = None,
) -> None:
    """The cards a decision newly names are of the kind their place asks for.

    ``card_id`` is the application the decision is about. The caller has
    already checked that the reader may see each card.
    """
    if successor is not None and successor == card_id:
        raise refuse(422, "own_successor", "An application cannot be its own successor")
    wanted = {
        application: ("not_an_application", (APPLICATION,)),
        successor: ("successor_not_an_application", (APPLICATION,)),
        initiative: ("not_an_initiative", semantics.type_keys("delivery")),
    }
    wanted.pop(None, None)
    if not wanted:
        return
    rows = await db.execute(select(Card.id, Card.type, Card.status).where(Card.id.in_(wanted)))
    found = {row.id: row for row in rows}
    for cid, (code, types) in wanted.items():
        row = found.get(cid)
        if row is None or row.type not in types:
            raise refuse(422, code, f"This card must be of type {' or '.join(types)}")
        if row.status != "ACTIVE":
            raise refuse(422, "card_archived", "An archived card cannot be chosen")


async def check_not_listed(db: AsyncSession, assessment_id: uuid.UUID, card_id: uuid.UUID) -> None:
    listed = await db.scalar(
        select(AssessmentDecision.id)
        .where(
            AssessmentDecision.assessment_id == assessment_id,
            AssessmentDecision.card_id == card_id,
        )
        .limit(1)
    )
    if listed is not None:
        raise refuse(409, "already_listed", "This application is already in the assessment")


async def check_no_benefit(db: AsyncSession, decision_ids: Collection[uuid.UUID]) -> None:
    """A benefit names the decision it follows from; deleting one would leave
    the other pointing at nothing."""
    if not decision_ids:
        return
    named = await db.scalar(
        select(Benefit.id)
        .where(
            Benefit.decision_kind == DECISION_RATIONALIZATION,
            Benefit.decision_id.in_(decision_ids),
        )
        .limit(1)
    )
    if named is not None:
        raise refuse(409, "named_by_benefit", "A benefit in the register is based on this decision")


async def decision_ids(db: AsyncSession, assessment_id: uuid.UUID) -> list[uuid.UUID]:
    rows = await db.scalars(
        select(AssessmentDecision.id).where(AssessmentDecision.assessment_id == assessment_id)
    )
    return list(rows)


async def may_delete(db: AsyncSession, user: User, assessment: RationalizationAssessment) -> bool:
    """Whoever created an assessment, or an administrator."""
    return assessment.created_by == user.id or await PermissionService.has_app_permission(
        db, user, "admin.settings"
    )


# --------------------------------------------------------------------------- #
# Facts read from the application's card                                       #
# --------------------------------------------------------------------------- #
def _number(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def annual_cost(card: Any) -> float | None:
    return _number((card.attributes or {}).get(semantics.field_key("annual_cost")))


async def load_cards(db: AsyncSession, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, Card]:
    wanted = set(ids)
    if not wanted:
        return {}
    rows = await db.scalars(select(Card).where(Card.id.in_(wanted)))
    return {card.id: card for card in rows}


def card_facts(card: Card, *, show_costs: bool) -> dict[str, Any]:
    """What the deciders need from the card itself. The fit scores and the
    proposal exist only where the metamodel records them."""
    attributes = card.attributes or {}
    facts: dict[str, Any] = {
        "annual_cost": annual_cost(card) if show_costs else None,
        "cost_basis": (
            attributes.get(semantics.field_key("cost_basis"))
            if show_costs and semantics.is_govorg()
            else None
        ),
        "business_fit": None,
        "technical_fit": None,
        "proposal": None,
    }
    if semantics.is_govorg():
        business = time_fit.score(attributes.get("businessFit"))
        technical = time_fit.score(attributes.get("technicalFit"))
        facts.update(
            business_fit=business,
            technical_fit=technical,
            proposal=time_fit.propose(business, technical, time_fit.LOW_MAX, time_fit.HIGH_MIN),
        )
    return facts


# --------------------------------------------------------------------------- #
# Completing                                                                   #
# --------------------------------------------------------------------------- #
async def _records_decision(db: AsyncSession, field: str) -> bool:
    schema = await db.scalar(select(CardType.fields_schema).where(CardType.key == APPLICATION))
    return any(
        entry.get("key") == field
        for section in schema or []
        for entry in section.get("fields") or []
    )


async def close(
    db: AsyncSession,
    user: User,
    scope: CardReadScope,
    assessment: RationalizationAssessment,
    *,
    write_cards: bool,
) -> int:
    """Keep the cost of the day on every decision and, when the assessment is
    completed, write each decision to its card. Returns how many cards changed.

    An undecided or archived application and a card the user may not see are
    left as they are. The card's own write rules apply, approval included.
    """
    rows = await db.scalars(
        select(AssessmentDecision)
        .where(AssessmentDecision.assessment_id == assessment.id)
        .order_by(AssessmentDecision.created_at)
    )
    decisions = list(rows)
    cards = await load_cards(db, (d.card_id for d in decisions))
    for decision in decisions:
        decision.annual_cost = annual_cost(cards[decision.card_id])

    field = semantics.field_key("time_decision")
    if not write_cards or not await _records_decision(db, field):
        return 0
    hidden = await scope.hidden_card_ids(db, set(cards), mode="module")
    changing = [
        (cards[d.card_id], d.time_decision)
        for d in decisions
        if d.time_decision != "undecided"
        and d.card_id not in hidden
        and cards[d.card_id].status == "ACTIVE"
        and (cards[d.card_id].attributes or {}).get(field) != d.time_decision
    ]
    denied = [
        card.name
        for card, _ in changing
        if not await PermissionService.check_permission(
            db, user, "inventory.edit", card.id, "card.edit", card_type_key=card.type
        )
    ]
    if denied:
        raise refuse(
            403,
            "cannot_edit_cards",
            f"Completing writes the decision to each card, and you cannot edit: "
            f"{', '.join(denied[:5])}",
            cards=", ".join(denied[:5]),
        )
    actor = card_write_service.WriteActor.from_user(user)
    for card, value in changing:
        await card_write_service.update_card(
            db, actor, card, {"attributes": {**(card.attributes or {}), field: value}}
        )
    return len(changing)


async def totals(db: AsyncSession, scope: CardReadScope) -> dict[uuid.UUID, tuple[int, float]]:
    """Per assessment, the decisions on readable cards and their planned savings."""
    rows = await db.execute(
        select(
            AssessmentDecision.assessment_id,
            func.count(AssessmentDecision.id),
            func.coalesce(func.sum(AssessmentDecision.planned_savings), 0.0),
        )
        .join(Card, Card.id == AssessmentDecision.card_id)
        .where(*scope.where(Card, mode="module"))
        .group_by(AssessmentDecision.assessment_id)
    )
    return {aid: (count, float(savings)) for aid, count, savings in rows}


async def portfolio(
    db: AsyncSession, user: User, scope: CardReadScope, *, low_max: int, high_min: int
) -> dict[str, Any]:
    """Every application with its proposal and recorded decision, and the open
    assessments it is part of."""
    found = await time_fit.rationalization(db, user, scope, low_max=low_max, high_min=high_min)
    rows = await db.execute(
        select(
            AssessmentDecision.card_id,
            RationalizationAssessment.id,
            RationalizationAssessment.name,
        )
        .join(
            RationalizationAssessment,
            RationalizationAssessment.id == AssessmentDecision.assessment_id,
        )
        .where(RationalizationAssessment.status.in_(OPEN_STATUSES))
        .order_by(RationalizationAssessment.created_at.desc())
    )
    under_way: dict[str, list[dict[str, str]]] = {}
    for card_id, aid, name in rows:
        under_way.setdefault(str(card_id), []).append({"id": str(aid), "name": name})
    for application in found["applications"]:
        application["assessments"] = under_way.get(application["id"], [])
    return found


def visible_changes(changes: dict | None, *, show_costs: bool) -> dict:
    """The changes without the amounts a reader may not see: the field is named."""
    return {
        key: {} if key in MONEY_FIELDS and not show_costs else value
        for key, value in (changes or {}).items()
    }
