"""GovOrg metamodel: where a definition row comes from, its rules, and the releases applied.

* ``card_types`` / ``relation_types``: ``source_profile`` + ``source_ref`` name
  the shipped definition a row belongs to (NULL = this instance's own row).
* ``card_types.approval_rules``: conditional approval requirements.
* ``relation_types``: link limits per source / per target and the exclusive
  group. Stored here; the relationship rule service enforces them.
* ``metamodel_releases``: one row per definition release applied.

Every column is nullable or defaults to "nothing", so an existing metamodel
behaves exactly as before.

Revision ID: 1195
Revises: 190
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from alembic import op

revision: str = "1195"
down_revision: Union[str, None] = "190"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    for table in ("card_types", "relation_types"):
        op.add_column(table, sa.Column("source_profile", sa.String(20)))
        op.add_column(table, sa.Column("source_ref", sa.String(20)))
    op.add_column(
        "card_types",
        sa.Column("approval_rules", JSONB, nullable=False, server_default="[]"),
    )
    op.add_column("relation_types", sa.Column("max_sources_per_target", sa.SmallInteger))
    op.add_column("relation_types", sa.Column("max_targets_per_source", sa.SmallInteger))
    op.add_column("relation_types", sa.Column("exclusive_group", sa.String(60)))

    op.create_table(
        "metamodel_releases",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("profile", sa.String(20), nullable=False),
        sa.Column("version", sa.String(20), nullable=False),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("origin", sa.String(20), nullable=False),
        sa.Column("summary", JSONB, nullable=False, server_default="{}"),
        sa.Column(
            "applied_by",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index(
        "ix_metamodel_releases_profile_created", "metamodel_releases", ["profile", "created_at"]
    )


def downgrade() -> None:
    op.drop_table("metamodel_releases")
    op.drop_column("relation_types", "exclusive_group")
    op.drop_column("relation_types", "max_targets_per_source")
    op.drop_column("relation_types", "max_sources_per_target")
    op.drop_column("card_types", "approval_rules")
    for table in ("card_types", "relation_types"):
        op.drop_column(table, "source_ref")
        op.drop_column(table, "source_profile")
