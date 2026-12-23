from __future__ import annotations

import uuid

from sqlalchemy import ForeignKey, Index, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class MetamodelRelease(Base, UUIDMixin, TimestampMixin):
    """One applied release of a shipped metamodel definition (GD-17).

    The newest row of a profile is the installed release. Instance state, so it
    is not part of a workspace transfer: the bundle manifest names its release
    and the import is refused when the two differ.
    """

    __tablename__ = "metamodel_releases"
    __table_args__ = (Index("ix_metamodel_releases_profile_created", "profile", "created_at"),)

    profile: Mapped[str] = mapped_column(String(20), nullable=False)
    version: Mapped[str] = mapped_column(String(20), nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    # "installation" (fresh database) or "administrator" (authorised upgrade).
    origin: Mapped[str] = mapped_column(String(20), nullable=False)
    summary: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    applied_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
