"""Tracked data collection: rounds, and what each department is asked (GD-51).

GovOrg workspaces only. A coordinator needs ``collections.manage``; the contact
of an assignment sees that one once it is sent. An assignment of a unit the
reader may not see does not exist for them.

*Draft → sent → returned → imported → closed*; a returned file can be sent back,
and an assignment can be cancelled until it is imported.
"""

from __future__ import annotations

import io
import uuid
from collections import Counter
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.database import get_db
from app.models.card import Card
from app.models.card_type import CardType
from app.models.data_collection import CollectionAssignment, CollectionFile, CollectionRound
from app.models.user import User
from app.schemas.data_collection import (
    Asked,
    AssignmentCreate,
    AssignmentOut,
    AssignmentUpdate,
    JointImport,
    JointPreview,
    PersonOut,
    Progress,
    RoundCopy,
    RoundCreate,
    RoundDetail,
    RoundOut,
    RoundUpdate,
    SendBack,
    UnitOut,
)
from app.schemas.govorg_workbook import WorkbookResult
from app.services import audit_log, data_collection, semantics, unit_ownership
from app.services.attachment_upload import (
    content_disposition,
    read_validated_upload,
    require_uploads_enabled,
)
from app.services.card_read_scope import CardReadScope, require_inventory_browse
from app.services.govorg_workbook import apply, exporter, importer
from app.services.notification_service import deliver_notification_batch
from app.services.permission_service import PermissionService


def _require_govorg() -> None:
    if not semantics.is_govorg():
        raise HTTPException(404, "Data collection is not part of this metamodel")


router = APIRouter(
    prefix="/data-collection", tags=["data-collection"], dependencies=[Depends(_require_govorg)]
)

_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
#: Files of one joint import together, read into memory at once.
MAX_JOINT_BYTES = 60 * 1024 * 1024


def _refused(status: int, code: str, message: str, /, **params: object) -> HTTPException:
    return HTTPException(status, {"code": code, "message": message, **params})


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------


async def _round(db: AsyncSession, round_id: uuid.UUID) -> CollectionRound:
    found = await db.get(CollectionRound, round_id)
    if found is None:
        raise HTTPException(404, "Round not found")
    return found


async def _assignment(
    db: AsyncSession, scope: CardReadScope, assignment_id: uuid.UUID, *, lock: bool = False
) -> tuple[CollectionAssignment, Card]:
    query = (
        select(CollectionAssignment, Card)
        .join(Card, Card.id == CollectionAssignment.unit_card_id)
        .where(CollectionAssignment.id == assignment_id, *scope.where(Card, mode="inventory"))
    )
    if lock:
        # Read again: it may have changed while this waited for its turn.
        query = query.with_for_update(of=CollectionAssignment).execution_options(
            populate_existing=True
        )
    row = (await db.execute(query)).one_or_none()
    if row is None:
        raise HTTPException(404, "Assignment not found")
    return row[0], row[1]


def _days_late(row: CollectionAssignment, due: date) -> int:
    if row.status != "sent":
        return 0
    return max(0, (datetime.now(timezone.utc).date() - due).days)


async def _file_names(
    db: AsyncSession, ids: list[uuid.UUID], handed_in_by: uuid.UUID | None = None
) -> dict[uuid.UUID, str]:
    query = select(CollectionFile.assignment_id, CollectionFile.name).where(
        CollectionFile.assignment_id.in_(ids)
    )
    if handed_in_by is not None:
        query = query.where(CollectionFile.uploaded_by == handed_in_by)
    rows = await db.execute(query)
    return {assignment_id: name for assignment_id, name in rows.all()}


async def _out(
    db: AsyncSession, rows: list[tuple[CollectionAssignment, Card]]
) -> list[AssignmentOut]:
    files = await _file_names(db, [a.id for a, _ in rows])
    due = {
        id_: day
        for id_, day in (
            await db.execute(
                select(CollectionRound.id, CollectionRound.due_date).where(
                    CollectionRound.id.in_({a.round_id for a, _ in rows})
                )
            )
        ).all()
    }
    ids = {a.contact_user_id for a, _ in rows if a.contact_user_id}
    people = {
        id_: PersonOut(id=id_, display_name=name)
        for id_, name in (
            await db.execute(select(User.id, User.display_name).where(User.id.in_(ids)))
        ).all()
    }
    return [
        AssignmentOut(
            id=a.id,
            unit=UnitOut(id=unit.id, name=unit.name),
            type_keys=a.type_keys,
            content="blank" if a.content == "blank" else "current",
            include_unowned=a.include_unowned,
            contact=people.get(a.contact_user_id) if a.contact_user_id else None,
            contact_name=a.contact_name,
            status=a.status,
            comment=a.comment,
            days_late=_days_late(a, due[a.round_id]),
            file_name=files.get(a.id),
            returned_at=a.returned_at,
            created=a.created_count,
            updated=a.updated_count,
        )
        for a, unit in rows
    ]


@router.get("/rounds", response_model=list[RoundOut])
async def list_rounds(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    """Every round, the latest due date first."""
    scope = await CardReadScope.load(db, user)
    rows = await db.execute(
        select(CollectionAssignment.round_id, CollectionAssignment.status)
        .join(Card, Card.id == CollectionAssignment.unit_card_id)
        .where(*scope.where(Card, mode="inventory"))
    )
    asked: Counter[uuid.UUID] = Counter()
    out: Counter[uuid.UUID] = Counter()
    for round_id, status in rows.all():
        asked[round_id] += status != "cancelled"
        out[round_id] += status == "sent"
    rounds = await db.execute(
        select(CollectionRound).order_by(
            CollectionRound.due_date.desc(), CollectionRound.name, CollectionRound.id
        )
    )
    today = datetime.now(timezone.utc).date()
    return [
        _round_out(r, asked[r.id], out[r.id] if r.due_date < today else 0) for r in rounds.scalars()
    ]


def _round_out(row: CollectionRound, assignments: int, late: int = 0) -> RoundOut:
    return RoundOut(
        id=row.id,
        name=row.name,
        message=row.message,
        due_date=row.due_date,
        created_at=row.created_at,
        assignments=assignments,
        late=late,
    )


@router.get("/rounds/{round_id}", response_model=RoundDetail)
async def get_round(
    round_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    """A round with its assignments, by name of the department."""
    found = await _round(db, round_id)
    scope = await CardReadScope.load(db, user)
    rows = await db.execute(
        select(CollectionAssignment, Card)
        .join(Card, Card.id == CollectionAssignment.unit_card_id)
        .where(CollectionAssignment.round_id == round_id, *scope.where(Card, mode="inventory"))
        .order_by(Card.name, CollectionAssignment.created_at, CollectionAssignment.id)
    )
    return RoundDetail(
        id=found.id,
        name=found.name,
        message=found.message,
        due_date=found.due_date,
        created_at=found.created_at,
        assignments=await _out(db, [(a, unit) for a, unit in rows.all()]),
        ownable_types=sorted(await unit_ownership.ownable_types(db)),
    )


# ---------------------------------------------------------------------------
# Rounds
# ---------------------------------------------------------------------------


@router.post("/rounds", response_model=RoundOut, status_code=201)
async def create_round(
    body: RoundCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    row = CollectionRound(**body.model_dump(), created_by=user.id)
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _round_out(row, 0)


@router.patch("/rounds/{round_id}", status_code=204)
async def update_round(
    round_id: uuid.UUID,
    body: RoundUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
) -> None:
    row = await _round(db, round_id)
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(row, key, value)
    # The to-dos of the contacts carry the name and the date.
    sent = await db.execute(
        select(CollectionAssignment, Card.name)
        .join(Card, Card.id == CollectionAssignment.unit_card_id)
        .where(CollectionAssignment.round_id == round_id, CollectionAssignment.status == "sent")
    )
    for assignment, department in sent.all():
        await data_collection.sync_todo(db, assignment, row, department, user)
    await db.commit()


@router.post("/rounds/{round_id}/copy", response_model=RoundCopy, status_code=201)
async def copy_round(
    round_id: uuid.UUID,
    body: RoundCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    """A new round that asks the same departments for the same building blocks,
    all as drafts. What can no longer be asked is left out: an archived
    department by name, a building block or a contact without a word."""
    await _round(db, round_id)
    scope = await CardReadScope.load(db, user)
    copy = CollectionRound(**body.model_dump(), created_by=user.id)
    db.add(copy)
    await db.flush()
    rows = await db.execute(
        select(CollectionAssignment, Card)
        .join(Card, Card.id == CollectionAssignment.unit_card_id)
        .where(
            CollectionAssignment.round_id == round_id,
            CollectionAssignment.status != "cancelled",
            *scope.where(Card, mode="inventory"),
        )
        .order_by(Card.name, CollectionAssignment.id)
    )
    visible = await _visible_types(db, scope)
    left_out: list[str] = []
    made = 0
    for earlier, unit in rows.all():
        keys = [k for k in earlier.type_keys if k in visible]
        if unit.status != "ACTIVE" or not keys:
            left_out.append(unit.name)
            continue
        contact = earlier.contact_user_id
        if contact is not None:
            person = await db.get(User, contact)
            if await data_collection.contact_problem(db, person, unit, keys):
                contact = None
        db.add(
            CollectionAssignment(
                round_id=copy.id,
                unit_card_id=unit.id,
                type_keys=keys,
                content=earlier.content,
                include_unowned=earlier.include_unowned,
                contact_user_id=contact,
                contact_name=earlier.contact_name,
                status="draft",
                created_by=user.id,
            )
        )
        made += 1
    await db.commit()
    await db.refresh(copy)
    return RoundCopy(**_round_out(copy, made).model_dump(), left_out=left_out)


@router.get("/rounds/{round_id}/progress", response_model=list[Progress])
async def round_progress(
    round_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    """What each department owns of what it was asked for, and how much of it is
    ready, by the rules of the inventory readiness report."""
    await _round(db, round_id)
    scope = await CardReadScope.load(db, user)
    rows = await db.execute(
        select(CollectionAssignment)
        .join(Card, Card.id == CollectionAssignment.unit_card_id)
        .where(CollectionAssignment.round_id == round_id, *scope.where(Card, mode="inventory"))
    )
    found = await data_collection.progress(db, scope, list(rows.scalars()))
    return [Progress(assignment_id=id_, **figures) for id_, figures in found.items()]


@router.delete("/rounds/{round_id}", status_code=204)
async def delete_round(
    round_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
) -> None:
    """Only a round nobody was asked in yet. This counts every assignment,
    also one of a unit the coordinator cannot see."""
    row = await _round(db, round_id)
    asked = await db.scalar(
        select(CollectionAssignment.id)
        .where(CollectionAssignment.round_id == round_id, CollectionAssignment.status != "draft")
        .limit(1)
    )
    if asked is not None:
        raise _refused(409, "round_in_use", "This round has assignments that were already sent")
    await db.delete(row)
    await db.commit()


# ---------------------------------------------------------------------------
# Assignments
# ---------------------------------------------------------------------------


async def _visible_types(db: AsyncSession, scope: CardReadScope) -> set[str]:
    rows = await db.execute(select(CardType.key).where(CardType.is_hidden.is_(False)))
    return {key for key in rows.scalars() if scope.type_readable(key, mode="inventory")}


async def _check_types(
    db: AsyncSession,
    scope: CardReadScope,
    type_keys: list[str],
    round_id: uuid.UUID,
    unit_id: uuid.UUID,
    own_id: uuid.UUID | None = None,
) -> list[str]:
    """The building blocks without repeats. Each exists, may be seen, and is
    asked of this unit once in a round."""
    wanted = list(dict.fromkeys(type_keys))
    visible = await _visible_types(db, scope)
    if missing := [k for k in wanted if k not in visible]:
        raise _refused(
            422,
            "type_unavailable",
            f"These building blocks are not available: {', '.join(missing)}",
        )
    others = await db.execute(
        select(CollectionAssignment.type_keys).where(
            CollectionAssignment.round_id == round_id,
            CollectionAssignment.unit_card_id == unit_id,
            CollectionAssignment.status != "cancelled",
            CollectionAssignment.id != (own_id or uuid.UUID(int=0)),
        )
    )
    taken = {key for keys in others.scalars() for key in keys}
    if twice := [k for k in wanted if k in taken]:
        raise _refused(
            409,
            "already_assigned",
            f"This department is already asked for: {', '.join(twice)}",
            types=twice,
        )
    return wanted


_CONTACT_PROBLEMS = {
    "contact_unavailable": "This person has no active account",
    "contact_without_access": "This person may not see this department or these building "
    "blocks, or may not export",
}


async def _check_contact(
    db: AsyncSession, user_id: uuid.UUID | None, unit: Card, type_keys: list[str]
) -> None:
    if user_id is None:
        return
    contact = await db.get(User, user_id)
    if problem := await data_collection.contact_problem(db, contact, unit, type_keys):
        raise _refused(422, problem, _CONTACT_PROBLEMS[problem])


async def _lock_round(db: AsyncSession, round_id: uuid.UUID) -> None:
    """Two coordinators adding to one round at once wait for each other, so
    that neither misses what the other asks for."""
    found = await db.scalar(
        select(CollectionRound.id).where(CollectionRound.id == round_id).with_for_update()
    )
    if found is None:
        raise HTTPException(404, "Round not found")


@router.post("/rounds/{round_id}/assignments", response_model=AssignmentOut, status_code=201)
async def add_assignment(
    round_id: uuid.UUID,
    body: AssignmentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    """Ask one department for some building blocks."""
    await _lock_round(db, round_id)
    scope = await CardReadScope.load(db, user)
    unit = (
        await db.execute(
            select(Card).where(
                Card.id == body.unit_card_id,
                Card.type == semantics.type_key("organization"),
                Card.status == "ACTIVE",
                *scope.where(Card, mode="inventory"),
            )
        )
    ).scalar_one_or_none()
    if unit is None:
        raise HTTPException(404, "Organizational unit not found")
    keys = await _check_types(db, scope, body.type_keys, round_id, unit.id)
    await _check_contact(db, body.contact_user_id, unit, keys)
    row = CollectionAssignment(
        round_id=round_id,
        unit_card_id=unit.id,
        type_keys=keys,
        content=body.content,
        include_unowned=body.include_unowned,
        contact_user_id=body.contact_user_id,
        contact_name=None if body.contact_user_id else body.contact_name,
        status="draft",
        created_by=user.id,
    )
    db.add(row)
    await db.commit()
    return (await _out(db, [(row, unit)]))[0]


@router.patch("/assignments/{assignment_id}", response_model=AssignmentOut)
async def update_assignment(
    assignment_id: uuid.UUID,
    body: AssignmentUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    """Change an assignment that was not sent yet."""
    scope = await CardReadScope.load(db, user)
    row, unit = await _assignment(db, scope, assignment_id)
    await _lock_round(db, row.round_id)
    row, unit = await _assignment(db, scope, assignment_id, lock=True)
    _must_be_draft(row)
    changes = body.model_dump(exclude_unset=True)
    if "type_keys" in changes:
        changes["type_keys"] = await _check_types(
            db, scope, changes["type_keys"], row.round_id, unit.id, row.id
        )
    for key, value in changes.items():
        setattr(row, key, value)
    if changes.get("contact_user_id"):
        row.contact_name = None
    elif changes.get("contact_name"):
        row.contact_user_id = None
    if {"contact_user_id", "type_keys"} & changes.keys():
        await _check_contact(db, row.contact_user_id, unit, row.type_keys)
    await db.commit()
    return (await _out(db, [(row, unit)]))[0]


@router.delete("/assignments/{assignment_id}", status_code=204)
async def delete_assignment(
    assignment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
) -> None:
    scope = await CardReadScope.load(db, user)
    row, _ = await _assignment(db, scope, assignment_id, lock=True)
    _must_be_draft(row)
    await db.delete(row)
    await db.commit()


def _must_be_draft(row: CollectionAssignment) -> None:
    if row.status != "draft":
        raise _refused(409, "not_draft", "This assignment was already sent")


# ---------------------------------------------------------------------------
# Steps of an assignment
# ---------------------------------------------------------------------------


async def _step(
    db: AsyncSession, user: User, assignment_id: uuid.UUID, *allowed: str
) -> tuple[CollectionAssignment, Card, CollectionRound]:
    """The assignment, locked, when it stands where the step may begin."""
    scope = await CardReadScope.load(db, user)
    row, unit = await _assignment(db, scope, assignment_id, lock=True)
    if row.status not in allowed:
        raise _refused(
            409, "wrong_status", "This assignment has moved on. Reload the page.", status=row.status
        )
    return row, unit, await _round(db, row.round_id)


async def _finish(
    db: AsyncSession, user: User, row: CollectionAssignment, unit: Card, asked: CollectionRound
) -> AssignmentOut:
    await data_collection.sync_todo(db, row, asked, unit.name, user)
    await db.commit()
    return (await _out(db, [(row, unit)]))[0]


def _tell(background: BackgroundTasks, notices: list[dict], user: User) -> None:
    if notices:
        background.add_task(
            deliver_notification_batch, notices, notif_type="todo_assigned", actor_id=user.id
        )


@router.post("/assignments/{assignment_id}/send", response_model=AssignmentOut)
async def send_assignment(
    assignment_id: uuid.UUID,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    """Ask the contact. One with an account gets a to-do and a message; to one
    without, the coordinator sends the file."""
    row, unit, asked = await _step(db, user, assignment_id, "draft")
    if unit.status != "ACTIVE":
        raise _refused(409, "unit_unavailable", "This department is archived")
    if row.contact_user_id is None and not row.contact_name:
        raise _refused(409, "contact_missing", "Name a contact person first")
    await _check_contact(db, row.contact_user_id, unit, row.type_keys)
    row.status, row.sent_at = "sent", datetime.now(timezone.utc)
    text = f"{asked.name}: please fill in the data of {unit.name} by {asked.due_date.isoformat()}."
    notices = data_collection.message(row, "Data requested from your department", text)
    out = await _finish(db, user, row, unit, asked)
    _tell(background, notices, user)
    return out


@router.post("/assignments/{assignment_id}/send-back", response_model=AssignmentOut)
async def send_back(
    assignment_id: uuid.UUID,
    body: SendBack,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    """Return the file to the contact with what has to change."""
    row, unit, asked = await _step(db, user, assignment_id, "returned")
    row.status, row.comment, row.sent_at = "sent", body.comment, datetime.now(timezone.utc)
    notices = data_collection.message(
        row, "Data sent back for correction", f"{asked.name}, {unit.name}: {body.comment}"
    )
    out = await _finish(db, user, row, unit, asked)
    _tell(background, notices, user)
    return out


@router.post("/assignments/{assignment_id}/cancel", response_model=AssignmentOut)
async def cancel_assignment(
    assignment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    """Stop asking. A draft is deleted instead."""
    row, unit, asked = await _step(db, user, assignment_id, "sent", "returned")
    row.status, row.ended_at = "cancelled", datetime.now(timezone.utc)
    return await _finish(db, user, row, unit, asked)


@router.post("/assignments/{assignment_id}/close", response_model=AssignmentOut)
async def close_assignment(
    assignment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
):
    row, unit, asked = await _step(db, user, assignment_id, "imported")
    row.status, row.ended_at = "closed", datetime.now(timezone.utc)
    return await _finish(db, user, row, unit, asked)


# ---------------------------------------------------------------------------
# The file of a department
# ---------------------------------------------------------------------------


async def _held(
    db: AsyncSession, user: User, assignment_id: uuid.UUID, *, lock: bool = False
) -> tuple[CollectionAssignment, Card, bool]:
    """An assignment for its coordinator, or for its contact once it was sent;
    404 for everybody else. The last value tells whether it is the contact."""
    scope = await CardReadScope.load(db, user)
    row, unit = await _assignment(db, scope, assignment_id, lock=lock)
    contact = row.contact_user_id == user.id and row.status not in ("draft", "cancelled")
    if not contact and not await PermissionService.has_app_permission(
        db, user, "collections.manage"
    ):
        raise HTTPException(404, "Assignment not found")
    return row, unit, contact


@router.get("/mine", response_model=list[Asked])
async def my_assignments(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """What the reader is asked for as a contact, the open ones first."""
    scope = await CardReadScope.load(db, user)
    rows = (
        await db.execute(
            select(CollectionAssignment, Card, CollectionRound)
            .join(Card, Card.id == CollectionAssignment.unit_card_id)
            .join(CollectionRound, CollectionRound.id == CollectionAssignment.round_id)
            .where(
                CollectionAssignment.contact_user_id == user.id,
                CollectionAssignment.status.not_in(("draft", "cancelled")),
                *scope.where(Card, mode="inventory"),
            )
            .order_by(
                (CollectionAssignment.status != "sent"),
                CollectionRound.due_date,
                Card.name,
                CollectionAssignment.id,
            )
        )
    ).all()
    files = await _file_names(db, [a.id for a, _, _ in rows], handed_in_by=user.id)
    return [
        Asked(
            id=a.id,
            round_name=asked.name,
            message=asked.message,
            due_date=asked.due_date,
            unit=UnitOut(id=unit.id, name=unit.name),
            type_keys=a.type_keys,
            content="blank" if a.content == "blank" else "current",
            status=a.status,
            comment=a.comment,
            days_late=_days_late(a, asked.due_date),
            file_name=files.get(a.id),
            returned_at=a.returned_at,
        )
        for a, unit, asked in rows
    ]


@router.get("/assignments/{assignment_id}/file")
async def download_file(
    assignment_id: uuid.UUID,
    lang: Literal["en", "ar"] = "en",
    include_costs: bool = False,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StreamingResponse:
    """The Excel file of one department, built now with the reader's rights.

    It holds the cards the unit and the units below it own, with their
    relationships. For the contact it holds the costs they may see. For a
    coordinator costs are left out unless ``include_costs`` asks for them,
    because somebody else will read the file; asking for them does not show a
    cost the coordinator may not see."""
    row, unit, contact = await _held(db, user, assignment_id)
    await PermissionService.require_permission(db, user, "inventory.export")
    department = unit.name
    with_costs = include_costs or contact
    try:
        export = await exporter.collect(
            db,
            user,
            lang=lang,
            blank=row.content == "blank",
            types=row.type_keys,
            assignment=row,
            with_costs=with_costs,
        )
    except exporter.TypesUnavailableError as exc:
        message = f"These building blocks are not available: {exc}"
        raise _refused(422, "type_unavailable", message) from exc
    except exporter.UnitUnavailableError as exc:
        raise _refused(409, "unit_unavailable", "This department is archived") from exc
    await db.commit()  # no connection is held while the file is built
    data = await run_in_threadpool(exporter.write, export)
    await audit_log.record(
        db,
        action="access.export.govorg_workbook",
        category="access",
        actor=user,
        context={
            "department": department,
            "cards": export.cards,
            "relationships": export.links,
            "costs_included": with_costs,
            "size_bytes": len(data),
            "building_blocks": export.chosen,
        },
    )
    await db.commit()
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d_%H%M")
    return StreamingResponse(
        io.BytesIO(data),
        media_type=_XLSX,
        headers={"Content-Disposition": f'attachment; filename="govorg_collector_{stamp}.xlsx"'},
    )


@router.post("/assignments/{assignment_id}/return")
async def return_file(
    assignment_id: uuid.UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, str]:
    """Hand in the filled file, or replace the one handed in before. A file of
    another assignment is refused."""
    await _held(db, user, assignment_id)
    await require_uploads_enabled(db)
    await db.commit()  # no connection is held while the file is read
    _, data = await read_validated_upload(file)
    try:
        workbook = await run_in_threadpool(importer.read, data)
    except importer.NotAWorkbookError as exc:
        raise _refused(422, exc.code, str(exc)) from exc
    if workbook.assignment != str(assignment_id):
        raise _refused(
            422,
            "other_assignment",
            "This file belongs to another request, or its first sheet is gone",
        )
    row, unit, _ = await _held(db, user, assignment_id, lock=True)
    if row.status not in ("sent", "returned"):
        raise _refused(409, "wrong_status", "No file is expected any more", status=row.status)
    await db.execute(delete(CollectionFile).where(CollectionFile.assignment_id == row.id))
    db.add(
        CollectionFile(
            assignment_id=row.id,
            name=(file.filename or "workbook.xlsx")[-255:],
            size=len(data),
            data=data,
            uploaded_by=user.id,
        )
    )
    row.status, row.returned_at, row.comment = "returned", datetime.now(timezone.utc), None
    await data_collection.sync_todo(db, row, await _round(db, row.round_id), unit.name, user)
    await db.commit()
    return {"status": "returned"}


@router.get("/assignments/{assignment_id}/returned")
async def download_returned(
    assignment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StreamingResponse:
    """The file as it was handed in. Whoever handed it in gets it back. It may
    hold what only they may see, so everybody else, the contact included when a
    coordinator handed it in, needs to see every card and every cost."""
    row, unit, _ = await _held(db, user, assignment_id)
    uploader = await db.scalar(
        select(CollectionFile.uploaded_by).where(CollectionFile.assignment_id == row.id)
    )
    if uploader != user.id:
        scope = await CardReadScope.load(db, user)
        if not scope.is_unrestricted(mode="inventory") or not (
            await PermissionService.sees_all_costs(db, user)
        ):
            raise _refused(
                403, "file_restricted", "This file may hold cards or costs you may not see"
            )
    found = (
        await db.execute(
            select(CollectionFile.name, CollectionFile.data).where(
                CollectionFile.assignment_id == row.id
            )
        )
    ).one_or_none()
    if found is None:
        raise HTTPException(404, "There is no returned file")
    await audit_log.record(
        db,
        action="access.export.govorg_workbook",
        category="access",
        actor=user,
        context={"department": unit.name, "size_bytes": len(found.data)},
    )
    await db.commit()
    return StreamingResponse(
        io.BytesIO(found.data),
        media_type=_XLSX,
        headers={"Content-Disposition": content_disposition(found.name)},
    )


# ---------------------------------------------------------------------------
# Importing the returned files
# ---------------------------------------------------------------------------

_Joint = tuple[importer.RawWorkbook, importer.Collection, dict[uuid.UUID, uuid.UUID]]


async def _returned(
    db: AsyncSession, scope: CardReadScope, round_id: uuid.UUID, ids: list[uuid.UUID], *, lock: bool
) -> list[tuple[CollectionAssignment, Card]]:
    query = (
        select(CollectionAssignment, Card)
        .join(Card, Card.id == CollectionAssignment.unit_card_id)
        .where(
            CollectionAssignment.id.in_(ids),
            CollectionAssignment.round_id == round_id,
            *scope.where(Card, mode="inventory"),
        )
        .order_by(CollectionAssignment.id)
    )
    if lock:
        query = query.with_for_update(of=CollectionAssignment).execution_options(
            populate_existing=True
        )
    rows = [(a, unit) for a, unit in (await db.execute(query)).all()]
    if len(rows) != len(set(ids)):
        raise HTTPException(404, "Assignment not found")
    if any(a.status != "returned" for a, _ in rows):
        raise _refused(409, "not_returned", "Only returned files can be imported")
    return rows


async def _joint(db: AsyncSession, user: User, round_id: uuid.UUID, body: JointPreview) -> _Joint:
    """The chosen files as one workbook, and the id each file has now."""
    scope = await require_inventory_browse(db, user)
    rows = await _returned(db, scope, round_id, body.assignment_ids, lock=False)
    ids = [a.id for a, _ in rows]
    size = await db.scalar(
        select(func.sum(CollectionFile.size)).where(CollectionFile.assignment_id.in_(ids))
    )
    if (size or 0) > MAX_JOINT_BYTES:
        raise _refused(422, "too_many_files", "These files are too large to import together")
    held = {
        assignment_id: (file_id, data)
        for assignment_id, file_id, data in (
            await db.execute(
                select(CollectionFile.assignment_id, CollectionFile.id, CollectionFile.data).where(
                    CollectionFile.assignment_id.in_(ids)
                )
            )
        ).all()
    }
    if len(held) != len(ids):
        raise _refused(
            409, "file_missing", "A returned file is not on this server. Upload it again"
        )
    units = {str(a.id): unit.id for a, unit in rows}
    names = {str(a.id): unit.name for a, unit in rows}
    await db.commit()  # no connection is held while the files are read
    try:
        workbook = await run_in_threadpool(
            lambda: importer.combine({str(i): importer.read(held[i][1]) for i in ids})
        )
    except importer.NotAWorkbookError as exc:
        raise _refused(422, exc.code, str(exc)) from exc
    decisions = {(str(d.assignment_id), d.sheet, d.row): d.action for d in body.decisions}
    collection = importer.Collection(units, names, decisions)
    return workbook, collection, {i: held[i][0] for i in ids}


@router.post("/rounds/{round_id}/preview", response_model=WorkbookResult)
async def preview_returned(
    round_id: uuid.UUID,
    body: JointPreview,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
) -> WorkbookResult:
    """What importing these returned files together would change: all cards
    first, then all relationships, so that departments can name each other's
    new cards."""
    workbook, collection, _ = await _joint(db, user, round_id, body)
    result = await apply.preview(db, user, workbook, body.lang, collection)
    return apply.outcome(result, workbook, applied=False)


@router.post("/rounds/{round_id}/import", response_model=WorkbookResult)
async def import_returned(
    round_id: uuid.UUID,
    body: JointImport,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("collections.manage")),
) -> WorkbookResult:
    """Import the files whose preview returned ``digest``: all of them, or
    nothing. Files that change nothing count as imported too."""
    workbook, collection, files = await _joint(db, user, round_id, body)
    scope = await CardReadScope.load(db, user)
    rows = await _returned(db, scope, round_id, list(files), lock=True)
    now_held = await db.execute(
        select(CollectionFile.assignment_id, CollectionFile.id).where(
            CollectionFile.assignment_id.in_(files)
        )
    )
    if {assignment_id: file_id for assignment_id, file_id in now_held.all()} != files:
        raise _refused(409, "file_replaced", "A file was replaced meanwhile. Check it again")
    result, applied = await apply.write(db, user, workbook, body.lang, body.digest, collection)
    if applied:
        counts = Counter((c.file, c.action) for c in result.changes)
        for row, _ in rows:
            row.status, row.imported_at = "imported", datetime.now(timezone.utc)
            row.created_count = counts[str(row.id), "create"]
            row.updated_count = counts[str(row.id), "update"]
        await db.commit()
        apply.notify(background, result, user)
    return apply.outcome(result, workbook, applied=applied)
