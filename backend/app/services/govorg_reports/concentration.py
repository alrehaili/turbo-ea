"""Infrastructure dependencies and concentration (FC05-15).

Physical capacity and virtual allocation are never added. An asset counts once in
a scope however many ways lead to it. A critical application with one recorded
host is a case to review: that no second one is recorded does not prove a single
point of failure, and nothing here certifies resilience.
"""

from __future__ import annotations

import uuid
from collections import Counter, defaultdict
from collections.abc import Iterable
from datetime import date
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import (
    attribute,
    brief,
    briefs,
    by_name,
    choice,
    choices,
    is_current,
    linked,
    load_graph,
)
from app.services.govorg_reports.paths import below, merged, onward, reached_cards
from app.services.govorg_reports.views import ASSETS, CONTAINS, SITE_HOSTS

_LOCATIONS = ("Datacenter", "CloudEnvironment")
_SCOPES = (*_LOCATIONS, "InfrastructureCluster")
#: What says where it runs: the link points from it to its host.
_RUNS_ON = ("govorgRel210", "govorgRel211", "govorgRel214", "govorgRel215")
_ON_PLATFORM = "govorgRel213"
CRITICAL = ("critical", "high")


def capacity(cards: Iterable[Card], cpu: str, ram: str) -> dict[str, Any]:
    """Recorded totals, and how many cards lack one of the two figures."""
    found = list(cards)
    totals = {key: [attribute(c, key) for c in found] for key in (cpu, ram)}
    known = {key: [v for v in values if v is not None] for key, values in totals.items()}
    return {
        "count": len(found),
        "cpu": sum(known[cpu]) if known[cpu] else None,
        "ram_gb": sum(known[ram]) if known[ram] else None,
        "missing": sum(1 for pair in zip(totals[cpu], totals[ram]) if None in pair),
    }


async def report(db: AsyncSession, scope: CardReadScope, today: date) -> dict[str, Any]:
    hosted_on = (*semantics.link_keys("application_host"), _ON_PLATFORM)
    graph = await load_graph(
        db,
        scope,
        {"Datacenter", "Application", *ASSETS},
        {*SITE_HOSTS, *CONTAINS, *_RUNS_ON, *hosted_on},
    )
    for card_id in [i for i, c in graph.cards.items() if not is_current(c, today)]:
        del graph.cards[card_id]
    holds = merged(graph.targets(*SITE_HOSTS, *CONTAINS), graph.sources(*_RUNS_ON))
    runs_here, hosts = graph.sources(*hosted_on), graph.targets(*hosted_on)
    located: dict[uuid.UUID, dict[uuid.UUID, Card]] = defaultdict(dict)
    scopes = []
    for place in graph.of(*_SCOPES):
        inside = [r for r in below(holds, onward(holds, place, [])) if r[0].id != place.id]
        found = [
            *onward(runs_here, place, []),
            *(a for asset in inside for a in onward(runs_here, *asset)),
        ]
        apps = {card.id: card for card, _ in found}
        if place.type in _LOCATIONS:
            for app_id in apps:
                located[app_id][place.id] = place
        of_type: dict[str, list[Card]] = defaultdict(list)
        for card, _ in inside:
            of_type[card.type].append(card)
        servers = {
            kind: [s for s in of_type["Server"] if attribute(s, "serverType") == kind]
            for kind in ("physical", "virtual", None)
        }
        critical = [a for a in apps.values() if choice(a, "criticality") in CRITICAL]
        dates = [c.updated_at for c, _ in inside if c.updated_at]
        scopes.append(
            {
                **brief(place),
                "assets": {key: len(cards) for key, cards in sorted(of_type.items()) if cards},
                "hosts": capacity(of_type["PhysicalHost"], "physicalCPUCores", "physicalRam"),
                "virtual_servers": capacity(servers["virtual"], "cpuCount", "ramGB"),
                "physical_servers": capacity(servers["physical"], "cpuCount", "ramGB"),
                "untyped_servers": len(servers[None]),
                "without_environment": sum(
                    1
                    for c in of_type["Server"]
                    if not set(choices(c, "environment")) - {"notSpecified"}
                ),
                "applications": reached_cards(place, found),
                "critical": briefs(critical),
                "oldest_update": min(dates).date().isoformat() if dates else None,
            }
        )
    applications = graph.of("Application")
    rows = []
    for app in applications:
        direct = {h.id: h for h in linked(hosts, app.id)}
        rows.append(
            {
                **brief(app),
                "criticality": choice(app, "criticality"),
                "hosts": briefs(direct.values()),
                "locations": [brief(c) for c in by_name(located[app.id].values())],
                "review": choice(app, "criticality") in CRITICAL and len(direct) == 1,
            }
        )
    counts = Counter(bool(r["hosts"]) for r in rows)
    return {
        "scopes": scopes,
        "applications": rows,
        "summary": {
            "applications": len(rows),
            "hosted": counts[True],
            "critical": sum(1 for r in rows if r["criticality"] in CRITICAL),
            "criticality_known": sum(1 for r in rows if r["criticality"]),
            "one_host": sum(1 for r in rows if r["review"]),
            "without_location": sum(1 for r in rows if r["hosts"] and not r["locations"]),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
