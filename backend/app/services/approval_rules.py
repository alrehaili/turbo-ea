"""Conditional approval requirements of a card type (``card_types.approval_rules``).

A rule asks for something only when its condition holds::

    {"id": "budget-currency", "when": {"any_filled": ["budgetAmount"]},
     "require_fields": ["budgetBasis"]}
    {"id": "deviation", "when": {"field": "complianceStatus", "not_equals": ["compliant"]},
     "require_fields": ["complianceNote"]}
    {"id": "owner", "require_any_relation": [{"key": "relA", "side": "target"}, …]}

No ``when`` means always. ``not_equals`` holds only for a field that has a
value: an empty one is the required-field rule's business. Several links in
``require_any_relation`` are alternatives; one of them is enough, and what
counts as held is the mandatory relation's own definition
(``card_completeness.load_link_facts``).

Like the rest of the approval gate, this is asked only when a card is approved,
so a draft saves with gaps.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation_type import RelationType
from app.services.card_completeness import (
    MandatoryConfig,
    MandatorySide,
    load_link_facts,
)
from app.services.relation_orientation import side_key


def is_filled(value: object) -> bool:
    """A value someone entered: ``0`` and ``False`` are, blanks are not."""
    if isinstance(value, str):
        return bool(value.strip())
    return value is not None and value != [] and value != {}


def applies(rule: dict, attributes: dict) -> bool:
    when = rule.get("when")
    if not when:
        return True
    if "any_filled" in when:
        return any(is_filled(attributes.get(k)) for k in when["any_filled"])
    value = attributes.get(when.get("field"))
    return is_filled(value) and value not in (when.get("not_equals") or [])


def missing_fields(rules: list[dict], attributes: dict) -> list[str]:
    """Field keys the applicable rules ask for that are empty, each once."""
    out: list[str] = []
    for rule in rules:
        if applies(rule, attributes):
            out += [
                k
                for k in rule.get("require_fields") or []
                if not is_filled(attributes.get(k)) and k not in out
            ]
    return out


async def missing(db: AsyncSession, card: Card) -> tuple[list[str], list[dict]]:
    """``(empty field keys, missing relations)`` the type's rules ask ``card``
    for. A missing relation has a mandatory side's shape, plus
    ``alternatives`` where other links would satisfy it too."""
    rules = (
        await db.execute(select(CardType.approval_rules).where(CardType.key == card.type))
    ).scalar_one_or_none()
    if not rules:
        return [], []
    attributes = card.attributes or {}
    fields = missing_fields(rules, attributes)
    groups = [
        rule["require_any_relation"]
        for rule in rules
        if rule.get("require_any_relation") and applies(rule, attributes)
    ]
    if not groups:
        return fields, []
    types = {
        rt.key: rt
        for rt in (
            await db.execute(
                select(RelationType).where(
                    RelationType.key.in_({link["key"] for g in groups for link in g}),
                    RelationType.is_hidden.is_(False),
                )
            )
        ).scalars()
    }
    sides = [
        [_side(types[link["key"]], link["side"]) for link in group if link["key"] in types]
        for group in groups
    ]
    config = MandatoryConfig(sides=tuple(s for group in sides for s in group))
    held = (await load_link_facts(db, config, [card.id]))[card.id].sides
    relations = []
    for group in sides:
        if group and not any((s.key, s.side) in held for s in group):
            first, *others = (_entry(s) for s in group)
            relations.append({**first, "alternatives": others} if others else first)
    return fields, relations


def _side(rt: RelationType, side: str) -> MandatorySide:
    outgoing = side == "source"
    return MandatorySide(
        key=rt.key,
        label=rt.label if outgoing else (rt.reverse_label or rt.label),
        side=side,
        other_type_key=rt.target_type_key if outgoing else rt.source_type_key,
        side_key=side_key(rt, outgoing),
    )


def _entry(side: MandatorySide) -> dict:
    return {
        "key": side.key,
        "label": side.label,
        "side": side.side,
        "other_type_key": side.other_type_key,
    }
