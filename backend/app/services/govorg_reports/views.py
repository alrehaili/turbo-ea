"""The viewpoints that no matrix or list can draw: each follows several
relationships and is shown as rows of cards (WP3.6). Only what is recorded.

A card a row reaches through others carries its ``path``, every step a recorded
relationship, so the reader never takes it for a direct link. Paths are worked
out for the answer and never stored (GD-36)."""

from __future__ import annotations

import uuid
from collections import deque
from collections.abc import Iterable
from typing import Any, Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.relation import Relation
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import (
    Graph,
    Linked,
    attribute,
    brief,
    briefs,
    by_name,
    linked,
    load_graph,
)

View = Literal["journeys", "mandates", "hosting", "security", "modules", "circuits"]
Row = dict[str, Any]
#: A card and the recorded steps that lead to it.
Reached = tuple[Card, list[dict[str, Any]]]

_SECURITY_HOSTS = (
    "relNora2DatacenterSecurityHardware",
    "relNora2DatacenterSecuritySoftware",
    "relNora2DatacenterSecurityService",
)
_SITE_HOSTS = (
    "relNoraDatacenterPhysicalHost",
    "relNoraDatacenterServer",
    "relNoraDatacenterNetworkDevice",
    "relNoraDatacenterStorage",
    "relNoraDatacenterPeripheralDevice",
    "relNoraDatacenterContainerizationEngine",
    "relNoraDatacenterInfrastructureService",
    "relNoraDatacenterInfrastructureManagementTool",
    *_SECURITY_HOSTS,
    *("govorgRel181", "govorgRel182", "govorgRel801"),
)
_CONTAINS = (
    *("relNoraPhysicalHostServer", "govorgRel187", "govorgRel188"),
    *("govorgRel272", "govorgRel273", "govorgRel274", "govorgRel275", "govorgRel276"),
)
_ASSETS = {
    *("PhysicalHost", "Server", "NetworkDevice", "Storage", "PeripheralDevice", "NetworkCircuit"),
    *("ContainerizationEngine", "InfrastructureService", "InfrastructureManagementTool"),
    *("SecurityHardware", "SecuritySoftware", "SecurityService"),
    *("InfrastructureCluster", "CloudEnvironment"),
}
_CONNECTED = (
    *("govorgRel175", "govorgRel193", "govorgRel194", "govorgRel195", "govorgRel196"),
    *("govorgRel197", "govorgRel198", "govorgRel277", "govorgRel722"),
)
_SECURITY_FUNCTION = {
    "SecurityHardware": "securityFunction",
    "SecuritySoftware": "securityFunction",
    "SecurityService": "securityServiceFunction",
}


def _sequence(card: Card) -> tuple[bool, float, str]:
    """The recorded order; a card without one comes last, by name."""
    value = attribute(card, "sequence")
    known = isinstance(value, (int, float)) and not isinstance(value, bool)
    return not known, float(value) if known else 0.0, card.name.lower()


def _in_order(reached: Reached) -> tuple[bool, float, str]:
    return _sequence(reached[0])


def _onward(links: Linked, card: Card, so_far: list[dict[str, Any]]) -> list[Reached]:
    """What ``card`` is linked to, each with the steps that led there."""

    def step(found: Card, relation: Relation) -> dict[str, Any]:
        reverse = relation.source_id != card.id
        return {"relation": relation.type, "reverse": reverse, "card": brief(found)}

    return [(found, [*so_far, step(found, r)]) for found, r in links.get(card.id, [])]


def _reached(start: Card, found: Iterable[Reached]) -> list[Row]:
    """Each card once, by name and by its shortest path. ``path`` is given only
    for a card that ``start`` has no recorded relationship with."""
    shortest: dict[uuid.UUID, Reached] = {}
    for card, steps in found:
        if card.id not in shortest or len(steps) < len(shortest[card.id][1]):
            shortest[card.id] = (card, steps)
    return [
        {**brief(card), "path": {"start": brief(start), "steps": steps}}
        if len(steps) > 1
        else brief(card)
        for card, steps in (shortest[c.id] for c in by_name(c for c, _ in shortest.values()))
    ]


def _options(card: Card, key: str) -> list[str]:
    value = attribute(card, key)
    return [str(v) for v in value] if isinstance(value, list) else [str(value)] if value else []


async def _journeys(db: AsyncSession, scope: CardReadScope) -> list[Row]:
    graph = await load_graph(
        db,
        scope,
        {"BeneficiaryJourney", "Persona", "GovService", "Phase", "Step", "Application"},
        {"govorgRel101", "relJourneyToGovService", "govorgRel102", "govorgRel103", "govorgRel105"},
    )
    personas, services = graph.sources("govorgRel101"), graph.targets("relJourneyToGovService")
    phases, steps = graph.targets("govorgRel102"), graph.targets("govorgRel103")
    applications = graph.targets("govorgRel105")
    rows: list[Row] = []
    for journey in graph.of("BeneficiaryJourney"):
        # A journey or a phase with nothing below it still has its row.
        found: list[Reached | None] = [*sorted(_onward(phases, journey, []), key=_in_order)]
        for at in found or [None]:
            below: list[Reached | None] = []
            if at:
                below = [*sorted(_onward(steps, *at), key=_in_order)]
            for reached in below or [None]:
                step = reached[0] if reached else None
                rows.append(
                    {
                        "journey": briefs([journey]),
                        "personas": briefs(linked(personas, journey.id)),
                        "services": briefs(linked(services, journey.id)),
                        "phase": _reached(journey, [at] if at else []),
                        "step": _reached(journey, [reached] if reached else []),
                        "applications": _reached(
                            journey, _onward(applications, *reached) if reached else []
                        ),
                        "communicationChannel": _options(step, "communicationChannel")
                        if step
                        else [],
                        "priority": _options(step, "priority") if step else [],
                        "associatedGaps": attribute(step, "associatedGaps") if step else None,
                        "improvementOpportunities": attribute(step, "improvementOpportunities")
                        if step
                        else None,
                    }
                )
    return rows


async def _mandates(db: AsyncSession, scope: CardReadScope) -> list[Row]:
    graph = await load_graph(
        db,
        scope,
        {"OrganizationalUnit", "Mandate", "Position"},
        {"govorgRel043", "govorgRel041"},
    )
    mandates, positions = graph.targets("govorgRel043"), graph.targets("govorgRel041")
    placed = {p.id for found in positions.values() for p, _ in found if p.type == "Position"}
    rows: list[Row] = []

    def add(unit: Card | None, held: list[Card], position: Card | None) -> None:
        rows.append(
            {
                "unit": briefs([unit] if unit else []),
                "mandates": briefs(held),
                "position": briefs([position] if position else []),
                "positionMandates": attribute(position, "positionMandates") if position else None,
            }
        )

    for unit in graph.of("OrganizationalUnit"):
        held = linked(mandates, unit.id)
        within: list[Card | None] = [*by_name(linked(positions, unit.id))]
        if held or within:
            for position in within or [None]:
                add(unit, held, position)
    for position in graph.of("Position"):
        if position.id not in placed:
            add(None, [], position)
    return rows


def _below(contains: Linked, roots: Iterable[Reached]) -> list[Reached]:
    """Everything recorded under ``roots``, each once and by its shortest path;
    a circle ends the walk."""
    found: dict[uuid.UUID, Reached] = {}
    waiting = deque(roots)
    while waiting:
        reached = waiting.popleft()
        if reached[0].id not in found:
            found[reached[0].id] = reached
            waiting.extend(_onward(contains, *reached))
    return list(found.values())


async def _hosting_graph(db: AsyncSession, scope: CardReadScope) -> Graph:
    return await load_graph(
        db,
        scope,
        {"Datacenter", "Application", *_ASSETS},
        {*_SITE_HOSTS, *_CONTAINS, *semantics.link_keys("application_host")},
    )


async def _hosting(db: AsyncSession, scope: CardReadScope) -> list[Row]:
    graph = await _hosting_graph(db, scope)
    hosted, contains = graph.targets(*_SITE_HOSTS), graph.targets(*_CONTAINS)
    on_host = graph.sources(*semantics.link_keys("application_host"))
    rows: list[Row] = []
    for site in graph.of("Datacenter"):
        by_type: dict[str, list[Reached]] = {}
        for asset in _below(contains, _onward(hosted, site, [])):
            by_type.setdefault(asset[0].type, []).append(asset)
        kinds: list[str | None] = [*sorted(by_type)]
        for key in kinds or [None]:
            assets = by_type[key] if key else []
            rows.append(
                {
                    "datacenter": briefs([site]),
                    "facilityLocation": attribute(site, "facilityLocation"),
                    "kind": key,
                    "assets": _reached(site, assets),
                    "applications": _reached(
                        site, (a for asset in assets for a in _onward(on_host, *asset))
                    ),
                }
            )
    return rows


async def _security(db: AsyncSession, scope: CardReadScope) -> list[Row]:
    graph = await load_graph(
        db,
        scope,
        {"Datacenter", "Application", *_SECURITY_FUNCTION},
        {
            *_SECURITY_HOSTS,
            *("govorgRel306", "govorgRel320", "govorgRel334"),
        },
    )
    sites = graph.sources(*_SECURITY_HOSTS)
    secured = graph.targets("govorgRel306", "govorgRel320", "govorgRel334")
    groups: dict[tuple[str, str, str], list[Card]] = {}
    for asset in graph.of(*_SECURITY_FUNCTION):
        field = _SECURITY_FUNCTION[asset.type]
        for function in _options(asset, field) or [""]:
            groups.setdefault((function, asset.type, field), []).append(asset)
    return [
        {
            # Not recorded comes last; it is never guessed from the name.
            field: [function] if function else [],
            "kind": kind,
            "assets": briefs(assets),
            "datacenters": briefs(s for a in assets for s in linked(sites, a.id)),
            "applications": briefs(s for a in assets for s in linked(secured, a.id)),
        }
        for (function, kind, field), assets in sorted(
            groups.items(), key=lambda g: (not g[0][0], g[0])
        )
    ]


async def _modules(db: AsyncSession, scope: CardReadScope) -> list[Row]:
    contains, own = "relNora2ApplicationApplicationModule", "govorgRel141"
    functions_of = "relNora2ApplicationModuleApplicationFunction"
    graph = await load_graph(
        db,
        scope,
        {"Application", "ApplicationModule", "ApplicationFunction"},
        {contains, own, functions_of},
    )
    modules, direct = graph.targets(contains), graph.targets(own)
    functions = graph.targets(functions_of)
    rows: list[Row] = []
    for app in graph.of("Application"):
        rest = linked(direct, app.id)
        found = sorted(_onward(modules, app, []), key=lambda m: m[0].name.lower())
        rows += [
            {
                "application": briefs([app]),
                "module": _reached(app, [module]),
                "functions": _reached(app, _onward(functions, *module)),
            }
            for module in found
        ]
        if rest or not found:
            rows.append({"application": briefs([app]), "module": [], "functions": briefs(rest)})
    return rows


async def _circuits(db: AsyncSession, scope: CardReadScope) -> list[Row]:
    graph = await load_graph(
        db,
        scope,
        {"Interface", "Datacenter", "ServiceProvider", *_ASSETS},
        {"govorgRel182", "govorgRel200", *_CONNECTED},
    )
    sites, providers = graph.sources("govorgRel182"), graph.sources("govorgRel200")
    connected = graph.sources(*_CONNECTED)
    return [
        {
            "circuit": briefs([circuit]),
            "datacenters": briefs(linked(sites, circuit.id)),
            "connected": briefs(linked(connected, circuit.id)),
            "providers": briefs(linked(providers, circuit.id)),
            "linkRole": _options(circuit, "linkRole"),
            "linkTechnology": _options(circuit, "linkTechnology"),
            "bandwidthMbps": attribute(circuit, "bandwidthMbps"),
        }
        for circuit in graph.of("NetworkCircuit")
    ]


_VIEWS = {
    "journeys": _journeys,
    "mandates": _mandates,
    "hosting": _hosting,
    "security": _security,
    "modules": _modules,
    "circuits": _circuits,
}


async def structure(db: AsyncSession, scope: CardReadScope, view: View) -> dict[str, Any]:
    rows = await _VIEWS[view](db, scope)
    return {
        "rows": [{"id": str(index), **row} for index, row in enumerate(rows)],
        "restricted": not scope.is_unrestricted(mode="module"),
    }
