"""``SEED_DATA_MODELS=true`` installs three sample data models once per database.

The samples are built as ordinary semantic operations and must pass the same
validation the editor applies; the seeder must never re-create a sample the
user deleted (seed marker), and never duplicate a model whose name is taken.
"""

from __future__ import annotations

import pytest
from sqlalchemy import delete, func, select

from app.models.data_model import (
    DataModel,
    DataModelAttribute,
    DataModelEntity,
    DataModelRelationship,
    DataModelView,
)
from app.services import seed_data_models as mod
from app.services.data_model import semantic, store
from app.services.seed_markers import demo_seed_completed

NAMES = [s.name for s in mod.SAMPLES]


class TestSamples:
    @pytest.mark.parametrize(
        "sample", mod.SAMPLES, ids=lambda s: s.kind + ":" + str(len(s.entities))
    )
    def test_every_sample_passes_publish_validation(self, sample):
        state, layout = mod.build(sample)
        findings = semantic.validate(state, for_publish=True)
        assert [f.code for f in findings if f.severity != "info"] == []
        assert len(state.entities) == len(sample.entities)
        assert len(state.relationships) == len(sample.relationships)
        assert set(layout) == set(state.entities)

    def test_the_samples_show_the_notation_s_harder_cases(self):
        built = [mod.build(s)[0] for s in mod.SAMPLES]
        rels = [r for state in built for r in state.relationships.values()]
        assert any(r.identifying for r in rels), "an identifying relationship"
        assert any(r.parent_entity_id == r.child_entity_id for r in rels), "a self-relationship"
        assert any(r.parent_min == 0 for r in rels), "an optional parent"
        keys = [k for state in built for k in state.keys.values()]
        assert any(k.kind == "primary" and len(k.members) == 2 for k in keys), "a composite key"
        assert any(k.kind == "alternate" for k in keys), "an alternate key"
        assert any(not s.name.isascii() for s in mod.SAMPLES), "a right-to-left model"

    def test_each_build_gets_fresh_ids(self):
        a, _ = mod.build(mod.SAMPLES[0])
        b, _ = mod.build(mod.SAMPLES[0])
        assert not set(a.entities) & set(b.entities)

    def test_an_invalid_sample_is_refused_before_anything_is_written(self):
        bad = mod.SampleModel(
            name="Bad",
            description="",
            entities=(
                mod.SampleEntity(
                    "a", "Same", "", (("id", "id", "identifier", False),), ("id",), (0, 0)
                ),
                mod.SampleEntity(
                    "b", "Same", "", (("id", "id", "identifier", False),), ("id",), (0, 0)
                ),
            ),
        )
        with pytest.raises(
            ValueError, match="Sample data model 'Bad' is invalid: DM_NAME_DUPLICATE"
        ):
            mod.build(bad)


async def _count(db, model) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


class TestSeeder:
    async def test_a_first_run_installs_every_sample_with_a_view(self, db):
        result = await mod.seed_sample_data_models(db)
        assert result == {"skipped": False, "created": NAMES}
        models = (await db.execute(select(DataModel).order_by(DataModel.name))).scalars().all()
        assert sorted(m.name for m in models) == sorted(NAMES)
        assert {m.revision for m in models} == {1}
        for m in models:
            state = await store.load_state(db, m.id, m.kind)
            assert semantic.blocking(semantic.validate(state)) == []
            view = (
                await db.execute(select(DataModelView).where(DataModelView.model_id == m.id))
            ).scalar_one()
            assert set(view.elements) == set(state.entities)
        assert await _count(db, DataModelEntity) == sum(len(s.entities) for s in mod.SAMPLES)
        assert await _count(db, DataModelRelationship) == sum(
            len(s.relationships) for s in mod.SAMPLES
        )
        assert await demo_seed_completed(db, mod.SEEDER_KEY)

    async def test_a_deleted_sample_is_never_seeded_again(self, db):
        await mod.seed_sample_data_models(db)
        await db.execute(delete(DataModel))
        await db.flush()
        assert await mod.seed_sample_data_models(db) == {
            "skipped": True,
            "reason": "already seeded",
        }
        assert await _count(db, DataModel) == 0
        assert await _count(db, DataModelAttribute) == 0

    async def test_a_model_with_a_sample_s_name_is_left_alone(self, db):
        db.add(DataModel(name=NAMES[0], kind="logical"))
        await db.flush()
        result = await mod.seed_sample_data_models(db)
        assert result["created"] == NAMES[1:]
        names = (await db.execute(select(DataModel.name))).scalars().all()
        assert sorted(names) == sorted(NAMES)
