"""Assessment and gap records of the GovOrg metamodel (WP3.2, FC05-04 / 05 / 10).

An assessment, a gap and its evidence are **records**, never inventory cards.

* :class:`CapabilityAssessment` — the current level or coverage of one Business
  Capability, confirmed by its owner, with an optional target that somebody
  else approves.
* :class:`ArchitectureGap` — opened only from a confirmed current state and an
  approved target. It keeps the figures it was opened with. Projects are linked
  to it; none of them can close it.
* :class:`ArchitectureAssessment` / :class:`ArchitectureAssessmentItem` — the
  shared store of assessment results (standards, project alignment).

The rules live in ``services/capability_gaps.py`` and
``services/architecture_assessments.py``; every status change also writes a row
of ``governance_transitions``.

[FORK]
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    column,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin

#: FC05 criterion results, used for functional coverage.
COVERAGE_RESULTS = ("met", "partially_met", "not_met", "not_assessed", "not_applicable")
#: The result words every architecture assessment shares.
ASSESSMENT_RESULTS = (
    "compliant",
    "non_compliant",
    "approved_exception",
    "not_assessed",
    "not_applicable",
)
CAPABILITY_STATUSES = ("draft", "submitted", "reviewed", "confirmed", "superseded")
TARGET_REVISION_STATUSES = ("proposed", "approved", "rejected")
GAP_BASES = ("maturity", "coverage")
GAP_STATUSES = ("open", "closure_submitted", "closed", "withdrawn")
ASSESSMENT_KINDS = (
    "standards",
    "project_alignment",
    "dga_evidence",
    "application_overlap",
    "open_source",
    "security_alignment",
    "ai_readiness",
)
#: What an overlap assessment recommends for the two applications.
RECOMMENDATIONS = ("reuse", "integrate", "consolidate", "retain")
ASSESSMENT_STATUSES = (
    "draft",
    "submitted",
    "reviewed",
    "approved",
    "conditional",
    "rejected",
    "superseded",
)


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def _card_fk(*, nullable: bool = False) -> Mapped[uuid.UUID]:
    return mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id", ondelete="CASCADE"), nullable=nullable
    )


def _user_fk() -> Mapped[uuid.UUID | None]:
    return mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


def _signatures() -> Mapped[list]:
    """Who did each step, append-only: ``[{step, user_id, name, at, for_name?}]``.
    The name is a copy, so the record still says who assessed, reviewed and
    approved after an account is deleted."""
    return mapped_column(JSONB, nullable=False, default=list, server_default="[]")


class CapabilityAssessment(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "capability_assessments"

    card_id: Mapped[uuid.UUID] = _card_fk()
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    assessed_on: Mapped[date] = mapped_column(Date, nullable=False)
    scope: Mapped[str] = mapped_column(Text, nullable=False)
    #: The metamodel version whose scale and rules were applied.
    rule_version: Mapped[str] = mapped_column(String(60), nullable=False)
    #: 1-5. NULL is Not assessed: never zero, never inferred.
    current_level: Mapped[int | None] = mapped_column(Integer)
    current_coverage: Mapped[str] = mapped_column(String(16), nullable=False)
    evidence: Mapped[str | None] = mapped_column(Text)
    # What the capability had when its owner confirmed it.
    process_count: Mapped[int | None] = mapped_column(Integer)
    application_count: Mapped[int | None] = mapped_column(Integer)
    # The target is approved apart from the current state, by somebody else.
    target_level: Mapped[int | None] = mapped_column(Integer)
    target_criteria: Mapped[str | None] = mapped_column(Text)
    #: The approved architecture revision, scenario or decision it comes from.
    target_source: Mapped[str | None] = mapped_column(String(300))
    target_proposed_by: Mapped[uuid.UUID | None] = _user_fk()
    target_approved_by: Mapped[uuid.UUID | None] = _user_fk()
    target_approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID | None] = _user_fk()
    submitted_by: Mapped[uuid.UUID | None] = _user_fk()
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by: Mapped[uuid.UUID | None] = _user_fk()
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(Text)
    confirmed_by: Mapped[uuid.UUID | None] = _user_fk()
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    #: The accountable owner, when a delegate confirmed for them.
    confirmed_for: Mapped[uuid.UUID | None] = _user_fk()
    signatures: Mapped[list] = _signatures()

    __table_args__ = (
        CheckConstraint(_in("status", CAPABILITY_STATUSES), name="ck_capability_assessment_status"),
        CheckConstraint(
            _in("current_coverage", COVERAGE_RESULTS), name="ck_capability_assessment_coverage"
        ),
        CheckConstraint(
            "current_level BETWEEN 1 AND 5", name="ck_capability_assessment_current_level"
        ),
        CheckConstraint(
            "target_level BETWEEN 1 AND 5", name="ck_capability_assessment_target_level"
        ),
        Index("ix_capability_assessments_card", "card_id", "assessed_on"),
        # One confirmed current state and one assessment in progress per capability.
        Index(
            "uq_capability_assessments_confirmed",
            "card_id",
            unique=True,
            postgresql_where=column("status") == "confirmed",
        ),
        Index(
            "uq_capability_assessments_open",
            "card_id",
            unique=True,
            postgresql_where=column("status").in_(("draft", "submitted", "reviewed")),
        ),
    )


class ArchitectureGap(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "architecture_gaps"

    reference: Mapped[str] = mapped_column(String(20), nullable=False, unique=True)
    card_id: Mapped[uuid.UUID] = _card_fk()
    basis: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="open")
    #: The confirmed assessment it was opened from.
    assessment_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("capability_assessments.id", ondelete="CASCADE"),
        nullable=False,
    )
    # The original baseline, target and criteria. They never change: a revised
    # target is an ``ArchitectureGapTarget``, progress a later assessment.
    current_level: Mapped[int | None] = mapped_column(Integer)
    target_level: Mapped[int | None] = mapped_column(Integer)
    current_coverage: Mapped[str] = mapped_column(String(16), nullable=False)
    acceptance_criteria: Mapped[str | None] = mapped_column(Text)
    finding: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[uuid.UUID | None] = _user_fk()
    # Closure: a later confirmed assessment plus evidence, then an independent approval.
    closure_assessment_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("capability_assessments.id", ondelete="SET NULL")
    )
    closure_evidence: Mapped[str | None] = mapped_column(Text)
    submitted_by: Mapped[uuid.UUID | None] = _user_fk()
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_by: Mapped[uuid.UUID | None] = _user_fk()
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    signatures: Mapped[list] = _signatures()

    __table_args__ = (
        CheckConstraint(_in("basis", GAP_BASES), name="ck_architecture_gaps_basis"),
        CheckConstraint(_in("status", GAP_STATUSES), name="ck_architecture_gaps_status"),
        Index("ix_architecture_gaps_card", "card_id"),
        Index("ix_architecture_gaps_status", "status"),
        # One live gap per capability and basis.
        Index(
            "uq_architecture_gaps_live",
            "card_id",
            "basis",
            unique=True,
            postgresql_where=column("status").in_(("open", "closure_submitted")),
        ),
    )


class ArchitectureGapTarget(UUIDMixin, TimestampMixin, Base):
    """A revision of a gap's approved target, kept whatever was decided.

    The newest approved revision is the target in force; with none, the target
    the gap was opened with is."""

    __tablename__ = "architecture_gap_targets"

    gap_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("architecture_gaps.id", ondelete="CASCADE"), nullable=False
    )
    #: 2 and up: revision 1 is the target on the gap itself.
    revision: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="proposed")
    target_level: Mapped[int | None] = mapped_column(Integer)
    acceptance_criteria: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(300), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    proposed_by: Mapped[uuid.UUID | None] = _user_fk()
    proposed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    decided_by: Mapped[uuid.UUID | None] = _user_fk()
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_note: Mapped[str | None] = mapped_column(Text)
    signatures: Mapped[list] = _signatures()

    __table_args__ = (
        UniqueConstraint("gap_id", "revision", name="uq_architecture_gap_targets"),
        CheckConstraint(
            _in("status", TARGET_REVISION_STATUSES), name="ck_architecture_gap_targets_status"
        ),
        CheckConstraint("target_level BETWEEN 1 AND 5", name="ck_architecture_gap_targets_level"),
        Index(
            "uq_architecture_gap_targets_open",
            "gap_id",
            unique=True,
            postgresql_where=column("status") == "proposed",
        ),
    )


class AssessmentDelegation(UUIDMixin, TimestampMixin, Base):
    """The owner of a capability lets somebody confirm its assessments for a
    limited time. The owner stays accountable; the delegation ends with the
    date, a revocation, or the owner losing the role."""

    __tablename__ = "assessment_delegations"

    card_id: Mapped[uuid.UUID] = _card_fk()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    delegate_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    valid_until: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint("owner_id <> delegate_id", name="ck_assessment_delegations_other"),
        Index("ix_assessment_delegations_card", "card_id"),
    )


class ArchitectureGapProject(UUIDMixin, TimestampMixin, Base):
    """A project expected to close the gap. It never changes the gap's status."""

    __tablename__ = "architecture_gap_projects"

    gap_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("architecture_gaps.id", ondelete="CASCADE"), nullable=False
    )
    project_id: Mapped[uuid.UUID] = _card_fk()
    note: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[uuid.UUID | None] = _user_fk()

    __table_args__ = (
        UniqueConstraint("gap_id", "project_id", name="uq_architecture_gap_projects"),
        Index("ix_architecture_gap_projects_project", "project_id"),
    )


class ArchitectureAssessment(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "architecture_assessments"

    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    #: The project or other card assessed; NULL for a landscape-wide assessment.
    subject_card_id: Mapped[uuid.UUID | None] = _card_fk(nullable=True)
    #: The other application of an overlap assessment.
    related_card_id: Mapped[uuid.UUID | None] = _card_fk(nullable=True)
    recommendation: Mapped[str | None] = mapped_column(String(16))
    #: The board review that decides a project assessment (WP-1). The link sits
    #: here because a workspace transfer loads reviews before assessments.
    arb_review_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arb_reviews.id", ondelete="SET NULL"), nullable=True
    )
    scope: Mapped[str] = mapped_column(Text, nullable=False)
    as_of: Mapped[date] = mapped_column(Date, nullable=False)
    rule_version: Mapped[str] = mapped_column(String(60), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    created_by: Mapped[uuid.UUID | None] = _user_fk()
    submitted_by: Mapped[uuid.UUID | None] = _user_fk()
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by: Mapped[uuid.UUID | None] = _user_fk()
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(Text)
    decided_by: Mapped[uuid.UUID | None] = _user_fk()
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    #: The approver's reason, or the conditions of a conditional approval.
    decision_note: Mapped[str | None] = mapped_column(Text)
    signatures: Mapped[list] = _signatures()

    __table_args__ = (
        CheckConstraint(_in("kind", ASSESSMENT_KINDS), name="ck_architecture_assessments_kind"),
        UniqueConstraint("arb_review_id", name="uq_architecture_assessments_review"),
        CheckConstraint(
            _in("status", ASSESSMENT_STATUSES), name="ck_architecture_assessments_status"
        ),
        CheckConstraint(
            _in("recommendation", RECOMMENDATIONS),
            name="ck_architecture_assessments_recommendation",
        ),
        Index("ix_architecture_assessments_subject", "subject_card_id"),
        Index("ix_architecture_assessments_related", "related_card_id"),
        Index("ix_architecture_assessments_kind", "kind", "status"),
    )


class ArchitectureAssessmentItem(UUIDMixin, TimestampMixin, Base):
    """One result: a criterion, the card it is about, and what was found."""

    __tablename__ = "architecture_assessment_items"

    assessment_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("architecture_assessments.id", ondelete="CASCADE"),
        nullable=False,
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    criterion: Mapped[str] = mapped_column(String(300), nullable=False)
    card_id: Mapped[uuid.UUID | None] = _card_fk(nullable=True)
    result: Mapped[str] = mapped_column(String(20), nullable=False, default="not_assessed")
    #: The approved exception behind an ``approved_exception`` result.
    exception_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tech_standard_exceptions.id", ondelete="SET NULL")
    )
    evidence: Mapped[str | None] = mapped_column(Text)
    #: Who wrote the result last; that person cannot decide the assessment.
    recorded_by: Mapped[uuid.UUID | None] = _user_fk()

    __table_args__ = (
        CheckConstraint(
            _in("result", ASSESSMENT_RESULTS), name="ck_architecture_assessment_items_result"
        ),
        Index("ix_architecture_assessment_items_assessment", "assessment_id", "sort_order"),
        Index("ix_architecture_assessment_items_card", "card_id"),
    )
