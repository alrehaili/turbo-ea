"""Open-source adoption and candidates (FC05-13).

An application that is itself open source and one that uses an open-source
component are two counts. Only a licensing model recorded with its evidence is
verified; a label alone is not, and nothing here states legal compliance.
"""

from __future__ import annotations

from collections import Counter
from datetime import date
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.services import assessment_kinds, semantics
from app.services.card_read_scope import CardReadScope
from app.services.govorg_reports.graph import (
    attribute,
    brief,
    briefs,
    choice,
    is_current,
    linked,
    load_graph,
)

_APP_MODEL, _MODEL_LICENSE = "govorgRel361", "govorgRel367"
_APP_LICENSE, _LICENSE_PRODUCT = "govorgRel247", "govorgRel260"
_OPEN = "openSource"


async def report(
    db: AsyncSession, scope: CardReadScope, today: date, *, with_assessments: bool
) -> dict[str, Any]:
    uses = (*semantics.link_keys("application_product"), _APP_MODEL)
    graph = await load_graph(
        db,
        scope,
        {"Application", "TechnologyProduct", "AIModel", "License"},
        {*uses, _APP_LICENSE, _LICENSE_PRODUCT, _MODEL_LICENSE},
    )
    components, used_by = graph.targets(*uses), graph.sources(*uses)
    licenses = graph.targets(_APP_LICENSE, _MODEL_LICENSE)
    covering = graph.sources(_LICENSE_PRODUCT)
    apps = [a for a in graph.of("Application") if is_current(a, today)]
    app_ids = {a.id for a in apps}
    products = graph.of("TechnologyProduct", "AIModel")
    assessed = (
        await assessment_kinds.latest(
            db, assessment_kinds.OPEN_SOURCE, [c.id for c in (*apps, *products)]
        )
        if with_assessments
        else {}
    )

    def licensing(card: Card) -> dict[str, Any]:
        return {
            **brief(card),
            "model": choice(card, "softwareLicensingModel"),
            "verified": assessment_kinds.license_verified(card),
            "expression": attribute(card, "licenseIdentifierExpression"),
            "reference": attribute(card, "licenseReference"),
            "assessment": assessed.get((card.id, None)),
        }

    def is_open(card: Card) -> bool:
        return choice(card, "softwareLicensingModel") == _OPEN

    rows = []
    for app in apps:
        found = {c.id: c for c in linked(components, app.id)}.values()
        rows.append(
            {
                **licensing(app),
                "open_components": briefs(
                    c for c in found if is_open(c) and assessment_kinds.license_verified(c)
                ),
                "unverified_components": briefs(
                    c for c in found if not assessment_kinds.license_verified(c)
                ),
                "components": len(found),
                "licenses": briefs(linked(licenses, app.id)),
            }
        )
    verified = [r for r in rows if r["verified"]]
    models = Counter(r["model"] for r in verified)
    return {
        "applications": rows,
        "products": [
            {
                **licensing(p),
                "version": attribute(p, "productVersionModel") or attribute(p, "modelVersion"),
                "state": p.architecture_state,
                "used_by": briefs(a for a in linked(used_by, p.id) if a.id in app_ids),
                "licenses": briefs((*linked(covering, p.id), *linked(licenses, p.id))),
            }
            for p in products
        ],
        "summary": {
            "applications": len(rows),
            "verified": len(verified),
            "open_source": models[_OPEN],
            "models": dict(sorted(models.items())),
            "labelled_only": sum(1 for r in rows if r["model"] and not r["verified"]),
            "unknown": sum(1 for r in rows if not r["model"]),
            "using_components": sum(1 for r in rows if r["open_components"]),
            "with_components": sum(1 for r in rows if r["components"]),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }
