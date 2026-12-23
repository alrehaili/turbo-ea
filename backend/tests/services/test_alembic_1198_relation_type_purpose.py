"""Migration 1198 adds ``relation_types.purpose``."""

from __future__ import annotations

import importlib.util
from pathlib import Path

from app.models.relation_type import RelationType

_PATH = (
    Path(__file__).resolve().parents[2] / "alembic" / "versions" / "1198_relation_type_purpose.py"
)
_spec = importlib.util.spec_from_file_location("mig1198", _PATH)
assert _spec and _spec.loader
mig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mig)


def test_the_column_matches_the_model_and_goes_again(monkeypatch):
    calls: list[tuple] = []
    monkeypatch.setattr(mig.op, "add_column", lambda table, col: calls.append((table, col)))
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: calls.append((table, name)))
    mig.upgrade()
    mig.downgrade()
    model = RelationType.__table__.c.purpose
    (table, column), dropped = calls
    assert (mig.revision, mig.down_revision) == ("1198", "1197")
    assert (table, column.name) == ("relation_types", "purpose")
    assert (column.nullable, column.type.length) == (True, model.type.length)
    assert dropped == ("relation_types", "purpose")
