"""Application Rationalization Assessment API.

Packages the TIME-framework portfolio-decision workflow over a set of
applications. See ``app.models.rationalization`` for the data model and
``app.services.rationalization`` for the rules.

[FORK FEATURE]
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StringConstraints, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
from app.models.card import Card
from app.models.rationalization import (
    ASSESSMENT_STATUSES,
    TIME_DECISIONS,
    AssessmentDecision,
    RationalizationAssessment,
    RationalizationHistory,
)
from app.models.user import User
from app.services import rationalization as rules
from app.services import semantics
from app.services.card_read_scope import CardReadScope, require_card_readable
from app.services.event_bus import event_bus
from app.services.permission_service import PermissionService

router = APIRouter(prefix="/rationalization", tags=["rationalization"])


# --------------------------------------------------------------------------- #
# Schemas                                                                      #
# --------------------------------------------------------------------------- #
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
Amount = Annotated[float, Field(ge=0, allow_inf_nan=False)]


def _not_null(value: Any) -> Any:
    """Leave a field out to keep it; null would clear what cannot be empty."""
    if value is None:
        raise ValueError("must not be null")
    return value


class AssessmentCreate(BaseModel):
    name: Name
    description: str | None = None
    status: str = "draft"
    target_savings: Amount | None = None


class AssessmentUpdate(BaseModel):
    name: Name | None = None
    description: str | None = None
    status: str | None = None
    target_savings: Amount | None = None

    _keep = field_validator("name", "status")(_not_null)


class DecisionCreate(BaseModel):
    card_id: uuid.UUID
    time_decision: str = "undecided"
    successor_id: uuid.UUID | None = None
    initiative_id: uuid.UUID | None = None
    planned_savings: Amount | None = None
    rationale: str | None = None
    risk_note: str | None = None
    notes: str | None = None
    progress: int = Field(default=0, ge=0, le=100)


class DecisionUpdate(BaseModel):
    time_decision: str | None = None
    successor_id: uuid.UUID | None = None
    initiative_id: uuid.UUID | None = None
    planned_savings: Amount | None = None
    rationale: str | None = None
    risk_note: str | None = None
    notes: str | None = None
    progress: int | None = Field(default=None, ge=0, le=100)

    _keep = field_validator("time_decision", "progress")(_not_null)


# --------------------------------------------------------------------------- #
# Serialisation helpers                                                        #
# --------------------------------------------------------------------------- #
def _assessment_brief(c: RationalizationAssessment, show_costs: bool) -> dict:
    """``show_costs``: the caller holds ``costs.view`` — the target is a
    portfolio-level money figure, so the stakeholder bypass does not apply."""
    return {
        "id": str(c.id),
        "name": c.name,
        "description": c.description,
        "status": c.status,
        "target_savings": c.target_savings if show_costs else None,
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


def _decision_dict(
    d: AssessmentDecision,
    names: dict[uuid.UUID, dict],
    cost_ok: set[uuid.UUID] | None,
    card: Card | None,
    *,
    is_open: bool,
) -> dict:
    """``names`` holds only readable cards, so a hidden successor or initiative
    is redacted; ``cost_ok`` (None = every card) gates the money fields with the
    card endpoints' rule — ``costs.view`` or a stakeholder role on the card.

    The annual cost is the card's own while the assessment ``is_open``, and
    what it was on the day of completion afterwards."""

    def brief(cid: uuid.UUID | None) -> dict | None:
        return names.get(cid) if cid else None

    show_costs = cost_ok is None or d.card_id in cost_ok
    facts = rules.card_facts(card, show_costs=show_costs) if card else {}
    if not is_open:
        facts.update(annual_cost=d.annual_cost if show_costs else None, cost_basis=None)

    return {
        "id": str(d.id),
        "card": brief(d.card_id),
        "time_decision": d.time_decision,
        "successor": brief(d.successor_id),
        "initiative": brief(d.initiative_id),
        "planned_savings": d.planned_savings if show_costs else None,
        "cost_visible": show_costs,
        "rationale": d.rationale,
        "risk_note": d.risk_note,
        "notes": d.notes,
        "progress": d.progress,
        **facts,
    }


async def _card_brief_map(
    db: AsyncSession, ids: Iterable[uuid.UUID | None], read_scope: CardReadScope
) -> dict[uuid.UUID, dict]:
    """Briefs of the readable cards among ``ids``; a hidden card is simply absent."""
    known = {i for i in ids if i}
    if not known:
        return {}
    res = await db.execute(
        select(Card.id, Card.name, Card.type, Card.status).where(
            Card.id.in_(known), *read_scope.where(Card, mode="module")
        )
    )
    return {
        cid: {"id": str(cid), "name": name, "type": kind, "archived": status != "ACTIVE"}
        for cid, name, kind, status in res.all()
    }


async def _visible_decisions(
    db: AsyncSession, decisions: list[AssessmentDecision], read_scope: CardReadScope
) -> list[AssessmentDecision]:
    """Drop decisions about a hidden card: a decision row is one application's
    verdict, so it is omitted rather than redacted (decision D-30)."""
    hidden = await read_scope.hidden_card_ids(db, {d.card_id for d in decisions}, mode="module")
    return [d for d in decisions if d.card_id not in hidden]


async def _cost_ok(
    db: AsyncSession, user: User, decisions: list[AssessmentDecision]
) -> set[uuid.UUID] | None:
    """None when the caller holds ``costs.view``; else the card ids whose costs
    the caller may see through a stakeholder role."""
    if await PermissionService.has_app_permission(db, user, "costs.view"):
        return None
    ids = [d.card_id for d in decisions]
    return await PermissionService.card_ids_with_cost_access(db, user, ids) if ids else set()


async def _get_visible_decision(
    db: AsyncSession, decision_id: uuid.UUID, read_scope: CardReadScope
) -> AssessmentDecision:
    res = await db.execute(select(AssessmentDecision).where(AssessmentDecision.id == decision_id))
    decision = res.scalar_one_or_none()
    if decision is None or not await _visible_decisions(db, [decision], read_scope):
        raise HTTPException(status_code=404, detail="Decision not found")
    return decision


async def _get_assessment(db: AsyncSession, assessment_id: uuid.UUID) -> RationalizationAssessment:
    assessment = await db.get(RationalizationAssessment, assessment_id)
    if assessment is None:
        raise HTTPException(status_code=404, detail="Assessment not found")
    return assessment


async def _lock_assessment(db: AsyncSession, assessment_id: uuid.UUID) -> RationalizationAssessment:
    assessment = await rules.lock_assessment(db, assessment_id)
    if assessment is None:
        raise HTTPException(status_code=404, detail="Assessment not found")
    return assessment


async def _one_decision(
    db: AsyncSession,
    user: User,
    decision: AssessmentDecision,
    assessment: RationalizationAssessment,
    read_scope: CardReadScope,
) -> dict:
    names = await _card_brief_map(
        db, {decision.card_id, decision.successor_id, decision.initiative_id}, read_scope
    )
    cards = await rules.load_cards(db, [decision.card_id])
    return _decision_dict(
        decision,
        names,
        await _cost_ok(db, user, [decision]),
        cards.get(decision.card_id),
        is_open=rules.is_open(assessment),
    )


def _validate_decision(time_decision: str | None) -> None:
    if time_decision is not None and time_decision not in TIME_DECISIONS:
        raise HTTPException(status_code=400, detail=f"Invalid TIME decision: {time_decision}")


# --------------------------------------------------------------------------- #
# Assessment endpoints                                                           #
# --------------------------------------------------------------------------- #
@router.get("/assessments")
async def list_assessments(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "rationalization.view")
    res = await db.execute(
        select(RationalizationAssessment).order_by(RationalizationAssessment.created_at.desc())
    )
    assessments = res.scalars().all()
    read_scope = await CardReadScope.load(db, user)
    show_costs = await PermissionService.has_app_permission(db, user, "costs.view")

    # Over the decisions the reader may see; a total of many cards' savings is a
    # portfolio figure, so it needs ``costs.view``.
    totals = await rules.totals(db, read_scope)
    return [
        {
            **_assessment_brief(c, show_costs),
            "decision_count": totals.get(c.id, (0, 0.0))[0],
            "planned_savings_total": totals.get(c.id, (0, 0.0))[1] if show_costs else None,
        }
        for c in assessments
    ]


@router.get("/portfolio")
async def application_portfolio(
    low_max: int = Query(2, ge=1, le=4, description="Highest score read as low"),
    high_min: int = Query(4, ge=2, le=5, description="Lowest score read as high"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """A TIME proposal for every application beside the recorded decision."""
    if not semantics.is_govorg():
        raise HTTPException(404, "This view is not part of this metamodel")
    await PermissionService.require_permission(db, user, "rationalization.view")
    if low_max >= high_min:
        raise HTTPException(422, "The low scores must end below the high ones")
    read_scope = await CardReadScope.load(db, user)
    return await rules.portfolio(db, user, read_scope, low_max=low_max, high_min=high_min)


@router.post("/assessments", status_code=201)
async def create_assessment(
    body: AssessmentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "rationalization.manage")
    if body.status not in rules.OPEN_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status: {body.status}")
    assessment = RationalizationAssessment(
        name=body.name,
        description=body.description,
        status=body.status,
        target_savings=body.target_savings,
        created_by=user.id,
    )
    db.add(assessment)
    await db.flush()
    rules.record(db, user, assessment.id, "assessment_created")
    await db.commit()
    await db.refresh(assessment)
    return _assessment_brief(
        assessment, await PermissionService.has_app_permission(db, user, "costs.view")
    )


@router.get("/assessments/{assessment_id}")
async def get_assessment(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "rationalization.view")
    assessment = await _get_assessment(db, assessment_id)
    dres = await db.execute(
        select(AssessmentDecision)
        .where(AssessmentDecision.assessment_id == assessment_id)
        .order_by(AssessmentDecision.created_at)
    )
    read_scope = await CardReadScope.load(db, user)
    decisions = await _visible_decisions(db, list(dres.scalars().all()), read_scope)
    show_costs = await PermissionService.has_app_permission(db, user, "costs.view")
    cost_ok = await _cost_ok(db, user, decisions)

    ref_ids: set[uuid.UUID | None] = set()
    for d in decisions:
        ref_ids.update({d.card_id, d.successor_id, d.initiative_id})
    names = await _card_brief_map(db, ref_ids, read_scope)
    cards = await rules.load_cards(db, (d.card_id for d in decisions))
    is_open = rules.is_open(assessment)

    # Savings + decision-mix rollup.
    by_decision: dict[str, int] = {}
    planned_total = 0.0
    for d in decisions:
        by_decision[d.time_decision] = by_decision.get(d.time_decision, 0) + 1
        if d.planned_savings:
            planned_total += d.planned_savings

    return {
        **_assessment_brief(assessment, show_costs),
        "decisions": [
            _decision_dict(d, names, cost_ok, cards.get(d.card_id), is_open=is_open)
            for d in decisions
        ],
        "may_delete": await rules.may_delete(db, user, assessment),
        "next_statuses": rules.TRANSITIONS.get(assessment.status, ()),
        "summary": {
            "decision_count": len(decisions),
            "by_decision": by_decision,
            "planned_savings_total": planned_total if show_costs else None,
            "target_savings": assessment.target_savings if show_costs else None,
        },
    }


@router.get("/assessments/{assessment_id}/history")
async def assessment_history(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Who changed the assessment and its decisions, and when; latest first."""
    await PermissionService.require_permission(db, user, "rationalization.view")
    await _get_assessment(db, assessment_id)
    rows = (
        await db.execute(
            select(RationalizationHistory, User.display_name)
            .outerjoin(User, User.id == RationalizationHistory.actor_id)
            .where(RationalizationHistory.assessment_id == assessment_id)
            .order_by(RationalizationHistory.occurred_at.desc(), RationalizationHistory.id)
        )
    ).all()
    read_scope = await CardReadScope.load(db, user)
    ids = {h.card_id for h, _ in rows if h.card_id}
    hidden = await read_scope.hidden_card_ids(db, ids, mode="module") if ids else set()
    names = await _card_brief_map(db, ids, read_scope)
    sees_all = await PermissionService.has_app_permission(db, user, "costs.view")
    cost_ok = (
        ids
        if sees_all
        else await PermissionService.card_ids_with_cost_access(db, user, ids)
        if ids
        else set()
    )
    return [
        {
            "id": str(h.id),
            "action": h.action,
            "card": names.get(h.card_id) if h.card_id else None,
            "changes": rules.visible_changes(
                h.changes, show_costs=sees_all or h.card_id in cost_ok
            ),
            "user_display_name": person,
            "occurred_at": h.occurred_at.isoformat(),
        }
        for h, person in rows
        if h.card_id not in hidden
    ]


@router.patch("/assessments/{assessment_id}")
async def update_assessment(
    assessment_id: uuid.UUID,
    body: AssessmentUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Change an assessment. A closed one takes only a new status, and
    completing writes each decision to its application's card."""
    await PermissionService.require_permission(db, user, "rationalization.manage")
    assessment = await _lock_assessment(db, assessment_id)
    data = body.model_dump(exclude_unset=True)
    if "status" in data and data["status"] not in ASSESSMENT_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status: {data['status']}")
    show_costs = await PermissionService.has_app_permission(db, user, "costs.view")
    if not show_costs:
        # The caller was shown no target, so an empty one is not a wish to clear it.
        data.pop("target_savings", None)
    data = {key: value for key, value in data.items() if getattr(assessment, key) != value}
    if set(data) - {"status"}:
        rules.require_open(assessment)
    status = data.get("status")
    if status and status not in rules.TRANSITIONS.get(assessment.status, ()):
        raise rules.refuse(409, "status_not_allowed", f"{assessment.status} cannot become {status}")
    cards_updated = 0
    if status and status not in rules.OPEN_STATUSES and rules.is_open(assessment):
        read_scope = await CardReadScope.load(db, user)
        cards_updated = await rules.close(
            db, user, read_scope, assessment, write_cards=status == "completed"
        )
    changes = rules.apply_changes(assessment, data)
    if changes:
        rules.record(db, user, assessment.id, "assessment_updated", changes=changes)
    await db.commit()
    await db.refresh(assessment)
    return {**_assessment_brief(assessment, show_costs), "cards_updated": cards_updated}


@router.delete("/assessments/{assessment_id}", status_code=204)
async def delete_assessment(
    assessment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Delete a draft or an empty assessment. One that people decided in is a
    record: it is archived instead."""
    await PermissionService.require_permission(db, user, "rationalization.manage")
    assessment = await _lock_assessment(db, assessment_id)
    if not await rules.may_delete(db, user, assessment):
        raise rules.refuse(
            403, "not_yours_to_delete", "Only its creator or an administrator may delete it"
        )
    decided = await rules.decision_ids(db, assessment_id)
    if assessment.status != "draft" and decided:
        raise rules.refuse(409, "archive_instead", "This assessment is a record. Archive it")
    await rules.check_no_benefit(db, decided)
    await event_bus.publish(
        "rationalization.assessment_deleted", {"id": str(assessment_id)}, db=db, user_id=user.id
    )
    await db.delete(assessment)
    await db.commit()


# --------------------------------------------------------------------------- #
# Decision endpoints                                                           #
# --------------------------------------------------------------------------- #
@router.post("/assessments/{assessment_id}/decisions", status_code=201)
async def create_decision(
    assessment_id: uuid.UUID,
    body: DecisionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "rationalization.manage")
    assessment = await _lock_assessment(db, assessment_id)
    rules.require_open(assessment)
    _validate_decision(body.time_decision)
    for cid in (body.card_id, body.successor_id, body.initiative_id):
        if cid:
            await require_card_readable(db, user, cid, mode="module")
    await rules.check_cards(
        db,
        card_id=body.card_id,
        application=body.card_id,
        successor=body.successor_id,
        initiative=body.initiative_id,
    )
    await rules.check_not_listed(db, assessment_id, body.card_id)
    decision = AssessmentDecision(assessment_id=assessment_id, **body.model_dump())
    db.add(decision)
    rules.record(
        db,
        user,
        assessment_id,
        "decision_added",
        card_id=body.card_id,
        changes={"time_decision": {"old": None, "new": body.time_decision}},
    )
    await db.commit()
    await db.refresh(decision)
    read_scope = await CardReadScope.load(db, user)
    return await _one_decision(db, user, decision, assessment, read_scope)


@router.patch("/decisions/{decision_id}")
async def update_decision(
    decision_id: uuid.UUID,
    body: DecisionUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "rationalization.manage")
    read_scope = await CardReadScope.load(db, user)
    decision = await _get_visible_decision(db, decision_id, read_scope)
    assessment = await _lock_assessment(db, decision.assessment_id)
    rules.require_open(assessment)
    data = body.model_dump(exclude_unset=True)
    _validate_decision(data.get("time_decision"))
    # A link the caller was shown redacted (null) is kept, not cleared (D-30).
    for key in ("successor_id", "initiative_id"):
        current = getattr(decision, key)
        if key in data and data[key] is None and current is not None:
            if await read_scope.hidden_card_ids(db, {current}, mode="module"):
                data.pop(key)
    # Nor is an amount the caller was not shown.
    cost_ok = await _cost_ok(db, user, [decision])
    if cost_ok is not None and decision.card_id not in cost_ok:
        data.pop("planned_savings", None)
    data = {key: value for key, value in data.items() if getattr(decision, key) != value}
    for key in ("successor_id", "initiative_id"):
        if data.get(key):
            await require_card_readable(db, user, data[key], mode="module")
    await rules.check_cards(
        db,
        card_id=decision.card_id,
        successor=data.get("successor_id"),
        initiative=data.get("initiative_id"),
    )
    changes = rules.apply_changes(decision, data)
    if changes:
        rules.record(
            db,
            user,
            assessment.id,
            "decision_updated",
            card_id=decision.card_id,
            changes=changes,
        )
    await db.commit()
    await db.refresh(decision)
    return await _one_decision(db, user, decision, assessment, read_scope)


@router.delete("/decisions/{decision_id}", status_code=204)
async def delete_decision(
    decision_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "rationalization.manage")
    decision = await _get_visible_decision(db, decision_id, await CardReadScope.load(db, user))
    assessment = await _lock_assessment(db, decision.assessment_id)
    rules.require_open(assessment)
    await rules.check_no_benefit(db, [decision.id])
    rules.record(
        db,
        user,
        assessment.id,
        "decision_removed",
        card_id=decision.card_id,
        changes={"time_decision": {"old": decision.time_decision, "new": None}},
    )
    await db.delete(decision)
    await db.commit()


@router.get("/cards/{card_id}/decisions")
async def list_decisions_for_card(
    card_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """List every rationalization decision recorded against a specific card.

    Powers the Portfolio Decisions section on the card detail page so users
    who visit an Application card see the board's verdict — including the
    strategic rationale — without having to remember which assessment it
    lives in. Returns rows across every assessment, most recent first.
    """
    await PermissionService.require_permission(db, user, "rationalization.view")
    # 404 for a hidden card as for a missing one: never confirm it exists.
    await require_card_readable(db, user, card_id, mode="module")
    read_scope = await CardReadScope.load(db, user)

    decisions_res = await db.execute(
        select(AssessmentDecision, RationalizationAssessment)
        .join(
            RationalizationAssessment,
            RationalizationAssessment.id == AssessmentDecision.assessment_id,
        )
        .where(AssessmentDecision.card_id == card_id)
        .order_by(RationalizationAssessment.created_at.desc())
    )
    rows = decisions_res.all()

    # Resolve successor + initiative card briefs in one query so the
    # payload is self-contained and the card-detail page needs no follow-up
    # lookups.
    ref_ids: set[uuid.UUID | None] = set()
    for decision, _ in rows:
        if decision.successor_id:
            ref_ids.add(decision.successor_id)
        if decision.initiative_id:
            ref_ids.add(decision.initiative_id)
    names = await _card_brief_map(db, ref_ids, read_scope)
    cost_ok = await _cost_ok(db, user, [d for d, _ in rows])
    cards = await rules.load_cards(db, [card_id])

    return [
        {
            **_decision_dict(
                decision,
                names,
                cost_ok,
                cards.get(card_id),
                is_open=rules.is_open(assessment),
            ),
            "assessment": {
                "id": str(assessment.id),
                "name": assessment.name,
                "status": assessment.status,
            },
        }
        for decision, assessment in rows
    ]
