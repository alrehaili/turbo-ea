"""EA Requirements register API ([FORK] — noraPlan.md WP6.1).

The continuous element (phase 7) of the updated NORA methodology: EA
requirements are registered, approved (governance-gated), tracked through
development cycles, and change-impact-assessed via the linked cards.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
from app.models.arb_review import ArbReview
from app.models.architecture_decision import ArchitectureDecision
from app.models.benefit import Benefit, BenefitLink
from app.models.card import Card
from app.models.decision_implementation import DecisionImplementation
from app.models.ea_requirement import (
    DECISION_ROUTES,
    REQUIREMENT_DOMAINS,
    REQUIREMENT_STATUSES,
    EaRequirement,
    EaRequirementCard,
    EaRequirementDecision,
)
from app.models.roadmap import RoadmapMilestone
from app.models.user import User
from app.services import arb_decisions, arb_status
from app.services.card_read_scope import CardReadScope
from app.services.event_bus import event_bus
from app.services.permission_service import PermissionService

router = APIRouter(prefix="/ea-requirements", tags=["ea-requirements"])


class RequirementCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    description: str | None = None
    source: str | None = Field(default=None, max_length=200)
    domain: str | None = None
    card_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)
    sponsor_id: uuid.UUID | None = None
    expected_outcome: str | None = None
    decision_route: str | None = None


class RequirementUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    description: str | None = None
    source: str | None = Field(default=None, max_length=200)
    domain: str | None = None
    status: str | None = None
    initiative_id: uuid.UUID | None = None
    card_ids: list[uuid.UUID] | None = Field(default=None, max_length=50)
    sponsor_id: uuid.UUID | None = None
    expected_outcome: str | None = None
    decision_route: str | None = None


class DecisionLink(BaseModel):
    decision_kind: str
    decision_id: uuid.UUID


def _validate(domain=None, status=None, decision_route=None):
    if decision_route is not None and decision_route not in DECISION_ROUTES:
        raise HTTPException(400, f"Invalid decision_route: {decision_route}")
    if domain is not None and domain not in REQUIREMENT_DOMAINS:
        raise HTTPException(400, f"Invalid domain: {domain}")
    if status is not None and status not in REQUIREMENT_STATUSES:
        raise HTTPException(400, f"Invalid status: {status}")


async def _card_briefs(
    db: AsyncSession, ids: Iterable[uuid.UUID | None], read_scope: CardReadScope
) -> dict[uuid.UUID, dict]:
    """Briefs of the readable cards among ``ids``. A requirement stays meaningful
    without a hidden linked card, so that card is redacted (absent here and in
    ``_req_dict``) rather than the requirement omitted (D-30)."""
    known = {i for i in ids if i}
    if not known:
        return {}
    rows = await db.execute(
        select(Card.id, Card.name, Card.type).where(
            Card.id.in_(known), *read_scope.where(Card, mode="module")
        )
    )
    return {r[0]: {"id": str(r[0]), "name": r[1], "type": r[2]} for r in rows.all()}


async def _links_for(
    db: AsyncSession, req_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[uuid.UUID]]:
    if not req_ids:
        return {}
    rows = await db.execute(
        select(EaRequirementCard).where(EaRequirementCard.requirement_id.in_(req_ids))
    )
    out: dict[uuid.UUID, list[uuid.UUID]] = {}
    for link in rows.scalars().all():
        out.setdefault(link.requirement_id, []).append(link.card_id)
    return out


def _req_dict(
    r: EaRequirement, card_ids: list[uuid.UUID], briefs: dict, names: dict | None = None
) -> dict:
    names = names or {}
    return {
        "id": str(r.id),
        "title": r.title,
        "description": r.description,
        "source": r.source,
        "domain": r.domain,
        "status": r.status,
        "approved_by": str(r.approved_by) if r.approved_by else None,
        "approved_by_display_name": names.get(r.approved_by),
        "approved_at": r.approved_at.isoformat() if r.approved_at else None,
        "initiative_id": str(r.initiative_id) if r.initiative_id in briefs else None,
        "initiative": briefs.get(r.initiative_id),
        "cards": [briefs[c] for c in card_ids if c in briefs],
        "sponsor_id": str(r.sponsor_id) if r.sponsor_id else None,
        "sponsor_display_name": names.get(r.sponsor_id),
        "expected_outcome": r.expected_outcome,
        "decision_route": r.decision_route,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


async def _check_sponsor(db: AsyncSession, sponsor_id: uuid.UUID | None) -> None:
    if sponsor_id is None:
        return
    if (
        await db.execute(select(User.id).where(User.id == sponsor_id))
    ).scalar_one_or_none() is None:
        raise HTTPException(400, "Unknown sponsor")


async def _get_requirement(db: AsyncSession, rid: uuid.UUID) -> EaRequirement:
    row = (
        await db.execute(select(EaRequirement).where(EaRequirement.id == rid))
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(404, "Requirement not found")
    return row


@router.get("")
async def list_requirements(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    status: str | None = Query(None),
    domain: str | None = Query(None),
):
    await PermissionService.require_permission(db, user, "nora.view")
    stmt = select(EaRequirement).order_by(EaRequirement.created_at.desc())
    if status:
        stmt = stmt.where(EaRequirement.status == status)
    if domain:
        stmt = stmt.where(EaRequirement.domain == domain)
    reqs = list((await db.execute(stmt)).scalars().all())
    links = await _links_for(db, [r.id for r in reqs])
    briefs = await _card_briefs(
        db,
        {r.initiative_id for r in reqs} | {c for ids in links.values() for c in ids},
        await CardReadScope.load(db, user),
    )
    approver_ids = {r.approved_by for r in reqs} | {r.sponsor_id for r in reqs}
    approver_ids.discard(None)
    names: dict = {}
    if approver_ids:
        res = await db.execute(select(User.id, User.display_name).where(User.id.in_(approver_ids)))
        names = dict(res.all())
    return [_req_dict(r, links.get(r.id, []), briefs, names) for r in reqs]


@router.post("", status_code=201)
async def create_requirement(
    body: RequirementCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "nora.manage")
    _validate(domain=body.domain, decision_route=body.decision_route)
    await _check_sponsor(db, body.sponsor_id)
    r = EaRequirement(
        sponsor_id=body.sponsor_id,
        expected_outcome=body.expected_outcome,
        decision_route=body.decision_route,
        title=body.title,
        description=body.description,
        source=body.source,
        domain=body.domain,
        created_by=user.id,
    )
    db.add(r)
    await db.flush()
    for cid in dict.fromkeys(body.card_ids):
        db.add(EaRequirementCard(requirement_id=r.id, card_id=cid))
    await event_bus.publish(
        "ea_requirement.created",
        {"id": str(r.id), "title": r.title},
        db=db,
        user_id=user.id,
    )
    await db.commit()
    await db.refresh(r)
    links = await _links_for(db, [r.id])
    briefs = await _card_briefs(db, set(links.get(r.id, [])), await CardReadScope.load(db, user))
    return _req_dict(r, links.get(r.id, []), briefs)


@router.patch("/{requirement_id}")
async def update_requirement(
    requirement_id: uuid.UUID,
    body: RequirementUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "nora.manage")
    r = await _get_requirement(db, requirement_id)
    read_scope = await CardReadScope.load(db, user)
    data = body.model_dump(exclude_unset=True)
    _validate(
        domain=data.get("domain"),
        status=data.get("status"),
        decision_route=data.get("decision_route"),
    )
    if data.get("sponsor_id"):
        await _check_sponsor(db, data["sponsor_id"])
    # A link the caller was shown redacted (null) is kept, not cleared (D-30).
    if "initiative_id" in data and data["initiative_id"] is None and r.initiative_id:
        if await read_scope.hidden_card_ids(db, {r.initiative_id}, mode="module"):
            data.pop("initiative_id")

    if data.get("status") == "approved" and r.status != "approved":
        # Approving a requirement is a governance act (same gate as the
        # program tracker's stage-gate approvals).
        if not await PermissionService.check_permission(db, user, "governance.approve_step"):
            raise HTTPException(403, "Approving a requirement requires governance.approve_step")
        r.approved_by = user.id
        r.approved_at = datetime.now(timezone.utc)
    elif data.get("status") == "proposed":
        r.approved_by = None
        r.approved_at = None

    card_ids = data.pop("card_ids", None)
    # Linking a cycle initiative moves an approved requirement into the cycle.
    if data.get("initiative_id") and r.status == "approved" and "status" not in data:
        data["status"] = "inCycle"
    for field, value in data.items():
        setattr(r, field, value)

    if card_ids is not None:
        existing = (
            (
                await db.execute(
                    select(EaRequirementCard).where(EaRequirementCard.requirement_id == r.id)
                )
            )
            .scalars()
            .all()
        )
        # The client only saw the readable links: keep the hidden ones (D-30).
        card_ids = list(card_ids) + sorted(
            await read_scope.hidden_card_ids(
                db, {link.card_id for link in existing}, mode="module"
            ),
            key=str,
        )
        for link in existing:
            await db.delete(link)
        for cid in dict.fromkeys(card_ids):
            db.add(EaRequirementCard(requirement_id=r.id, card_id=cid))

    await event_bus.publish(
        "ea_requirement.updated",
        {"id": str(r.id), "title": r.title, "status": r.status},
        db=db,
        user_id=user.id,
    )
    await db.commit()
    await db.refresh(r)
    links = await _links_for(db, [r.id])
    briefs = await _card_briefs(db, set(links.get(r.id, [])) | {r.initiative_id}, read_scope)
    return _req_dict(r, links.get(r.id, []), briefs)


@router.delete("/{requirement_id}", status_code=204)
async def delete_requirement(
    requirement_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "nora.manage")
    r = await _get_requirement(db, requirement_id)
    await db.delete(r)
    await db.commit()


# ---------------------------------------------------------------------------
# Front door (fix plan Part 12): decision links, raising a review, the journey
# ---------------------------------------------------------------------------

_DECISION_VIEW = {"adr": "adr.view", "arb": "arb.view"}


async def _decision_row(db: AsyncSession, kind: str, did: uuid.UUID):
    model = ArchitectureDecision if kind == "adr" else ArbReview
    return (await db.execute(select(model).where(model.id == did))).scalar_one_or_none()


def _decision_brief(kind: str, d) -> dict:
    if kind == "adr":
        return {
            "kind": "adr",
            "id": str(d.id),
            "reference": d.reference_number,
            "title": d.title,
            "status": d.status,
            "decided": d.status == "signed",
        }
    return {
        "kind": "arb",
        "id": str(d.id),
        "reference": None,
        "title": d.title,
        "status": d.status,
        "decided": arb_status.is_decided(d),
    }


@router.post("/{requirement_id}/decisions", status_code=201)
async def link_decision(
    requirement_id: uuid.UUID,
    body: DecisionLink,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Record that an existing ADR or ARB review decides this requirement."""
    await PermissionService.require_permission(db, user, "nora.manage")
    if body.decision_kind not in _DECISION_VIEW:
        raise HTTPException(400, "decision_kind must be adr or arb")
    await PermissionService.require_permission(db, user, _DECISION_VIEW[body.decision_kind])
    r = await _get_requirement(db, requirement_id)
    if await _decision_row(db, body.decision_kind, body.decision_id) is None:
        raise HTTPException(404, "Decision not found")
    existing = await db.execute(
        select(EaRequirementDecision).where(
            EaRequirementDecision.requirement_id == r.id,
            EaRequirementDecision.decision_kind == body.decision_kind,
            EaRequirementDecision.decision_id == body.decision_id,
        )
    )
    link = existing.scalar_one_or_none()
    if link is None:
        link = EaRequirementDecision(
            requirement_id=r.id, decision_kind=body.decision_kind, decision_id=body.decision_id
        )
        db.add(link)
        if r.decision_route is None:
            r.decision_route = body.decision_kind
        await db.commit()
        await db.refresh(link)
    return {
        "id": str(link.id),
        "decision_kind": link.decision_kind,
        "decision_id": str(link.decision_id),
    }


@router.delete("/{requirement_id}/decisions/{link_id}", status_code=204)
async def unlink_decision(
    requirement_id: uuid.UUID,
    link_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "nora.manage")
    link = (
        await db.execute(
            select(EaRequirementDecision).where(
                EaRequirementDecision.id == link_id,
                EaRequirementDecision.requirement_id == requirement_id,
            )
        )
    ).scalar_one_or_none()
    if link is None:
        raise HTTPException(404, "Link not found")
    await db.delete(link)
    await db.commit()


@router.post("/{requirement_id}/raise-review", status_code=201)
async def raise_review(
    requirement_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Open an ARB review from the requirement without rekeying it.

    The review takes the requirement's title, its description and expected
    outcome as the summary, and its first readable linked card as the subject.
    The review is then decided under the ARB's own rules.
    """
    await PermissionService.require_permission(db, user, "nora.manage")
    await PermissionService.require_permission(db, user, "arb.manage")
    r = await _get_requirement(db, requirement_id)
    read_scope = await CardReadScope.load(db, user)
    links = (await _links_for(db, [r.id])).get(r.id, [])
    briefs = await _card_briefs(db, links, read_scope)
    subject = next((c for c in links if c in briefs), None)
    parts = [p for p in (r.description, r.expected_outcome) if p]
    review = await arb_decisions.raise_review(
        db,
        user,
        title=r.title,
        summary="\n\n".join(parts) or None,
        subject_card_id=subject,
    )
    db.add(EaRequirementDecision(requirement_id=r.id, decision_kind="arb", decision_id=review.id))
    if r.decision_route is None:
        r.decision_route = "arb"
    await event_bus.publish(
        "ea_requirement.review_raised",
        {"id": str(r.id), "title": r.title, "arb_review_id": str(review.id)},
        db=db,
        user_id=user.id,
    )
    await db.commit()
    return {"arb_review_id": str(review.id)}


@router.get("/{requirement_id}/journey")
async def requirement_journey(
    requirement_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """One request followed end to end: requirement -> decision (+ implementation)
    -> initiative -> roadmap milestones -> benefits, with the next action.

    Each artefact keeps its own status; a section the reader may not view is
    returned as ``null`` (withheld), never as empty.
    """
    await PermissionService.require_permission(db, user, "nora.view")
    r = await _get_requirement(db, requirement_id)
    read_scope = await CardReadScope.load(db, user)
    can = {
        key: await PermissionService.check_permission(db, user, key)
        for key in ("adr.view", "arb.view", "benefits.view", "reports.ea_dashboard")
    }

    link_rows = (
        (
            await db.execute(
                select(EaRequirementDecision).where(EaRequirementDecision.requirement_id == r.id)
            )
        )
        .scalars()
        .all()
    )
    decisions: list[dict] = []
    withheld_decisions = 0
    visible_keys: list[tuple[str, uuid.UUID]] = []
    for link in link_rows:
        if not can[_DECISION_VIEW[link.decision_kind]]:
            withheld_decisions += 1
            continue
        d = await _decision_row(db, link.decision_kind, link.decision_id)
        if d is None:
            continue
        brief = _decision_brief(link.decision_kind, d)
        brief["link_id"] = str(link.id)
        impl = (
            await db.execute(
                select(DecisionImplementation).where(
                    DecisionImplementation.decision_kind == link.decision_kind,
                    DecisionImplementation.decision_id == link.decision_id,
                )
            )
        ).scalar_one_or_none()
        brief["implementation"] = (
            {"disposition": impl.disposition, "status": impl.status} if impl else None
        )
        decisions.append(brief)
        visible_keys.append((link.decision_kind, link.decision_id))

    initiative = None
    if r.initiative_id:
        initiative = (await _card_briefs(db, [r.initiative_id], read_scope)).get(r.initiative_id)

    milestones = None
    if can["reports.ea_dashboard"]:
        milestones = []
        if initiative:
            ms_rows = await db.execute(
                select(RoadmapMilestone)
                .where(RoadmapMilestone.initiative_id == r.initiative_id)
                .order_by(RoadmapMilestone.target_date)
            )
            milestones = [
                {
                    "id": str(m.id),
                    "roadmap_id": str(m.roadmap_id),
                    "label": m.label,
                    "target_date": m.target_date.isoformat(),
                }
                for m in ms_rows.scalars().all()
            ]

    benefits = None
    if can["benefits.view"]:
        found: dict[uuid.UUID, dict] = {}
        for kind, did in visible_keys:
            rows = await db.execute(
                select(Benefit).where(Benefit.decision_kind == kind, Benefit.decision_id == did)
            )
            for b in rows.scalars().all():
                found.setdefault(
                    b.id, {"id": str(b.id), "title": b.title, "status": b.status, "via": []}
                )["via"].append("decision")
        if initiative:
            rows = await db.execute(
                select(Benefit)
                .join(BenefitLink, BenefitLink.benefit_id == Benefit.id)
                .where(
                    BenefitLink.card_id == r.initiative_id,
                    BenefitLink.role == "initiative",
                )
            )
            for b in rows.scalars().all():
                found.setdefault(
                    b.id, {"id": str(b.id), "title": b.title, "status": b.status, "via": []}
                )["via"].append("initiative")
        benefits = sorted(found.values(), key=lambda b: b["title"].lower())

    if not r.decision_route:
        next_action = "set_decision_route"
    elif r.decision_route != "none" and not link_rows:
        next_action = "raise_decision"
    elif decisions and not any(d["decided"] for d in decisions):
        next_action = "await_decision"
    elif r.status in ("proposed", "changed"):
        next_action = "approve_requirement"
    elif not r.initiative_id:
        next_action = "link_initiative"
    elif benefits is not None and not benefits:
        next_action = "define_benefits"
    else:
        next_action = "track_delivery"

    sponsor_name = None
    if r.sponsor_id:
        sponsor_name = (
            await db.execute(select(User.display_name).where(User.id == r.sponsor_id))
        ).scalar_one_or_none()
    return {
        "requirement": {
            "id": str(r.id),
            "title": r.title,
            "status": r.status,
            "decision_route": r.decision_route,
            "expected_outcome": r.expected_outcome,
            "sponsor_display_name": sponsor_name,
        },
        "decisions": decisions,
        "withheld_decisions": withheld_decisions,
        "initiative": initiative,
        "initiative_withheld": bool(r.initiative_id) and initiative is None,
        "milestones": milestones,
        "benefits": benefits,
        "next_action": next_action,
    }
