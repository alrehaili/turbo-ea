"""The viewpoints that no matrix or list can draw: each follows several
relationships and is shown as rows of cards (WP3.6). Only what is recorded."""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from typing import Any, Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import (
    Graph,
    attribute,
    briefs,
    by_name,
    linked,
    load_graph,
)

View = Literal["journeys", "mandates", "hosting", "security", "modules", "circuits"]
Row = dict[str, Any]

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
        found: list[Card | None] = [*sorted(linked(phases, journey.id), key=_sequence)]
        for phase in found or [None]:
            below: list[Card | None] = []
            if phase:
                below = [*sorted(linked(steps, phase.id), key=_sequence)]
            for step in below or [None]:
                rows.append(
                    {
                        "journey": briefs([journey]),
                        "personas": briefs(linked(personas, journey.id)),
                        "services": briefs(linked(services, journey.id)),
                        "phase": briefs([phase] if phase else []),
                        "step": briefs([step] if step else []),
                        "applications": briefs(linked(applications, step.id) if step else []),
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


def _below(contains: Any, roots: Iterable[Card]) -> dict[uuid.UUID, Card]:
    """Everything recorded under ``roots``, each once; a circle ends the walk."""
    found: dict[uuid.UUID, Card] = {}
    waiting = list(roots)
    while waiting:
        card = waiting.pop()
        if card.id not in found:
            found[card.id] = card
            waiting.extend(linked(contains, card.id))
    return found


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
        by_type: dict[str, list[Card]] = {}
        for asset in _below(contains, linked(hosted, site.id)).values():
            by_type.setdefault(asset.type, []).append(asset)
        kinds: list[str | None] = [*sorted(by_type)]
        for key in kinds or [None]:
            assets = by_type[key] if key else []
            rows.append(
                {
                    "datacenter": briefs([site]),
                    "facilityLocation": attribute(site, "facilityLocation"),
                    "kind": key,
                    "assets": briefs(assets),
                    "applications": briefs(
                        a for asset in assets for a in linked(on_host, asset.id)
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
        found = by_name(linked(modules, app.id))
        rows += [
            {
                "application": briefs([app]),
                "module": briefs([module]),
                "functions": briefs(linked(functions, module.id)),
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
