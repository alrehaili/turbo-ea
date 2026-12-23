"""Reusable change-impact / blast-radius engine.

This is the shared traversal that powers:

* the **Change Impact Workbench** (``GET /reports/impact``),
* the ARB review context (``GET /arb/{id}``) and the **Scenario Planning**
  diff/impact rollup,

so the three always agree for the same card, depth and date.

**Two modes** (fix plan Part 03): ``connected`` (default) and ``directed``.
In ``directed`` mode a relation is crossed only as its relation type's
``impact_propagation`` allows (``services/impact_semantics.py``); context-only
and unassessed relations are counted, not walked. The text below describes the
default ``connected`` mode.

**What the result means — connected context, not predicted failure.** The walk
is a breadth-first search over relations in **both** directions from the
centre card to ``depth`` hops. Every card it reaches is *connected* to the
change; whether that card would actually break depends on what each relation
means (an ownership or strategic-alignment link does not propagate an outage)
and on what replaces the changed card. The engine does not model that today,
and says so: the result carries a ``scope`` block naming the meaning
(``connected_context``), the analysis date, the depth, the relation policy and
the limitations a reader must keep in mind (``LIMITATIONS``). ``change_type`` is
carried for the headline; it does not change which cards are reached.

**Graph policy** (``services/graph_scope.py``): cards the reader may not read
are cut, so no path runs through them; cards of hidden card types are left out
and counted; only ACTIVE cards take part; and only relations **in effect on the
analysis date** (``as_of``, default today UTC, ``services/lifecycle.py``) are
walked — a planned or ended relation is counted in ``scope`` instead. The graph
is loaded hop by hop from the centre, never as the whole landscape.

Affected cards are grouped by EA layer (``card_types.category``), classified by
``businessCriticality`` through ``services/criticality.py``, and joined to the
initiatives and — for a reader allowed to see them — the risks that hang off
the affected set.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import not_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.risk import Risk, RiskCard
from app.models.user import User
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.criticality import (
    CRITICAL_TIERS,
    UNKNOWN,
    criticality_tier,
    criticality_value,
)
from app.services.data_model import card_link
from app.services.graph_scope import hidden_card_type_keys
from app.services.impact_semantics import propagates
from app.services.lifecycle import lifecycle_in_effect_sql

# Canonical EA-layer ordering used to sort grouped output. Layers not in this
# list (custom card-type categories) sort last, alphabetically.
LAYER_ORDER = [
    "Strategy",
    "Business",
    "Beneficiary Experience",
    "Application",
    "Data",
    "Technology",
    "Security",
]

# What a result does not establish, as codes the UI translates (see the module
# docstring). ``LIMITATIONS`` is the exploratory (connected-context) set.
LIMITATIONS = (
    # Reached through any relation in either direction, whatever it means.
    "undirected_connectivity",
    # Modify / replace / retire reach the same cards; a replacement's successor
    # is not assessed.
    "change_type_not_modelled",
)

# Directed mode: only relations whose type says a change crosses them, in the
# direction it says (``relation_types.impact_propagation``,
# services/impact_semantics.py). Unassessed types are not walked but counted.
DIRECTED_LIMITATIONS = (
    # Propagation is per relation type, not per relation or attribute.
    "type_level_semantics",
    # Relations of an unassessed type were not followed.
    "unassessed_relation_types_skipped",
)

# A replacement is assessed without its successor: what continues is unknown.
REPLACE_LIMITATION = "successor_not_assessed"

MODES = ("connected", "directed")


def _criticality(card: Card) -> str | None:
    """The ``businessCriticality`` option key stored on a card, if present."""
    return criticality_value(card.attributes)


def _environments(relation: Any) -> list[str]:
    """The environments the relation names; none recorded is an empty list."""
    value = (getattr(relation, "attributes", None) or {}).get("environment")
    return [str(v) for v in (value if isinstance(value, list) else [value]) if v]


async def gather_impact(
    db: AsyncSession,
    center_id: uuid.UUID,
    *,
    depth: int = 2,
    change_type: str = "modify",
    read_scope: CardReadScope,
    as_of: date | None = None,
    include_risks: bool = True,
    mode: str = "connected",
    user: User | None = None,
) -> dict:
    """Compute the blast radius of a change to ``center_id``.

    Returns a JSON-serialisable dict (see module docstring for the shape).
    Raises ``ValueError`` if the center card does not exist, is not active, or
    is hidden from ``read_scope``. Only cards the reader may see take part in
    the traversal, so a path through a hidden card is cut rather than revealed.
    ``include_risks=False`` (a reader without ``risks.view``) withholds the
    risk rows and their count.

    ``mode="connected"`` (default) is the exploratory walk over every relation in
    either direction. ``mode="directed"`` is assessed dependency impact: a
    relation is crossed only in the direction its type's ``impact_propagation``
    allows; ``none`` relations are context and unassessed ones are counted.

    ``user`` is the reader, for the relationships kept in the Data Model
    Designer (``data_model/card_link.projected_links``); without one they are
    left out.
    """
    if mode not in MODES:
        raise ValueError("unknown impact mode")
    directed = mode == "directed"
    analysis_date = as_of or datetime.now(timezone.utc).date()

    # --- Load the center card -------------------------------------------------
    center_res = await db.execute(select(Card).where(Card.id == center_id))
    center = center_res.scalar_one_or_none()
    if (
        center is None
        or center.status != "ACTIVE"
        or not read_scope.readable(center.id, center.type, mode="module")
    ):
        raise ValueError("center card not found or not active")

    # --- Layer map (card type key -> category/layer) and hidden types --------
    ct_res = await db.execute(select(CardType.key, CardType.category))
    layer_by_type: dict[str, str | None] = dict(ct_res.all())
    hidden_types = await hidden_card_type_keys(db)

    rt_res = await db.execute(
        select(
            RelationType.key,
            RelationType.label,
            RelationType.reverse_label,
            RelationType.impact_propagation,
        )
    )
    rel_labels: dict[str, dict] = dict(card_link.LABELS)
    propagation_by_type: dict[str, str | None] = {}
    for key, label, reverse_label, propagation in rt_res.all():
        rel_labels[key] = {"label": label, "reverse_label": reverse_label}
        propagation_by_type[key] = propagation
    non_propagating: set[uuid.UUID] = set()
    unassessed: set[uuid.UUID] = set()

    # --- BFS hop by hop, recording hop distance + shortest name-path ---------
    # path holds the chain of card names from the center to the node (exclusive
    # of the center itself), so the UI can render "App A → Interface B → ...".
    card_map: dict[uuid.UUID, Card] = {center_id: center}
    visited: dict[uuid.UUID, dict] = {
        center_id: {
            "depth": 0,
            "path": [],
            "relation_label": None,
            "also": {},
            "environments": [],
            "verified": True,
        }
    }
    hidden_neighbours: set[uuid.UUID] = set()
    skipped_relations: set[uuid.UUID] = set()
    frontier = [center_id]
    for hop in range(1, depth + 1):
        if not frontier:
            break
        touching = or_(Relation.source_id.in_(frontier), Relation.target_id.in_(frontier))
        in_effect = lifecycle_in_effect_sql(Relation, today=analysis_date)
        rels: list[Relation | card_link.ProjectedLink] = list(
            (await db.execute(select(Relation).where(touching, in_effect))).scalars().all()
        )
        if user is not None:
            rels += await card_link.projected_links(db, user, frontier)
        # Relations not in effect on the analysis date are not walked; they are
        # counted so the result can say how much dated context it left out.
        not_in_effect = await db.execute(select(Relation.id).where(touching, not_(in_effect)))
        skipped_relations.update(rid for (rid,) in not_in_effect.all())

        candidate_ids = {
            other for r in rels for other in (r.source_id, r.target_id) if other not in visited
        }
        if candidate_ids:
            loaded = await db.execute(
                select(Card).where(
                    Card.id.in_(candidate_ids),
                    Card.status == "ACTIVE",
                    *read_scope.where(Card, mode="module"),
                )
            )
            for c in loaded.scalars().all():
                if c.type in hidden_types:
                    hidden_neighbours.add(c.id)
                else:
                    card_map[c.id] = c

        next_frontier: list[uuid.UUID] = []
        for nid in frontier:
            for r in rels:
                if r.source_id == nid:
                    neighbor, forward = r.target_id, True
                elif r.target_id == nid:
                    neighbor, forward = r.source_id, False
                else:
                    continue
                if neighbor not in card_map:
                    continue
                seen = visited.get(neighbor)
                # Another way of the same length is kept; a longer one is not.
                if seen is not None and seen["depth"] != hop:
                    continue
                if directed:
                    crosses = propagates(propagation_by_type.get(r.type), from_source=forward)
                    if crosses is None:
                        unassessed.add(r.id)
                        continue
                    if not crosses:
                        non_propagating.add(r.id)
                        continue
                if seen is not None:
                    if nid != seen["via"]:
                        seen["also"][nid] = card_map[nid].name
                    continue
                info = rel_labels.get(r.type, {})
                fwd = info.get("label") or r.type
                label = fwd if forward else (info.get("reverse_label") or fwd)
                visited[neighbor] = {
                    "depth": hop,
                    "path": visited[nid]["path"] + [card_map[neighbor].name],
                    "relation_label": label,
                    "via": nid,
                    "also": {},
                    "environments": _environments(r),
                    # Every card on the way, itself included, is approved.
                    "verified": visited[nid]["verified"]
                    and card_map[neighbor].approval_status == "APPROVED",
                }
                next_frontier.append(neighbor)
        # Deterministic order: the next hop's paths do not depend on row order.
        frontier = sorted(next_frontier, key=lambda cid: (card_map[cid].name.lower(), str(cid)))

    affected_ids = [cid for cid in visited if cid != center_id]

    # --- Build affected-card rows + group by layer ---------------------------
    affected_rows: list[dict] = []
    by_layer_map: dict[str, list[dict]] = {}
    by_criticality: dict[str, int] = {}
    by_criticality_tier: dict[str, int] = {}
    critical_count = 0
    unclassified_count = 0
    initiative_rows: list[dict] = []

    for cid in affected_ids:
        card = card_map[cid]
        meta = visited[cid]
        layer = layer_by_type.get(card.type) or "Other"
        crit = _criticality(card)
        tier = criticality_tier(crit)
        is_critical = tier in CRITICAL_TIERS
        if is_critical:
            critical_count += 1
        if tier == UNKNOWN:
            unclassified_count += 1
        if crit:
            by_criticality[crit] = by_criticality.get(crit, 0) + 1
        if tier:
            by_criticality_tier[tier] = by_criticality_tier.get(tier, 0) + 1

        row = {
            "id": str(cid),
            "name": card.name,
            "type": card.type,
            "layer": layer,
            "depth": meta["depth"],
            "path": meta["path"],
            "relation_label": meta["relation_label"],
            "also_through": sorted(meta["also"].values(), key=str.lower),
            "state": card.architecture_state,
            "environments": meta["environments"],
            "verified": meta["verified"],
            "criticality": crit,
            "criticality_tier": tier,
            "is_critical": is_critical,
        }
        affected_rows.append(row)
        by_layer_map.setdefault(layer, []).append(row)

        if card.type == semantics.type_key("delivery"):
            initiative_rows.append(
                {
                    "id": str(cid),
                    "name": card.name,
                    "subtype": card.subtype,
                    "depth": meta["depth"],
                }
            )

    # Sort affected rows: nearest first, then critical first, then name.
    affected_rows.sort(key=lambda r: (r["depth"], not r["is_critical"], r["name"].lower()))

    # --- Risks linked to any affected card (or the center) -------------------
    risk_scope_ids = set(affected_ids) | {center_id}
    risk_rows: list[dict] = []
    if include_risks and risk_scope_ids:
        rc_res = await db.execute(
            select(RiskCard.risk_id, RiskCard.card_id).where(RiskCard.card_id.in_(risk_scope_ids))
        )
        risk_to_cards: dict[uuid.UUID, list[uuid.UUID]] = {}
        for risk_id, card_id in rc_res.all():
            risk_to_cards.setdefault(risk_id, []).append(card_id)

        if risk_to_cards:
            risks_res = await db.execute(select(Risk).where(Risk.id.in_(risk_to_cards.keys())))
            for risk in risks_res.scalars().all():
                via_ids = risk_to_cards.get(risk.id, [])
                via_names = [card_map[c].name for c in via_ids if c in card_map]
                risk_rows.append(
                    {
                        "id": str(risk.id),
                        "reference": risk.reference,
                        "title": risk.title,
                        "status": risk.status,
                        "level": risk.residual_level or risk.initial_level,
                        "via_cards": via_names,
                    }
                )
    risk_rows.sort(key=lambda r: r["reference"])

    # --- Assemble grouped-by-layer output in canonical layer order -----------
    def _layer_sort_key(layer: str) -> tuple[int, str]:
        try:
            return (LAYER_ORDER.index(layer), "")
        except ValueError:
            return (len(LAYER_ORDER), layer.lower())

    by_layer = [
        {"layer": layer, "count": len(rows), "cards": rows}
        for layer, rows in sorted(by_layer_map.items(), key=lambda kv: _layer_sort_key(kv[0]))
    ]

    if directed:
        limitations = list(DIRECTED_LIMITATIONS)
    else:
        limitations = list(LIMITATIONS)
    if change_type == "replace" and REPLACE_LIMITATION not in limitations:
        limitations.append(REPLACE_LIMITATION)

    return {
        "center": {
            "id": str(center.id),
            "name": center.name,
            "type": center.type,
            "subtype": center.subtype,
            "layer": layer_by_type.get(center.type) or "Other",
            "criticality": _criticality(center),
            "criticality_tier": criticality_tier(_criticality(center)),
        },
        "change_type": change_type,
        "depth": depth,
        "scope": {
            "meaning": "assessed_dependency_impact" if directed else "connected_context",
            "mode": mode,
            "direction": "per_relation_type" if directed else "undirected",
            # Directed mode only: relations met but not crossed.
            "relations_non_propagating": len(non_propagating) if directed else None,
            "relations_unassessed": len(unassessed) if directed else None,
            "as_of": analysis_date.isoformat(),
            "depth": depth,
            "relations": "in_effect_on_as_of",
            "relations_not_in_effect": len(skipped_relations),
            "hidden_types_included": False,
            "hidden_type_neighbour_count": len(hidden_neighbours),
            "risks_included": include_risks,
            "limitations": limitations,
        },
        "summary": {
            "total_affected": len(affected_ids),
            "by_layer": {row["layer"]: row["count"] for row in by_layer},
            "by_criticality": by_criticality,
            "by_criticality_tier": by_criticality_tier,
            "critical_count": critical_count,
            # Affected cards whose criticality key is a custom option this
            # engine cannot classify (see services/criticality.py).
            "unclassified_criticality_count": unclassified_count,
            "risk_count": len(risk_rows) if include_risks else None,
            "initiative_count": len(initiative_rows),
        },
        "affected": affected_rows,
        "by_layer": by_layer,
        "risks": risk_rows,
        "initiatives": sorted(initiative_rows, key=lambda r: (r["depth"], r["name"].lower())),
    }
