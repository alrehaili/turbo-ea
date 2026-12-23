"""Assessment and gap store of the GovOrg metamodel (WP3.2, FC05-04 / FC05-05).

Capability assessments, architecture gaps with their projects, and the shared
store of architecture assessments. ``governance_transitions`` accepts the three
new instruments. Nothing is backfilled: a maturity value typed on a card before
was confirmed by nobody. The new permissions reach the roles of a new database;
on an existing one an administrator grants them.

Downgrade refuses while any record exists.

[FORK]

Revision ID: 1201
Revises: 1200
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "1201"
down_revision: Union[str, None] = "1200"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_OLD_INSTRUMENTS = "instrument IN ('adr', 'arb', 'exception', 'adr_impl', 'arb_impl', 'maturity')"
_NEW_INSTRUMENTS = (
    "instrument IN ('adr', 'arb', 'exception', 'adr_impl', 'arb_impl', 'maturity', "
    "'capability', 'gap', 'assessment')"
)
_TABLES = (
    "capability_assessments",
    "architecture_gaps",
    "architecture_gap_projects",
    "architecture_assessments",
    "architecture_assessment_items",
)


def _instruments(condition: str) -> None:
    op.drop_constraint(
        "ck_governance_transitions_instrument", "governance_transitions", type_="check"
    )
    op.create_check_constraint(
        "ck_governance_transitions_instrument", "governance_transitions", condition
    )


def upgrade() -> None:
    _instruments(_NEW_INSTRUMENTS)
    op.create_table(
        "capability_assessments",
        sa.Column("card_id", sa.UUID(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("assessed_on", sa.Date(), nullable=False),
        sa.Column("scope", sa.Text(), nullable=False),
        sa.Column("rule_version", sa.String(length=60), nullable=False),
        sa.Column("current_level", sa.Integer(), nullable=True),
        sa.Column("current_coverage", sa.String(length=16), nullable=False),
        sa.Column("evidence", sa.Text(), nullable=True),
        sa.Column("process_count", sa.Integer(), nullable=True),
        sa.Column("application_count", sa.Integer(), nullable=True),
        sa.Column("target_level", sa.Integer(), nullable=True),
        sa.Column("target_criteria", sa.Text(), nullable=True),
        sa.Column("target_source", sa.String(length=300), nullable=True),
        sa.Column("target_proposed_by", sa.UUID(), nullable=True),
        sa.Column("target_approved_by", sa.UUID(), nullable=True),
        sa.Column("target_approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("confirmed_by", sa.UUID(), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "current_coverage IN ('met', 'partially_met', 'not_met', 'not_assessed', 'not_applicable')",
            name="ck_capability_assessment_coverage",
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'confirmed', 'superseded')", name="ck_capability_assessment_status"
        ),
        sa.CheckConstraint(
            "current_level BETWEEN 1 AND 5", name="ck_capability_assessment_current_level"
        ),
        sa.CheckConstraint(
            "target_level BETWEEN 1 AND 5", name="ck_capability_assessment_target_level"
        ),
        sa.ForeignKeyConstraint(["card_id"], ["cards.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["confirmed_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["target_approved_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["target_proposed_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_capability_assessments_card",
        "capability_assessments",
        ["card_id", "assessed_on"],
        unique=False,
    )
    op.create_index(
        "uq_capability_assessments_live",
        "capability_assessments",
        ["card_id", "status"],
        unique=True,
        postgresql_where=sa.text("status <> 'superseded'"),
    )
    op.create_table(
        "architecture_gaps",
        sa.Column("reference", sa.String(length=20), nullable=False),
        sa.Column("card_id", sa.UUID(), nullable=False),
        sa.Column("basis", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("assessment_id", sa.UUID(), nullable=False),
        sa.Column("current_level", sa.Integer(), nullable=True),
        sa.Column("target_level", sa.Integer(), nullable=True),
        sa.Column("current_coverage", sa.String(length=16), nullable=False),
        sa.Column("acceptance_criteria", sa.Text(), nullable=True),
        sa.Column("finding", sa.Text(), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("closure_assessment_id", sa.UUID(), nullable=True),
        sa.Column("closure_evidence", sa.Text(), nullable=True),
        sa.Column("submitted_by", sa.UUID(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by", sa.UUID(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("basis IN ('maturity', 'coverage')", name="ck_architecture_gaps_basis"),
        sa.CheckConstraint(
            "status IN ('open', 'closure_submitted', 'closed', 'withdrawn')",
            name="ck_architecture_gaps_status",
        ),
        sa.ForeignKeyConstraint(
            ["assessment_id"], ["capability_assessments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["card_id"], ["cards.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["closure_assessment_id"], ["capability_assessments.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["submitted_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("reference"),
    )
    op.create_index("ix_architecture_gaps_card", "architecture_gaps", ["card_id"], unique=False)
    op.create_index("ix_architecture_gaps_status", "architecture_gaps", ["status"], unique=False)
    op.create_index(
        "uq_architecture_gaps_live",
        "architecture_gaps",
        ["card_id", "basis"],
        unique=True,
        postgresql_where=sa.text("status IN ('open', 'closure_submitted')"),
    )
    op.create_table(
        "architecture_gap_projects",
        sa.Column("gap_id", sa.UUID(), nullable=False),
        sa.Column("project_id", sa.UUID(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["gap_id"], ["architecture_gaps.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["project_id"], ["cards.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("gap_id", "project_id", name="uq_architecture_gap_projects"),
    )
    op.create_index(
        "ix_architecture_gap_projects_project",
        "architecture_gap_projects",
        ["project_id"],
        unique=False,
    )
    op.create_table(
        "architecture_assessments",
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("subject_card_id", sa.UUID(), nullable=True),
        sa.Column("scope", sa.Text(), nullable=False),
        sa.Column("as_of", sa.Date(), nullable=False),
        sa.Column("rule_version", sa.String(length=60), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("submitted_by", sa.UUID(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by", sa.UUID(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decision_note", sa.Text(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "kind IN ('standards', 'project_alignment')", name="ck_architecture_assessments_kind"
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'submitted', 'approved', 'conditional', 'rejected', 'superseded')",
            name="ck_architecture_assessments_status",
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["subject_card_id"], ["cards.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["submitted_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_architecture_assessments_kind",
        "architecture_assessments",
        ["kind", "status"],
        unique=False,
    )
    op.create_index(
        "ix_architecture_assessments_subject",
        "architecture_assessments",
        ["subject_card_id"],
        unique=False,
    )
    op.create_table(
        "architecture_assessment_items",
        sa.Column("assessment_id", sa.UUID(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("criterion", sa.String(length=300), nullable=False),
        sa.Column("card_id", sa.UUID(), nullable=True),
        sa.Column("result", sa.String(length=20), nullable=False),
        sa.Column("exception_id", sa.UUID(), nullable=True),
        sa.Column("evidence", sa.Text(), nullable=True),
        sa.Column("recorded_by", sa.UUID(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "result IN ('compliant', 'non_compliant', 'approved_exception', 'not_assessed', 'not_applicable')",
            name="ck_architecture_assessment_items_result",
        ),
        sa.ForeignKeyConstraint(
            ["assessment_id"], ["architecture_assessments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["card_id"], ["cards.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["exception_id"], ["tech_standard_exceptions.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["recorded_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_architecture_assessment_items_assessment",
        "architecture_assessment_items",
        ["assessment_id", "sort_order"],
        unique=False,
    )
    op.create_index(
        "ix_architecture_assessment_items_card",
        "architecture_assessment_items",
        ["card_id"],
        unique=False,
    )


def downgrade() -> None:
    bind = op.get_bind()
    transitions = sa.table("governance_transitions", sa.column("instrument", sa.String))
    used = bind.execute(
        sa.select(sa.func.count())
        .select_from(transitions)
        .where(transitions.c.instrument.in_(("capability", "gap", "assessment")))
    ).scalar()
    for name in _TABLES:
        used += bind.execute(sa.select(sa.func.count()).select_from(sa.table(name))).scalar()
    if used:
        raise RuntimeError(
            f"{used} assessment or gap record(s) exist; downgrading would erase them."
        )
    for name in reversed(_TABLES):
        op.drop_table(name)
    _instruments(_OLD_INSTRUMENTS)
