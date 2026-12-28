"""Conditions of a board approval, implemented and verified one by one.

Revision ID: 1210
Revises: 1209
Create Date: 2026-12-27

[FORK]
"""

from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

from alembic import op

revision: str = "1210"
down_revision: Union[str, None] = "1209"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

KIND = "ck_decision_implementations_kind"
INSTRUMENT = "ck_governance_transitions_instrument"
INSTRUMENTS = (
    "'adr', 'arb', 'exception', 'adr_impl', 'arb_impl', 'maturity', "
    "'capability', 'gap', 'assessment'"
)


def _rules(kinds: str, instruments: str) -> None:
    for name, table, rule in (
        (KIND, "decision_implementations", f"decision_kind IN ({kinds})"),
        (INSTRUMENT, "governance_transitions", f"instrument IN ({instruments})"),
    ):
        op.drop_constraint(name, table, type_="check")
        op.create_check_constraint(name, table, rule)


def _time(name: str, **kw) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), **kw)


def _user(name: str) -> sa.Column:
    return sa.Column(
        name, UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


def upgrade() -> None:
    op.create_table(
        "arb_conditions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "review_id",
            UUID(as_uuid=True),
            sa.ForeignKey("arb_reviews.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("evidence_required", sa.Text(), nullable=False),
        sa.Column("criterion", sa.String(40), nullable=True),
        _user("owner_id"),
        sa.Column("due_date", sa.Date(), nullable=False),
        _time("waived_at", nullable=True),
        _user("waived_by"),
        sa.Column("waive_reason", sa.Text(), nullable=True),
        _time("created_at", server_default=sa.func.now(), nullable=False),
        _time("updated_at", server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_arb_conditions_review", "arb_conditions", ["review_id", "position"])
    _rules("'adr', 'arb', 'arb_cond'", f"{INSTRUMENTS}, 'condition'")


def downgrade() -> None:
    held = op.get_bind().execute(sa.text("SELECT count(*) FROM arb_conditions")).scalar()
    if held:
        raise RuntimeError(f"{held} approval condition(s) exist that this downgrade would lose.")
    _rules("'adr', 'arb'", INSTRUMENTS)
    op.drop_index("ix_arb_conditions_review", table_name="arb_conditions")
    op.drop_table("arb_conditions")
