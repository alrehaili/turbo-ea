"""Per-model access for the Data Model Designer.

A model has an owner and an access mode. ``open`` (the default, and what every
existing model keeps) leaves it to the ``data_models.*`` permissions, as
before; ``restricted`` limits it to its owner, the people it is shared with
(``data_model_shares``, View or Edit) and administrators. The owner starts as
the model's creator.

Revision ID: 1191
Revises: 1190
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

from alembic import op

revision: str = "1191"
down_revision: Union[str, None] = "1190"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_U = UUID(as_uuid=True)


def upgrade() -> None:
    op.add_column(
        "data_models",
        sa.Column(
            "owner_id",
            _U,
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "data_models",
        sa.Column("access", sa.String(20), nullable=False, server_default="open"),
    )
    op.create_check_constraint("ck_dm_access", "data_models", "access IN ('open','restricted')")
    op.create_index("ix_data_models_owner_id", "data_models", ["owner_id"])
    models = sa.table("data_models", sa.column("owner_id", _U), sa.column("created_by", _U))
    op.execute(models.update().values(owner_id=models.c.created_by))

    op.create_table(
        "data_model_shares",
        sa.Column("id", _U, primary_key=True),
        sa.Column(
            "model_id",
            _U,
            sa.ForeignKey("data_models.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("user_id", _U, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("level", sa.String(10), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True
        ),
        sa.CheckConstraint("level IN ('view','edit')", name="ck_dm_share_level"),
        sa.UniqueConstraint("model_id", "user_id", name="uq_dm_share_user"),
    )
    op.create_index("ix_data_model_shares_user_id", "data_model_shares", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_data_model_shares_user_id", table_name="data_model_shares")
    op.drop_table("data_model_shares")
    op.drop_index("ix_data_models_owner_id", table_name="data_models")
    op.drop_constraint("ck_dm_access", "data_models", type_="check")
    op.drop_column("data_models", "access")
    op.drop_column("data_models", "owner_id")
