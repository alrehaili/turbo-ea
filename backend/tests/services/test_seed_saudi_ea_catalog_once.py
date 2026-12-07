"""``SEED_SAUDI_EA_CATALOG=true`` installs the catalog once per database.

The catalog is reference content an EA office reviews and prunes. The flag must
therefore not re-assert it on every boot: a principle the organisation deleted
stays deleted, which only a durable seed marker can guarantee (the seeder's own
idempotency is by ``catalogue_id`` and would re-create a deleted entry).
"""

from __future__ import annotations

from unittest.mock import AsyncMock

import pytest

from app.services import seed_saudi_ea_catalog as mod

SEEDED = {
    "loaded": True,
    "principles": 22,
    "standards": 36,
    "principle_standard_links": 70,
    "authoritative_sources": 55,
}


@pytest.fixture
def knobs(monkeypatch):
    completed = AsyncMock(return_value=False)
    mark = AsyncMock()
    seed = AsyncMock(return_value=dict(SEEDED))
    monkeypatch.setattr(mod, "demo_seed_completed", completed)
    monkeypatch.setattr(mod, "mark_demo_seed_completed", mark)
    monkeypatch.setattr(mod, "seed_saudi_ea_catalog", seed)
    return completed, mark, seed


async def test_a_first_run_installs_the_catalog_and_records_the_marker(knobs):
    completed, mark, seed = knobs
    db = object()
    result = await mod.seed_saudi_ea_catalog_once(db)
    assert result == SEEDED
    assert completed.await_args.args == (db, "saudi_ea_catalog")
    assert seed.await_args.args == (db,)
    assert mark.await_args.args == (db, "saudi_ea_catalog")


async def test_a_marked_database_is_never_seeded_again(knobs):
    completed, mark, seed = knobs
    completed.return_value = True
    result = await mod.seed_saudi_ea_catalog_once(object())
    assert result == {
        "skipped": True,
        "reason": "Saudi EA catalog already installed on this database",
    }
    assert seed.await_count == 0
    assert mark.await_count == 0


async def test_a_catalog_already_present_still_records_the_marker(knobs):
    # An install that got the catalog through SEED_NORA: nothing to add, but the
    # flag's run is recorded so a later deletion is not undone on the next boot.
    _completed, mark, seed = knobs
    seed.return_value = {"skipped": True, "reason": "Saudi EA catalog already seeded"}
    result = await mod.seed_saudi_ea_catalog_once(object())
    assert result["skipped"] is True
    assert mark.await_count == 1


async def test_a_failed_seed_records_no_marker(knobs):
    _completed, mark, seed = knobs
    seed.side_effect = RuntimeError("boom")
    with pytest.raises(RuntimeError):
        await mod.seed_saudi_ea_catalog_once(object())
    assert mark.await_count == 0


def test_the_marker_key_is_stable():
    # Renaming it would re-run the seeder on every install that already ran it.
    assert mod.SEEDER_KEY == "saudi_ea_catalog"
