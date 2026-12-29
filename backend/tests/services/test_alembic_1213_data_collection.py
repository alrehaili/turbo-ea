"""Migration 1213 builds the data collection tables as the models declare them."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa

from app.models.data_collection import CollectionAssignment, CollectionFile, CollectionRound

_MIG_PATH = Path(__file__).resolve().parents[2] / "alembic" / "versions" / "1213_data_collection.py"
_spec = importlib.util.spec_from_file_location("mig1213", _MIG_PATH)
assert _spec and _spec.loader
mig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mig)
MODELS = (CollectionRound, CollectionAssignment, CollectionFile)


def _shape(columns):
    out = {}
    for c in columns:
        keys = {(k.target_fullname, k.ondelete) for k in c.foreign_keys}
        kind = (type(c.type).__name__, getattr(c.type, "length", None))
        out[c.name] = (kind, bool(c.nullable), keys)
    return out


def test_the_tables_match_the_models(monkeypatch):
    made: dict[str, list] = {}
    monkeypatch.setattr(
        mig.op, "create_table", lambda name, *parts, **_: made.update({name: parts})
    )
    monkeypatch.setattr(mig.op, "create_index", lambda *a, **k: None)
    mig.upgrade()
    assert (mig.revision, mig.down_revision) == ("1213", "1212")
    assert list(made) == [m.__tablename__ for m in MODELS]
    for model in MODELS:
        columns = [p for p in made[model.__tablename__] if isinstance(p, sa.Column)]
        assert _shape(columns) == _shape(model.__table__.columns)
        for column in columns:
            if column.name in ("created_at", "updated_at"):
                assert column.server_default is not None


def test_the_way_back_drops_children_first(monkeypatch):
    dropped: list[str] = []
    monkeypatch.setattr(mig.op, "drop_table", dropped.append)
    monkeypatch.setattr(mig.op, "drop_index", lambda *a, **k: None)
    mig.downgrade()
    assert dropped == [m.__tablename__ for m in reversed(MODELS)]
