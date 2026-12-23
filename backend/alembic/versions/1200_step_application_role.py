"""What the application linked to a process step does for it (GovOrg, GD-31).

NULL for every existing step: nobody has said, and nothing is inferred.

Revision ID: 1200
Revises: 1199
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "1200"
down_revision: Union[str, None] = "1199"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("process_elements", sa.Column("application_role", sa.String(16), nullable=True))
    op.create_check_constraint(
        "ck_process_elements_application_role",
        "process_elements",
        "application_role IN ('supports', 'automates')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_process_elements_application_role", "process_elements", type_="check")
    op.drop_column("process_elements", "application_role")
