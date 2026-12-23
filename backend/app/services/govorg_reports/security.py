"""Security architecture alignment (FC05-19).

A Secures or Governs link says what the architecture declares. It proves neither
that a control works nor that a regulation is met: which protections an asset
needs, and whether its design was reviewed, is answered in its assessment.
"""

from __future__ import annotations

import uuid
from datetime import date
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services import assessment_kinds
from app.services.assessment_kinds import SECURED_TYPES, SECURES
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.change import risks_on
from app.services.govorg_reports.graph import (
    brief,
    briefs,
    choice,
    choices,
    is_current,
    linked,
    load_graph,
)
from app.services.govorg_reports.paths import Row
from app.services.govorg_reports.views import SECURITY_FUNCTION

_GOVERNS = ("govorgRel085", "govorgRel090", "govorgRel404", "govorgRel410", "govorgRel416")
#: Listed even when nothing secures them; the others only when something does.
_ALWAYS = ("Application", "DataObject")


async def report(
    db: AsyncSession,
    scope: CardReadScope,
    today: date,
    *,
    with_assessments: bool,
    with_risks: bool,
) -> dict[str, Any]:
    graph = await load_graph(
        db,
        scope,
        {*SECURED_TYPES, "DataObject", "Policy", *SECURITY_FUNCTION},
        {*SECURES, *_GOVERNS},
    )
    secured, governed = graph.sources(*SECURES), graph.sources(*_GOVERNS)
    assets = [
        c
        for c in graph.of(*SECURED_TYPES, "DataObject")
        if is_current(c, today) and (c.type in _ALWAYS or c.id in secured)
    ]
    by_id: dict[uuid.UUID, Card] = {c.id: c for c in assets}
    assessed = (
        await assessment_kinds.latest(db, assessment_kinds.SECURITY, by_id)
        if with_assessments
        else {}
    )
    risks: dict[str, list[dict[str, Any]]] = {}
    if with_risks and by_id:
        for risk in await risks_on(db, by_id):
            if risk["status"] != "closed":
                for card in risk["cards"]:
                    risks.setdefault(card["id"], []).append(
                        {k: risk[k] for k in ("id", "reference", "title", "level")}
                    )

    def protection(card: Card) -> Row:
        field = SECURITY_FUNCTION[card.type]
        return {**brief(card), "field": field, "functions": choices(card, field)}

    rows: list[Row] = [
        {
            **brief(c),
            "criticality": choice(c, "criticality"),
            "classification": choice(c, "informationClassification"),
            "authentication": choices(c, "authenticationMethod") or choices(c, "authentication"),
            "mfa": choice(c, "mfa"),
            # No relationship can say that something secures a data object.
            "can_be_secured": c.type != "DataObject",
            "protections": [
                protection(p) for p in {p.id: p for p in linked(secured, c.id)}.values()
            ],
            "policies": briefs(linked(governed, c.id)),
            "risks": risks.get(str(c.id), []) if with_risks else None,
            "assessment": assessed.get((c.id, None)),
        }
        for c in assets
    ]
    apps = [r for r in rows if r["type"] == "Application"]
    objects = [r for r in rows if r["type"] == "DataObject"]

    return {
        "assets": rows,
        "summary": {
            "applications": len(apps),
            "mapped": sum(1 for r in apps if r["protections"]),
            "assessed": sum(1 for r in apps if assessment_kinds.in_force(r["assessment"]))
            if with_assessments
            else None,
            "critical_unmapped": sum(
                1 for r in apps if r["criticality"] in ("critical", "high") and not r["protections"]
            ),
            "data_objects": len(objects),
            "classified": sum(1 for r in objects if r["classification"]),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
