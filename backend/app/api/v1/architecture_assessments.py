"""Capability assessments, architecture gaps and shared assessments (GovOrg, WP3.2).

Reading needs ``assessments.view`` and preparing ``assessments.manage``; the owner
of a capability and the owner's delegate may do both for that capability.
Reviewing needs ``assessments.review`` and approving ``governance.approve_step``,
each granted to the role by name: administrator rights alone give neither.
Confirming the current level is for the owner or the delegate
(``services/assessment_governance.py``).

A card the caller may not read does not exist here: a record about it answers
404, a hidden project or item is left out, and the counts taken over the whole
landscape are given only to a caller who may read all of it.

Rules live in ``services/capability_gaps.py`` and
``services/architecture_assessments.py``.

[FORK]
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator, Iterable
from contextlib import asynccontextmanager
from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
from app.models.architecture_assessment import (
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
    ArchitectureGap,
    ArchitectureGapProject,
    ArchitectureGapTarget,
    AssessmentDelegation,
    CapabilityAssessment,
)
from app.models.card import Card
from app.models.governance_transition import (
    INSTRUMENT_ASSESSMENT,
    INSTRUMENT_CAPABILITY,
    INSTRUMENT_GAP,
)
from app.models.user import User
from app.services import architecture_assessments as store
from app.services import assessment_governance as governance
from app.services import capability_gaps as gaps
from app.services import deployment_compliance, project_governance, semantics
from app.services.card_read_scope import CardReadScope, require_card_readable
from app.services.governance_transitions import LifecycleError, transition_history
from app.services.permission_service import PermissionService

VIEW = "assessments.view"
MANAGE = "assessments.manage"
REVIEW = "assessments.review"
APPROVE = "governance.approve_step"


def _require_govorg() -> None:
    if not semantics.is_govorg():
        raise HTTPException(404, "Architecture assessments are not part of this metamodel")


router = APIRouter(tags=["Architecture assessments"], dependencies=[Depends(_require_govorg)])

Level = Field(default=None, ge=1, le=5)
Coverage = Literal["met", "partially_met", "not_met", "not_assessed", "not_applicable"]
Result = Literal[
    "compliant", "non_compliant", "approved_exception", "not_assessed", "not_applicable"
]
LongText = Field(default=None, max_length=4000)


class CapabilityAssessmentCreate(BaseModel):
    assessed_on: date
    scope: str = Field(min_length=1, max_length=4000)
    current_level: int | None = Level
    current_coverage: Coverage = "not_assessed"
    evidence: str | None = LongText
    target_level: int | None = Level
    target_criteria: str | None = LongText
    target_source: str | None = Field(default=None, max_length=300)


class CapabilityAssessmentUpdate(BaseModel):
    assessed_on: date | None = None
    scope: str | None = LongText
    current_level: int | None = Level
    current_coverage: Coverage | None = None
    evidence: str | None = LongText
    target_level: int | None = Level
    target_criteria: str | None = LongText
    target_source: str | None = Field(default=None, max_length=300)


class Review(BaseModel):
    decision: Literal["accept", "return"]
    note: str | None = LongText


class DelegationCreate(BaseModel):
    user_id: uuid.UUID
    valid_until: date
    reason: str = Field(min_length=1, max_length=2000)


class TargetRevision(BaseModel):
    target_level: int | None = Level
    acceptance_criteria: str | None = LongText
    source: str = Field(min_length=1, max_length=300)
    reason: str = Field(min_length=1, max_length=4000)


class TargetDecision(BaseModel):
    decision: Literal["approve", "reject"]
    note: str | None = LongText


class GapCreate(BaseModel):
    card_id: uuid.UUID
    basis: Literal["maturity", "coverage"]
    finding: str | None = LongText


class ClosureSubmit(BaseModel):
    evidence: str = Field(min_length=1, max_length=4000)


class ClosureDecision(BaseModel):
    decision: Literal["approve", "return"]
    note: str | None = LongText


class GapWithdraw(BaseModel):
    reason: str = Field(min_length=1, max_length=4000)


class GapProjectLink(BaseModel):
    project_id: uuid.UUID
    note: str | None = LongText


Kind = Literal[
    "standards",
    "project_alignment",
    "dga_evidence",
    "application_overlap",
    "open_source",
    "security_alignment",
    "ai_readiness",
]
Recommendation = Literal["reuse", "integrate", "consolidate", "retain"]


class AssessmentItemCreate(BaseModel):
    criterion: str = Field(min_length=1, max_length=300)
    card_id: uuid.UUID | None = None
    result: Result = "not_assessed"
    exception_id: uuid.UUID | None = None
    evidence: str | None = LongText
    sort_order: int = 0


class AssessmentCreate(BaseModel):
    kind: Kind
    title: str = Field(min_length=1, max_length=300)
    subject_card_id: uuid.UUID | None = None
    #: The other application of an overlap assessment.
    related_card_id: uuid.UUID | None = None
    recommendation: Recommendation | None = None
    scope: str = Field(min_length=1, max_length=4000)
    as_of: date
    #: Results recorded together with the assessment.
    items: list[AssessmentItemCreate] = Field(default_factory=list, max_length=200)


class RequirementAnswer(BaseModel):
    #: Several at once: one artifact often answers a whole block.
    criteria: list[str] = Field(min_length=1, max_length=1000)
    result: Result
    card_id: uuid.UUID | None = None
    evidence: str | None = LongText


class StandardsCheckRecord(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    scope: str = Field(min_length=1, max_length=4000)


class AssessmentUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=300)
    scope: str | None = LongText
    as_of: date | None = None
    recommendation: Recommendation | None = None


class AssessmentItemUpdate(BaseModel):
    criterion: str | None = Field(default=None, max_length=300)
    card_id: uuid.UUID | None = None
    result: Result | None = None
    exception_id: uuid.UUID | None = None
    evidence: str | None = LongText
    sort_order: int | None = None


class AssessmentDecision(BaseModel):
    decision: Literal["approved", "conditional", "rejected"]
    note: str | None = LongText


# ── Shared helpers ───────────────────────────────────────────────────────


@asynccontextmanager
async def _write(db: AsyncSession) -> AsyncIterator[None]:
    """Commit the step, or answer with the rule it broke."""
    try:
        yield
        await db.commit()
    except LifecycleError as err:
        await db.rollback()
        raise HTTPException(err.status, {"code": err.code, "message": str(err)}) from err
    except IntegrityError as err:
        # Two people did the same step at once; the unique indexes let one through.
        await db.rollback()
        raise HTTPException(
            409, {"code": "conflict", "message": "Somebody else changed this. Reload and retry"}
        ) from err


def _changes(body: BaseModel, *required: str) -> dict[str, Any]:
    """The fields the caller sent; a required one cannot be cleared."""
    values = body.model_dump(exclude_unset=True)
    for key in required:
        if key in values and values[key] is None:
            raise HTTPException(422, f"{key} cannot be empty")
    return values


async def _card(db: AsyncSession, user: User, card_id: uuid.UUID) -> Card:
    await require_card_readable(db, user, card_id, mode="module")
    card = await db.get(Card, card_id)
    if card is None:
        raise HTTPException(404, "Card not found")
    return card


async def _may(db: AsyncSession, user: User, permission: str, card_id: uuid.UUID) -> bool:
    """The permission, or the owner of the capability. Preparing takes the
    permission by name: administrator rights do not give it (GD-32)."""
    if permission == MANAGE:
        held = await PermissionService.holds_explicitly(db, user, permission)
    else:
        held = await PermissionService.check_permission(db, user, permission)
    return held or await _is_accountable(db, user, card_id)


async def _is_accountable(db: AsyncSession, user: User, card_id: uuid.UUID) -> bool:
    """The owner of the capability, or the delegate the owner named."""
    return (
        await governance.is_owner(db, card_id, user.id)
        or await governance.active_delegation(db, card_id, user.id) is not None
    )


async def _require(db: AsyncSession, user: User, permission: str, card_id: uuid.UUID) -> None:
    if not await _may(db, user, permission, card_id):
        raise HTTPException(403, "Insufficient permissions")


async def _require_named(db: AsyncSession, user: User, permission: str) -> None:
    """Preparing, reviewing or approving: the permission must be granted to the
    role by name. Being an administrator is not enough."""
    await PermissionService.require_permission(db, user, VIEW)
    if not await PermissionService.holds_explicitly(db, user, permission):
        raise HTTPException(
            403, "This step needs its own permission; administrator rights do not give it"
        )


async def _users(db: AsyncSession, ids: Iterable[uuid.UUID | None]) -> dict[uuid.UUID, dict]:
    wanted = {i for i in ids if i is not None}
    if not wanted:
        return {}
    rows = await db.execute(select(User.id, User.display_name).where(User.id.in_(wanted)))
    return {uid: {"id": str(uid), "display_name": name} for uid, name in rows.all()}


async def _cards(
    db: AsyncSession, scope: CardReadScope, ids: Iterable[uuid.UUID | None]
) -> dict[uuid.UUID, dict]:
    """The cards of ``ids`` the caller may read."""
    wanted = {i for i in ids if i is not None}
    if not wanted:
        return {}
    rows = await db.execute(
        select(Card.id, Card.name, Card.type, Card.status).where(
            Card.id.in_(wanted), *scope.where(Card, mode="module")
        )
    )
    return {
        cid: {"id": str(cid), "name": name, "type": ctype, "status": status}
        for cid, name, ctype, status in rows.all()
    }


# ── Capability assessments ───────────────────────────────────────────────


async def _assessment_rows(
    db: AsyncSession, scope: CardReadScope, rows: list[CapabilityAssessment]
) -> list[dict]:
    names = await _users(
        db,
        (
            i
            for r in rows
            for i in (
                r.created_by,
                r.submitted_by,
                r.reviewed_by,
                r.confirmed_by,
                r.confirmed_for,
                r.target_proposed_by,
                r.target_approved_by,
            )
        ),
    )
    whole = scope.is_unrestricted(mode="module")
    return [
        {
            "id": str(r.id),
            "card_id": str(r.card_id),
            "status": r.status,
            "assessed_on": gaps.iso(r.assessed_on),
            "scope": r.scope,
            "rule_version": r.rule_version,
            "current_level": r.current_level,
            "current_coverage": r.current_coverage,
            "evidence": r.evidence,
            # Counted over every card, so only for a caller who may read them all.
            "process_count": r.process_count if whole else None,
            "application_count": r.application_count if whole else None,
            "counts_restricted": not whole,
            "target_level": r.target_level,
            "target_criteria": r.target_criteria,
            "target_source": r.target_source,
            "target_proposed_by": names.get(r.target_proposed_by) if r.target_proposed_by else None,
            "target_approved_by": names.get(r.target_approved_by) if r.target_approved_by else None,
            "target_approved_at": gaps.iso(r.target_approved_at),
            "created_by": names.get(r.created_by) if r.created_by else None,
            "created_at": gaps.iso(r.created_at),
            "submitted_by": names.get(r.submitted_by) if r.submitted_by else None,
            "submitted_at": gaps.iso(r.submitted_at),
            "reviewed_by": names.get(r.reviewed_by) if r.reviewed_by else None,
            "reviewed_at": gaps.iso(r.reviewed_at),
            "review_note": r.review_note,
            "confirmed_by": names.get(r.confirmed_by) if r.confirmed_by else None,
            "confirmed_for": names.get(r.confirmed_for) if r.confirmed_for else None,
            "confirmed_at": gaps.iso(r.confirmed_at),
            "signatures": r.signatures,
        }
        for r in rows
    ]


async def _delegation_rows(db: AsyncSession, card_id: uuid.UUID) -> list[dict]:
    rows = await governance.delegations_of(db, card_id)
    names = await _users(db, (i for r in rows for i in (r.owner_id, r.delegate_id)))
    return [
        {
            "id": str(r.id),
            "owner": names.get(r.owner_id),
            "delegate": names.get(r.delegate_id),
            "valid_until": gaps.iso(r.valid_until),
            "reason": r.reason,
            "created_at": gaps.iso(r.created_at),
            "revoked_at": gaps.iso(r.revoked_at),
        }
        for r in rows
    ]


async def _capability_payload(db: AsyncSession, user: User, card: Card) -> dict:
    scope = await CardReadScope.load(db, user)
    rows = await gaps.assessments_of(db, card.id)
    confirmed = gaps.latest_confirmed(rows, "maturity")
    recorded = gaps.recorded_maturity(card, confirmed)
    history = await _assessment_rows(db, scope, rows)
    gap_rows = await db.execute(
        select(ArchitectureGap)
        .where(ArchitectureGap.card_id == card.id)
        .order_by(ArchitectureGap.created_at.desc())
    )
    return {
        "card_id": str(card.id),
        "card_name": card.name,
        # What the card says now. No level reads "Not assessed", never zero.
        "latest_recorded": {
            "level": recorded.level,
            "assessed_on": recorded.assessed_on,
            "confirmed": recorded.confirmed,
        },
        # What the owner last confirmed. An edit of the card does not change it.
        "latest_confirmed": next(
            (
                {
                    "level": row["current_level"],
                    "assessed_on": row["assessed_on"],
                    "confirmed_by": row["confirmed_by"],
                    "confirmed_for": row["confirmed_for"],
                    "confirmed_at": row["confirmed_at"],
                    "assessment_id": row["id"],
                }
                for row in history
                if confirmed is not None and row["id"] == str(confirmed.id)
            ),
            None,
        ),
        "assessments": history,
        "gaps": await _gap_rows(db, scope, list(gap_rows.scalars().all())),
        "can_edit": await _may(db, user, MANAGE, card.id),
        "delegations": await _delegation_rows(db, card.id),
        "can_delegate": await governance.is_owner(db, card.id, user.id),
        "can_review": await PermissionService.holds_explicitly(db, user, REVIEW),
        "can_confirm": await _is_accountable(db, user, card.id),
        "can_approve": await PermissionService.holds_explicitly(db, user, APPROVE),
    }


@router.get("/cards/{card_id}/capability-assessments")
async def get_capability_assessments(
    card_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    card = await _card(db, user, card_id)
    await _require(db, user, VIEW, card_id)
    return await _capability_payload(db, user, card)


@router.post("/cards/{card_id}/capability-assessments", status_code=201)
async def create_capability_assessment(
    card_id: uuid.UUID,
    body: CapabilityAssessmentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    card = await _card(db, user, card_id)
    await _require(db, user, MANAGE, card_id)
    async with _write(db):
        await gaps.create_assessment(db, card, body.model_dump(exclude_unset=True), user)
    return await _capability_payload(db, user, card)


async def _capability_assessment(
    db: AsyncSession, user: User, assessment_id: uuid.UUID
) -> tuple[CapabilityAssessment, Card]:
    """The record, locked for this step, and its capability."""
    row = (
        await db.execute(
            select(CapabilityAssessment)
            .where(CapabilityAssessment.id == assessment_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(404, "Assessment not found")
    try:
        return row, await _card(db, user, row.card_id)
    except HTTPException as err:
        raise HTTPException(404, "Assessment not found") from err


@router.patch("/capability-assessments/{assessment_id}")
async def update_capability_assessment(
    assessment_id: uuid.UUID,
    body: CapabilityAssessmentUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row, card = await _capability_assessment(db, user, assessment_id)
    await _require(db, user, MANAGE, card.id)
    values = _changes(body, "assessed_on", "scope", "current_coverage")
    async with _write(db):
        await gaps.update_assessment(db, row, card, values, user)
    return await _capability_payload(db, user, card)


@router.delete("/capability-assessments/{assessment_id}", status_code=204)
async def delete_capability_assessment(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Discard a draft. One that was confirmed, or whose target was approved, is kept."""
    row, card = await _capability_assessment(db, user, assessment_id)
    await _require(db, user, MANAGE, card.id)
    async with _write(db):
        if row.status != "draft" or row.target_approved_at is not None:
            raise LifecycleError(
                409, "not_a_draft", "Only a draft without an approved target can be deleted"
            )
        await db.delete(row)


@router.post("/capability-assessments/{assessment_id}/submit")
async def submit_capability_assessment(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row, card = await _capability_assessment(db, user, assessment_id)
    await _require(db, user, MANAGE, card.id)
    async with _write(db):
        await gaps.submit_assessment(db, row, card, user)
    return await _capability_payload(db, user, card)


@router.post("/capability-assessments/{assessment_id}/review")
async def review_capability_assessment(
    assessment_id: uuid.UUID,
    body: Review,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, REVIEW)
    row, card = await _capability_assessment(db, user, assessment_id)
    async with _write(db):
        await gaps.review_assessment(db, row, card, body.decision == "accept", body.note, user)
    return await _capability_payload(db, user, card)


@router.post("/cards/{card_id}/assessment-delegations", status_code=201)
async def delegate_assessment(
    card_id: uuid.UUID,
    body: DelegationCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The owner lets somebody confirm this capability's assessments for a time."""
    card = await _card(db, user, card_id)
    async with _write(db):
        gaps.require_capability(card)
        await governance.delegate(
            db, card.id, user, await db.get(User, body.user_id), body.valid_until, body.reason
        )
    return await _capability_payload(db, user, card)


@router.post("/assessment-delegations/{delegation_id}/revoke")
async def revoke_assessment_delegation(
    delegation_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = await db.get(AssessmentDelegation, delegation_id)
    if row is None:
        raise HTTPException(404, "Delegation not found")
    try:
        card = await _card(db, user, row.card_id)
    except HTTPException as err:
        raise HTTPException(404, "Delegation not found") from err
    async with _write(db):
        await governance.revoke(db, row, user)
    return await _capability_payload(db, user, card)


@router.post("/capability-assessments/{assessment_id}/confirm")
async def confirm_capability_assessment(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row, card = await _capability_assessment(db, user, assessment_id)
    async with _write(db):
        await gaps.confirm_assessment(db, row, card, user)
    return await _capability_payload(db, user, card)


@router.post("/capability-assessments/{assessment_id}/approve-target")
async def approve_capability_target(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, APPROVE)
    row, card = await _capability_assessment(db, user, assessment_id)
    async with _write(db):
        await gaps.approve_target(db, row, card, user)
    return await _capability_payload(db, user, card)


@router.get("/capability-assessments/{assessment_id}/history")
async def get_capability_assessment_history(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = await db.get(CapabilityAssessment, assessment_id)
    if row is None:
        raise HTTPException(404, "Assessment not found")
    await _card(db, user, row.card_id)
    await _require(db, user, VIEW, row.card_id)
    return await transition_history(db, INSTRUMENT_CAPABILITY, row.id)


# ── Gaps ─────────────────────────────────────────────────────────────────


def _gap_progress(
    gap: ArchitectureGap,
    revisions: list[ArchitectureGapTarget],
    assessments: list[CapabilityAssessment],
) -> dict[str, Any]:
    """The target in force and what the latest confirmed assessment leaves of the gap."""
    target = gaps.target_in_force(gap, revisions)
    found = gaps.progress(gap, target, assessments)
    row = found.assessment
    return {
        "target": {
            "revision": target.revision,
            "level": target.level,
            "acceptance_criteria": target.criteria,
        },
        "progress": {
            "assessment_id": str(row.id) if row else None,
            "assessed_on": gaps.iso(row.assessed_on) if row else None,
            "current_level": row.current_level if row else None,
            "current_coverage": row.current_coverage if row else None,
            "remaining_gap": found.remaining,
            "improvement": found.improvement,
            "target_met": found.target_met,
        },
    }


def _revision_row(row: ArchitectureGapTarget, names: dict[uuid.UUID, dict]) -> dict[str, Any]:
    return {
        "revision": row.revision,
        "status": row.status,
        "target_level": row.target_level,
        "acceptance_criteria": row.acceptance_criteria,
        "source": row.source,
        "reason": row.reason,
        "proposed_by": names.get(row.proposed_by) if row.proposed_by else None,
        "proposed_at": gaps.iso(row.proposed_at),
        "decided_by": names.get(row.decided_by) if row.decided_by else None,
        "decided_at": gaps.iso(row.decided_at),
        "decision_note": row.decision_note,
        "signatures": row.signatures,
    }


async def _gap_rows(
    db: AsyncSession, scope: CardReadScope, rows: list[ArchitectureGap]
) -> list[dict]:
    links = (
        list(
            (
                await db.execute(
                    select(ArchitectureGapProject)
                    .where(ArchitectureGapProject.gap_id.in_([r.id for r in rows]))
                    .order_by(ArchitectureGapProject.created_at)
                )
            )
            .scalars()
            .all()
        )
        if rows
        else []
    )
    cards = await _cards(
        db, scope, [*(r.card_id for r in rows), *(link.project_id for link in links)]
    )
    revisions = await gaps.revisions_of(db, [r.id for r in rows])
    assessed = await gaps.assessments_by_card(db, {r.card_id for r in rows})
    names = await _users(
        db,
        [
            *(i for r in rows for i in (r.created_by, r.submitted_by, r.decided_by)),
            *(i for g in revisions.values() for t in g for i in (t.proposed_by, t.decided_by)),
        ],
    )
    return [
        {
            "id": str(r.id),
            "reference": r.reference,
            "card": cards[r.card_id],
            "basis": r.basis,
            "status": r.status,
            "assessment_id": str(r.assessment_id),
            # As it was when the gap was opened; never rewritten.
            "original": {
                "current_level": r.current_level,
                "target_level": r.target_level,
                "gap": gaps.gap_size(r),
                "current_coverage": r.current_coverage,
                "acceptance_criteria": r.acceptance_criteria,
            },
            **_gap_progress(r, revisions[r.id], assessed.get(r.card_id, [])),
            "target_revisions": [_revision_row(t, names) for t in revisions[r.id]],
            "finding": r.finding,
            "projects": [
                {**cards[link.project_id], "note": link.note}
                for link in links
                if link.gap_id == r.id and link.project_id in cards
            ],
            "closure_assessment_id": (
                str(r.closure_assessment_id) if r.closure_assessment_id else None
            ),
            "closure_evidence": r.closure_evidence,
            "created_by": names.get(r.created_by) if r.created_by else None,
            "created_at": gaps.iso(r.created_at),
            "submitted_by": names.get(r.submitted_by) if r.submitted_by else None,
            "submitted_at": gaps.iso(r.submitted_at),
            "decided_by": names.get(r.decided_by) if r.decided_by else None,
            "decided_at": gaps.iso(r.decided_at),
            "signatures": r.signatures,
        }
        for r in rows
        if r.card_id in cards
    ]


async def _gap_payload(db: AsyncSession, user: User, gap: ArchitectureGap) -> dict:
    scope = await CardReadScope.load(db, user)
    rows = await _gap_rows(db, scope, [gap])
    if not rows:
        raise HTTPException(404, "Gap not found")
    return {
        **rows[0],
        "history": await transition_history(db, INSTRUMENT_GAP, gap.id),
        "can_edit": await _may(db, user, MANAGE, gap.card_id),
        "can_approve": await PermissionService.holds_explicitly(db, user, APPROVE),
    }


async def _gap(db: AsyncSession, user: User, gap_id: uuid.UUID) -> tuple[ArchitectureGap, Card]:
    row = (
        await db.execute(
            select(ArchitectureGap).where(ArchitectureGap.id == gap_id).with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(404, "Gap not found")
    try:
        return row, await _card(db, user, row.card_id)
    except HTTPException as err:
        raise HTTPException(404, "Gap not found") from err


@router.get("/architecture-gaps")
async def list_gaps(
    card_id: uuid.UUID | None = None,
    project_id: uuid.UUID | None = None,
    status: Literal["open", "closure_submitted", "closed", "withdrawn"] | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, VIEW)
    scope = await CardReadScope.load(db, user)
    query = (
        select(ArchitectureGap)
        .join(Card, Card.id == ArchitectureGap.card_id)
        .where(*scope.where(Card, mode="module"))
    )
    if card_id is not None:
        query = query.where(ArchitectureGap.card_id == card_id)
    if status is not None:
        query = query.where(ArchitectureGap.status == status)
    if project_id is not None:
        if not await _cards(db, scope, [project_id]):
            return []
        query = query.where(
            ArchitectureGap.id.in_(
                select(ArchitectureGapProject.gap_id).where(
                    ArchitectureGapProject.project_id == project_id
                )
            )
        )
    rows = await db.execute(
        query.order_by(ArchitectureGap.reference.desc()).offset(offset).limit(limit)
    )
    return await _gap_rows(db, scope, list(rows.scalars().all()))


@router.post("/architecture-gaps", status_code=201)
async def open_gap(
    body: GapCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    card = await _card(db, user, body.card_id)
    await _require(db, user, MANAGE, card.id)
    async with _write(db):
        gap = await gaps.open_gap(db, card, body.basis, body.finding, user)
    return await _gap_payload(db, user, gap)


@router.get("/architecture-gaps/{gap_id}")
async def get_gap(
    gap_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    gap = await db.get(ArchitectureGap, gap_id)
    if gap is None:
        raise HTTPException(404, "Gap not found")
    payload = await _gap_payload(db, user, gap)
    await _require(db, user, VIEW, gap.card_id)
    return payload


@router.put("/architecture-gaps/{gap_id}/projects")
async def link_gap_project(
    gap_id: uuid.UUID,
    body: GapProjectLink,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    gap, card = await _gap(db, user, gap_id)
    await _require(db, user, MANAGE, card.id)
    project = await _card(db, user, body.project_id)
    async with _write(db):
        await gaps.link_project(db, gap, project, body.note, user)
    return await _gap_payload(db, user, gap)


@router.delete("/architecture-gaps/{gap_id}/projects/{project_id}")
async def unlink_gap_project(
    gap_id: uuid.UUID,
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    gap, card = await _gap(db, user, gap_id)
    await _require(db, user, MANAGE, card.id)
    await _card(db, user, project_id)
    async with _write(db):
        await gaps.unlink_project(db, gap, project_id)
    return await _gap_payload(db, user, gap)


@router.post("/architecture-gaps/{gap_id}/target-revisions", status_code=201)
async def propose_gap_target(
    gap_id: uuid.UUID,
    body: TargetRevision,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    gap, card = await _gap(db, user, gap_id)
    await _require(db, user, MANAGE, card.id)
    async with _write(db):
        await gaps.propose_target(db, gap, card, body.model_dump(), user)
    return await _gap_payload(db, user, gap)


@router.post("/architecture-gaps/{gap_id}/target-revisions/decide")
async def decide_gap_target(
    gap_id: uuid.UUID,
    body: TargetDecision,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, APPROVE)
    gap, card = await _gap(db, user, gap_id)
    async with _write(db):
        await gaps.decide_target(db, gap, card, body.decision == "approve", body.note, user)
    return await _gap_payload(db, user, gap)


@router.post("/architecture-gaps/{gap_id}/submit-closure")
async def submit_gap_closure(
    gap_id: uuid.UUID,
    body: ClosureSubmit,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    gap, card = await _gap(db, user, gap_id)
    await _require(db, user, MANAGE, card.id)
    async with _write(db):
        await gaps.submit_closure(db, gap, card, body.evidence, user)
    return await _gap_payload(db, user, gap)


@router.post("/architecture-gaps/{gap_id}/decide-closure")
async def decide_gap_closure(
    gap_id: uuid.UUID,
    body: ClosureDecision,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, APPROVE)
    gap, card = await _gap(db, user, gap_id)
    async with _write(db):
        await gaps.decide_closure(db, gap, card, body.decision == "approve", body.note, user)
    return await _gap_payload(db, user, gap)


@router.post("/architecture-gaps/{gap_id}/withdraw")
async def withdraw_gap(
    gap_id: uuid.UUID,
    body: GapWithdraw,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, APPROVE)
    gap, card = await _gap(db, user, gap_id)
    async with _write(db):
        await gaps.withdraw_gap(db, gap, card, body.reason, user)
    return await _gap_payload(db, user, gap)


# ── Shared architecture assessments ──────────────────────────────────────


async def _store_rows(
    db: AsyncSession, scope: CardReadScope, rows: list[ArchitectureAssessment], *, items: bool
) -> list[dict]:
    by_assessment = await store.items_of(db, [r.id for r in rows])
    every = [item for group in by_assessment.values() for item in group]
    cards = await _cards(
        db,
        scope,
        [
            *(i for r in rows for i in (r.subject_card_id, r.related_card_id)),
            *(item.card_id for item in every),
        ],
    )
    names = await _users(
        db,
        [
            *(i for r in rows for i in (r.created_by, r.submitted_by, r.reviewed_by, r.decided_by)),
            *(item.recorded_by for item in every),
        ],
    )
    out = []
    for r in rows:
        if any(i is not None and i not in cards for i in (r.subject_card_id, r.related_card_id)):
            continue
        visible = [i for i in by_assessment[r.id] if i.card_id is None or i.card_id in cards]
        payload: dict[str, Any] = {
            "id": str(r.id),
            "kind": r.kind,
            "title": r.title,
            "subject": cards.get(r.subject_card_id) if r.subject_card_id else None,
            "related": cards.get(r.related_card_id) if r.related_card_id else None,
            "recommendation": r.recommendation,
            "scope": r.scope,
            "as_of": gaps.iso(r.as_of),
            "rule_version": r.rule_version,
            "status": r.status,
            # Decided by this board review; the page asks the board for it.
            "review_id": str(r.arb_review_id) if r.arb_review_id else None,
            "item_count": len(visible),
            "result_counts": store.result_counts(visible),
            "created_by": names.get(r.created_by) if r.created_by else None,
            "created_at": gaps.iso(r.created_at),
            "submitted_by": names.get(r.submitted_by) if r.submitted_by else None,
            "submitted_at": gaps.iso(r.submitted_at),
            "reviewed_by": names.get(r.reviewed_by) if r.reviewed_by else None,
            "reviewed_at": gaps.iso(r.reviewed_at),
            "review_note": r.review_note,
            "decided_by": names.get(r.decided_by) if r.decided_by else None,
            "decided_at": gaps.iso(r.decided_at),
            "decision_note": r.decision_note,
            "signatures": r.signatures,
        }
        if items:
            payload["items"] = [
                {
                    "id": str(i.id),
                    "criterion": i.criterion,
                    "card": cards.get(i.card_id) if i.card_id else None,
                    "result": i.result,
                    "exception_id": str(i.exception_id) if i.exception_id else None,
                    "evidence": i.evidence,
                    "sort_order": i.sort_order,
                    "recorded_by": names.get(i.recorded_by) if i.recorded_by else None,
                }
                for i in visible
            ]
        out.append(payload)
    return out


async def _store_payload(db: AsyncSession, user: User, row: ArchitectureAssessment) -> dict:
    scope = await CardReadScope.load(db, user)
    rows = await _store_rows(db, scope, [row], items=True)
    if not rows:
        raise HTTPException(404, "Assessment not found")
    return {**rows[0], "history": await transition_history(db, INSTRUMENT_ASSESSMENT, row.id)}


async def _stored(db: AsyncSession, user: User, assessment_id: uuid.UUID) -> ArchitectureAssessment:
    row = (
        await db.execute(
            select(ArchitectureAssessment)
            .where(ArchitectureAssessment.id == assessment_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(404, "Assessment not found")
    for card_id in (row.subject_card_id, row.related_card_id):
        if card_id is None:
            continue
        try:
            await require_card_readable(db, user, card_id, mode="module")
        except HTTPException as err:
            raise HTTPException(404, "Assessment not found") from err
    return row


async def _item(
    db: AsyncSession, user: User, row: ArchitectureAssessment, item_id: uuid.UUID
) -> ArchitectureAssessmentItem:
    item = await db.get(ArchitectureAssessmentItem, item_id)
    if item is None or item.assessment_id != row.id:
        raise HTTPException(404, "Result not found")
    if item.card_id is not None:
        try:
            await require_card_readable(db, user, item.card_id, mode="module")
        except HTTPException as err:
            raise HTTPException(404, "Result not found") from err
    return item


@router.get("/architecture-assessments")
async def list_architecture_assessments(
    kind: Kind | None = None,
    subject_card_id: uuid.UUID | None = None,
    related_card_id: uuid.UUID | None = None,
    status: Literal[
        "draft", "submitted", "reviewed", "approved", "conditional", "rejected", "superseded"
    ]
    | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, VIEW)
    scope = await CardReadScope.load(db, user)
    query = select(ArchitectureAssessment).outerjoin(
        Card, Card.id == ArchitectureAssessment.subject_card_id
    )
    readable = scope.clause(Card, mode="module")
    if readable is not None:
        query = query.where(ArchitectureAssessment.subject_card_id.is_(None) | readable)
    if kind is not None:
        query = query.where(ArchitectureAssessment.kind == kind)
    if subject_card_id is not None:
        query = query.where(ArchitectureAssessment.subject_card_id == subject_card_id)
    if related_card_id is not None:
        query = query.where(ArchitectureAssessment.related_card_id == related_card_id)
    if status is not None:
        query = query.where(ArchitectureAssessment.status == status)
    rows = await db.execute(
        query.order_by(ArchitectureAssessment.as_of.desc(), ArchitectureAssessment.id)
        .offset(offset)
        .limit(limit)
    )
    return await _store_rows(db, scope, list(rows.scalars().all()), items=False)


@router.post("/architecture-assessments", status_code=201)
async def create_architecture_assessment(
    body: AssessmentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, MANAGE)
    subject = await _card(db, user, body.subject_card_id) if body.subject_card_id else None
    related = await _card(db, user, body.related_card_id) if body.related_card_id else None
    for card_id in {item.card_id for item in body.items if item.card_id}:
        await _card(db, user, card_id)
    async with _write(db):
        row = await store.create(db, body.model_dump(exclude={"items"}), subject, user, related)
        for item in body.items:
            await store.save_item(db, row, None, item.model_dump(), user)
    return await _store_payload(db, user, row)


@router.post("/architecture-assessments/from-standards-check", status_code=201)
async def record_standards_check(
    body: StandardsCheckRecord,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Keep today's technology standards check as an assessment to review and
    approve. Only a caller who may see the whole landscape can record it."""
    await _require_named(db, user, MANAGE)
    await PermissionService.require_permission(db, user, "tech_standards.view")
    scope = await CardReadScope.load(db, user)
    if not scope.is_unrestricted(mode="module"):
        raise HTTPException(403, "Recording the check needs access to every card")
    found = await deployment_compliance.check(db, scope)
    async with _write(db):
        if not found:
            raise LifecycleError(422, "no_items", "There is no technology use to record")
        row = await store.create_from_check(db, body.title, body.scope, found, user)
    return await _store_payload(db, user, row)


@router.get("/architecture-assessments/{assessment_id}")
async def get_architecture_assessment(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, VIEW)
    row = await db.get(ArchitectureAssessment, assessment_id)
    if row is None:
        raise HTTPException(404, "Assessment not found")
    return await _store_payload(db, user, row)


@router.patch("/architecture-assessments/{assessment_id}")
async def update_architecture_assessment(
    assessment_id: uuid.UUID,
    body: AssessmentUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, MANAGE)
    row = await _stored(db, user, assessment_id)
    values = _changes(body, "title", "scope", "as_of")
    async with _write(db):
        await store.update(db, row, values, user)
    return await _store_payload(db, user, row)


@router.post("/architecture-assessments/{assessment_id}/items", status_code=201)
async def add_assessment_item(
    assessment_id: uuid.UUID,
    body: AssessmentItemCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, MANAGE)
    row = await _stored(db, user, assessment_id)
    if body.card_id is not None:
        await _card(db, user, body.card_id)
    async with _write(db):
        await store.save_item(db, row, None, body.model_dump(), user)
    return await _store_payload(db, user, row)


@router.patch("/architecture-assessments/{assessment_id}/items/{item_id}")
async def update_assessment_item(
    assessment_id: uuid.UUID,
    item_id: uuid.UUID,
    body: AssessmentItemUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, MANAGE)
    row = await _stored(db, user, assessment_id)
    item = await _item(db, user, row, item_id)
    values = _changes(body, "criterion", "result", "sort_order")
    if values.get("card_id") is not None:
        await _card(db, user, values["card_id"])
    async with _write(db):
        await store.save_item(db, row, item, values, user)
    return await _store_payload(db, user, row)


@router.put("/architecture-assessments/{assessment_id}/requirements", status_code=204)
async def answer_requirements(
    assessment_id: uuid.UUID,
    body: RequirementAnswer,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    """Record whether source requirements apply and which approved card answers them."""
    await _require_named(db, user, MANAGE)
    row = await _stored(db, user, assessment_id)
    if body.card_id is not None:
        await _card(db, user, body.card_id)
    async with _write(db):
        await store.set_requirements(
            db, row, body.criteria, body.model_dump(exclude={"criteria"}), user
        )


@router.delete("/architecture-assessments/{assessment_id}/items/{item_id}")
async def delete_assessment_item(
    assessment_id: uuid.UUID,
    item_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, MANAGE)
    row = await _stored(db, user, assessment_id)
    item = await _item(db, user, row, item_id)
    async with _write(db):
        await store.delete_item(db, row, item, user)
    return await _store_payload(db, user, row)


@router.post("/architecture-assessments/{assessment_id}/submit")
async def submit_architecture_assessment(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, MANAGE)
    row = await _stored(db, user, assessment_id)
    async with _write(db):
        await store.submit(db, row, user)
    return await _store_payload(db, user, row)


async def _require_whole(db: AsyncSession, user: User, row: ArchitectureAssessment) -> None:
    """Nobody reviews or approves results they cannot see; the answer does not
    say which those are."""
    scope = await CardReadScope.load(db, user)
    items = (await store.items_of(db, [row.id]))[row.id]
    if await scope.hidden_card_ids(db, [item.card_id for item in items], mode="module"):
        raise HTTPException(403, "You are not allowed to decide this assessment")


@router.post("/architecture-assessments/{assessment_id}/review")
async def review_architecture_assessment(
    assessment_id: uuid.UUID,
    body: Review,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, REVIEW)
    row = await _stored(db, user, assessment_id)
    await _require_whole(db, user, row)
    async with _write(db):
        await store.review(db, row, body.decision == "accept", body.note, user)
    return await _store_payload(db, user, row)


@router.post("/architecture-assessments/{assessment_id}/decide")
async def decide_architecture_assessment(
    assessment_id: uuid.UUID,
    body: AssessmentDecision,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_named(db, user, APPROVE)
    row = await _stored(db, user, assessment_id)
    await _require_whole(db, user, row)
    async with _write(db):
        await project_governance.require_own_decision(db, row)
        await store.decide(db, row, body.decision, body.note, user)
    return await _store_payload(db, user, row)


@router.post("/architecture-assessments/{assessment_id}/new-version", status_code=201)
async def start_new_version(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """A draft with the answers of a decided project assessment, which is kept."""
    await _require_named(db, user, MANAGE)
    row = await _stored(db, user, assessment_id)
    await _require_whole(db, user, row)
    async with _write(db):
        copy = await store.new_version(db, row, user)
    return await _store_payload(db, user, copy)
