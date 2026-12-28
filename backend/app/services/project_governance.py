"""The connected governance of a project: one assessment, one board decision (WP-1).

While the workflow is active (``governance_settings``), a project that
needs EA review is approved only with an assessment somebody independent reviewed.
Deactivation stops that check for new reviews and nothing else: decisions stay
locked, and a review that already has an assessment keeps its rules.

Helpers flush at most and never commit.

[FORK]
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.arb_review import SUPERSEDE_CORRECTION, ArbReview
from app.models.architecture_assessment import ArchitectureAssessment
from app.models.card import Card
from app.models.ea_review_applicability import NOT_REQUIRED, EaReviewApplicability
from app.models.user import User
from app.services import arb_status, ea_applicability, semantics
from app.services import architecture_assessments as store
from app.services.governance_settings import DECIDE, workflow
from app.services.governance_transitions import LifecycleError
from app.services.permission_service import PermissionService

#: An assessment that a review may still take.
OPEN_ASSESSMENT = ("draft", "submitted", "reviewed")


# ── The assessment of a review ───────────────────────────────────────────


async def assessment_of(
    db: AsyncSession, review_id: uuid.UUID, *, lock: bool = False
) -> ArchitectureAssessment | None:
    query = select(ArchitectureAssessment).where(ArchitectureAssessment.arb_review_id == review_id)
    if lock:
        query = query.with_for_update()
    return (await db.execute(query)).scalar_one_or_none()


async def is_project(db: AsyncSession, review: ArbReview) -> bool:
    if not semantics.is_govorg() or review.subject_card_id is None:
        return False
    card = await db.get(Card, review.subject_card_id)
    return card is not None and card.type == semantics.type_key("delivery")


async def is_connected(db: AsyncSession, review: ArbReview, day: date | None = None) -> bool:
    """Whether the rules of the connected workflow apply to this review."""
    if await assessment_of(db, review.id) is not None:
        return True
    flow = await workflow(db)
    return flow.active_on(day or date.today()) and await is_project(db, review)


async def link(db: AsyncSession, review: ArbReview, row: ArchitectureAssessment | None) -> None:
    """Name the assessment this open review decides, or none."""
    held = await assessment_of(db, review.id, lock=True)
    if row is not None and held is not None and held.id == row.id:
        return
    if row is not None:
        if not (await workflow(db)).active:
            raise LifecycleError(
                409, "workflow_inactive", "The connected project workflow is not active"
            )
        if row.kind != store.ALIGNMENT or row.subject_card_id != review.subject_card_id:
            raise LifecycleError(
                422, "subject_differs", "The assessment is not about the project of this review"
            )
        if row.status not in OPEN_ASSESSMENT or row.arb_review_id is not None:
            raise LifecycleError(
                409, "assessment_taken", "This assessment is decided or belongs to another review"
            )
    if held is not None:
        held.arb_review_id = None
        await db.flush()
    if row is not None:
        row.arb_review_id = review.id
    await db.flush()


async def require_own_decision(db: AsyncSession, row: ArchitectureAssessment) -> None:
    """A project assessment is decided by the board, in one step with its review."""
    if row.kind != store.ALIGNMENT:
        return
    if row.arb_review_id is not None or (await workflow(db)).active:
        raise LifecycleError(
            409, "decided_by_board", "The Architecture Review Board decides this in its review"
        )


async def applicability(db: AsyncSession, card_id: uuid.UUID) -> EaReviewApplicability | None:
    return (await ea_applicability.latest_assessments(db, [card_id])).get(card_id)


# ── The decision ─────────────────────────────────────────────────────────


@dataclass(frozen=True)
class ProjectCheck:
    connected: bool = False
    assessment: ArchitectureAssessment | None = None
    #: A correction takes over the assessment of the record it corrects.
    inherited: bool = False


async def approval_before(db: AsyncSession, review: ArbReview, day: date) -> ArbReview | None:
    """The approval of the same project that a decision on ``day`` meets."""
    if review.subject_card_id is None:
        return None
    rows = await db.execute(
        select(ArbReview).where(
            ArbReview.subject_card_id == review.subject_card_id,
            ArbReview.id != review.id,
            ArbReview.status.in_(arb_status.APPROVED_STATUSES),
        )
    )
    return arb_status.current_decision(
        r
        for r in rows.scalars().all()
        if arb_status.approval_in_force(r) and arb_status.in_force_on(r, day)
    )


async def check(
    db: AsyncSession,
    review: ArbReview,
    earlier: ArbReview | None,
    outcome: str,
    deciders: set[uuid.UUID],
    day: date,
    *,
    recorded: bool,
) -> ProjectCheck:
    """The rules of section 3.3: what a board decision on a project needs."""
    row = await assessment_of(db, review.id, lock=True)
    inherited = False
    if row is None and earlier is not None and review.supersede_kind == SUPERSEDE_CORRECTION:
        row = await assessment_of(db, earlier.id, lock=True)
        inherited = row is not None
    flow = await workflow(db)
    project = await is_project(db, review)
    connected = row is not None or (project and flow.active_on(day))
    approving = outcome in arb_status.APPROVED_STATUSES
    if outcome == "conditional" and not connected and not (project and flow.active):
        raise LifecycleError(
            422,
            "conditions_not_available",
            "Approval with conditions needs the connected project workflow",
        )
    if not connected:
        return ProjectCheck()
    if row is not None and deciders & await store.people_of(db, row):
        raise LifecycleError(
            403,
            "not_independent",
            "A project is decided by somebody who neither prepared nor reviewed its assessment",
        )
    if not approving:
        return ProjectCheck(True, row, inherited)
    need = await applicability(db, review.subject_card_id) if review.subject_card_id else None
    if need is None:
        raise LifecycleError(
            409,
            "applicability_undetermined",
            "First record whether this project needs EA review",
        )
    if row is None:
        if need.decision == NOT_REQUIRED:
            return ProjectCheck(True)
        raise LifecycleError(
            409, "assessment_required", "Link the architecture assessment of this project first"
        )
    reviewed = row.reviewed_at is not None and (inherited or row.status == "reviewed")
    if not reviewed:
        raise LifecycleError(
            409, "assessment_not_reviewed", "The assessment has not been reviewed independently"
        )
    if recorded and row.reviewed_at is not None and row.reviewed_at.date() > day:
        raise LifecycleError(
            409, "assessment_reviewed_later", "The assessment was reviewed after this decision"
        )
    await store.check_outcome(db, row, outcome)
    return ProjectCheck(True, row, inherited)


async def apply(
    db: AsyncSession, review: ArbReview, found: ProjectCheck, user: User, *, recorded: bool
) -> None:
    """Write the board decision to the assessment, in the same transaction."""
    row = found.assessment
    if row is None:
        return
    if not found.inherited and row.status != "reviewed":
        # Rejected before the assessment was ready: it is free for the next review.
        row.arb_review_id = None
        await db.flush()
        return
    row.arb_review_id = review.id
    await db.flush()
    store.settle_by_board(
        db, row, review.status, review.decision_notes, user, decided_here=not recorded
    )
    if review.status in arb_status.APPROVED_STATUSES:
        await store.supersede_undecided_by_board(db, row, user)
    await db.flush()


async def follow(
    db: AsyncSession, review: ArbReview, user: User, *, in_force: bool, reason: str
) -> None:
    """The assessment of a decision that ended, or that is in force again."""
    row = await assessment_of(db, review.id, lock=True)
    if row is None:
        return
    status = review.status if in_force else "superseded"
    if row.status != status:
        store.move(db, row, status, user, reason)


# ── What the screen says before and after the decision ───────────────────


async def may_decide(db: AsyncSession, user: User, review: ArbReview) -> bool:
    """Who may decide this review: the named authority in the connected workflow,
    whoever manages the board otherwise, as before."""
    if await is_connected(db, review):
        return await PermissionService.holds_explicitly(db, user, DECIDE)
    return await PermissionService.check_permission(db, user, "arb.manage")


async def missing_steps(db: AsyncSession, review: ArbReview) -> list[str]:
    """What still stands between an open review and its approval."""
    if arb_status.is_decided(review) or not await is_connected(db, review):
        return []
    row = await assessment_of(db, review.id)
    need = await applicability(db, review.subject_card_id) if review.subject_card_id else None
    if need is None:
        return ["applicability_undetermined"]
    if row is None:
        return [] if need.decision == NOT_REQUIRED else ["assessment_required"]
    return [] if row.status == "reviewed" else ["assessment_not_reviewed"]


async def assessments_of(
    db: AsyncSession, card_id: uuid.UUID, decision: ArbReview | None
) -> list[ArchitectureAssessment]:
    """The project assessments that say something today: not superseded, and not
    decided with a review other than the one that applies."""
    rows = await db.execute(
        select(ArchitectureAssessment)
        .where(
            ArchitectureAssessment.kind == store.ALIGNMENT,
            ArchitectureAssessment.subject_card_id == card_id,
            ArchitectureAssessment.status != "superseded",
        )
        .order_by(ArchitectureAssessment.as_of)
    )
    return [a for a in rows.scalars().all() if applies(a, decision)]


def applies(row: ArchitectureAssessment, decision: ArbReview | None) -> bool:
    if row.arb_review_id is None or row.status not in arb_status.DECIDED_STATUSES:
        return True
    return decision is not None and decision.id == row.arb_review_id


def warnings(
    *,
    need: str,
    gate: str,
    decision: ArbReview | None,
    assessments: Sequence[ArchitectureAssessment] | None,
    condition_overdue: bool,
) -> list[str]:
    """What somebody should look at. A warning changes no figure and refuses nothing.

    ``need`` is the state of :func:`ea_applicability.classify`; ``assessments`` are the
    project assessments not superseded, ``None`` when the reader may not see them."""
    out = []
    approved = decision is not None and decision.status in arb_status.APPROVED_STATUSES
    if need == ea_applicability.EXEMPT and decision is not None:
        out.append("exempt_decided")
    if gate in ("bypassed", "went_ahead_rejected", "review_overdue"):
        out.append("started_without_approval")
    if assessments is not None and need != ea_applicability.EXEMPT:
        reviewed = [a for a in assessments if a.reviewed_at is not None]
        if approved and not reviewed:
            out.append("decided_without_assessment")
        elif (
            not approved
            and need in (ea_applicability.GOVERNED, ea_applicability.UNGOVERNED)
            and not assessments
        ):
            out.append("required_without_assessment")
        settled = [a.status for a in assessments if a.status in arb_status.DECIDED_STATUSES]
        if decision is not None and settled and decision.status not in settled:
            out.append("outcomes_differ")
    if condition_overdue:
        out.append("condition_overdue")
    return out
