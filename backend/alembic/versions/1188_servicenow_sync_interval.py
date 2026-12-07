"""Each ServiceNow connection may set its own sync cadence (fix plan Part 10).

``servicenow_connections.sync_interval_days``: days without a successful sync
before the source reads stale. NULL keeps the shared 7-day rule.

[FORK]

Revision ID: 1188
Revises: 1187
Create Date: 2026-12-07
"""

from typing import Union

import sqlalchemy as sa

from alembic import op

revision: str = "1188"
down_revision: Union[str, None] = "1187"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None


def upgrade() -> None:
    op.add_column(
        "servicenow_connections",
        sa.Column("sync_interval_days", sa.Integer, nullable=True),
    )


def downgrade() -> None:
    op.drop_column("servicenow_connections", "sync_interval_days")
