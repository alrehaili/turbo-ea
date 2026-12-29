"""Tracked data collection on a GovOrg workspace (GD-51).

A round asks departments for their data by a date. An assignment is one
department's part of it: the building blocks, the person who answers, and what
the file starts with. The file is built when it is downloaded; only the one
that comes back is stored, until 90 days after the assignment ended.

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
    Integer,
    LargeBinary,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin

ASSIGNMENT_STATUSES = ("draft", "sent", "returned", "imported", "closed", "cancelled")
#: What the file starts with.
CONTENTS = ("current", "blank")


def one_of(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class CollectionRound(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "collection_rounds"

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str | None] = mapped_column(Text)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )


class CollectionAssignment(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "collection_assignments"
    __table_args__ = (
        CheckConstraint(
            one_of("status", ASSIGNMENT_STATUSES), name="ck_collection_assignments_status"
        ),
        CheckConstraint(one_of("content", CONTENTS), name="ck_collection_assignments_content"),
    )

    round_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("collection_rounds.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    unit_card_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id", ondelete="CASCADE"), nullable=False, index=True
    )
    #: Keys of the building blocks asked for.
    type_keys: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    content: Mapped[str] = mapped_column(String(16), nullable=False)
    #: Whether a file with current data also holds every card of the chosen
    #: building blocks that no unit can own.
    include_unowned: Mapped[bool] = mapped_column(nullable=False, default=False)
    #: The person who answers: an account, or a name when there is none.
    contact_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    contact_name: Mapped[str | None] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    #: Why the last file was sent back.
    comment: Mapped[str | None] = mapped_column(Text)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    imported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    #: Closed or cancelled; the returned file is kept 90 days longer.
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    #: The day of the last reminder, so that none is sent twice.
    reminded_on: Mapped[date | None] = mapped_column(Date)
    #: What the import of its file added and changed.
    created_count: Mapped[int | None] = mapped_column(Integer)
    updated_count: Mapped[int | None] = mapped_column(Integer)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )


class CollectionFile(Base, UUIDMixin, TimestampMixin):
    """The file a department returned. A later one replaces it under a new id.
    It is not part of a workspace transfer."""

    __tablename__ = "collection_files"

    assignment_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("collection_assignments.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    size: Mapped[int] = mapped_column(Integer, nullable=False)
    data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False, deferred=True)
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
