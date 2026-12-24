"""Integration landscape and national services (FC05-18). Not policy compliance."""

from __future__ import annotations

from collections import Counter
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import attribute, brief, briefs, linked, load_graph

_PROVIDES, _CONSUMES = "govorgRel143", "govorgRel167"
_RECEIVES, _DELIVERS = "govorgRel168", "govorgRel169"
_ROUTED, _EXPOSES, _CIRCUIT = "govorgRel170", "govorgRel166", "govorgRel175"

#: What an interface owes its reader. A route is optional and is not asked for.
_NEEDED = ("producer", "consumer", "data", "documentation")


def reach(interface: Card, others: list[Card]) -> set[str]:
    """``national`` / ``sectoral`` / ``international`` / ``external`` ends, from
    the interface's own scope and that of the applications it joins."""
    scope = set(attribute(interface, "connectionScope") or [])
    out = {
        name
        for key, name in (
            ("externalNational", "national"),
            ("externalSectoral", "sectoral"),
            ("externalInternational", "international"),
            ("externalOther", "external"),
        )
        if key in scope
    }
    for card in others:
        if attribute(card, "ownershipScope") not in ("external", "shared"):
            continue
        out |= {"external"}
        out |= {"national", "sectoral"} & {
            {"sectoral": "sectoral", "national": "national"}.get(s, "")
            for s in attribute(card, "channelScope") or []
        }
    # The general word says nothing beside a precise one.
    return out - {"external"} if len(out) > 1 else out


async def landscape(db: AsyncSession, scope: CardReadScope) -> dict[str, Any]:
    graph = await load_graph(
        db,
        scope,
        {"Interface", "Application", "DataObject", "ApplicationFunction", "NetworkCircuit"},
        {_PROVIDES, _CONSUMES, _RECEIVES, _DELIVERS, _ROUTED, _EXPOSES, _CIRCUIT},
    )
    producers, consumers = graph.sources(_PROVIDES), graph.sources(_CONSUMES)
    receives, delivers = graph.targets(_RECEIVES), graph.targets(_DELIVERS)
    routed, exposes = graph.targets(_ROUTED), graph.targets(_EXPOSES)
    circuits = graph.targets(_CIRCUIT)

    same: dict[tuple, list[Card]] = {}
    rows: list[dict[str, Any]] = []
    for card in graph.of("Interface"):
        made, used = linked(producers, card.id), linked(consumers, card.id)
        out, into = linked(delivers, card.id), linked(receives, card.id)
        held = {
            "producer": made,
            "consumer": used,
            "data": [*out, *into],
            "documentation": attribute(card, "documentationURL"),
        }
        if made and out:
            # The same application gives the same data the same way twice.
            key = (
                frozenset(c.id for c in made),
                frozenset(c.id for c in out),
                attribute(card, "connectionPattern"),
            )
            same.setdefault(key, []).append(card)
        rows.append(
            {
                **brief(card),
                "state": card.architecture_state,
                "producers": briefs(made),
                "consumers": briefs(used),
                "delivers": briefs(out),
                "receives": briefs(into),
                "functions": briefs(linked(exposes, card.id)),
                # Empty is a direct connection, never a missing gateway.
                "routed_through": briefs(linked(routed, card.id)),
                "circuits": briefs(linked(circuits, card.id)),
                "scope": attribute(card, "connectionScope") or [],
                "pattern": attribute(card, "connectionPattern"),
                "types": attribute(card, "integrationType") or [],
                "exchange_mode": attribute(card, "exchangeMode"),
                "frequency": attribute(card, "frequency"),
                "documentation": attribute(card, "documentationURL"),
                "reach": sorted(reach(card, [*made, *used])),
                "missing": [key for key in _NEEDED if not held[key]],
                "duplicates": [],
            }
        )
    twins = {c.id: [o for o in group if o.id != c.id] for group in same.values() for c in group}
    cards = {str(c.id): c for c in graph.of("Interface")}
    for row in rows:
        row["duplicates"] = briefs(twins.get(cards[row["id"]].id, []))
    ends = Counter(name for row in rows for name in row["reach"])
    return {
        "interfaces": rows,
        "summary": {
            "interfaces": len(rows),
            "national": ends["national"],
            "sectoral": ends["sectoral"],
            "routed": sum(bool(r["routed_through"]) for r in rows),
            "duplicates": sum(bool(r["duplicates"]) for r in rows),
            "incomplete": sum(bool(r["missing"]) for r in rows),
            "undocumented": sum("documentation" in r["missing"] for r in rows),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
