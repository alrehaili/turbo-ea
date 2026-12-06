"""Maturity assessments record their status history (fix plan Part 04).

``governance_transitions`` gains the instrument ``maturity``: every move of a
maturity assessment between ``draft``, ``submitted`` and ``approved`` is now
recorded with its actor and, for a re-opened approval, the reason. Nothing is
backfilled — an assessment approved before this migration has no rows and
reads "lifecycle not recorded", exactly like the other instruments (D-34).

Downgrade refuses while any maturity transition exists, since dropping the
instrument would erase recorded approval history.

[FORK]

Revision ID: 1183
Revises: 185
Create Date: 2026-12-06
"""

from typing import Union

import sqlalchemy as sa

from alembic import op

revision: str = "1183"
down_revision: Union[str, None] = "185"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

_OLD_INSTRUMENTS = "instrument IN ('adr', 'arb', 'exception', 'adr_impl', 'arb_impl')"
_NEW_INSTRUMENTS = "instrument IN ('adr', 'arb', 'exception', 'adr_impl', 'arb_impl', 'maturity')"


def upgrade() -> None:
    op.drop_constraint(
        "ck_governance_transitions_instrument", "governance_transitions", type_="check"
    )
    op.create_check_constraint(
        "ck_governance_transitions_instrument", "governance_transitions", _NEW_INSTRUMENTS
    )


def downgrade() -> None:
    in_use = (
        op.get_bind()
        .execute(
            sa.text("SELECT count(*) FROM governance_transitions WHERE instrument = 'maturity'")
        )
        .scalar()
    )
    if in_use:
        raise RuntimeError(
            f"{in_use} maturity assessment transition(s) exist; "
            "downgrading would erase that approval history."
        )
    op.drop_constraint(
        "ck_governance_transitions_instrument", "governance_transitions", type_="check"
    )
    op.create_check_constraint(
        "ck_governance_transitions_instrument", "governance_transitions", _OLD_INSTRUMENTS
    )
