"""What a relation type does about circles: prevent, warn or allow, per family.

Replaces the on/off ``forbid_cycles`` of 1196. ``allow`` for every type that did
not have it, so nothing changes until a metamodel or an administrator sets it.

Revision ID: 1197
Revises: 1196
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "1197"
down_revision: Union[str, None] = "1196"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_types = sa.table(
    "relation_types",
    sa.column("forbid_cycles", sa.Boolean()),
    sa.column("cycle_policy", sa.String()),
)


def upgrade() -> None:
    op.add_column(
        "relation_types",
        sa.Column("cycle_policy", sa.String(10), nullable=False, server_default="allow"),
    )
    op.add_column("relation_types", sa.Column("cycle_family", sa.String(40), nullable=True))
    op.execute(
        sa.update(_types).where(_types.c.forbid_cycles.is_(True)).values(cycle_policy="prevent")
    )
    op.drop_column("relation_types", "forbid_cycles")


def downgrade() -> None:
    op.add_column(
        "relation_types",
        sa.Column("forbid_cycles", sa.Boolean(), nullable=False, server_default="false"),
    )
    op.execute(
        sa.update(_types).where(_types.c.cycle_policy == "prevent").values(forbid_cycles=True)
    )
    op.drop_column("relation_types", "cycle_family")
    op.drop_column("relation_types", "cycle_policy")
