"""Read-only evaluation of a versioned conformance policy (fix plan Part 08).

A policy is a list of rules stored as data (``conformance_policies.rules``).
Each rule names one card type and one check:

* ``required_field`` — ``field`` is filled (``description`` reads the card's
  own description; any other key reads ``attributes``);
* ``controlled_value`` — ``field`` holds one of the field's defined options;
* ``owner`` — at least one stakeholder is assigned;
* ``relation`` — at least one relation of ``relation_type`` is in effect today;
* ``freshness`` — confirmed or updated within ``max_age_days``.

Each rule reports its own denominator (ACTIVE cards of the type the reader may
see), pass and fail counts, and a status: ``evaluated``, or ``not_applicable``
with a reason when the install has no such card type, field or relation type —
an absent building block is never counted as a failure. No rule result is
combined with another into one overall percentage, and nothing here reads or
writes completeness (``cards.data_quality``).

``card_type_built_in`` marks whether a rule's type is a shipped (baseline)
building block or an agency extension.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import cast

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.conformance_policy import ConformancePolicy
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.stakeholder import Stakeholder
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.lifecycle import lifecycle_in_effect_sql

RULE_KINDS = ("required_field", "controlled_value", "owner", "relation", "freshness")


def validate_rules(rules: object) -> list[dict]:
    """Return ``rules`` if well formed, else raise ``ValueError`` with the reason."""
    if not isinstance(rules, list) or not rules:
        raise ValueError("rules must be a non-empty list")
    seen: set[str] = set()
    for rule in rules:
        if not isinstance(rule, dict):
            raise ValueError("each rule must be an object")
        rid, ctype, kind = rule.get("id"), rule.get("card_type"), rule.get("kind")
        if not isinstance(rid, str) or not rid or rid in seen:
            raise ValueError("each rule needs a unique id")
        seen.add(rid)
        if not isinstance(ctype, str) or not ctype:
            raise ValueError(f"rule {rid}: card_type is required")
        if kind not in RULE_KINDS:
            raise ValueError(f"rule {rid}: unknown kind")
        if kind in ("required_field", "controlled_value") and not rule.get("field"):
            raise ValueError(f"rule {rid}: field is required")
        if kind == "relation" and not rule.get("relation_type"):
            raise ValueError(f"rule {rid}: relation_type is required")
        if kind == "freshness":
            days = rule.get("max_age_days")
            if not isinstance(days, int) or isinstance(days, bool) or days < 1:
                raise ValueError(f"rule {rid}: max_age_days must be a positive integer")
    return rules


def _field_def(card_type: CardType, key: str) -> dict | None:
    for section in card_type.fields_schema or []:
        for field in section.get("fields", []) or []:
            if field.get("key") == key:
                return cast(dict, field)
    return None


def _filled(value: object) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (list, dict)):
        return bool(value)
    return True


async def active_policy(db: AsyncSession) -> ConformancePolicy | None:
    res = await db.execute(
        select(ConformancePolicy)
        .where(ConformancePolicy.status == "active")
        .order_by(ConformancePolicy.version.desc())
        .limit(1)
    )
    return res.scalar_one_or_none()


async def evaluate_policy(
    db: AsyncSession, policy: ConformancePolicy, *, read_scope: CardReadScope
) -> dict:
    """Evaluate every rule of ``policy`` over the cards ``read_scope`` may read."""
    now = datetime.now(timezone.utc)
    types = {ct.key: ct for ct in (await db.execute(select(CardType))).scalars().all()}
    rel_types = {rt.key: rt for rt in (await db.execute(select(RelationType))).scalars().all()}

    cards_by_type: dict[str, list[Card]] = {}
    wanted = {r["card_type"] for r in policy.rules if r.get("card_type") in types}
    if wanted:
        res = await db.execute(
            select(Card).where(
                Card.type.in_(wanted),
                Card.status == "ACTIVE",
                *read_scope.where(Card, mode="inventory"),
            )
        )
        for card in res.scalars().all():
            cards_by_type.setdefault(card.type, []).append(card)

    results: list[dict] = []
    for rule in policy.rules:
        ctype = types.get(rule.get("card_type"))
        row = {
            "id": rule.get("id"),
            "card_type": rule.get("card_type"),
            "kind": rule.get("kind"),
            "field": rule.get("field"),
            "relation_type": rule.get("relation_type"),
            "max_age_days": rule.get("max_age_days"),
            "card_type_built_in": bool(ctype.built_in) if ctype else None,
            "status": "evaluated",
            "reason": None,
            "total": 0,
            "passed": 0,
            "failed": 0,
            "failing_card_ids": [],
        }
        results.append(row)
        # An inactive GovOrg building block has no cards, which is not an exemption:
        # its rules stay in the policy, evaluated without a card.
        if ctype is None or (ctype.is_hidden and ctype.source_profile != semantics.GOVORG):
            row["status"], row["reason"] = "not_applicable", "card_type_absent"
            continue
        kind = rule.get("kind")
        field = rule.get("field")
        fdef = None
        if kind in ("required_field", "controlled_value") and field != "description":
            fdef = _field_def(ctype, field)
            if fdef is None:
                row["status"], row["reason"] = "not_applicable", "field_absent"
                continue
        if kind == "relation":
            rt = rel_types.get(rule.get("relation_type"))
            if rt is None or ctype.key not in (rt.source_type_key, rt.target_type_key):
                row["status"], row["reason"] = "not_applicable", "relation_type_absent"
                continue

        cards = cards_by_type.get(ctype.key, [])
        ids = [c.id for c in cards]
        ok_ids: set = set()
        if kind == "owner" and ids:
            res = await db.execute(
                select(Stakeholder.card_id).where(Stakeholder.card_id.in_(ids)).distinct()
            )
            ok_ids = {cid for (cid,) in res.all()}
        elif kind == "relation" and ids:
            rel_res = await db.execute(
                select(Relation.source_id, Relation.target_id).where(
                    Relation.type == rule["relation_type"],
                    or_(Relation.source_id.in_(ids), Relation.target_id.in_(ids)),
                    lifecycle_in_effect_sql(Relation, today=now.date()),
                )
            )
            id_set = set(ids)
            for src, tgt in rel_res.all():
                ok_ids.update({src, tgt} & id_set)

        for card in cards:
            attrs = card.attributes or {}
            if kind == "required_field":
                ok = _filled(card.description if field == "description" else attrs.get(field))
            elif kind == "controlled_value":
                value = card.description if field == "description" else attrs.get(field)
                options = {o.get("key") for o in (fdef or {}).get("options", []) or []}
                values = value if isinstance(value, list) else [value]
                ok = _filled(value) and (not options or all(v in options for v in values))
            elif kind == "freshness":
                stamp = card.last_confirmed_at or card.updated_at
                ok = stamp is not None and stamp >= now - timedelta(days=rule["max_age_days"])
            else:
                ok = card.id in ok_ids
            row["total"] += 1
            if ok:
                row["passed"] += 1
            else:
                row["failed"] += 1
                if len(row["failing_card_ids"]) < 50:
                    row["failing_card_ids"].append(str(card.id))

    evaluated = [r for r in results if r["status"] == "evaluated"]
    return {
        "policy": {
            "id": str(policy.id),
            "version": policy.version,
            "name": policy.name,
            "effective_from": policy.effective_from.isoformat() if policy.effective_from else None,
        },
        "assessed_at": now.isoformat(),
        "scope": {
            "cards": "active_readable",
            "relations": "in_effect_today",
            "combined_score": None,
            "completeness_unaffected": True,
        },
        "summary": {
            "rules": len(results),
            "rules_evaluated": len(evaluated),
            "rules_not_applicable": len(results) - len(evaluated),
            "rules_fully_met": sum(1 for r in evaluated if r["total"] and not r["failed"]),
            "rules_without_cards": sum(1 for r in evaluated if not r["total"]),
        },
        "rules": results,
    }


async def next_version(db: AsyncSession) -> int:
    res = await db.execute(select(func.max(ConformancePolicy.version)))
    return (res.scalar() or 0) + 1
