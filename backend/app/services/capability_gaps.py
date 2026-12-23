"""Capability assessments and architecture gaps (GovOrg, FC05-04 / FC05-05).

* **Current state** — a level (1-5) or a functional coverage result, with its
  evidence. Only the capability's owner confirms it, and no other permission
  replaces that. Nothing is averaged or taken from a parent or child.
* **Target** — sits on the same record, so it always has the same scope and
  scale. Somebody other than its author approves it.
* **Gap** — opened only from a confirmed current state and an approved target.
  The size is ``max(0, target - current)`` for levels; a coverage gap has no
  number.
* **Closure** — needs a *later* confirmed assessment that meets the target, its
  evidence, and the approval of someone who prepared neither. A linked project,
  finished or not, never changes a gap.

Helpers flush at most and never commit. A caller must have checked that the
user may read the capability.

[FORK]
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Sequence
from datetime import date, datetime, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import (
    ArchitectureGap,
    ArchitectureGapProject,
    CapabilityAssessment,
)
from app.models.card import Card
from app.models.governance_transition import INSTRUMENT_CAPABILITY, INSTRUMENT_GAP
from app.models.relation import Relation
from app.models.stakeholder import Stakeholder
from app.models.user import User
from app.services import govorg_metamodel, semantics
from app.services.card_write_service import WriteActor, update_card
from app.services.event_bus import event_bus
from app.services.governance_transitions import LifecycleError, record_transition
from app.services.lifecycle import lifecycle_in_effect_sql

CAPABILITY_TYPE = "BusinessCapability"
OWNER_ROLE = "responsible"
LIVE_GAPS = ("open", "closure_submitted")
UNMET_COVERAGE = ("partially_met", "not_met")
_REFERENCE = re.compile(r"^GAP-(\d+)$")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _text(value: str | None) -> str | None:
    return (value or "").strip() or None


async def rule_version(db: AsyncSession) -> str:
    """The metamodel release whose scale and rules an assessment applies."""
    release = await govorg_metamodel.installed_release(db)
    return f"GovOrg {release.version}" if release else "GovOrg"


async def is_owner(db: AsyncSession, card_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    """Whether the user holds the owner role on this capability. An
    administrator who does not hold it is not the owner."""
    row = await db.execute(
        select(Stakeholder.id)
        .where(
            Stakeholder.card_id == card_id,
            Stakeholder.user_id == user_id,
            Stakeholder.role == OWNER_ROLE,
        )
        .limit(1)
    )
    return row.scalar_one_or_none() is not None


def require_capability(card: Card) -> None:
    if card.type != CAPABILITY_TYPE or card.status != "ACTIVE":
        raise LifecycleError(
            422, "not_a_capability", "Only an active business capability can be assessed"
        )
    if card.architecture_state != "current":
        raise LifecycleError(
            422,
            "not_current_state",
            "This card describes a planned state. Assess the current capability instead",
        )


async def _publish(
    db: AsyncSession, event: str, card_id: uuid.UUID, user: User, data: dict
) -> None:
    await event_bus.publish(event, data, db=db, card_id=card_id, user_id=user.id)


# ── Assessments ──────────────────────────────────────────────────────────


async def assessments_of(db: AsyncSession, card_id: uuid.UUID) -> list[CapabilityAssessment]:
    """Every assessment of a capability, newest first."""
    rows = await db.execute(
        select(CapabilityAssessment)
        .where(CapabilityAssessment.card_id == card_id)
        .order_by(CapabilityAssessment.created_at.desc(), CapabilityAssessment.id)
    )
    return list(rows.scalars().all())


async def confirmed_of(
    db: AsyncSession, card_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, CapabilityAssessment]:
    """The confirmed current assessment of each capability that has one."""
    if not card_ids:
        return {}
    rows = await db.execute(
        select(CapabilityAssessment).where(
            CapabilityAssessment.card_id.in_(list(card_ids)),
            CapabilityAssessment.status == "confirmed",
        )
    )
    return {row.card_id: row for row in rows.scalars().all()}


def still_holds(assessment: CapabilityAssessment, card: Card) -> bool:
    """False when the level on the card was edited after the owner confirmed it:
    what the card says now was confirmed by nobody."""
    if assessment.current_level is None:
        return True
    return (card.attributes or {}).get("maturity") == str(assessment.current_level)


#: What an author may set; the target is on the same record on purpose.
CURRENT_FIELDS = ("assessed_on", "scope", "current_level", "current_coverage", "evidence")
TARGET_FIELDS = ("target_level", "target_criteria", "target_source")


async def create_assessment(
    db: AsyncSession, card: Card, values: dict, user: User
) -> CapabilityAssessment:
    require_capability(card)
    if any(a.status == "draft" for a in await assessments_of(db, card.id)):
        raise LifecycleError(409, "draft_exists", "This capability already has a draft assessment")
    row = CapabilityAssessment(
        card_id=card.id,
        status="draft",
        created_by=user.id,
        rule_version=await rule_version(db),
        current_coverage="not_assessed",
    )
    _apply(row, values, user)
    db.add(row)
    await db.flush()
    record_transition(db, INSTRUMENT_CAPABILITY, row.id, None, "draft", user.id)
    return row


def _apply(row: CapabilityAssessment, values: dict, user: User) -> None:
    current = {k: v for k, v in values.items() if k in CURRENT_FIELDS}
    target = {k: v for k, v in values.items() if k in TARGET_FIELDS}
    if current and row.status != "draft":
        raise LifecycleError(
            409, "confirmed", "A confirmed assessment is not changed. Start a new one instead"
        )
    if target and row.status == "superseded":
        raise LifecycleError(409, "superseded", "This assessment was replaced by a later one")
    if target and row.target_approved_at is not None:
        raise LifecycleError(
            409, "target_approved", "The target is approved. Start a new assessment to change it"
        )
    if "scope" in current and row.target_approved_at is not None:
        # The target was approved for this scope.
        if _text(current["scope"]) != row.scope:
            raise LifecycleError(
                409,
                "target_approved",
                "The target is approved for this scope. Start a new assessment to change it",
            )
    for key, value in {**current, **target}.items():
        setattr(row, key, _text(value) if isinstance(value, str) else value)
    if row.assessed_on is None or row.scope is None:
        raise LifecycleError(422, "scope_required", "An assessment needs its date and its scope")
    if row.assessed_on > _now().date():
        raise LifecycleError(422, "future_date", "The assessment date cannot be in the future")
    if target:
        has_target = row.target_level is not None or row.target_criteria is not None
        row.target_proposed_by = user.id if has_target else None


async def update_assessment(
    db: AsyncSession, row: CapabilityAssessment, card: Card, values: dict, user: User
) -> None:
    require_capability(card)
    _apply(row, values, user)
    await db.flush()


async def _links_in_effect(db: AsyncSession, card_id: uuid.UUID, role: semantics.LinkRole) -> int:
    """How many active cards are linked to the capability in this way today."""
    keys = semantics.link_keys(role)
    other = select(Relation.source_id, Relation.target_id).where(
        Relation.type.in_(keys),
        or_(Relation.source_id == card_id, Relation.target_id == card_id),
        lifecycle_in_effect_sql(Relation),
    )
    ids = {s if t == card_id else t for s, t in (await db.execute(other)).all()}
    if not ids:
        return 0
    count = await db.execute(
        select(func.count()).select_from(Card).where(Card.id.in_(ids), Card.status == "ACTIVE")
    )
    return int(count.scalar_one())


async def confirm_assessment(
    db: AsyncSession, row: CapabilityAssessment, card: Card, user: User
) -> None:
    """The owner states that this is the capability's current level.

    The level, its date and its evidence are then written to the card, so the
    card and the record say the same; an assessment without a level leaves the
    card as it is."""
    require_capability(card)
    if not await is_owner(db, card.id, user.id):
        raise LifecycleError(
            403, "owner_only", "Only the owner of the capability can confirm its current level"
        )
    if row.status != "draft":
        raise LifecycleError(409, "not_a_draft", "Only a draft assessment can be confirmed")
    if row.current_level is None and row.current_coverage == "not_assessed":
        raise LifecycleError(
            422, "nothing_assessed", "Give a current level or a coverage result before confirming"
        )
    if row.evidence is None:
        raise LifecycleError(422, "evidence_required", "Evidence is needed to confirm")
    previous = (await confirmed_of(db, [card.id])).get(card.id)
    if previous is not None:
        previous.status = "superseded"
        record_transition(
            db, INSTRUMENT_CAPABILITY, previous.id, "confirmed", "superseded", user.id
        )
        # Before the new row takes its place in the unique index.
        await db.flush()
    row.status = "confirmed"
    row.confirmed_by = user.id
    row.confirmed_at = _now()
    row.rule_version = await rule_version(db)
    row.process_count = await _links_in_effect(db, card.id, "process_capability")
    row.application_count = await _links_in_effect(db, card.id, "application_capability")
    record_transition(db, INSTRUMENT_CAPABILITY, row.id, "draft", "confirmed", user.id)
    await db.flush()
    if row.current_level is not None:
        attributes = {
            **(card.attributes or {}),
            "maturity": str(row.current_level),
            "maturityAssessmentDate": row.assessed_on.isoformat(),
            "maturityJustification": row.evidence,
        }
        await update_card(db, WriteActor.from_user(user), card, {"attributes": attributes})
    await _publish(
        db,
        "capability_assessment.confirmed",
        card.id,
        user,
        {"current_level": row.current_level, "current_coverage": row.current_coverage},
    )


async def approve_target(
    db: AsyncSession, row: CapabilityAssessment, card: Card, user: User
) -> None:
    require_capability(card)
    if row.status == "superseded":
        raise LifecycleError(409, "superseded", "This assessment was replaced by a later one")
    if row.target_approved_at is not None:
        raise LifecycleError(409, "target_approved", "The target is already approved")
    if row.target_level is None and row.target_criteria is None:
        raise LifecycleError(422, "no_target", "There is no target to approve")
    if row.target_source is None:
        raise LifecycleError(
            422,
            "target_source_required",
            "Name the approved architecture, scenario or decision the target comes from",
        )
    # An unknown author (a deleted account) cannot be shown to be somebody else.
    if row.target_proposed_by is None or user.id in (row.target_proposed_by, row.created_by):
        raise LifecycleError(
            403, "not_independent", "A target is approved by somebody other than its author"
        )
    row.target_approved_by = user.id
    row.target_approved_at = _now()
    record_transition(
        db, INSTRUMENT_CAPABILITY, row.id, "target_proposed", "target_approved", user.id
    )
    await db.flush()
    await _publish(
        db, "capability_assessment.target_approved", card.id, user, {"level": row.target_level}
    )


# ── Gaps ─────────────────────────────────────────────────────────────────


def gap_size(gap: ArchitectureGap) -> int | None:
    """Levels between the two; ``None`` for a coverage gap, which has no number."""
    if gap.basis != "maturity" or gap.target_level is None or gap.current_level is None:
        return None
    return max(0, gap.target_level - gap.current_level)


async def _next_reference(db: AsyncSession) -> str:
    highest = 0
    for (reference,) in (await db.execute(select(ArchitectureGap.reference))).all():
        match = _REFERENCE.match(reference)
        if match:
            highest = max(highest, int(match.group(1)))
    return f"GAP-{highest + 1:06d}"


async def _confirmed_now(db: AsyncSession, card: Card) -> CapabilityAssessment:
    row = (await confirmed_of(db, [card.id])).get(card.id)
    if row is None:
        raise LifecycleError(
            409, "current_not_confirmed", "The owner has not confirmed the current level yet"
        )
    if not still_holds(row, card):
        raise LifecycleError(
            409,
            "current_changed",
            "The level on the card changed after it was confirmed. Assess it again first",
        )
    return row


async def open_gap(
    db: AsyncSession, card: Card, basis: str, finding: str | None, user: User
) -> ArchitectureGap:
    require_capability(card)
    row = await _confirmed_now(db, card)
    if row.target_approved_at is None:
        raise LifecycleError(409, "target_not_approved", "The target is not approved yet")
    if basis == "maturity":
        if row.current_level is None or row.target_level is None:
            raise LifecycleError(422, "no_levels", "A level is missing, so there is no level gap")
        if row.target_level <= row.current_level:
            raise LifecycleError(422, "no_gap", "The current level already meets the target")
    else:
        if row.current_coverage not in UNMET_COVERAGE:
            raise LifecycleError(422, "no_gap", "The coverage result does not show a gap")
        if row.target_criteria is None:
            raise LifecycleError(
                422, "criteria_required", "A coverage gap needs approved acceptance criteria"
            )
        if _text(finding) is None:
            raise LifecycleError(422, "finding_required", "Describe what is missing")
    live = await db.execute(
        select(ArchitectureGap.id).where(
            ArchitectureGap.card_id == card.id,
            ArchitectureGap.basis == basis,
            ArchitectureGap.status.in_(LIVE_GAPS),
        )
    )
    if live.first() is not None:
        raise LifecycleError(409, "gap_exists", "This capability already has an open gap like this")
    gap = ArchitectureGap(
        reference=await _next_reference(db),
        card_id=card.id,
        basis=basis,
        status="open",
        assessment_id=row.id,
        current_level=row.current_level,
        target_level=row.target_level,
        current_coverage=row.current_coverage,
        acceptance_criteria=row.target_criteria,
        finding=_text(finding),
        created_by=user.id,
    )
    db.add(gap)
    await db.flush()
    record_transition(db, INSTRUMENT_GAP, gap.id, None, "open", user.id)
    await _publish(
        db, "architecture_gap.opened", card.id, user, {"reference": gap.reference, "basis": basis}
    )
    return gap


async def _closing_assessment(
    db: AsyncSession, gap: ArchitectureGap, card: Card
) -> CapabilityAssessment:
    """The confirmed assessment that shows the target is met, or a refusal."""
    row = await _confirmed_now(db, card)
    if (
        row.id == gap.assessment_id
        or row.confirmed_at is None
        or row.confirmed_at <= gap.created_at
        or row.assessed_on < gap.created_at.date()
    ):
        raise LifecycleError(
            409,
            "reassessment_required",
            "Assess the capability again and have its owner confirm it. "
            "A finished project does not close a gap",
        )
    if gap.basis == "maturity":
        met = (
            row.current_level is not None
            and gap.target_level is not None
            and row.current_level >= gap.target_level
        )
    else:
        met = row.current_coverage == "met"
    if not met:
        raise LifecycleError(
            409, "target_not_met", "The latest confirmed assessment does not meet the target"
        )
    return row


async def submit_closure(
    db: AsyncSession, gap: ArchitectureGap, card: Card, evidence: str | None, user: User
) -> None:
    if gap.status != "open":
        raise LifecycleError(409, "not_open", "Only an open gap can be submitted for closure")
    if _text(evidence) is None:
        raise LifecycleError(422, "evidence_required", "Give the evidence that the gap is closed")
    row = await _closing_assessment(db, gap, card)
    gap.status = "closure_submitted"
    gap.closure_assessment_id = row.id
    gap.closure_evidence = _text(evidence)
    gap.submitted_by = user.id
    gap.submitted_at = _now()
    gap.decided_by = None
    gap.decided_at = None
    record_transition(db, INSTRUMENT_GAP, gap.id, "open", "closure_submitted", user.id)
    await db.flush()
    await _publish(
        db, "architecture_gap.closure_submitted", card.id, user, {"reference": gap.reference}
    )


async def decide_closure(
    db: AsyncSession,
    gap: ArchitectureGap,
    card: Card,
    approve: bool,
    note: str | None,
    user: User,
) -> None:
    if gap.status != "closure_submitted":
        raise LifecycleError(409, "not_submitted", "No closure of this gap is waiting")
    if not approve and _text(note) is None:
        raise LifecycleError(422, "reason_required", "Say why the closure is returned")
    if approve:
        # Checked again: a later assessment may have replaced the one submitted.
        row = await _closing_assessment(db, gap, card)
        if row.id != gap.closure_assessment_id:
            raise LifecycleError(
                409, "assessment_changed", "A newer assessment exists. Submit the closure again"
            )
        if gap.submitted_by is None or user.id in (
            gap.submitted_by,
            row.created_by,
            row.confirmed_by,
        ):
            raise LifecycleError(
                403,
                "not_independent",
                "A closure is approved by somebody who prepared neither it nor the assessment",
            )
    elif user.id == gap.submitted_by:
        raise LifecycleError(
            403, "not_independent", "A closure is decided by somebody other than its author"
        )
    status = "closed" if approve else "open"
    gap.status = status
    gap.decided_by = user.id
    gap.decided_at = _now()
    record_transition(
        db, INSTRUMENT_GAP, gap.id, "closure_submitted", status, user.id, reason=_text(note)
    )
    await db.flush()
    await _publish(
        db,
        "architecture_gap.closed" if approve else "architecture_gap.closure_returned",
        card.id,
        user,
        {"reference": gap.reference},
    )


async def withdraw_gap(
    db: AsyncSession, gap: ArchitectureGap, card: Card, reason: str | None, user: User
) -> None:
    """Take back a gap that should not have been opened. It is kept, and never
    counts as closed."""
    if gap.status not in LIVE_GAPS:
        raise LifecycleError(409, "not_open", "This gap is no longer open")
    if _text(reason) is None:
        raise LifecycleError(422, "reason_required", "Say why the gap is withdrawn")
    if gap.created_by is None or user.id in (gap.created_by, gap.submitted_by):
        raise LifecycleError(
            403, "not_independent", "A gap is withdrawn by somebody other than its author"
        )
    before, gap.status = gap.status, "withdrawn"
    gap.decided_by = user.id
    gap.decided_at = _now()
    record_transition(
        db, INSTRUMENT_GAP, gap.id, before, "withdrawn", user.id, reason=_text(reason)
    )
    await db.flush()
    await _publish(db, "architecture_gap.withdrawn", card.id, user, {"reference": gap.reference})


async def link_project(
    db: AsyncSession, gap: ArchitectureGap, project: Card, note: str | None, user: User
) -> None:
    """Name a project expected to close the gap; linking it twice keeps one link."""
    if gap.status not in LIVE_GAPS:
        raise LifecycleError(409, "not_open", "This gap is no longer open")
    if project.type != semantics.type_key("delivery") or project.status != "ACTIVE":
        raise LifecycleError(422, "not_a_project", "Only an active project can be linked to a gap")
    link = await _project_link(db, gap.id, project.id)
    if link is None:
        db.add(
            ArchitectureGapProject(
                gap_id=gap.id, project_id=project.id, note=_text(note), created_by=user.id
            )
        )
    elif note is not None:
        link.note = _text(note)
    await db.flush()


async def unlink_project(db: AsyncSession, gap: ArchitectureGap, project_id: uuid.UUID) -> None:
    if gap.status not in LIVE_GAPS:
        raise LifecycleError(409, "not_open", "This gap is no longer open")
    link = await _project_link(db, gap.id, project_id)
    if link is None:
        raise LifecycleError(404, "not_linked", "The project is not linked to this gap")
    await db.delete(link)
    await db.flush()


async def _project_link(
    db: AsyncSession, gap_id: uuid.UUID, project_id: uuid.UUID
) -> ArchitectureGapProject | None:
    row = await db.execute(
        select(ArchitectureGapProject).where(
            ArchitectureGapProject.gap_id == gap_id,
            ArchitectureGapProject.project_id == project_id,
        )
    )
    return row.scalar_one_or_none()


def iso(value: date | datetime | None) -> str | None:
    return value.isoformat() if value else None
