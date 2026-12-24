"""Migration 1197 turns ``forbid_cycles`` into ``cycle_policy`` and ``cycle_family``."""

from __future__ import annotations

import importlib.util
from pathlib import Path

from app.models.relation_type import RelationType

_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "1197_relation_type_cycle_policy.py"
)
_spec = importlib.util.spec_from_file_location("mig1197", _PATH)
assert _spec and _spec.loader
mig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mig)


def _run(monkeypatch, step) -> list[tuple]:
    calls: list[tuple] = []
    monkeypatch.setattr(mig.op, "add_column", lambda table, col: calls.append(("add", col)))
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: calls.append(("drop", name)))
    monkeypatch.setattr(
        mig.op,
        "execute",
        lambda stmt: calls.append(
            ("run", str(stmt.compile(compile_kwargs={"literal_binds": True})))
        ),
    )
    step()
    return calls


def test_the_flag_becomes_prevent_before_it_is_dropped(monkeypatch):
    assert (mig.revision, mig.down_revision) == ("1197", "1196")
    policy, family, run, drop = _run(monkeypatch, mig.upgrade)
    columns = RelationType.__table__.c
    assert (policy[1].name, policy[1].nullable) == ("cycle_policy", columns.cycle_policy.nullable)
    assert str(policy[1].server_default.arg) == "allow"
    assert (family[1].name, family[1].nullable) == ("cycle_family", True)
    assert "SET cycle_policy='prevent'" in run[1]
    assert "forbid_cycles IS true" in run[1]
    assert drop == ("drop", "forbid_cycles")


def test_the_way_back(monkeypatch):
    add, run, *drops = _run(monkeypatch, mig.downgrade)
    assert add[1].name == "forbid_cycles"
    assert "SET forbid_cycles=true" in run[1]
    assert "cycle_policy = 'prevent'" in run[1]
    assert drops == [("drop", "cycle_family"), ("drop", "cycle_policy")]
