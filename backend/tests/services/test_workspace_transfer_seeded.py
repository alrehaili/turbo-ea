"""A bundle imported into a workspace that seeded some of the same rows itself (WT1) — [FORK].

A new GovOrg workspace starts with the EA programme deliverables and the maturity
dimensions, with the keys of every other workspace and ids of its own.
"""

from __future__ import annotations

import uuid
from datetime import date

import pytest
import sqlalchemy as sa
from sqlalchemy import delete, func, select

from app.models.maturity import MaturityAssessment, MaturityDimension, MaturityDimensionScore
from app.models.nora_program import EaProgramDeliverable
from app.services import govorg_metamodel, maturity, nora_program
from app.services.program_content import seed_program_content
from app.services.workspace_io import apply_bundle, build_bundle, diff_bundle, parse_bundle
from app.services.workspace_io.sections import ENTITY_SECTIONS
from tests.conftest import create_role, create_user

WORKED, EDITED, BLANK = (key for _, key, _ in nora_program.NORA_V2_DELIVERABLE_CATALOGUE[:3])
DIMENSION = maturity.DEFAULT_MATURITY_DIMENSIONS[0][0]
EVIDENCE = [{"kind": "url", "ref": "https://example.org/strategy", "label": "Strategy"}]


async def _deliverables(db) -> dict[str, EaProgramDeliverable]:
    rows = await db.execute(select(EaProgramDeliverable).execution_options(populate_existing=True))
    return {d.key: d for d in rows.scalars()}


async def _dimensions(db) -> dict[str, MaturityDimension]:
    rows = await db.execute(select(MaturityDimension).execution_options(populate_existing=True))
    return {d.key: d for d in rows.scalars()}


async def _new_workspace(db) -> None:
    """Replace the source's rows with those a new workspace seeds."""
    for model in (
        MaturityDimensionScore,
        MaturityAssessment,
        MaturityDimension,
        EaProgramDeliverable,
    ):
        await db.execute(delete(model))
    await db.flush()
    await seed_program_content(db, {})
    await db.flush()


@pytest.fixture
async def transfer(db):
    """The bundle of a workspace at work, and the user on both sides."""
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    user = await create_user(db, email="owner@test.com", role="admin")
    await seed_program_content(db, {})
    source = await _deliverables(db)
    for key in (WORKED, EDITED):
        source[key].status = "inProgress"
        source[key].evidence = EVIDENCE
        source[key].owner_id = user.id
        source[key].due_date = date(2027, 3, 1)
    db.add(EaProgramDeliverable(stage_no=1, key="custom_v2_1", title="Own", built_in=False))
    dimension = (await _dimensions(db))[DIMENSION]
    dimension.weight = 3
    assessment = MaturityAssessment(title="Baseline", assessment_date=date(2026, 12, 1))
    db.add(assessment)
    await db.flush()
    db.add(
        MaturityDimensionScore(
            assessment_id=assessment.id,
            dimension_id=dimension.id,
            dimension_key=dimension.key,
            dimension_name=dimension.name,
            level=2,
        )
    )
    await db.flush()
    raw = await build_bundle(db)
    await _new_workspace(db)
    return raw, user


async def test_a_new_workspace_takes_the_work_recorded_on_its_seeded_rows(db, transfer):
    raw, user = transfer
    ids = {key: d.id for key, d in (await _deliverables(db)).items()}
    dimension_id = (await _dimensions(db))[DIMENSION].id

    result = await apply_bundle(db, parse_bundle(raw), user)
    by_sheet = {s.sheet: s for s in result.sections}
    assert (result.total_failed, result.total_conflict) == (0, 0), result.as_dict()

    held = await _deliverables(db)
    # Its own ids stay; only the source's custom deliverable is new.
    assert {key: d.id for key, d in held.items() if key != "custom_v2_1"} == ids
    assert held["custom_v2_1"].title == "Own"
    worked = held[WORKED]
    assert (worked.status, worked.evidence) == ("inProgress", EVIDENCE)
    assert (worked.owner_id, worked.due_date) == (user.id, date(2027, 3, 1))
    assert held[BLANK].status == "notStarted"
    sheet = by_sheet["EaProgramDeliverables"]
    assert (sheet.created, sheet.updated, sheet.skipped) == (1, 2, len(ids) - 2)

    dimension = (await _dimensions(db))[DIMENSION]
    assert (dimension.id, dimension.weight) == (dimension_id, 3)
    # The score follows the dimension to the id it has here.
    score = (await db.execute(select(MaturityDimensionScore))).scalar_one()
    assert (score.dimension_id, score.level) == (dimension_id, 2)

    again = {s.sheet: s for s in (await apply_bundle(db, parse_bundle(raw), user)).sections}
    for name in ("EaProgramDeliverables", "MaturityDimensions", "MaturityDimensionScores"):
        assert (again[name].created, again[name].updated, again[name].conflict) == (0, 0, 0), name


async def test_work_already_recorded_on_the_target_is_kept(db, transfer):
    raw, user = transfer
    (await _deliverables(db))[EDITED].description = "Ours"
    (await _dimensions(db))[DIMENSION].weight = 2
    await db.flush()

    result = {s.sheet: s for s in (await apply_bundle(db, parse_bundle(raw), user)).sections}
    held = await _deliverables(db)
    assert (held[EDITED].status, held[EDITED].description) == ("notStarted", "Ours")
    assert held[EDITED].owner_id is None
    assert held[WORKED].status == "inProgress"
    assert result["EaProgramDeliverables"].updated == 1
    assert (await _dimensions(db))[DIMENSION].weight == 2
    assert result["MaturityDimensions"].updated == 0


async def test_the_preview_counts_the_same_and_writes_nothing(db, transfer):
    raw, user = transfer
    sheet = {s.sheet: s for s in (await diff_bundle(db, parse_bundle(raw), user)).sections}[
        "EaProgramDeliverables"
    ]
    assert (sheet.created, sheet.updated) == (1, 2)
    assert (await _deliverables(db))[WORKED].status == "notStarted"


async def test_every_keyed_table_a_new_workspace_fills_is_matched_by_its_key(db):
    """A row the installation seeds has another id in every workspace. A table
    with a unique rule must be matched by it, or the import fails on it."""
    await govorg_metamodel.ensure_installed(db)
    seeded = []
    for section in ENTITY_SECTIONS:
        table = section.model.__table__
        unique = any(isinstance(c, sa.UniqueConstraint) for c in table.constraints) or any(
            index.unique for index in table.indexes
        )
        count = (await db.execute(select(func.count()).select_from(table))).scalar_one()
        if unique and count:
            seeded.append(section)
    assert {"EaProgramDeliverables", "MaturityDimensions"} <= {s.sheet for s in seeded}
    assert [s.sheet for s in seeded if not s.natural_key] == []


def _deliverable(**changes) -> EaProgramDeliverable:
    _, key, title = nora_program.NORA_V2_DELIVERABLE_CATALOGUE[0]
    values = {"key": key, "title": title, "built_in": True, "status": "notStarted", "evidence": []}
    return EaProgramDeliverable(**{**values, **changes})


def test_a_seeded_deliverable_is_untouched_in_every_catalogue():
    keys = [(key, title) for _, key, title in nora_program.NORA_DELIVERABLE_CATALOGUE]
    keys += [(key, title) for _, key, title in nora_program.NORA_V2_DELIVERABLE_CATALOGUE]
    keys += nora_program.PRACTICE_CHECKLIST_CATALOGUE
    assert all(nora_program.is_untouched(_deliverable(key=k, title=t)) for k, t in keys)


@pytest.mark.parametrize(
    "changes",
    [
        {"title": "Renamed"},
        {"key": "custom_1"},
        {"built_in": False},
        {"status": "descoped"},
        {"description": "Notes"},
        {"evidence": EVIDENCE},
        {"owner_id": uuid.uuid4()},
        {"due_date": date(2027, 1, 1)},
    ],
)
def test_a_deliverable_anyone_worked_on_is_not_untouched(changes):
    assert not nora_program.is_untouched(_deliverable(**changes))


def _dimension(**changes) -> MaturityDimension:
    key, name, description = maturity.DEFAULT_MATURITY_DIMENSIONS[0]
    values = {"key": key, "name": name, "description": description}
    values |= {"weight": 1, "is_active": True, "built_in": True}
    return MaturityDimension(**{**values, **changes})


@pytest.mark.parametrize(
    "changes",
    [
        {"key": "cloud"},
        {"name": "Renamed"},
        {"description": None},
        {"weight": 2},
        {"is_active": False},
        {"built_in": False},
    ],
)
def test_a_dimension_anyone_changed_is_not_untouched(changes):
    assert maturity.is_untouched(_dimension())
    assert not maturity.is_untouched(_dimension(**changes))
