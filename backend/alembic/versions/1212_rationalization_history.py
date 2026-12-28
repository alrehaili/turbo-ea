"""History of rationalization assessments and their decisions.

Revision ID: 1212
Revises: 1211
Create Date: 2026-12-28

[FORK]
"""

from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from alembic import op

revision: str = "1212"
down_revision: Union[str, None] = "1211"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

TABLE = "rationalization_history"


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "assessment_id",
            UUID(as_uuid=True),
            sa.ForeignKey("rationalization_assessments.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "card_id",
            UUID(as_uuid=True),
            sa.ForeignKey("cards.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("action", sa.String(40), nullable=False),
        sa.Column("changes", JSONB(), nullable=True),
        sa.Column(
            "actor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.clock_timestamp(),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_rationalization_history_assessment", TABLE, ["assessment_id", "occurred_at"]
    )


def downgrade() -> None:
    op.drop_table(TABLE)
