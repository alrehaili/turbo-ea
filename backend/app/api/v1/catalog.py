"""Read-only catalog explorer API (OpenMetadata).

Every route is a GET and needs ``catalog.view``; the table, graph and lineage
reads also need ``data_models.view`` (the explorer lives in the Data Model
Designer). Each read is confined to the connection's stored scope
(``services/catalog/scope.py``): a schema or table outside it is 403 and is
never looked up upstream. Nothing here writes to the database; the session is
released before any upstream call.
"""

from __future__ import annotations

import re
import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.config import settings
from app.core.encryption import decrypt_value
from app.database import get_db
from app.models.catalog_connection import CatalogConnection
from app.models.user import User
from app.services.catalog import errors
from app.services.catalog import fqn as fqns
from app.services.catalog import service as catalog
from app.services.catalog.errors import CatalogError
from app.services.catalog.scope import schemas_of
from app.services.permission_service import PermissionService

router = APIRouter(prefix="/catalog", tags=["catalog"])

_UUID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")


def valid_id(value: str) -> bool:
    """A catalog id as the explorer sends it: a UUID, nothing else."""
    return bool(_UUID.match(value))


def http_error(exc: CatalogError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=exc.detail())


def hard_max_tables() -> int:
    return max(1, settings.CATALOG_GRAPH_MAX_TABLES)


def snapshot(conn: CatalogConnection) -> catalog.ConnectionSnapshot:
    token = ""
    enc = (conn.credentials or {}).get("_enc")
    if isinstance(enc, str):
        token = decrypt_value(enc)
    return catalog.ConnectionSnapshot(
        id=str(conn.id),
        name=conn.name,
        provider=conn.provider,
        base_url=conn.base_url,
        token=token,
        timeout_seconds=conn.timeout_seconds,
        max_tables=min(conn.max_tables, hard_max_tables()),
        scope=dict(conn.scope or {}),
    )


async def _require(db: AsyncSession, user: User, *perms: str) -> None:
    for perm in perms:
        await PermissionService.require_permission(db, user, perm)


async def _may_open_source(db: AsyncSession, user: User) -> bool:
    """Whether the reader gets "Open in the catalog" links (they show the server address).

    Asked before ``load_enabled`` releases the session, never after an upstream call.
    """
    return await PermissionService.has_app_permission(db, user, "catalog.manage")


async def load_enabled(db: AsyncSession, conn_id: uuid.UUID) -> catalog.ConnectionSnapshot:
    """The connection as a snapshot, then the session's connection is released."""
    conn = (
        await db.execute(select(CatalogConnection).where(CatalogConnection.id == conn_id))
    ).scalar_one_or_none()
    if conn is None:
        raise HTTPException(404, {"code": errors.NOT_FOUND, "message": "Connection not found."})
    snap = snapshot(conn)
    enabled = conn.enabled
    # Release the pooled connection before any upstream call.
    await db.commit()
    if not enabled:
        raise http_error(
            CatalogError(errors.NOT_CONFIGURED, 409, "This catalog connection is switched off.")
        )
    return snap


def _segment_name(fqn: str) -> str | None:
    """The last segment of a stored FQN, or ``None`` when it cannot be read."""
    try:
        return fqns.last(fqn)
    except ValueError:
        return None


@router.get("/connections")
async def list_connections(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> list[dict[str, Any]]:
    """Connections a catalog viewer may explore: name, health and scoped schemas.

    No address and never a credential (the admin API shows the address).
    """
    await _require(db, user, "catalog.view")
    rows = (
        (await db.execute(select(CatalogConnection).order_by(CatalogConnection.name)))
        .scalars()
        .all()
    )
    out = []
    for c in rows:
        out.append(
            {
                "id": str(c.id),
                "name": c.name,
                "provider": c.provider,
                "enabled": c.enabled,
                "configured": bool((c.credentials or {}).get("_enc")),
                "last_check_status": c.last_check_status,
                "last_check_at": c.last_check_at.isoformat() if c.last_check_at else None,
                "max_tables": min(c.max_tables, hard_max_tables()),
                # The service and database each schema sits in, as the
                # administrator captured them from the source: the explorer's
                # tree shows these levels and invents none.
                "schemas": [
                    {
                        "id": s.id,
                        "fqn": s.fqn,
                        "name": fqns.last(s.fqn),
                        "service": _segment_name(s.service_fqn),
                        "database": _segment_name(s.database_fqn),
                    }
                    for s in schemas_of(c.scope)
                ],
            }
        )
    return out


@router.get("/connections/{conn_id}/tables")
async def list_tables(
    conn_id: uuid.UUID,
    schema: str = Query(..., min_length=36, max_length=36),
    q: str = Query("", max_length=200),
    cursor: str | None = Query(None, max_length=512),
    limit: int = Query(50, ge=1, le=catalog.MAX_LIST_LIMIT),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    await _require(db, user, "catalog.view", "data_models.view")
    if not _UUID.match(schema):
        raise http_error(CatalogError(errors.BAD_REQUEST, 422, "Invalid schema id."))
    snap = await load_enabled(db, conn_id)
    try:
        return await catalog.list_tables(snap, schema, q, cursor, limit)
    except CatalogError as exc:
        raise http_error(exc) from None


@router.get("/connections/{conn_id}/graph")
async def graph(
    conn_id: uuid.UUID,
    schema: str = Query(..., min_length=36, max_length=36),
    tables: str = Query(..., min_length=36, max_length=8192),
    closure: Literal["none", "parents"] = Query("none"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """The read-only graph for the selected tables (comma-separated source ids)."""
    await _require(db, user, "catalog.view", "data_models.view")
    ids = [t.strip() for t in tables.split(",") if t.strip()]
    if not _UUID.match(schema) or not ids or any(not _UUID.match(i) for i in ids):
        raise http_error(CatalogError(errors.BAD_REQUEST, 422, "Invalid schema or table id."))
    may_open = await _may_open_source(db, user)
    snap = await load_enabled(db, conn_id)
    try:
        body = await catalog.build_graph(
            snap, schema, [i.lower() for i in ids], closure, snap.max_tables
        )
        return catalog.withhold_source_links(body, may_open=may_open)
    except CatalogError as exc:
        raise http_error(exc) from None


@router.get("/connections/{conn_id}/tables/{table_id}/lineage")
async def lineage(
    conn_id: uuid.UUID,
    table_id: uuid.UUID,
    schema: str = Query(..., min_length=36, max_length=36),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Recorded lineage for one scoped table: edges, none recorded, or unavailable."""
    await _require(db, user, "catalog.view", "data_models.view")
    if not _UUID.match(schema):
        raise http_error(CatalogError(errors.BAD_REQUEST, 422, "Invalid schema id."))
    may_open = await _may_open_source(db, user)
    snap = await load_enabled(db, conn_id)
    try:
        body = await catalog.lineage_status(snap, schema, str(table_id))
        return catalog.withhold_source_links(body, may_open=may_open)
    except CatalogError as exc:
        raise http_error(exc) from None
