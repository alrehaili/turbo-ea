"""Preview and import of a workbook, for a single file and for the files of a
data collection round. The import repeats the preview and writes only when the
result is the one the person saw and has no error."""

from __future__ import annotations

from collections import Counter

from fastapi import BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.relation import Relation
from app.models.user import User
from app.schemas.govorg_workbook import (
    WorkbookFieldChange,
    WorkbookIssue,
    WorkbookResult,
    WorkbookRowChange,
    WorkbookSheetCount,
)
from app.services.govorg_workbook import importer
from app.services.notification_service import deliver_notification_batch


async def preview(
    db: AsyncSession,
    user: User,
    workbook: importer.RawWorkbook,
    lang: str,
    collection: importer.Collection | None = None,
) -> importer.Result:
    """The import inside a savepoint that is rolled back."""
    savepoint = await db.begin_nested()
    try:
        return await importer.run(
            db, user, workbook, lang=lang, dry_run=True, collection=collection
        )
    finally:
        await savepoint.rollback()
        # A value recalculated in memory after the last flush must not reach
        # the import that follows in the same session.
        for held in list(db.sync_session.identity_map.values()):
            if isinstance(held, (Card, Relation)):
                db.expunge(held)


async def write(
    db: AsyncSession,
    user: User,
    workbook: importer.RawWorkbook,
    lang: str,
    digest: str,
    collection: importer.Collection | None = None,
) -> tuple[importer.Result, bool]:
    """The result, and whether it was written. The caller commits. The files of
    a collection may change nothing: a department can confirm its data."""
    result = await preview(db, user, workbook, lang, collection)
    if result.has_errors or result.digest(workbook.digest) != digest:
        return result, False
    if not result.changes:
        return result, collection is not None
    savepoint = await db.begin_nested()
    try:
        result = await importer.run(
            db, user, workbook, lang=lang, dry_run=False, collection=collection
        )
    except BaseException:
        await savepoint.rollback()
        raise
    if result.has_errors:
        await savepoint.rollback()
        return result, False
    await savepoint.commit()
    return result, True


def notify(background: BackgroundTasks, result: importer.Result, user: User) -> None:
    """Tell the people who follow a changed card, after the commit."""
    by_type: dict[str, list[dict]] = {}
    for notice in result.notifications:
        recipient = {k: v for k, v in notice.items() if k != "notif_type"}
        by_type.setdefault(notice["notif_type"], []).append(recipient)
    for notif_type, recipients in by_type.items():
        background.add_task(
            deliver_notification_batch, recipients, notif_type=notif_type, actor_id=user.id
        )


def outcome(
    result: importer.Result, workbook: importer.RawWorkbook, *, applied: bool
) -> WorkbookResult:
    created = Counter(c.sheet for c in result.changes if c.action == "create")
    updated = Counter(c.sheet for c in result.changes if c.action == "update")
    errors = Counter(i.sheet for i in result.issues if i.level == "error")
    titles = list(dict.fromkeys([*result.sheets, *errors]))
    limit = importer.MAX_LISTED
    return WorkbookResult(
        applied=applied,
        digest=result.digest(workbook.digest),
        created=created.total(),
        updated=updated.total(),
        unchanged=result.unchanged.total(),
        errors=errors.total(),
        warnings=len(result.issues) - errors.total(),
        sheets=[
            WorkbookSheetCount(
                sheet=t,
                created=created[t],
                updated=updated[t],
                unchanged=result.unchanged[t],
                errors=errors[t],
            )
            for t in titles
            if created[t] or updated[t] or result.unchanged[t] or errors[t]
        ],
        changes=[
            WorkbookRowChange(
                sheet=c.sheet,
                row=c.row,
                kind=c.kind,  # type: ignore[arg-type]
                action=c.action,  # type: ignore[arg-type]
                name=c.name,
                fields=[
                    WorkbookFieldChange(column=f.column, old=f.old, new=f.new) for f in c.fields
                ],
                file=c.file or None,
            )
            for c in result.changes[:limit]
        ],
        issues=[
            WorkbookIssue(
                level=i.level,  # type: ignore[arg-type]
                code=i.code,
                sheet=i.sheet,
                row=i.row,
                column=i.column,
                params=i.params,
                message=i.message,
                file=i.file or None,
            )
            for i in result.issues[:limit]
        ],
        truncated=len(result.changes) > limit or len(result.issues) > limit,
    )
