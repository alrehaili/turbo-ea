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
    text,
)
from sqlalchemy.dialects.postgresql import UUID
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
CAPABILITY_STATUSES = ("draft", "confirmed", "superseded")
GAP_BASES = ("maturity", "coverage")
GAP_STATUSES = ("open", "closure_submitted", "closed", "withdrawn")
ASSESSMENT_KINDS = ("standards", "project_alignment")
ASSESSMENT_STATUSES = (
    "draft",
    "submitted",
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
    confirmed_by: Mapped[uuid.UUID | None] = _user_fk()
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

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
        # One confirmed current state and one draft per capability.
        Index(
            "uq_capability_assessments_live",
            "card_id",
            "status",
            unique=True,
            postgresql_where=text("status <> 'superseded'"),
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
    # The figures as they were then.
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
            postgresql_where=text("status IN ('open', 'closure_submitted')"),
        ),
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
    scope: Mapped[str] = mapped_column(Text, nullable=False)
    as_of: Mapped[date] = mapped_column(Date, nullable=False)
    rule_version: Mapped[str] = mapped_column(String(60), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    created_by: Mapped[uuid.UUID | None] = _user_fk()
    submitted_by: Mapped[uuid.UUID | None] = _user_fk()
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_by: Mapped[uuid.UUID | None] = _user_fk()
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    #: The reviewer's reason, or the conditions of a conditional approval.
    decision_note: Mapped[str | None] = mapped_column(Text)

    __table_args__ = (
        CheckConstraint(_in("kind", ASSESSMENT_KINDS), name="ck_architecture_assessments_kind"),
        CheckConstraint(
            _in("status", ASSESSMENT_STATUSES), name="ck_architecture_assessments_status"
        ),
        Index("ix_architecture_assessments_subject", "subject_card_id"),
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
