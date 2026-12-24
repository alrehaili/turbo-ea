"""Cloud reuse and demand (FC05-14): consumers today beside planned demand.

Planned demand is never active use. The report states what is missing before a
decision; capacity is the Cloud Office's and funding the PMO's, so nothing here
approves spending or says that a capacity exists that nobody recorded.
"""

from __future__ import annotations

from collections import Counter
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.relation import Relation
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.cost_redaction import CostView
from app.services.govorg_reports.graph import attribute, brief, briefs, linked, load_graph
from app.services.govorg_reports.strategy import cancelled

_HOSTED = ("govorgRel283", "govorgRel284")
_UNIT_USES = "govorgRel266"
_PLANS = "govorgRel285"
_PROJECT_USES = "govorgRel286"
_OWNER, _GOVERNS = "govorgRel263", "govorgRel281"
_PROVIDES = ("govorgRel279", "govorgRel280")
_CONTAINS = ("govorgRel272", "govorgRel273", "govorgRel274", "govorgRel275", "govorgRel276")
#: A demand in one of these is over or put off, and takes no room.
CLOSED_DEMAND = ("deferred", "closed")
COST = "incrementalAnnualCost"


def open_points(values: dict[str, Any], *, capacity_known: bool) -> list[str]:
    """What is still missing before the demand can be decided."""
    out = [] if capacity_known else ["capacity"]
    funding = values.get("funding")
    if funding == "notFunded":
        out.append("not_funded")
    elif funding != "approved":
        out.append("funding")
    if not values.get("assessmentReference"):
        out.append("assessment")
    if not values.get("expectedStart"):
        out.append("start")
    return out


def position(points: list[str]) -> str:
    """The architecture position. Without funding a demand waits; it never says
    that spending is approved."""
    if "not_funded" in points:
        return "defer"
    return "conditional" if points else "ready_for_decision"


def _alike(one: Card, other: Card) -> bool:
    """Whether a demand on ``one`` could be asked of ``other`` instead."""
    if one.id == other.id:
        return False
    same = ("cloudDeploymentModel", "country", "cloudRegion")
    if any(not attribute(one, k) or attribute(one, k) != attribute(other, k) for k in same):
        return False
    models = set(attribute(one, "cloudServiceModel") or [])
    environments = set(attribute(one, "environment") or []) - {"notSpecified"}
    return bool(
        models & set(attribute(other, "cloudServiceModel") or [])
        and environments & set(attribute(other, "environment") or [])
    )


async def reuse_and_demand(db: AsyncSession, user: User, scope: CardReadScope) -> dict[str, Any]:
    graph = await load_graph(
        db,
        scope,
        {"CloudEnvironment", "Application", "DataVault", "OrganizationalUnit", "Project"}
        | {"ServiceProvider", "Server", "Storage", "InfrastructureCluster"}
        | {"ContainerizationEngine", "InfrastructureService"},
        {*_HOSTED, _UNIT_USES, _PLANS, _PROJECT_USES, _OWNER, _GOVERNS, *_PROVIDES, *_CONTAINS},
    )
    environments = graph.of("CloudEnvironment")
    demands = [
        (project, environment, relation)
        for project, environment, relation in graph.pairs(_PLANS, _PROJECT_USES)
        if not cancelled(project)
    ]
    costs = await CostView.load(db, user, relations=[r for _, _, r in demands])
    hosted, units = graph.sources(*_HOSTED), graph.sources(_UNIT_USES)
    using = graph.sources(_PROJECT_USES)
    owners, governed = graph.sources(_OWNER), graph.sources(_GOVERNS)
    providers, contained = graph.sources(*_PROVIDES), graph.targets(*_CONTAINS)

    def storage(environment: Card) -> list[dict[str, Any]]:
        """The only capacity the metamodel records: storage, with its date."""
        return [
            {
                **brief(card),
                "usable_gb": attribute(card, "usableCapacityGB"),
                "allocated_gb": attribute(card, "allocatedCapacityGB"),
                "assessed_on": attribute(card, "capacityAssessmentDate"),
            }
            for card in linked(contained, environment.id)
            if card.type == "Storage"
        ]

    def demand(project: Card, environment: Card, relation: Relation) -> dict[str, Any]:
        values = costs.relation(relation)
        # No field holds an amount of demand or a confirmed cloud capacity, so
        # they cannot be compared: capacity stays open whatever storage says.
        points = open_points(values, capacity_known=False)
        status = values.get("demandStatus")
        return {
            "id": str(relation.id),
            "project": brief(project),
            "environment": brief(environment),
            "kind": "planned" if relation.type == _PLANS else "in_use",
            "status": status,
            "start": values.get("expectedStart"),
            "end": values.get("expectedEnd"),
            "annual_cost": values.get(COST),
            "cost_visible": costs.sees(project.id),
            "funding": values.get("funding"),
            "assessment": values.get("assessmentReference"),
            "open_points": points,
            "position": position(points),
            "closed": status in CLOSED_DEMAND,
            "alternatives": briefs(o for o in environments if _alike(environment, o)),
        }

    planned = [
        demand(p, e, r)
        for p, e, r in sorted(demands, key=lambda d: (d[1].name.lower(), d[0].name.lower()))
        if r.type == _PLANS
    ]
    current = [
        demand(p, e, r)
        for p, e, r in sorted(demands, key=lambda d: (d[1].name.lower(), d[0].name.lower()))
        if r.type == _PROJECT_USES
    ]
    waiting = Counter(d["environment"]["id"] for d in planned if not d["closed"])
    rows = [
        {
            **brief(e),
            "state": e.architecture_state,
            "deployment_model": attribute(e, "cloudDeploymentModel"),
            "service_model": attribute(e, "cloudServiceModel") or [],
            # Where it is recorded to run. Not evidence of data residency.
            "country": attribute(e, "country"),
            "region": attribute(e, "cloudRegion"),
            "environment": attribute(e, "environment") or [],
            "owners": briefs(linked(owners, e.id)),
            "governed_by": briefs(linked(governed, e.id)),
            "providers": briefs(linked(providers, e.id)),
            "consumers": briefs(
                [*linked(hosted, e.id), *linked(units, e.id)]
                + [p for p in linked(using, e.id) if not cancelled(p)]
            ),
            "contains": len({c.id for c in linked(contained, e.id)}),
            "storage": storage(e),
            "planned_demand": waiting[str(e.id)],
        }
        for e in environments
    ]
    applications = graph.of("Application")
    readiness = Counter(attribute(a, "cloudReadiness") or "notAssessed" for a in applications)
    in_cloud = {card.id for card, _, r in graph.pairs("govorgRel283")}
    open_demand = [d for d in planned if not d["closed"]]
    return {
        "environments": rows,
        "demand": [*planned, *current],
        "readiness": dict(readiness),
        "summary": {
            "environments": len(rows),
            "applications": len(applications),
            "applications_in_cloud": len(in_cloud),
            "planned_demand": len(open_demand),
            "not_funded": sum("not_funded" in d["open_points"] for d in open_demand),
            "without_assessment": sum("assessment" in d["open_points"] for d in open_demand),
            "readiness_assessed": len(applications) - readiness["notAssessed"],
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
