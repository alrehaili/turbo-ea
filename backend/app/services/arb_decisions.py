"""The one writer of Architecture Review Board decisions (WP-1 to WP-3).

``scheduled`` / ``deferred`` → ``approved`` | ``rejected``, decided here by the
person who may decide; or → ``recorded``, a documented decision of the committee
that a second person confirms before it counts.

A decided review never changes again. What happens afterwards is another record:

* a new review **replaces** it, and says whether the earlier approval stays valid;
* a **correction** replaces a record entered with a mistake, which then never counted;
* it is **voided** when it should never have been entered.

These add their marks to the earlier row and touch nothing it says. The decision
makers, the person who records a decision and the person who confirms it are kept
apart. Routes gate and serialise; the rules are here. Helpers flush at most and
never commit.

[FORK]
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.arb_review import (
    NO_LONGER_VALID,
    ORIGIN_DECIDED,
    ORIGIN_RECORDED,
    REMAINS_VALID,
    SUPERSEDE_CORRECTION,
    SUPERSEDE_REPLACEMENT,
    ArbReview,
)
from app.models.architecture_assessment import ArchitectureAssessment
from app.models.decision_implementation import BASIS_RECORDED, BASIS_WITH_DECISION, DECISION_ARB
from app.models.governance_transition import INSTRUMENT_ARB
from app.models.user import User
from app.services import (
    arb_conditions,
    arb_status,
    decision_implementation,
    project_governance,
    risk_governance,
)
from app.services import architecture_assessments as store
from app.services.arb_conditions import NewCondition
from app.services.event_bus import event_bus
from app.services.governance_transitions import (
    DELETED,
    LifecycleError,
    record_transition,
    set_arb_status,
    validate_delay,
)

#: States in which a review may still be edited, decided, recorded or deleted.
OPEN_STATUSES = ("scheduled", "deferred")
EDITABLE_FIELDS = ("title", "subject_card_id", "summary", "decision_notes")
BOARD_FIELDS = ("committee", "meeting_date", "participants", "minutes_reference")


@dataclass
class Decision:
    """What the board decided, however it reaches the platform."""

    outcome: str
    reason: str | None = None
    #: Whether an earlier approval stays valid; required when there is one.
    earlier_approval: str | None = None
    #: Whether the decision needs implementing, and until when (D-41, Part 06).
    disposition: str | None = None
    rationale: str | None = None
    due_date: date | None = None
    committee: str | None = None
    meeting_date: date | None = None
    participants: str | None = None
    minutes_reference: str | None = None
    #: As :func:`decision_implementation.resolve_evidence` accepted it.
    evidence: list[dict] = field(default_factory=list)
    conditions: list[NewCondition] = field(default_factory=list)


@dataclass(frozen=True)
class _Checked:
    """A decision that met every rule, with the records it touches."""

    earlier: ArbReview | None
    earlier_approval: str | None
    project: project_governance.ProjectCheck


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _text(value: str | None) -> str | None:
    return (value or "").strip() or None


async def locked(db: AsyncSession, review_id: uuid.UUID) -> ArbReview | None:
    """The review, held until the step ends: two people cannot decide it at once."""
    rows = await db.execute(
        select(ArbReview)
        .where(ArbReview.id == review_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return rows.scalar_one_or_none()


def require_open(review: ArbReview) -> None:
    if arb_status.is_decided(review):
        raise LifecycleError(
            409,
            "review_decided",
            "This review is decided and can no longer be changed. Raise a new review to replace it",
        )
    if review.status not in OPEN_STATUSES:
        raise LifecycleError(
            409, "awaiting_confirmation", "A recorded decision is waiting for its confirmation"
        )


async def _publish(db: AsyncSession, review: ArbReview, event: str, user: User, **data: Any):
    await event_bus.publish(
        f"arb_review.{event}",
        {"arb_review_id": str(review.id), "title": review.title, **data},
        db=db,
        card_id=review.subject_card_id,
        user_id=user.id,
    )


# ── Before the decision ──────────────────────────────────────────────────


async def raise_review(
    db: AsyncSession,
    user: User,
    *,
    title: str,
    summary: str | None = None,
    subject_card_id: uuid.UUID | None = None,
    supersedes: ArbReview | None = None,
    supersede_kind: str | None = None,
    assessment: ArchitectureAssessment | None = None,
) -> ArbReview:
    """Open a review, optionally about an earlier decision of the same subject
    or for the assessment of a project."""
    if assessment is not None and subject_card_id is None:
        subject_card_id = assessment.subject_card_id
    if supersedes is not None:
        if not arb_status.in_force(supersedes):
            raise LifecycleError(
                409, "earlier_not_in_force", "Only a decision in force can be replaced or corrected"
            )
        if subject_card_id not in (None, supersedes.subject_card_id):
            raise LifecycleError(
                422,
                "subject_differs",
                "The new review is about the same subject as the earlier one",
            )
        subject_card_id = supersedes.subject_card_id
        waiting = await db.execute(
            select(ArbReview.id).where(
                ArbReview.supersedes_id == supersedes.id,
                ArbReview.status.in_(arb_status.IN_PROGRESS_STATUSES),
            )
        )
        if waiting.first() is not None:
            raise LifecycleError(
                409, "replacement_exists", "Another open review already names this decision"
            )
    elif supersede_kind is not None:
        raise LifecycleError(422, "earlier_required", "Name the decision that is replaced")
    review = ArbReview(
        title=title,
        summary=summary,
        subject_card_id=subject_card_id,
        status="scheduled",
        created_by=user.id,
        supersedes_id=supersedes.id if supersedes else None,
        supersede_kind=(supersede_kind or SUPERSEDE_REPLACEMENT) if supersedes else None,
    )
    db.add(review)
    await db.flush()
    record_transition(db, INSTRUMENT_ARB, review.id, None, review.status, user.id)
    if assessment is not None:
        await project_governance.link(db, review, assessment)
    return review


async def link_assessment(
    db: AsyncSession, review: ArbReview, assessment: ArchitectureAssessment | None, user: User
) -> None:
    require_open(review)
    await project_governance.link(db, review, assessment)
    await _publish(
        db,
        review,
        "assessment_linked" if assessment else "assessment_unlinked",
        user,
        **({"assessment_id": str(assessment.id)} if assessment else {}),
    )


async def edit(db: AsyncSession, review: ArbReview, values: dict[str, Any], user: User) -> None:
    """Change an open review; what it said before is kept in the event log."""
    changes: dict[str, dict[str, Any]] = {}
    for key in EDITABLE_FIELDS:
        if key in values and values[key] != getattr(review, key):
            old, new = getattr(review, key), values[key]
            if isinstance(old, uuid.UUID) or isinstance(new, uuid.UUID):
                old, new = (str(v) if v else None for v in (old, new))
            changes[key] = {"old": old, "new": new}
    if not changes:
        return
    require_open(review)
    if "title" in changes and _text(values["title"]) is None:
        raise LifecycleError(422, "title_required", "A review needs a title")
    if "subject_card_id" in changes:
        await _check_subject_change(db, review)
    for key in changes:
        setattr(review, key, values[key])
    await _publish(db, review, "updated", user, changes=changes)


async def _check_subject_change(db: AsyncSession, review: ArbReview) -> None:
    if review.supersedes_id is not None:
        raise LifecycleError(
            409, "subject_differs", "This review is about an earlier decision of the same subject"
        )
    if await project_governance.assessment_of(db, review.id) is not None:
        raise LifecycleError(
            409, "assessment_linked", "Remove the assessment first; it is about this project"
        )


async def defer(
    db: AsyncSession,
    review: ArbReview,
    user: User,
    *,
    reason: str | None,
    attribution: str | None = None,
    return_assessment: bool = False,
) -> None:
    """Put the review off. Never a decision (D-35); the reason stays in the history.
    The assessment may go back to its preparer with the same reason."""
    require_open(review)
    if review.status == "deferred":
        raise LifecycleError(409, "already_deferred", "This review is deferred already")
    if attribution is not None:
        attribution, reason = validate_delay(attribution, reason)
    reason = _text(reason)
    if reason is None:
        raise LifecycleError(422, "reason_required", "Say why the review is deferred")
    if return_assessment:
        row = await project_governance.assessment_of(db, review.id, lock=True)
        if row is None:
            raise LifecycleError(409, "assessment_required", "No assessment is linked")
        store.return_by_board(db, row, reason, user)
    set_arb_status(db, review, "deferred", user.id, reason=reason, delay_attribution=attribution)
    await _publish(db, review, "deferred", user)


async def reschedule(db: AsyncSession, review: ArbReview, user: User) -> None:
    require_open(review)
    set_arb_status(db, review, "scheduled", user.id)


async def delete(db: AsyncSession, review: ArbReview, user: User) -> None:
    """Remove a review nobody has decided. Its history keeps that it existed."""
    require_open(review)
    record_transition(db, INSTRUMENT_ARB, review.id, review.status, DELETED, user.id)
    await decision_implementation.delete_decision_records(db, DECISION_ARB, review.id)
    await risk_governance.remove_record_links(db, "arb", review.id, user.id)
    await _publish(db, review, "deleted", user)
    await db.delete(review)


# ── The decision ─────────────────────────────────────────────────────────


async def earlier_of(db: AsyncSession, review: ArbReview) -> ArbReview | None:
    return await locked(db, review.supersedes_id) if review.supersedes_id else None


def _check_earlier(
    review: ArbReview, earlier: ArbReview | None, given: str | None, day: date
) -> str | None:
    """What becomes of the earlier decision. An approval is never assumed to
    stay or to end: the decision has to say so."""
    if earlier is None:
        if given is not None:
            raise LifecycleError(422, "earlier_required", "There is no earlier decision named")
        return None
    if not arb_status.in_force(earlier):
        raise LifecycleError(
            409, "earlier_not_in_force", "The earlier decision is no longer in force"
        )
    if review.supersede_kind == SUPERSEDE_CORRECTION:
        if given == REMAINS_VALID:
            raise LifecycleError(
                422, "correction_replaces", "A corrected decision does not remain valid"
            )
        return NO_LONGER_VALID
    before = arb_status.decision_day(earlier)
    if before is not None and day < before:
        raise LifecycleError(
            422, "before_earlier", "The decision cannot be older than the one it replaces"
        )
    if earlier.status not in arb_status.APPROVED_STATUSES:
        return NO_LONGER_VALID
    if given not in (REMAINS_VALID, NO_LONGER_VALID):
        raise LifecycleError(
            422,
            "earlier_approval_required",
            "Say whether the earlier approval remains valid or is no longer valid",
        )
    return given


async def _check(
    db: AsyncSession,
    review: ArbReview,
    decision: Decision,
    deciders: set[uuid.UUID],
    day: date,
    *,
    recorded: bool,
) -> _Checked:
    """Every rule of a decision, whoever enters it."""
    if decision.outcome not in arb_status.DECIDED_STATUSES:
        raise LifecycleError(422, "invalid_outcome", f"Unknown outcome: {decision.outcome!r}")
    if _text(decision.reason) is None:
        raise LifecycleError(422, "reason_required", "Give the reason for the decision")
    # Whoever raised the review does not decide it, administrators included (FR-03).
    if review.created_by is not None and review.created_by in deciders:
        raise LifecycleError(
            403, "self_approval", "The person who raised a review cannot decide it"
        )
    approving = decision.outcome in arb_status.APPROVED_STATUSES
    if not approving and (decision.disposition or decision.rationale):
        raise LifecycleError(
            422,
            "disposition_only_on_approval",
            "An implementation disposition is recorded with the approval",
        )
    if not approving and decision.due_date is not None:
        raise LifecycleError(
            422,
            "due_date_only_on_approval",
            "An implementation deadline is approved with the decision",
        )
    if decision.disposition == "not_required":
        if decision.due_date is not None:
            raise LifecycleError(
                422,
                "due_date_without_implementation",
                "A decision that needs no implementation has no deadline",
            )
        decision_implementation.require_disposition_reason(decision.rationale)
    if decision.outcome != "conditional" and decision.conditions:
        raise LifecycleError(
            422, "conditions_only_conditional", "Conditions belong to an approval with conditions"
        )
    earlier = await earlier_of(db, review)
    if earlier is None and await project_governance.is_connected(db, review, day):
        # The board may not have noticed that the project is approved already.
        found = await project_governance.approval_before(db, review, day)
        if found is not None:
            review.supersedes_id, review.supersede_kind = found.id, SUPERSEDE_REPLACEMENT
            earlier = await locked(db, found.id)
    return _Checked(
        earlier=earlier,
        earlier_approval=_check_earlier(review, earlier, decision.earlier_approval, day),
        project=await project_governance.check(
            db, review, earlier, decision.outcome, deciders, day, recorded=recorded
        ),
    )


def _set_board_details(review: ArbReview, decision: Decision) -> None:
    for key in BOARD_FIELDS:
        value = getattr(decision, key)
        setattr(review, key, _text(value) if isinstance(value, str) else value)
    review.decision_evidence = list(decision.evidence)


async def _apply(
    db: AsyncSession,
    review: ArbReview,
    decision: Decision,
    checked: _Checked,
    day: date,
    user: User,
    *,
    recorded: bool,
) -> None:
    """Write the checked decision and everything that follows from it."""
    set_arb_status(db, review, decision.outcome, user.id)
    review.origin = ORIGIN_RECORDED if recorded else ORIGIN_DECIDED
    review.decided_on = day
    review.decision_notes = _text(decision.reason)
    review.earlier_approval = checked.earlier_approval
    if recorded:
        # The person who enters a decision did not take it.
        review.reviewer_id = None
    await project_governance.apply(db, review, checked.project, user, recorded=recorded)
    earlier = checked.earlier
    if earlier is not None and checked.earlier_approval == NO_LONGER_VALID:
        earlier.replaced_on = day
        earlier.replaced_kind = review.supersede_kind
        await project_governance.follow(db, earlier, user, in_force=False, reason="replaced")
        await arb_conditions.stop(db, earlier, user)
    if decision.outcome in arb_status.APPROVED_STATUSES:
        await _plan_implementation(db, review, decision, user, recorded=recorded)
        await arb_conditions.start(db, review, user)
    await _publish(
        db, review, "decided", user, outcome=decision.outcome, decided_on=day.isoformat()
    )
    await db.flush()


async def _plan_implementation(
    db: AsyncSession, review: ArbReview, decision: Decision, user: User, *, recorded: bool
) -> None:
    if decision.disposition == "not_required":
        await decision_implementation.set_disposition(
            db, DECISION_ARB, review, "not_required", decision.rationale, user.id
        )
    elif decision.due_date is not None:
        await decision_implementation.approve_with_due_date(
            db,
            DECISION_ARB,
            review.id,
            decision.due_date,
            user.id,
            basis=BASIS_RECORDED if recorded else BASIS_WITH_DECISION,
        )
    else:
        # Approved without a plan: an explicit, tracked planning obligation.
        await decision_implementation.ensure_required_disposition(
            db, DECISION_ARB, review.id, user.id
        )


async def decide(db: AsyncSession, review: ArbReview, decision: Decision, user: User) -> None:
    """The decision of the person who may decide, taken in the platform today."""
    require_open(review)
    today = date.today()
    checked = await _check(db, review, decision, {user.id}, today, recorded=False)
    _set_board_details(review, decision)
    review.decision_makers = [{"user_id": str(user.id), "name": user.display_name}]
    if decision.outcome == "conditional":
        await arb_conditions.add(db, review, decision.conditions, today)
    await _apply(db, review, decision, checked, today, user, recorded=False)


# ── A decision taken outside the platform ────────────────────────────────


async def _decision_makers(db: AsyncSession, given: list[dict]) -> list[dict]:
    """Who decided: users of the platform, or somebody named without an account."""
    out: list[dict[str, str | None]] = []
    entry: dict[str, str | None]
    for person in given:
        user_id, name = person.get("user_id"), _text(person.get("name"))
        if user_id is not None:
            user = await db.get(User, uuid.UUID(str(user_id)))
            if user is None:
                raise LifecycleError(422, "unknown_person", "A decision maker is not a known user")
            entry = {"user_id": str(user.id), "name": user.display_name}
        elif name is not None:
            entry = {"user_id": None, "name": name}
        else:
            continue
        if entry not in out:
            out.append(entry)
    if not out:
        raise LifecycleError(422, "decision_makers_required", "Name who took the decision")
    return out


def maker_ids(review_or_makers: ArbReview | list[dict]) -> set[uuid.UUID]:
    makers = (
        review_or_makers.decision_makers
        if isinstance(review_or_makers, ArbReview)
        else review_or_makers
    )
    return {uuid.UUID(p["user_id"]) for p in makers or [] if p.get("user_id")}


def _check_recorded(decision: Decision, day: date | None) -> date:
    if day is None:
        raise LifecycleError(422, "decision_date_required", "Give the date of the decision")
    if day > date.today() or (decision.meeting_date and decision.meeting_date > date.today()):
        raise LifecycleError(422, "future_date", "The decision date cannot be in the future")
    if not decision.evidence:
        raise LifecycleError(
            422,
            "decision_evidence_required",
            "Cite the minutes or another document that shows the decision",
        )
    return day


async def record(
    db: AsyncSession,
    review: ArbReview,
    decision: Decision,
    decided_on: date | None,
    makers: list[dict],
    user: User,
) -> None:
    """Enter a documented decision. It waits for a second person and counts
    nowhere until then."""
    require_open(review)
    day = _check_recorded(decision, decided_on)
    people = await _decision_makers(db, makers)
    checked = await _check(db, review, decision, maker_ids(people), day, recorded=True)
    if decision.outcome == "conditional":
        await arb_conditions.add(db, review, decision.conditions, day)
    _set_board_details(review, decision)
    review.decision_makers = people
    review.decided_on = day
    review.origin = ORIGIN_RECORDED
    review.recorded_by = user.id
    review.recorded_at = _now()
    review.proposed = {
        "outcome": decision.outcome,
        "reason": _text(decision.reason),
        "earlier_approval": checked.earlier_approval,
        "disposition": decision.disposition,
        "rationale": _text(decision.rationale),
        "due_date": decision.due_date.isoformat() if decision.due_date else None,
    }
    set_arb_status(db, review, "recorded", user.id)
    await _publish(db, review, "recorded", user, outcome=decision.outcome)


def _proposed(review: ArbReview) -> Decision:
    held = review.proposed or {}
    due = held.get("due_date")
    return Decision(
        outcome=held.get("outcome") or "",
        reason=held.get("reason"),
        earlier_approval=held.get("earlier_approval"),
        disposition=held.get("disposition"),
        rationale=held.get("rationale"),
        due_date=date.fromisoformat(due) if due else None,
        evidence=list(review.decision_evidence or []),
        **{key: getattr(review, key) for key in BOARD_FIELDS},
    )


def _require_recorded(review: ArbReview, user: User) -> date:
    if review.status != "recorded" or review.decided_on is None:
        raise LifecycleError(409, "not_recorded", "There is no recorded decision to confirm")
    if review.recorded_by == user.id:
        raise LifecycleError(
            403, "self_confirmation", "Somebody other than the recorder confirms the decision"
        )
    return review.decided_on


async def confirm(db: AsyncSession, review: ArbReview, user: User) -> None:
    """A second person confirms the recorded decision; it counts from now on,
    with the date on which it was taken. Every rule is checked again."""
    day = _require_recorded(review, user)
    decision = _proposed(review)
    checked = await _check(db, review, decision, maker_ids(review), day, recorded=True)
    review.confirmed_by = user.id
    review.confirmed_at = _now()
    review.proposed = None
    await _apply(db, review, decision, checked, day, user, recorded=True)


async def return_record(
    db: AsyncSession, review: ArbReview, reason: str | None, user: User
) -> None:
    """The record is not confirmed; the review is open again."""
    _require_recorded(review, user)
    reason = _text(reason)
    if reason is None:
        raise LifecycleError(422, "reason_required", "Say why the record is returned")
    record_transition(
        db, INSTRUMENT_ARB, review.id, review.status, "scheduled", user.id, reason=reason
    )
    review.status = "scheduled"
    await arb_conditions.discard(db, review)
    review.origin = review.decided_on = review.proposed = None
    review.recorded_by = review.recorded_at = None
    review.decision_makers = []
    review.decision_evidence = []
    await _publish(db, review, "returned", user)


# ── After the decision ───────────────────────────────────────────────────


def people_of(review: ArbReview) -> set[uuid.UUID]:
    """Everybody who took, entered or confirmed the decision."""
    named = {review.reviewer_id, review.recorded_by, review.confirmed_by} - {None}
    return maker_ids(review) | named  # type: ignore[return-value]


async def _revive_earlier(db: AsyncSession, review: ArbReview, user: User) -> None:
    """The decision this one had replaced is in force again."""
    if review.earlier_approval != NO_LONGER_VALID or review.replaced_on is not None:
        return
    earlier = await earlier_of(db, review)
    if earlier is None:
        return
    if review.supersede_kind == SUPERSEDE_CORRECTION:
        # The correction had taken over the assessment.
        row = await project_governance.assessment_of(db, review.id, lock=True)
        if row is not None:
            row.arb_review_id = earlier.id
            await db.flush()
    earlier.replaced_on = None
    earlier.replaced_kind = None
    await project_governance.follow(db, earlier, user, in_force=True, reason="in_force_again")
    if arb_status.approval_in_force(earlier):
        await arb_conditions.start(db, earlier, user)


async def void(db: AsyncSession, review: ArbReview, reason: str | None, user: User) -> None:
    """The decision should never have been entered. It stays readable and counts
    nowhere; a decision it had replaced is in force again."""
    if not arb_status.is_decided(review):
        raise LifecycleError(409, "not_decided", "Only a decision can be voided")
    if review.voided_at is not None:
        raise LifecycleError(409, "already_voided", "This decision is already voided")
    if user.id in people_of(review):
        raise LifecycleError(
            403,
            "not_independent",
            "A decision is voided by somebody who did not take, record or confirm it",
        )
    reason = _text(reason)
    if reason is None:
        raise LifecycleError(422, "reason_required", "Say why the decision is voided")
    review.voided_at = _now()
    review.voided_by = user.id
    review.void_reason = reason
    await _revive_earlier(db, review, user)
    await project_governance.follow(db, review, user, in_force=False, reason="voided")
    await arb_conditions.stop(db, review, user)
    record_transition(
        db, INSTRUMENT_ARB, review.id, review.status, "voided", user.id, reason=reason
    )
    await _publish(db, review, "voided", user)
