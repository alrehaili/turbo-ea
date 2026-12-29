"""What happens around a collection assignment: the contact's to-do and
messages, the daily reminders, and how far a department has come (GD-51).

[FORK]
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import String, cast, delete, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.data_collection import CollectionAssignment, CollectionFile, CollectionRound
from app.models.relation import Relation
from app.models.todo import Todo
from app.models.user import User
from app.services import unit_ownership
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports import readiness
from app.services.lifecycle import lifecycle_in_effect_sql
from app.services.notification_service import deliver_notification_batch
from app.services.permission_service import PermissionService

logger = logging.getLogger(__name__)

#: Days a returned file is kept after its assignment was closed or cancelled.
KEEP_FILES_DAYS = 90
#: Days before the due date of the first reminder; after it, one every week.
REMIND_BEFORE_DAYS = 3
REMIND_EVERY_DAYS = 7


_LINK = "/data-collection/"


def link_of(assignment: CollectionAssignment) -> str:
    return f"{_LINK}{assignment.id}"


async def contact_problem(
    db: AsyncSession, contact: User | None, unit: Card, type_keys: Iterable[str]
) -> str | None:
    """Why this person cannot answer, as an error code. They work with their
    own rights, so they must see the unit and the building blocks and be
    allowed to download."""
    if contact is None or not contact.is_active:
        return "contact_unavailable"
    scope = await CardReadScope.load(db, contact)
    if (
        not await PermissionService.has_app_permission(db, contact, "inventory.export")
        or not scope.readable(unit.id, unit.type, mode="inventory")
        or not all(scope.type_readable(key, mode="inventory") for key in type_keys)
    ):
        return "contact_without_access"
    return None


async def sync_todo(
    db: AsyncSession,
    assignment: CollectionAssignment,
    asked: CollectionRound,
    department: str,
    actor: User | None,
) -> None:
    """The contact's to-do: open while the file is with them, done once it is
    back, gone when nothing is asked any more."""
    link = link_of(assignment)
    todo = (
        await db.execute(select(Todo).where(Todo.link == link, Todo.is_system.is_(True)))
    ).scalar_one_or_none()
    if assignment.contact_user_id is None or assignment.status == "cancelled":
        if todo is not None:
            await db.delete(todo)
        return
    if todo is None:
        todo = Todo(link=link, is_system=True, created_by=actor.id if actor else None)
        db.add(todo)
    todo.description = f"[Data collection] {asked.name}: {department}"
    todo.assigned_to = assignment.contact_user_id
    todo.due_date = asked.due_date
    todo.status = "open" if assignment.status == "sent" else "done"


def message(assignment: CollectionAssignment, title: str, text: str) -> list[dict[str, Any]]:
    """The notification of the contact, for ``deliver_notification_batch``."""
    if assignment.contact_user_id is None:
        return []
    return [
        {
            "user_id": assignment.contact_user_id,
            "title": title,
            "message": text,
            "link": link_of(assignment),
            "data": {"assignment_id": str(assignment.id)},
        }
    ]


# ---------------------------------------------------------------------------
# Every day
# ---------------------------------------------------------------------------


def reminder_day(due: date, today: date) -> date | None:
    """The latest day up to ``today`` on which a reminder is due: three days
    before the due date, on it, and every week after it."""
    if today < due - timedelta(days=REMIND_BEFORE_DAYS):
        return None
    if today < due:
        return due - timedelta(days=REMIND_BEFORE_DAYS)
    return due + timedelta(days=(today - due).days // REMIND_EVERY_DAYS * REMIND_EVERY_DAYS)


async def due_reminders(db: AsyncSession, today: date) -> list[dict[str, Any]]:
    """The reminders of today, each marked as sent. One missed while the server
    was off is made up for, once. The caller commits before it delivers."""
    rows = await db.execute(
        select(CollectionAssignment, CollectionRound, Card.name)
        .join(CollectionRound, CollectionRound.id == CollectionAssignment.round_id)
        .join(Card, Card.id == CollectionAssignment.unit_card_id)
        .where(
            CollectionAssignment.status == "sent",
            CollectionAssignment.contact_user_id.is_not(None),
            CollectionRound.due_date <= today + timedelta(days=REMIND_BEFORE_DAYS),
        )
        .with_for_update(of=CollectionAssignment)
    )
    out: list[dict[str, Any]] = []
    for assignment, asked, department in rows.all():
        day = reminder_day(asked.due_date, today)
        # Being asked, or asked again, that day is reminder enough.
        told = [assignment.sent_at.date() if assignment.sent_at else None, assignment.reminded_on]
        if day is None or any(d is not None and d >= day for d in told):
            continue
        assignment.reminded_on = today
        late = today > asked.due_date
        out += message(
            assignment,
            "Data collection overdue" if late else "Data collection due soon",
            f"{asked.name}: the data of {department} "
            f"{'was' if late else 'is'} due on {asked.due_date.isoformat()}.",
        )
    return out


async def purge_files(db: AsyncSession, now: datetime) -> int:
    """Delete the files of assignments that ended long enough ago."""
    ended = select(CollectionAssignment.id).where(
        CollectionAssignment.ended_at < now - timedelta(days=KEEP_FILES_DAYS)
    )
    result = await db.execute(
        delete(CollectionFile)
        .where(CollectionFile.assignment_id.in_(ended))
        .execution_options(synchronize_session=False)
    )
    return result.rowcount or 0  # type: ignore[attr-defined]


async def purge_todos(db: AsyncSession) -> None:
    """Delete the to-dos whose assignment went with its department: the card
    of a unit takes its assignments along, and the link would lead nowhere."""
    links = select(literal(_LINK).concat(cast(CollectionAssignment.id, String)))
    await db.execute(
        delete(Todo)
        .where(Todo.is_system.is_(True), Todo.link.startswith(_LINK), Todo.link.not_in(links))
        .execution_options(synchronize_session=False)
    )


async def run_daily() -> None:
    """Send today's reminders and delete what is no longer kept."""
    from app.database import async_session

    now = datetime.now(timezone.utc)
    async with async_session() as db:
        reminders = await due_reminders(db, now.date())
        purged = await purge_files(db, now)
        await purge_todos(db)
        await db.commit()
    if purged:
        logger.info("Deleted %d returned data collection file(s)", purged)
    if reminders:
        await deliver_notification_batch(reminders, notif_type="todo_assigned")


# ---------------------------------------------------------------------------
# Progress
# ---------------------------------------------------------------------------


async def progress(
    db: AsyncSession, scope: CardReadScope, assignments: list[CollectionAssignment]
) -> dict[uuid.UUID, dict[str, int]]:
    """Per assignment: the cards the department owns of the building blocks it
    was asked for, by the rules of the inventory readiness report."""
    cards = (
        await db.execute(
            select(Card.id, Card.type, Card.parent_id, Card.approval_status).where(
                Card.status == "ACTIVE", *scope.where(Card, mode="module")
            )
        )
    ).all()
    kinds = await unit_ownership.ownership_types(db)
    links = (
        await db.execute(
            select(Relation.type, Relation.source_id, Relation.target_id, Relation.lifecycle).where(
                Relation.type.in_(kinds), lifecycle_in_effect_sql(Relation)
            )
        )
    ).all()
    report = await readiness.inventory(db, scope)
    lacking = {c["id"] for c in report["cards"] if c["eligible"] and not c["ready"]}
    out: dict[uuid.UUID, dict[str, int]] = {}
    for assignment in assignments:
        ownable, owned = await unit_ownership.owned_by(db, assignment.unit_card_id, cards, links)
        asked = ownable & set(assignment.type_keys)
        own = [c for c in cards if c.id in owned and c.type in asked]
        submitted = [c for c in own if c.approval_status != readiness.DRAFT]
        out[assignment.id] = {
            "cards": len(own),
            "drafts": len(own) - len(submitted),
            "submitted": len(submitted),
            "ready": sum(str(c.id) not in lacking for c in submitted),
        }
    return out
