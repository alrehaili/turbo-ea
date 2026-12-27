"""Link a project assessment to the board review that decides it.

Revision ID: 1209
Revises: 1208
Create Date: 2026-12-27

[FORK]
"""

from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

from alembic import op

revision: str = "1209"
down_revision: Union[str, None] = "1208"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

TABLE = "architecture_assessments"
UNIQUE = "uq_architecture_assessments_review"


def upgrade() -> None:
    op.add_column(
        TABLE,
        sa.Column(
            "arb_review_id",
            UUID(as_uuid=True),
            sa.ForeignKey("arb_reviews.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_unique_constraint(UNIQUE, TABLE, ["arb_review_id"])


def downgrade() -> None:
    linked = (
        op.get_bind()
        .execute(sa.text(f"SELECT count(*) FROM {TABLE} WHERE arb_review_id IS NOT NULL"))
        .scalar()
    )
    if linked:
        raise RuntimeError(f"{linked} assessment(s) are linked to a board review.")
    op.drop_constraint(UNIQUE, TABLE, type_="unique")
    op.drop_column(TABLE, "arb_review_id")
