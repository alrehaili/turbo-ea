from __future__ import annotations

import uuid
from datetime import date

from sqlalchemy import Date, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class ConformancePolicy(Base, UUIDMixin, TimestampMixin):
    """A versioned conformance policy (fix plan Part 08).

    Each version is an immutable rule list stored as data. Exactly one version
    is ``active`` at a time; publishing a new version retires the previous one,
    so past reports stay explainable by the version they cite. Conformance is
    evaluated read-only and is never folded into card completeness
    (``data_quality``). Rule shape: see ``services/conformance.py``.
    """

    __tablename__ = "conformance_policies"

    version: Mapped[int] = mapped_column(Integer, unique=True, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    # draft / active / retired
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="draft")
    effective_from: Mapped[date | None] = mapped_column(Date)
    rules: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
