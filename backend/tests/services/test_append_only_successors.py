"""[FORK] Successor links under the append-only rule of a community pack.

The successor pass runs after the Cards pass and writes ``successor_id`` on
cards the pass matched, so without the ledger a pack could set a successor on
a card an administrator already owns.
"""

from __future__ import annotations

import uuid
from types import SimpleNamespace

import pytest

from app.services.relation_rules import RelationRuleError, RelationRules
from app.services.workspace_io import append_only as ao
from app.services.workspace_io import applier, schema
from app.services.workspace_io import exporter as exp
from app.services.workspace_io import remap as rm

OLD_SRC, NEW_SRC = str(uuid.uuid4()), str(uuid.uuid4())


class _Db:
    """The one query the pass makes, answered from a list of cards."""

    def __init__(self, cards):
        self.cards = cards

    async def execute(self, _stmt):
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: self.cards))

    async def flush(self):
        return None


@pytest.fixture(autouse=True)
def asked(monkeypatch):
    """The circle check needs a real database (``test_relation_circles.py``);
    here it lets every link pass and records what it was asked."""
    calls: list[tuple] = []

    async def check(_db, field, card_ids, value):
        calls.append((field, card_ids, value))

    monkeypatch.setattr(RelationRules, "check_native_link", check)
    return calls


async def _run(*, append_only: bool, made: tuple[str, ...]):
    old = SimpleNamespace(id=uuid.uuid4(), name="Old", successor_id=None, updated_by=None)
    new = SimpleNamespace(id=uuid.uuid4(), successor_id=None, updated_by=None)
    ids = rm.IdMap()
    ids.record(rm.CARDS, OLD_SRC, old.id)
    ids.record(rm.CARDS, NEW_SRC, new.id)
    rows = [{schema.SOURCE_ID_COLUMN: OLD_SRC, exp.SUCCESSOR_SOURCE_ID_COLUMN: NEW_SRC}]
    bundle = SimpleNamespace(rows=lambda _sheet: rows)
    sr = applier.SectionResult(sheet=applier.SHEET_CARD_SUCCESSORS)
    with ao.append_only_run(append_only) as ledger:
        if ledger is not None:
            for name in made:
                ledger.record(ao.CARD, {"old": old, "new": new}[name].id)
        await applier._apply_card_successors(
            _Db([old]), bundle, sr, True, SimpleNamespace(id=uuid.uuid4()), ids
        )
    return old, new, sr, ledger


@pytest.mark.parametrize("made", [(), ("new",)])
async def test_an_existing_card_never_gets_a_successor_from_a_pack(made):
    old, _new, sr, ledger = await _run(append_only=True, made=made)
    assert old.successor_id is None
    assert (sr.created, sr.updated, sr.skipped) == (0, 0, 1)
    assert ledger.problems == []


async def test_a_created_card_may_not_point_at_an_existing_one():
    old, _new, sr, ledger = await _run(append_only=True, made=("old",))
    assert old.successor_id is None
    assert (sr.created, sr.updated) == (0, 0)
    assert ledger.problems == [
        f"Cards row 1: would attach to the existing card {NEW_SRC!r}, "
        "which this pack did not create"
    ]


async def test_two_created_cards_are_linked_and_change_no_existing_row():
    old, new, sr, ledger = await _run(append_only=True, made=("old", "new"))
    assert old.successor_id == new.id
    assert (sr.created, sr.updated) == (1, 0)
    assert ledger.problems == []


async def test_an_ordinary_import_still_links_an_existing_card(asked):
    old, new, sr, _ledger = await _run(append_only=False, made=())
    assert asked == [("successor_id", {old.id}, new.id)]
    assert old.successor_id == new.id
    assert (sr.created, sr.updated) == (0, 1)


async def test_a_successor_that_closes_a_circle_is_reported_and_not_set(monkeypatch):
    async def refuse(*_args):
        raise RelationRuleError(409, "successor_cycle", "a circle")

    monkeypatch.setattr(RelationRules, "check_native_link", refuse)
    old, _new, sr, _ledger = await _run(append_only=False, made=())
    assert (old.successor_id, old.updated_by) == (None, None)
    assert (sr.created, sr.updated, sr.failed) == (0, 0, 1)
    assert sr.errors == ["card 'Old': a circle"]
