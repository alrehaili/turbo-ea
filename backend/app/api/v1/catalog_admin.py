"""Catalog connection administration (S01), behind ``catalog.manage``.

An administrator creates, tests, scopes, edits and deletes an OpenMetadata
connection here, in Turbo EA's UI, typing the server address (http or https,
public or private). When the operator sets ``CATALOG_ALLOWED_ORIGINS`` the
list is locked: the address must be one of those (``GET /origins`` lists them
for the form), and nothing saved here widens the list. The token is stored
encrypted and never returned. Writes are recorded on the Security & admin log,
with the credential never logged.
"""

from __future__ import annotations

import uuid
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.api.v1.catalog import hard_max_tables, http_error, snapshot
from app.core.encryption import encrypt_value
from app.database import get_db
from app.models.catalog_connection import CatalogConnection
from app.models.user import User
from app.services import audit_log
from app.services.catalog import egress, errors
from app.services.catalog import fqn as fqns
from app.services.catalog import service as catalog
from app.services.catalog.errors import CatalogError
from app.services.catalog.scope import schemas_of
from app.services.permission_service import PermissionService

router = APIRouter(prefix="/admin/catalog-connections", tags=["catalog-admin"])


class CatalogConnectionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    base_url: str = Field(min_length=1, max_length=500)
    token: str = Field(min_length=1, max_length=8192)
    timeout_seconds: int = Field(default=15, ge=1, le=60)
    max_tables: int = Field(default=50, ge=1, le=1000)
    enabled: bool = True


class CatalogConnectionUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    base_url: str | None = Field(default=None, min_length=1, max_length=500)
    # Omitted or null keeps the stored token; it is never echoed back.
    token: str | None = Field(default=None, min_length=1, max_length=8192)
    timeout_seconds: int | None = Field(default=None, ge=1, le=60)
    max_tables: int | None = Field(default=None, ge=1, le=1000)
    enabled: bool | None = None
    # Schemas chosen from ``/discover``; each is read back from the source.
    scope_schema_ids: list[uuid.UUID] | None = Field(default=None, max_length=50)


def _origin_allowed(base_url: str) -> bool:
    try:
        egress.check_origin(base_url)
        return True
    except CatalogError:
        return False


def _out(conn: CatalogConnection) -> dict[str, Any]:
    return {
        "id": str(conn.id),
        "provider": conn.provider,
        "name": conn.name,
        "base_url": conn.base_url,
        "origin_allowed": _origin_allowed(conn.base_url),
        "has_credentials": bool((conn.credentials or {}).get("_enc")),
        "scope": [{**s.as_dict(), "name": fqns.last(s.fqn)} for s in schemas_of(conn.scope)],
        "timeout_seconds": conn.timeout_seconds,
        "max_tables": conn.max_tables,
        "hard_max_tables": hard_max_tables(),
        "enabled": conn.enabled,
        "last_check_at": conn.last_check_at.isoformat() if conn.last_check_at else None,
        "last_check_status": conn.last_check_status,
        "last_check_error": conn.last_check_error,
        "api_version": conn.api_version,
        "created_at": conn.created_at.isoformat() if conn.created_at else None,
        "updated_at": conn.updated_at.isoformat() if conn.updated_at else None,
    }


def _target(conn: CatalogConnection) -> tuple[str, str, str]:
    return ("catalog_connection", str(conn.id), conn.name)


async def _get(db: AsyncSession, conn_id: uuid.UUID) -> CatalogConnection:
    conn = (
        await db.execute(select(CatalogConnection).where(CatalogConnection.id == conn_id))
    ).scalar_one_or_none()
    if conn is None:
        raise HTTPException(404, {"code": errors.NOT_FOUND, "message": "Connection not found."})
    return conn


def _checked_origin(base_url: str) -> str:
    try:
        return str(egress.check_origin(base_url)).rstrip("/")
    except CatalogError as exc:
        raise http_error(exc) from None


def _clamp(max_tables: int) -> int:
    if max_tables > hard_max_tables():
        raise http_error(
            CatalogError(
                errors.BAD_REQUEST,
                422,
                f"At most {hard_max_tables()} tables per diagram on this server.",
            )
        )
    return max_tables


@router.get("/origins")
async def list_origins(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> dict[str, Any]:
    """Whether the operator locked the servers, and which, for the connection form.

    ``locked`` false: the form takes any address it is typed. ``locked`` true:
    the form offers ``origins`` only.
    """
    await PermissionService.require_permission(db, user, "catalog.manage")
    return {
        "locked": egress.locked(),
        "origins": [str(o) for o in egress.allowed_origins()],
        "hard_max_tables": hard_max_tables(),
    }


@router.get("")
async def list_connections(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> list[dict[str, Any]]:
    await PermissionService.require_permission(db, user, "catalog.manage")
    rows = (
        (await db.execute(select(CatalogConnection).order_by(CatalogConnection.name)))
        .scalars()
        .all()
    )
    return [_out(c) for c in rows]


@router.post("", status_code=201)
async def create_connection(
    body: CatalogConnectionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    await PermissionService.require_permission(db, user, "catalog.manage")
    base_url = _checked_origin(body.base_url)
    conn = CatalogConnection(
        provider="openmetadata",
        name=body.name.strip(),
        base_url=base_url,
        credentials={"_enc": encrypt_value(body.token.strip())},
        scope={"schemas": []},
        timeout_seconds=body.timeout_seconds,
        max_tables=_clamp(body.max_tables),
        enabled=body.enabled,
    )
    db.add(conn)
    await db.flush()
    await audit_log.record(
        db,
        action="admin.catalog.connection.created",
        category="admin",
        actor=user,
        target=_target(conn),
        context={"base_url": base_url, "provider": "OpenMetadata"},
    )
    await db.commit()
    await db.refresh(conn)
    return _out(conn)


@router.patch("/{conn_id}")
async def update_connection(
    conn_id: uuid.UUID,
    body: CatalogConnectionUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    await PermissionService.require_permission(db, user, "catalog.manage")
    conn = await _get(db, conn_id)
    new_url = _checked_origin(body.base_url) if body.base_url is not None else conn.base_url
    new_token = body.token.strip() if body.token is not None else None

    resolved_scope = None
    if body.scope_schema_ids is not None:
        ids = [str(i) for i in dict.fromkeys(body.scope_schema_ids)]
        snap = snapshot(conn)
        snap = replace(snap, base_url=new_url, token=new_token or snap.token)
        await db.commit()  # release the pooled connection across the upstream reads
        try:
            resolved_scope = await catalog.resolve_scope(snap, ids) if ids else []
        except CatalogError as exc:
            raise http_error(exc) from None
        conn = await _get(db, conn_id)

    changes: dict[str, dict[str, Any]] = {}

    def setv(field: str, new: Any) -> None:
        old = getattr(conn, field)
        if new is not None and new != old:
            changes[field] = {"old": old, "new": new}
            setattr(conn, field, new)

    setv("name", body.name.strip() if body.name is not None else None)
    setv("base_url", new_url if body.base_url is not None else None)
    setv("timeout_seconds", body.timeout_seconds)
    setv("max_tables", _clamp(body.max_tables) if body.max_tables is not None else None)
    setv("enabled", body.enabled)
    if resolved_scope is not None:
        old_fqns = [s.fqn for s in schemas_of(conn.scope)]
        new_fqns = [s.fqn for s in resolved_scope]
        if old_fqns != new_fqns:
            changes["scope"] = {"old": old_fqns, "new": new_fqns}
        conn.scope = {"schemas": [s.as_dict() for s in resolved_scope]}
    credentials_changed = new_token is not None
    if new_token is not None:
        conn.credentials = {"_enc": encrypt_value(new_token)}
    if changes or credentials_changed:
        await audit_log.record(
            db,
            action="admin.catalog.connection.updated",
            category="admin",
            actor=user,
            target=_target(conn),
            changes=changes,
            context={"credentials_changed": credentials_changed},
        )
    await db.commit()
    await db.refresh(conn)
    return _out(conn)


@router.delete("/{conn_id}")
async def delete_connection(
    conn_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, bool]:
    await PermissionService.require_permission(db, user, "catalog.manage")
    conn = await _get(db, conn_id)
    await audit_log.record(
        db,
        action="admin.catalog.connection.deleted",
        category="admin",
        actor=user,
        target=_target(conn),
        context={"base_url": conn.base_url},
    )
    await db.delete(conn)
    await db.commit()
    return {"ok": True}


@router.post("/{conn_id}/test")
async def test_connection(
    conn_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Probe: the source's version and one scoped read. Stores only the health line."""
    await PermissionService.require_permission(db, user, "catalog.manage")
    conn = await _get(db, conn_id)
    snap = snapshot(conn)
    await db.commit()  # no pooled connection held across the upstream call
    result: dict[str, Any]
    try:
        probe = await catalog.test_connection(snap)
        ok = probe["scope_ok"] is not False
        result = {
            "ok": ok,
            "api_version": probe["api_version"],
            "scope_ok": probe["scope_ok"],
            "error": None if ok else {"code": errors.SCOPE_DENIED, "message": "Scope mismatch."},
        }
    except CatalogError as exc:
        result = {"ok": False, "api_version": None, "scope_ok": None, "error": exc.detail()}
    conn = await _get(db, conn_id)
    conn.last_check_at = datetime.now(UTC)
    conn.last_check_status = "ok" if result["ok"] else "failed"
    err = result["error"]
    conn.last_check_error = f"{err['code']}: {err['message']}" if err else None
    if result["api_version"]:
        conn.api_version = result["api_version"]
    await db.commit()
    return result


@router.get("/{conn_id}/discover")
async def discover(
    conn_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Databases and schemas in the source, for choosing the scope (entity references only)."""
    await PermissionService.require_permission(db, user, "catalog.manage")
    conn = await _get(db, conn_id)
    snap = snapshot(conn)
    await db.commit()
    try:
        return {"databases": await catalog.discover(snap)}
    except CatalogError as exc:
        raise http_error(exc) from None
