"""Which cards are architecture changes, and which card type delivers them.

[FORK] One rule for every consumer of the gap traceability: the Gap Analysis
report (``/reports/gap-analysis``), the NORA programme dashboard's gap tile and
the AI-authoring prompt signal. They used to repeat the selection, and each
counted a transition-state Initiative as a change needing its own delivering
initiative, so the trace never terminated (assessment finding F03).

* A **change** is a card in a target or transition architecture state, or a
  current card flagged for retirement — but never a delivery container.
* A **delivery container** is work that delivers changes, not an architecture
  element: ``Initiative`` and the NORA ``Project`` building block (contained by
  an Initiative; it has no relation to architecture elements). Its own
  architecture state still describes it, and the Transition Roadmap still
  lists it — the roadmap schedules delivery work, the gap analysis traces
  architecture changes to it.
* In GovOrg a card a project *Changes* is a change too, whatever its own state.
* **What kind** of change it is comes from what is recorded, never from a default:
  see :func:`recorded_actions`. Nothing recorded is ``not_recorded``.
* A cancelled project delivers nothing, so it neither makes nor traces a change.
* A change is **traced** when it is related to the metamodel's delivery type
  (``semantics.type_key("delivery")``: ``Initiative``, or ``Project`` in GovOrg).
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.relation import Relation
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.delivery_work import cancelled
from app.services.graph_scope import hidden_card_type_keys
from app.services.lifecycle import lifecycle_in_effect_sql

#: Architecture states that make a card a planned change.
CHANGE_STATES: tuple[str, ...] = ("target", "transition")

NOT_RECORDED = "not_recorded"
#: The kinds of change. Where several are recorded for one card, the first of
#: these names it: what ends up retired or replaced is not a new card.
KINDS = ("retire", "replace", "create", "modify")
#: Every recorded wording of a kind: ``change_type`` of a card, ``changeAction``
#: of a GovOrg Changes link, ``transitionRole`` of a standard initiative link.
_KIND_OF = {
    "create": "create",
    "introduces": "create",
    "modify": "modify",
    "modifies": "modify",
    "enhancesModifies": "modify",
    "replace": "replace",
    "consolidate": "replace",
    "replaces": "replace",
    "retire": "retire",
    "retires": "retire",
}
#: GovOrg records a replacement as a relationship from the new card to the old one.
SUCCESSOR_KEYS = ("relApplicationSuccessor", "relTechnologyProductSuccessor", "relAIModelSuccessor")


def is_change(
    card_type: str | None, architecture_state: str | None, change_type: str | None
) -> bool:
    """The pure form of :func:`changed_card_clause`, for one card."""
    if card_type in semantics.type_keys("delivery_containers"):
        return False
    if architecture_state in CHANGE_STATES:
        return True
    return architecture_state == "current" and change_type == "retire"


def changed_card_clause(card: Any) -> Any:
    """SQL condition: ``card`` (the ``Card`` model or an alias) is a change."""
    return (
        (card.architecture_state.in_(CHANGE_STATES))
        | ((card.architecture_state == "current") & (card.change_type == "retire"))
    ) & card.type.not_in(semantics.type_keys("delivery_containers"))


def link_action(relation: Relation) -> str | None:
    """What a delivery link says it does to the card, as recorded."""
    key = "changeAction" if semantics.is_govorg() else "transitionRole"
    return (relation.attributes or {}).get(key)


def recorded_actions(card: Card, said: Iterable[str | None]) -> set[str]:
    """The kinds of change recorded for ``card``; ``said`` is what its links say.

    GovOrg states a change on the project's link, the standard metamodel on the
    card, so each asks its own source first. A card in the target state with
    nothing else recorded is new: its state says that it does not exist yet. A
    current or transition card exists, so without a record its change is unknown.
    """
    stated = {_KIND_OF[a] for a in said if a in _KIND_OF}
    if card.change_type == "retire":
        own = {"retire"}
    elif card.successor_id:
        own = {"replace"}
    else:
        own = {_KIND_OF[card.change_type]} if card.change_type in _KIND_OF else set()
    first, second = (stated, own) if semantics.is_govorg() else (own, stated)
    return first or second or ({"create"} if card.architecture_state == "target" else set())


def kind_of(actions: set[str]) -> str:
    return next((kind for kind in KINDS if kind in actions), NOT_RECORDED)


def delivery_state(said: Iterable[str | None]) -> str:
    """Planned scope is not delivered scope: what the project links say (GD-34)."""
    states = list(said)
    if not states or None in states:
        return "not_stated"
    delivered = states.count("delivered")
    return "planned" if not delivered else "delivered" if delivered == len(states) else "partly"


@dataclass
class ArchitectureChange:
    card: Card
    actions: set[str]
    #: The delivery work that makes the change, with the link that says so.
    links: list[tuple[Card, Relation]] = field(default_factory=list)
    #: The cards it replaces.
    replaces: list[Card] = field(default_factory=list)

    @property
    def kind(self) -> str:
        return kind_of(self.actions)

    @property
    def delivery(self) -> str:
        return delivery_state((r.attributes or {}).get("deliveryStatus") for _, r in self.links)


async def load_changes(db: AsyncSession, scope: CardReadScope) -> list[ArchitectureChange]:
    """Every architecture change the reader may see, classified and traced, by name.

    The one source of the gap and change reports, so that they cannot disagree.
    """
    readable = scope.where(Card, mode="module")
    hidden = await hidden_card_type_keys(db)
    shown = (Card.status == "ACTIVE", Card.type.not_in(hidden), *readable)
    delivery = semantics.type_key("delivery")
    link = [
        (Relation.source_id == Card.id) | (Relation.target_id == Card.id),
        Card.type == delivery,
        *shown,
    ]
    govorg = semantics.is_govorg()
    if govorg:
        # Only a Changes link delivers, and only while in effect (GD-14).
        link += [
            Relation.type.in_(semantics.link_keys("project_change")),
            lifecycle_in_effect_sql(Relation),
        ]
    rows = await db.execute(select(Relation, Card).join(Card, link[0]).where(*link[1:]))
    links: dict[uuid.UUID, list[tuple[Card, Relation]]] = {}
    for relation, work in rows.all():
        if cancelled(work):
            continue
        end = relation.target_id if relation.source_id == work.id else relation.source_id
        links.setdefault(end, []).append((work, relation))

    chosen = changed_card_clause(Card)
    if govorg:
        chosen = or_(chosen, Card.id.in_(list(links)))
    found = await db.execute(
        select(Card).where(
            chosen,
            Card.type.not_in((*semantics.type_keys("delivery_containers"), "Objective")),
            *shown,
        )
    )
    cards = sorted(found.scalars().all(), key=lambda c: (c.name.lower(), str(c.id)))
    replaced = await _replaced(db, readable, cards)
    return [
        ArchitectureChange(
            card,
            recorded_actions(card, (link_action(r) for _, r in links.get(card.id, []))),
            sorted(links.get(card.id, []), key=lambda pair: pair[0].name.lower()),
            replaced.get(card.id, []),
        )
        for card in cards
    ]


async def _replaced(
    db: AsyncSession, readable: tuple[Any, ...], cards: list[Card]
) -> dict[uuid.UUID, list[Card]]:
    """changed card → the cards it replaces, whatever their own state is."""
    rows = await db.execute(
        select(Relation.source_id, Relation.target_id).where(
            Relation.type.in_(SUCCESSOR_KEYS),
            Relation.source_id.in_({c.id for c in cards}),
            lifecycle_in_effect_sql(Relation),
        )
    )
    # ``successor_id`` is the card this one succeeds: the old one.
    pairs = {(c.id, c.successor_id) for c in cards if c.successor_id}
    pairs |= {(new, old) for new, old in rows.all()}
    if not pairs:
        return {}
    found = await db.execute(select(Card).where(Card.id.in_({old for _, old in pairs}), *readable))
    held = {c.id: c for c in found.scalars().all()}
    out: dict[uuid.UUID, list[Card]] = {}
    for new, old in sorted(pairs, key=str):
        if old in held:
            out.setdefault(new, []).append(held[old])
    return out
