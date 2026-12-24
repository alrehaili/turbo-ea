"""Migration 1207: what a shape stands for. The columns match the model, an
element drawn before keeps saying nothing, and the way back removes them."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa

from app.models.process_element import ProcessElement

_MIG_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "1207_process_element_references.py"
)
_spec = importlib.util.spec_from_file_location("mig1207", _MIG_PATH)
assert _spec and _spec.loader
mig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mig)


def test_the_columns_match_the_model(monkeypatch):
    added: dict[str, sa.Column] = {}
    monkeypatch.setattr(mig.op, "add_column", lambda table, col: added.update({col.name: col}))
    mig.upgrade()
    assert (mig.revision, mig.down_revision) == ("1207", "1206")
    assert set(added) == {"activity_id", "role_id"}
    for name, column in added.items():
        model = ProcessElement.__table__.columns[name]
        assert column.nullable is True and model.nullable is True
        assert column.server_default is None
        (key,), (model_key,) = column.foreign_keys, model.foreign_keys
        assert key.target_fullname == model_key.target_fullname == "cards.id"
        assert key.ondelete == model_key.ondelete == "SET NULL"


def test_downgrade_drops_the_columns_and_names_no_foreign_key(monkeypatch):
    """A database built from the models has the same keys under other names, so
    dropping one by name fails there. Postgres drops it with its column."""

    def by_name(*args, **kwargs):
        raise AssertionError("a foreign key must not be dropped by name")

    done: list[tuple] = []
    monkeypatch.setattr(mig.op, "drop_constraint", by_name)
    monkeypatch.setattr(mig.op, "drop_column", lambda t, n: done.append((t, n)))
    mig.downgrade()
    assert done == [("process_elements", "activity_id"), ("process_elements", "role_id")]
