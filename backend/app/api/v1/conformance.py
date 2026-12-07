"""Versioned conformance policies and their read-only report (fix plan Part 08)."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db
from app.models.conformance_policy import ConformancePolicy
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.conformance import (
    active_policy,
    evaluate_policy,
    next_version,
    validate_rules,
)
from app.services.permission_service import PermissionService

router = APIRouter(prefix="/conformance", tags=["conformance"])


class PolicyCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    effective_from: date | None = None
    rules: list[dict]


def _policy_out(p: ConformancePolicy) -> dict:
    return {
        "id": str(p.id),
        "version": p.version,
        "name": p.name,
        "description": p.description,
        "status": p.status,
        "effective_from": p.effective_from.isoformat() if p.effective_from else None,
        "rules": p.rules or [],
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


@router.get("/policies")
async def list_policies(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Every policy version, newest first."""
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    res = await db.execute(select(ConformancePolicy).order_by(ConformancePolicy.version.desc()))
    return [_policy_out(p) for p in res.scalars().all()]


@router.post("/policies", status_code=201)
async def create_policy(
    body: PolicyCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Add a new draft version. Versions are never edited once written."""
    await PermissionService.require_permission(db, user, "admin.metamodel")
    try:
        rules = validate_rules(body.rules)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    policy = ConformancePolicy(
        version=await next_version(db),
        name=body.name.strip(),
        description=body.description,
        effective_from=body.effective_from,
        rules=rules,
        status="draft",
        created_by=user.id,
    )
    db.add(policy)
    await db.commit()
    await db.refresh(policy)
    return _policy_out(policy)


@router.post("/policies/{policy_id}/activate")
async def activate_policy(
    policy_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Make a draft the active version; the previous active version is retired."""
    await PermissionService.require_permission(db, user, "admin.metamodel")
    policy = await db.get(ConformancePolicy, policy_id)
    if policy is None:
        raise HTTPException(status_code=404, detail="Policy not found")
    if policy.status != "draft":
        raise HTTPException(status_code=409, detail="Only a draft can be activated")
    current = await active_policy(db)
    if current is not None:
        current.status = "retired"
    policy.status = "active"
    await db.commit()
    await db.refresh(policy)
    return _policy_out(policy)


@router.get("/report")
async def conformance_report(
    policy_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Per-rule conformance of the active (or a named) policy version."""
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    policy = await db.get(ConformancePolicy, policy_id) if policy_id else await active_policy(db)
    if policy is None:
        raise HTTPException(status_code=404, detail="No conformance policy")
    return await evaluate_policy(db, policy, read_scope=await CardReadScope.load(db, user))
