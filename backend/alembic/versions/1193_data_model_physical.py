"""Physical, reverse-engineered data models (NDMO Package C).

A physical model created from a catalog keeps what the catalog reported:
native types, whether nullability and parent optionality are known, whether a
composite key's column order was verified, and a reference to the source.
Every new column is nullable or defaults to the value an existing row already
means, so no existing model changes (``architecture_state = 'none'``).

``data_model_observations`` records one catalog read behind a model: the
projection it was built from, its content hash, findings and what the catalog
does not report. Rows are immutable once written; they go with their model.

Revision ID: 1193
Revises: 1192
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from alembic import op

revision: str = "1193"
down_revision: Union[str, None] = "1192"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_U = UUID(as_uuid=True)
_STATES = "('none','observed','current','target','transition')"


def upgrade() -> None:
    op.add_column(
        "data_models",
        sa.Column("architecture_state", sa.String(20), nullable=False, server_default="none"),
    )
    op.create_check_constraint(
        "ck_dm_architecture_state", "data_models", f"architecture_state IN {_STATES}"
    )

    op.add_column("data_model_entities", sa.Column("namespace", sa.String(300), nullable=True))
    op.add_column("data_model_entities", sa.Column("source_ref", JSONB, nullable=True))

    op.add_column("data_model_attributes", sa.Column("native_type", sa.String(200), nullable=True))
    op.add_column(
        "data_model_attributes",
        sa.Column("nullable_known", sa.Boolean, nullable=False, server_default=sa.true()),
    )
    op.add_column("data_model_attributes", sa.Column("physical", JSONB, nullable=True))

    op.add_column(
        "data_model_keys",
        sa.Column("order_verified", sa.Boolean, nullable=False, server_default=sa.true()),
    )
    op.add_column("data_model_keys", sa.Column("source_ref", JSONB, nullable=True))

    op.add_column(
        "data_model_relationships",
        sa.Column("parent_min_known", sa.Boolean, nullable=False, server_default=sa.true()),
    )
    op.add_column("data_model_relationships", sa.Column("source_ref", JSONB, nullable=True))

    op.create_table(
        "data_model_observations",
        sa.Column("id", _U, primary_key=True),
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("provider", sa.String(40), nullable=False),
        sa.Column("connection_label", sa.String(200), nullable=False),
        sa.Column("scope", JSONB, nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source_versions", JSONB, nullable=False),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("snapshot", JSONB, nullable=False),
        sa.Column("findings", JSONB, nullable=False),
        sa.Column("unsupported", JSONB, nullable=False),
        sa.Column("request_key", sa.String(100), nullable=True),
        sa.Column("created_by", _U, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True
        ),
        sa.UniqueConstraint("created_by", "request_key", name="uq_dm_observation_request"),
    )
    op.create_index("ix_data_model_observations_model_id", "data_model_observations", ["model_id"])


def downgrade() -> None:
    op.drop_index("ix_data_model_observations_model_id", table_name="data_model_observations")
    op.drop_table("data_model_observations")
    op.drop_column("data_model_relationships", "source_ref")
    op.drop_column("data_model_relationships", "parent_min_known")
    op.drop_column("data_model_keys", "source_ref")
    op.drop_column("data_model_keys", "order_verified")
    op.drop_column("data_model_attributes", "physical")
    op.drop_column("data_model_attributes", "nullable_known")
    op.drop_column("data_model_attributes", "native_type")
    op.drop_column("data_model_entities", "source_ref")
    op.drop_column("data_model_entities", "namespace")
    op.drop_constraint("ck_dm_architecture_state", "data_models", type_="check")
    op.drop_column("data_models", "architecture_state")
