"""Migration 1196 adds ``relation_types.forbid_cycles``, off for every existing type."""

from __future__ import annotations

import importlib.util
from pathlib import Path

from app.models.relation_type import RelationType

_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "1196_relation_type_forbid_cycles.py"
)
_spec = importlib.util.spec_from_file_location("mig1196", _PATH)
assert _spec and _spec.loader
mig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mig)


def test_it_adds_and_drops_the_flag_as_the_model_declares_it(monkeypatch):
    added, dropped = [], []
    monkeypatch.setattr(mig.op, "add_column", lambda table, col: added.append((table, col)))
    monkeypatch.setattr(mig.op, "drop_column", lambda *args: dropped.append(args))
    mig.upgrade()
    mig.downgrade()
    assert (mig.revision, mig.down_revision) == ("1196", "1195")
    [(table, column)] = added
    assert (table, column.name) == ("relation_types", "forbid_cycles")
    assert column.nullable is False
    assert str(column.server_default.arg) == "false"
    assert dropped == [("relation_types", "forbid_cycles")]
    assert RelationType.__table__.c.forbid_cycles.nullable is False
