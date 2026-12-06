"""Approved decisions record an implementation disposition (fix plan Part 06).

``decision_implementations`` gains ``disposition`` (``required`` /
``not_required``), the reason given for ``not_required``, and who recorded it
and when. Nothing is backfilled: a decision approved before this migration
keeps ``disposition`` NULL, which reads "not yet assessed" — it is never
guessed to need, or not need, implementation.

[FORK]

Revision ID: 1184
Revises: 1183
Create Date: 2026-12-06
"""

from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

from alembic import op

revision: str = "1184"
down_revision: Union[str, None] = "1183"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None


def upgrade() -> None:
    op.add_column(
        "decision_implementations", sa.Column("disposition", sa.String(16), nullable=True)
    )
    op.add_column(
        "decision_implementations", sa.Column("disposition_reason", sa.Text(), nullable=True)
    )
    op.add_column(
        "decision_implementations",
        sa.Column(
            "disposition_by",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "decision_implementations",
        sa.Column("disposition_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_check_constraint(
        "ck_decision_implementations_disposition",
        "decision_implementations",
        "disposition IS NULL OR disposition IN ('required', 'not_required')",
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_decision_implementations_disposition", "decision_implementations", type_="check"
    )
    op.drop_column("decision_implementations", "disposition_at")
    op.drop_column("decision_implementations", "disposition_by")
    op.drop_column("decision_implementations", "disposition_reason")
    op.drop_column("decision_implementations", "disposition")
