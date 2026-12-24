"""What a shape of a process flow stands for: a task's Activity, a lane's Role (GovOrg).

Both are empty for every existing element: a diagram drawn before says nothing, and
nothing is inferred. They are references of the diagram, not relationships.

Revision ID: 1207
Revises: 1206
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "1207"
down_revision: Union[str, None] = "1206"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = ("activity_id", "role_id")


def upgrade() -> None:
    for column in COLUMNS:
        op.add_column(
            "process_elements",
            sa.Column(
                column,
                sa.UUID(as_uuid=True),
                sa.ForeignKey(
                    "cards.id", ondelete="SET NULL", name=f"fk_process_elements_{column}"
                ),
                nullable=True,
            ),
        )


def downgrade() -> None:
    for column in COLUMNS:
        # The foreign key goes with its column. Dropping it by name fails on a new
        # database, where the tables come from the models and Postgres named it.
        op.drop_column("process_elements", column)
