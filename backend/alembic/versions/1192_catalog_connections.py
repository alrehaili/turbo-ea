"""Catalog connections (OpenMetadata, read-only).

One row per configured metadata catalog: an origin the operator allows
(``CATALOG_ALLOWED_ORIGINS``), an encrypted bot token and the server-side
scope allowlist. Instance-local: never in a workspace bundle.

Downgrade drops the table and every connection in it, the encrypted token
included. Note each connection's settings first; an administrator re-enters
them (and the token) after an upgrade.

Revision ID: 1192
Revises: 1191
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from alembic import op

revision: str = "1192"
down_revision: Union[str, None] = "1191"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "catalog_connections",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("provider", sa.String(30), nullable=False, server_default="openmetadata"),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("base_url", sa.String(500), nullable=False),
        sa.Column("credentials", JSONB, nullable=True),
        sa.Column("scope", JSONB, nullable=True),
        sa.Column("timeout_seconds", sa.Integer, nullable=False, server_default="15"),
        sa.Column("max_tables", sa.Integer, nullable=False, server_default="50"),
        sa.Column("enabled", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("last_check_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_check_status", sa.String(20), nullable=True),
        sa.Column("last_check_error", sa.Text, nullable=True),
        sa.Column("api_version", sa.String(50), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True
        ),
        sa.CheckConstraint("provider IN ('openmetadata')", name="ck_catalog_provider"),
        sa.CheckConstraint("timeout_seconds BETWEEN 1 AND 60", name="ck_catalog_timeout_range"),
        sa.CheckConstraint("max_tables BETWEEN 1 AND 1000", name="ck_catalog_max_tables"),
    )


def downgrade() -> None:
    op.drop_table("catalog_connections")
