"""Where a technology standard applies, and what an exception is limited to.

``standard_applicability`` scopes a standard by product or category, version,
usage role, environment and dates (GovOrg, FC05-11). An exception can be limited to
one product, version, role and environment; existing ones stay unlimited.

[FORK]

Revision ID: 1203
Revises: 1202
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "1203"
down_revision: Union[str, None] = "1202"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_LIMITS = ("product_version", "usage_role", "environment")


def upgrade() -> None:
    op.create_table(
        "standard_applicability",
        sa.Column("standard_id", sa.UUID(), nullable=False),
        sa.Column("product_id", sa.UUID(), nullable=True),
        sa.Column("product_category", sa.String(length=60), nullable=True),
        sa.Column("version_from", sa.String(length=60), nullable=True),
        sa.Column("version_to", sa.String(length=60), nullable=True),
        sa.Column("usage_role", sa.String(length=60), nullable=True),
        sa.Column("environment", sa.String(length=60), nullable=True),
        sa.Column("valid_from", sa.Date(), nullable=True),
        sa.Column("valid_to", sa.Date(), nullable=True),
        sa.Column("excluded", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "(product_id IS NULL) <> (product_category IS NULL)",
            name="ck_standard_applicability_target",
        ),
        sa.ForeignKeyConstraint(["product_id"], ["cards.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["standard_id"], ["tech_standards.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_standard_applicability_product", "standard_applicability", ["product_id"], unique=False
    )
    op.create_index(
        "ix_standard_applicability_standard",
        "standard_applicability",
        ["standard_id"],
        unique=False,
    )
    op.add_column(
        "tech_standard_exceptions",
        sa.Column(
            "product_id",
            sa.UUID(),
            sa.ForeignKey(
                "cards.id", ondelete="RESTRICT", name="fk_tech_standard_exceptions_product_id"
            ),
            nullable=True,
        ),
    )
    for column in _LIMITS:
        op.add_column("tech_standard_exceptions", sa.Column(column, sa.String(60)))


def downgrade() -> None:
    bind = op.get_bind()
    exceptions = sa.table(
        "tech_standard_exceptions",
        sa.column("product_id", sa.UUID()),
        *(sa.column(name, sa.String) for name in _LIMITS),
    )
    limited = sa.or_(
        exceptions.c.product_id.is_not(None), *(exceptions.c[name].is_not(None) for name in _LIMITS)
    )
    used = bind.execute(sa.select(sa.func.count()).select_from(exceptions).where(limited)).scalar()
    if used:
        raise RuntimeError(
            f"{used} exception(s) are limited in scope; downgrading would widen them."
        )
    for column in (*reversed(_LIMITS), "product_id"):
        op.drop_column("tech_standard_exceptions", column)
    op.drop_table("standard_applicability")
