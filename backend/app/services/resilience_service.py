"""Resilience / Critical Service analysis (Wave 2 #6).

Maps critical business services down through their dependency chains
(service → process → app → integration → infrastructure → supplier) and surfaces:

* **Critical services** — cards flagged business-critical, with RTO/RPO and
  recovery tier read from the first-class ``rto`` / ``rpo`` / ``recoveryTier``
  Application fields (migration 158). GovOrg records both targets in hours, as
  numbers: 0 is the strictest target, never a missing one.
* **Single points of failure (SPOFs) / concentration risk** — nodes that two or
  more distinct critical services depend on (the more critical services reach a
  node, the higher its blast radius if it fails).
* **RTO/RPO coverage gaps** — critical services missing recovery objectives.

The standard metamodel is walked in both directions, as in ``impact_service``'s
connected mode. GovOrg says for every relationship which way a change travels, so
there the chain holds only what the service depends on: an owning unit or a
strategic goal is no point of failure. DORA / NIS2-aligned.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.risk import Risk
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.criticality import criticality_value, is_critical
from app.services.impact_semantics import propagates
from app.services.lifecycle import lifecycle_in_effect_sql

TARGETS = ("rto", "rpo")


def recorded(attributes: dict | None, key: str) -> str | int | float | None:
    """The recorded recovery value; ``None`` when nothing is. 0 is a value."""
    val = (attributes or {}).get(key)
    if val is None or isinstance(val, (bool, dict, list)):
        return None
    if isinstance(val, (int, float)):
        return val if semantics.is_govorg() else str(val)
    return str(val).strip() or None


def _is_critical(card: Card) -> bool:
    """A critical service. GovOrg records criticality on infrastructure and AI
    components as well: those are what a service depends on, not services."""
    if semantics.is_govorg() and card.type != "Application":
        return False
    return is_critical(card.attributes)


def _recordable_targets(fields_schema: list | None) -> set[str]:
    """The recovery targets a card of this type has a field for."""
    if not semantics.is_govorg():
        return set(TARGETS)
    fields = {f.get("key") for s in fields_schema or [] for f in s.get("fields") or []}
    return fields & set(TARGETS)


async def gather_resilience(db: AsyncSession, *, depth: int = 4, read_scope: CardReadScope) -> dict:
    """Compute critical-service chains, SPOFs, and RTO/RPO gaps."""
    ct_res = await db.execute(
        select(CardType.key, CardType.category, CardType.is_hidden, CardType.fields_schema)
    )
    layer_by_type: dict[str, str | None] = {}
    hidden: set[str] = set()
    targets: dict[str, set[str]] = {}
    for key, category, is_hidden, fields_schema in ct_res.all():
        layer_by_type[key] = category
        targets[key] = _recordable_targets(fields_schema)
        if is_hidden:
            hidden.add(key)

    cards_res = await db.execute(
        select(Card).where(Card.status == "ACTIVE", *read_scope.where(Card, mode="module"))
    )
    card_map: dict[uuid.UUID, Card] = {
        c.id: c for c in cards_res.scalars().all() if c.type not in hidden
    }

    # Current-state reader: only relations in effect today count as a
    # dependency (services/graph_scope.py, services/lifecycle.py).
    rels_res = await db.execute(select(Relation).where(lifecycle_in_effect_sql(Relation)))
    propagation: dict[str, str | None] = {}
    if semantics.is_govorg():
        rt_res = await db.execute(select(RelationType.key, RelationType.impact_propagation))
        propagation = {key: value for key, value in rt_res.all()}
    # card -> the cards whose failure reaches it.
    adj: dict[uuid.UUID, set[uuid.UUID]] = {}
    for r in rels_res.scalars().all():
        if r.source_id in card_map and r.target_id in card_map:
            if not semantics.is_govorg() or propagates(propagation.get(r.type), from_source=False):
                adj.setdefault(r.source_id, set()).add(r.target_id)
            if not semantics.is_govorg() or propagates(propagation.get(r.type), from_source=True):
                adj.setdefault(r.target_id, set()).add(r.source_id)

    critical_roots = [c for c in card_map.values() if _is_critical(c)]

    # For each critical service, BFS its dependency neighbourhood to `depth`.
    concentration: dict[uuid.UUID, set[uuid.UUID]] = {}  # node -> {critical roots reaching it}
    critical_rows: list[dict] = []
    for root in sorted(critical_roots, key=lambda c: c.name.lower()):
        visited: set[uuid.UUID] = {root.id}
        frontier = {root.id}
        for _ in range(depth):
            nxt: set[uuid.UUID] = set()
            for nid in frontier:
                for nb in adj.get(nid, ()):
                    if nb not in visited:
                        visited.add(nb)
                        nxt.add(nb)
            frontier = nxt
        for nid in visited:
            if nid != root.id:
                concentration.setdefault(nid, set()).add(root.id)

        rto = recorded(root.attributes, "rto")
        rpo = recorded(root.attributes, "rpo")
        critical_rows.append(
            {
                "id": str(root.id),
                "name": root.name,
                "type": root.type,
                "criticality": criticality_value(root.attributes),
                "rto": rto,
                "rpo": rpo,
                "recovery_tier": recorded(root.attributes, "recoveryTier"),
                "chain_size": len(visited) - 1,
            }
        )

    # SPOFs: nodes reached by >= 2 distinct critical services, ranked by reach.
    spofs: list[dict] = []
    for nid, roots in concentration.items():
        if len(roots) < 2:
            continue
        card = card_map[nid]
        spofs.append(
            {
                "id": str(nid),
                "name": card.name,
                "type": card.type,
                "layer": layer_by_type.get(card.type) or "Other",
                "is_supplier": card.type == semantics.type_key("provider"),
                "concentration": len(roots),
                "dependents": sorted(card_map[r].name for r in roots),
            }
        )
    spofs.sort(key=lambda s: (-s["concentration"], s["name"].lower()))

    # Already-promoted resilience risks, keyed by the affected card id, so the
    # UI can offer "Open risk R-xxxxxx" instead of "Create risk".
    risk_res = await db.execute(
        select(Risk.id, Risk.reference, Risk.source_ref).where(Risk.source_type == "resilience")
    )
    risk_by_card: dict[str, dict[str, str]] = {
        source_ref: {"risk_id": str(rid), "risk_reference": ref}
        for rid, ref, source_ref in risk_res.all()
        if source_ref
    }

    # RTO/RPO coverage gaps among critical services. A target the metamodel has
    # no field for is not available, never missing.
    gaps: list[dict] = []
    for row in critical_rows:
        missing = [k for k in TARGETS if k in targets[row["type"]] and row[k] is None]
        if missing:
            promoted = risk_by_card.get(row["id"])
            gaps.append(
                {
                    "id": row["id"],
                    "name": row["name"],
                    "missing": missing,
                    "risk_id": promoted["risk_id"] if promoted else None,
                    "risk_reference": promoted["risk_reference"] if promoted else None,
                }
            )

    return {
        "summary": {
            "critical_services": len(critical_rows),
            "spof_count": len(spofs),
            "supplier_spofs": sum(1 for s in spofs if s["is_supplier"]),
            "rto_rpo_gaps": len(gaps),
        },
        "recovery_targets_available": bool(targets.get("Application", set(TARGETS))),
        "critical_services": critical_rows,
        "spofs": spofs,
        "rto_rpo_gaps": gaps,
    }
