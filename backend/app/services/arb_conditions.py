"""Conditions of a board approval: entry, start, waiver and closure (WP-2, FC05-24-R02).

The work on a condition runs through ``decision_implementation``. This module adds
what only a condition has: it is entered with the decision, it can be waived by the
authority that decides, and its closure is measured.

Helpers flush at most and never commit.

[FORK]
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.arb_condition import ArbCondition
from app.models.arb_review import ArbReview
from app.models.decision_implementation import (
    BASIS_RECORDED,
    BASIS_WITH_DECISION,
    DECISION_CONDITION,
    STATUS_SUBMITTED,
    STATUS_VERIFIED,
    DecisionImplementation,
)
from app.models.governance_transition import INSTRUMENT_CONDITION
from app.models.todo import Todo
from app.models.user import User
from app.services import arb_status, todo_service
from app.services import decision_implementation as impl_service
from app.services.card_read_scope import CardReadScope
from app.services.governance_transitions import LifecycleError, record_transition
from app.services.govorg_reports.change import ALIGNMENT_CRITERIA
from app.services.permission_service import PermissionService
from app.services.todo_service import TodoActor

#: States of a condition. ``overdue`` is a mark beside them, never a state.
PROPOSED = "proposed"
OPEN = "open"
AWAITING = "awaiting_verification"
CLOSED = "closed"
WAIVED = "waived"
REPLACED = "replaced"


@dataclass(frozen=True)
class NewCondition:
    text: str | None
    evidence_required: str | None
    owner_id: uuid.UUID | None
    due_date: date | None
    criterion: str | None = None


@dataclass(frozen=True)
class Tracked:
    """A condition with its work."""

    condition: ArbCondition
    impl: DecisionImplementation | None
    actions: Sequence[Todo] = ()


def _text(value: str | None) -> str | None:
    return (value or "").strip() or None


def _actor(user: User) -> TodoActor:
    return TodoActor(user_id=user.id, display_name=user.display_name)


async def _check_owner(db: AsyncSession, review: ArbReview, owner_id: uuid.UUID) -> None:
    """The owner works on the condition here, so the account must see it."""
    owner = await db.get(User, owner_id)
    sees = (
        owner is not None
        and owner.is_active
        and await PermissionService.check_permission(db, owner, "arb.view")
    )
    if sees and owner is not None and review.subject_card_id is not None:
        scope = await CardReadScope.load(db, owner)
        sees = bool(await scope.readable_card_ids(db, [review.subject_card_id], mode="module"))
    if not sees:
        raise LifecycleError(
            422,
            "condition_owner_no_access",
            "The owner of a condition needs an active account that can open this review",
        )


async def add(
    db: AsyncSession, review: ArbReview, given: Sequence[NewCondition], earliest: date
) -> list[ArbCondition]:
    """Keep the conditions of a decision; at least one, each complete."""
    if not given:
        raise LifecycleError(
            422, "conditions_required", "An approval with conditions needs at least one condition"
        )
    out = []
    for position, new in enumerate(given):
        text, evidence = _text(new.text), _text(new.evidence_required)
        if text is None or evidence is None or new.owner_id is None or new.due_date is None:
            raise LifecycleError(
                422,
                "condition_incomplete",
                "A condition needs a text, the expected evidence, an owner and a due date",
            )
        if new.due_date < earliest:
            raise LifecycleError(
                422, "condition_due_date", "A condition cannot be due before the decision"
            )
        if new.criterion is not None and new.criterion not in ALIGNMENT_CRITERIA:
            raise LifecycleError(422, "unknown_criterion", f"Unknown criterion: {new.criterion}")
        await _check_owner(db, review, new.owner_id)
        row = ArbCondition(
            review_id=review.id,
            position=position,
            text=text,
            evidence_required=evidence,
            criterion=new.criterion,
            owner_id=new.owner_id,
            due_date=new.due_date,
        )
        row.review = review
        db.add(row)
        out.append(row)
    await db.flush()
    return out


async def of_reviews(
    db: AsyncSession, review_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, list[Tracked]]:
    """The conditions of each review that has any, in their order."""
    ids = list(review_ids)
    if not ids:
        return {}
    rows = await db.execute(
        select(ArbCondition)
        .where(ArbCondition.review_id.in_(ids))
        .order_by(ArbCondition.position, ArbCondition.id)
    )
    conditions = list(rows.scalars().all())
    if not conditions:
        return {}
    held = [c.id for c in conditions]
    impls = await db.execute(
        select(DecisionImplementation).where(
            DecisionImplementation.decision_kind == DECISION_CONDITION,
            DecisionImplementation.decision_id.in_(held),
        )
    )
    by_id = {i.decision_id: i for i in impls.scalars().all()}
    todos = await db.execute(
        select(Todo)
        .where(Todo.source_kind == DECISION_CONDITION, Todo.source_id.in_(held))
        .order_by(Todo.created_at)
    )
    actions: dict[uuid.UUID | None, list[Todo]] = {}
    for todo in todos.scalars().all():
        actions.setdefault(todo.source_id, []).append(todo)
    out: dict[uuid.UUID, list[Tracked]] = {}
    for c in conditions:
        out.setdefault(c.review_id, []).append(
            Tracked(c, by_id.get(c.id), tuple(actions.get(c.id, ())))
        )
    return out


async def discard(db: AsyncSession, review: ArbReview) -> None:
    """The recorded decision was returned: its conditions were never decided."""
    for tracked in (await of_reviews(db, [review.id])).get(review.id, []):
        await db.delete(tracked.condition)


async def start(db: AsyncSession, review: ArbReview, user: User) -> None:
    """Open the work on every condition of an approval in force. Also used when
    a decision is in force again, so what is there already stays."""
    basis = BASIS_RECORDED if arb_status.entered_later(review) else BASIS_WITH_DECISION
    for tracked in (await of_reviews(db, [review.id])).get(review.id, []):
        condition = tracked.condition
        if condition.waived_at is not None:
            continue
        if tracked.impl is None:
            await impl_service.approve_with_due_date(
                db, DECISION_CONDITION, condition.id, condition.due_date, user.id, basis=basis
            )
        ctx = await impl_service.context(db, DECISION_CONDITION, condition)
        if ctx.actions or (ctx.impl is not None and ctx.impl.status == STATUS_VERIFIED):
            continue
        await impl_service.create_action(
            db,
            _actor(user),
            ctx,
            description=condition.text,
            assigned_to=condition.owner_id,
            due_date=ctx.impl.due_date if ctx.impl else condition.due_date,
        )


async def _close_todos(db: AsyncSession, actions: Iterable[Todo], user: User) -> None:
    """Take the open to-dos off their owners' lists; finished ones stay."""
    for todo in actions:
        if todo.status != "done":
            await todo_service.delete_todo(db, _actor(user), todo, allow_decision_action=True)


async def stop(db: AsyncSession, review: ArbReview, user: User) -> None:
    """The approval is no longer in force: nobody owes its open conditions."""
    for tracked in (await of_reviews(db, [review.id])).get(review.id, []):
        await _close_todos(db, tracked.actions, user)


async def waive(db: AsyncSession, tracked: Tracked, reason: str | None, user: User) -> None:
    """The condition is no longer required. It is never counted as closed."""
    condition, impl = tracked.condition, tracked.impl
    if condition.waived_at is not None:
        raise LifecycleError(409, "already_waived", "This condition is already waived")
    if not arb_status.approval_in_force(condition.review):
        raise LifecycleError(409, "decision_not_approved", "The approval is no longer in force")
    if impl is not None and impl.status == STATUS_VERIFIED:
        raise LifecycleError(409, "implementation_verified", "The condition is already closed")
    owners = {condition.owner_id, *(a.assigned_to for a in tracked.actions)}
    if user.id in owners:
        raise LifecycleError(
            403, "not_independent", "A condition is waived by somebody other than its owner"
        )
    reason = _text(reason)
    if reason is None:
        raise LifecycleError(422, "reason_required", "Say why the condition is waived")
    condition.waived_at = datetime.now(timezone.utc)
    condition.waived_by = user.id
    condition.waive_reason = reason
    record_transition(
        db,
        INSTRUMENT_CONDITION,
        condition.id,
        impl.status if impl else None,
        WAIVED,
        user.id,
        reason=reason,
    )
    await _close_todos(db, tracked.actions, user)
    await db.flush()


def state(tracked: Tracked) -> str:
    condition, impl = tracked.condition, tracked.impl
    if condition.waived_at is not None:
        return WAIVED
    if impl is not None and impl.status == STATUS_VERIFIED:
        return CLOSED
    if not arb_status.is_decided(condition.review):
        return PROPOSED
    if not arb_status.approval_in_force(condition.review):
        return REPLACED
    return AWAITING if impl is not None and impl.status == STATUS_SUBMITTED else OPEN


def overdue(tracked: Tracked, today: date) -> bool:
    return state(tracked) in (OPEN, AWAITING) and impl_service.is_overdue(tracked.impl, today)


def closure(conditions: Iterable[Tracked], today: date) -> dict[str, Any]:
    """FC05-24-R02: conditions due and verified as closed over conditions due.

    Due is the **original** date, so moving it changes nothing, and the numerator
    is always part of the denominator: a condition closed early enters both when
    it falls due. Waived conditions are in neither. Only approvals in force count."""
    figures = dict.fromkeys(
        (
            "due",
            "closed",
            "closed_on_time",
            "timed",
            "overdue",
            "awaiting_verification",
            "waived",
            "closed_early",
            "not_yet_due",
        ),
        0,
    )
    for tracked in conditions:
        if not arb_status.approval_in_force(tracked.condition.review):
            continue
        now, impl = state(tracked), tracked.impl
        if now == WAIVED:
            figures["waived"] += 1
            continue
        original = tracked.condition.due_date
        closed = now == CLOSED
        figures["overdue"] += overdue(tracked, today)
        figures["awaiting_verification"] += now == AWAITING
        if original >= today:
            figures["closed_early" if closed else "not_yet_due"] += 1
            continue
        figures["due"] += 1
        figures["closed"] += closed
        # A condition entered after the event says nothing about being on time.
        if impl is not None and impl.due_date_basis != BASIS_RECORDED:
            figures["timed"] += 1
            on = impl.verified_at.date() if closed and impl.verified_at else None
            figures["closed_on_time"] += on is not None and on <= original
    due = figures["due"]
    return {
        **figures,
        "total": sum(figures[k] for k in ("due", "waived", "closed_early", "not_yet_due")),
        "closure_pct": round(100 * figures["closed"] / due, 1) if due else None,
    }
