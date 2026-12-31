"""Data Model Designer — POC persistence (isolated proof of concept only).

A semantic modeling domain kept apart from every diagram store: entities,
attributes, ordered keys, relationships with ordered FK mappings and per-end
min/max live in typed rows, and views only *reference* them by semantic id.

Integrity choices proven by the POC:

* Every child row carries ``model_id`` and references its parent through a
  composite ``(model_id, id)`` foreign key, so the database itself refuses a
  key member, FK member or view element that points into another model.
* Key and FK members are ordered (``ordinal`` is part of the primary key) and
  an attribute appears at most once per key / per FK side.
* ``data_model_revisions`` is an immutable published baseline: a canonical
  semantic snapshot + presentation snapshot + SHA-256 hash. The ORM refuses an
  UPDATE or DELETE of a revision row (see the listeners at the bottom).
* ``data_models.revision`` is the optimistic-concurrency token; command batches
  carry ``expected_revision`` and an idempotency key (``data_model_commands``).

Not production DDL: table count, snapshot-vs-normalized revisions and transfer
registration are open ADR items recorded in the POC report.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    and_,
    column,
    event,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class DataModel(Base, TimestampMixin):
    __tablename__ = "data_models"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(300), nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="logical")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="draft")
    description: Mapped[str | None] = mapped_column(Text)
    # Optimistic-concurrency token for the semantic draft.
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    # Per-model access (``services/data_model/access.py``): ``open`` leaves the
    # model to the ``data_models.*`` permissions; ``restricted`` limits it to
    # its owner, the people in ``data_model_shares`` and administrators.
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    access: Mapped[str] = mapped_column(
        String(20), nullable=False, default="open", server_default="open"
    )
    # ``observed``: reverse-engineered from a catalog (``data_model_observations``),
    # not yet declared current or target. ``none`` for every hand-made model.
    architecture_state: Mapped[str] = mapped_column(
        String(20), nullable=False, default="none", server_default="none"
    )
    # A physical model's intended platform, as its designer stated it. What an
    # observed model was read from stays in ``data_model_observations``.
    database_engine: Mapped[str | None] = mapped_column(String(100))
    database_name: Mapped[str | None] = mapped_column(String(200))
    # The model's card in the inventory, one to one (``data_model/card_link.py``).
    card_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("cards.id", ondelete="SET NULL", name="fk_data_models_card"),
    )

    __table_args__ = (
        UniqueConstraint("card_id", name="uq_data_models_card"),
        CheckConstraint("kind IN ('conceptual','logical','physical')", name="ck_dm_kind"),
        CheckConstraint("status IN ('draft','published','archived')", name="ck_dm_status"),
        CheckConstraint("access IN ('open','restricted')", name="ck_dm_access"),
        CheckConstraint(
            "architecture_state IN ('none','observed','current','target','transition')",
            name="ck_dm_architecture_state",
        ),
    )


class DataModelShare(Base, TimestampMixin):
    """One person a restricted model is shared with, at View or Edit."""

    __tablename__ = "data_model_shares"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    level: Mapped[str] = mapped_column(String(10), nullable=False)

    __table_args__ = (
        CheckConstraint("level IN ('view','edit')", name="ck_dm_share_level"),
        UniqueConstraint("model_id", "user_id", name="uq_dm_share_user"),
    )


class DataModelEntity(Base):
    __tablename__ = "data_model_entities"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    definition: Mapped[str | None] = mapped_column(Text)
    # Physical models: the schema the table lives in, and where it came from.
    namespace: Mapped[str | None] = mapped_column(String(300))
    source_ref: Mapped[dict | None] = mapped_column(JSONB)
    # Conceptual models: the model-local group the entity sits in (NULL =
    # ungrouped). No ON DELETE action: ``group.delete`` ungroups members first.
    group_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))

    __table_args__ = (
        UniqueConstraint("id", name="uq_dm_entity_id"),
        ForeignKeyConstraint(
            ["model_id", "group_id"],
            ["data_model_groups.model_id", "data_model_groups.id"],
            name="fk_dm_entity_group",
            use_alter=True,
        ),
    )


class DataModelGroup(Base):
    """A model-local conceptual group (GA-1). Never an inventory card.

    ``domain_card_id`` is an optional, explicit association with an existing
    domain card — set only by ``group.update``, never matched by name.
    """

    __tablename__ = "data_model_groups"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    domain_card_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id", ondelete="SET NULL")
    )

    __table_args__ = (UniqueConstraint("id", name="uq_dm_group_id"),)


class DataModelContextRef(Base):
    """An inventory card shown in a conceptual model as context or as its scope."""

    __tablename__ = "data_model_context_refs"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    card_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id", ondelete="CASCADE"), nullable=False
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")

    __table_args__ = (
        CheckConstraint("role IN ('context','scope')", name="ck_dm_context_role"),
        UniqueConstraint("id", name="uq_dm_context_ref_id"),
        UniqueConstraint("model_id", "card_id", name="uq_dm_context_ref_card"),
        Index("ix_dm_context_refs_card", "card_id"),
    )


class DataModelAttribute(Base):
    __tablename__ = "data_model_attributes"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    logical_type: Mapped[str] = mapped_column(String(60), nullable=False)
    nullable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False)
    definition: Mapped[str | None] = mapped_column(Text)
    native_type: Mapped[str | None] = mapped_column(String(200))
    # False: the source did not report nullability; ``nullable`` is a placeholder.
    nullable_known: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    physical: Mapped[dict | None] = mapped_column(JSONB)

    __table_args__ = (
        ForeignKeyConstraint(
            ["model_id", "entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
            ondelete="CASCADE",
        ),
        UniqueConstraint("id", name="uq_dm_attribute_id"),
        Index("ix_dm_attributes_entity", "model_id", "entity_id"),
    )


class DataModelKey(Base):
    __tablename__ = "data_model_keys"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    order_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    source_ref: Mapped[dict | None] = mapped_column(JSONB)

    __table_args__ = (
        ForeignKeyConstraint(
            ["model_id", "entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
            ondelete="CASCADE",
        ),
        CheckConstraint("kind IN ('primary','alternate')", name="ck_dm_key_kind"),
        UniqueConstraint("id", name="uq_dm_key_id"),
    )


class DataModelKeyMember(Base):
    __tablename__ = "data_model_key_members"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    key_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    ordinal: Mapped[int] = mapped_column(Integer, primary_key=True)
    attribute_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)

    __table_args__ = (
        ForeignKeyConstraint(
            ["model_id", "key_id"],
            ["data_model_keys.model_id", "data_model_keys.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["model_id", "attribute_id"],
            ["data_model_attributes.model_id", "data_model_attributes.id"],
        ),
        UniqueConstraint("key_id", "attribute_id", name="uq_dm_key_member_attr"),
    )


class DataModelRelationship(Base):
    __tablename__ = "data_model_relationships"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    parent_entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    child_entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    # Min/max at each end. ``*_max`` NULL means "many".
    parent_min: Mapped[int] = mapped_column(Integer, nullable=False)
    parent_max: Mapped[int | None] = mapped_column(Integer)
    child_min: Mapped[int] = mapped_column(Integer, nullable=False)
    child_max: Mapped[int | None] = mapped_column(Integer)
    identifying: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    referenced_key_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    fk_name: Mapped[str | None] = mapped_column(String(200))
    # False: the source did not say whether the parent is mandatory.
    parent_min_known: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    source_ref: Mapped[dict | None] = mapped_column(JSONB)

    __table_args__ = (
        ForeignKeyConstraint(
            ["model_id", "parent_entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
        ),
        ForeignKeyConstraint(
            ["model_id", "child_entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
        ),
        ForeignKeyConstraint(
            ["model_id", "referenced_key_id"],
            ["data_model_keys.model_id", "data_model_keys.id"],
        ),
        CheckConstraint("parent_min >= 0 AND child_min >= 0", name="ck_dm_rel_min"),
        UniqueConstraint("id", name="uq_dm_relationship_id"),
    )


class DataModelConceptRelationship(Base):
    """A Level 1 relationship of a conceptual model (WP-B3, plan §11.8 Q1).

    Each end is exactly one entity **or** one context card of the same model
    (composite FKs; a CHECK per side). ``origin`` = ``inventory``: accepted
    from the inventory relation ``(relation_type, inventory_source_card_id,
    inventory_target_card_id)``, stamped by the server with the relation's
    fingerprint as accepted; a card that goes away clears its id but never
    the origin, so lost provenance never reads as a manual design. Cardinality
    is stated only between two entities; NULL = not stated.
    """

    __tablename__ = "data_model_concept_relationships"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    reverse_name: Mapped[str | None] = mapped_column(String(200))
    definition: Mapped[str | None] = mapped_column(Text)
    directed: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    source_entity_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    source_context_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    target_entity_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    target_context_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    source_cardinality: Mapped[str | None] = mapped_column(String(4))
    target_cardinality: Mapped[str | None] = mapped_column(String(4))
    relation_type: Mapped[str | None] = mapped_column(String(100))
    origin: Mapped[str] = mapped_column(
        String(10), nullable=False, default="manual", server_default="manual"
    )
    inventory_source_card_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id", ondelete="SET NULL")
    )
    inventory_target_card_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id", ondelete="SET NULL")
    )
    inventory_fingerprint: Mapped[str | None] = mapped_column(String(64))

    __table_args__ = (
        UniqueConstraint("id", name="uq_dm_crel_id"),
        ForeignKeyConstraint(
            ["model_id", "source_entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
            name="fk_dm_crel_source_entity",
        ),
        ForeignKeyConstraint(
            ["model_id", "target_entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
            name="fk_dm_crel_target_entity",
        ),
        ForeignKeyConstraint(
            ["model_id", "source_context_id"],
            ["data_model_context_refs.model_id", "data_model_context_refs.id"],
            ondelete="CASCADE",
            name="fk_dm_crel_source_context",
        ),
        ForeignKeyConstraint(
            ["model_id", "target_context_id"],
            ["data_model_context_refs.model_id", "data_model_context_refs.id"],
            ondelete="CASCADE",
            name="fk_dm_crel_target_context",
        ),
        CheckConstraint(
            "num_nonnulls(source_entity_id, source_context_id) = 1", name="ck_dm_crel_source_end"
        ),
        CheckConstraint(
            "num_nonnulls(target_entity_id, target_context_id) = 1", name="ck_dm_crel_target_end"
        ),
        CheckConstraint(
            "(source_cardinality IS NULL OR source_cardinality IN ('0..1','1','0..*','1..*'))"
            " AND (target_cardinality IS NULL"
            " OR target_cardinality IN ('0..1','1','0..*','1..*'))",
            name="ck_dm_crel_cardinality_values",
        ),
        CheckConstraint(
            "(source_cardinality IS NULL AND target_cardinality IS NULL)"
            " OR (source_entity_id IS NOT NULL AND target_entity_id IS NOT NULL)",
            name="ck_dm_crel_cardinality_ends",
        ),
        CheckConstraint("origin IN ('manual','inventory')", name="ck_dm_crel_origin"),
        CheckConstraint(
            "origin = 'inventory' OR (inventory_source_card_id IS NULL"
            " AND inventory_target_card_id IS NULL AND inventory_fingerprint IS NULL)",
            name="ck_dm_crel_manual",
        ),
        CheckConstraint(
            "origin = 'manual' OR relation_type IS NOT NULL", name="ck_dm_crel_inventory_typed"
        ),
        CheckConstraint("relation_type IS NULL OR directed", name="ck_dm_crel_typed_directed"),
        CheckConstraint(
            "source_context_id IS NULL OR target_context_id IS NULL OR relation_type IS NOT NULL",
            name="ck_dm_crel_context_pair_typed",
        ),
        Index(
            "uq_dm_crel_inventory",
            "model_id",
            "relation_type",
            "inventory_source_card_id",
            "inventory_target_card_id",
            unique=True,
            postgresql_where=and_(
                column("origin") == "inventory",
                column("inventory_source_card_id").is_not(None),
                column("inventory_target_card_id").is_not(None),
            ),
        ),
        Index("ix_dm_crel_source_entity", "model_id", "source_entity_id"),
        Index("ix_dm_crel_target_entity", "model_id", "target_entity_id"),
        Index("ix_dm_crel_source_context", "model_id", "source_context_id"),
        Index("ix_dm_crel_target_context", "model_id", "target_context_id"),
    )


class DataModelFkMember(Base):
    __tablename__ = "data_model_fk_members"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    relationship_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    ordinal: Mapped[int] = mapped_column(Integer, primary_key=True)
    child_attribute_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    parent_attribute_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)

    __table_args__ = (
        ForeignKeyConstraint(
            ["model_id", "relationship_id"],
            ["data_model_relationships.model_id", "data_model_relationships.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["model_id", "child_attribute_id"],
            ["data_model_attributes.model_id", "data_model_attributes.id"],
        ),
        ForeignKeyConstraint(
            ["model_id", "parent_attribute_id"],
            ["data_model_attributes.model_id", "data_model_attributes.id"],
        ),
        UniqueConstraint("relationship_id", "child_attribute_id", name="uq_dm_fk_child_attr"),
    )


class DataModelTrace(Base):
    """Explicit, typed entity ↔ EA card mapping. Never inferred from names."""

    __tablename__ = "data_model_traces"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    card_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cards.id", ondelete="CASCADE"), nullable=False
    )
    mapping_kind: Mapped[str] = mapped_column(String(40), nullable=False)
    rationale: Mapped[str | None] = mapped_column(Text)

    __table_args__ = (
        ForeignKeyConstraint(
            ["model_id", "entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
            ondelete="CASCADE",
        ),
        UniqueConstraint("entity_id", "card_id", "mapping_kind", name="uq_dm_trace"),
    )


class DataModelEntityLink(Base):
    """An explicit link from this model's entity to an entity of another model.

    ``refines``: a logical entity refines a conceptual one; ``implements``: a
    physical entity implements a logical one. ``to_revision_number`` pins the
    target to an immutable published revision; NULL follows the target draft.
    """

    __tablename__ = "data_model_entity_links"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    to_model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), nullable=False
    )
    to_entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    to_revision_number: Mapped[int | None] = mapped_column(Integer)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        ForeignKeyConstraint(
            ["model_id", "entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
            ondelete="CASCADE",
        ),
        CheckConstraint("kind IN ('refines','implements')", name="ck_dm_link_kind"),
        UniqueConstraint("id", name="uq_dm_entity_link_id"),
        UniqueConstraint(
            "entity_id", "to_model_id", "to_entity_id", "kind", name="uq_dm_entity_link"
        ),
        Index("ix_dm_entity_links_target", "to_model_id", "to_entity_id"),
    )


class DataModelView(Base, TimestampMixin):
    """A presentation of the model. ``elements`` maps entity id → layout only."""

    __tablename__ = "data_model_views"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    # {entity_id: {"x": float, "y": float, "collapsed": bool}}; absent = not shown.
    elements: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    view_revision: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    __table_args__ = (Index("ix_dm_views_model", "model_id"),)


class DataModelRevision(Base):
    """Immutable published baseline (semantic + presentation snapshot)."""

    __tablename__ = "data_model_revisions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), nullable=False
    )
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    source_revision: Mapped[int] = mapped_column(Integer, nullable=False)
    schema_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    semantic: Mapped[dict] = mapped_column(JSONB, nullable=False)
    views: Mapped[list] = mapped_column(JSONB, nullable=False)
    semantic_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    published_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    published_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (UniqueConstraint("model_id", "number", name="uq_dm_revision_number"),)


class DataModelCommand(Base):
    """Idempotency log: a repeated key returns the recorded result."""

    __tablename__ = "data_model_commands"

    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_models.id", ondelete="CASCADE"), primary_key=True
    )
    idempotency_key: Mapped[str] = mapped_column(String(100), primary_key=True)
    resulting_revision: Mapped[int] = mapped_column(Integer, nullable=False)
    result: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DataModelObservation(Base):
    """One catalog read a model was built from; immutable once written."""

    __tablename__ = "data_model_observations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("data_models.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    provider: Mapped[str] = mapped_column(String(40), nullable=False)
    connection_label: Mapped[str] = mapped_column(String(200), nullable=False)
    scope: Mapped[dict] = mapped_column(JSONB, nullable=False)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    source_versions: Mapped[dict] = mapped_column(JSONB, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    snapshot: Mapped[dict] = mapped_column(JSONB, nullable=False)
    findings: Mapped[list] = mapped_column(JSONB, nullable=False)
    unsupported: Mapped[list] = mapped_column(JSONB, nullable=False)
    # The client's Idempotency-Key: a repeated apply returns this model.
    request_key: Mapped[str | None] = mapped_column(String(100))
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("created_by", "request_key", name="uq_dm_observation_request"),
    )


class PublishedRevisionImmutableError(RuntimeError):
    pass


@event.listens_for(DataModelRevision, "before_update")
def _refuse_revision_update(_mapper, _connection, _target):
    raise PublishedRevisionImmutableError("A published data-model revision is immutable")


@event.listens_for(DataModelRevision, "before_delete")
def _refuse_revision_delete(_mapper, _connection, _target):
    raise PublishedRevisionImmutableError("A published data-model revision is immutable")


@event.listens_for(DataModelObservation, "before_update")
def _refuse_observation_update(_mapper, _connection, _target):
    raise PublishedRevisionImmutableError("A data-model observation is immutable")


@event.listens_for(DataModelObservation, "before_delete")
def _refuse_observation_delete(_mapper, _connection, _target):
    raise PublishedRevisionImmutableError("A data-model observation is immutable")
