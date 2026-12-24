"""[FORK] The ArchiMate elements of the fork's own built-in card types.

Fresh installs take the element from ``seed.TYPES``, existing ones from the table
inside migration 1189. These tests pin the two together, check every value
against the ArchiMate vocabulary, and prove the backfill on real rows: only NULL built-ins are
filled, an administrator's own choice and custom types are left alone, and the
downgrade clears only what it wrote.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

from sqlalchemy import select

from app.models.card_type import CardType
from app.services import archimate, seed
from tests.conftest import create_card_type

_MIG_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "1189_nora_archimate_elements_fork.py"
)
_spec = importlib.util.spec_from_file_location("mig1189", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(mig)
SOURCE = _MIG_PATH.read_text(encoding="utf-8")

_SEEDED = {t["key"]: t.get("archimate_element") for t in seed.TYPES}
#: Of the types the migration mapped, those the standard metamodel still has. The
#: others belonged to the removed NORA overlay.
_KEPT = {k: v for k, v in mig.TYPE_ELEMENTS.items() if k in _SEEDED}


# ── The table ──────────────────────────────────────────────────────────────


def test_every_value_is_an_archimate_element():
    assert set(mig.TYPE_ELEMENTS.values()) <= archimate.ARCHIMATE_ELEMENTS


def test_the_table_does_not_remap_an_upstream_type():
    assert not set(mig.TYPE_ELEMENTS) & set(_upstream_type_elements())


def test_every_seeded_card_type_is_mapped():
    assert [key for key, element in _SEEDED.items() if not element] == []


def test_a_fresh_and_an_upgraded_install_agree():
    assert len(_KEPT) == 23
    assert {key: _SEEDED[key] for key in _KEPT} == _KEPT


# ── The migration ──────────────────────────────────────────────────────────


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("1189", "187")


def test_the_migration_imports_no_app_code():
    assert "from app" not in SOURCE
    assert "import app" not in SOURCE


async def _run(db, fn):
    await db.run_sync(lambda session: fn(session.connection()))


async def test_backfill_fills_null_built_ins_only_and_downgrade_clears_its_own(db):
    vision = await create_card_type(db, key="Vision", label="Vision", built_in=True)
    server = await create_card_type(
        db, key="Server", label="Server", built_in=True, archimate_element="device"
    )
    custom = await create_card_type(db, key="Mission", label="Mission", built_in=False)
    other = await create_card_type(db, key="Application", label="Application", built_in=True)

    await _run(db, mig.backfill)
    for row in (vision, server, custom, other):
        await db.refresh(row)

    assert vision.archimate_element == "goal"
    # Chosen by an administrator before the upgrade (the table says "node"): kept.
    assert server.archimate_element == "device"
    # A custom type that shares a key: untouched.
    assert custom.archimate_element is None
    # Not in the table: untouched.
    assert other.archimate_element is None

    # Idempotent.
    await _run(db, mig.backfill)
    await db.refresh(vision)
    assert vision.archimate_element == "goal"

    await _run(db, mig.unfill)
    for row in (vision, server):
        await db.refresh(row)
    assert vision.archimate_element is None
    assert server.archimate_element == "device"


async def test_a_fresh_seed_has_the_upstream_mapping_only(db):
    await seed.seed_metamodel(db)
    types = {t.key: t for t in (await db.execute(select(CardType))).scalars()}
    # The types of the removed NORA overlay are not seeded any more (GD-37).
    removed = set(mig.TYPE_ELEMENTS) - set(_KEPT)
    assert removed and not removed & set(types)
    # Upstream's own mapping is unchanged.
    assert types["Application"].archimate_element == "application-component"


def _upstream_type_elements() -> dict[str, str | None]:
    path = Path(__file__).resolve().parents[2] / "alembic" / "versions" / "186_archimate_mapping.py"
    spec = importlib.util.spec_from_file_location("mig186_for_nora", path)
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module.TYPE_ELEMENTS
