"""What a relation type is for: the group it is listed under on a card.

NULL for every existing type, which keeps today's ungrouped list. A metamodel
or an administrator sets it (``app/core/relation_purposes.py``).

Revision ID: 1198
Revises: 1197
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "1198"
down_revision: Union[str, None] = "1197"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("relation_types", sa.Column("purpose", sa.String(40), nullable=True))


def downgrade() -> None:
    op.drop_column("relation_types", "purpose")
