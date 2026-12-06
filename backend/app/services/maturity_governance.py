"""Maturity assessment lifecycle and coverage rules (fix plan Part 04).

The routes in ``api/v1/maturity.py`` gate and serialise; the rules live here as
plain functions so they can be tested without a request:

* **Status moves** are ``draft -> submitted -> approved``. A submitted
  assessment may be returned to ``draft``; an approved one may only be
  **re-opened** to ``draft`` with a written reason, which revokes the approval.
  Every other move — straight from draft to approved, approved back to
  submitted — is refused. Each move is recorded in ``governance_transitions``
  (instrument ``maturity``), so an approval that was later re-opened stays
  reconstructable: who approved, when, who re-opened it and why.
* **Content is locked outside draft.** Scores, title, date and notes change
  only while the assessment is a draft, so what an approver signed is what
  stays on record.
* **Independence**: whoever created the assessment may not approve it, the
  convention the ARB, deliverable and exception approvals already follow (FR-03).
* **Coverage**: a level of 0 means *not yet assessed* — the scale is the fixed
  1–5 CMMI/Qiyas scale, which has no level 0 — so a 0 is never averaged in as
  a score. An assessment can only be approved once every dimension on it has
  a level; a submitted but partial assessment carries its coverage next to its
  score so the number is never read as a full result.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.governance_transition import INSTRUMENT_MATURITY
from app.models.maturity import MaturityAssessment, MaturityDimensionScore
from app.services import governance_transitions

DRAFT = "draft"
SUBMITTED = "submitted"
APPROVED = "approved"

#: Allowed moves: (from, to).
ALLOWED_MOVES: frozenset[tuple[str, str]] = frozenset(
    {
        (DRAFT, SUBMITTED),
        (SUBMITTED, APPROVED),
        (SUBMITTED, DRAFT),
        (APPROVED, DRAFT),
    }
)

#: Shortest accepted re-open reason, so "x" is not a reason.
MIN_REOPEN_REASON = 10


class MaturityLifecycleError(Exception):
    """A move or edit the assessment's state or the actor does not allow."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


@dataclass(frozen=True)
class Coverage:
    """How much of an assessment has been scored."""

    assessed: int
    total: int
    assessed_weight: int
    total_weight: int

    @property
    def complete(self) -> bool:
        return self.total > 0 and self.assessed == self.total

    def as_dict(self) -> dict:
        return {
            "assessed": self.assessed,
            "total": self.total,
            "assessed_weight": self.assessed_weight,
            "total_weight": self.total_weight,
            "complete": self.complete,
        }


def is_assessed(score: MaturityDimensionScore) -> bool:
    """A dimension counts as assessed once it has a level on the 1–5 scale."""
    return bool(score.level) and score.level > 0


def coverage(scores: Iterable[MaturityDimensionScore]) -> Coverage:
    rows = list(scores)
    assessed = [s for s in rows if is_assessed(s)]
    return Coverage(
        assessed=len(assessed),
        total=len(rows),
        assessed_weight=sum(max(1, s.weight or 1) for s in assessed),
        total_weight=sum(max(1, s.weight or 1) for s in rows),
    )


def require_editable(assessment: MaturityAssessment) -> None:
    """Content may change only while the assessment is a draft."""
    if assessment.status != DRAFT:
        raise MaturityLifecycleError(
            409,
            "assessment_locked",
            "Only a draft assessment can be edited. Return or re-open it to draft first.",
        )


def check_move(
    assessment: MaturityAssessment,
    to_status: str,
    actor_id: uuid.UUID,
    *,
    can_approve: bool,
    scores: Iterable[MaturityDimensionScore],
    reason: str | None,
) -> str | None:
    """Validate a status move; return the cleaned reason to record.

    Raises :class:`MaturityLifecycleError` for a move that is not allowed.
    """
    from_status = assessment.status
    if (from_status, to_status) not in ALLOWED_MOVES:
        raise MaturityLifecycleError(
            409,
            "invalid_transition",
            f"An assessment cannot move from {from_status} to {to_status}.",
        )
    cleaned = (reason or "").strip() or None
    if to_status == APPROVED:
        if not can_approve:
            raise MaturityLifecycleError(
                403, "approval_forbidden", "Approving an assessment requires governance approval"
            )
        if assessment.created_by is not None and assessment.created_by == actor_id:
            raise MaturityLifecycleError(
                403, "self_approval", "The creator of an assessment cannot approve it"
            )
        cov = coverage(scores)
        if not cov.complete:
            raise MaturityLifecycleError(
                409,
                "incomplete_assessment",
                f"{cov.total - cov.assessed} of {cov.total} dimensions have no level yet; "
                "every dimension must be assessed before approval.",
            )
    if from_status == APPROVED:
        if cleaned is None or len(cleaned) < MIN_REOPEN_REASON:
            raise MaturityLifecycleError(
                422,
                "reopen_reason_required",
                f"Re-opening an approved assessment needs a reason of at least "
                f"{MIN_REOPEN_REASON} characters.",
            )
    return cleaned


def apply_move(
    db: AsyncSession,
    assessment: MaturityAssessment,
    to_status: str,
    actor_id: uuid.UUID,
    *,
    reason: str | None,
    overall_score: float | None,
) -> None:
    """Change the status, stamp or revoke the approval, record the transition.

    The caller has validated the move with :func:`check_move`; this never
    commits (the route owns the session).
    """
    from_status = assessment.status
    if to_status == APPROVED:
        assessment.approved_by = actor_id
        assessment.approved_at = datetime.now(timezone.utc)
    else:
        assessment.approved_by = None
        assessment.approved_at = None
    if to_status in (SUBMITTED, APPROVED):
        assessment.overall_score = overall_score
    assessment.status = to_status
    governance_transitions.record_transition(
        db,
        INSTRUMENT_MATURITY,
        assessment.id,
        from_status,
        to_status,
        actor_id,
        reason=reason,
    )


def may_delete(assessment: MaturityAssessment) -> bool:
    """An approved assessment is a record: re-open it before deleting it."""
    return assessment.status != APPROVED
