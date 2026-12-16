"""Data Model Designer content travels with a workspace transfer.

A model's semantic rows (entities, attributes, ordered keys and key members,
relationships with ordered composite FK mappings), its traces to EA cards, its
views and its immutable published revisions are exported and imported. The
cross-instance tests wipe the inventory and every designer row between export
and import, so each card lands under a new id and a same-instance match cannot
hide a missing row.
"""

from __future__ import annotations

import pytest
from sqlalchemy import delete, func, select

from app.models.card import Card
from app.models.data_model import (
    DataModel,
    DataModelAttribute,
    DataModelCommand,
    DataModelEntity,
    DataModelFkMember,
    DataModelKey,
    DataModelKeyMember,
    DataModelObservation,
    DataModelRelationship,
    DataModelRevision,
    DataModelShare,
    DataModelTrace,
    DataModelView,
)
from app.services.card_read_scope import CardReadScope
from app.services.data_model import fixtures as fx
from app.services.data_model import semantic as sm
from app.services.data_model import service, state_cache, store
from app.services.data_model.fixtures import sid
from app.services.workspace_io import apply_bundle, build_bundle, diff_bundle, parse_bundle
from app.services.workspace_io.remap import IdMap, RemapContext, rewrite_data_model_revision_row
from tests.conftest import create_card, create_card_type, create_user

pytestmark = pytest.mark.asyncio

_SHEETS = (
    "DataModels",
    "DataModelShares",
    "DataModelEntities",
    "DataModelAttributes",
    "DataModelKeys",
    "DataModelKeyMembers",
    "DataModelRelationships",
    "DataModelFkMembers",
    "DataModelTraces",
    "DataModelViews",
    "DataModelRevisions",
)


async def _seed(db):
    """A published Customer/Order model with a trace to a Data Object card,
    a laid-out view and a second, unpublished edit on top."""
    user = await create_user(db, email="dm-owner@test.com", role="admin")
    await create_card_type(db, key="DataObject", label="Data Object")
    card = await create_card(db, card_type="DataObject", name="Customer Data", user_id=user.id)
    model = await service.create_model(
        db, user, name="Sales", kind="logical", description="Customer and order data"
    )
    scope = CardReadScope.everything()
    ops = fx.customer_order_ops() + [
        {
            "op": "trace.create",
            "id": sid("trace", "customer"),
            "entity_id": sid("Customer"),
            "card_id": str(card.id),
            "mapping_kind": "realizes_concept",
            "rationale": "The Customer entity is this data object",
        }
    ]
    await service.execute_commands(
        db, user, scope, model.id, expected_revision=0, idempotency_key="seed", ops=ops
    )
    view = (
        await db.execute(select(DataModelView).where(DataModelView.model_id == model.id))
    ).scalar_one()
    await service.patch_view(
        db,
        model.id,
        view.id,
        expected_view_revision=view.view_revision,
        elements=fx.grid_layout([sid("Customer"), sid("Order"), sid("OrderLine")]),
    )
    await service.publish(db, user, model.id)
    await service.execute_commands(
        db,
        user,
        scope,
        model.id,
        expected_revision=1,
        idempotency_key="rename",
        ops=[
            {
                "op": "entity.update",
                "id": sid("Segment"),
                "name": "CustomerSegment",
            }
        ],
    )
    # Restricted, and shared with a second person at View.
    reader = await create_user(db, email="dm-reader@test.com", role="admin")
    model.access = "restricted"
    db.add(DataModelShare(model_id=model.id, user_id=reader.id, level="view"))
    await db.flush()
    return user, card, model


async def _snapshot(db, model_id):
    """Everything the designer stores for a model, ids included, in a shape
    that compares across instances (card ids replaced by the card's name)."""
    names = {c.id: c.name for c in (await db.execute(select(Card))).scalars().all()}
    state = await store.load_state(db, model_id, "logical")
    canonical = sm.canonical(state)
    canonical["traces"] = [
        {**t, "card_id": names[_uuid(t["card_id"])]} for t in canonical["traces"]
    ]
    model = await db.get(DataModel, model_id)
    views = (
        (await db.execute(select(DataModelView).where(DataModelView.model_id == model_id)))
        .scalars()
        .all()
    )
    shares = (
        await db.execute(
            select(DataModelShare.id, DataModelShare.user_id, DataModelShare.level).where(
                DataModelShare.model_id == model_id
            )
        )
    ).all()
    return {
        "model": (
            model.name,
            model.kind,
            model.status,
            model.description,
            model.revision,
            model.access,
            model.owner_id,
        ),
        "shares": sorted(tuple(map(str, row)) for row in shares),
        "semantic": canonical,
        "views": sorted((str(v.id), v.name, v.elements, v.view_revision) for v in views),
    }


def _uuid(value):
    import uuid

    return uuid.UUID(str(value))


async def _wipe(db):
    """As if the bundle went to an empty instance: no designer rows, no cards.
    A Core DELETE (no ORM events) is the only way a published revision goes."""
    await db.execute(delete(DataModelRevision))
    await db.execute(delete(DataModel))
    await db.execute(delete(Card))
    await db.flush()
    state_cache.clear()


def _section(result, sheet):
    return next(s for s in result.sections if s.sheet == sheet)


async def test_a_model_transfers_to_an_empty_instance_with_every_row(db):
    user, card, model = await _seed(db)
    before = await _snapshot(db, model.id)
    revision = (await db.execute(select(DataModelRevision))).scalar_one()
    rev_before = (
        revision.id,
        revision.number,
        revision.source_revision,
        revision.semantic_hash,
        revision.views,
        revision.published_at,
    )
    counts_before = {
        m: (await db.execute(select(func.count()).select_from(m))).scalar_one()
        for m in (DataModelKeyMember, DataModelFkMember, DataModelKey)
    }

    raw = await build_bundle(db)
    await _wipe(db)
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0 and result.total_conflict == 0, result.as_dict()

    new_card = (await db.execute(select(Card).where(Card.name == "Customer Data"))).scalar_one()
    assert new_card.id != card.id
    assert await _snapshot(db, model.id) == before
    for m, n in counts_before.items():
        assert (await db.execute(select(func.count()).select_from(m))).scalar_one() == n

    # Ordered members: the composite FK onto OrderLine keeps its pair order.
    members = (
        (
            await db.execute(
                select(DataModelFkMember)
                .where(DataModelFkMember.relationship_id == _uuid(sid("rel", "returns")))
                .order_by(DataModelFkMember.ordinal)
            )
        )
        .scalars()
        .all()
    )
    assert [str(m.child_attribute_id) for m in members] == [
        sid("ReturnRequest", "order_id"),
        sid("ReturnRequest", "line_number"),
    ]
    rel = await db.get(DataModelRelationship, (model.id, _uuid(sid("rel", "returns"))))
    assert str(rel.referenced_key_id) == sid("OrderLine", "key", "pk_order_line")

    trace = (await db.execute(select(DataModelTrace))).scalar_one()
    assert trace.card_id == new_card.id

    # The published snapshot: same id, number, hash, views and date; its
    # trace names the card's new id, and the hash still verifies.
    new_rev = (await db.execute(select(DataModelRevision))).scalar_one()
    assert (
        new_rev.id,
        new_rev.number,
        new_rev.source_revision,
        new_rev.semantic_hash,
        new_rev.views,
        new_rev.published_at,
    ) == rev_before
    assert [t["card_id"] for t in new_rev.semantic["traces"]] == [str(new_card.id)]
    assert sm.semantic_hash(sm.from_canonical(new_rev.semantic)) == new_rev.semantic_hash
    # Publishing captures each named card's label (keyed by card id), so the
    # snapshot carries two references to translate: the trace and the label.
    assert list(new_rev.semantic["card_labels"]) == [str(new_card.id)]
    assert _section(result, "DataModelRevisions").references == {"remapped": 2}

    # Owners and shares follow their users by e-mail.
    moved = await db.get(DataModel, model.id)
    assert (moved.created_by, moved.owner_id, moved.access) == (user.id, user.id, "restricted")
    assert len(before["shares"]) == 1
    assert new_rev.published_by == user.id
    # The idempotency log stays behind.
    assert (await db.execute(select(func.count()).select_from(DataModelCommand))).scalar_one() == 0


async def test_the_imported_model_accepts_the_next_command(db):
    """``revision`` travels, so the designer continues where the source was."""
    user, _card, model = await _seed(db)
    raw = await build_bundle(db)
    await _wipe(db)
    await apply_bundle(db, parse_bundle(raw), user)

    out = await service.execute_commands(
        db,
        user,
        CardReadScope.everything(),
        model.id,
        expected_revision=2,
        idempotency_key="after-import",
        ops=[{"op": "entity.update", "id": sid("Product"), "name": "Item"}],
    )
    assert out["revision"] == 3


async def test_reimporting_into_the_same_instance_is_all_skip(db):
    user, _card, model = await _seed(db)
    before = await _snapshot(db, model.id)
    raw = await build_bundle(db)
    result = await apply_bundle(db, parse_bundle(raw), user)
    for sheet in _SHEETS:
        section = _section(result, sheet)
        assert section.created == 0 and section.updated == 0, sheet
        assert not section.references, sheet
    assert await _snapshot(db, model.id) == before


async def test_the_preview_matches_the_apply_and_writes_nothing(db):
    user, _card, model = await _seed(db)
    raw = await build_bundle(db)
    await _wipe(db)
    preview = await diff_bundle(db, parse_bundle(raw), user)
    assert (await db.execute(select(func.count()).select_from(DataModel))).scalar_one() == 0
    applied = await apply_bundle(db, parse_bundle(raw), user)
    for sheet in _SHEETS:
        assert _section(preview, sheet).created == _section(applied, sheet).created > 0, sheet


async def test_an_existing_revision_is_never_rewritten(db):
    """A re-import whose card ids would translate must still skip the
    published snapshot: the database refuses any change to it."""
    user, card, model = await _seed(db)
    raw = await build_bundle(db)
    # Move the card so the bundle's trace id maps somewhere new, but keep
    # the designer rows (and the revision) in place.
    await db.execute(delete(DataModelTrace))
    await db.execute(delete(Card))
    await db.flush()
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    revision = (await db.execute(select(DataModelRevision))).scalar_one()
    assert [t["card_id"] for t in revision.semantic["traces"]] == [str(card.id)]
    section = _section(result, "DataModelRevisions")
    assert section.updated == 0 and section.created == 0


async def test_a_trace_whose_card_is_missing_is_reported_not_imported(db):
    user, _card, model = await _seed(db)
    raw = await build_bundle(db)
    bundle = parse_bundle(raw)
    await _wipe(db)
    # The bundle's card goes nowhere: drop it from the cards sheet.
    bundle.sheets["Cards"] = []
    result = await apply_bundle(db, bundle, user)
    traces = _section(result, "DataModelTraces")
    assert traces.created == 0 and traces.conflict == 1
    assert (await db.execute(select(func.count()).select_from(DataModelTrace))).scalar_one() == 0
    # Everything else of the model still lands.
    assert (await db.execute(select(func.count()).select_from(DataModelEntity))).scalar_one() == 7
    # The snapshot's trace and its captured label both name the missing card.
    assert _section(result, "DataModelRevisions").references == {"unresolved": 2}


async def test_the_cache_does_not_serve_a_model_the_import_added_rows_to(db):
    user, _card, model = await _seed(db)
    raw = await build_bundle(db)
    await db.execute(
        delete(DataModelAttribute).where(
            DataModelAttribute.id == _uuid(sid("ReturnRequest", "reason"))
        )
    )
    await db.flush()
    # The seed's own commands ran in this session; a real import has none.
    db.sync_session.info.pop(state_cache._PENDING, None)
    stamp = (await db.get(DataModel, model.id)).created_at
    state_cache._cache[model.id] = ((model.id, stamp, 2), sm.ModelState(kind="logical"))
    await apply_bundle(db, parse_bundle(raw), user)
    assert model.id not in state_cache._cache
    assert await db.get(DataModelAttribute, (model.id, _uuid(sid("ReturnRequest", "reason"))))


async def test_the_revision_rewriter_translates_only_trace_card_ids():
    ids = IdMap()
    ids.record(
        "cards", "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"
    )
    kwargs = {
        "semantic": {
            "entities": [{"id": "11111111-1111-1111-1111-111111111111"}],
            "traces": [
                {"id": "t", "card_id": "11111111-1111-1111-1111-111111111111"},
                {"id": "u", "card_id": "33333333-3333-3333-3333-333333333333"},
            ],
        }
    }
    tally = rewrite_data_model_revision_row(kwargs, RemapContext(ids=ids))
    assert [t["card_id"] for t in kwargs["semantic"]["traces"]] == [
        "22222222-2222-2222-2222-222222222222",
        "33333333-3333-3333-3333-333333333333",
    ]
    # An entity id equal to a card id is a module PK and is left alone.
    assert kwargs["semantic"]["entities"] == [{"id": "11111111-1111-1111-1111-111111111111"}]
    assert tally.counts == {"remapped": 1, "unresolved": 1}
    empty = {"semantic": {"entities": []}}
    assert rewrite_data_model_revision_row(empty, RemapContext(ids=ids)).counts == {}
    assert empty == {"semantic": {"entities": []}}


async def test_a_physical_model_and_its_observation_transfer_verbatim(db):
    """NDMO C: native types, the unknowns and the catalog read behind a
    reverse-engineered model go with it, and a re-import changes nothing."""
    from datetime import datetime, timezone

    from tests.services.test_data_model_physical import FK, T_USER, physical_ops

    user = await create_user(db, email="dm-phys@test.com", role="admin")
    model = await service.create_model(db, user, name="Orders DB", kind="physical", description="")
    await service.execute_commands(
        db,
        user,
        CardReadScope.everything(),
        model.id,
        expected_revision=0,
        idempotency_key="phys",
        ops=physical_ops(),
    )
    model.architecture_state = "observed"
    snapshot = {"tables": [{"fqn": "svc.db.app.orders"}]}
    db.add(
        DataModelObservation(
            model_id=model.id,
            provider="openmetadata",
            connection_label="Catalog",
            scope={"schema": "svc.db.app"},
            fetched_at=datetime(2026, 12, 14, tzinfo=timezone.utc),
            source_versions={"svc.db.app.orders": 0.3},
            content_hash="a" * 64,
            snapshot=snapshot,
            findings=[{"code": "SRC_CONSTRAINTS_NOT_REPORTED"}],
            unsupported=["check constraints"],
            created_by=user.id,
        )
    )
    await db.flush()
    before = sm.canonical(await store.load_state(db, model.id, "physical"))
    assert before["schema_version"] == 2

    raw = await build_bundle(db)
    await _wipe(db)
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0 and result.total_conflict == 0, result.as_dict()

    assert sm.canonical(await store.load_state(db, model.id, "physical")) == before
    state = await store.load_state(db, model.id, "physical")
    assert state.attributes[T_USER].nullable_known is False
    assert state.relationships[FK].parent_min_known is False
    moved = await db.get(DataModel, model.id)
    assert (moved.kind, moved.architecture_state) == ("physical", "observed")
    obs = (await db.execute(select(DataModelObservation))).scalar_one()
    assert (obs.model_id, obs.snapshot, obs.created_by) == (model.id, snapshot, user.id)
    assert _section(result, "DataModelObservations").created == 1

    again = await apply_bundle(db, parse_bundle(raw), user)
    section = _section(again, "DataModelObservations")
    assert section.created == 0 and section.updated == 0
