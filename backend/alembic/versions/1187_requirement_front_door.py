"""EA requirements become the demand front door (fix plan Part 12).

``ea_requirements`` gains ``sponsor_id``, ``expected_outcome`` and
``decision_route`` (arb / adr / none); ``ea_requirement_decisions`` links a
requirement to the ADRs and ARB reviews that decide it. Nothing is backfilled:
existing requirements keep these empty, read as "not captured".

[FORK]

Revision ID: 1187
Revises: 1186
Create Date: 2026-12-07
"""

from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

from alembic import op

revision: str = "1187"
down_revision: Union[str, None] = "1186"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None


def upgrade() -> None:
    op.add_column(
        "ea_requirements",
        sa.Column(
            "sponsor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column("ea_requirements", sa.Column("expected_outcome", sa.Text, nullable=True))
    op.add_column("ea_requirements", sa.Column("decision_route", sa.String(8), nullable=True))
    op.create_table(
        "ea_requirement_decisions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "requirement_id",
            UUID(as_uuid=True),
            sa.ForeignKey("ea_requirements.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("decision_kind", sa.String(8), nullable=False),
        sa.Column("decision_id", UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.CheckConstraint(
            "decision_kind IN ('adr', 'arb')", name="ck_ea_requirement_decisions_kind"
        ),
        sa.UniqueConstraint(
            "requirement_id", "decision_kind", "decision_id", name="uq_ea_requirement_decision"
        ),
    )
    op.create_index(
        "ix_ea_requirement_decisions_req", "ea_requirement_decisions", ["requirement_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_ea_requirement_decisions_req", table_name="ea_requirement_decisions")
    op.drop_table("ea_requirement_decisions")
    op.drop_column("ea_requirements", "decision_route")
    op.drop_column("ea_requirements", "expected_outcome")
    op.drop_column("ea_requirements", "sponsor_id")
