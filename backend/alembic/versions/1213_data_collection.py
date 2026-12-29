"""Rounds, assignments and returned files of the tracked data collection (GovOrg, GD-51).

[FORK]

Revision ID: 1213
Revises: 1212
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from alembic import op

revision: str = "1213"
down_revision: Union[str, None] = "1212"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _id_and_times() -> list[sa.Column]:
    return [
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        *(
            sa.Column(
                name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            )
            for name in ("created_at", "updated_at")
        ),
    ]


def _user(name: str) -> sa.Column:
    return sa.Column(
        name, UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


def upgrade() -> None:
    op.create_table(
        "collection_rounds",
        *_id_and_times(),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=False),
        _user("created_by"),
    )
    op.create_table(
        "collection_assignments",
        *_id_and_times(),
        sa.Column(
            "round_id",
            UUID(as_uuid=True),
            sa.ForeignKey("collection_rounds.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "unit_card_id",
            UUID(as_uuid=True),
            sa.ForeignKey("cards.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("type_keys", JSONB(), nullable=False),
        sa.Column("content", sa.String(16), nullable=False),
        sa.Column("include_unowned", sa.Boolean(), nullable=False),
        _user("contact_user_id"),
        sa.Column("contact_name", sa.String(200), nullable=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("comment", sa.Text(), nullable=True),
        *(
            sa.Column(name, sa.DateTime(timezone=True), nullable=True)
            for name in ("sent_at", "returned_at", "imported_at", "ended_at")
        ),
        sa.Column("reminded_on", sa.Date(), nullable=True),
        sa.Column("created_count", sa.Integer(), nullable=True),
        sa.Column("updated_count", sa.Integer(), nullable=True),
        _user("created_by"),
        sa.CheckConstraint(
            "status IN ('draft', 'sent', 'returned', 'imported', 'closed', 'cancelled')",
            name="ck_collection_assignments_status",
        ),
        sa.CheckConstraint(
            "content IN ('current', 'blank')", name="ck_collection_assignments_content"
        ),
    )
    for column in ("round_id", "unit_card_id", "contact_user_id"):
        op.create_index(f"ix_collection_assignments_{column}", "collection_assignments", [column])
    op.create_table(
        "collection_files",
        *_id_and_times(),
        sa.Column(
            "assignment_id",
            UUID(as_uuid=True),
            sa.ForeignKey("collection_assignments.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        _user("uploaded_by"),
    )


def downgrade() -> None:
    op.drop_table("collection_files")
    op.drop_table("collection_assignments")
    op.drop_table("collection_rounds")
