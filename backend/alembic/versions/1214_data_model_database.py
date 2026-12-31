"""The database engine and name a physical data model is designed for.

[FORK]

Two nullable text columns, empty for every existing model.

Revision ID: 1214
Revises: 193
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "1214"
down_revision: Union[str, None] = "193"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("data_models", sa.Column("database_engine", sa.String(100), nullable=True))
    op.add_column("data_models", sa.Column("database_name", sa.String(200), nullable=True))


def downgrade() -> None:
    op.drop_column("data_models", "database_name")
    op.drop_column("data_models", "database_engine")
