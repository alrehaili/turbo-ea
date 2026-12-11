"""Data Model Designer POC tables — ISOLATED PROOF OF CONCEPT ONLY.

Applied only to the isolated POC database on the ``DataModel`` branch. Not
approved for production: table shape, snapshot representation and workspace
transfer registration are decisions for the POC evidence review.

Revision ID: 1190
Revises: 1189
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from alembic import op

revision: str = "1190"
down_revision: Union[str, None] = "1189"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_U = UUID(as_uuid=True)


def _member_fk(cols, target, cols_ref, ondelete=None):
    return sa.ForeignKeyConstraint(cols, [f"{target}.{c}" for c in cols_ref], ondelete=ondelete)


def upgrade() -> None:
    op.create_table(
        "data_models",
        sa.Column("id", _U, primary_key=True),
        sa.Column("name", sa.String(300), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("revision", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_by", _U, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("kind IN ('conceptual','logical','physical')", name="ck_dm_kind"),
        sa.CheckConstraint("status IN ('draft','published','archived')", name="ck_dm_status"),
    )
    op.create_table(
        "data_model_entities",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", _U, primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("definition", sa.Text()),
        sa.UniqueConstraint("id", name="uq_dm_entity_id"),
    )
    op.create_table(
        "data_model_attributes",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", _U, primary_key=True),
        sa.Column("entity_id", _U, nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("logical_type", sa.String(60), nullable=False),
        sa.Column("nullable", sa.Boolean(), nullable=False),
        sa.Column("ordinal", sa.Integer(), nullable=False),
        sa.Column("definition", sa.Text()),
        _member_fk(["model_id", "entity_id"], "data_model_entities", ["model_id", "id"], "CASCADE"),
        sa.UniqueConstraint("id", name="uq_dm_attribute_id"),
    )
    op.create_table(
        "data_model_keys",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", _U, primary_key=True),
        sa.Column("entity_id", _U, nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        _member_fk(["model_id", "entity_id"], "data_model_entities", ["model_id", "id"], "CASCADE"),
        sa.CheckConstraint("kind IN ('primary','alternate')", name="ck_dm_key_kind"),
        sa.UniqueConstraint("id", name="uq_dm_key_id"),
    )
    op.create_table(
        "data_model_key_members",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("key_id", _U, primary_key=True),
        sa.Column("ordinal", sa.Integer(), primary_key=True),
        sa.Column("attribute_id", _U, nullable=False),
        _member_fk(["model_id", "key_id"], "data_model_keys", ["model_id", "id"], "CASCADE"),
        _member_fk(["model_id", "attribute_id"], "data_model_attributes", ["model_id", "id"]),
        sa.UniqueConstraint("key_id", "attribute_id", name="uq_dm_key_member_attr"),
    )
    op.create_table(
        "data_model_relationships",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", _U, primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("parent_entity_id", _U, nullable=False),
        sa.Column("child_entity_id", _U, nullable=False),
        sa.Column("parent_min", sa.Integer(), nullable=False),
        sa.Column("parent_max", sa.Integer()),
        sa.Column("child_min", sa.Integer(), nullable=False),
        sa.Column("child_max", sa.Integer()),
        sa.Column("identifying", sa.Boolean(), nullable=False),
        sa.Column("referenced_key_id", _U),
        sa.Column("fk_name", sa.String(200)),
        _member_fk(["model_id", "parent_entity_id"], "data_model_entities", ["model_id", "id"]),
        _member_fk(["model_id", "child_entity_id"], "data_model_entities", ["model_id", "id"]),
        _member_fk(["model_id", "referenced_key_id"], "data_model_keys", ["model_id", "id"]),
        sa.CheckConstraint("parent_min >= 0 AND child_min >= 0", name="ck_dm_rel_min"),
        sa.UniqueConstraint("id", name="uq_dm_relationship_id"),
    )
    op.create_table(
        "data_model_fk_members",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("relationship_id", _U, primary_key=True),
        sa.Column("ordinal", sa.Integer(), primary_key=True),
        sa.Column("child_attribute_id", _U, nullable=False),
        sa.Column("parent_attribute_id", _U, nullable=False),
        _member_fk(
            ["model_id", "relationship_id"],
            "data_model_relationships",
            ["model_id", "id"],
            "CASCADE",
        ),
        _member_fk(["model_id", "child_attribute_id"], "data_model_attributes", ["model_id", "id"]),
        _member_fk(
            ["model_id", "parent_attribute_id"], "data_model_attributes", ["model_id", "id"]
        ),
        sa.UniqueConstraint("relationship_id", "child_attribute_id", name="uq_dm_fk_child_attr"),
    )
    op.create_table(
        "data_model_traces",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", _U, primary_key=True),
        sa.Column("entity_id", _U, nullable=False),
        sa.Column("card_id", _U, sa.ForeignKey("cards.id", ondelete="CASCADE"), nullable=False),
        sa.Column("mapping_kind", sa.String(40), nullable=False),
        sa.Column("rationale", sa.Text()),
        _member_fk(["model_id", "entity_id"], "data_model_entities", ["model_id", "id"], "CASCADE"),
        sa.UniqueConstraint("entity_id", "card_id", "mapping_kind", name="uq_dm_trace"),
    )
    op.create_table(
        "data_model_views",
        sa.Column("id", _U, primary_key=True),
        sa.Column(
            "model_id", _U, sa.ForeignKey("data_models.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("elements", JSONB(), nullable=False),
        sa.Column("view_revision", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "data_model_revisions",
        sa.Column("id", _U, primary_key=True),
        sa.Column(
            "model_id", _U, sa.ForeignKey("data_models.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("source_revision", sa.Integer(), nullable=False),
        sa.Column("schema_version", sa.Integer(), nullable=False),
        sa.Column("semantic", JSONB(), nullable=False),
        sa.Column("views", JSONB(), nullable=False),
        sa.Column("semantic_hash", sa.String(64), nullable=False),
        sa.Column("published_by", _U, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column(
            "published_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("model_id", "number", name="uq_dm_revision_number"),
    )
    op.create_table(
        "data_model_commands",
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("idempotency_key", sa.String(100), primary_key=True),
        sa.Column("resulting_revision", sa.Integer(), nullable=False),
        sa.Column("result", JSONB(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index("ix_dm_attributes_entity", "data_model_attributes", ["model_id", "entity_id"])
    op.create_index("ix_dm_views_model", "data_model_views", ["model_id"])


def downgrade() -> None:
    op.drop_index("ix_dm_views_model", table_name="data_model_views")
    op.drop_index("ix_dm_attributes_entity", table_name="data_model_attributes")
    for table in (
        "data_model_commands",
        "data_model_revisions",
        "data_model_views",
        "data_model_traces",
        "data_model_fk_members",
        "data_model_relationships",
        "data_model_key_members",
        "data_model_keys",
        "data_model_attributes",
        "data_model_entities",
        "data_models",
    ):
        op.drop_table(table)
