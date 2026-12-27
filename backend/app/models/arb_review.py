"""Architecture Review Board (ARB) review records (Wave 2 #7).

An ARB review captures a governance decision on a proposed solution (anchored to
a subject card). The *context* — change impact, linked risks, ADRs, and standard
exceptions — is aggregated live at read time from the existing modules; only the
decision/sign-off itself is persisted here.

A decided review is never edited, decided again or deleted (WP-3). Another review
replaces it, or it is voided; both only add their marks to the row. The one writer
is ``services/arb_decisions.py``; what a status means is ``services/arb_status.py``.

[FORK FEATURE]
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin

#: ``recorded``: a decision taken outside the platform, entered and waiting for a
#: second person to confirm it. It counts nowhere until then.
ARB_STATUSES = ("scheduled", "deferred", "recorded", "approved", "conditional", "rejected")

#: Decided here by the person who may decide, or recorded from the minutes.
ORIGIN_DECIDED = "decided"
ORIGIN_RECORDED = "recorded"

#: Why a review names an earlier decision: another decision, or a correction of
#: a record that was entered with a mistake.
SUPERSEDE_REPLACEMENT = "replacement"
SUPERSEDE_CORRECTION = "correction"

#: What the later decision says about the earlier approval.
REMAINS_VALID = "remains_valid"
NO_LONGER_VALID = "no_longer_valid"


def _user_fk() -> Mapped[uuid.UUID | None]:
    return mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class ArbReview(UUIDMixin, TimestampMixin, Base):
    """A single Architecture Review Board decision on a proposed solution."""

    __tablename__ = "arb_reviews"

    title: Mapped[str] = mapped_column(String(300), nullable=False)
    subject_card_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id", ondelete="SET NULL"), nullable=True
    )
    summary: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="scheduled")
    decision_notes: Mapped[str | None] = mapped_column(Text)
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[uuid.UUID | None] = _user_fk()

    # When the board decided, which may be long before the decision was entered
    # (``decided_at``). NULL on decisions made before this existed: nobody
    # recorded the day, so readers fall back to the entry date and say so.
    decided_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    origin: Mapped[str | None] = mapped_column(String(12), nullable=True)
    # ``[{user_id, name}]``; ``user_id`` is null for somebody without an account.
    # The name is a copy, so it outlives the account.
    decision_makers: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default="[]"
    )
    recorded_by: Mapped[uuid.UUID | None] = _user_fk()
    recorded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    confirmed_by: Mapped[uuid.UUID | None] = _user_fk()
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    committee: Mapped[str | None] = mapped_column(String(200), nullable=True)
    meeting_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    participants: Mapped[str | None] = mapped_column(Text, nullable=True)
    minutes_reference: Mapped[str | None] = mapped_column(String(300), nullable=True)
    # Documents and files of the subject card, or references, as decision
    # actions cite them (D-41.2). Module-row ids only.
    decision_evidence: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default="[]"
    )
    # What a recorded decision will become when it is confirmed.
    proposed: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    # The earlier decision this review is about.
    supersedes_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arb_reviews.id", ondelete="SET NULL"), nullable=True
    )
    supersede_kind: Mapped[str | None] = mapped_column(String(16), nullable=True)
    earlier_approval: Mapped[str | None] = mapped_column(String(16), nullable=True)
    # Set on the earlier decision: the day from which it is no longer in force.
    replaced_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    replaced_kind: Mapped[str | None] = mapped_column(String(16), nullable=True)
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    voided_by: Mapped[uuid.UUID | None] = _user_fk()
    void_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (
        CheckConstraint(
            "status IN ('scheduled', 'deferred', 'recorded', 'approved', 'conditional', "
            "'rejected')",
            name="ck_arb_reviews_status",
        ),
        CheckConstraint(
            "origin IS NULL OR origin IN ('decided', 'recorded')", name="ck_arb_reviews_origin"
        ),
        CheckConstraint(
            "supersede_kind IS NULL OR supersede_kind IN ('replacement', 'correction')",
            name="ck_arb_reviews_supersede_kind",
        ),
        CheckConstraint(
            "replaced_kind IS NULL OR replaced_kind IN ('replacement', 'correction')",
            name="ck_arb_reviews_replaced_kind",
        ),
        CheckConstraint(
            "earlier_approval IS NULL OR earlier_approval IN ('remains_valid', 'no_longer_valid')",
            name="ck_arb_reviews_earlier_approval",
        ),
        Index("ix_arb_reviews_supersedes_id", "supersedes_id"),
        Index("ix_arb_reviews_status", "status"),
        Index("ix_arb_reviews_subject_card_id", "subject_card_id"),
    )
