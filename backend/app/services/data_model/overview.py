"""What the list of data models and the model explorer say about a model.

Nothing here is inferred. An owner is the model's recorded owner; a source is
the catalog read an observed model was built from; an application or a data
domain is a card the model itself names (its scope, its business context, a
group's domain), for a reader who may read that card. Two models are related
when an entity of one links to an entity of the other.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from collections.abc import Iterable
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.data_model import (
    DataModel,
    DataModelAttribute,
    DataModelContextRef,
    DataModelEntity,
    DataModelEntityLink,
    DataModelGroup,
    DataModelObservation,
    DataModelTrace,
)
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.data_model import access as dm_access
from app.services.data_model import card_link
from app.services.data_model import roles as dm_roles
from app.services.data_model.semantic import LINK_KINDS

APPLICATION = "Application"
MAX_SUGGESTIONS = 200


def source_of(provider: str, connection: str, scope: Any, fetched_at: Any) -> dict[str, Any]:
    """Where an observed model was read from, as its observation recorded it."""
    schema = scope.get("schema") if isinstance(scope, dict) else None
    fqn = schema.get("fqn") if isinstance(schema, dict) else None
    # A schema is named ``service.database.schema`` in the catalog.
    parts = fqn.split(".") if isinstance(fqn, str) and fqn else []
    return {
        "provider": provider,
        "connection": connection,
        "service": parts[0] if len(parts) >= 3 else None,
        "database": parts[-2] if len(parts) >= 2 else None,
        "schema": parts[-1] if parts else None,
        "fetched_at": fetched_at.isoformat() if fetched_at else None,
    }


async def _sources(db: AsyncSession, ids: list[uuid.UUID]) -> dict[uuid.UUID, dict]:
    o = DataModelObservation
    rows = await db.execute(
        select(o.model_id, o.provider, o.connection_label, o.scope, o.fetched_at)
        .where(o.model_id.in_(ids))
        .order_by(o.fetched_at)
    )
    return {
        r.model_id: source_of(r.provider, r.connection_label, r.scope, r.fetched_at) for r in rows
    }


async def _named_cards(
    db: AsyncSession, scope: CardReadScope, ids: list[uuid.UUID]
) -> dict[uuid.UUID, dict[str, list[dict]]]:
    """``{model_id: {applications, domains}}`` from the cards each model names."""
    c, g = DataModelContextRef, DataModelGroup
    pairs = {
        (r.model_id, r.card_id)
        for r in await db.execute(select(c.model_id, c.card_id).where(c.model_id.in_(ids)))
    } | {
        (r.model_id, r.domain_card_id)
        for r in await db.execute(
            select(g.model_id, g.domain_card_id).where(
                g.model_id.in_(ids), g.domain_card_id.is_not(None)
            )
        )
    }
    if not pairs:
        return {}
    domain_types = set((await dm_roles.get_roles(db))["domain_types"])
    cards = {
        r.id: r
        for r in await db.execute(
            select(Card.id, Card.name, Card.type)
            .where(Card.id.in_({cid for _, cid in pairs}), *scope.where(Card, mode="module"))
            .order_by(Card.name)
        )
    }
    out: dict[uuid.UUID, dict[str, list[dict]]] = defaultdict(
        lambda: {"applications": [], "domains": []}
    )
    for cid, card in cards.items():
        if card.type == APPLICATION:
            bucket = "applications"
        elif card.type in domain_types:
            bucket = "domains"
        else:
            continue
        for mid, named in pairs:
            if named == cid:
                out[mid][bucket].append({"id": str(cid), "name": card.name, "type": card.type})
    return out


async def facets(
    db: AsyncSession, user: User, models: list[DataModel]
) -> dict[uuid.UUID, dict[str, Any]]:
    """Per model: ``owner``, ``source``, ``applications``, ``domains``, how many
    elements it holds and which of ``models`` it is linked to."""
    if not models:
        return {}
    ids = [m.id for m in models]
    owners = {
        r.id: {"id": str(r.id), "display_name": r.display_name}
        for r in await db.execute(
            select(User.id, User.display_name).where(
                User.id.in_({m.owner_id for m in models if m.owner_id})
            )
        )
    }
    sources = await _sources(db, ids)
    cards = await _named_cards(db, await CardReadScope.load(db, user), ids)
    counts = {
        mid: n
        for mid, n in await db.execute(
            select(DataModelEntity.model_id, func.count())
            .where(DataModelEntity.model_id.in_(ids))
            .group_by(DataModelEntity.model_id)
        )
    }
    linked: dict[uuid.UUID, set[str]] = defaultdict(set)
    lk = DataModelEntityLink
    for a, b in await db.execute(
        select(lk.model_id, lk.to_model_id)
        .where(lk.model_id.in_(ids), lk.to_model_id.in_(ids))
        .distinct()
    ):
        linked[a].add(str(b))
        linked[b].add(str(a))
    return {
        m.id: {
            "owner": owners.get(m.owner_id) if m.owner_id else None,
            "source": sources.get(m.id),
            "applications": cards.get(m.id, {}).get("applications", []),
            "domains": cards.get(m.id, {}).get("domains", []),
            "element_count": counts.get(m.id, 0),
            "linked_model_ids": sorted(linked.get(m.id, ())),
        }
        for m in models
    }


async def outline(
    db: AsyncSession, user: User, scope: CardReadScope, model: DataModel
) -> dict[str, Any]:
    """Every element of the model by name, on the canvas or not, light enough
    for a list: no attributes, no definitions."""
    e, a, t, lk = DataModelEntity, DataModelAttribute, DataModelTrace, DataModelEntityLink
    columns = {
        eid: n
        for eid, n in await db.execute(
            select(a.entity_id, func.count()).where(a.model_id == model.id).group_by(a.entity_id)
        )
    }
    traced = {
        r.entity_id
        for r in await db.execute(
            select(t.entity_id)
            .join(Card, Card.id == t.card_id)
            .where(t.model_id == model.id, *scope.where(Card, mode="module"))
        )
    }
    links = (
        await db.execute(select(lk.entity_id, lk.to_model_id).where(lk.model_id == model.id))
    ).all()
    viewable = await _viewable(db, user, {r.to_model_id for r in links})
    linked = {r.entity_id for r in links if r.to_model_id in viewable}
    rows = await db.execute(
        select(e.id, e.name, e.namespace, e.group_id, e.source_ref)
        .where(e.model_id == model.id)
        .order_by(e.name, e.id)
    )
    return {
        "revision": model.revision,
        "entities": [
            {
                "id": str(r.id),
                "name": r.name,
                "namespace": r.namespace,
                "group_id": str(r.group_id) if r.group_id else None,
                "observed": bool(r.source_ref),
                "boundary": bool((r.source_ref or {}).get("boundary")),
                "attribute_count": columns.get(r.id, 0),
                "has_card": r.id in traced,
                "has_link": r.id in linked,
            }
            for r in rows
        ],
    }


async def _viewable(
    db: AsyncSession, user: User, ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, DataModel]:
    wanted = set(ids)
    if not wanted:
        return {}
    models = list(
        (await db.execute(select(DataModel).where(DataModel.id.in_(wanted)))).scalars().all()
    )
    levels = await dm_access.levels_for(db, user, models)
    return {m.id: m for m in models if levels.get(m.id) is not None}


async def link_suggestions(
    db: AsyncSession, user: User, scope: CardReadScope, model: DataModel
) -> dict[str, Any]:
    """Links this model's entities could take, each because both entities name
    the same inventory card. Reads only: a person confirms every one.

    A target sits at a level the link kind allows, in a model the caller may
    view; an entity already linked to that model is not offered another.

    ``existing`` holds the links the entity already has, to models the caller
    may view. ``additional`` says one of them reaches the suggested level, so
    the suggestion would add a second mapping rather than fill a gap.
    """
    kinds = {
        target: kind
        for kind, (start, targets) in LINK_KINDS.items()
        if start == model.kind
        for target in targets
    }
    if not kinds:
        return {"suggestions": [], "truncated": False}
    t, e, lk = DataModelTrace, DataModelEntity, DataModelEntityLink
    mine = (
        await db.execute(
            select(t.entity_id, t.card_id, e.name, Card.name.label("card_name"), Card.type)
            .join(e, (e.model_id == t.model_id) & (e.id == t.entity_id))
            .join(Card, Card.id == t.card_id)
            .where(t.model_id == model.id, *scope.where(Card, mode="module"))
            .order_by(e.name, Card.name)
        )
    ).all()
    if not mine:
        return {"suggestions": [], "truncated": False}
    others = (
        await db.execute(
            select(t.model_id, t.entity_id, t.card_id, e.name)
            .join(e, (e.model_id == t.model_id) & (e.id == t.entity_id))
            .join(DataModel, DataModel.id == t.model_id)
            .where(
                t.card_id.in_({r.card_id for r in mine}),
                t.model_id != model.id,
                DataModel.kind.in_(list(kinds)),
                DataModel.status != "archived",
            )
            .order_by(e.name, t.entity_id)
        )
    ).all()
    models = await _viewable(db, user, {r.model_id for r in others})
    linked: set[tuple[uuid.UUID, uuid.UUID]] = set()
    # A table that has a logical entity reaches the concept through it: a direct
    # link beside that one adds nothing (``lineage.skips_a_level``).
    through_logical: set[uuid.UUID] = set()
    recorded = (
        await db.execute(
            select(lk.entity_id, lk.to_model_id, lk.to_entity_id, DataModel.kind, e.name)
            .join(DataModel, DataModel.id == lk.to_model_id)
            .outerjoin(e, (e.model_id == lk.to_model_id) & (e.id == lk.to_entity_id))
            .where(lk.model_id == model.id)
            .order_by(lk.created_at, lk.id)
        )
    ).all()
    for r in recorded:
        linked.add((r.entity_id, r.to_model_id))
        if r.kind == "logical":
            through_logical.add(r.entity_id)
    shown = {**models, **await _viewable(db, user, {r.to_model_id for r in recorded} - set(models))}
    names = await card_link.names(db, user, shown.values())
    existing: dict[uuid.UUID, list[dict[str, Any]]] = defaultdict(list)
    for r in recorded:
        if r.to_model_id in shown:
            existing[r.entity_id].append(
                {
                    "model": {
                        "id": str(r.to_model_id),
                        "name": names[r.to_model_id],
                        "kind": r.kind,
                    },
                    "entity_id": str(r.to_entity_id),
                    "entity_name": r.name,
                }
            )
    if model.kind == "physical":
        logical_cards = {
            r.card_id
            for r in others
            if r.model_id in models and models[r.model_id].kind == "logical"
        }
        through_logical |= {r.entity_id for r in mine if r.card_id in logical_cards}
    found: dict[tuple[uuid.UUID, uuid.UUID, uuid.UUID], dict[str, Any]] = {}
    for own in mine:
        for other in others:
            target = models.get(other.model_id)
            if (
                target is None
                or other.card_id != own.card_id
                or (own.entity_id, other.model_id) in linked
                or (target.kind == "conceptual" and own.entity_id in through_logical)
            ):
                continue
            row = found.setdefault(
                (own.entity_id, other.model_id, other.entity_id),
                {
                    "entity_id": str(own.entity_id),
                    "entity_name": own.name,
                    "kind": kinds[target.kind],
                    "to_model": {
                        "id": str(target.id),
                        "name": names[target.id],
                        "kind": target.kind,
                    },
                    "to_entity_id": str(other.entity_id),
                    "to_entity_name": other.name,
                    "cards": [],
                    "existing": existing.get(own.entity_id, []),
                    "additional": any(
                        x["model"]["kind"] == target.kind for x in existing.get(own.entity_id, [])
                    ),
                },
            )
            card = {"id": str(own.card_id), "name": own.card_name, "type": own.type}
            if card not in row["cards"]:
                row["cards"].append(card)
    rows = list(found.values())
    return {"suggestions": rows[:MAX_SUGGESTIONS], "truncated": len(rows) > MAX_SUGGESTIONS}
