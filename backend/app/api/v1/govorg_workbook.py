"""The GovOrg Excel workbook: download, preview and import.

Only on a GovOrg database. A preview writes the workbook inside a savepoint and
rolls it back, so it reports exactly what the import would do. The import
repeats the preview first and writes only when the result is the one the person
saw and has no error.
"""

from __future__ import annotations

import io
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
from app.models.user import User
from app.schemas.govorg_workbook import WorkbookResult
from app.services import audit_log, govorg_metamodel
from app.services.card_read_scope import require_inventory_browse
from app.services.govorg_workbook import apply, exporter, importer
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


@router.post("/preview", response_model=WorkbookResult)
async def preview_workbook(
    file: UploadFile = File(...),
    lang: Language = Form("en"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WorkbookResult:
    """What importing this workbook would change, and everything wrong with it."""
    workbook = await _read(db, user, file)
    result = await apply.preview(db, user, workbook, lang)
    return apply.outcome(result, workbook, applied=False)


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
    result, applied = await apply.write(db, user, workbook, lang, digest)
    if applied:
        await db.commit()
        apply.notify(background, result, user)
    return apply.outcome(result, workbook, applied=applied)
