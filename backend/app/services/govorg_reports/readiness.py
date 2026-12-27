"""Inventory readiness (FC05-25): what the approved rules still ask of each card.

A draft may be incomplete, so only a card somebody has put forward is measured.
An optional field is never asked for, and what the definition itself has not
decided yet is reported as pending, not as a failure of the card.
"""

from __future__ import annotations

import json
import uuid
from collections import Counter
from functools import lru_cache
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.services import approval_rules, card_flags, relation_circles
from app.services.card_completeness import (
    evaluate,
    load_link_facts,
    load_mandatory_configs,
    optional_relation_sides,
)
from app.services.card_read_scope import CardReadScope
from app.services.data_model import card_link
from app.services.data_quality import load_scoring_contexts, load_scoring_facts, score_breakdown
from app.services.govorg_metamodel import DEFINITION_DIR
from app.services.govorg_reports.graph import brief, by_name
from app.services.govorg_reports.strategy import percent
from app.services.lifecycle import lifecycle_in_effect_sql
from app.services.relation_rules import invalid_attribute

DRAFT = "DRAFT"
#: Findings that keep a card from being ready. The others are only pointed out.
BLOCKING = ("missing_field", "missing_relation", "invalid_value", "conflict")
CHUNK = 500


@lru_cache(maxsize=1)
def _deferred() -> dict[str, list[dict[str, Any]]]:
    found: dict[str, list[dict[str, Any]]] = json.loads(
        (DEFINITION_DIR / "deferred.json").read_text(encoding="utf-8")
    )
    return found


def findings_of(
    *,
    fields: list[str],
    relations: list[dict[str, Any]],
    invalid: str | None,
    crowded: list[str],
    unconfirmed: bool,
    stale: bool,
) -> list[dict[str, Any]]:
    out = [{"kind": "missing_field", "key": key} for key in fields]
    out += [
        {"kind": "missing_relation", "key": r["key"], "side": r["side"], "label": r["label"]}
        for r in relations
    ]
    if invalid is not None:
        out.append({"kind": "invalid_value", "key": invalid})
    out += [{"kind": "conflict", "key": key} for key in crowded]
    if unconfirmed:
        out.append({"kind": "unconfirmed_current"})
    if stale:
        out.append({"kind": "stale"})
    return out


async def _links(
    db: AsyncSession, scope: CardReadScope
) -> tuple[dict[uuid.UUID, list[Card]], dict[uuid.UUID, list[str]]]:
    """Who owns each card, and the relationships it holds more often than allowed."""
    types = {
        rt.key: rt
        for rt in (
            await db.execute(
                select(RelationType).where(
                    RelationType.is_hidden.is_(False),
                    (RelationType.purpose == "ownership")
                    | RelationType.max_sources_per_target.is_not(None)
                    | RelationType.max_targets_per_source.is_not(None),
                )
            )
        ).scalars()
    }
    rows = await db.execute(
        select(Relation.type, Relation.source_id, Relation.target_id).where(
            Relation.type.in_(types), lifecycle_in_effect_sql(Relation)
        )
    )
    held: Counter[tuple[str, str, uuid.UUID]] = Counter()
    owner_ids: dict[uuid.UUID, set[uuid.UUID]] = {}
    for key, source, target in rows.all():
        held[key, "source", source] += 1
        held[key, "target", target] += 1
        if types[key].purpose == "ownership" and types[key].source_type_key == "OrganizationalUnit":
            owner_ids.setdefault(target, set()).add(source)
    crowded: dict[uuid.UUID, list[str]] = {}
    for (key, side, card_id), count in held.items():
        rt = types[key]
        limit = rt.max_targets_per_source if side == "source" else rt.max_sources_per_target
        if limit is not None and count > limit:
            crowded.setdefault(card_id, []).append(key)
    units = await db.execute(
        select(Card).where(
            Card.id.in_({i for ids in owner_ids.values() for i in ids}),
            Card.status == "ACTIVE",
            *scope.where(Card, mode="module"),
        )
    )
    by_id = {c.id: c for c in units.scalars().all()}
    owners = {t: by_name(by_id[i] for i in ids if i in by_id) for t, ids in owner_ids.items()}
    return owners, crowded


async def inventory(db: AsyncSession, scope: CardReadScope) -> dict[str, Any]:
    owners, crowded = await _links(db, scope)
    types = (
        await db.execute(
            select(CardType).where(CardType.is_hidden.is_(False)).order_by(CardType.sort_order)
        )
    ).scalars()
    stale_before = card_flags.stale_cutoff()
    rows: list[dict[str, Any]] = []
    by_type: list[dict[str, Any]] = []
    by_owner: dict[str, dict[str, Any]] = {}
    kinds: Counter[str] = Counter()
    found = await db.execute(
        select(Card).where(Card.status == "ACTIVE", *scope.where(Card, mode="module"))
    )
    cards_of: dict[str, list[Card]] = {}
    for held_card in found.scalars():
        cards_of.setdefault(held_card.type, []).append(held_card)
    contexts = await load_scoring_contexts(db, cards_of)
    configs = await load_mandatory_configs(db, cards_of)
    for card_type in list(types):
        cards = by_name(cards_of.get(card_type.key, []))
        if not cards:
            continue
        ctx, mandatory = contexts.get(card_type.key), configs[card_type.key]
        fields = [
            f
            for section in card_type.fields_schema or []
            for f in section.get("fields") or []
            if isinstance(f, dict)
        ]
        known = {f.get("key") for f in fields}
        ready = eligible = 0
        for start in range(0, len(cards), CHUNK):
            chunk = cards[start : start + CHUNK]
            ids = [c.id for c in chunk]
            facts = await load_scoring_facts(db, ctx, ids) if ctx else {}
            held = (
                {i: fact.links for i, fact in facts.items()}
                if ctx and ctx.mandatory is not None
                else await load_link_facts(db, mandatory, ids)
            )
            ruled = await approval_rules.missing_many(db, card_type.approval_rules, chunk)
            for card in chunk:
                gate = score_breakdown(card, ctx, facts[card.id]) if ctx else None
                rule_fields, rule_relations = ruled[card.id]
                lacking = evaluate(
                    mandatory,
                    held[card.id],
                    optional_relation_sides(card_type.subtypes, card.subtype),
                )["relations"]
                # A key the type does not define is left from another version.
                values = {k: v for k, v in (card.attributes or {}).items() if k in known}
                invalid = invalid_attribute(fields, values)
                findings = findings_of(
                    fields=list(
                        dict.fromkeys(
                            [
                                *(gate.blocked_by_required if gate else []),
                                *(gate.blocked_by_required_builtins if gate else []),
                                *rule_fields,
                            ]
                        )
                    ),
                    relations=list(
                        {(r["key"], r["side"]): r for r in [*lacking, *rule_relations]}.values()
                    ),
                    invalid=invalid["key"] if invalid else None,
                    crowded=crowded.get(card.id, []),
                    # The state of a data model is in the model, not on its card.
                    unconfirmed=card.type != card_link.CARD_TYPE
                    and card.architecture_state == "current"
                    and card.approval_status != "APPROVED",
                    stale=card.updated_at is not None and card.updated_at < stale_before,
                )
                counted = card.approval_status != DRAFT
                is_ready = not any(f["kind"] in BLOCKING for f in findings)
                eligible += counted
                ready += counted and is_ready
                own = owners.get(card.id, [])
                units: list[Card | None] = [*own] or [None]
                for unit in units:
                    key = str(unit.id) if unit else ""
                    row = by_owner.setdefault(
                        key,
                        {
                            "id": key,
                            "owner": brief(unit) if unit else None,
                            "cards": 0,
                            "eligible": 0,
                            "ready": 0,
                        },
                    )
                    row["cards"] += 1
                    row["eligible"] += counted
                    row["ready"] += counted and is_ready
                for kind in {f["kind"] for f in findings if counted or f["kind"] not in BLOCKING}:
                    kinds[kind] += 1
                if findings:
                    rows.append(
                        {
                            **brief(card),
                            "approval": card.approval_status,
                            "eligible": counted,
                            "ready": counted and is_ready,
                            "owners": [brief(u) for u in own],
                            "findings": findings,
                        }
                    )
        by_type.append(
            {
                "type": card_type.key,
                "category": card_type.category,
                "cards": len(cards),
                "eligible": eligible,
                "drafts": len(cards) - eligible,
                "ready": ready,
                "ready_pct": percent(ready, eligible),
            }
        )
    total = sum(t["cards"] for t in by_type)
    eligible = sum(t["eligible"] for t in by_type)
    ready = sum(t["ready"] for t in by_type)
    deferred = _deferred()
    return {
        "cards": rows,
        "types": by_type,
        "owners": sorted(
            ({**o, "ready_pct": percent(o["ready"], o["eligible"])} for o in by_owner.values()),
            key=lambda o: (o["owner"] is None, (o["owner"] or {}).get("name", "").lower()),
        ),
        "pending": [
            {"id": item["ref"], "label": item["label"], "kind": kind}
            for kind, items in deferred.items()
            for item in items
        ],
        "summary": {
            "cards": total,
            "eligible": eligible,
            "drafts": total - eligible,
            "ready": ready,
            "ready_pct": percent(ready, eligible),
            "circles": (await relation_circles.find_circles(db, scope))["total"],
            **{kind: kinds[kind] for kind in (*BLOCKING, "unconfirmed_current", "stale")},
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
