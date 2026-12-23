"""The inventory card a data model belongs to: one card, one model.

NULL for every existing model. Deleting the card for good leaves the model.

Revision ID: 1199
Revises: 1198
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "1199"
down_revision: Union[str, None] = "1198"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("data_models", sa.Column("card_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(
        "fk_data_models_card", "data_models", "cards", ["card_id"], ["id"], ondelete="SET NULL"
    )
    op.create_unique_constraint("uq_data_models_card", "data_models", ["card_id"])


def downgrade() -> None:
    op.drop_constraint("uq_data_models_card", "data_models", type_="unique")
    op.drop_constraint("fk_data_models_card", "data_models", type_="foreignkey")
    op.drop_column("data_models", "card_id")
