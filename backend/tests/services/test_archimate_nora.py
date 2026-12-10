"""[FORK] The ArchiMate elements of the fork's own built-in card types.

The table in ``services/archimate_nora.py`` is stamped onto the seed (fresh
installs) and copied inline into migration 1189 (existing installs). These
tests pin the two copies together, check every value against the ArchiMate
vocabulary, and prove the backfill on real rows: only NULL built-ins are
filled, an administrator's own choice and custom types are left alone, and the
downgrade clears only what it wrote.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest
from sqlalchemy import select

from app.models.card_type import CardType
from app.services import archimate, nora_profile, seed
from app.services.archimate_nora import NORA_TYPE_ELEMENTS, stamp_types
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

_ALL_BUILT_IN_TYPES = list(seed.TYPES) + [
    t for t in nora_profile.NORA_CARD_TYPES if t["key"] not in {x["key"] for x in seed.TYPES}
]


# ── The table ──────────────────────────────────────────────────────────────


def test_every_value_is_an_archimate_element():
    assert set(NORA_TYPE_ELEMENTS.values()) <= archimate.ARCHIMATE_ELEMENTS


def test_every_key_is_a_built_in_card_type():
    assert set(NORA_TYPE_ELEMENTS) <= {t["key"] for t in _ALL_BUILT_IN_TYPES}


def test_the_table_does_not_remap_an_upstream_type():
    assert not set(NORA_TYPE_ELEMENTS) & set(_upstream_type_elements())


def test_every_built_in_card_type_is_mapped():
    unmapped = [
        t["key"]
        for t in _ALL_BUILT_IN_TYPES
        if not (t.get("archimate_element") or NORA_TYPE_ELEMENTS.get(t["key"]))
    ]
    assert unmapped == []


def test_the_seed_carries_the_table():
    by_key = {t["key"]: t.get("archimate_element") for t in seed.TYPES}
    for key, element in NORA_TYPE_ELEMENTS.items():
        if key in by_key:
            assert by_key[key] == element, key


@pytest.mark.source_scan
def test_the_nora_profile_creates_its_types_with_the_element():
    source = Path(nora_profile.__file__).read_text(encoding="utf-8")
    assert 'NORA_TYPE_ELEMENTS.get(type_def["key"])' in source


# ── stamp_types ────────────────────────────────────────────────────────────


def test_stamp_fills_a_missing_element_and_keeps_one_already_there():
    types = [
        {"key": "Vision"},
        {"key": "Server", "archimate_element": "device"},
        {"key": "Mission", "archimate_element": None},
        {"key": "NotATable"},
        {"label": "no key"},
    ]
    stamp_types(types)
    assert types == [
        {"key": "Vision", "archimate_element": "goal"},
        {"key": "Server", "archimate_element": "device"},
        {"key": "Mission", "archimate_element": "goal"},
        {"key": "NotATable"},
        {"label": "no key"},
    ]


# ── The migration ──────────────────────────────────────────────────────────


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("1189", "187")


def test_the_migration_imports_no_app_code():
    assert "from app" not in SOURCE
    assert "import app" not in SOURCE


def test_the_inline_table_is_the_service_table():
    assert mig.TYPE_ELEMENTS == NORA_TYPE_ELEMENTS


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


async def test_a_fresh_seed_maps_the_fork_types(db):
    await seed.seed_metamodel(db)
    types = {t.key: t for t in (await db.execute(select(CardType))).scalars()}
    assert types["Vision"].archimate_element == "goal"
    assert types["Datacenter"].archimate_element == "facility"
    assert types["Server"].archimate_element == "node"
    # Upstream's own mapping is unchanged.
    assert types["Application"].archimate_element == "application-component"


def _upstream_type_elements() -> dict[str, str | None]:
    path = Path(__file__).resolve().parents[2] / "alembic" / "versions" / "186_archimate_mapping.py"
    spec = importlib.util.spec_from_file_location("mig186_for_nora", path)
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module.TYPE_ELEMENTS
