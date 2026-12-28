"""Service and process digitization (FC05-06).

Automation level and service maturity are two facts, and services and processes
two populations. An application or a channel never raises a level: only what the
owner recorded counts, and an unknown level is neither 0 nor in a percentage.

A **candidate** (proposed rule 1) is a current service or process at the lowest
levels. The projects that change it are named beside it with what they recorded; a
project in progress never makes the candidate digital.
"""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Iterable
from datetime import date
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.relation import Relation
from app.services.card_read_scope import CardReadScope
from app.services.gap_scope import load_changes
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

LEVELS = ("0", "1", "2", "3", "4")
#: Levels at which people still do most of the work.
_MANUAL = ("0", "1")
_SERVICE_PROCESS = "govorgRel065"
_OWNS_PROCESS, _OWNS_SERVICE = "govorgRel045", "govorgRel046"
_SUPPORTS_PROCESS, _AUTOMATES_PROCESS = "govorgRel729", "relNora2ApplicationBusinessProcess"
_SUPPORTS_SERVICE, _AUTOMATES_SERVICE = "govorgRel730", "govorgRel147"
_DELIVERED_THROUGH = "govorgRel174"
_ACTIVITIES = "govorgRel078"


def distribution(cards: Iterable[Card]) -> dict[str, Any]:
    levels = [choice(card, "automationLevel") for card in cards]
    counts = Counter(level for level in levels if level in LEVELS)
    return {
        "levels": {level: counts[level] for level in LEVELS},
        "assessed": sum(counts.values()),
        "total": len(levels),
    }


def _eligibility(card: Card) -> str:
    """Whether anything recorded says that it is in operation. A service has a
    status, a process only its lifecycle; without either nobody knows."""
    if card.type == "GovService":
        recorded = attribute(card, "serviceStatus") == "active"
    else:
        recorded = bool((card.lifecycle or {}).get("active"))
    return "recorded" if recorded else "not_recorded"


def _delivery(project: Card, link: Relation, via: Card | None) -> dict[str, Any]:
    said = link.attributes or {}
    return {
        **brief(project),
        "through": brief(via) if via else None,
        "action": said.get("changeAction"),
        "delivery_status": said.get("deliveryStatus"),
        "status": attribute(project, "projectStatus"),
        "end_date": attribute(project, "completionEndDate"),
    }


async def report(
    db: AsyncSession, scope: CardReadScope, today: date, *, rules: dict[str, Any]
) -> dict[str, Any]:
    graph = await load_graph(
        db,
        scope,
        {"GovService", "BusinessProcess", "Application", "OrganizationalUnit", "Activity"},
        {
            *(_SERVICE_PROCESS, _OWNS_PROCESS, _OWNS_SERVICE, _DELIVERED_THROUGH),
            _ACTIVITIES,
            *(_SUPPORTS_PROCESS, _AUTOMATES_PROCESS, _SUPPORTS_SERVICE, _AUTOMATES_SERVICE),
        },
    )
    services = [
        s
        for s in graph.of("GovService")
        if is_current(s, today) and attribute(s, "serviceStatus") != "inactive"
    ]
    processes = [p for p in graph.of("BusinessProcess") if is_current(p, today)]
    counted = {c.id for c in (*services, *processes)}
    of_service = graph.targets(_SERVICE_PROCESS)
    serves = graph.sources(_SERVICE_PROCESS)
    owners = graph.sources(_OWNS_PROCESS, _OWNS_SERVICE)
    supports = graph.sources(_SUPPORTS_PROCESS, _SUPPORTS_SERVICE)
    automates = graph.sources(_AUTOMATES_PROCESS, _AUTOMATES_SERVICE)
    platforms = graph.targets(_DELIVERED_THROUGH)

    def common(card: Card) -> dict[str, Any]:
        return {
            **brief(card),
            "owners": briefs(linked(owners, card.id)),
            "automation": choice(card, "automationLevel"),
            "supported_by": briefs(linked(supports, card.id)),
            "automated_by": briefs(linked(automates, card.id)),
        }

    activities = graph.targets(_ACTIVITIES)
    delivering = {change.card.id: change.links for change in await load_changes(db, scope)}
    highest = rules["candidate_max_level"]

    def candidate(card: Card) -> dict[str, Any]:
        direct = [_delivery(p, r, None) for p, r in delivering.get(card.id, [])]
        used: dict[uuid.UUID, Card] = {
            c.id: c
            for found in (supports, automates, activities, of_service)
            for c in linked(found, card.id)
        }
        indirect = [
            _delivery(p, r, via)
            for via in by_name(used.values())
            for p, r in delivering.get(via.id, [])
        ]
        return {
            **brief(card),
            "automation": choice(card, "automationLevel"),
            "eligibility": _eligibility(card),
            "owners": briefs(linked(owners, card.id)),
            "direct": direct,
            "indirect": indirect,
        }

    candidates = [
        candidate(card)
        for card in (*services, *processes)
        if (level := choice(card, "automationLevel")) in LEVELS and int(level) <= highest
    ]
    unknown = [c for c in (*services, *processes) if choice(c, "automationLevel") not in LEVELS]

    channels = Counter(ch for s in services for ch in choices(s, "deliveryChannel"))
    return {
        "services": [
            {
                **common(s),
                "maturity": choice(s, "serviceMaturity"),
                "audience": attribute(s, "serviceAudience"),
                "channels": choices(s, "deliveryChannel"),
                "processes": briefs(p for p in linked(of_service, s.id) if p.id in counted),
                "manual_processes": briefs(
                    p
                    for p in linked(of_service, s.id)
                    if p.id in counted and choice(p, "automationLevel") in _MANUAL
                ),
                # One service and one platform stay one, however many channels.
                "platforms": [
                    {
                        **brief(p),
                        "scope": choices(p, "channelScope"),
                        "access": choices(p, "accessMethod"),
                    }
                    for p in linked(platforms, s.id)
                ],
            }
            for s in services
        ],
        "processes": [
            {
                **common(p),
                "maturity": choice(p, "processMaturity"),
                "services": briefs(s for s in linked(serves, p.id) if s.id in counted),
            }
            for p in processes
        ],
        "distribution": {
            "services": distribution(services),
            "processes": distribution(processes),
        },
        "candidates": candidates,
        "level_unknown": briefs(unknown),
        "candidate_summary": {
            "candidates": len(candidates),
            "with_project": sum(bool(c["direct"]) for c in candidates),
            "only_indirect": sum(bool(c["indirect"]) and not c["direct"] for c in candidates),
            "without_project": sum(not c["direct"] and not c["indirect"] for c in candidates),
            "eligibility_unknown": sum(c["eligibility"] != "recorded" for c in candidates),
            "level_unknown": len(unknown),
            "assessed": len(services) + len(processes) - len(unknown),
            "max_level": highest,
            "rule_ratified": rules["candidate_ratified"],
        },
        "channels": dict(sorted(channels.items())),
        "without_channel": sum(1 for s in services if not choices(s, "deliveryChannel")),
        "restricted": not scope.is_unrestricted(mode="module"),
    }
