"""Relation types that may not form a circle, such as Replaces.

False for every existing type, so nothing changes until a metamodel sets it.

Revision ID: 1196
Revises: 1195
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "1196"
down_revision: Union[str, None] = "1195"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "relation_types",
        sa.Column("forbid_cycles", sa.Boolean(), nullable=False, server_default="false"),
    )


def downgrade() -> None:
    op.drop_column("relation_types", "forbid_cycles")
