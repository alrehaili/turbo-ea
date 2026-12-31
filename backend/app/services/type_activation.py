"""Which GovOrg building blocks a workspace uses (GD-55).

All of them are active until an administrator deactivates one. Inactive is
``card_types.is_hidden``, which every list, menu, filter and report already
leaves out; this module decides when it may be set, and keeps the rest true:

* A type is deactivated only while nothing needs it: no card (an archived one
  counts), no mandatory relationship or approval rule of an active type, no module
  that is switched on, no active extension, survey, collection, portal or sync.
* A type is reactivated once the types it needs itself are active.
* The relation types of an inactive type are hidden with it and come back with it.
  Fields, sections and every other setting stay on the row.
* No writer creates a card of an inactive type (:func:`require_active`).

An inactive type says nothing about a framework requirement: the DGA evidence
pack and the conformance rules go on counting it.

A type of the standard metamodel, or one a GovOrg workspace added itself, is
hidden and shown as before.
"""

from __future__ import annotations

from collections.abc import Collection, Iterable, Mapping
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings
from app.models.card import Card
from app.models.card_type import CardType
from app.models.data_collection import CollectionAssignment
from app.models.relation_type import RelationType
from app.models.servicenow import SnowMapping
from app.models.survey import Survey
from app.models.web_portal import WebPortal
from app.services import semantics

#: What each type needs: every entry is a set of types of which one must be active.
Needs = Mapping[str, list[frozenset[str]]]

_OPEN_ASSIGNMENTS = ("draft", "sent", "returned")


def _get(row: Any, name: str) -> Any:
    return row.get(name) if isinstance(row, Mapping) else getattr(row, name)


def needs_of(rules: Mapping[str, Iterable[dict] | None], relations: Mapping[str, Any]) -> Needs:
    """What the mandatory relationships and the approval rules ask of each type.

    ``rules`` are the approval rules by card type, ``relations`` the relation types
    by key, as rows or as definitions. A need a type could meet itself is none.
    """
    out: dict[str, list[frozenset[str]]] = {key: [] for key in rules}

    def add(type_key: str, others: Collection[str]) -> None:
        if type_key in out and others and type_key not in others:
            out[type_key].append(frozenset(others))

    for relation in relations.values():
        source, target = _get(relation, "source_type_key"), _get(relation, "target_type_key")
        if _get(relation, "source_mandatory"):
            add(source, {target})
        if _get(relation, "target_mandatory"):
            add(target, {source})
    for type_key, listed in rules.items():
        for rule in listed or []:
            links = [
                (relations[link["key"]], link["side"])
                for link in rule.get("require_any_relation") or []
                if link["key"] in relations
            ]
            add(
                type_key,
                {
                    _get(rel, "target_type_key" if side == "source" else "source_type_key")
                    for rel, side in links
                },
            )
    return out


def needed_by(type_key: str, needs: Needs, inactive: Collection[str]) -> list[str]:
    """The active types that would miss ``type_key``."""
    without = {*inactive, type_key}
    return [
        other
        for other, groups in needs.items()
        if other not in without and any(type_key in g and g <= without for g in groups)
    ]


def missing_for(type_key: str, needs: Needs, inactive: Collection[str]) -> list[str]:
    """The inactive types ``type_key`` cannot do without."""
    return sorted({t for g in needs.get(type_key, []) if g <= set(inactive) for t in g})


def settled(wanted: Collection[str], needs: Needs, must_stay: Collection[str]) -> frozenset[str]:
    """``wanted`` as inactive types without the ones that may not be: a type in
    ``must_stay`` (it has cards, a module uses it) and what an active type needs."""
    inactive = set(wanted) - set(must_stay)
    while back := {t for t in inactive if needed_by(t, needs, inactive - {t})}:
        inactive -= back
    return frozenset(inactive)


def module_types(general: Mapping[str, Any]) -> dict[str, str]:
    """``{card type: module}`` for the modules that are switched on."""
    out = {}
    if general.get("bpmEnabled", True):
        out["BusinessProcess"] = "bpm"
    if general.get("ppmEnabled", False):
        out[semantics.type_key("delivery") or ""] = "ppm"
    return out


async def general_settings(db: AsyncSession, *, lock: bool = False) -> dict[str, Any]:
    query = select(AppSettings.general_settings).where(AppSettings.id == "default")
    return (await db.execute(query.with_for_update() if lock else query)).scalar() or {}


async def must_stay_active(db: AsyncSession) -> set[str]:
    """The types with cards and those a module that is switched on works with."""
    held = await db.execute(select(Card.type).distinct())
    return {*held.scalars(), *module_types(await general_settings(db))}


# ── What stands in the way ─────────────────────────────────────────────


def _blocker(reason: str, items: list[dict], count: int | None = None) -> dict:
    return {"reason": reason, "count": len(items) if count is None else count, "items": items}


async def _named(db: AsyncSession, keys: Iterable[str]) -> list[dict]:
    wanted = list(keys)
    rows = await db.execute(
        select(CardType.key, CardType.label)
        .where(CardType.key.in_(wanted))
        .order_by(CardType.sort_order, CardType.key)
    )
    return [{"key": key, "label": label} for key, label in rows]


async def _state(db: AsyncSession) -> tuple[Needs, set[str]]:
    """What every type needs, and the inactive types."""
    types = (
        await db.execute(select(CardType.key, CardType.is_hidden, CardType.approval_rules))
    ).all()
    inactive = {key for key, hidden, _rules in types if hidden}
    relations = (
        await db.execute(
            select(
                RelationType.key,
                RelationType.source_type_key,
                RelationType.target_type_key,
                RelationType.source_mandatory,
                RelationType.target_mandatory,
                RelationType.is_hidden,
                RelationType.source_profile,
            )
        )
    ).all()
    # A relation type of the definition is hidden only because an end is inactive.
    counted = {r.key: r for r in relations if not r.is_hidden or r.source_profile}
    return needs_of({key: rules for key, _hidden, rules in types}, counted), inactive


async def deactivation_blockers(db: AsyncSession, card_type: CardType) -> list[dict]:
    """Everything that keeps ``card_type`` active; empty when nothing does."""
    from app.services.extensions import contribution_guard
    from app.services.extensions.registry import extension_registry

    key = card_type.key
    out = []
    by_status = dict(
        (
            await db.execute(
                select(Card.status, func.count(Card.id))
                .where(Card.type == key)
                .group_by(Card.status)
            )
        )
        .tuples()
        .all()
    )
    if total := sum(by_status.values()):
        out.append({**_blocker("cards", [], total), "archived": total - by_status.get("ACTIVE", 0)})
    needs, inactive = await _state(db)
    if others := needed_by(key, needs, inactive):
        out.append(_blocker("required_by", await _named(db, others)))
    if module := module_types(await general_settings(db)).get(key):
        out.append(_blocker("module", [{"key": module, "label": module.upper()}]))

    await extension_registry.refresh_from_db(db)
    extensions = [
        {"key": k, "label": name} for k, name in contribution_guard.extensions_contributing_to(key)
    ]
    if extensions:
        out.append(_blocker("extension", extensions))

    async def names(reason: str, query: Any) -> None:
        found = [{"key": str(i), "label": name} for i, name in (await db.execute(query)).all()]
        if found:
            out.append(_blocker(reason, found))

    await names(
        "survey",
        select(Survey.id, Survey.name).where(
            Survey.target_type_key == key, Survey.status == "active"
        ),
    )
    await names(
        "portal",
        select(WebPortal.id, WebPortal.name).where(
            WebPortal.card_type == key, WebPortal.is_published.is_(True)
        ),
    )
    asked = await db.scalar(
        select(func.count(CollectionAssignment.id)).where(
            CollectionAssignment.type_keys.contains([key]),
            CollectionAssignment.status.in_(_OPEN_ASSIGNMENTS),
        )
    )
    if asked:
        out.append(_blocker("collection", [], asked))
    synced = await db.scalar(
        select(func.count(SnowMapping.id)).where(
            SnowMapping.card_type_key == key, SnowMapping.is_active.is_(True)
        )
    )
    if synced:
        out.append(_blocker("servicenow", [], synced))
    return out


async def activation_blockers(db: AsyncSession, card_type: CardType) -> list[dict]:
    """The inactive types to activate before ``card_type``."""
    needs, inactive = await _state(db)
    missing = missing_for(card_type.key, needs, inactive)
    return [_blocker("needs", await _named(db, missing))] if missing else []


async def blockers(db: AsyncSession, card_type: CardType) -> list[dict]:
    """What stands in the way of switching ``card_type`` over from where it is."""
    if card_type.source_profile != semantics.GOVORG:
        return []
    if card_type.is_hidden:
        return await activation_blockers(db, card_type)
    return await deactivation_blockers(db, card_type)


# ── The switch ─────────────────────────────────────────────────────────


async def lock_type(db: AsyncSession, card_type: CardType) -> None:
    """One change of activation at a time, and no new card while it is checked:
    :func:`require_active` holds the same row. Reads the row again."""
    await general_settings(db, lock=True)
    await db.refresh(card_type, with_for_update=True)


async def check_switch(db: AsyncSession, card_type: CardType, hidden: bool) -> None:
    """Refuse (409) to switch ``card_type`` while something stands in the way."""
    if card_type.source_profile != semantics.GOVORG:
        return
    await lock_type(db, card_type)
    if card_type.is_hidden == hidden:
        return
    if found := await blockers(db, card_type):
        raise HTTPException(
            409,
            detail={
                "error": "type_activation_blocked",
                "message": f"'{card_type.label}' cannot be "
                f"{'deactivated' if hidden else 'activated'} yet: "
                f"{', '.join(b['reason'] for b in found)}",
                "blockers": found,
            },
        )


async def sync_relation_types(db: AsyncSession) -> None:
    """Hide the definition's relation types with an inactive end, show the others."""
    inactive = await inactive_types(db)
    rows = await db.execute(
        select(RelationType).where(RelationType.source_profile == semantics.GOVORG)
    )
    for row in rows.scalars():
        hidden = row.source_type_key in inactive or row.target_type_key in inactive
        if row.is_hidden != hidden:
            row.is_hidden = hidden


async def inactive_types(db: AsyncSession) -> set[str]:
    """The definition's types that are inactive; empty on another metamodel."""
    rows = await db.execute(
        select(CardType.key).where(
            CardType.source_profile == semantics.GOVORG, CardType.is_hidden.is_(True)
        )
    )
    return set(rows.scalars())


async def inactive_name(db: AsyncSession, type_key: str | None) -> dict[str, str] | None:
    """The name by language of ``type_key`` when it is an inactive building block, else ``None``;
    an active one stays active until the caller's transaction ends."""
    if not type_key or not semantics.is_govorg():
        return None
    held = await db.execute(
        select(CardType.label, CardType.translations, CardType.is_hidden, CardType.source_profile)
        .where(CardType.key == type_key)
        .with_for_update(read=True, key_share=True)
    )
    row = held.first()
    if row is None or not row.is_hidden or row.source_profile != semantics.GOVORG:
        return None
    return {"en": row.label, **((row.translations or {}).get("label") or {})}


async def require_active(db: AsyncSession, type_key: str | None) -> None:
    """Refuse (409) an inactive building block. Every writer that creates a card, or
    something that asks for cards of a type, calls it."""
    if name := await inactive_name(db, type_key):
        raise HTTPException(
            409,
            detail={
                "code": "card_type_inactive",
                "message": f"The building block '{name['en']}' is inactive. An administrator can "
                "activate it in Administration > Metamodel.",
                "params": {"type": name},
            },
        )


async def require_active_for_module(db: AsyncSession, type_key: str | None) -> None:
    """:func:`require_active` for switching a module on. Takes the settings row first,
    as :func:`lock_type` does, so the two wait for each other in one order."""
    await general_settings(db, lock=True)
    await require_active(db, type_key)
