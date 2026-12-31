"""Data Model Designer — isolated POC API.

Every route takes a ``data_models.*`` permission, and then the caller's level
on the one model (``services/data_model/access.py``): a restricted model is
hidden (404) from anyone it is not shared with, and only its owner or an
administrator changes who it is shared with. Trace mappings to EA cards
are shaped by the caller's ``CardReadScope`` (module mode): a hidden card's
trace is omitted from content, revisions and exports, and a command naming a
hidden card answers 404. Handlers stay thin — logic lives in
``app.services.data_model`` so it can carry a mutation score.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_card_read_scope, require_permission
from app.api.v1 import catalog as catalog_api
from app.database import get_db
from app.models.card import Card
from app.models.card_type import CardType
from app.models.data_model import DataModel, DataModelRevision, DataModelView
from app.models.user import User
from app.services import audit_changes, audit_log, card_write_service
from app.services.card_read_scope import CardReadScope, require_card_readable
from app.services.catalog import errors as catalog_errors
from app.services.catalog import service as catalog
from app.services.catalog.errors import CatalogError
from app.services.data_model import access as dm_access
from app.services.data_model import (
    card_link,
    comparison,
    conceptual,
    discovery,
    inventory,
    lineage,
    overview,
    semantic,
    service,
)
from app.services.data_model import reverse_engineering as reverse
from app.services.data_model import roles as dm_roles
from app.services.data_model.service import ServiceError
from app.services.permission_service import PermissionService

router = APIRouter(prefix="/data-models", tags=["data-models"])


def _raise(exc: ServiceError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=exc.as_detail())


HandMadeState = Literal["none", "current", "target", "transition"]


class DataModelCreate(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    kind: Literal["conceptual", "logical", "physical"] = "logical"
    description: str | None = Field(default=None, max_length=10_000)
    architecture_state: HandMadeState = "none"
    # Physical models only: the platform the design is meant for.
    database_engine: str | None = Field(default=None, max_length=100)
    database_name: str | None = Field(default=None, max_length=200)
    scope_card_id: uuid.UUID | None = None
    # The Data Model card this model is drawn for; the model takes its name.
    card_id: uuid.UUID | None = None


class DataModelCardLink(BaseModel):
    """The Data Model card to link; ``null`` creates one named after the model."""

    card_id: uuid.UUID | None = None


class DataModelUpdate(BaseModel):
    """Only the fields sent change. ``observed`` is set by reverse engineering only.

    Name and description of a linked model are its card's: 409 here. Declaring
    an observed model a design, or changing the state of a published model, is
    an approval and needs ``data_models.publish``.
    """

    name: str | None = Field(default=None, min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=10_000)
    architecture_state: HandMadeState | None = None
    # Physical designs only; an observed model names its source instead.
    database_engine: str | None = Field(default=None, max_length=100)
    database_name: str | None = Field(default=None, max_length=200)


class DataModelRolesUpdate(BaseModel):
    concept_types: list[str] = Field(default_factory=list, max_length=200)
    domain_types: list[str] = Field(default_factory=list, max_length=200)
    context_types: list[str] = Field(default_factory=list, max_length=200)
    eligible_relation_types: list[str] = Field(default_factory=list, max_length=200)


class DataModelDiscoveryRequest(BaseModel):
    card_ids: list[uuid.UUID] = Field(min_length=1, max_length=discovery.MAX_CARDS)
    include_context: bool = True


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


class DataModelShareIn(BaseModel):
    user_id: uuid.UUID
    level: Literal["view", "edit"]


class DataModelAccessUpdate(BaseModel):
    access: Literal["open", "restricted"]
    shares: list[DataModelShareIn] = Field(default_factory=list, max_length=500)
    # Sent only to change the owner (administrators only); ``null`` clears it.
    owner_id: uuid.UUID | None = None
    change_owner: bool = False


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
        target=("data_model", str(model.id), await card_link.record_name(db, model)),
        items=audit_changes.cap_items(items or []),
        context={"kind": model.kind, "revision": model.revision, **(context or {})},
    )


class ReverseEngineeringSource(BaseModel):
    """The explorer's selection: one connection, one scoped schema, its tables."""

    connection_id: uuid.UUID
    schema_id: str = Field(min_length=36, max_length=36)
    table_ids: list[str] = Field(min_length=1, max_length=500)
    closure: Literal["none", "parents"] = "none"


class ReverseEngineeringApply(ReverseEngineeringSource):
    content_hash: str = Field(min_length=64, max_length=64)
    name: str = Field(min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=10_000)
    idempotency_key: str = Field(min_length=8, max_length=100)
    # Positions from the explorer's diagram, keyed by its table ids.
    layout: dict[str, dict[str, Any]] | None = Field(default=None, max_length=1_000)


def _summary(m: DataModel, level: str | None = None) -> dict:
    return {
        "id": str(m.id),
        "name": m.name,
        "kind": m.kind,
        "architecture_state": m.architecture_state,
        "status": m.status,
        "description": m.description,
        "revision": m.revision,
        "updated_at": m.updated_at.isoformat() if m.updated_at else None,
        "database_engine": m.database_engine,
        "database_name": m.database_name,
        "access": m.access,
        # The caller's own level on this model: view, edit or manage.
        "my_access": level,
    }


async def _summaries(
    db: AsyncSession,
    user: User,
    models: list[DataModel],
    levels: Mapping[uuid.UUID, str | None],
) -> list[dict]:
    """``_summary`` plus what the links and revisions say. A linked model reads
    its name and description from its card, for a reader who may read the card."""
    cards = {}
    if any(m.card_id for m in models):
        cards = await card_link.cards_of(db, await CardReadScope.load(db, user), models)
    published = await card_link.published_revisions(db, [m.id for m in models])
    facets = await overview.facets(db, user, models)
    out = []
    for m in models:
        row = _summary(m, levels.get(m.id)) | facets[m.id]
        card, number = cards.get(m.id), published.get(m.id)
        if card is not None:
            row |= {"name": card.name, "description": card.description}
        row["card"] = (
            {"id": str(card.id), "name": card.name, "type": card.type, "status": card.status}
            if card is not None
            else None
        )
        row["published_revision"] = number
        row["standing"] = card_link.standing(m.architecture_state, number)
        out.append(row)
    return out


async def _detail(db: AsyncSession, user: User, model: DataModel, level: str) -> dict:
    return (await _summaries(db, user, [model], {model.id: level}))[0]


async def _model(
    db: AsyncSession, data_model_id: uuid.UUID, user: User, need: dm_access.Level
) -> tuple[DataModel, str]:
    """The model and the caller's level on it — 404 when it is missing or
    hidden from them, 403 when they see it but ``need`` is more than they hold."""
    try:
        model = await service.get_model(db, data_model_id)
        level = await dm_access.require(db, user, model, need)
    except ServiceError as exc:
        raise _raise(exc) from None
    except dm_access.AccessDeniedError as exc:
        raise HTTPException(exc.status, {"code": exc.code, "message": exc.message}) from None
    return model, level


@router.get("")
async def list_models(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
):
    q = select(DataModel).order_by(DataModel.name)
    visible = await dm_access.visible_filter(db, user)
    if visible is not None:
        q = q.where(visible)
    rows = list((await db.execute(q)).scalars().all())
    levels = await dm_access.levels_for(db, user, rows)
    return await _summaries(db, user, rows, levels)


@router.post("", status_code=201)
async def create_model(
    body: DataModelCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    items: list[dict] = []
    try:
        model = await service.create_model(
            db,
            user,
            name=body.name,
            kind=body.kind,
            description=body.description,
            architecture_state=body.architecture_state,
            database_engine=body.database_engine,
            database_name=body.database_name,
        )
        if body.scope_card_id is not None:
            if body.kind != "conceptual":
                raise HTTPException(422, "Business scope is available for conceptual models only.")
            registry = await dm_roles.get_roles(db)
            card = await db.get(Card, body.scope_card_id)
            visible = await scope.readable_card_ids(db, {body.scope_card_id}, mode="module")
            if card is None or body.scope_card_id not in visible:
                raise HTTPException(404, "Card not found.")
            if card.type not in registry["domain_types"]:
                raise HTTPException(422, "Choose a visible domain card for the business scope.")
            await service.execute_commands(
                db,
                user,
                scope,
                model.id,
                expected_revision=model.revision,
                idempotency_key=str(uuid.uuid4()),
                ops=[{"op": "context.create", "card_id": str(body.scope_card_id), "role": "scope"}],
                audit_items=items,
            )
        if body.card_id is not None:
            await card_link.link(db, user, scope, model, body.card_id)
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    except HTTPException:
        await db.rollback()
        raise
    await _record(db, user, model, "created", items=items)
    await db.commit()
    await db.refresh(model)
    return await _detail(db, user, model, "manage")


@router.get("/for-card/{card_id}")
async def get_for_card(
    card_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    """What the designer holds about one card.

    For a Data Model card: its model (or ``restricted`` when it has one the
    caller may not open), where a reverse-engineered model was read from, and
    whether the caller may link one. For every card: the relationships the
    designer keeps, such as the models that describe a data object.
    """
    await require_card_readable(db, user, card_id, mode="module")
    card = await db.get(Card, card_id)
    if card is None:
        raise HTTPException(404, "Card not found")
    out: dict[str, Any] = {
        "is_model_card": card.type == card_link.CARD_TYPE,
        "model": None,
        "restricted": False,
        "provenance": None,
        "can_link": False,
        "relationships": await card_link.related_cards(db, user, scope, card.id),
    }
    if not out["is_model_card"]:
        return out
    model = (
        await db.execute(select(DataModel).where(DataModel.card_id == card.id))
    ).scalar_one_or_none()
    if model is not None:
        level = await dm_access.caller_level(db, user, model)
        if level is None:
            out["restricted"] = True
            return out
        out["model"] = await _detail(db, user, model, level)
        out["provenance"] = await card_link.provenance(db, model.id)
    out["can_link"] = (
        card.status == "ACTIVE"
        and (model is None or out["model"]["my_access"] != "view")
        and await PermissionService.has_app_permission(db, user, "data_models.edit")
        and await PermissionService.check_permission(
            db, user, "inventory.edit", card.id, "card.edit"
        )
    )
    return out


@router.get("/roles")
async def get_roles(
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("data_models.view")),
):
    """The conceptual-model role registry as it applies now (metamodel keys only)."""
    return await dm_roles.get_roles(db)


@router.put("/roles")
async def update_roles(
    body: DataModelRolesUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("admin.metamodel")),
):
    try:
        before, after = await dm_roles.save_roles(db, body.model_dump())
    except dm_roles.RoleRegistryError as exc:
        raise HTTPException(
            422,
            {"code": "DM_ROLES_INVALID", "message": str(exc), "errors": exc.errors},
        ) from None
    changes = {
        name: {"old": ", ".join(before[name]) or None, "new": ", ".join(after[name]) or None}
        for name in (*dm_roles.ROLE_LISTS, "eligible_relation_types")
        if before[name] != after[name]
    }
    if changes:
        await audit_log.record(
            db,
            action="admin.data_model.roles_changed",
            category="admin",
            actor=user,
            target=("settings", dm_roles.SETTINGS_KEY, "Conceptual modelling roles"),
            changes=changes,
        )
    await db.commit()
    return after


@router.patch("/{data_model_id}")
async def update_model(
    data_model_id: uuid.UUID,
    body: DataModelUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
):
    model, level = await _model(db, data_model_id, user, "edit")
    wanted = body.model_dump(exclude_unset=True)
    if model.card_id is not None and {"name", "description"} & wanted.keys():
        raise HTTPException(
            409,
            {
                "code": "DM_DETAILS_ON_CARD",
                "message": "The name and description of a linked model are edited on its card",
            },
        )
    published = (await card_link.published_revisions(db, [model.id])).get(model.id)
    if service.state_needs_approval(model, wanted.get("architecture_state"), published):
        await PermissionService.require_permission(db, user, "data_models.publish")
    try:
        changes = service.update_model(model, wanted)
    except ServiceError as exc:
        raise _raise(exc) from None
    if changes:
        await audit_log.record(
            db,
            action="admin.data_model.details_changed",
            category="admin",
            actor=user,
            target=("data_model", str(model.id), await card_link.record_name(db, model)),
            changes=changes,
        )
    await db.commit()
    await db.refresh(model)
    return await _detail(db, user, model, level)


@router.delete("/{data_model_id}", status_code=204)
async def delete_model(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
    scope: CardReadScope = Depends(get_card_read_scope),
) -> None:
    """Delete a model for good, with its views and published revisions.

    Its owner and administrators only; a published model also needs
    ``data_models.publish``. Inventory cards stay, its Data Model card included.
    """
    model, _level = await _model(db, data_model_id, user, "manage")
    published = (await card_link.published_revisions(db, [model.id])).get(model.id)
    if published:
        await PermissionService.require_permission(db, user, "data_models.publish")
    try:
        await card_link.unlink(db, user, scope, model)
        linked = await service.delete_model(db, model.id)
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    # Unlinking gave the model its card's name, so the log names it as people knew it.
    await _record(
        db,
        user,
        model,
        "deleted",
        context={"published_revision": published, "linked_models": linked},
    )
    await db.commit()


async def _new_card(db: AsyncSession, user: User, model: DataModel) -> uuid.UUID:
    """A Data Model card named after ``model``; the caller commits."""
    known = await db.execute(
        select(CardType.id).where(
            CardType.key == card_link.CARD_TYPE, CardType.is_hidden.is_not(True)
        )
    )
    if known.first() is None:
        raise ServiceError(422, "DM_CARD_TYPE", "This workspace has no Data Model card type")
    await PermissionService.require_permission(
        db, user, "inventory.create", card_type_key=card_link.CARD_TYPE
    )
    card = await card_write_service.create_card(
        db,
        card_write_service.WriteActor.from_user(user),
        type_key=card_link.CARD_TYPE,
        name=model.name,
        description=model.description,
    )
    return card.id


@router.put("/{data_model_id}/card")
async def link_card(
    data_model_id: uuid.UUID,
    body: DataModelCardLink,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    """Link the model to its Data Model card in the inventory, one to one."""
    model, level = await _model(db, data_model_id, user, "edit")
    try:
        model = await service.get_model(db, model.id, lock=True)
        if body.card_id is None and model.card_id is not None:
            raise ServiceError(409, "DM_CARD_TAKEN", "This model already has a card")
        card_id = body.card_id or await _new_card(db, user, model)
        if await card_link.link(db, user, scope, model, card_id):
            await _record(db, user, model, "card_linked")
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    except HTTPException:
        await db.rollback()
        raise
    await db.commit()
    await db.refresh(model)
    return await _detail(db, user, model, level)


@router.delete("/{data_model_id}/card")
async def unlink_card(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    """End the link. The card and the model, with its revisions, both stay."""
    model, level = await _model(db, data_model_id, user, "edit")
    try:
        model = await service.get_model(db, model.id, lock=True)
        if await card_link.unlink(db, user, scope, model):
            await _record(db, user, model, "card_unlinked")
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    await db.commit()
    await db.refresh(model)
    return await _detail(db, user, model, level)


@router.get("/{data_model_id}/trace")
async def get_trace(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
):
    """Conceptual → logical → physical, one row per recorded chain."""
    model, _level = await _model(db, data_model_id, user, "view")
    return await lineage.trace(db, user, model)


async def _require_reverse(db: AsyncSession, user: User, *perms: str) -> None:
    for perm in ("catalog.view", "data_models.import", *perms):
        await PermissionService.require_permission(db, user, perm)


async def _read_catalog(db: AsyncSession, body: ReverseEngineeringSource) -> dict[str, Any]:
    """The explorer's graph for the selection. Commits ``db`` (releasing its
    connection) before the upstream read, so call it after every DB read."""
    ids = [i.lower() for i in body.table_ids]
    if not catalog_api.valid_id(body.schema_id) or not all(map(catalog_api.valid_id, ids)):
        raise catalog_api.http_error(
            CatalogError(catalog_errors.BAD_REQUEST, 422, "Invalid schema or table id.")
        )
    snap = await catalog_api.load_enabled(db, body.connection_id)
    try:
        return await catalog.build_graph(snap, body.schema_id, ids, body.closure, snap.max_tables)
    except CatalogError as exc:
        raise catalog_api.http_error(exc) from None


@router.post("/reverse-engineering/preview")
async def reverse_engineering_preview(
    body: ReverseEngineeringSource,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
):
    """What "Save as physical draft" would create from the catalog. Writes nothing."""
    await _require_reverse(db, user)
    return reverse.preview(await _read_catalog(db, body))


@router.post("/reverse-engineering/apply", status_code=201)
async def reverse_engineering_apply(
    body: ReverseEngineeringApply,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
):
    """Create a physical draft from a fresh read of the catalog. A repeated
    ``idempotency_key`` returns the model the first request created."""
    await _require_reverse(db, user)
    done = await reverse.find_applied(db, user, body.idempotency_key)
    if done is not None:
        model, level = await _model(db, done, user, "view")
        return {**await _detail(db, user, model, level), "replayed": True}
    graph = await _read_catalog(db, body)
    try:
        model, report = await reverse.apply(
            db,
            user,
            graph,
            expected_hash=body.content_hash,
            name=body.name,
            description=body.description,
            request_key=body.idempotency_key,
            layout=body.layout,
        )
        await _record(
            db,
            user,
            model,
            "reverse_engineered",
            context={
                "connection": graph["connection"]["name"],
                "entities": report["tables"],
                "columns": report["columns"],
                "relationships": report["relationships"],
            },
        )
        await db.commit()
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    except IntegrityError:
        # The same key raced in from a second request: answer with its model.
        await db.rollback()
        done = await reverse.find_applied(db, user, body.idempotency_key)
        if done is None:
            raise
        model, level = await _model(db, done, user, "view")
        return {**await _detail(db, user, model, level), "replayed": True}
    return {**await _detail(db, user, model, "manage"), "replayed": False, "counts": report}


@router.get("/{data_model_id}")
async def get_model(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
):
    model, level = await _model(db, data_model_id, user, "view")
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
        **await _detail(db, user, model, level),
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
    user: User = Depends(require_permission("data_models.view")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    model, _level = await _model(db, data_model_id, user, "view")
    try:
        view = await service.get_view(db, model.id, view_id) if view_id else None
    except ServiceError as exc:
        raise _raise(exc) from None
    return await service.read_content(db, scope, model, view=view, user=user)


@router.get("/{data_model_id}/outline")
async def get_outline(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    """Every element of the model by name, whether a view shows it or not."""
    model, _level = await _model(db, data_model_id, user, "view")
    return await overview.outline(db, user, scope, model)


@router.get("/{data_model_id}/link-suggestions")
async def get_link_suggestions(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    """Entities of other models that name the same inventory card and could be
    linked to this model's. Reads only; each link is a command a person sends."""
    model, _level = await _model(db, data_model_id, user, "view")
    return await overview.link_suggestions(db, user, scope, model)


@router.get("/{data_model_id}/search")
async def search_model(
    data_model_id: uuid.UUID,
    q: str = Query(min_length=1, max_length=200),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
):
    model, _level = await _model(db, data_model_id, user, "view")
    return await service.search(db, model.id, q, limit)


@router.post("/{data_model_id}/inventory-proposal")
async def inventory_proposal(
    data_model_id: uuid.UUID,
    body: DataModelInventoryProposalRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    """What importing these inventory cards would create: each card with the
    attribute cards related to it. Reads only; the import itself is a command."""
    await _model(db, data_model_id, user, "edit")
    try:
        return await inventory.inventory_proposal(db, scope, body.card_ids)
    except ServiceError as exc:
        raise _raise(exc) from None


@router.post("/{data_model_id}/inventory-discovery")
async def inventory_discovery(
    data_model_id: uuid.UUID,
    body: DataModelDiscoveryRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    """What adding these inventory cards to a conceptual model would bring:
    each card with its role, and the eligible inventory relations among them
    and the cards already in the model. Reads only; adding is a command."""
    model, _level = await _model(db, data_model_id, user, "edit")
    try:
        return await discovery.discover(
            db, scope, model, body.card_ids, include_context=body.include_context
        )
    except ServiceError as exc:
        raise _raise(exc) from None


@router.get("/{data_model_id}/inventory-comparison")
async def inventory_comparison(
    data_model_id: uuid.UUID,
    revision: int | None = Query(default=None, ge=1),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    """Compare the persisted relationships of the draft (or of published
    ``revision``) with the live inventory: matched, changed, missing, manual
    and new. Reads only; it never changes the model or a revision (Q8)."""
    model, _level = await _model(db, data_model_id, user, "view")
    rev = None
    if revision is not None:
        rev = (
            await db.execute(
                select(DataModelRevision).where(
                    DataModelRevision.model_id == data_model_id,
                    DataModelRevision.number == revision,
                )
            )
        ).scalar_one_or_none()
        if rev is None:
            raise HTTPException(404, {"code": "DM_REVISION_NOT_FOUND", "message": "Not found"})
    try:
        return await comparison.compare(db, scope, model, rev)
    except ServiceError as exc:
        raise _raise(exc) from None


@router.get("/{data_model_id}/entities/{entity_id}/links")
async def entity_links(
    data_model_id: uuid.UUID,
    entity_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
):
    """Cross-model links from and to one entity, each only where the caller
    can view the other model."""
    model, _level = await _model(db, data_model_id, user, "view")
    return await conceptual.entity_links(db, user, model, str(entity_id))


@router.post("/{data_model_id}/commands")
async def run_commands(
    data_model_id: uuid.UUID,
    body: DataModelCommandRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    await _model(db, data_model_id, user, "edit")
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
        model, _level = await _model(db, data_model_id, user, "edit")
        await _record(db, user, model, "edited", items=items, context={"operations": len(body.ops)})
    await db.commit()
    return result


@router.post("/{data_model_id}/validate")
async def validate_model(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    model, _level = await _model(db, data_model_id, user, "view")
    return {
        "revision": model.revision,
        "findings": await service.full_validation(db, model, scope),
    }


@router.post("/{data_model_id}/publish", status_code=201)
async def publish_model(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.publish")),
):
    await _model(db, data_model_id, user, "edit")
    try:
        rev = await service.publish(db, user, data_model_id)
    except ServiceError as exc:
        await db.rollback()
        raise _raise(exc) from None
    model, _level = await _model(db, data_model_id, user, "edit")
    await _record(db, user, model, "published", context={"published_revision": rev.number})
    await db.commit()
    return {"number": rev.number, "semantic_hash": rev.semantic_hash}


@router.get("/{data_model_id}/revisions/{number}")
async def get_revision(
    data_model_id: uuid.UUID,
    number: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
    scope: CardReadScope = Depends(get_card_read_scope),
):
    await _model(db, data_model_id, user, "view")
    rev = (
        await db.execute(
            select(DataModelRevision).where(
                DataModelRevision.model_id == data_model_id, DataModelRevision.number == number
            )
        )
    ).scalar_one_or_none()
    if rev is None:
        raise HTTPException(404, {"code": "DM_REVISION_NOT_FOUND", "message": "Not found"})
    return await service.revision_payload(db, scope, rev, user, include_live_card_labels=True)


@router.post("/{data_model_id}/views", status_code=201)
async def create_view(
    data_model_id: uuid.UUID,
    body: DataModelViewCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.edit")),
):
    model, _level = await _model(db, data_model_id, user, "edit")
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
    user: User = Depends(require_permission("data_models.edit")),
):
    await _model(db, data_model_id, user, "edit")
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
    user: User = Depends(require_permission("data_models.edit")),
):
    """Ops that duplicate entities with fresh ids — not applied until posted."""
    from app.services.data_model import store

    model, _level = await _model(db, data_model_id, user, "edit")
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
    model, _level = await _model(db, data_model_id, user, "view")
    bundle = await service.export_model(db, scope, model, user)
    await audit_log.record(
        db,
        action="access.export.data_model",
        category="access",
        actor=user,
        target=("data_model", str(model.id), await card_link.record_name(db, model)),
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
    model, _level = await _model(db, uuid.UUID(result["model_id"]), user, "manage")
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


@router.get("/{data_model_id}/access")
async def get_access(
    data_model_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
):
    """Who the model is shared with. Its owner and administrators only: the
    list names people, which no one else who can open the model needs."""
    model, _level = await _model(db, data_model_id, user, "manage")
    return await dm_access.access_payload(db, user, model)


@router.put("/{data_model_id}/access")
async def update_access(
    data_model_id: uuid.UUID,
    body: DataModelAccessUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("data_models.view")),
):
    model, _level = await _model(db, data_model_id, user, "manage")
    shares = {s.user_id: s.level for s in body.shares}
    if len(shares) != len(body.shares):
        raise HTTPException(
            422, {"code": "DM_SHARE_DUPLICATE", "message": "A person is listed twice"}
        )
    try:
        changes, items = await dm_access.update_access(
            db,
            user,
            model,
            access=body.access,
            shares=shares,
            owner_id=body.owner_id,
            change_owner=body.change_owner,
        )
    except dm_access.AccessDeniedError as exc:
        await db.rollback()
        raise HTTPException(exc.status, {"code": exc.code, "message": exc.message}) from None
    if changes or items:
        await audit_log.record(
            db,
            action="admin.data_model.access_changed",
            category="admin",
            actor=user,
            target=("data_model", str(model.id), await card_link.record_name(db, model)),
            changes=changes,
            items=audit_changes.cap_items(items),
        )
    await db.commit()
    return await dm_access.access_payload(db, user, model)
