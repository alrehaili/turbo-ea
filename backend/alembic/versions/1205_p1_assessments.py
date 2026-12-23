"""Let an architecture assessment hold the P1 kinds of GovOrg (WP4.1).

Application overlap compares two cards and ends in a recommendation, so the
assessment gets the second card and the recommendation.

[FORK]

Revision ID: 1205
Revises: 1204
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

from alembic import op

revision: str = "1205"
down_revision: Union[str, None] = "1204"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLE = "architecture_assessments"
_KIND = "ck_architecture_assessments_kind"
_RECOMMENDATION = "ck_architecture_assessments_recommendation"
_BEFORE = "'standards', 'project_alignment', 'dga_evidence'"


def _kinds(kinds: str) -> None:
    op.drop_constraint(_KIND, _TABLE, type_="check")
    op.create_check_constraint(_KIND, _TABLE, f"kind IN ({kinds})")


def upgrade() -> None:
    _kinds(f"{_BEFORE}, 'application_overlap', 'open_source', 'security_alignment', 'ai_readiness'")
    op.add_column(
        _TABLE,
        sa.Column(
            "related_card_id",
            UUID(as_uuid=True),
            sa.ForeignKey("cards.id", ondelete="CASCADE"),
            nullable=True,
        ),
    )
    op.add_column(_TABLE, sa.Column("recommendation", sa.String(16), nullable=True))
    op.create_check_constraint(
        _RECOMMENDATION,
        _TABLE,
        "recommendation IN ('reuse', 'integrate', 'consolidate', 'retain')",
    )
    op.create_index("ix_architecture_assessments_related", _TABLE, ["related_card_id"])


def downgrade() -> None:
    # Refused while one of the new kinds is recorded: a downgrade never deletes one.
    _kinds(_BEFORE)
    op.drop_index("ix_architecture_assessments_related", table_name=_TABLE)
    op.drop_constraint(_RECOMMENDATION, _TABLE, type_="check")
    op.drop_column(_TABLE, "recommendation")
    op.drop_column(_TABLE, "related_card_id")
