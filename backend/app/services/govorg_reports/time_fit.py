"""TIME rationalization (FC05-07): a proposal from two scores, never a decision."""

from __future__ import annotations

from collections import Counter
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.user import User
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.cost_redaction import CostView
from app.services.govorg_reports.graph import attribute, brief, briefs, linked, load_graph

_BUSINESS_OWNER = "govorgRel159"
_TECHNICAL_OWNER = "govorgRel160"
_REPLACES = "relApplicationSuccessor"
_DEPENDS_ON = "govorgRel171"
_AUTHORITATIVE = "govorgRel133"
_TO_SERVICE = ("govorgRel147", "govorgRel730")
_SERVICE_THROUGH = "govorgRel174"

#: (business fit is high, technical fit is high) → proposal
PROPOSALS = {
    (True, True): "invest",
    (False, True): "tolerate",
    (True, False): "migrate",
    (False, False): "eliminate",
}


#: A score up to the first is low and from the second is high, unless a reader asks otherwise.
LOW_MAX, HIGH_MIN = 2, 4


def score(value: Any) -> int | None:
    """A recorded fit of 1 to 5; anything else is not assessed."""
    text = str(value)
    return int(text) if text in {"1", "2", "3", "4", "5"} else None


def propose(business: int | None, technical: int | None, low_max: int, high_min: int) -> str:
    """The TIME proposal, or ``review`` when a score is missing or in between."""
    if business is None or technical is None:
        return "review"
    for value in (business, technical):
        if low_max < value < high_min:
            return "review"
    return PROPOSALS[business >= high_min, technical >= high_min]


async def rationalization(
    db: AsyncSession, user: User, scope: CardReadScope, *, low_max: int, high_min: int
) -> dict[str, Any]:
    graph = await load_graph(
        db,
        scope,
        {"Application", "OrganizationalUnit", "GovService", "BusinessProcess"}
        | {"BusinessCapability", "DataObject"},
        {
            _BUSINESS_OWNER,
            _TECHNICAL_OWNER,
            _REPLACES,
            _DEPENDS_ON,
            _AUTHORITATIVE,
            _SERVICE_THROUGH,
            *_TO_SERVICE,
            *semantics.link_keys("process_application", "application_capability"),
        },
    )
    applications = graph.of("Application")
    costs = await CostView.load(db, user, cards=applications)
    business_owner = graph.sources(_BUSINESS_OWNER)
    technical_owner = graph.sources(_TECHNICAL_OWNER)
    services, through = graph.targets(*_TO_SERVICE), graph.sources(_SERVICE_THROUGH)
    processes = graph.targets(*semantics.link_keys("process_application"))
    capabilities = graph.targets(*semantics.link_keys("application_capability"))
    dependents = graph.sources(_DEPENDS_ON)
    data = graph.sources(_AUTHORITATIVE)
    successors = graph.sources(_REPLACES)
    cost_field = semantics.field_key("annual_cost")

    def row(app: Card) -> dict[str, Any]:
        business = score(attribute(app, "businessFit"))
        technical = score(attribute(app, "technicalFit"))
        decision = attribute(app, "timeDecision")
        sees_cost = costs.allowed is None or app.id in costs.allowed
        # What a reviewer needs before deciding and nobody recorded.
        needed = {
            "business_fit": business,
            "technical_fit": technical,
            "assessment_date": attribute(app, "assessmentDate"),
            "justification": attribute(app, "assessmentJustification"),
            "criticality": attribute(app, "criticality") not in (None, "", "notAssessed") or None,
            "business_owner": business_owner.get(app.id),
            "technical_owner": technical_owner.get(app.id),
        }
        if sees_cost:
            needed["annual_cost"] = attribute(app, cost_field)
        return {
            **brief(app),
            "business_fit": business,
            "technical_fit": technical,
            "proposal": propose(business, technical, low_max, high_min),
            "decision": decision if decision not in (None, "", "notDecided") else None,
            "decision_approved": app.approval_status == "APPROVED",
            "assessed_on": attribute(app, "assessmentDate"),
            "criticality": attribute(app, "criticality"),
            # How many people a change reaches. 0 is a count, None is not recorded.
            "number_of_users": attribute(app, "numberOfUsers"),
            "annual_cost": attribute(app, cost_field) if sees_cost else None,
            "cost_basis": attribute(app, "costBasis") if sees_cost else None,
            "cost_visible": sees_cost,
            "missing": [key for key, value in needed.items() if value in (None, "", [])],
            "services": briefs([*linked(services, app.id), *linked(through, app.id)]),
            "processes": briefs(linked(processes, app.id)),
            "capabilities": briefs(linked(capabilities, app.id)),
            "dependent_applications": briefs(linked(dependents, app.id)),
            "authoritative_data": briefs(linked(data, app.id)),
            "alternatives": briefs(linked(successors, app.id)),
        }

    rows = [row(app) for app in applications]
    proposals = Counter(r["proposal"] for r in rows)
    return {
        "applications": rows,
        "thresholds": {"low_max": low_max, "high_min": high_min},
        "summary": {
            "applications": len(rows),
            **{key: proposals[key] for key in (*PROPOSALS.values(), "review")},
            "decided": sum(r["decision"] is not None for r in rows),
            "differs": sum(
                r["decision"] is not None
                and r["proposal"] != "review"
                and r["decision"] != r["proposal"]
                for r in rows
            ),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
