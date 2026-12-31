"""The one place that decides whether a relation may be written.

Every writer of a ``Relation`` calls :meth:`RelationRules.check` with the ends
already in the relation type's direction (``relation_orientation``) before it
inserts a row, or changes a row's attributes or dates. It raises
:class:`RelationRuleError`, an ``HTTPException`` whose ``detail`` carries a
``code`` and ``params`` the web app translates.

Two levels:

* **Limits** stored on a relation type (``max_sources_per_target``,
  ``max_targets_per_source``, ``exclusive_group``, ``cycle_policy``) apply
  wherever they are set.
* **Structure** (known and visible type, matching ends, no self-link, valid
  attributes, the type's cardinality on every path) applies on a GovOrg database,
  whose metamodel is authoritative. Another database keeps accepting what it
  always accepted.

A limit is about relations in effect at the same time: a row counts when its
period overlaps the new one's from today on. An ended relation is history and a
planned one without an Active date has not started, so neither takes room. A
relation to an archived card takes none either; restoring that card asks again
(:meth:`RelationRules.check_restored`).

A **circle** is judged by meaning, not per relation type: the types of one
``cycle_family`` count together, over any number of links, and the parent and
the successor of a card count as links of their family (:data:`_NATIVE_LINKS`).
``cycle_policy`` says what happens: ``prevent`` refuses the link, ``warn`` stores
it and lists the circle in the Data Quality report (``relation_circles``), and
``allow`` treats a circle as normal.

``test_relation_rules_guard.py`` fails on a module that constructs a
``Relation`` without using this one.
"""

from __future__ import annotations

import uuid
from collections.abc import Collection, Iterable, Mapping
from datetime import date
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services import govorg_metamodel
from app.services.lifecycle import (
    _PLANNED_PHASES,
    _utc_today,
    lifecycle_in_effect,
    lifecycle_in_effect_sql,
    parse_lifecycle_date,
)
from app.services.number_limits import number_problem

Period = tuple[date, date]

PREVENT, WARN, ALLOW = "prevent", "warn", "allow"
CYCLE_POLICIES = (PREVENT, WARN, ALLOW)
STRUCTURE, CONTRIBUTION, REPLACEMENT = "structure", "contribution", "replacement"
#: The columns of a card that are links of a family, and which way they point:
#: a parent contains its child (``to_card``), a child contributes to its parent
#: (``to_value``), a successor replaces the card (``to_card``).
_NATIVE_LINKS = {
    ("parent_id", STRUCTURE): "to_card",
    ("parent_id", CONTRIBUTION): "to_value",
    ("successor_id", REPLACEMENT): "to_card",
}


class RelationRuleError(HTTPException):
    """A relation the rules refuse. ``str(error)`` is the English message."""

    def __init__(self, status: int, code: str, message: str, **params: Any) -> None:
        super().__init__(status, {"code": code, "message": message, "params": params})
        self.code = code
        self.message = message
        self.params = params

    def __str__(self) -> str:
        return self.message


def error_text(exc: HTTPException) -> str:
    """The readable text of an HTTP error whose detail may be structured."""
    detail: Any = exc.detail
    message = detail.get("message") if isinstance(detail, dict) else None
    return message if isinstance(message, str) else str(detail)


def occupied_period(lifecycle: Mapping | None, today: date) -> Period | None:
    """``[start, end)`` in which a relation takes room, from ``today`` on.

    ``None`` when it takes none: ended, or planned with no Active date.
    """
    lc = lifecycle if isinstance(lifecycle, Mapping) else {}
    start = parse_lifecycle_date(lc.get("active"))
    if start is None:
        if any(parse_lifecycle_date(lc.get(p)) is not None for p in _PLANNED_PHASES):
            return None
        start = date.min
    start = max(start, today)
    end = parse_lifecycle_date(lc.get("endOfLife")) or date.max
    return (start, end) if start < end else None


def most_at_once(period: Period, others: Iterable[Period]) -> int:
    """The largest number of ``others`` in effect on one day of ``period``."""
    start, end = period
    overlapping = [(s, e) for s, e in others if s < end and start < e]
    # The count only rises where a period starts, so those days are enough.
    days = {start, *(s for s, _ in overlapping if s > start)}
    return max((sum(s <= day < e for s, e in overlapping) for day in days), default=0)


def _names(label: str | None, translations: Any, part: str = "label") -> dict[str, str]:
    """A label in every language it has, English first."""
    found = translations.get(part) if isinstance(translations, dict) else None
    out = {"en": label or ""}
    if isinstance(found, dict):
        out.update({k: v for k, v in found.items() if isinstance(v, str) and v})
    return out


def _field_names(field: Mapping) -> dict[str, str]:
    return {"en": field.get("label") or field["key"], **(field.get("translations") or {})}


def missing_attribute(
    schema: Iterable[dict] | None, attributes: Mapping | None, existing: Relation | None
) -> dict | None:
    """The first required field left empty. A change that leaves the attributes
    alone is not asked for one."""
    if existing is not None and attributes is None:
        return None
    for field in schema or []:
        if isinstance(field, dict) and field.get("required"):
            if (attributes or {}).get(field.get("key")) in (None, "", []):
                return field
    return None


def invalid_attribute(
    schema: Iterable[dict] | None, attributes: Mapping | None, stored: Mapping | None = None
) -> dict | None:
    """The first field whose value does not fit, or a stand-in for an unknown key.

    A value equal to the ``stored`` one is left alone: a row written before a
    list changed must stay editable. ``None`` and ``""`` mean "empty".
    """
    fields = {f["key"]: f for f in schema or [] if isinstance(f, dict) and f.get("key")}
    for key, value in (attributes or {}).items():
        if stored is not None and key in stored and stored[key] == value:
            continue
        field = fields.get(key)
        if field is None:
            return {"key": key, "label": key}
        if value is None or value == "" or value == []:
            continue
        if not _fits(field, value):
            return field
    return None


def _fits(field: dict, value: Any) -> bool:
    kind = field.get("type")
    options = {o.get("key") for o in field.get("options") or [] if isinstance(o, dict)}
    if kind == "single_select":
        return isinstance(value, str) and value in options
    if kind == "multiple_select":
        return isinstance(value, list) and all(isinstance(v, str) and v in options for v in value)
    if kind == "boolean":
        return isinstance(value, bool)
    if kind in ("number", "cost"):
        return (
            isinstance(value, (int, float))
            and not isinstance(value, bool)
            and number_problem(field, value) is None
        )
    if kind == "date":
        return isinstance(value, str) and parse_lifecycle_date(value) is not None
    if kind in ("text", "url"):
        return isinstance(value, str)
    return True  # A field type an extension adds: its own business.


class RelationRules:
    """The rules of one database, loaded once per request or batch."""

    def __init__(self, strict: bool, types: dict[str, RelationType]) -> None:
        self.strict = strict
        self.types = types

    @classmethod
    async def load(cls, db: AsyncSession, keys: Collection[str] | None = None) -> RelationRules:
        """The rules for ``keys`` (every type when ``None``), with the other
        members of their exclusive groups and circle families."""
        query = select(RelationType)
        if keys is not None:
            groups = select(RelationType.exclusive_group).where(
                RelationType.key.in_(keys), RelationType.exclusive_group.is_not(None)
            )
            families = select(RelationType.cycle_family).where(
                RelationType.key.in_(keys), RelationType.cycle_policy == PREVENT
            )
            query = query.where(
                or_(
                    RelationType.key.in_(keys),
                    RelationType.exclusive_group.in_(groups),
                    RelationType.cycle_family.in_(families),
                )
            )
        rows = (await db.execute(query)).scalars()
        return cls(await govorg_metamodel.is_active(db), {rt.key: rt for rt in rows})

    async def check(
        self,
        db: AsyncSession,
        type_key: str,
        source_id: uuid.UUID,
        target_id: uuid.UUID,
        *,
        attributes: Mapping | None = None,
        lifecycle: Mapping | None = None,
        existing: Relation | None = None,
        ignore: Collection[uuid.UUID] = (),
        allow_hidden: bool = False,
    ) -> None:
        """Raise unless the relation may be written.

        ``existing`` is the row being changed: a value it already holds is not
        judged again, so a row from before a rule stays editable. ``ignore``
        names rows the same operation is about to delete. ``allow_hidden`` is
        for a copy of data that already exists (transfer, rollback).
        """
        rt = self.types.get(type_key)
        if self.strict:
            if rt is None:
                raise RelationRuleError(
                    422,
                    "relation_type_unknown",
                    f"Unknown relation type: {type_key}",
                    relation={"en": type_key},
                )
            await self._check_structure(
                db, rt, source_id, target_id, attributes, existing, allow_hidden
            )
        if rt is None:
            return
        if existing is not None and (
            lifecycle is None or dict(lifecycle) == dict(existing.lifecycle or {})
        ):
            return
        skip = {*ignore, *([existing.id] if existing is not None else [])}
        await self._check_limits(db, rt, source_id, target_id, lifecycle, skip)
        if rt.cycle_policy == PREVENT and lifecycle_in_effect(
            dict(lifecycle or {}), or_planned=True
        ):
            await self._check_cycle(db, rt, source_id, target_id, skip)

    async def refusal(
        self, db: AsyncSession, *args: Any, **kwargs: Any
    ) -> RelationRuleError | None:
        """:meth:`check` for a writer that skips a refused row: the error, or None."""
        try:
            await self.check(db, *args, **kwargs)
        except RelationRuleError as exc:
            return exc
        return None

    async def check_restored(self, db: AsyncSession, card_ids: Collection[uuid.UUID]) -> None:
        """Raise when restoring these archived cards would bring back relations
        that no longer fit, such as a former owner of a card that has a new one.

        Asked before the cards are restored, so nothing has to be undone. A
        circle cannot come back: archived cards count when one is looked for."""
        limited = [
            rt.key for rt in self.types.values() if any(self._limits(rt)) or rt.exclusive_group
        ]
        if not limited or not card_ids:
            return
        restored = set(card_ids)
        rows = (
            await db.execute(
                select(Relation).where(
                    Relation.type.in_(limited),
                    or_(Relation.source_id.in_(card_ids), Relation.target_id.in_(card_ids)),
                    lifecycle_in_effect_sql(Relation, or_planned=True),
                )
            )
        ).scalars()
        for rel in list(rows):
            ends = await self._cards(db, rel.source_id, rel.target_id)
            if any(end[2] == "ARCHIVED" and cid not in restored for cid, end in ends.items()):
                continue
            rt = self.types[rel.type]
            await self._check_limits(
                db, rt, rel.source_id, rel.target_id, rel.lifecycle, {rel.id}, restored
            )

    # ── Structure ──────────────────────────────────────────────────────

    async def _cards(
        self, db: AsyncSession, *ids: uuid.UUID
    ) -> dict[uuid.UUID, tuple[str, str, str]]:
        rows = await db.execute(
            select(Card.id, Card.type, Card.name, Card.status).where(Card.id.in_(ids))
        )
        return {row[0]: (row[1], row[2], row[3]) for row in rows.all()}

    async def _check_structure(
        self,
        db: AsyncSession,
        rt: RelationType,
        source_id: uuid.UUID,
        target_id: uuid.UUID,
        attributes: Mapping | None,
        existing: Relation | None,
        allow_hidden: bool,
    ) -> None:
        relation = _names(rt.label, rt.translations)
        if existing is None:
            if rt.is_hidden and not allow_hidden:
                raise RelationRuleError(
                    422,
                    "relation_type_hidden",
                    f"The relation type '{rt.label}' is no longer in use",
                    relation=relation,
                )
            cards = await self._cards(db, source_id, target_id)
            source, target = cards.get(source_id), cards.get(target_id)
            if source is None or target is None:
                raise RelationRuleError(
                    422, "relation_card_missing", "A card of this relation does not exist"
                )
            if (source[0], target[0]) != (rt.source_type_key, rt.target_type_key):
                names = {
                    key: _names(label, translations)
                    for key, label, translations in await db.execute(
                        select(CardType.key, CardType.label, CardType.translations).where(
                            CardType.key.in_((rt.source_type_key, rt.target_type_key))
                        )
                    )
                }
                source_type = names.get(rt.source_type_key, {"en": rt.source_type_key})
                target_type = names.get(rt.target_type_key, {"en": rt.target_type_key})
                raise RelationRuleError(
                    422,
                    "relation_ends_mismatch",
                    f"'{rt.label}' links {source_type['en']} to {target_type['en']}, "
                    "not these two cards",
                    relation=relation,
                    source_type=source_type,
                    target_type=target_type,
                )
            if source_id == target_id:
                raise RelationRuleError(
                    422,
                    "relation_self_link",
                    f"'{source[1]}' cannot be linked to itself",
                    card=source[1],
                )
        missing = missing_attribute(rt.attributes_schema, attributes, existing)
        if missing is not None:
            raise RelationRuleError(
                422,
                "relation_attribute_required",
                f"'{rt.label}': '{missing.get('label') or missing['key']}' is required",
                relation=relation,
                field=_field_names(missing),
            )
        field = invalid_attribute(
            rt.attributes_schema, attributes, existing.attributes if existing is not None else None
        )
        if field is not None:
            raise RelationRuleError(
                422,
                "relation_attribute_invalid",
                f"'{rt.label}': the value of '{field.get('label') or field['key']}' is not valid",
                relation=relation,
                field=_field_names(field),
            )

    # ── Limits ─────────────────────────────────────────────────────────

    def _limits(self, rt: RelationType) -> tuple[int | None, int | None]:
        """``(sources per target, targets per source)``, ``None`` = no limit."""
        sources, targets = rt.max_sources_per_target, rt.max_targets_per_source
        if self.strict:
            if rt.cardinality == "1:1":
                sources = 1
            if rt.cardinality in ("1:1", "1:n"):
                targets = 1
        return sources, targets

    async def _check_limits(
        self,
        db: AsyncSession,
        rt: RelationType,
        source_id: uuid.UUID,
        target_id: uuid.UUID,
        lifecycle: Mapping | None,
        skip: set[uuid.UUID],
        restored: Collection[uuid.UUID] = (),
    ) -> None:
        max_sources, max_targets = self._limits(rt)
        group = [
            other.key
            for other in self.types.values()
            if rt.exclusive_group
            and other.exclusive_group == rt.exclusive_group
            and other.key != rt.key
        ]
        if max_sources is None and max_targets is None and not group:
            return
        today = _utc_today()
        period = occupied_period(lifecycle, today)
        if period is None:
            return
        # Hold the counted cards until the transaction ends, so two people
        # cannot both find room for the last place. Ordered, so two writers
        # never wait for each other.
        counted = [target_id] if max_sources is not None or group else []
        if max_targets is not None:
            counted.append(source_id)
        await db.execute(
            select(Card.id)
            .where(Card.id.in_(counted))
            .order_by(Card.id)
            .with_for_update(key_share=True)
        )
        await db.flush()
        if max_sources is not None:
            taken = await self._periods(db, [rt.key], "target", target_id, skip, today, restored)
            if most_at_once(period, taken) >= max_sources:
                raise await self._limit_error(db, rt, target_id, max_sources, reverse=True)
        if max_targets is not None:
            taken = await self._periods(db, [rt.key], "source", source_id, skip, today, restored)
            if most_at_once(period, taken) >= max_targets:
                raise await self._limit_error(db, rt, source_id, max_targets, reverse=False)
        if group:
            taken = await self._periods(db, group, "target", target_id, skip, today, restored)
            if most_at_once(period, taken):
                name = (await self._cards(db, target_id))[target_id][1]
                raise RelationRuleError(
                    409,
                    "relation_exclusive",
                    f"'{name}' already has a '{rt.reverse_label or rt.label}' link of another "
                    "kind. Remove or end it first",
                    card=name,
                    relation=self._side_names(rt, reverse=True),
                )

    async def _periods(
        self,
        db: AsyncSession,
        type_keys: list[str],
        end: str,
        card_id: uuid.UUID,
        skip: set[uuid.UUID],
        today: date,
        restored: Collection[uuid.UUID],
    ) -> list[Period]:
        """When the relations of a card, seen from its ``end``, take room."""
        own, other = Relation.source_id, Relation.target_id
        if end == "target":
            own, other = other, own
        rows = await db.execute(
            select(Relation.id, Relation.lifecycle)
            .join(Card, Card.id == other)
            .where(
                Relation.type.in_(type_keys),
                own == card_id,
                lifecycle_in_effect_sql(Relation, today=today, or_planned=True),
                or_(Card.status != "ARCHIVED", Card.id.in_(restored)),
            )
        )
        periods = (occupied_period(lc, today) for rid, lc in rows.all() if rid not in skip)
        return [p for p in periods if p is not None]

    @staticmethod
    def _side_names(rt: RelationType, *, reverse: bool) -> dict[str, str]:
        if reverse and rt.reverse_label:
            return _names(rt.reverse_label, rt.translations, "reverse_label")
        return _names(rt.label, rt.translations)

    async def _limit_error(
        self, db: AsyncSession, rt: RelationType, card_id: uuid.UUID, limit: int, *, reverse: bool
    ) -> RelationRuleError:
        name = (await self._cards(db, card_id))[card_id][1]
        side = self._side_names(rt, reverse=reverse)
        return RelationRuleError(
            409,
            "relation_limit_reached",
            f"'{name}' can have only {limit} '{side['en']}' link at a time. "
            "Remove or end the current one first",
            card=name,
            relation=side,
            limit=limit,
        )

    # ── Circles ────────────────────────────────────────────────────────

    def _family(self, rt: RelationType) -> list[RelationType]:
        """The types whose links count together when a circle is looked for."""
        return [
            other
            for other in self.types.values()
            if other.key == rt.key
            or (
                rt.cycle_family
                and other.cycle_family == rt.cycle_family
                and other.cycle_policy == PREVENT
            )
        ]

    def _can_close(self, types: list[RelationType], start: str, end: str) -> bool:
        """Whether links of ``types`` can lead from a ``start`` card to an ``end``
        card. Only a GovOrg database guarantees the card types at both ends."""
        if not self.strict:
            return True
        reached, frontier = {start}, {start}
        while frontier:
            step = {t.target_type_key for t in types if t.source_type_key in frontier}
            frontier = step - reached
            reached |= frontier
        return end in reached

    async def _lock_family(self, db: AsyncSession, name: str) -> None:
        # Two halves of one circle touch different cards, so the family is locked.
        await db.execute(select(func.pg_advisory_xact_lock(func.hashtext(f"circle:{name}"))))
        await db.flush()

    async def _leads_to(
        self,
        db: AsyncSession,
        types: list[RelationType],
        family: str | None,
        start: Collection[uuid.UUID],
        goal: Collection[uuid.UUID],
        skip: Collection[uuid.UUID] = (),
    ) -> uuid.UUID | None:
        """The ``goal`` card that ``start`` leads to, over any number of links.

        The parent and successor of a card count as links of their family. A
        link that has ended does not count; a planned one does. An archived card
        does, so that restoring it cannot close a circle.
        """
        keys = [t.key for t in types]
        native = {field: way for (field, name), way in _NATIVE_LINKS.items() if name == family}
        seen: set[uuid.UUID] = set()
        frontier = set(start)
        while frontier:
            for card_id in frontier & set(goal):
                return card_id
            seen |= frontier
            rows = await db.execute(
                select(Relation.id, Relation.target_id).where(
                    Relation.type.in_(keys),
                    Relation.source_id.in_(frontier),
                    lifecycle_in_effect_sql(Relation, or_planned=True),
                )
            )
            step = {target for rid, target in rows.all() if rid not in skip}
            for field, way in native.items():
                link = getattr(Card, field)
                query = (
                    select(Card.id).where(link.in_(frontier))
                    if way == "to_card"
                    else select(link).where(Card.id.in_(frontier), link.is_not(None))
                )
                step |= set((await db.execute(query)).scalars())
            frontier = step - seen
        return None

    async def _check_cycle(
        self,
        db: AsyncSession,
        rt: RelationType,
        source_id: uuid.UUID,
        target_id: uuid.UUID,
        skip: set[uuid.UUID],
    ) -> None:
        """Refuse a link whose target already leads back to its source."""
        types = self._family(rt)
        if not self._can_close(types, rt.target_type_key, rt.source_type_key):
            return
        await self._lock_family(db, rt.cycle_family or rt.key)
        if await self._leads_to(db, types, rt.cycle_family, {target_id}, {source_id}, skip):
            name = (await self._cards(db, source_id))[source_id][1]
            raise RelationRuleError(
                409,
                "relation_cycle",
                f"This '{rt.label}' link would lead back to '{name}'",
                card=name,
                relation=_names(rt.label, rt.translations),
            )

    @classmethod
    async def check_native_link(
        cls,
        db: AsyncSession,
        field: str,
        card_ids: Collection[uuid.UUID],
        value: uuid.UUID | None,
    ) -> None:
        """Refuse a parent or successor that would close a circle with relations.

        ``field`` is ``parent_id`` or ``successor_id`` and ``value`` the card it
        is about to hold on every one of ``card_ids``.
        """
        if value is None or not card_ids:
            return
        families = [family for name, family in _NATIVE_LINKS if name == field]
        rows = await db.execute(
            select(RelationType).where(
                RelationType.cycle_policy == PREVENT, RelationType.cycle_family.in_(families)
            )
        )
        rules = cls(await govorg_metamodel.is_active(db), {rt.key: rt for rt in rows.scalars()})
        for family in sorted(families):
            types = [t for t in rules.types.values() if t.cycle_family == family]
            if not types and not rules.strict:
                continue
            await rules._lock_family(db, family)
            start, goal = set(card_ids), {value}
            if _NATIVE_LINKS[field, family] == "to_value":
                start, goal = goal, start
            if await rules._leads_to(db, types, family, start, goal):
                name = (await rules._cards(db, value))[value][1]
                raise RelationRuleError(
                    409,
                    f"{field.removesuffix('_id')}_cycle",
                    f"'{name}' already leads back to this card, so the link would form a circle",
                    card=name,
                )
