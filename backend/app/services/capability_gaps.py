"""Capability assessments and architecture gaps (GovOrg, FC05-04 / FC05-05, GD-32).

* **Assessment** — ``draft → submitted → reviewed → confirmed``. A practitioner
  prepares it, somebody else reviews it, the capability's owner (or the owner's
  delegate) confirms it. Nothing is averaged or taken from a parent or child.
* **Recorded and confirmed** are two things. The level typed on the card is the
  latest *recorded* one; the latest *confirmed* one is the last assessment an
  owner confirmed. Editing the card changes the first and never the second.
* **Target** — sits on the assessment, so it always has the same scope and
  scale. Somebody without another part in it approves it.
* **Gap** — opened only from a confirmed assessment and an approved target,
  which stay on it as the original. What remains is read from later confirmed
  assessments against the target in force. A partial improvement leaves it open.
* **Target revision** — proposed with a reason, approved by somebody else; every
  earlier target is kept.
* **Closure** — needs a *later* confirmed assessment that meets the target in
  force, evidence, and an approver who prepared neither. A linked project,
  finished or not, never changes a gap.

Helpers flush at most and never commit. A caller must have checked that the
user may read the capability and holds the permission of the step.

[FORK]
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import date, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import (
    ArchitectureGap,
    ArchitectureGapProject,
    ArchitectureGapTarget,
    CapabilityAssessment,
)
from app.models.card import Card
from app.models.governance_transition import INSTRUMENT_CAPABILITY, INSTRUMENT_GAP
from app.models.relation import Relation
from app.models.user import User
from app.services import govorg_metamodel, semantics
from app.services.assessment_governance import (
    active_delegation,
    is_owner,
    require_independent,
    sign,
    signers,
)
from app.services.assessment_governance import filled as _text
from app.services.assessment_governance import now as _now
from app.services.card_write_service import WriteActor, update_card
from app.services.event_bus import event_bus
from app.services.governance_transitions import LifecycleError, record_transition
from app.services.lifecycle import lifecycle_in_effect_sql

CAPABILITY_TYPE = "BusinessCapability"
IN_PROGRESS = ("draft", "submitted", "reviewed")
LIVE_GAPS = ("open", "closure_submitted")
UNMET_COVERAGE = ("partially_met", "not_met")
_REFERENCE = re.compile(r"^GAP-(\d+)$")


async def rule_version(db: AsyncSession) -> str:
    """The metamodel release whose scale and rules an assessment applies."""
    release = await govorg_metamodel.installed_release(db)
    return f"GovOrg {release.version}" if release else "GovOrg"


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


async def assessments_by_card(
    db: AsyncSession, card_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, list[CapabilityAssessment]]:
    out: dict[uuid.UUID, list[CapabilityAssessment]] = {i: [] for i in card_ids}
    if out:
        rows = await db.execute(
            select(CapabilityAssessment).where(
                CapabilityAssessment.card_id.in_(list(out)),
                CapabilityAssessment.confirmed_at.is_not(None),
            )
        )
        for row in rows.scalars().all():
            out[row.card_id].append(row)
    return out


def latest_confirmed(
    rows: Sequence[CapabilityAssessment], basis: str, *, until: datetime | None = None
) -> CapabilityAssessment | None:
    """The last assessment an owner confirmed that says something on this basis.

    One that was replaced since still counts: a later assessment of the coverage
    alone does not take back a confirmed level. ``until`` reads an earlier day."""
    found = [
        row
        for row in rows
        if row.confirmed_at is not None
        and (until is None or row.confirmed_at <= until)
        and (
            row.current_level is not None
            if basis == "maturity"
            else row.current_coverage != "not_assessed"
        )
    ]
    return max(found, key=lambda row: row.confirmed_at or _now(), default=None)


@dataclass(frozen=True)
class RecordedMaturity:
    """The level on the card now. ``confirmed`` is False when nobody confirmed
    this value, for example after an edit."""

    level: int | None
    assessed_on: str | None
    confirmed: bool


def recorded_maturity(card: Card, confirmed: CapabilityAssessment | None) -> RecordedMaturity:
    attributes = card.attributes or {}
    raw = str(attributes.get("maturity") or "")
    level = int(raw) if raw in ("1", "2", "3", "4", "5") else None
    assessed_on = attributes.get("maturityAssessmentDate") or None
    return RecordedMaturity(
        level=level,
        assessed_on=assessed_on,
        confirmed=(
            level is not None
            and confirmed is not None
            and confirmed.current_level == level
            and assessed_on == confirmed.assessed_on.isoformat()
        ),
    )


#: What an author may set; the target is on the same record on purpose.
CURRENT_FIELDS = ("assessed_on", "scope", "current_level", "current_coverage", "evidence")
TARGET_FIELDS = ("target_level", "target_criteria", "target_source")


async def create_assessment(
    db: AsyncSession, card: Card, values: dict, user: User
) -> CapabilityAssessment:
    require_capability(card)
    if any(a.status in IN_PROGRESS for a in await assessments_of(db, card.id)):
        raise LifecycleError(
            409, "draft_exists", "An assessment of this capability is already in progress"
        )
    row = CapabilityAssessment(
        card_id=card.id,
        status="draft",
        created_by=user.id,
        rule_version=await rule_version(db),
        current_coverage="not_assessed",
        signatures=[],
    )
    _apply(row, values, user)
    sign(row, "prepared", user)
    db.add(row)
    await db.flush()
    record_transition(db, INSTRUMENT_CAPABILITY, row.id, None, "draft", user.id)
    return row


def _apply(row: CapabilityAssessment, values: dict, user: User) -> None:
    current = {k: v for k, v in values.items() if k in CURRENT_FIELDS}
    target = {k: v for k, v in values.items() if k in TARGET_FIELDS}
    if current and row.status != "draft":
        raise LifecycleError(
            409, "not_a_draft", "Only a draft can be changed. Return it, or start a new one"
        )
    if target and row.status not in ("draft", "confirmed"):
        raise LifecycleError(
            409, "not_a_draft", "The target can be set on a draft or on the confirmed assessment"
        )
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
        if has_target:
            _sign_once(row, "target_proposed", user)


def _sign_once(row: CapabilityAssessment, step: str, user: User) -> None:
    if not any(s["step"] == step and s["user_id"] == str(user.id) for s in row.signatures or []):
        sign(row, step, user)


async def update_assessment(
    db: AsyncSession, row: CapabilityAssessment, card: Card, values: dict, user: User
) -> None:
    require_capability(card)
    _apply(row, values, user)
    if any(key in values for key in CURRENT_FIELDS):
        _sign_once(row, "prepared", user)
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


async def submit_assessment(
    db: AsyncSession, row: CapabilityAssessment, card: Card, user: User
) -> None:
    """The preparer hands the assessment over for review."""
    require_capability(card)
    if row.status != "draft":
        raise LifecycleError(409, "not_a_draft", "Only a draft assessment can be submitted")
    if row.current_level is None and row.current_coverage == "not_assessed":
        raise LifecycleError(
            422, "nothing_assessed", "Give a current level or a coverage result first"
        )
    if row.evidence is None:
        raise LifecycleError(422, "evidence_required", "Evidence is needed")
    row.status = "submitted"
    row.submitted_by = user.id
    row.submitted_at = _now()
    row.reviewed_by = row.reviewed_at = row.review_note = None
    sign(row, "submitted", user)
    record_transition(db, INSTRUMENT_CAPABILITY, row.id, "draft", "submitted", user.id)
    await db.flush()


async def review_assessment(
    db: AsyncSession,
    row: CapabilityAssessment,
    card: Card,
    accept: bool,
    note: str | None,
    user: User,
) -> None:
    require_capability(card)
    if row.status != "submitted":
        raise LifecycleError(409, "not_submitted", "This assessment is not waiting for a review")
    require_independent(
        user, signers(row), "An assessment is reviewed by somebody who did not prepare it"
    )
    if not accept and _text(note) is None:
        raise LifecycleError(422, "reason_required", "Say why the assessment is returned")
    _set_review(row, accept, note, user)
    record_transition(
        db, INSTRUMENT_CAPABILITY, row.id, "submitted", row.status, user.id, reason=_text(note)
    )
    await db.flush()


def _set_review(row: CapabilityAssessment, accept: bool, note: str | None, user: User) -> None:
    row.status = "reviewed" if accept else "draft"
    row.review_note = _text(note)
    if accept:
        row.reviewed_by = user.id
        row.reviewed_at = _now()
        sign(row, "reviewed", user)


async def confirm_assessment(
    db: AsyncSession, row: CapabilityAssessment, card: Card, user: User
) -> None:
    """The owner, or the owner's delegate, states that this is the current level.

    That authority is all the step needs. The level, its date and its evidence
    are written to the card, so the card and the record say the same; an
    assessment without a level leaves the card as it is."""
    require_capability(card)
    owner = None
    if not await is_owner(db, card.id, user.id):
        delegation = await active_delegation(db, card.id, user.id)
        if delegation is None:
            raise LifecycleError(
                403,
                "owner_only",
                "Only the owner of the capability, or somebody the owner delegated, can confirm",
            )
        owner = await db.get(User, delegation.owner_id)
        require_independent(
            user, signers(row), "A delegate does not confirm an assessment they prepared"
        )
    if row.status != "reviewed":
        raise LifecycleError(409, "not_reviewed", "Only a reviewed assessment can be confirmed")
    require_independent(
        user,
        (row.reviewed_by, row.target_approved_by),
        "An assessment is confirmed by somebody who did not review it or approve its target",
    )
    previous = await db.execute(
        select(CapabilityAssessment).where(
            CapabilityAssessment.card_id == card.id, CapabilityAssessment.status == "confirmed"
        )
    )
    for old in previous.scalars().all():
        old.status = "superseded"
        record_transition(db, INSTRUMENT_CAPABILITY, old.id, "confirmed", "superseded", user.id)
    # Before the new row takes its place in the unique index.
    await db.flush()
    row.status = "confirmed"
    row.confirmed_by = user.id
    row.confirmed_for = owner.id if owner else None
    row.confirmed_at = _now()
    row.rule_version = await rule_version(db)
    row.process_count = await _links_in_effect(db, card.id, "process_capability")
    row.application_count = await _links_in_effect(db, card.id, "application_capability")
    sign(row, "confirmed", user, for_name=owner.display_name if owner else None)
    record_transition(db, INSTRUMENT_CAPABILITY, row.id, "reviewed", "confirmed", user.id)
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
    require_independent(
        user,
        (*signers(row), row.target_proposed_by),
        "A target is approved by somebody who had no other part in the assessment",
    )
    row.target_approved_by = user.id
    row.target_approved_at = _now()
    sign(row, "target_approved", user)
    record_transition(
        db, INSTRUMENT_CAPABILITY, row.id, "target_proposed", "target_approved", user.id
    )
    await db.flush()
    await _publish(
        db, "capability_assessment.target_approved", card.id, user, {"level": row.target_level}
    )


# ── Gaps ─────────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class GapTarget:
    """The target a gap is measured against: the newest approved one."""

    revision: int
    level: int | None
    criteria: str | None


@dataclass(frozen=True)
class GapProgress:
    """What the latest confirmed assessment says about a gap."""

    assessment: CapabilityAssessment | None
    #: Levels still missing; ``None`` for a coverage gap, which has no number.
    remaining: int | None
    #: Levels gained since the baseline, negative after a decline.
    improvement: int | None
    target_met: bool


def gap_size(gap: ArchitectureGap) -> int | None:
    """The original gap; ``None`` for a coverage gap, which has no number."""
    if gap.basis != "maturity" or gap.target_level is None or gap.current_level is None:
        return None
    return max(0, gap.target_level - gap.current_level)


async def revisions_of(
    db: AsyncSession, gap_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[ArchitectureGapTarget]]:
    """The target revisions of each gap, oldest first."""
    out: dict[uuid.UUID, list[ArchitectureGapTarget]] = {i: [] for i in gap_ids}
    if out:
        rows = await db.execute(
            select(ArchitectureGapTarget)
            .where(ArchitectureGapTarget.gap_id.in_(list(out)))
            .order_by(ArchitectureGapTarget.revision)
        )
        for row in rows.scalars().all():
            out[row.gap_id].append(row)
    return out


def target_in_force(gap: ArchitectureGap, revisions: Sequence[ArchitectureGapTarget]) -> GapTarget:
    for row in sorted(revisions, key=lambda r: r.revision, reverse=True):
        if row.status == "approved":
            return GapTarget(row.revision, row.target_level, row.acceptance_criteria)
    return GapTarget(1, gap.target_level, gap.acceptance_criteria)


def progress(
    gap: ArchitectureGap, target: GapTarget, assessments: Sequence[CapabilityAssessment]
) -> GapProgress:
    """What remains of the gap. A finished one is read as of its last decision."""
    until = gap.decided_at if gap.status in ("closed", "withdrawn") else None
    row = latest_confirmed(assessments, gap.basis, until=until)
    if gap.basis != "maturity":
        return GapProgress(row, None, None, row is not None and row.current_coverage == "met")
    level = row.current_level if row else None
    if level is None or target.level is None:
        return GapProgress(row, None, None, False)
    return GapProgress(
        assessment=row,
        remaining=max(0, target.level - level),
        improvement=level - gap.current_level if gap.current_level is not None else None,
        target_met=level >= target.level,
    )


async def _next_reference(db: AsyncSession) -> str:
    highest = 0
    for (reference,) in (await db.execute(select(ArchitectureGap.reference))).all():
        match = _REFERENCE.match(reference)
        if match:
            highest = max(highest, int(match.group(1)))
    return f"GAP-{highest + 1:06d}"


async def open_gap(
    db: AsyncSession, card: Card, basis: str, finding: str | None, user: User
) -> ArchitectureGap:
    require_capability(card)
    row = next((a for a in await assessments_of(db, card.id) if a.status == "confirmed"), None)
    if row is None:
        raise LifecycleError(
            409, "current_not_confirmed", "No assessment of this capability is confirmed yet"
        )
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
        signatures=[],
    )
    sign(gap, "opened", user)
    db.add(gap)
    await db.flush()
    record_transition(db, INSTRUMENT_GAP, gap.id, None, "open", user.id)
    await _publish(
        db, "architecture_gap.opened", card.id, user, {"reference": gap.reference, "basis": basis}
    )
    return gap


async def propose_target(
    db: AsyncSession, gap: ArchitectureGap, card: Card, values: dict, user: User
) -> ArchitectureGapTarget:
    """Ask for another target. The one in force stays until this is approved."""
    if gap.status != "open":
        raise LifecycleError(409, "not_open", "Only the target of an open gap can be revised")
    rows = (await revisions_of(db, [gap.id]))[gap.id]
    if any(r.status == "proposed" for r in rows):
        raise LifecycleError(409, "revision_exists", "A target revision is already waiting")
    now = target_in_force(gap, rows)
    level = values.get("target_level") if gap.basis == "maturity" else None
    # Left out: the criteria in force stay.
    criteria = _text(values.get("acceptance_criteria")) or now.criteria
    if gap.basis == "maturity" and level is None:
        raise LifecycleError(422, "level_required", "Give the new target level")
    if gap.basis == "coverage" and criteria is None:
        raise LifecycleError(422, "criteria_required", "Give the new acceptance criteria")
    if (level, criteria) == (now.level if gap.basis == "maturity" else None, now.criteria):
        raise LifecycleError(422, "no_change", "This is the target already in force")
    source, reason = _text(values.get("source")), _text(values.get("reason"))
    if source is None:
        raise LifecycleError(
            422,
            "target_source_required",
            "Name the approved architecture, scenario or decision the target comes from",
        )
    if reason is None:
        raise LifecycleError(422, "reason_required", "Say why the target changes")
    row = ArchitectureGapTarget(
        gap_id=gap.id,
        revision=max((r.revision for r in rows), default=1) + 1,
        status="proposed",
        target_level=level,
        acceptance_criteria=criteria,
        source=source,
        reason=reason,
        proposed_by=user.id,
        proposed_at=_now(),
        signatures=[],
    )
    sign(row, "proposed", user)
    db.add(row)
    await db.flush()
    record_transition(
        db, INSTRUMENT_GAP, gap.id, "target_in_force", "target_proposed", user.id, reason=reason
    )
    return row


async def decide_target(
    db: AsyncSession,
    gap: ArchitectureGap,
    card: Card,
    approve: bool,
    note: str | None,
    user: User,
) -> None:
    rows = (await revisions_of(db, [gap.id]))[gap.id]
    row = next((r for r in rows if r.status == "proposed"), None)
    if gap.status != "open" or row is None:
        raise LifecycleError(409, "no_revision", "No target revision is waiting")
    require_independent(
        user,
        (*signers(row), row.proposed_by),
        "A target revision is decided by somebody other than its author",
    )
    if not approve and _text(note) is None:
        raise LifecycleError(422, "reason_required", "Say why the revision is rejected")
    row.status = "approved" if approve else "rejected"
    row.decided_by = user.id
    row.decided_at = _now()
    row.decision_note = _text(note)
    sign(row, row.status, user)
    record_transition(
        db,
        INSTRUMENT_GAP,
        gap.id,
        "target_proposed",
        f"target_{row.status}",
        user.id,
        reason=_text(note),
    )
    await db.flush()
    if approve:
        await _publish(
            db,
            "architecture_gap.target_revised",
            card.id,
            user,
            {"reference": gap.reference, "level": row.target_level},
        )


async def _closing_assessment(db: AsyncSession, gap: ArchitectureGap) -> CapabilityAssessment:
    """The confirmed assessment that shows the target is met, or a refusal."""
    revisions = (await revisions_of(db, [gap.id]))[gap.id]
    if any(r.status == "proposed" for r in revisions):
        raise LifecycleError(
            409, "revision_waiting", "Decide the proposed target revision before the closure"
        )
    found = progress(gap, target_in_force(gap, revisions), await assessments_of(db, gap.card_id))
    row = found.assessment
    if (
        row is None
        or row.id == gap.assessment_id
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
    if not found.target_met:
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
    row = await _closing_assessment(db, gap)
    gap.status = "closure_submitted"
    gap.closure_assessment_id = row.id
    gap.closure_evidence = _text(evidence)
    gap.submitted_by = user.id
    gap.submitted_at = _now()
    gap.decided_by = None
    gap.decided_at = None
    sign(gap, "closure_submitted", user)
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
        row = await _closing_assessment(db, gap)
        if row.id != gap.closure_assessment_id:
            raise LifecycleError(
                409, "assessment_changed", "A newer assessment exists. Submit the closure again"
            )
        require_independent(
            user,
            (gap.submitted_by, row.confirmed_for, *signers(row)),
            "A closure is approved by somebody who prepared neither it nor the assessment",
        )
    else:
        require_independent(
            user, (gap.submitted_by,), "A closure is decided by somebody other than its author"
        )
    status = "closed" if approve else "open"
    gap.status = status
    gap.decided_by = user.id
    gap.decided_at = _now()
    sign(gap, "closed" if approve else "closure_returned", user)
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
    require_independent(
        user,
        (gap.created_by, gap.submitted_by),
        "A gap is withdrawn by somebody other than its author",
    )
    before, gap.status = gap.status, "withdrawn"
    gap.decided_by = user.id
    gap.decided_at = _now()
    sign(gap, "withdrawn", user)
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
