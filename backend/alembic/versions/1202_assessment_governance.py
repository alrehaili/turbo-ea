"""Assessment roles, delegation, target revisions and signatures (GovOrg, GD-32).

An assessment is submitted and reviewed before it is confirmed or approved; the
owner of a capability can delegate the confirmation; a gap keeps its original
target and every revision of it; each record lists who took which step.

Nothing is backfilled: a step taken before is not signed afterwards.

[FORK]

Revision ID: 1202
Revises: 1201
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "1202"
down_revision: Union[str, None] = "1201"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_SIGNED = ("capability_assessments", "architecture_gaps", "architecture_assessments")
_NEW = ("architecture_gap_targets", "assessment_delegations")


def _status_check(table: str, name: str, statuses: str) -> None:
    op.drop_constraint(name, table, type_="check")
    op.create_check_constraint(name, table, f"status IN ({statuses})")


def _user(table: str, column: str) -> None:
    op.add_column(
        table,
        sa.Column(
            column,
            sa.UUID(),
            sa.ForeignKey("users.id", ondelete="SET NULL", name=f"fk_{table}_{column}"),
            nullable=True,
        ),
    )


def upgrade() -> None:
    _status_check(
        "capability_assessments",
        "ck_capability_assessment_status",
        "'draft', 'submitted', 'reviewed', 'confirmed', 'superseded'",
    )
    _status_check(
        "architecture_assessments",
        "ck_architecture_assessments_status",
        "'draft', 'submitted', 'reviewed', 'approved', 'conditional', 'rejected', 'superseded'",
    )
    for column in ("submitted_by", "reviewed_by", "confirmed_for"):
        _user("capability_assessments", column)
    op.add_column("capability_assessments", sa.Column("submitted_at", sa.DateTime(timezone=True)))
    _user("architecture_assessments", "reviewed_by")
    for table in ("capability_assessments", "architecture_assessments"):
        op.add_column(table, sa.Column("reviewed_at", sa.DateTime(timezone=True)))
        op.add_column(table, sa.Column("review_note", sa.Text()))
    for table in _SIGNED:
        op.add_column(
            table,
            sa.Column(
                "signatures",
                postgresql.JSONB(astext_type=sa.Text()),
                server_default="[]",
                nullable=False,
            ),
        )
    op.drop_index("uq_capability_assessments_live", table_name="capability_assessments")
    op.create_index(
        "uq_capability_assessments_confirmed",
        "capability_assessments",
        ["card_id"],
        unique=True,
        postgresql_where=sa.text("status = 'confirmed'"),
    )
    op.create_index(
        "uq_capability_assessments_open",
        "capability_assessments",
        ["card_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('draft', 'submitted', 'reviewed')"),
    )
    op.create_table(
        "architecture_gap_targets",
        sa.Column("gap_id", sa.UUID(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("target_level", sa.Integer(), nullable=True),
        sa.Column("acceptance_criteria", sa.Text(), nullable=True),
        sa.Column("source", sa.String(length=300), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("proposed_by", sa.UUID(), nullable=True),
        sa.Column("proposed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_by", sa.UUID(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decision_note", sa.Text(), nullable=True),
        sa.Column(
            "signatures",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('proposed', 'approved', 'rejected')",
            name="ck_architecture_gap_targets_status",
        ),
        sa.CheckConstraint(
            "target_level BETWEEN 1 AND 5", name="ck_architecture_gap_targets_level"
        ),
        sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["gap_id"], ["architecture_gaps.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["proposed_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("gap_id", "revision", name="uq_architecture_gap_targets"),
    )
    op.create_index(
        "uq_architecture_gap_targets_open",
        "architecture_gap_targets",
        ["gap_id"],
        unique=True,
        postgresql_where=sa.text("status = 'proposed'"),
    )
    op.create_table(
        "assessment_delegations",
        sa.Column("card_id", sa.UUID(), nullable=False),
        sa.Column("owner_id", sa.UUID(), nullable=False),
        sa.Column("delegate_id", sa.UUID(), nullable=False),
        sa.Column("valid_until", sa.Date(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("owner_id <> delegate_id", name="ck_assessment_delegations_other"),
        sa.ForeignKeyConstraint(["card_id"], ["cards.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["delegate_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_assessment_delegations_card", "assessment_delegations", ["card_id"], unique=False
    )


def downgrade() -> None:
    bind = op.get_bind()
    used = 0
    for name in (*_SIGNED, *_NEW):
        used += bind.execute(sa.select(sa.func.count()).select_from(sa.table(name))).scalar()
    if used:
        raise RuntimeError(
            f"{used} assessment or gap record(s) exist; downgrading would erase who signed them."
        )
    for name in reversed(_NEW):
        op.drop_table(name)
    op.drop_index("uq_capability_assessments_open", table_name="capability_assessments")
    op.drop_index("uq_capability_assessments_confirmed", table_name="capability_assessments")
    op.create_index(
        "uq_capability_assessments_live",
        "capability_assessments",
        ["card_id", "status"],
        unique=True,
        postgresql_where=sa.text("status <> 'superseded'"),
    )
    for table in _SIGNED:
        op.drop_column(table, "signatures")
    for table in ("architecture_assessments", "capability_assessments"):
        for column in ("review_note", "reviewed_at", "reviewed_by"):
            op.drop_column(table, column)
    for column in ("confirmed_for", "submitted_at", "submitted_by"):
        op.drop_column("capability_assessments", column)
    _status_check(
        "architecture_assessments",
        "ck_architecture_assessments_status",
        "'draft', 'submitted', 'approved', 'conditional', 'rejected', 'superseded'",
    )
    _status_check(
        "capability_assessments",
        "ck_capability_assessment_status",
        "'draft', 'confirmed', 'superseded'",
    )
