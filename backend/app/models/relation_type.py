from __future__ import annotations

from sqlalchemy import Boolean, Integer, SmallInteger, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class RelationType(Base, UUIDMixin, TimestampMixin):
    """Configurable metamodel: defines an allowed relation between two card types."""

    __tablename__ = "relation_types"

    # Built-in TEA keys are short (``relAppToBC``, …) but the migration
    # apply pipeline materialises custom source relation types using the
    # source's native name as the key. LeanIX in particular surfaces
    # synthetic concatenated names like ``proposedSolutionToApp…`` that
    # exceed 100 chars, so TEXT — source-agnostic, mirrors the staging
    # treatment in migration 097.
    key: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    label: Mapped[str] = mapped_column(Text, nullable=False)
    reverse_label: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    source_type_key: Mapped[str] = mapped_column(String(100), nullable=False)
    target_type_key: Mapped[str] = mapped_column(String(100), nullable=False)
    cardinality: Mapped[str] = mapped_column(String(10), default="n:m")  # "1:1", "1:n", "n:m"
    attributes_schema: Mapped[list] = mapped_column(JSONB, default=list)
    built_in: Mapped[bool] = mapped_column(Boolean, default=True)
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    translations: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    source_visible: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    source_mandatory: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    target_visible: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    target_mandatory: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Whether the UI offers the relation lifecycle editor on this type
    # (migration 180). It governs the editor only: a relation of any type may
    # carry dates, and they count whatever this says.
    lifecycle_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    # How a change travels along this relation (migration 1185,
    # services/impact_semantics.py): source_to_target / target_to_source /
    # both / none, or NULL for "not assessed".
    impact_propagation: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # The ArchiMate relationship this type is drawn as in an ArchiMate-notation
    # diagram (an id of ``services/archimate.ARCHIMATE_RELATIONSHIPS``); NULL is
    # unmapped. ``archimate_inverse`` means the ArchiMate source is this
    # relation's *target* — not ``reversed``, which already means something on
    # a diagram edge. Migration 186.
    archimate_relationship: Mapped[str | None] = mapped_column(String(30), nullable=True)
    archimate_inverse: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    # See ``CardType.source_profile``. Migration 1195.
    source_profile: Mapped[str | None] = mapped_column(String(20), nullable=True)
    source_ref: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Link limits: how many sources one target may have, and how many targets
    # one source may have (NULL = no limit); a target holds a link of at most
    # one relation type of an ``exclusive_group``.
    max_sources_per_target: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    max_targets_per_source: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    exclusive_group: Mapped[str | None] = mapped_column(String(60), nullable=True)
    # What happens to a link that closes a circle: prevent, warn or allow. Types of
    # one family (structure, replacement, …) count together. Migration 1197;
    # read by ``app/services/relation_rules.py``.
    cycle_policy: Mapped[str] = mapped_column(String(10), default="allow", server_default="allow")
    cycle_family: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # The group a card lists this type under (``core/relation_purposes.py``);
    # NULL = ungrouped. Migration 1198.
    purpose: Mapped[str | None] = mapped_column(String(40), nullable=True)
