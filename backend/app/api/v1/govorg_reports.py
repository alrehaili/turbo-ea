"""The core reports of the GovOrg metamodel. Read only.

[FORK FEATURE]
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
from app.models.card import Card
from app.models.user import User
from app.services import semantics
from app.services.card_read_scope import CardReadScope, require_card_readable
from app.services.govorg_reports import change, strategy, time_fit
from app.services.permission_service import PermissionService


def _require_govorg() -> None:
    if not semantics.is_govorg():
        raise HTTPException(404, "This report is not part of this metamodel")


router = APIRouter(
    prefix="/reports/govorg", tags=["GovOrg reports"], dependencies=[Depends(_require_govorg)]
)


async def _scope(db: AsyncSession, user: User) -> CardReadScope:
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    return await CardReadScope.load(db, user)


@router.get("/strategy-contribution")
async def strategy_contribution(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """What contributes to each objective, direct and inherited kept apart."""
    return await strategy.contribution(db, await _scope(db, user))


@router.get("/mandates")
async def mandate_coverage(
    as_of: date | None = Query(None, description="Default today, UTC"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Mandates in effect on the day, who is accountable and what realizes them."""
    on = as_of or datetime.now(timezone.utc).date()
    return await strategy.mandates(db, await _scope(db, user), on)


@router.get("/capabilities")
async def capability_coverage(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Coverage, confirmed maturity, target and open gap of every capability."""
    scope = await _scope(db, user)
    return await strategy.capabilities(
        db,
        scope,
        with_assessments=await PermissionService.check_permission(db, user, "assessments.view"),
    )


@router.get("/time")
async def time_rationalization(
    low_max: int = Query(2, ge=1, le=4, description="Highest score read as low"),
    high_min: int = Query(4, ge=2, le=5, description="Lowest score read as high"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """A TIME proposal for every application beside the recorded decision."""
    scope = await _scope(db, user)
    if low_max >= high_min:
        raise HTTPException(422, "The low scores must end below the high ones")
    return await time_fit.rationalization(db, user, scope, low_max=low_max, high_min=high_min)


@router.get("/replacements")
async def replacement_comparison(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Every recorded replacement, what still depends on the old card and what is open."""
    return await change.replacements(db, await _scope(db, user))


@router.get("/changes")
async def architecture_changes(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Architecture changes, the projects that make them and the delivery waves."""
    return await change.architecture_changes(db, await _scope(db, user))


@router.get("/project-alignment/{project_id}")
async def project_alignment(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """What is recorded about the alignment of one project."""
    scope = await _scope(db, user)
    await require_card_readable(db, user, project_id, mode="module")
    project = await db.get(Card, project_id)
    if (
        project is None
        or project.type != semantics.type_key("delivery")
        or project.status != "ACTIVE"
    ):
        raise HTTPException(404, "Project not found")
    may = PermissionService.check_permission
    named = PermissionService.holds_explicitly
    found = await change.alignment(
        db,
        scope,
        project,
        with_risks=await may(db, user, "risks.view"),
        with_gaps=await may(db, user, "assessments.view"),
        with_standards=await may(db, user, "tech_standards.view"),
    )
    return {
        **found,
        "can_manage": await named(db, user, "assessments.manage"),
        "can_review": await named(db, user, "assessments.review"),
        "can_approve": await named(db, user, "governance.approve_step"),
    }
