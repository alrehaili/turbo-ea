"""A condition of a board approval (WP-2). [FORK]

The text, the evidence that will show it is met, the owner and the due date are
frozen with the decision. Its work runs through the implementation of decisions
(``decision_implementations`` and ``todos`` with kind ``arb_cond``): one to-do for
the owner, a submission with evidence and an independent verification. Only that
verification closes a condition; a waived one is no longer required, not closed.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.arb_review import ArbReview
from app.models.base import Base, TimestampMixin, UUIDMixin


class ArbCondition(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "arb_conditions"

    review_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arb_reviews.id", ondelete="CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_required: Mapped[str] = mapped_column(Text, nullable=False)
    #: The assessment criterion it comes from.
    criterion: Mapped[str | None] = mapped_column(String(40), nullable=True)
    #: As decided. The to-do may be handed to somebody else, and the due date in
    #: force is the one of the implementation record.
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    waived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    waived_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    waive_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    review: Mapped[ArbReview] = relationship(lazy="joined")

    __table_args__ = (Index("ix_arb_conditions_review", "review_id", "position"),)

    # What the implementation of a decision reads from the decision itself.
    @property
    def status(self) -> str:
        return self.review.status

    @property
    def created_by(self) -> uuid.UUID | None:
        return self.review.created_by

    @property
    def subject_card_id(self) -> uuid.UUID | None:
        return self.review.subject_card_id
