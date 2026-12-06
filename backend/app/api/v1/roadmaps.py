"""Transformation Roadmap — saved, scoped lifecycle-timeline views.

A roadmap groups cards of one type into swimlanes by a related card type and
plots each card's ``lifecycle`` phases as a timeline bar, overlaying transformation
milestones. The timeline is computed on demand from the card graph; the roadmap
row stores only its view configuration.

[FORK FEATURE]
"""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
from app.models.card import Card
from app.models.relation import Relation
from app.models.roadmap import Roadmap, RoadmapMilestone
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.lifecycle import lifecycle_in_effect_sql
from app.services.permission_service import PermissionService

router = APIRouter(prefix="/roadmaps", tags=["roadmaps"])


# ── Schemas ────────────────────────────────────────────────────────────


class MilestoneIn(BaseModel):
    label: str = Field(min_length=1, max_length=300)
    target_date: date
    initiative_id: uuid.UUID | None = None
    color: str | None = Field(default=None, max_length=20)


class RoadmapCreate(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    description: str | None = None
    config: dict = Field(default_factory=dict)


class RoadmapUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=300)
    description: str | None = None
    config: dict | None = None


# ── Serialisers ────────────────────────────────────────────────────────


def _serialize_milestone(m: RoadmapMilestone, hidden: set[uuid.UUID] | None = None) -> dict:
    """``hidden``: card ids the reader may not see; such an initiative link is
    redacted (name and id) while the milestone itself stays (decision D-30)."""
    initiative_id = m.initiative_id if m.initiative_id not in (hidden or set()) else None
    return {
        "id": str(m.id),
        "roadmap_id": str(m.roadmap_id),
        "label": m.label,
        "target_date": m.target_date.isoformat() if m.target_date else None,
        "initiative_id": str(initiative_id) if initiative_id else None,
        "color": m.color,
    }


async def _hidden_initiatives(
    db: AsyncSession, read_scope: CardReadScope, milestones: list[RoadmapMilestone]
) -> set[uuid.UUID]:
    return await read_scope.hidden_card_ids(
        db, {m.initiative_id for m in milestones if m.initiative_id}, mode="module"
    )


def _serialize_roadmap(
    r: Roadmap, milestones: list[RoadmapMilestone], hidden: set[uuid.UUID] | None = None
) -> dict:
    return {
        "id": str(r.id),
        "name": r.name,
        "description": r.description,
        "config": r.config or {},
        "owner_id": str(r.owner_id) if r.owner_id else None,
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "updated_at": r.updated_at.isoformat() if r.updated_at else None,
        "milestones": [_serialize_milestone(m, hidden) for m in milestones],
    }


async def _milestones_for(db: AsyncSession, roadmap_id: uuid.UUID) -> list[RoadmapMilestone]:
    rows = await db.execute(
        select(RoadmapMilestone)
        .where(RoadmapMilestone.roadmap_id == roadmap_id)
        .order_by(RoadmapMilestone.target_date)
    )
    return list(rows.scalars().all())


# ── Timeline computation ───────────────────────────────────────────────


def _has_lifecycle(card: Card) -> bool:
    lc = card.lifecycle or {}
    return any(lc.values())


async def _compute_timeline(
    db: AsyncSession, card_type: str, group_by: str, read_scope: CardReadScope
) -> dict:
    """Group active ``card_type`` cards into swimlanes by a related ``group_by``
    card, returning each card's lifecycle for the timeline bars.

    A card related to several lanes is listed under **each** of them (fix plan
    Part 07 — it used to keep only the first lane by name, so its other
    memberships vanished). Every item carries ``lane_ids`` (all its lanes, in
    lane order) so a client can say "also in …", and ``card_count`` counts
    distinct cards, so a total over the lanes is never read as a card count.
    Only relations in effect today group a card (the landscape now). Cards
    with no relation to a lane fall into ``ungrouped``. Bars and lanes are
    limited to the cards ``read_scope`` admits.
    """
    # 1. Bars: active cards of card_type that carry at least one lifecycle date.
    bars_result = await db.execute(
        select(Card).where(
            Card.type == card_type,
            Card.status == "ACTIVE",
            *read_scope.where(Card, mode="module"),
        )
    )
    bars = sorted(
        (c for c in bars_result.scalars().all() if _has_lifecycle(c)),
        key=lambda c: (c.name.lower(), str(c.id)),
    )
    bar_ids = {str(c.id) for c in bars}

    # 2. Lanes: active cards of the grouping type.
    lanes_result = await db.execute(
        select(Card)
        .where(
            Card.type == group_by,
            Card.status == "ACTIVE",
            *read_scope.where(Card, mode="module"),
        )
        .order_by(Card.name, Card.id)
    )
    lane_cards = list(lanes_result.scalars().all())
    lane_order = [str(c.id) for c in lane_cards]
    lane_ids = set(lane_order)

    # 3. Relations in effect today connecting a bar to a lane (any relation type,
    #    either direction; a card linked twice to one lane is listed there once).
    bar_to_lanes: dict[str, set[str]] = {bid: set() for bid in bar_ids}
    if bar_ids and lane_ids:
        rels_result = await db.execute(
            select(Relation.source_id, Relation.target_id).where(
                (Relation.source_id.in_([c.id for c in bars]))
                | (Relation.target_id.in_([c.id for c in bars])),
                lifecycle_in_effect_sql(Relation),
            )
        )
        for source_id, target_id in rels_result.all():
            sid, tid = str(source_id), str(target_id)
            if sid in bar_ids and tid in lane_ids:
                bar_to_lanes[sid].add(tid)
            elif tid in bar_ids and sid in lane_ids:
                bar_to_lanes[tid].add(sid)

    def _bar_payload(c: Card, lanes_of_card: list[str]) -> dict:
        return {
            "id": str(c.id),
            "name": c.name,
            "type": c.type,
            "subtype": c.subtype,
            "lifecycle": c.lifecycle or {},
            "lane_ids": lanes_of_card,
        }

    lane_buckets: dict[str, list[dict]] = {lid: [] for lid in lane_order}
    ungrouped: list[dict] = []
    multi_lane = 0
    for c in bars:
        matched = bar_to_lanes.get(str(c.id), set())
        lanes_of_card = [lid for lid in lane_order if lid in matched]
        if not lanes_of_card:
            ungrouped.append(_bar_payload(c, []))
            continue
        if len(lanes_of_card) > 1:
            multi_lane += 1
        for lid in lanes_of_card:
            lane_buckets[lid].append(_bar_payload(c, lanes_of_card))

    lanes = [
        {"id": lc_id, "name": lc.name, "items": lane_buckets[lc_id]}
        for lc in lane_cards
        for lc_id in [str(lc.id)]
        if lane_buckets[lc_id]
    ]
    return {
        "group_by": group_by,
        "card_type": card_type,
        "lanes": lanes,
        "ungrouped": ungrouped,
        "card_count": len(bars),
        "multi_lane_count": multi_lane,
        "relations": "in_effect_today",
    }


# ── Ad-hoc timeline (Phase 1 view, no persistence) ─────────────────────


@router.get("/data")
async def roadmap_data(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    type: str = Query("Application"),
    group_by: str = Query("BusinessCapability"),
):
    """Compute an unsaved roadmap timeline for the given card type + grouping."""
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    return await _compute_timeline(db, type, group_by, await CardReadScope.load(db, user))


# ── Saved-roadmap CRUD ─────────────────────────────────────────────────


@router.get("")
async def list_roadmaps(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    read_scope = await CardReadScope.load(db, user)
    rows = await db.execute(select(Roadmap).order_by(Roadmap.name))
    roadmaps = list(rows.scalars().all())
    out = []
    for r in roadmaps:
        milestones = await _milestones_for(db, r.id)
        hidden = await _hidden_initiatives(db, read_scope, milestones)
        out.append(_serialize_roadmap(r, milestones, hidden))
    return out


@router.post("", status_code=201)
async def create_roadmap(
    body: RoadmapCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "reports.roadmap_manage")
    r = Roadmap(
        name=body.name,
        description=body.description,
        config=body.config or {},
        owner_id=user.id,
    )
    db.add(r)
    await db.commit()
    await db.refresh(r)
    return _serialize_roadmap(r, [])


@router.get("/{roadmap_id}")
async def get_roadmap(
    roadmap_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    r = (await db.execute(select(Roadmap).where(Roadmap.id == roadmap_id))).scalars().first()
    if r is None:
        raise HTTPException(404, "Roadmap not found")
    milestones = await _milestones_for(db, r.id)
    hidden = await _hidden_initiatives(db, await CardReadScope.load(db, user), milestones)
    return _serialize_roadmap(r, milestones, hidden)


@router.get("/{roadmap_id}/data")
async def saved_roadmap_data(
    roadmap_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Compute the timeline for a saved roadmap using its stored config."""
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    r = (await db.execute(select(Roadmap).where(Roadmap.id == roadmap_id))).scalars().first()
    if r is None:
        raise HTTPException(404, "Roadmap not found")
    cfg = r.config or {}
    read_scope = await CardReadScope.load(db, user)
    data = await _compute_timeline(
        db,
        cfg.get("type", "Application"),
        cfg.get("group_by", "BusinessCapability"),
        read_scope,
    )
    milestones = await _milestones_for(db, r.id)
    hidden = await _hidden_initiatives(db, read_scope, milestones)
    data["milestones"] = [_serialize_milestone(m, hidden) for m in milestones]
    data["roadmap"] = _serialize_roadmap(r, [])
    return data


@router.patch("/{roadmap_id}")
async def update_roadmap(
    roadmap_id: uuid.UUID,
    body: RoadmapUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "reports.roadmap_manage")
    r = (await db.execute(select(Roadmap).where(Roadmap.id == roadmap_id))).scalars().first()
    if r is None:
        raise HTTPException(404, "Roadmap not found")
    if body.name is not None:
        r.name = body.name
    if body.description is not None:
        r.description = body.description
    if body.config is not None:
        r.config = body.config
    await db.commit()
    await db.refresh(r)
    return _serialize_roadmap(r, await _milestones_for(db, r.id))


@router.delete("/{roadmap_id}", status_code=204)
async def delete_roadmap(
    roadmap_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "reports.roadmap_manage")
    await db.execute(delete(Roadmap).where(Roadmap.id == roadmap_id))
    await db.commit()


# ── Milestones ─────────────────────────────────────────────────────────


@router.post("/{roadmap_id}/milestones", status_code=201)
async def add_milestone(
    roadmap_id: uuid.UUID,
    body: MilestoneIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "reports.roadmap_manage")
    r = (await db.execute(select(Roadmap).where(Roadmap.id == roadmap_id))).scalars().first()
    if r is None:
        raise HTTPException(404, "Roadmap not found")
    m = RoadmapMilestone(
        roadmap_id=roadmap_id,
        label=body.label,
        target_date=body.target_date,
        initiative_id=body.initiative_id,
        color=body.color,
    )
    db.add(m)
    await db.commit()
    await db.refresh(m)
    return _serialize_milestone(m)


@router.patch("/milestones/{milestone_id}")
async def update_milestone(
    milestone_id: uuid.UUID,
    body: MilestoneIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "reports.roadmap_manage")
    m = (
        (await db.execute(select(RoadmapMilestone).where(RoadmapMilestone.id == milestone_id)))
        .scalars()
        .first()
    )
    if m is None:
        raise HTTPException(404, "Milestone not found")
    read_scope = await CardReadScope.load(db, user)
    hidden = await _hidden_initiatives(db, read_scope, [m])
    m.label = body.label
    m.target_date = body.target_date
    # The caller was shown a redacted (null) link for a hidden initiative: an
    # empty value must not unlink what they were never shown (D-30).
    if not (body.initiative_id is None and m.initiative_id in hidden):
        m.initiative_id = body.initiative_id
    m.color = body.color
    await db.commit()
    await db.refresh(m)
    return _serialize_milestone(m, await _hidden_initiatives(db, read_scope, [m]))


@router.delete("/milestones/{milestone_id}", status_code=204)
async def delete_milestone(
    milestone_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "reports.roadmap_manage")
    await db.execute(delete(RoadmapMilestone).where(RoadmapMilestone.id == milestone_id))
    await db.commit()
