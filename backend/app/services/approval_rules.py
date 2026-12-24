"""Conditional approval requirements of a card type (``card_types.approval_rules``).

A rule asks for something only when its condition holds::

    {"id": "budget-currency", "when": {"any_filled": ["budgetAmount"]},
     "require_fields": ["budgetBasis"]}
    {"id": "deviation", "when": {"field": "complianceStatus", "not_equals": ["compliant"]},
     "require_fields": ["complianceNote"]}
    {"id": "owner", "require_any_relation": [{"key": "relA", "side": "target"}, …]}

No ``when`` means always. ``not_equals`` holds for an empty field too: an
exemption applies only once somebody recorded it. Several links in
``require_any_relation`` are alternatives; one of them is enough, and what
counts as held is the mandatory relation's own definition
(``card_completeness.load_link_facts``).

Like the rest of the approval gate, this is asked only when a card is approved,
so a draft saves with gaps.
"""

from __future__ import annotations

import uuid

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
    if "not_equals" in when:
        return value not in when["not_equals"]
    return is_filled(value)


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
    return (await missing_many(db, rules, [card]))[card.id]


async def missing_many(
    db: AsyncSession, rules: list[dict] | None, cards: list[Card]
) -> dict[uuid.UUID, tuple[list[str], list[dict]]]:
    """:func:`missing` for many cards of the one type ``rules`` belongs to."""
    if not rules:
        return {card.id: ([], []) for card in cards}
    groups = [rule for rule in rules if rule.get("require_any_relation")]
    # Only a card a relation rule applies to needs its relations read.
    asked = [c.id for c in cards if any(applies(r, c.attributes or {}) for r in groups)]
    types: dict[str, RelationType] = {}
    if asked:
        found = await db.execute(
            select(RelationType).where(
                RelationType.key.in_(
                    {link["key"] for r in groups for link in r["require_any_relation"]}
                ),
                RelationType.is_hidden.is_(False),
            )
        )
        types = {rt.key: rt for rt in found.scalars()}
    sides = [
        [
            _side(types[link["key"]], link["side"])
            for link in rule["require_any_relation"]
            if link["key"] in types
        ]
        for rule in groups
    ]
    config = MandatoryConfig(sides=tuple(s for group in sides for s in group))
    facts = await load_link_facts(db, config, asked) if asked else {}
    out: dict[uuid.UUID, tuple[list[str], list[dict]]] = {}
    for card in cards:
        attributes = card.attributes or {}
        relations = []
        for rule, group in zip(groups, sides, strict=True):
            if not group or not applies(rule, attributes):
                continue
            if not any((s.key, s.side) in facts[card.id].sides for s in group):
                first, *others = (_entry(s) for s in group)
                relations.append({**first, "alternatives": others} if others else first)
        out[card.id] = (missing_fields(rules, attributes), relations)
    return out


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
