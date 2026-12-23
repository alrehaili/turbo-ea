"""One Data Model card, one designer model (GovOrg FC06.1, DA-04).

``data_models.card_id`` is the only thing stored. Everything else a card or a
report says about its model is read from the designer when it is asked for:

* **Attributes** (A004-A006): model type, architecture state and published
  revision (``card_models``). ``effective_state`` is the same state in SQL. The
  card's own ``architecture_state`` column means nothing on a Data Model card,
  and ``card_write_service`` refuses to set it.
* **Relationships** the definition keeps in the designer (REL-120, 121, 122,
  123, 731): ``projected_links`` derives them from entity mappings and
  cross-model links. They are never rows of ``relations``.
* **Name and description** belong to the card while a model is linked. The
  model's own columns are what a reader who may not see the card gets, and
  what the model keeps when the link ends (``hand_back``).

A model the reader may not open is reported as ``restricted`` on its card,
without its name, type or state: the card is one-to-one, so an editor must know
it is taken. A card the reader may not read is left out of the model.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import case, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.elements import ColumnElement

from app.models.card import Card
from app.models.data_model import (
    DataModel,
    DataModelEntityLink,
    DataModelObservation,
    DataModelRevision,
    DataModelTrace,
)
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.data_model import access as dm_access
from app.services.data_model.service import ServiceError
from app.services.event_bus import event_bus
from app.services.permission_service import PermissionService

CARD_TYPE = "DataModel"
VIEW = "data_models.view"

# States a person declares. A published revision makes one approved.
DECLARED_STATES = ("current", "target", "transition")

# Card types a mapped entity makes its model "describe" (REL-120, 121, 731).
# The definition lists the same ones in ``native.json`` (``held_in: data_model``).
DESCRIBED_TYPES = ("DataObject", "DataVault", "DataAttribute")

DESCRIBES = "dataModelDescribes"
REFINES = "dataModelRefines"
IMPLEMENTS = "dataModelImplements"
_OF_LINK = {"refines": REFINES, "implements": IMPLEMENTS}

LABELS: dict[str, dict[str, str]] = {
    DESCRIBES: {"label": "Describes", "reverse_label": "Described By"},
    REFINES: {"label": "Refines", "reverse_label": "Refined By"},
    IMPLEMENTS: {"label": "Implements", "reverse_label": "Implemented By"},
}


# ---------------------------------------------------------------------------
# State
# ---------------------------------------------------------------------------


def standing(state: str, published_revision: int | None) -> str:
    """How far a model's state can be relied on: ``observed`` (read from a
    catalog, never an approved design), ``not_stated``, ``proposed`` (declared,
    nothing published) or ``approved`` (declared and published)."""
    if state == "observed":
        return "observed"
    if state not in DECLARED_STATES:
        return "not_stated"
    return "approved" if published_revision else "proposed"


async def published_revisions(
    db: AsyncSession, model_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, int]:
    ids = list(model_ids)
    if not ids:
        return {}
    rows = await db.execute(
        select(DataModelRevision.model_id, func.max(DataModelRevision.number))
        .where(DataModelRevision.model_id.in_(ids))
        .group_by(DataModelRevision.model_id)
    )
    return {mid: number for mid, number in rows.all()}


async def _visible(db: AsyncSession, user: User) -> tuple[bool, ColumnElement[bool] | None]:
    """Whether the user may use data models at all, and which ones they see."""
    if not await PermissionService.has_app_permission(db, user, VIEW):
        return False, None
    return True, await dm_access.visible_filter(db, user)


async def effective_state(db: AsyncSession, user: User) -> ColumnElement[str]:
    """A card's architecture state as this reader sees it, for a ``WHERE``."""
    allowed, visible = await _visible(db, user)
    if not allowed:
        of_model: Any = "none"
    else:
        q = select(DataModel.architecture_state).where(DataModel.card_id == Card.id)
        if visible is not None:
            q = q.where(visible)
        of_model = func.coalesce(q.correlate(Card).scalar_subquery(), "none")
    return case((Card.type == CARD_TYPE, of_model), else_=Card.architecture_state)


async def card_models(
    db: AsyncSession, user: User, cards: Iterable[Card]
) -> dict[uuid.UUID, dict[str, Any]]:
    """``{card_id: model}`` for the Data Model cards among ``cards``.

    A linked model the reader may open: ``{id, kind, architecture_state,
    standing, published_revision}``. One they may not: ``{"restricted": True}``.
    """
    ids = [c.id for c in cards if c.type == CARD_TYPE]
    if not ids:
        return {}
    models = list((await db.execute(select(DataModel).where(DataModel.card_id.in_(ids)))).scalars())
    if not models:
        return {}
    allowed = await PermissionService.has_app_permission(db, user, VIEW)
    levels = await dm_access.levels_for(db, user, models) if allowed else {}
    published = await published_revisions(db, [m.id for m in models])
    out: dict[uuid.UUID, dict[str, Any]] = {}
    for m in models:
        if m.card_id is None:
            continue
        if levels.get(m.id) is None:
            out[m.card_id] = {"restricted": True}
            continue
        number = published.get(m.id)
        out[m.card_id] = {
            "id": str(m.id),
            "kind": m.kind,
            "architecture_state": m.architecture_state,
            "standing": standing(m.architecture_state, number),
            "published_revision": number,
        }
    return out


# ---------------------------------------------------------------------------
# The card a model belongs to
# ---------------------------------------------------------------------------


async def cards_of(
    db: AsyncSession, scope: CardReadScope, models: Iterable[DataModel]
) -> dict[uuid.UUID, Card]:
    """``{model_id: card}`` for the linked cards this reader may read."""
    wanted = {m.card_id: m.id for m in models if m.card_id is not None}
    if not wanted:
        return {}
    rows = await db.execute(
        select(Card).where(Card.id.in_(list(wanted)), *scope.where(Card, mode="module"))
    )
    return {wanted[c.id]: c for c in rows.scalars()}


async def names(db: AsyncSession, user: User, models: Iterable[DataModel]) -> dict[uuid.UUID, str]:
    """What each model is called for this reader: its card's name when linked."""
    rows = list(models)
    if not any(m.card_id for m in rows):
        return {m.id: m.name for m in rows}
    cards = await cards_of(db, await CardReadScope.load(db, user), rows)
    return {m.id: cards[m.id].name if m.id in cards else m.name for m in rows}


async def record_name(db: AsyncSession, model: DataModel) -> str:
    """The name for the Security & admin log, whoever acts."""
    if model.card_id is None:
        return model.name
    name = (await db.execute(select(Card.name).where(Card.id == model.card_id))).scalar()
    return name or model.name


async def hand_back(db: AsyncSession, card_ids: Iterable[uuid.UUID]) -> None:
    """Give the models of ``card_ids`` their card's name and description, before
    the link ends (unlinked, or the card deleted for good)."""
    ids = list(card_ids)
    if not ids:
        return
    rows = await db.execute(
        select(DataModel, Card)
        .join(Card, Card.id == DataModel.card_id)
        .where(DataModel.card_id.in_(ids))
    )
    for model, card in rows.all():
        model.name = card.name[:300]
        model.description = card.description


# ---------------------------------------------------------------------------
# Linking
# ---------------------------------------------------------------------------


def _taken() -> ServiceError:
    return ServiceError(
        409, "DM_CARD_TAKEN", "This card and model cannot be linked: one of them already has a link"
    )


async def require_card_edit(db: AsyncSession, user: User, card_id: uuid.UUID) -> None:
    if not await PermissionService.check_permission(
        db, user, "inventory.edit", card_id, "card.edit"
    ):
        raise ServiceError(403, "DM_CARD_FORBIDDEN", "Not enough permissions on this card")


async def link(
    db: AsyncSession, user: User, scope: CardReadScope, model: DataModel, card_id: uuid.UUID
) -> bool:
    """Link ``model`` to a Data Model card. False when it already is. The caller
    has checked edit access to the model, and commits."""
    # Locked, so two people linking the same card at once get one answer each.
    card = (
        await db.execute(select(Card).where(Card.id == card_id).with_for_update())
    ).scalar_one_or_none()
    if (
        card is None
        or card.status != "ACTIVE"
        or not scope.readable(card.id, card.type, mode="module")
    ):
        raise ServiceError(404, "DM_CARD_NOT_FOUND", "Card not found")
    if card.type != CARD_TYPE:
        raise ServiceError(422, "DM_CARD_TYPE", "Only a Data Model card can have a designer model")
    await require_card_edit(db, user, card.id)
    if model.card_id == card.id:
        return False
    other = await db.execute(select(DataModel.id).where(DataModel.card_id == card.id))
    if model.card_id is not None or other.first() is not None:
        raise _taken()
    model.card_id = card.id
    try:
        await db.flush()
    except IntegrityError:
        raise _taken() from None
    await _publish(db, user, card, "card.data_model.linked")
    return True


async def unlink(db: AsyncSession, user: User, scope: CardReadScope, model: DataModel) -> bool:
    """End the link. Neither the card nor the model is changed otherwise."""
    if model.card_id is None:
        return False
    card = await db.get(Card, model.card_id)
    if card is None or not scope.readable(card.id, card.type, mode="module"):
        raise ServiceError(404, "DM_CARD_NOT_FOUND", "Card not found")
    await require_card_edit(db, user, card.id)
    await hand_back(db, [card.id])
    model.card_id = None
    await db.flush()
    await _publish(db, user, card, "card.data_model.unlinked")
    return True


async def _publish(db: AsyncSession, user: User, card: Card, event_type: str) -> None:
    # The model is not named: a reader of the card may not be allowed to see it.
    await event_bus.publish(
        event_type,
        {"id": str(card.id), "type": card.type, "name": card.name},
        db=db,
        card_id=card.id,
        user_id=user.id,
    )


# ---------------------------------------------------------------------------
# Relationships held in the designer
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class ProjectedLink:
    """A relationship derived from the designer, shaped like a ``Relation`` row
    for the graph readers. ``count`` is how many entities it stands for."""

    type: str
    source_id: uuid.UUID
    target_id: uuid.UUID
    count: int
    # Neither dated nor described: it holds while the designer says so.
    lifecycle: dict | None = None
    description: str | None = None
    attributes: dict = field(default_factory=dict)

    @property
    def id(self) -> uuid.UUID:
        return uuid.uuid5(self.source_id, f"{self.type}:{self.target_id}")


async def projected_links(
    db: AsyncSession, user: User, card_ids: Iterable[uuid.UUID] | None = None
) -> list[ProjectedLink]:
    """The designer's relationships between cards, from the models this reader
    may open; only those touching ``card_ids`` when given. The caller still
    applies its own card scope: an end may be hidden or archived."""
    allowed, visible = await _visible(db, user)
    if not allowed:
        return []
    ids = None if card_ids is None else list(card_ids)
    models = select(DataModel.id, DataModel.card_id).where(DataModel.card_id.is_not(None))
    if visible is not None:
        models = models.where(visible)
    source, target = aliased(models.subquery()), aliased(models.subquery())

    described = (
        select(source.c.card_id, Card.id, func.count(func.distinct(DataModelTrace.entity_id)))
        .select_from(source)
        .join(DataModelTrace, DataModelTrace.model_id == source.c.id)
        .join(Card, Card.id == DataModelTrace.card_id)
        .where(Card.type.in_(DESCRIBED_TYPES))
        .group_by(source.c.card_id, Card.id)
    )
    link_ = DataModelEntityLink
    between = (
        select(link_.kind, source.c.card_id, target.c.card_id, func.count())
        .select_from(link_)
        .join(source, source.c.id == link_.model_id)
        .join(target, target.c.id == link_.to_model_id)
        .group_by(link_.kind, source.c.card_id, target.c.card_id)
    )
    if ids is not None:
        described = described.where(or_(source.c.card_id.in_(ids), Card.id.in_(ids)))
        between = between.where(or_(source.c.card_id.in_(ids), target.c.card_id.in_(ids)))
    out = [ProjectedLink(DESCRIBES, s, t, n) for s, t, n in (await db.execute(described)).all()]
    out += [
        ProjectedLink(_OF_LINK[kind], s, t, n)
        for kind, s, t, n in (await db.execute(between)).all()
        if s != t
    ]
    return out


async def related_cards(
    db: AsyncSession, user: User, scope: CardReadScope, card_id: uuid.UUID
) -> list[dict[str, Any]]:
    """What the designer says about one card, for its page: each relationship
    with the active, readable card at its other end."""
    links = await projected_links(db, user, [card_id])
    others = {(p.target_id if p.source_id == card_id else p.source_id) for p in links}
    if not others:
        return []
    rows = await db.execute(
        select(Card.id, Card.name, Card.type).where(
            Card.id.in_(others), Card.status == "ACTIVE", *scope.where(Card, mode="module")
        )
    )
    cards = {r.id: {"id": str(r.id), "name": r.name, "type": r.type} for r in rows}
    out = []
    for p in links:
        outgoing = p.source_id == card_id
        other = cards.get(p.target_id if outgoing else p.source_id)
        if other is not None:
            out.append({"type": p.type, "outgoing": outgoing, "card": other, "count": p.count})
    return sorted(out, key=lambda r: (r["type"], not r["outgoing"], r["card"]["name"].casefold()))


# ---------------------------------------------------------------------------
# Provenance
# ---------------------------------------------------------------------------


async def provenance(db: AsyncSession, model_id: uuid.UUID) -> dict[str, Any] | None:
    """Where a reverse-engineered model was read from: its latest observation,
    without the captured snapshot. ``None`` for a model designed by hand."""
    o = DataModelObservation
    row = (
        await db.execute(
            select(o.provider, o.connection_label, o.scope, o.fetched_at)
            .where(o.model_id == model_id)
            .order_by(o.fetched_at.desc())
            .limit(1)
        )
    ).first()
    if row is None:
        return None
    return {
        "provider": row.provider,
        "connection": row.connection_label,
        "scope": row.scope,
        "fetched_at": row.fetched_at.isoformat(),
    }
