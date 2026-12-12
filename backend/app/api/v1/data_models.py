"""Data Model Designer — isolated POC API.

Every route takes a ``data_models.*`` permission; trace mappings to EA cards
are shaped by the caller's ``CardReadScope`` (module mode): a hidden card's
trace is omitted from content, revisions and exports, and a command naming a
hidden card answers 404. Handlers stay thin — logic lives in
``app.services.data_model`` so it can carry a mutation score.
"""

from __future__ import annotations

import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_card_read_scope, require_permission
from app.database import get_db
from app.models.data_model import DataModel, DataModelRevision, DataModelView
from app.models.user import User
from app.services import audit_changes, audit_log
from app.services.card_read_scope import CardReadScope
from app.services.data_model import inventory, semantic, service
from app.services.data_model.service import ServiceError

router = APIRouter(prefix="/data-models", tags=["data-models"])


def _raise(exc: ServiceError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=exc.as_detail())


class DataModelCreate(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    kind: Literal["conceptual", "logical", "physical"] = "logical"
    description: str | None = Field(default=None, max_length=10_000)


class DataModelCommandRequest(BaseModel):
    expected_revision: int = Field(ge=0)
    idempotency_key: str = Field(min_length=8, max_length=100)
    ops: list[dict[str, Any]] = Field(max_length=service.MAX_OPS_PER_COMMAND)


class DataModelViewCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class DataModelViewPatch(BaseModel):
    expected_view_revision: int = Field(ge=0)
    elements: dict[str, dict[str, Any] | None] = Field(default_factory=dict)
    name: str | None = Field(default=None, min_length=1, max_length=200)


class DataModelCopyPlanRequest(BaseModel):
    entity_ids: list[str] = Field(min_length=1, max_length=500)


class DataModelInventoryProposalRequest(BaseModel):
    card_ids: list[uuid.UUID] = Field(min_length=1, max_length=inventory.MAX_CARDS)


class DataModelImportRequest(BaseModel):
    bundle: dict[str, Any]
    card_map: dict[str, str] = Field(default_factory=dict)


async def _record(
    db: AsyncSession,
    user: User,
    model: DataModel,
    verb: str,
    *,
    items: list[dict] | None = None,
    context: dict[str, Any] | None = None,
) -> None:
    """One ``admin.data_model.<verb>`` row on the Security & admin log, before
    the route's commit. A batch's items are capped so a 5,000-op import cannot
    make the row arbitrarily large."""
    await audit_log.record(
        db,
        action=f"admin.data_model.{verb}",
        category="admin",
        actor=user,
        target=("data_model", str(model.id), model.name),
        items=audit_changes.cap_items(items or []),
        context={"kind": model.kind, "revision": model.revision, **(context or {})},
    )


def _summary(m: DataModel) -> dict:
    return {
        "id": str(m.id),
        "name": m.name,
        "kind": m.kind,
        "status": m.status,
        "description": m.description,
        "revision": m.revision,
        "updated_at": m.updated_at.isoformat() if m.updated_at else None,
    }


async def _model(db: AsyncSession, data_model_id: uuid.UUID) -> DataModel:
    try:
        return await service.get_model(db, data_model_id)
    except ServiceError as exc:
        raise _raise(exc) from None


@router.get("")
async def list_models(
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.view")),
):
    rows = (await db.execute(select(DataModel).order_by(DataModel.name))).scalars().all()
    return [_summary(m) for m in rows]


@router.post("", status_code=201)
async def create_model(
    body: DataModelCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
):
    model = await service.create_model(
        db, user, name=body.name, kind=body.kind, description=body.description
    )
    await _record(db, user, model, "created")
    await db.commit()
    return _summary(model)


@router.get("/{data_model_id}")
async def get_model(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.view")),
):
    model = await _model(db, data_model_id)
    views = (
        (
            await db.execute(
                select(DataModelView)
                .where(DataModelView.model_id == model.id)
                .order_by(DataModelView.created_at)
            )
        )
        .scalars()
        .all()
    )
    revs = (
        await db.execute(
            select(
                DataModelRevision.number,
                DataModelRevision.semantic_hash,
                DataModelRevision.published_at,
            )
            .where(DataModelRevision.model_id == model.id)
            .order_by(DataModelRevision.number)
        )
    ).all()
    return {
        **_summary(model),
        "views": [service.view_dict(v) for v in views],
        "revisions": [
            {
                "number": r.number,
                "semantic_hash": r.semantic_hash,
                "published_at": r.published_at.isoformat() if r.published_at else None,
            }
            for r in revs
        ],
    }


@router.get("/{data_model_id}/content")
async def get_content(
    data_model_id: uuid.UUID,
    view_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.view")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    model = await _model(db, data_model_id)
    try:
        view = await service.get_view(db, model.id, view_id) if view_id else None
    except ServiceError as exc:
        raise _raise(exc) from None
    return await service.read_content(db, scope, model, view=view)


@router.get("/{data_model_id}/search")
async def search_model(
    data_model_id: uuid.UUID,
    q: str = Query(min_length=1, max_length=200),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.view")),
):
    model = await _model(db, data_model_id)
    return await service.search(db, model.id, q, limit)


@router.post("/{data_model_id}/inventory-proposal")
async def inventory_proposal(
    data_model_id: uuid.UUID,
    body: DataModelInventoryProposalRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.edit")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    """What importing these inventory cards would create: each card with the
    attribute cards related to it. Reads only; the import itself is a command."""
    await _model(db, data_model_id)
    try:
        return await inventory.inventory_proposal(db, scope, body.card_ids)
    except ServiceError as exc:
        raise _raise(exc) from None


@router.post("/{data_model_id}/commands")
async def run_commands(
    data_model_id: uuid.UUID,
    body: DataModelCommandRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    items: list[dict] = []
    try:
        result = await service.execute_commands(
            db,
            user,
            scope,
            data_model_id,
            expected_revision=body.expected_revision,
            idempotency_key=body.idempotency_key,
            ops=body.ops,
            audit_items=items,
        )
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    if not result["replayed"]:
        model = await _model(db, data_model_id)
        await _record(db, user, model, "edited", items=items, context={"operations": len(body.ops)})
    await db.commit()
    return result


@router.post("/{data_model_id}/validate")
async def validate_model(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.view")),
):
    model = await _model(db, data_model_id)
    return {"revision": model.revision, "findings": await service.full_validation(db, model)}


@router.post("/{data_model_id}/publish", status_code=201)
async def publish_model(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.publish")),
):
    try:
        rev = await service.publish(db, user, data_model_id)
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    model = await _model(db, data_model_id)
    await _record(db, user, model, "published", context={"published_revision": rev.number})
    await db.commit()
    return {"number": rev.number, "semantic_hash": rev.semantic_hash}


@router.get("/{data_model_id}/revisions/{number}")
async def get_revision(
    data_model_id: uuid.UUID,
    number: int,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.view")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    rev = (
        await db.execute(
            select(DataModelRevision).where(
                DataModelRevision.model_id == data_model_id, DataModelRevision.number == number
            )
        )
    ).scalar_one_or_none()
    if rev is None:
        raise HTTPException(404, {"code": "DM_REVISION_NOT_FOUND", "message": "Not found"})
    return await service.revision_payload(db, scope, rev)


@router.post("/{data_model_id}/views", status_code=201)
async def create_view(
    data_model_id: uuid.UUID,
    body: DataModelViewCreate,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.edit")),
):
    model = await _model(db, data_model_id)
    view = DataModelView(model_id=model.id, name=body.name, elements={})
    db.add(view)
    await db.commit()
    return service.view_dict(view)


@router.patch("/{data_model_id}/views/{view_id}")
async def patch_view(
    data_model_id: uuid.UUID,
    view_id: uuid.UUID,
    body: DataModelViewPatch,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.edit")),
):
    try:
        view = await service.patch_view(
            db,
            data_model_id,
            view_id,
            expected_view_revision=body.expected_view_revision,
            elements=body.elements,
            name=body.name,
        )
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    await db.commit()
    return service.view_dict(view)


@router.post("/{data_model_id}/copy-plan")
async def copy_plan(
    data_model_id: uuid.UUID,
    body: DataModelCopyPlanRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.edit")),
):
    """Ops that duplicate entities with fresh ids — not applied until posted."""
    from app.services.data_model import store

    model = await _model(db, data_model_id)
    state = await store.load_state(db, model.id, model.kind)
    ops, _idmap, external = semantic.plan_copy(state, body.entity_ids)
    return {"ops": ops, "external_relationship_ids": external}


@router.get("/{data_model_id}/export")
async def export_model(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.export")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    model = await _model(db, data_model_id)
    bundle = await service.export_model(db, scope, model)
    await audit_log.record(
        db,
        action="access.export.data_model",
        category="access",
        actor=user,
        target=("data_model", str(model.id), model.name),
        context={
            "format": "json",
            "entities": len(bundle["semantic"]["entities"]),
            "revisions": len(bundle["revisions"]),
        },
    )
    await db.commit()
    return bundle


@router.post("/import", status_code=201)
async def import_model(
    body: DataModelImportRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.import")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    try:
        result = await service.import_model(db, user, scope, body.bundle, card_map=body.card_map)
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    model = await _model(db, uuid.UUID(result["model_id"]))
    await _record(
        db,
        user,
        model,
        "imported",
        context={
            "entities": len((body.bundle.get("semantic") or {}).get("entities") or []),
            "card_links": result["traces_resolved"],
            "unresolved_cards": len(result["unresolved_cards"]),
        },
    )
    await db.commit()
    return result
