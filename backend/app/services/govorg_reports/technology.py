"""Technology lifecycle exposure (FC05-12): evidenced support dates, by deployment.

A missing date is unknown, never supported. After standard support ends, a product
whose extended support is recorded with its source is in *extended support*, not
unsupported (GD-35). Without a source it is not confirmed, so it does not count.
No statement about patches or vulnerabilities is made.
"""

from __future__ import annotations

import uuid
from collections import Counter
from datetime import date
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services import deployment_compliance, semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import (
    Graph,
    attribute,
    brief,
    briefs,
    by_name,
    day,
    linked,
    load_graph,
)
from app.services.lifecycle import lifecycle_in_effect

_SERVICE_TO_APP = "govorgRel174"
_APP_TO_SERVICE = ("govorgRel147", "govorgRel730")
_SUCCESSORS = ("relTechnologyProductSuccessor", "relAIModelSuccessor", "relApplicationSuccessor")
_MODEL_PRODUCT = "govorgRel374"
_WITH_SUPPORT_DATE = ("TechnologyProduct", "Application", "AIModel")

SEVERITY = {"critical": 0, "high": 1, "medium": 2, "low": 3}
STATES = ("unsupported", "extended", "within_first", "within_second", "later", "unknown")
_AT_RISK = STATES[:4]


def exposure(
    end: date | None, today: date, first: int, second: int, extended: date | None = None
) -> tuple[str, int | None]:
    """``(state, days to the end of support)``. No date is unknown. ``extended``
    is the end of a confirmed extended support."""
    if end is None:
        return "unknown", None
    days = (end - today).days
    if days < 0:
        if extended is not None and extended >= today:
            return "extended", (extended - today).days
        return "unsupported", days
    if days <= first:
        return "within_first", days
    return ("within_second" if days <= second else "later"), days


def _worst(cards: list[Card]) -> str | None:
    """The highest confirmed criticality among ``cards``; ``None`` when none is."""
    known = [c for c in (attribute(card, "criticality") for card in cards) if c in SEVERITY]
    return min(known, key=lambda c: SEVERITY[c], default=None)


async def lifecycle(
    db: AsyncSession, scope: CardReadScope, today: date, *, first: int, second: int
) -> dict[str, Any]:
    hosts = semantics.link_keys("application_host")
    providers = semantics.link_keys("provider_product")
    graph: Graph = await load_graph(
        db,
        scope,
        {*_WITH_SUPPORT_DATE, "GovService", *semantics.type_keys("provider")},
        {_SERVICE_TO_APP, *_APP_TO_SERVICE, *_SUCCESSORS, *providers, _MODEL_PRODUCT},
    )
    uses = await deployment_compliance.deployments(db, scope)
    # The hosts are read by their own query: any asset may be one.
    hosted = await load_graph(
        db, scope, {"Application", *(asset.type for _, asset, _ in uses)}, hosts
    )
    on_host = hosted.sources(*hosts)
    services = graph.targets(*_APP_TO_SERVICE)
    delivered = graph.sources(_SERVICE_TO_APP)
    successors = graph.sources(*_SUCCESSORS)
    provided = graph.sources(*providers)

    def active(card: Card) -> bool:
        return card.architecture_state == "current" and lifecycle_in_effect(
            card.lifecycle, on=today
        )

    def affected(app_ids: list[uuid.UUID]) -> dict[str, Any]:
        apps = [graph.cards[i] for i in app_ids if i in graph.cards and active(graph.cards[i])]
        reached = [
            s
            for a in apps
            for s in (*linked(services, a.id), *linked(delivered, a.id))
            if active(s)
        ]
        return {
            "applications": briefs(apps),
            "services": briefs(reached),
            "criticality": _worst([*apps, *reached]),
        }

    def support(card: Card) -> dict[str, Any]:
        source = attribute(card, "supportInformationReference")
        extended = day(card, "extendedSupportEndDate") if source else None
        state, days = exposure(day(card, "supportEndDate"), today, first, second, extended)
        return {
            "product": brief(card),
            "version": attribute(card, "productVersionModel")
            or attribute(card, "currentMajorVersion")
            or attribute(card, "modelVersion"),
            "category": attribute(card, "productCategory"),
            "support_end": attribute(card, "supportEndDate"),
            "extended_support_end": attribute(card, "extendedSupportEndDate"),
            "extended_confirmed": extended is not None,
            "source": source,
            "state": state,
            "days": days,
            "replacements": briefs(linked(successors, card.id)),
        }

    rows: list[dict[str, Any]] = []
    used: set[uuid.UUID] = set()
    for use, asset, product in uses:
        card = graph.cards.get(product.id)
        if card is None:
            continue
        used.add(card.id)
        apps = (
            [asset.id] if asset.type == "Application" else [a.id for a in linked(on_host, asset.id)]
        )
        environments: list[str | None] = [*sorted(use.environments)] or [None]
        for environment in environments:
            rows.append(
                {
                    "id": f"{asset.id}:{card.id}:{use.role}:{environment}",
                    **support(card),
                    "asset": asset.brief(),
                    "role": use.role,
                    "environment": environment,
                    **affected(apps),
                }
            )
    # An application or a model that has its own support date is its own scope.
    for card in graph.of("Application", "AIModel"):
        if not active(card):
            continue
        if attribute(card, "supportEndDate") is None and card.type == "Application":
            continue
        rows.append(
            {
                "id": str(card.id),
                **support(card),
                "asset": None,
                "role": None,
                "environment": None,
                **affected([card.id] if card.type == "Application" else []),
                "criticality": attribute(card, "criticality")
                if attribute(card, "criticality") in SEVERITY
                else None,
            }
        )
    rows.sort(
        key=lambda r: (
            SEVERITY.get(r["criticality"], 9),
            r["days"] is None,
            r["days"] if r["days"] is not None else 0,
            r["product"]["name"].lower(),
        )
    )

    at_risk = [r for r in rows if r["state"] in _AT_RISK]
    of_product = {r["product"]["id"]: r["state"] for r in rows if r["asset"]}
    counts = Counter(of_product.values())
    return {
        "exposures": rows,
        "products": [
            {
                **support(card),
                "providers": briefs(linked(provided, card.id)),
                "used": card.id in used,
            }
            for card in by_name(graph.of("TechnologyProduct"))
        ],
        "days": {"first": first, "second": second},
        "summary": {
            **{state: counts[state] for state in STATES},
            # Product versions in use and applications are two different counts.
            "products_in_use": len(of_product),
            "products_dated": len(of_product) - counts["unknown"],
            "affected_applications": len({a["id"] for r in at_risk for a in r["applications"]}),
            "without_replacement": len(
                {r["product"]["id"] for r in at_risk if not r["replacements"]}
            ),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
