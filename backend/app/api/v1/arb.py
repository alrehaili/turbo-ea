"""Architecture Review Board (ARB) API (Wave 2 #7; decision integrity, WP-1 to WP-3).

Every step of a review runs through ``services/arb_decisions.py``; these routes
gate, load and serialise. Review records come with a live governance-context
aggregation for a review's subject card: change-impact summary, linked risks,
ADRs, and standard exceptions — pulled from the existing modules so nothing is duplicated.

[FORK FEATURE]
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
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
from app.models.arb_review import ArbReview
from app.models.architecture_assessment import ArchitectureAssessment
from app.models.architecture_decision import ArchitectureDecision
from app.models.architecture_decision_card import ArchitectureDecisionCard
from app.models.card import Card
from app.models.governance_transition import INSTRUMENT_ARB
from app.models.risk import Risk, RiskCard
from app.models.tech_standard import StandardException, TechStandard
from app.models.user import User
from app.services import (
    arb_conditions,
    arb_decisions,
    arb_status,
    decision_implementation,
    ea_applicability,
    governance_settings,
    governance_transitions,
    project_governance,
)
from app.services import architecture_assessments as store
from app.services.card_read_scope import CardReadScope, require_card_readable
from app.services.governance_transitions import LifecycleError
from app.services.govorg_reports import gate
from app.services.impact_service import gather_impact
from app.services.permission_service import PermissionService

#: What ``PATCH`` may set. Conditions and recorded decisions need their own routes.
PATCH_STATUSES = ("scheduled", "deferred", "approved", "rejected")

RECORD = "arb.record_decision"
CONFIRM = "arb.confirm_record"
VOID = "arb.void_decision"

router = APIRouter(prefix="/arb", tags=["arb"])


class ReviewCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    subject_card_id: uuid.UUID | None = None
    summary: str | None = None
    #: An earlier decision that this review replaces or corrects.
    supersedes_id: uuid.UUID | None = None
    supersede_kind: Literal["replacement", "correction"] | None = None
    #: The assessment of a project that this review decides.
    assessment_id: uuid.UUID | None = None


class AssessmentLink(BaseModel):
    assessment_id: uuid.UUID | None = None


class EvidenceRef(BaseModel):
    kind: Literal["document", "attachment", "reference"]
    id: str | None = None
    text: str | None = Field(default=None, max_length=500)


class ConditionBody(BaseModel):
    text: str | None = Field(default=None, max_length=4000)
    evidence_required: str | None = Field(default=None, max_length=2000)
    owner_id: uuid.UUID | None = None
    due_date: date | None = None
    criterion: str | None = Field(default=None, max_length=40)


class DecisionBody(BaseModel):
    outcome: Literal["approved", "conditional", "rejected"]
    reason: str | None = Field(default=None, max_length=4000)
    #: Required when the review is about an earlier approval in force.
    earlier_approval: Literal["remains_valid", "no_longer_valid"] | None = None
    implementation_due_date: date | None = None
    implementation_disposition: Literal["required", "not_required"] | None = None
    implementation_rationale: str | None = Field(default=None, max_length=2000)
    committee: str | None = Field(default=None, max_length=200)
    meeting_date: date | None = None
    participants: str | None = Field(default=None, max_length=4000)
    minutes_reference: str | None = Field(default=None, max_length=300)
    evidence: list[EvidenceRef] = Field(default_factory=list, max_length=20)
    conditions: list[ConditionBody] = Field(default_factory=list, max_length=30)


class DecisionMaker(BaseModel):
    user_id: uuid.UUID | None = None
    #: Somebody without an account.
    name: str | None = Field(default=None, max_length=200)


class RecordBody(DecisionBody):
    """A documented decision of the committee, entered by somebody else."""

    decided_on: date | None = None
    decision_makers: list[DecisionMaker] = Field(default_factory=list, max_length=30)


class ConfirmBody(BaseModel):
    decision: Literal["confirm", "return"]
    reason: str | None = Field(default=None, max_length=4000)


class DeferBody(BaseModel):
    reason: str | None = Field(default=None, max_length=2000)
    delay_attribution: Literal["governance", "requester", "external"] | None = None
    #: Send the assessment back to its preparer as well.
    return_assessment: bool = False


class VoidBody(BaseModel):
    reason: str | None = Field(default=None, max_length=4000)


class ReviewUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    subject_card_id: uuid.UUID | None = None
    summary: str | None = None
    status: str | None = None
    decision_notes: str | None = None
    # D-39: only with ``status = deferred`` — who the deferral is due to, and why.
    delay_attribution: str | None = Field(default=None, pattern="^(governance|requester|external)$")
    delay_reason: str | None = Field(default=None, max_length=2000)
    # D-41.3: only with ``status = approved`` — the implementation deadline
    # approved with the decision. Revised later with a reason, never here.
    implementation_due_date: date | None = None
    # Part 06: only with ``status = approved`` — whether the decision needs
    # implementing. Omitted, an approval is a planning obligation ("required").
    implementation_disposition: str | None = Field(
        default=None, pattern="^(required|not_required)$"
    )
    implementation_rationale: str | None = Field(default=None, max_length=2000)


def _iso(value: Any) -> str | None:
    return value.isoformat() if value else None


def _review_dict(r: ArbReview, subject: dict | None = None) -> dict:
    day = arb_status.decision_day(r)
    return {
        "id": str(r.id),
        "title": r.title,
        "subject_card_id": str(r.subject_card_id) if r.subject_card_id else None,
        "subject": subject,
        "summary": r.summary,
        "status": r.status,
        "decision_notes": r.decision_notes,
        "reviewer_id": str(r.reviewer_id) if r.reviewer_id else None,
        # When it was entered; ``decision_date`` is when the board decided.
        "decided_at": _iso(r.decided_at),
        "decision_date": _iso(day),
        # Nobody recorded the day, so the day of entry stands in for it.
        "decision_date_is_entry": day is not None and r.decided_on is None,
        "origin": r.origin,
        "in_force": arb_status.in_force(r),
        "replaced_on": _iso(r.replaced_on),
        "replaced_kind": r.replaced_kind,
        "voided_at": _iso(r.voided_at),
        "created_at": _iso(r.created_at),
    }


@asynccontextmanager
async def _step(db: AsyncSession) -> AsyncIterator[None]:
    """Commit the whole step, or nothing and the rule it broke.

    The savepoint undoes the step alone, not what the request did before it."""
    try:
        async with db.begin_nested():
            yield
        await db.commit()
    except LifecycleError as err:
        raise HTTPException(err.status, {"code": err.code, "message": str(err)}) from err
    except IntegrityError as err:
        raise HTTPException(
            409, {"code": "conflict", "message": "Somebody else changed this. Reload and retry"}
        ) from err


async def _names(db: AsyncSession, ids: set[uuid.UUID | None]) -> dict[uuid.UUID, str]:
    wanted = {i for i in ids if i}
    if not wanted:
        return {}
    rows = await db.execute(select(User.id, User.display_name).where(User.id.in_(wanted)))
    return dict(rows.tuples().all())


async def _require_named(db: AsyncSession, user: User, permission: str) -> None:
    """Granted by name: administering the system gives no part in a decision."""
    if not await PermissionService.holds_explicitly(db, user, permission):
        raise HTTPException(403, "Not enough permissions")


async def _card_brief(db: AsyncSession, cid: uuid.UUID | None) -> dict | None:
    if not cid:
        return None
    res = await db.execute(select(Card.id, Card.name, Card.type).where(Card.id == cid))
    row = res.first()
    return {"id": str(row[0]), "name": row[1], "type": row[2]} if row else None


async def _get_review(db: AsyncSession, rid: uuid.UUID, read_scope: CardReadScope) -> ArbReview:
    """The review, or 404 — also when its subject card is hidden from the reader.

    A review is about exactly one card: with the subject redacted its title and
    notes would still disclose it, so a review of a hidden card does not exist
    for the reader (decision D-30). The row itself is never touched.
    """
    res = await db.execute(select(ArbReview).where(ArbReview.id == rid))
    r = res.scalar_one_or_none()
    if r is None or (
        r.subject_card_id
        and not await read_scope.readable_card_ids(db, [r.subject_card_id], mode="module")
    ):
        raise HTTPException(status_code=404, detail="Review not found")
    return r


@router.get("")
async def list_reviews(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    status: str | None = Query(None),
):
    await PermissionService.require_permission(db, user, "arb.view")
    read_scope = await CardReadScope.load(db, user)
    stmt = select(ArbReview).order_by(ArbReview.created_at.desc())
    if status:
        stmt = stmt.where(ArbReview.status == status)
    res = await db.execute(stmt)
    reviews = list(res.scalars().all())
    # Reviews of a hidden subject card are omitted (D-30); see `_get_review`.
    readable = await read_scope.readable_card_ids(
        db, {r.subject_card_id for r in reviews if r.subject_card_id}, mode="module"
    )
    reviews = [r for r in reviews if not r.subject_card_id or r.subject_card_id in readable]
    subjects = {}
    for r in reviews:
        if r.subject_card_id and r.subject_card_id not in subjects:
            subjects[r.subject_card_id] = await _card_brief(db, r.subject_card_id)
    return [
        _review_dict(r, subjects.get(r.subject_card_id) if r.subject_card_id else None)
        for r in reviews
    ]


@router.post("", status_code=201)
async def create_review(
    body: ReviewCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "arb.manage")
    scope = await CardReadScope.load(db, user)
    if body.subject_card_id:
        await require_card_readable(db, user, body.subject_card_id, mode="module")
    if body.supersedes_id:
        await _get_review(db, body.supersedes_id, scope)
    assessment = await _assessment(db, user, body.assessment_id) if body.assessment_id else None
    async with _step(db):
        earlier = await arb_decisions.locked(db, body.supersedes_id) if body.supersedes_id else None
        r = await arb_decisions.raise_review(
            db,
            user,
            title=body.title,
            summary=body.summary,
            subject_card_id=body.subject_card_id,
            supersedes=earlier,
            supersede_kind=body.supersede_kind,
            assessment=assessment,
        )
    await db.refresh(r)
    return _review_dict(r, await _card_brief(db, r.subject_card_id))


async def _assessment(
    db: AsyncSession, user: User, assessment_id: uuid.UUID
) -> ArchitectureAssessment:
    """An assessment this person may read, held until the step ends."""
    await PermissionService.require_permission(db, user, "assessments.view")
    row = await db.get(ArchitectureAssessment, assessment_id, with_for_update=True)
    if row is None or row.subject_card_id is None:
        raise HTTPException(404, "Assessment not found")
    await require_card_readable(db, user, row.subject_card_id, mode="module")
    return row


async def _related(db: AsyncSession, r: ArbReview) -> dict[str, Any]:
    """The earlier decision this review is about, and the reviews about this one.
    They have the same subject, so whoever reads this review may read them."""

    def brief(x: ArbReview) -> dict[str, Any]:
        return {
            "id": str(x.id),
            "title": x.title,
            "status": x.status,
            "kind": x.supersede_kind,
            "decision_date": _iso(arb_status.decision_day(x)),
            "in_force": arb_status.in_force(x),
        }

    earlier = await db.get(ArbReview, r.supersedes_id) if r.supersedes_id else None
    later = await db.execute(
        select(ArbReview).where(ArbReview.supersedes_id == r.id).order_by(ArbReview.created_at)
    )
    return {
        "earlier": {**brief(earlier), "kind": r.supersede_kind} if earlier else None,
        "later": [brief(x) for x in later.scalars().all()],
    }


async def _evidence_payload(db: AsyncSession, r: ArbReview) -> list[dict]:
    """Cited documents and files, only while they are still on the subject card:
    one moved to another card may be out of the reader's sight."""
    out = []
    for ref in r.decision_evidence or []:
        model = decision_implementation.EVIDENCE_CARD_MODELS.get(ref.get("kind"))
        if model is None:
            out.append(ref)
            continue
        row: Any = await db.get(model, uuid.UUID(ref["id"]))
        if row is not None and row.card_id == r.subject_card_id:
            out.append(ref)
        else:
            out.append({"kind": ref["kind"], "hidden": True})
    return out


async def _actions(db: AsyncSession, user: User, r: ArbReview) -> dict[str, bool]:
    """What this reader may do now. The screen offers nothing else, and the
    server checks each step again."""
    manage = await PermissionService.check_permission(db, user, "arb.manage")
    is_open = r.status in arb_decisions.OPEN_STATUSES
    decided = arb_status.is_decided(r)
    authority = is_open and await project_governance.may_decide(db, user, r)
    row = await project_governance.assessment_of(db, r.id) if authority else None
    prepared = row is not None and user.id in await store.people_of(db, row)
    active = (await governance_settings.workflow(db)).active

    async def named(permission: str) -> bool:
        return await PermissionService.holds_explicitly(db, user, permission)

    return {
        "edit": is_open and manage,
        "delete": is_open and manage,
        "defer": authority and r.status == "scheduled",
        "decide": authority and r.created_by != user.id and not prepared,
        "link_assessment": is_open and manage and active,
        "record": is_open and await named(RECORD),
        "confirm": r.status == "recorded" and r.recorded_by != user.id and await named(CONFIRM),
        "replace": manage and arb_status.in_force(r),
        "void": decided
        and r.voided_at is None
        and user.id not in arb_decisions.people_of(r)
        and await named(VOID),
    }


async def _require_decider(db: AsyncSession, user: User, r: ArbReview) -> None:
    if not await project_governance.may_decide(db, user, r):
        raise HTTPException(403, "Not enough permissions")


async def _conditions(db: AsyncSession, user: User, r: ArbReview) -> list[dict[str, Any]]:
    tracked = (await arb_conditions.of_reviews(db, [r.id])).get(r.id, [])
    if not tracked:
        return []
    names = await _names(
        db,
        {
            person
            for t in tracked
            for person in (
                t.condition.owner_id,
                t.condition.waived_by,
                *(a.assigned_to for a in t.actions),
            )
        },
    )
    authority = await PermissionService.holds_explicitly(db, user, governance_settings.DECIDE)
    today = date.today()

    def person(user_id: uuid.UUID | None) -> dict | None:
        return {"id": str(user_id), "display_name": names.get(user_id)} if user_id else None

    out = []
    for t in tracked:
        c, state = t.condition, arb_conditions.state(t)
        owners = {c.owner_id, *(a.assigned_to for a in t.actions)}
        due = t.impl.due_date if t.impl and t.impl.due_date else c.due_date
        out.append(
            {
                "id": str(c.id),
                "text": c.text,
                "evidence_required": c.evidence_required,
                "criterion": c.criterion,
                "owner": person(t.actions[0].assigned_to if t.actions else c.owner_id),
                "due_date": _iso(due),
                "original_due_date": _iso(c.due_date),
                "state": state,
                "overdue": arb_conditions.overdue(t, today),
                "closed_at": _iso(t.impl.verified_at) if t.impl else None,
                "waived_by": person(c.waived_by),
                "waived_at": _iso(c.waived_at),
                "waive_reason": c.waive_reason,
                "can_waive": authority
                and state in (arb_conditions.OPEN, arb_conditions.AWAITING)
                and user.id not in owners,
            }
        )
    return out


async def _project_state(db: AsyncSession, project: Card, *, sees: bool) -> dict[str, Any]:
    """What the reports say about this project, from the same calculation."""
    states, _, reviews = await ea_applicability.classify(db, [project])
    need, own = states[project.id], reviews.get(project.id, [])
    since = (await governance_settings.effective(db)).day
    state = gate.gates([project], states, reviews, date.today(), since)[project.id].state
    decision = arb_status.current_decision(own)
    held = (await arb_conditions.of_reviews(db, [decision.id])) if decision else {}
    late = any(
        arb_conditions.overdue(t, date.today()) for tracked in held.values() for t in tracked
    )
    return {
        "is_project": True,
        "review_need": need,
        "gate": state,
        "approval": gate.approval_now(own),
        "warnings": project_governance.warnings(
            need=need,
            gate=state,
            decision=decision,
            assessments=(
                await project_governance.assessments_of(db, project.id, decision) if sees else None
            ),
            condition_overdue=late,
        ),
    }


async def _governance(db: AsyncSession, user: User, r: ArbReview) -> dict[str, Any]:
    """The project side of a review: its assessment and what is still missing."""
    row = await project_governance.assessment_of(db, r.id)
    sees = await PermissionService.check_permission(db, user, "assessments.view")
    out: dict[str, Any] = {
        "connected": await project_governance.is_connected(db, r),
        "is_project": False,
        "review_need": None,
        "gate": None,
        "approval": None,
        "warnings": [],
        "missing": await project_governance.missing_steps(db, r),
        "assessment": None,
        "assessment_withheld": False,
    }
    if await project_governance.is_project(db, r):
        project = await db.get(Card, r.subject_card_id)
        if project is not None:
            out.update(await _project_state(db, project, sees=sees))
    if row is not None:
        if sees:
            out["assessment"] = {
                "id": str(row.id),
                "title": row.title,
                "status": row.status,
                "reviewed_at": _iso(row.reviewed_at),
            }
        else:
            out["assessment_withheld"] = True
    return out


async def _detail(db: AsyncSession, user: User, r: ArbReview) -> dict[str, Any]:
    """The review with who did what, its earlier and later decisions and what the
    reader may do next."""
    names = await _names(
        db, {r.created_by, r.reviewer_id, r.recorded_by, r.confirmed_by, r.voided_by}
    )

    def person(user_id: uuid.UUID | None) -> dict | None:
        return {"id": str(user_id), "display_name": names.get(user_id)} if user_id else None

    return {
        **_review_dict(r, await _card_brief(db, r.subject_card_id)),
        "raised_by": person(r.created_by),
        "decision_makers": r.decision_makers or [],
        "decided_by": person(r.reviewer_id),
        "recorded_by": person(r.recorded_by),
        "recorded_at": _iso(r.recorded_at),
        "confirmed_by": person(r.confirmed_by),
        "confirmed_at": _iso(r.confirmed_at),
        "proposed": r.proposed,
        "proposed_date": _iso(r.decided_on) if r.status == "recorded" else None,
        "committee": r.committee,
        "meeting_date": _iso(r.meeting_date),
        "participants": r.participants,
        "minutes_reference": r.minutes_reference,
        "evidence": await _evidence_payload(db, r),
        "earlier_approval": r.earlier_approval,
        "voided_by": person(r.voided_by),
        "void_reason": r.void_reason,
        **await _related(db, r),
        "conditions": await _conditions(db, user, r),
        "governance": await _governance(db, user, r),
        "actions": await _actions(db, user, r),
    }


@router.get("/{review_id}")
async def get_review(
    review_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Return the review plus its live governance context (impact / risks / ADRs /
    standard exceptions) for the subject card.

    Each context block is gated on its own module's read permission (FR-02):
    ``arb.view`` alone does not reveal risk, decision or exception records.
    A block the caller may not read comes back empty and is named in
    ``context.withheld``, so the page can say why it is blank."""
    await PermissionService.require_permission(db, user, "arb.view")
    read_scope = await CardReadScope.load(db, user)
    r = await _get_review(db, review_id, read_scope)
    out = await _detail(db, user, r)

    can_risks = await PermissionService.check_permission(db, user, "risks.view")
    can_adrs = await PermissionService.check_permission(db, user, "adr.view")
    can_exceptions = await PermissionService.check_permission(db, user, "tech_standards.view")
    withheld = [
        block
        for block, allowed in (
            ("risks", can_risks),
            ("adrs", can_adrs),
            ("exceptions", can_exceptions),
        )
        if not allowed
    ]
    context: dict = {
        "impact": None,
        "risks": [],
        "adrs": [],
        "exceptions": [],
        "withheld": withheld,
    }
    if r.subject_card_id:
        try:
            impact = await gather_impact(
                db,
                r.subject_card_id,
                depth=2,
                change_type="modify",
                read_scope=read_scope,
                include_risks=can_risks,
                user=user,
            )
            context["impact"] = impact["summary"]
        except ValueError:
            context["impact"] = None

        # Risks linked to the subject card.
        risk_ids = (
            (
                await db.execute(
                    select(RiskCard.risk_id).where(RiskCard.card_id == r.subject_card_id)
                )
            )
            .scalars()
            .all()
            if can_risks
            else []
        )
        if risk_ids:
            risks = (await db.execute(select(Risk).where(Risk.id.in_(risk_ids)))).scalars().all()
            context["risks"] = [
                {
                    "id": str(rk.id),
                    "reference": rk.reference,
                    "title": rk.title,
                    "level": rk.residual_level or rk.initial_level,
                    "status": rk.status,
                }
                for rk in risks
            ]

        # ADRs linked to the subject card.
        adr_ids = (
            (
                await db.execute(
                    select(ArchitectureDecisionCard.architecture_decision_id).where(
                        ArchitectureDecisionCard.card_id == r.subject_card_id
                    )
                )
            )
            .scalars()
            .all()
            if can_adrs
            else []
        )
        if adr_ids:
            adrs = (
                (
                    await db.execute(
                        select(ArchitectureDecision).where(ArchitectureDecision.id.in_(adr_ids))
                    )
                )
                .scalars()
                .all()
            )
            context["adrs"] = [
                {"id": str(a.id), "title": a.title, "status": a.status} for a in adrs
            ]

        # Standard exceptions on the subject card.
        excs = (
            (
                await db.execute(
                    select(StandardException, TechStandard.name)
                    .join(TechStandard, TechStandard.id == StandardException.standard_id)
                    .where(StandardException.card_id == r.subject_card_id)
                )
            ).all()
            if can_exceptions
            else []
        )
        context["exceptions"] = [
            {
                "id": str(e.id),
                "standard": name,
                "status": e.status,
                "expiry_date": e.expiry_date.isoformat() if e.expiry_date else None,
            }
            for e, name in excs
        ]

    out["context"] = context
    return out


@router.get("/{review_id}/transitions")
async def review_transitions(
    review_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The review's recorded status history (D-35); empty before Batch 3.2.

    Free-text delay reasons go to ``arb.manage`` holders, the creator and the
    assigned reviewer only; other readers get the attribution, the times and
    ``reason_withheld`` (I-37)."""
    await PermissionService.require_permission(db, user, "arb.view")
    r = await _get_review(db, review_id, await CardReadScope.load(db, user))
    manager = await PermissionService.check_permission(db, user, "arb.manage")
    history = await governance_transitions.transition_history(
        db,
        INSTRUMENT_ARB,
        r.id,
        withhold_reason=not governance_transitions.may_read_delay_reason_arb(
            r, user.id, manager=manager
        ),
    )
    return governance_transitions.history_payload(history)


async def _open_step(db: AsyncSession, user: User, review_id: uuid.UUID) -> ArbReview:
    """The review this reader may see, held until the step ends."""
    await _get_review(db, review_id, await CardReadScope.load(db, user))
    r = await arb_decisions.locked(db, review_id)
    if r is None:
        raise HTTPException(status_code=404, detail="Review not found")
    return r


async def _decision(
    db: AsyncSession, user: User, r: ArbReview, body: DecisionBody
) -> arb_decisions.Decision:
    evidence: list[dict] = []
    if body.evidence:
        linked = await decision_implementation.linked_card_ids(db, "arb", r)
        scope = await CardReadScope.load(db, user)
        readable = await scope.readable_card_ids(db, linked, mode="module") if linked else set()
        evidence = await decision_implementation.resolve_evidence(
            db, [e.model_dump() for e in body.evidence], linked, set(readable)
        )
    return arb_decisions.Decision(
        outcome=body.outcome,
        reason=body.reason,
        earlier_approval=body.earlier_approval,
        disposition=body.implementation_disposition,
        rationale=body.implementation_rationale,
        due_date=body.implementation_due_date,
        committee=body.committee,
        meeting_date=body.meeting_date,
        participants=body.participants,
        minutes_reference=body.minutes_reference,
        evidence=evidence,
        conditions=[arb_conditions.NewCondition(**c.model_dump()) for c in body.conditions],
    )


@router.post("/{review_id}/decide")
async def decide_review(
    review_id: uuid.UUID,
    body: DecisionBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The decision of the person who may decide, taken here and now."""
    await PermissionService.require_permission(db, user, "arb.view")
    r = await _open_step(db, user, review_id)
    await _require_decider(db, user, r)
    async with _step(db):
        await arb_decisions.decide(db, r, await _decision(db, user, r, body), user)
    await db.refresh(r)
    return await _detail(db, user, r)


@router.post("/{review_id}/record")
async def record_review_decision(
    review_id: uuid.UUID,
    body: RecordBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Enter a documented decision of the committee. It counts only after
    somebody else has confirmed it."""
    await PermissionService.require_permission(db, user, "arb.view")
    await _require_named(db, user, RECORD)
    r = await _open_step(db, user, review_id)
    async with _step(db):
        await arb_decisions.record(
            db,
            r,
            await _decision(db, user, r, body),
            body.decided_on,
            [m.model_dump() for m in body.decision_makers],
            user,
        )
    await db.refresh(r)
    return await _detail(db, user, r)


@router.post("/{review_id}/confirm")
async def confirm_review_decision(
    review_id: uuid.UUID,
    body: ConfirmBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Confirm a recorded decision, or return it with a reason."""
    await PermissionService.require_permission(db, user, "arb.view")
    await _require_named(db, user, CONFIRM)
    r = await _open_step(db, user, review_id)
    async with _step(db):
        if body.decision == "confirm":
            await arb_decisions.confirm(db, r, user)
        else:
            await arb_decisions.return_record(db, r, body.reason, user)
    await db.refresh(r)
    return await _detail(db, user, r)


@router.post("/{review_id}/defer")
async def defer_review(
    review_id: uuid.UUID,
    body: DeferBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "arb.view")
    r = await _open_step(db, user, review_id)
    await _require_decider(db, user, r)
    async with _step(db):
        await arb_decisions.defer(
            db,
            r,
            user,
            reason=body.reason,
            attribution=body.delay_attribution,
            return_assessment=body.return_assessment,
        )
    await db.refresh(r)
    return await _detail(db, user, r)


@router.post("/{review_id}/void")
async def void_review_decision(
    review_id: uuid.UUID,
    body: VoidBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Void a decision that should never have been entered. It stays readable."""
    await PermissionService.require_permission(db, user, "arb.view")
    await _require_named(db, user, VOID)
    r = await _open_step(db, user, review_id)
    async with _step(db):
        await arb_decisions.void(db, r, body.reason, user)
    await db.refresh(r)
    return await _detail(db, user, r)


@router.put("/{review_id}/assessment")
async def link_review_assessment(
    review_id: uuid.UUID,
    body: AssessmentLink,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Name the project assessment that this open review decides, or remove it."""
    await PermissionService.require_permission(db, user, "arb.manage")
    r = await _open_step(db, user, review_id)
    row = await _assessment(db, user, body.assessment_id) if body.assessment_id else None
    async with _step(db):
        await arb_decisions.link_assessment(db, r, row, user)
    await db.refresh(r)
    return await _detail(db, user, r)


@router.post("/{review_id}/conditions/{condition_id}/waive")
async def waive_condition(
    review_id: uuid.UUID,
    condition_id: uuid.UUID,
    body: VoidBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The condition is no longer required. Waived is not closed."""
    await PermissionService.require_permission(db, user, "arb.view")
    await _require_named(db, user, governance_settings.DECIDE)
    r = await _open_step(db, user, review_id)
    held = (await arb_conditions.of_reviews(db, [r.id])).get(r.id, [])
    tracked = next((t for t in held if t.condition.id == condition_id), None)
    if tracked is None:
        raise HTTPException(404, "Condition not found")
    async with _step(db):
        await arb_conditions.waive(db, tracked, body.reason, user)
    await db.refresh(r)
    return await _detail(db, user, r)


def _refuse_stray(data: dict[str, Any]) -> None:
    """Values that only mean something together with one status."""
    status = data.get("status")
    checks = (
        (
            status != "deferred" and (data.get("delay_attribution") or data.get("delay_reason")),
            "delay_only_on_deferral",
            "Only a deferral has a delay",
        ),
        (
            status != "approved"
            and (data.get("implementation_disposition") or data.get("implementation_rationale")),
            "disposition_only_on_approval",
            "An implementation disposition is recorded with the approval",
        ),
        (
            status != "approved" and data.get("implementation_due_date"),
            "due_date_only_on_approval",
            "An implementation deadline is approved with the decision",
        ),
    )
    for broken, code, message in checks:
        if broken:
            raise HTTPException(422, {"code": code, "message": message})


@router.patch("/{review_id}")
async def update_review(
    review_id: uuid.UUID,
    body: ReviewUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Edit an open review. A status sent here is decided under the same rules as
    ``/decide`` and ``/defer``; a decided review is refused (``review_decided``)."""
    await PermissionService.require_permission(db, user, "arb.manage")
    r = await _open_step(db, user, review_id)
    data = body.model_dump(exclude_unset=True)
    _refuse_stray(data)
    status = data.get("status")
    if status is not None and status not in PATCH_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status: {status}")
    if data.get("subject_card_id"):
        await require_card_readable(db, user, data["subject_card_id"], mode="module")
    deciding = status in ("approved", "rejected")
    if deciding or status == "deferred":
        await _require_decider(db, user, r)
    edits = {k: v for k, v in data.items() if k in arb_decisions.EDITABLE_FIELDS}
    reason = edits.pop("decision_notes", None) if deciding or status == "deferred" else None
    async with _step(db):
        await arb_decisions.edit(db, r, edits, user)
        if deciding:
            decision = arb_decisions.Decision(
                outcome=status or "",
                reason=reason,
                disposition=data.get("implementation_disposition"),
                rationale=data.get("implementation_rationale"),
                due_date=data.get("implementation_due_date"),
            )
            await arb_decisions.decide(db, r, decision, user)
        elif status == "deferred":
            await arb_decisions.defer(
                db,
                r,
                user,
                reason=data.get("delay_reason") or reason,
                attribution=data.get("delay_attribution"),
            )
        elif status == "scheduled":
            await arb_decisions.reschedule(db, r, user)
    await db.refresh(r)
    return _review_dict(r, await _card_brief(db, r.subject_card_id))


@router.delete("/{review_id}", status_code=204)
async def delete_review(
    review_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Remove a review nobody has decided. A decision is voided, never deleted."""
    await PermissionService.require_permission(db, user, "arb.manage")
    r = await _open_step(db, user, review_id)
    async with _step(db):
        await arb_decisions.delete(db, r, user)
