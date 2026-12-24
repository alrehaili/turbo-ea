"""Let an architecture assessment hold the DGA evidence pack (GovOrg, FC05-23).

[FORK]

Revision ID: 1204
Revises: 1203
"""

from typing import Sequence, Union

from alembic import op

revision: str = "1204"
down_revision: Union[str, None] = "1203"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLE = "architecture_assessments"
_NAME = "ck_architecture_assessments_kind"


def _kinds(kinds: str) -> None:
    op.drop_constraint(_NAME, _TABLE, type_="check")
    op.create_check_constraint(_NAME, _TABLE, f"kind IN ({kinds})")


def upgrade() -> None:
    _kinds("'standards', 'project_alignment', 'dga_evidence'")


def downgrade() -> None:
    # Refused while a pack is recorded: a downgrade never deletes one.
    _kinds("'standards', 'project_alignment'")
