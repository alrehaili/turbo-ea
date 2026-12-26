"""The viewpoints that no matrix or list can draw: each follows several
relationships and is shown as rows of cards (WP3.6). Only what is recorded. What a row reaches
through other cards comes from :mod:`paths`."""

from __future__ import annotations

from typing import Any, Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import (
    Graph,
    Linked,
    attribute,
    briefs,
    by_name,
    choices,
    linked,
    load_graph,
)
from app.services.govorg_reports.paths import (
    Reached,
    Row,
    below,
    merged,
    onward,
    reached_cards,
)

View = Literal["journeys", "mandates", "hosting", "security", "modules", "circuits"]

_SECURITY_HOSTS = (
    "relNora2DatacenterSecurityHardware",
    "relNora2DatacenterSecuritySoftware",
    "relNora2DatacenterSecurityService",
)
SITE_HOSTS = (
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
CONTAINS = (
    *("relNoraPhysicalHostServer", "govorgRel187", "govorgRel188"),
    *("govorgRel272", "govorgRel273", "govorgRel274", "govorgRel275", "govorgRel276"),
)
#: What says where it runs: the link points from the asset to its host.
RUNS_ON = (
    *("govorgRel210", "govorgRel211", "govorgRel214", "govorgRel215", "govorgRel216"),
    *("govorgRel339", "govorgRel340", "govorgRel341"),
)
ASSETS = {
    *("PhysicalHost", "Server", "NetworkDevice", "Storage", "PeripheralDevice", "NetworkCircuit"),
    *("ContainerizationEngine", "InfrastructureService", "InfrastructureManagementTool"),
    *("SecurityHardware", "SecuritySoftware", "SecurityService"),
    *("InfrastructureCluster", "CloudEnvironment"),
}
_CONNECTED = (
    *("govorgRel175", "govorgRel193", "govorgRel194", "govorgRel195", "govorgRel196"),
    *("govorgRel197", "govorgRel198", "govorgRel277", "govorgRel722"),
)
SECURITY_FUNCTION = {
    "SecurityHardware": "securityFunction",
    "SecuritySoftware": "securityFunction",
    "SecurityService": "securityServiceFunction",
}


def containment(graph: Graph) -> Linked:
    """container → what it holds, whichever way the relationship is recorded.
    Every report that says where an asset stands reads this."""
    return merged(graph.targets(*SITE_HOSTS, *CONTAINS), graph.sources(*RUNS_ON))


def _sequence(card: Card) -> tuple[bool, float, str]:
    """The recorded order; a card without one comes last, by name."""
    value = attribute(card, "sequence")
    known = isinstance(value, (int, float)) and not isinstance(value, bool)
    return not known, float(value) if known else 0.0, card.name.lower()


def _in_order(reached: Reached) -> tuple[bool, float, str]:
    return _sequence(reached[0])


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
        found: list[Reached | None] = [*sorted(onward(phases, journey, []), key=_in_order)]
        for at in found or [None]:
            found_steps: list[Reached | None] = []
            if at:
                found_steps = [*sorted(onward(steps, *at), key=_in_order)]
            for reached in found_steps or [None]:
                step = reached[0] if reached else None
                rows.append(
                    {
                        "journey": briefs([journey]),
                        "personas": briefs(linked(personas, journey.id)),
                        "services": briefs(linked(services, journey.id)),
                        "phase": reached_cards(journey, [at] if at else []),
                        "step": reached_cards(journey, [reached] if reached else []),
                        "applications": reached_cards(
                            journey, onward(applications, *reached) if reached else []
                        ),
                        "communicationChannel": choices(step, "communicationChannel")
                        if step
                        else [],
                        "priority": choices(step, "priority") if step else [],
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


async def _hosting_graph(db: AsyncSession, scope: CardReadScope) -> Graph:
    return await load_graph(
        db,
        scope,
        {"Datacenter", "Application", *ASSETS},
        {*SITE_HOSTS, *CONTAINS, *semantics.link_keys("application_host")},
    )


async def _hosting(db: AsyncSession, scope: CardReadScope) -> list[Row]:
    graph = await _hosting_graph(db, scope)
    hosted, contains = graph.targets(*SITE_HOSTS), graph.targets(*CONTAINS)
    on_host = graph.sources(*semantics.link_keys("application_host"))
    rows: list[Row] = []
    for site in graph.of("Datacenter"):
        by_type: dict[str, list[Reached]] = {}
        for asset in below(contains, onward(hosted, site, [])):
            by_type.setdefault(asset[0].type, []).append(asset)
        kinds: list[str | None] = [*sorted(by_type)]
        for key in kinds or [None]:
            assets = by_type[key] if key else []
            rows.append(
                {
                    "datacenter": briefs([site]),
                    "facilityLocation": attribute(site, "facilityLocation"),
                    "kind": key,
                    "assets": reached_cards(site, assets),
                    "applications": reached_cards(
                        site, (a for asset in assets for a in onward(on_host, *asset))
                    ),
                }
            )
    return rows


async def _security(db: AsyncSession, scope: CardReadScope) -> list[Row]:
    graph = await load_graph(
        db,
        scope,
        {"Datacenter", "Application", *SECURITY_FUNCTION},
        {
            *_SECURITY_HOSTS,
            *("govorgRel306", "govorgRel320", "govorgRel334"),
        },
    )
    sites = graph.sources(*_SECURITY_HOSTS)
    secured = graph.targets("govorgRel306", "govorgRel320", "govorgRel334")
    groups: dict[tuple[str, str, str], list[Card]] = {}
    for asset in graph.of(*SECURITY_FUNCTION):
        field = SECURITY_FUNCTION[asset.type]
        for function in choices(asset, field) or [""]:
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
        found = sorted(onward(modules, app, []), key=lambda m: m[0].name.lower())
        rows += [
            {
                "application": briefs([app]),
                "module": reached_cards(app, [module]),
                "functions": reached_cards(app, onward(functions, *module)),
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
        {"Interface", "Datacenter", "ServiceProvider", *ASSETS},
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
            "linkRole": choices(circuit, "linkRole"),
            "linkTechnology": choices(circuit, "linkTechnology"),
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
