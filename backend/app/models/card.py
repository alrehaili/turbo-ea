from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin
from app.models.provenance import ProvenanceMixin

# Architecture-state dimension (NORA current/target — noraPlan.md WP2.1).
ARCHITECTURE_STATES = ("current", "transition", "target")
CHANGE_TYPES = ("create", "modify", "replace", "retire", "consolidate")


class Card(Base, UUIDMixin, TimestampMixin, ProvenanceMixin):
    __tablename__ = "cards"

    type: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    subtype: Mapped[str | None] = mapped_column(String(100))
    name: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id"), index=True
    )
    # Label on this card's edge to its parent, drawn from the card type's
    # ``hierarchy_labels`` vocabulary (discussion #1100). The hierarchy edge is
    # one column on the child row, so its label is too — there is no join table
    # and no `relations` row behind a parent/child link.
    parent_label: Mapped[str | None] = mapped_column(String(100))
    lifecycle: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    attributes: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    #: A licensed extension's claim on some lifecycle phases:
    #: ``{"ext": "<extension key>", "phases": ["active", "endOfLife"]}``; NULL =
    #: nothing maintained. Instance-local: never exported or imported. Only the
    #: data bridge's ``maintain_lifecycle`` / ``release_lifecycle`` and the
    #: uninstall clean-up write it (``services/extensions/lifecycle_gate.py``).
    lifecycle_maintained: Mapped[dict | None] = mapped_column(JSONB, nullable=True, default=None)
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE")
    approval_status: Mapped[str] = mapped_column(String(20), default="DRAFT")
    data_quality: Mapped[float] = mapped_column(Float, default=0.0)
    external_id: Mapped[str | None] = mapped_column(String(500))
    # Human-readable, stable reference (e.g. "APP-00001"). Optional, globally
    # unique, system-generated (write-once, never edited). Populated for card
    # types whose ``reference_config.mode`` is "auto". NULL for types with the
    # feature off. Distinct from ``external_id`` (import identity).
    reference: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    alias: Mapped[str | None] = mapped_column(String(500))
    # Per-locale content: {"ar": {"name", "description", "alias"}}. The plain
    # columns stay the English baseline; see services/card_translations.py.
    translations: Mapped[dict | None] = mapped_column(JSONB, default=dict, server_default="{}")
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    # Repository-freshness metadata (Wave 2 #4). last_confirmed_at is stamped
    # when a steward confirms the card is still accurate; source_system records
    # the system of record the data came from; confidence is a coarse
    # low/medium/high data-confidence marker. last_confirmed_at is instance-local
    # operational state (like archived_at) and is intentionally NOT carried in the
    # workspace-transfer bundle; source_system + confidence ARE transferred.
    last_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
    source_system: Mapped[str | None] = mapped_column(String(200))
    confidence: Mapped[str | None] = mapped_column(String(20))
    # Architecture-state dimension (WP2.1): which blueprint slice the card
    # belongs to, the typed target change it represents, and — for
    # replace/consolidate — the current card this one supersedes.
    architecture_state: Mapped[str] = mapped_column(
        String(16), default="current", server_default="current", index=True
    )
    change_type: Mapped[str | None] = mapped_column(String(16), default=None)
    successor_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id", ondelete="SET NULL"), index=True, default=None
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )

    # foreign_keys is explicit because cards now has a second self-FK
    # (successor_id, WP2.1) — without it the parent/children join is ambiguous.
    parent = relationship(
        "Card", remote_side="Card.id", foreign_keys="Card.parent_id", lazy="noload"
    )
    children = relationship(
        "Card",
        back_populates="parent",
        remote_side="Card.parent_id",
        foreign_keys="Card.parent_id",
        lazy="noload",
        viewonly=True,
    )
    tags = relationship("Tag", secondary="card_tags", lazy="noload")
    stakeholders = relationship("Stakeholder", back_populates="card", lazy="noload")


#: The card type whose ``metricKey`` links a KPI card to a registered executive
#: calculation (decision D-26). Card-type keys are immutable, so this is stable.
KPI_CARD_TYPE = "KPI"

# One ACTIVE KPI card per metric key (D-26), enforced in the database as well as
# by the write-path validator (``kpi_metric_link``). Partial, so archived cards,
# other types and KPI cards without a key are unconstrained — an admin who
# removes the field from the metamodel leaves an index that matches nothing.
Index(
    "uq_cards_kpi_metric_key",
    Card.attributes["metricKey"].astext,
    unique=True,
    postgresql_where=(Card.type == "KPI")
    & (Card.status == "ACTIVE")
    & Card.attributes["metricKey"].astext.isnot(None)
    & (Card.attributes["metricKey"].astext != ""),
)
