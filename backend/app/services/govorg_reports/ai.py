"""AI architecture readiness and governance (FC05-20).

Follows each use case from its need to what solves it and to the data, hosting,
policies and protections behind that. A card reached through others carries its
path (GD-36). Planned, pilot and implemented are told apart, and no model or
agent link is taken for value, adoption or compliance.
"""

from __future__ import annotations

from collections import Counter
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services import assessment_kinds
from app.services.assessment_kinds import (
    APPLICATION_AGENTS,
    SECURES,
    USE_CASE_NEEDS,
    USE_CASE_OWNER,
    unbounded,
)
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import attribute, brief, briefs, choice, linked, load_graph
from app.services.govorg_reports.paths import below, onward, reached_cards

_SOLUTION = (
    *("govorgRel353", "govorgRel354", "govorgRel355", "govorgRel361", "govorgRel362"),
    *("govorgRel377", "govorgRel378", *APPLICATION_AGENTS),
)
_EVALUATED = "govorgRel364"
_DATA = (
    *("govorgRel356", "govorgRel363", _EVALUATED, "govorgRel365"),
    *("govorgRel385", "govorgRel386", "govorgRel391"),
)
_HOSTED = ("govorgRel370", "govorgRel371", "govorgRel372")
_GOVERNS = ("govorgRel398", "govorgRel404", "govorgRel410", "govorgRel416")
_MEASURED = "govorgRel357"
#: The stage of a use case; anything else is neither planned nor in use.
STAGES = {
    "identified": "planned",
    "underAssessment": "planned",
    "approved": "planned",
    "pilot": "pilot",
    "implemented": "implemented",
}


async def report(
    db: AsyncSession, scope: CardReadScope, *, with_assessments: bool
) -> dict[str, Any]:
    graph = await load_graph(
        db,
        scope,
        {"AIUseCase", "AIModel", "AIAgent", "AIKnowledgeBase", "Application", "DataObject"}
        | {"OrganizationalUnit", "Objective", "BusinessCapability", "BusinessProcess"}
        | {"GovService", "KPI", "Policy", "Server", "InfrastructureCluster", "CloudEnvironment"}
        | {"SecurityHardware", "SecuritySoftware", "SecurityService"},
        {*_SOLUTION, *_DATA, *_HOSTED, *_GOVERNS, _MEASURED}
        | {USE_CASE_OWNER, *USE_CASE_NEEDS, *SECURES},
    )
    solves, data, hosted = (graph.targets(*keys) for keys in (_SOLUTION, _DATA, _HOSTED))
    evaluated = graph.targets(_EVALUATED)
    governed = graph.sources(*_GOVERNS)
    secured = graph.sources(*SECURES)
    owners, needs = graph.sources(USE_CASE_OWNER), graph.targets(*USE_CASE_NEEDS)
    measures = graph.targets(_MEASURED)
    cases = graph.of("AIUseCase")
    assessed = (
        await assessment_kinds.latest(db, assessment_kinds.AI, [c.id for c in cases])
        if with_assessments
        else {}
    )

    def row(case: Card) -> dict[str, Any]:
        solution = below(solves, onward(solves, case, []))
        whole = [(case, []), *solution]
        models = [c for c, _ in solution if c.type == "AIModel"]
        agents = [c for c, _ in solution if c.type == "AIAgent"]
        used = {o.id: o for card, _ in whole for o in linked(data, card.id)}.values()
        ai_parts = [c for c, _ in solution if c.type != "Application"]
        points = {
            "owner": not linked(owners, case.id),
            "need": not linked(needs, case.id),
            "solution": not solution,
            "boundary": any(unbounded(a) for a in agents),
            "evaluation": any(not linked(evaluated, m.id) for m in models),
            "classification": any(not choice(o, "informationClassification") for o in used),
            "hosting": any(not linked(hosted, m.id) for m in models),
            "security": any(not linked(secured, c.id) for c in ai_parts),
        }
        lifecycle = attribute(case, "aiUseCaseLifecycle")
        return {
            **brief(case),
            "lifecycle": lifecycle,
            "stage": STAGES.get(str(lifecycle)),
            "oversight": choice(case, "humanOversight"),
            "value": choice(case, "expectedBusinessValue"),
            "problem": attribute(case, "businessProblem"),
            "owners": briefs(linked(owners, case.id)),
            "needs": briefs(linked(needs, case.id)),
            "kpis": briefs(linked(measures, case.id)),
            "solution": reached_cards(case, solution),
            "data": reached_cards(case, (d for part in whole for d in onward(data, *part))),
            "hosting": reached_cards(case, (h for part in whole for h in onward(hosted, *part))),
            "policies": reached_cards(case, (p for part in whole for p in onward(governed, *part))),
            "protections": reached_cards(
                case, (p for part in whole for p in onward(secured, *part))
            ),
            "unbounded_agents": briefs(a for a in agents if unbounded(a)),
            "open_points": [key for key, is_open in points.items() if is_open],
            "assessment": assessed.get((case.id, None)),
        }

    rows = [row(case) for case in cases]
    stages = Counter(r["stage"] or "other" for r in rows)
    return {
        "use_cases": rows,
        "summary": {
            "use_cases": len(rows),
            **{key: stages[key] for key in ("planned", "pilot", "implemented", "other")},
            "assessed": sum(1 for r in rows if assessment_kinds.in_force(r["assessment"]))
            if with_assessments
            else None,
            "with_open_points": sum(1 for r in rows if r["open_points"]),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
