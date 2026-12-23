"""What each kind of card assessment asks, and what the repository must already
say before a criterion can be called met (GovOrg, FC05-08 / 13 / 19 / 20).

A recorded link or label is never proof by itself: a criterion is met by its
evidence, and the checks here only refuse a result the recorded facts contradict.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import (
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
)
from app.models.card import Card
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import attribute, choice, choices, linked, load_around
from app.services.governance_transitions import LifecycleError

OVERLAP, OPEN_SOURCE = "application_overlap", "open_source"
SECURITY, AI = "security_alignment", "ai_readiness"

CRITERIA: dict[str, tuple[str, ...]] = {
    OVERLAP: (
        "overlap_function",
        "overlap_beneficiary",
        "overlap_scope",
        "overlap_depth",
        "overlap_coexistence",
        "overlap_impact",
    ),
    OPEN_SOURCE: (
        "oss_fit",
        "oss_interoperability",
        "oss_security",
        "oss_license",
        "oss_support",
        "oss_cost",
        "oss_transition",
    ),
    SECURITY: (
        "sec_design",
        "sec_identity",
        "sec_data",
        "sec_network",
        "sec_monitoring",
        "sec_integration",
    ),
    AI: (
        "ai_value",
        "ai_ownership",
        "ai_data",
        "ai_evaluation",
        "ai_boundary",
        "ai_security",
        "ai_hosting",
        "ai_policy",
    ),
}

#: Security hardware, software or service → what it secures.
SECURES = tuple(f"govorgRel{n}" for n in (*range(296, 339), *range(422, 428)))
SECURED_TYPES = (
    *("Application", "ApplicationModule", "ApplicationFunction", "Interface"),
    *("DataVault", "CloudEnvironment", "PhysicalHost", "Server", "Storage", "NetworkDevice"),
    *("NetworkCircuit", "ContainerizationEngine", "PeripheralDevice"),
    *("InfrastructureManagementTool", "InfrastructureService"),
    *("AIModel", "AIAgent", "AIKnowledgeBase"),
)
_SUBJECTS = {
    OVERLAP: ("Application",),
    OPEN_SOURCE: ("TechnologyProduct", "Application"),
    SECURITY: (*SECURED_TYPES, "DataObject"),
    AI: ("AIUseCase",),
}

#: AI use case → what solves the need. Agents may come through an application.
USE_CASE_AGENTS = ("govorgRel354", "govorgRel353")
APPLICATION_AGENTS = ("govorgRel376", "govorgRel732")
USE_CASE_NEEDS = ("govorgRel348", "govorgRel349", "govorgRel350", "govorgRel351")
USE_CASE_OWNER = "govorgRel344"
#: What an agent may do that changes something.
CHANGING_ACTIONS = frozenset(
    {
        *("createRecords", "modifyRecords", "deleteRecords"),
        *("executeTransactions", "triggerWorkflows"),
    }
)


def check_subject(kind: str, subject: Card | None, related: Card | None) -> Card | None:
    """The card the assessment is about fits its kind; returns the other card."""
    if kind not in CRITERIA:
        return None
    if subject is None or subject.type not in _SUBJECTS[kind]:
        raise LifecycleError(422, "wrong_subject", "This assessment is about another type of card")
    if kind != OVERLAP:
        return None
    if related is None or related.type not in _SUBJECTS[kind] or related.id == subject.id:
        raise LifecycleError(
            422, "pair_required", "An overlap assessment compares two applications"
        )
    return related


def unbounded(agent: Card) -> bool:
    """An agent that may change something, without a boundary or human oversight."""
    if not CHANGING_ACTIONS & set(choices(agent, "permittedActionScope")):
        return False
    overseen = choice(agent, "humanOversight") not in (None, "notApplicable")
    return not (overseen and attribute(agent, "executionBoundaries"))


def is_open(row: ArchitectureAssessment, items: Iterable[ArchitectureAssessmentItem]) -> bool:
    """Whether a finding stands in the way of an approval without conditions.
    That two applications differ is an answer, not a finding."""
    if row.kind not in CRITERIA:
        return False
    findings = ("not_assessed",) if row.kind == OVERLAP else ("not_assessed", "non_compliant")
    return any(item.result in findings for item in items)


async def check(
    db: AsyncSession, row: ArchitectureAssessment, items: list[ArchitectureAssessmentItem]
) -> None:
    """Every criterion has an answer, and none contradicts what is recorded."""
    criteria = CRITERIA.get(row.kind)
    if criteria is None:
        return
    results = {item.criterion: item.result for item in items}
    missing = [key for key in criteria if key not in results]
    if missing:
        raise LifecycleError(
            422, "criteria_missing", f"Not answered: {', '.join(missing)}. Use “not assessed”"
        )
    if row.kind == OVERLAP:
        if row.recommendation is None:
            raise LifecycleError(422, "recommendation_required", "Give a recommendation")
        if row.recommendation == "consolidate" and results["overlap_function"] != "compliant":
            raise LifecycleError(
                422, "function_not_confirmed", "Consolidation needs a confirmed shared function"
            )
        return
    subject = await db.get(Card, row.subject_card_id) if row.subject_card_id else None
    if subject is None:
        raise LifecycleError(422, "wrong_subject", "The assessed card no longer exists")
    if (
        row.kind == OPEN_SOURCE
        and results["oss_license"] == "compliant"
        and not license_verified(subject)
    ):
        raise LifecycleError(
            422, "license_unknown", "The card has no licensing model with its evidence"
        )
    if row.kind == AI:
        await _check_ai(db, subject, results)


def license_verified(card: Card) -> bool:
    """A licensing model counts with its evidence. For a dual-licensed or mixed
    one that is the licence of the deployed edition, not the expression alone."""
    model = choice(card, "softwareLicensingModel")
    if model is None:
        return False
    if attribute(card, "licenseReference"):
        return True
    return model not in ("dualLicensed", "mixed") and bool(
        attribute(card, "licenseIdentifierExpression")
    )


async def _check_ai(db: AsyncSession, use_case: Card, results: dict[str, str]) -> None:
    everything = CardReadScope.everything()
    graph = await load_around(
        db, everything, [use_case.id], {*USE_CASE_AGENTS, *USE_CASE_NEEDS, USE_CASE_OWNER}
    )
    met = {key for key, result in results.items() if result == "compliant"}
    if "ai_ownership" in met and not graph.sources(USE_CASE_OWNER):
        raise LifecycleError(422, "no_owner", "The use case has no owner")
    if "ai_value" in met and not graph.targets(*USE_CASE_NEEDS):
        raise LifecycleError(
            422, "no_need", "The use case is linked to no objective, capability, process or service"
        )
    if results["ai_boundary"] in ("compliant", "not_applicable"):
        solution = linked(graph.targets(*USE_CASE_AGENTS), use_case.id)
        apps = [c.id for c in solution if c.type == "Application"]
        within = await load_around(db, everything, apps, APPLICATION_AGENTS)
        agents = [c for c in (*solution, *within.of("AIAgent")) if c.type == "AIAgent"]
        if any(unbounded(agent) for agent in agents):
            raise LifecycleError(
                422,
                "agent_boundary_missing",
                "An agent may change data but has no recorded boundary or human oversight",
            )


def in_force(found: dict[str, Any] | None) -> bool:
    """Whether what :func:`latest` found was decided and still holds."""
    return found is not None and found["status"] in ("approved", "conditional")


async def latest(
    db: AsyncSession, kind: str, shown: Iterable[uuid.UUID]
) -> dict[tuple[uuid.UUID, uuid.UUID | None], dict[str, Any]]:
    """The assessment in force of each subject, or the newest one when none is.
    Only of the cards in ``shown``, which the reader may see."""
    ids = set(shown)
    rows = await db.execute(
        select(ArchitectureAssessment)
        .where(
            ArchitectureAssessment.kind == kind,
            ArchitectureAssessment.status != "superseded",
        )
        .order_by(ArchitectureAssessment.as_of.desc(), ArchitectureAssessment.created_at.desc())
    )
    found: dict[tuple[uuid.UUID, uuid.UUID | None], ArchitectureAssessment] = {}
    for row in rows.scalars().all():
        if row.subject_card_id not in ids or not (
            row.related_card_id is None or row.related_card_id in ids
        ):
            continue
        key = (row.subject_card_id, row.related_card_id)
        decided = ("approved", "conditional")
        if key not in found or (row.status in decided and found[key].status not in decided):
            found[key] = row
    results: dict[uuid.UUID, dict[str, str]] = {}
    if found:
        items = await db.execute(
            select(ArchitectureAssessmentItem).where(
                ArchitectureAssessmentItem.assessment_id.in_([r.id for r in found.values()])
            )
        )
        for item in items.scalars().all():
            results.setdefault(item.assessment_id, {})[item.criterion] = item.result
    return {
        key: {
            "status": row.status,
            "as_of": row.as_of.isoformat(),
            "recommendation": row.recommendation,
            "results": results.get(row.id, {}),
        }
        for key, row in found.items()
    }
