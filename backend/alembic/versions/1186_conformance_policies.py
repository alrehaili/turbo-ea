"""Versioned conformance policies (fix plan Part 08).

Creates ``conformance_policies`` and inserts the v1 baseline as the active
policy. Conformance is evaluated read-only from these rules and is kept apart
from card completeness (``cards.data_quality``), which this migration does not
touch. Rules naming a card type, field or relation type an install does not
have are reported as not applicable, never as failures.

[FORK]

Revision ID: 1186
Revises: 1185
Create Date: 2026-12-07
"""

import uuid
from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from alembic import op

revision: str = "1186"
down_revision: Union[str, None] = "1185"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

_CORE_TYPES = ("Application", "BusinessCapability", "DataObject", "Interface", "ITComponent")

# Copy of app.services.conformance.BASELINE_RULES at this revision.
BASELINE_RULES = [
    rule
    for t in _CORE_TYPES
    for rule in (
        {
            "id": f"{t}.description",
            "card_type": t,
            "kind": "required_field",
            "field": "description",
        },
        {"id": f"{t}.owner", "card_type": t, "kind": "owner"},
        {"id": f"{t}.freshness", "card_type": t, "kind": "freshness", "max_age_days": 365},
    )
] + [
    {
        "id": "Application.criticality",
        "card_type": "Application",
        "kind": "controlled_value",
        "field": "businessCriticality",
    },
    {
        "id": "Application.capability",
        "card_type": "Application",
        "kind": "relation",
        "relation_type": "relAppToBC",
    },
]


def upgrade() -> None:
    op.create_table(
        "conformance_policies",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("version", sa.Integer, nullable=False, unique=True),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("description", sa.Text, nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="draft"),
        sa.Column("effective_from", sa.Date, nullable=True),
        sa.Column("rules", JSONB, nullable=False, server_default="[]"),
        sa.Column(
            "created_by",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    table = sa.table(
        "conformance_policies",
        sa.column("id", UUID(as_uuid=True)),
        sa.column("version", sa.Integer),
        sa.column("name", sa.Text),
        sa.column("description", sa.Text),
        sa.column("status", sa.String),
        sa.column("effective_from", sa.Date),
        sa.column("rules", JSONB),
    )
    op.bulk_insert(
        table,
        [
            {
                "id": uuid.uuid4(),
                "version": 1,
                "name": "Baseline v1",
                "description": "Shipped baseline: description, owner and yearly review on the "
                "core building blocks; criticality and capability link on applications.",
                "status": "active",
                "effective_from": None,
                "rules": BASELINE_RULES,
            }
        ],
    )


def downgrade() -> None:
    op.drop_table("conformance_policies")
