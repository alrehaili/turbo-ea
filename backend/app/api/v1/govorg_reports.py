"""The core reports of the GovOrg metamodel. Read only.

[FORK FEATURE]
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
from app.models.arb_review import ArbReview
from app.models.card import Card
from app.models.user import User
from app.services import (
    arb_status,
    assessment_kinds,
    ea_applicability,
    governance_settings,
    reporting_rules,
    semantics,
)
from app.services.card_read_scope import CardReadScope, require_card_readable
from app.services.govorg_reports import (
    ai,
    change,
    cloud,
    concentration,
    coverage,
    data,
    digitization,
    evidence,
    gate,
    integration,
    open_source,
    overlap,
    security,
    strategy,
    technology,
    time_fit,
    value,
    views,
)
from app.services.govorg_reports import readiness as inventory_readiness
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


async def _assessing(db: AsyncSession, user: User, kind: str) -> dict[str, Any]:
    """What the assessment of a row asks, and which of its steps the reader holds."""
    return {
        "criteria": assessment_kinds.CRITERIA[kind],
        "can_assess": await _may(db, user, "assessments.view"),
        **await _rights(db, user),
    }


async def _rights(db: AsyncSession, user: User) -> dict[str, bool]:
    """Which steps of an assessment the reader holds by name."""
    named = PermissionService.holds_explicitly
    return {
        "can_manage": await named(db, user, "assessments.manage"),
        "can_review": await named(db, user, "assessments.review"),
        "can_approve": await named(db, user, "governance.approve_step"),
    }


async def _may(db: AsyncSession, user: User, key: str) -> bool:
    return await PermissionService.check_permission(db, user, key)


def _today() -> date:
    return datetime.now(timezone.utc).date()


@router.get("/strategy-contribution")
async def strategy_contribution(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """What contributes to each objective, direct and inherited kept apart."""
    return await strategy.contribution(db, await _scope(db, user))


@router.get("/strategic-coverage")
async def strategic_coverage(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Which capabilities serve an objective, directly or through recorded work."""
    return await coverage.strategic_coverage(db, await _scope(db, user))


@router.get("/mandates")
async def mandate_coverage(
    as_of: date | None = Query(None, description="Default today, UTC"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Mandates in effect on the day, who is accountable and what realizes them."""
    on = as_of or datetime.now(timezone.utc).date()
    return await strategy.mandates(
        db,
        await _scope(db, user),
        on,
        sees_assessments=await _may(db, user, "assessments.view"),
    )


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


@router.get("/technology-exposure")
async def technology_exposure(
    first: int = Query(180, ge=1, le=3650, description="Days: the first window"),
    second: int = Query(365, ge=2, le=3650, description="Days: the second window"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Products past or near the end of support, by deployment and environment."""
    scope = await _scope(db, user)
    if first >= second:
        raise HTTPException(422, "The first window must be shorter than the second")
    today = datetime.now(timezone.utc).date()
    return await technology.lifecycle(db, scope, today, first=first, second=second)


@router.get("/cloud")
async def cloud_reuse_and_demand(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Cloud environments, who uses them today and what projects plan to use."""
    return await cloud.reuse_and_demand(db, user, await _scope(db, user))


@router.get("/data-ownership")
async def data_ownership(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Owner, domain, use, custody and authoritative source of every data object."""
    return await data.ownership(db, await _scope(db, user))


@router.get("/data-model-trace")
async def data_model_trace(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Each concept and the logical and physical entities linked to it."""
    return await data.trace(db, user, await _scope(db, user))


@router.get("/integration")
async def integration_landscape(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Every interface once, with its ends, data, pattern and external reach."""
    return await integration.landscape(db, await _scope(db, user))


@router.get("/inventory-readiness")
async def inventory_readiness_report(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """What the approved rules still ask of the cards put forward for approval."""
    return await inventory_readiness.inventory(db, await _scope(db, user))


@router.get("/dga-evidence")
async def dga_evidence(
    draft: bool = Query(False, description="The pack being prepared, not the approved one"),
    include_hidden: bool = Query(False, description="Count the hidden card types too"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Every DGA source requirement with the approved artifact that answers it."""
    scope = await _scope(db, user)
    await PermissionService.require_permission(db, user, "assessments.view")
    found = await evidence.pack(db, scope, draft=draft, include_hidden=include_hidden)
    return {**found, **await _rights(db, user)}


@router.get("/executive-value")
async def executive_value(
    period: str | None = Query(None, max_length=10, description="FY2026 or FY2026-Q4"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Governance coverage, decisions carried out, KPI results and benefits."""
    scope = await _scope(db, user)
    await PermissionService.require_permission(db, user, "reports.executive_dashboard")
    today = datetime.now(timezone.utc).date()
    try:
        return await value.executive_value(db, user, scope, today, period)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/views/{view}")
async def structure_view(
    view: views.View, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """A viewpoint that follows several relationships, as rows of cards."""
    await PermissionService.require_permission(db, user, "inventory.view")
    return await views.structure(db, await CardReadScope.load(db, user), view)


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
    found = await change.alignment(
        db,
        scope,
        project,
        with_risks=await may(db, user, "risks.view"),
        with_gaps=await may(db, user, "assessments.view"),
        with_standards=await may(db, user, "tech_standards.view"),
    )
    states, _, reviews = await ea_applicability.classify(db, [project])
    since = (await governance_settings.effective(db)).day
    own = reviews.get(project.id, [])
    found["gate"] = gate.gates([project], states, reviews, _today(), since)[project.id].state
    found["approval"] = gate.approval_now(own)
    found["review_need"] = states[project.id]
    found["board"] = await _board(db, user, own)
    return {**found, **await _rights(db, user)}


async def _board(db: AsyncSession, user: User, own: list[ArbReview]) -> dict:
    """The board decision that applies to a project and the review under way."""
    may = PermissionService.check_permission
    sees = await may(db, user, "arb.view")

    def shown(r: ArbReview | None) -> dict | None:
        if r is None or not sees:
            return None
        on = arb_status.decision_day(r)
        return {
            "id": str(r.id),
            "title": r.title,
            "status": r.status,
            "decision_date": on.isoformat() if on else None,
            "reason": r.decision_notes,
        }

    return {
        # The connected workflow: the board decides the assessment.
        "active": (await governance_settings.workflow(db)).active,
        "withheld": not sees,
        "decision": shown(arb_status.current_decision(own)),
        "open": shown(next((r for r in own if r.status in arb_status.IN_PROGRESS_STATUSES), None)),
        "can_raise": await may(db, user, "arb.manage"),
    }


@router.get("/digitization")
async def service_digitization(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Automation of services and processes, and how services are reached."""
    return await digitization.report(
        db, await _scope(db, user), _today(), rules=await reporting_rules.load(db)
    )


@router.get("/application-overlap")
async def application_overlap(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Applications that do the same work, as candidates for an assessment."""
    scope = await _scope(db, user)
    assessed = await _may(db, user, "assessments.view")
    found = await overlap.report(db, scope, _today(), with_assessments=assessed)
    return {**found, **await _assessing(db, user, assessment_kinds.OVERLAP)}


@router.get("/open-source")
async def open_source_adoption(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Open-source applications and components, kept apart, and the candidates."""
    scope = await _scope(db, user)
    assessed = await _may(db, user, "assessments.view")
    found = await open_source.report(db, scope, _today(), with_assessments=assessed)
    return {**found, **await _assessing(db, user, assessment_kinds.OPEN_SOURCE)}


@router.get("/infrastructure-concentration")
async def infrastructure_concentration(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """What each data center, cloud and cluster carries."""
    return await concentration.report(db, await _scope(db, user), _today())


@router.get("/security-alignment")
async def security_alignment(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Declared protections, policies, risks and assessment of each asset."""
    scope = await _scope(db, user)
    found = await security.report(
        db,
        scope,
        _today(),
        with_assessments=await _may(db, user, "assessments.view"),
        with_risks=await _may(db, user, "risks.view"),
    )
    return {**found, **await _assessing(db, user, assessment_kinds.SECURITY)}


@router.get("/ai-readiness")
async def ai_readiness(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    """Each AI use case with its need, solution, data and open points."""
    scope = await _scope(db, user)
    assessed = await _may(db, user, "assessments.view")
    found = await ai.report(db, scope, with_assessments=assessed)
    return {**found, **await _assessing(db, user, assessment_kinds.AI)}
