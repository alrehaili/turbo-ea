"""Conceptual data models (Level 1): context cards, groups, semantic relationships, links.

Every new column is nullable or defaults to the value an existing row already
means, so no existing model or published revision changes:

* ``data_model_context_refs`` — an inventory card shown in a conceptual model
  as business context (role ``context``) or as the model's scope (``scope``).
  The card FK cascades: a deleted card leaves the model.
* ``data_model_groups`` — model-local conceptual groups (Gate A amendment
  GA-1 / GA-1b). Not inventory cards. ``domain_card_id`` is an optional,
  explicit association with an existing domain card; a deleted card clears it.
* ``data_model_entities.group_id`` — one group per entity, NULL = ungrouped.
  No ``ON DELETE`` action: ``group.delete`` ungroups the members first, so a
  group never takes an entity (or a card) with it.
* ``data_model_concept_relationships`` — every Level 1 relationship (WP-B3,
  plan §11.8 Q1). Each end is exactly one entity or one context card of the
  same model; ``origin`` says whether it was accepted from an inventory
  relation (its natural key + a fingerprint as accepted) or designed in the
  model. Cardinality is stated only between two entities, NULL = not stated.
  The shared ``data_model_relationships`` table is not touched, so Logical and
  Physical models keep the structure they have on ``main``.
* ``data_model_entity_links`` — explicit cross-model links (logical entity
  ``refines`` a conceptual one, physical ``implements`` logical), optionally
  pinned to an immutable target revision.

Revision ID: 1194
Revises: 1193
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

from alembic import op

revision: str = "1194"
down_revision: Union[str, None] = "1193"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_U = UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "data_model_context_refs",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", _U, primary_key=True),
        sa.Column("card_id", _U, sa.ForeignKey("cards.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column("ordinal", sa.Integer, nullable=False, server_default="0"),
        sa.CheckConstraint("role IN ('context','scope')", name="ck_dm_context_role"),
        sa.UniqueConstraint("id", name="uq_dm_context_ref_id"),
        sa.UniqueConstraint("model_id", "card_id", name="uq_dm_context_ref_card"),
    )
    op.create_index("ix_dm_context_refs_card", "data_model_context_refs", ["card_id"])

    op.create_table(
        "data_model_groups",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", _U, primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("description", sa.Text),
        sa.Column("ordinal", sa.Integer, nullable=False, server_default="0"),
        sa.Column("domain_card_id", _U, sa.ForeignKey("cards.id", ondelete="SET NULL")),
        sa.UniqueConstraint("id", name="uq_dm_group_id"),
    )

    op.add_column("data_model_entities", sa.Column("group_id", _U))
    op.create_foreign_key(
        "fk_dm_entity_group",
        "data_model_entities",
        "data_model_groups",
        ["model_id", "group_id"],
        ["model_id", "id"],
    )

    op.create_table(
        "data_model_entity_links",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", _U, primary_key=True),
        sa.Column("entity_id", _U, nullable=False),
        sa.Column(
            "to_model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("to_entity_id", _U, nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("to_revision_number", sa.Integer),
        sa.Column("created_by", _U, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(
            ["model_id", "entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("kind IN ('refines','implements')", name="ck_dm_link_kind"),
        sa.UniqueConstraint("id", name="uq_dm_entity_link_id"),
        sa.UniqueConstraint(
            "entity_id", "to_model_id", "to_entity_id", "kind", name="uq_dm_entity_link"
        ),
    )
    op.create_index(
        "ix_dm_entity_links_target", "data_model_entity_links", ["to_model_id", "to_entity_id"]
    )

    op.create_table(
        "data_model_concept_relationships",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", _U, primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("reverse_name", sa.String(200)),
        sa.Column("definition", sa.Text),
        sa.Column("directed", sa.Boolean, nullable=False, server_default="true"),
        sa.Column("source_entity_id", _U),
        sa.Column("source_context_id", _U),
        sa.Column("target_entity_id", _U),
        sa.Column("target_context_id", _U),
        sa.Column("source_cardinality", sa.String(4)),
        sa.Column("target_cardinality", sa.String(4)),
        sa.Column("relation_type", sa.String(100)),
        sa.Column("origin", sa.String(10), nullable=False, server_default="manual"),
        sa.Column("inventory_source_card_id", _U, sa.ForeignKey("cards.id", ondelete="SET NULL")),
        sa.Column("inventory_target_card_id", _U, sa.ForeignKey("cards.id", ondelete="SET NULL")),
        sa.Column("inventory_fingerprint", sa.String(64)),
        sa.UniqueConstraint("id", name="uq_dm_crel_id"),
        sa.ForeignKeyConstraint(
            ["model_id", "source_entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
            name="fk_dm_crel_source_entity",
        ),
        sa.ForeignKeyConstraint(
            ["model_id", "target_entity_id"],
            ["data_model_entities.model_id", "data_model_entities.id"],
            name="fk_dm_crel_target_entity",
        ),
        sa.ForeignKeyConstraint(
            ["model_id", "source_context_id"],
            ["data_model_context_refs.model_id", "data_model_context_refs.id"],
            ondelete="CASCADE",
            name="fk_dm_crel_source_context",
        ),
        sa.ForeignKeyConstraint(
            ["model_id", "target_context_id"],
            ["data_model_context_refs.model_id", "data_model_context_refs.id"],
            ondelete="CASCADE",
            name="fk_dm_crel_target_context",
        ),
        sa.CheckConstraint(
            "num_nonnulls(source_entity_id, source_context_id) = 1", name="ck_dm_crel_source_end"
        ),
        sa.CheckConstraint(
            "num_nonnulls(target_entity_id, target_context_id) = 1", name="ck_dm_crel_target_end"
        ),
        sa.CheckConstraint(
            "(source_cardinality IS NULL OR source_cardinality IN ('0..1','1','0..*','1..*'))"
            " AND (target_cardinality IS NULL"
            " OR target_cardinality IN ('0..1','1','0..*','1..*'))",
            name="ck_dm_crel_cardinality_values",
        ),
        sa.CheckConstraint(
            "(source_cardinality IS NULL AND target_cardinality IS NULL)"
            " OR (source_entity_id IS NOT NULL AND target_entity_id IS NOT NULL)",
            name="ck_dm_crel_cardinality_ends",
        ),
        sa.CheckConstraint("origin IN ('manual','inventory')", name="ck_dm_crel_origin"),
        sa.CheckConstraint(
            "origin = 'inventory' OR (inventory_source_card_id IS NULL"
            " AND inventory_target_card_id IS NULL AND inventory_fingerprint IS NULL)",
            name="ck_dm_crel_manual",
        ),
        sa.CheckConstraint(
            "origin = 'manual' OR relation_type IS NOT NULL", name="ck_dm_crel_inventory_typed"
        ),
        sa.CheckConstraint("relation_type IS NULL OR directed", name="ck_dm_crel_typed_directed"),
        sa.CheckConstraint(
            "source_context_id IS NULL OR target_context_id IS NULL OR relation_type IS NOT NULL",
            name="ck_dm_crel_context_pair_typed",
        ),
    )
    op.create_index(
        "uq_dm_crel_inventory",
        "data_model_concept_relationships",
        ["model_id", "relation_type", "inventory_source_card_id", "inventory_target_card_id"],
        unique=True,
        postgresql_where=sa.text(
            "origin = 'inventory' AND inventory_source_card_id IS NOT NULL"
            " AND inventory_target_card_id IS NOT NULL"
        ),
    )
    for name, col in (
        ("ix_dm_crel_source_entity", "source_entity_id"),
        ("ix_dm_crel_target_entity", "target_entity_id"),
        ("ix_dm_crel_source_context", "source_context_id"),
        ("ix_dm_crel_target_context", "target_context_id"),
    ):
        op.create_index(name, "data_model_concept_relationships", ["model_id", col])


def downgrade() -> None:
    # Indexes go with the table.
    op.drop_table("data_model_concept_relationships")
    op.drop_index("ix_dm_entity_links_target", table_name="data_model_entity_links")
    op.drop_table("data_model_entity_links")
    op.drop_constraint("fk_dm_entity_group", "data_model_entities", type_="foreignkey")
    op.drop_column("data_model_entities", "group_id")
    op.drop_table("data_model_groups")
    op.drop_index("ix_dm_context_refs_card", table_name="data_model_context_refs")
    op.drop_table("data_model_context_refs")
