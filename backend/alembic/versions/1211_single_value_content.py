"""One field, one value, any language: drop the second-language copies (GD-50).

Destructive. It deletes ``cards.translations``, ``reference_models.name_ar``,
``reference_model_items.name_ar`` and the ``title_ar`` / ``text_ar`` /
``items_ar`` of the narrative panels, with every text in them. Nothing is moved
to another field. Card history and published reference model versions keep what
they recorded.

Revision ID: 1211
Revises: 1210
Create Date: 2026-12-28

[FORK]
"""

from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision: str = "1211"
down_revision: Union[str, None] = "1210"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

PANEL_FIELDS = ("title_ar", "text_ar", "items_ar")


def single_value(narrative: dict) -> dict:
    """The narrative without the second-language fields of its panels."""
    panels = [
        {k: v for k, v in panel.items() if k not in PANEL_FIELDS}
        for panel in narrative.get("panels") or []
    ]
    return {**narrative, "panels": panels}


def upgrade() -> None:
    models = sa.table(
        "reference_models", sa.column("id", sa.Uuid()), sa.column("narrative", JSONB())
    )
    bind = op.get_bind()
    for model_id, narrative in bind.execute(sa.select(models.c.id, models.c.narrative)).all():
        if narrative:
            bind.execute(
                models.update()
                .where(models.c.id == model_id)
                .values(narrative=single_value(narrative))
            )
    op.drop_column("reference_model_items", "name_ar")
    op.drop_column("reference_models", "name_ar")
    op.drop_column("cards", "translations")


def downgrade() -> None:
    """Restores the columns, empty. The deleted texts come back from a backup only."""
    op.add_column(
        "cards", sa.Column("translations", JSONB(), nullable=True, server_default=sa.text("'{}'"))
    )
    op.add_column("reference_models", sa.Column("name_ar", sa.String(255), nullable=True))
    op.add_column("reference_model_items", sa.Column("name_ar", sa.String(255), nullable=True))
