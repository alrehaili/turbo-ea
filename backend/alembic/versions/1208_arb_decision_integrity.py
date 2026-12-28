"""Board decisions: decision date, recording, replacement and void.

Additive. No value is filled in: nobody recorded on which day an existing decision
was taken, so ``decided_on`` stays empty and readers use the entry date.

Revision ID: 1208
Revises: 1207
Create Date: 2026-12-27

[FORK]
"""

from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from alembic import op

revision: str = "1208"
down_revision: Union[str, None] = "1207"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

TABLE = "arb_reviews"
CHECKS = {
    "ck_arb_reviews_status": (
        "status IN ('scheduled', 'deferred', 'recorded', 'approved', 'conditional', 'rejected')"
    ),
    "ck_arb_reviews_origin": "origin IS NULL OR origin IN ('decided', 'recorded')",
    "ck_arb_reviews_supersede_kind": (
        "supersede_kind IS NULL OR supersede_kind IN ('replacement', 'correction')"
    ),
    "ck_arb_reviews_replaced_kind": (
        "replaced_kind IS NULL OR replaced_kind IN ('replacement', 'correction')"
    ),
    "ck_arb_reviews_earlier_approval": (
        "earlier_approval IS NULL OR earlier_approval IN ('remains_valid', 'no_longer_valid')"
    ),
}


def _user(name: str) -> sa.Column:
    return sa.Column(
        name, UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


def _columns() -> list[sa.Column]:
    return [
        sa.Column("decided_on", sa.Date(), nullable=True),
        sa.Column("origin", sa.String(12), nullable=True),
        sa.Column("decision_makers", JSONB(), nullable=False, server_default="[]"),
        _user("recorded_by"),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=True),
        _user("confirmed_by"),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("committee", sa.String(200), nullable=True),
        sa.Column("meeting_date", sa.Date(), nullable=True),
        sa.Column("participants", sa.Text(), nullable=True),
        sa.Column("minutes_reference", sa.String(300), nullable=True),
        sa.Column("decision_evidence", JSONB(), nullable=False, server_default="[]"),
        sa.Column("proposed", JSONB(), nullable=True),
        sa.Column(
            "supersedes_id",
            UUID(as_uuid=True),
            sa.ForeignKey("arb_reviews.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("supersede_kind", sa.String(16), nullable=True),
        sa.Column("earlier_approval", sa.String(16), nullable=True),
        sa.Column("replaced_on", sa.Date(), nullable=True),
        sa.Column("replaced_kind", sa.String(16), nullable=True),
        sa.Column("voided_at", sa.DateTime(timezone=True), nullable=True),
        _user("voided_by"),
        sa.Column("void_reason", sa.Text(), nullable=True),
    ]


def upgrade() -> None:
    for column in _columns():
        op.add_column(TABLE, column)
    for name, rule in CHECKS.items():
        op.create_check_constraint(name, TABLE, rule)
    op.create_index("ix_arb_reviews_supersedes_id", TABLE, ["supersedes_id"])


def downgrade() -> None:
    """Refuses while a record exists that the earlier version cannot hold."""
    in_use = (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT count(*) FROM arb_reviews WHERE status IN ('conditional', 'recorded')"
                " OR origin = 'recorded' OR replaced_on IS NOT NULL OR voided_at IS NOT NULL"
            )
        )
        .scalar()
    )
    if in_use:
        raise RuntimeError(f"{in_use} board decision(s) exist that this downgrade would lose.")
    op.drop_index("ix_arb_reviews_supersedes_id", table_name=TABLE)
    for name in reversed(CHECKS):
        op.drop_constraint(name, TABLE, type_="check")
    for column in reversed(_columns()):
        op.drop_column(TABLE, column.name)
