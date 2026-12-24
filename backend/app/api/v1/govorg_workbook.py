"""The GovOrg Excel workbook: download, preview and import.

Only on a GovOrg database. A preview writes the workbook inside a savepoint and
rolls it back, so it reports exactly what the import would do. The import
repeats the preview first and writes only when the result is the one the person
saw and has no error.
"""

from __future__ import annotations

import io
from collections import Counter
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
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
from app.services import audit_log, govorg_metamodel
from app.services.card_read_scope import require_inventory_browse
from app.services.govorg_workbook import exporter, importer
from app.services.notification_service import deliver_notification_batch
from app.services.permission_service import PermissionService

router = APIRouter(prefix="/govorg-workbook", tags=["govorg-workbook"])

MAX_FILE_BYTES = 20 * 1024 * 1024
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

Language = Literal["en", "ar"]


async def _require_govorg(db: AsyncSession) -> None:
    if not await govorg_metamodel.is_active(db):
        raise HTTPException(404, "This workspace does not use the GovOrg metamodel")


@router.get("/export")
async def export_workbook(
    lang: Language = "en",
    blank: bool = False,
    types: Annotated[list[str] | None, Query(max_length=500)] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StreamingResponse:
    """The cards and relationships the user can see, one sheet per building
    block; ``blank`` gives the same workbook without rows, to fill in.

    ``types`` (repeatable) makes a data collector: a workbook with only these
    building blocks and the relationships that touch them. It is imported like
    the full one."""
    await PermissionService.require_permission(db, user, "inventory.export")
    await _require_govorg(db)
    try:
        export = await exporter.collect(db, user, lang=lang, blank=blank, types=types or ())
    except exporter.TypesUnavailableError as exc:
        message = f"These building blocks are not available: {exc}"
        raise HTTPException(422, {"code": "type_unavailable", "message": message}) from exc
    # Nothing below reads the database: the connection goes back while the file
    # is built, and the record takes one for its insert only.
    await db.commit()
    data = await run_in_threadpool(exporter.write, export)
    await audit_log.record(
        db,
        action="access.export.govorg_workbook",
        category="access",
        actor=user,
        context={
            "cards": export.cards,
            "relationships": export.links,
            "size_bytes": len(data),
            **({"building_blocks": export.chosen} if export.chosen else {}),
        },
    )
    await db.commit()
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d_%H%M")
    kind = "collector" if export.chosen else "template" if blank else "workbook"
    name = f"govorg_{kind}_{lang if blank else stamp}.xlsx"
    return StreamingResponse(
        io.BytesIO(data),
        media_type=_XLSX,
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


async def _read(db: AsyncSession, user: User, file: UploadFile) -> importer.RawWorkbook:
    await require_inventory_browse(db, user)
    await _require_govorg(db)
    await db.commit()  # no connection is held while the file is read
    data = await file.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise HTTPException(413, {"code": "too_large", "message": "The workbook is too large"})
    try:
        return await run_in_threadpool(importer.read, data)
    except importer.NotAWorkbookError as exc:
        raise HTTPException(422, {"code": exc.code, "message": str(exc)}) from exc


async def _dry_run(
    db: AsyncSession, user: User, workbook: importer.RawWorkbook, lang: Language
) -> importer.Result:
    savepoint = await db.begin_nested()
    try:
        return await importer.run(db, user, workbook, lang=lang, dry_run=True)
    finally:
        await savepoint.rollback()
        # A value recalculated in memory after the last flush must not reach
        # the import that follows in the same session.
        for held in list(db.sync_session.identity_map.values()):
            if isinstance(held, (Card, Relation)):
                db.expunge(held)


@router.post("/preview", response_model=WorkbookResult)
async def preview_workbook(
    file: UploadFile = File(...),
    lang: Language = Form("en"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WorkbookResult:
    """What importing this workbook would change, and everything wrong with it."""
    workbook = await _read(db, user, file)
    result = await _dry_run(db, user, workbook, lang)
    return _out(result, workbook, applied=False)


@router.post("/import", response_model=WorkbookResult)
async def import_workbook(
    background: BackgroundTasks,
    file: UploadFile = File(...),
    digest: str = Form(...),
    lang: Language = Form("en"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WorkbookResult:
    """Import the workbook whose preview returned ``digest``: all of it, or
    nothing. When the inventory changed meanwhile the new preview comes back
    with ``applied: false``."""
    workbook = await _read(db, user, file)
    result = await _dry_run(db, user, workbook, lang)
    if result.has_errors or result.digest(workbook.digest) != digest or not result.changes:
        return _out(result, workbook, applied=False)
    savepoint = await db.begin_nested()
    try:
        result = await importer.run(db, user, workbook, lang=lang, dry_run=False)
    except BaseException:
        await savepoint.rollback()
        raise
    if result.has_errors:
        await savepoint.rollback()
        return _out(result, workbook, applied=False)
    await savepoint.commit()
    await db.commit()
    by_type: dict[str, list[dict]] = {}
    for notice in result.notifications:
        recipient = {k: v for k, v in notice.items() if k != "notif_type"}
        by_type.setdefault(notice["notif_type"], []).append(recipient)
    for notif_type, recipients in by_type.items():
        background.add_task(
            deliver_notification_batch, recipients, notif_type=notif_type, actor_id=user.id
        )
    return _out(result, workbook, applied=True)


def _out(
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
            )
            for i in result.issues[:limit]
        ],
        truncated=len(result.changes) > limit or len(result.issues) > limit,
    )
