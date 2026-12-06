"""Migration 1183: governance_transitions accepts the ``maturity`` instrument."""

import importlib.util
from pathlib import Path

from app.models.governance_transition import INSTRUMENTS, GovernanceTransition

_MIG_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "1183_maturity_assessment_history.py"
)
_spec = importlib.util.spec_from_file_location("mig1183", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mig)


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("1183", "185")


def test_migration_constraint_matches_the_model():
    """The model's CHECK (what create_all builds) and the migration agree."""
    model_check = next(
        c.sqltext.text
        for c in GovernanceTransition.__table__.constraints
        if getattr(c, "name", None) == "ck_governance_transitions_instrument"
    )
    assert model_check == mig._NEW_INSTRUMENTS
    for instrument in INSTRUMENTS:
        assert f"'{instrument}'" in mig._NEW_INSTRUMENTS
    assert "'maturity'" not in mig._OLD_INSTRUMENTS
