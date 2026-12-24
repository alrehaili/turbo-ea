"""Migration 1183: governance_transitions accepts the ``maturity`` instrument."""

import importlib.util
from pathlib import Path

from app.models.governance_transition import INSTRUMENTS, GovernanceTransition

_VERSIONS = Path(__file__).resolve().parents[2] / "alembic" / "versions"


def _migration(name: str):
    spec = importlib.util.spec_from_file_location(f"mig{name}", _VERSIONS / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


mig = _migration("1183_maturity_assessment_history")
latest = _migration("1201_assessment_and_gap_store")


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("1183", "185")


def test_migration_constraint_matches_the_model():
    """The model's CHECK (what create_all builds) and the last migration of it agree."""
    model_check = next(
        c.sqltext.text
        for c in GovernanceTransition.__table__.constraints
        if getattr(c, "name", None) == "ck_governance_transitions_instrument"
    )
    # 1201 widened the list again; it starts from what 1183 left.
    assert latest._OLD_INSTRUMENTS == mig._NEW_INSTRUMENTS
    assert model_check == latest._NEW_INSTRUMENTS
    for instrument in INSTRUMENTS:
        assert f"'{instrument}'" in latest._NEW_INSTRUMENTS
    assert "'maturity'" in mig._NEW_INSTRUMENTS
    assert "'maturity'" not in mig._OLD_INSTRUMENTS
