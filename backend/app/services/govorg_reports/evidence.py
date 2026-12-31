"""DGA evidence pack (FC05-23): every source requirement, the approved artifact
that answers it and its evidence.

The definition maps every source item to a block, attribute or relationship. That
is traceability of the design and nothing more: a requirement is ready only when
an approved assessment says it applies and names an approved card as its evidence.
"""

from __future__ import annotations

import json
import uuid
from collections import Counter
from functools import lru_cache
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.architecture_assessment import (
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
)
from app.models.card import Card
from app.models.relation_type import RelationType
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.executive.linkage import owner_names
from app.services.govorg_metamodel import DEFINITION_DIR, shipped_release
from app.services.govorg_reports.graph import brief, briefs, linked, load_around
from app.services.govorg_reports.strategy import percent
from app.services.graph_scope import hidden_card_type_keys

KIND = "dga_evidence"
IN_FORCE = ("approved", "conditional")
APPLICABLE = ("compliant", "non_compliant", "approved_exception")


@lru_cache(maxsize=1)
def requirements() -> dict[str, dict[str, Any]]:
    """The 734 source items by their id, with the element each is mapped to."""
    trace = json.loads((DEFINITION_DIR / "trace.json").read_text(encoding="utf-8"))
    release = shipped_release()
    block = {d["ref"]: key for key, d in release.types.items()}
    relation = {r["ref"]: r for r in (*release.relations.values(), *release.native)}

    def names(entry: dict[str, Any]) -> dict[str, str]:
        found = (entry.get("translations") or {}).get("label")
        return {"en": entry["label"], **(found if isinstance(found, dict) else {})}

    out: dict[str, dict[str, Any]] = {}
    for item, ref in trace["blocks"]:
        out[item] = {"kind": "block", "label": None, "types": [block[ref]], "elements": [ref]}
    for item, elements in trace["attributes"]:
        code = item.split(" #", 1)[0]
        out[item] = {
            "kind": "attribute",
            "label": None,
            "types": [block[code]] if code in block else [],
            "elements": [f"{ref}: {held}" for ref, held in elements.items()],
        }
    for item, ref in trace["relationships"]:
        entry = relation[ref]
        out[item] = {
            "kind": "relationship",
            "label": names(entry),
            "types": [entry["source_type_key"], entry["target_type_key"]],
            "elements": [ref],
        }
    for entry in out.values():
        first = release.types.get(entry["types"][0]) if entry["types"] else None
        entry["domain"] = first["category"] if first else None
    return out


def readiness(rows: list[dict[str, Any]], *, in_force: bool) -> dict[str, Any]:
    """The counts over one population. Nothing said to apply is not assessed."""
    results = Counter(row["result"] for row in rows)
    applicable = sum(results[r] for r in APPLICABLE)
    evidenced = sum(row["ready"] for row in rows)
    return {
        "source_items": len(rows),
        "mapped": sum(bool(row["elements"]) for row in rows),
        "applicable": applicable,
        "evidenced": evidenced,
        "deviations": results["approved_exception"],
        "missing": applicable - evidenced - results["approved_exception"],
        "not_applicable": results["not_applicable"],
        "not_assessed": results["not_assessed"],
        # A pack nobody approved proves nothing yet.
        "readiness_pct": percent(evidenced, applicable) if in_force else None,
    }


async def _owners(
    db: AsyncSession, scope: CardReadScope, card_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[dict[str, Any]]]:
    """Who answers for each card: its responsible people, then the units that own it."""
    keys = await db.execute(
        select(RelationType.key).where(
            RelationType.source_type_key == "OrganizationalUnit",
            RelationType.purpose == "ownership",
        )
    )
    graph = await load_around(db, scope, card_ids, keys.scalars().all())
    units = graph.sources(*{r.type for r in graph.relations})
    people = await owner_names(db, card_ids)
    return {
        i: [*({"name": n} for n in people.get(i, [])), *briefs(linked(units, i))] for i in card_ids
    }


async def _packs(db: AsyncSession) -> list[ArchitectureAssessment]:
    rows = await db.execute(
        select(ArchitectureAssessment)
        .where(ArchitectureAssessment.kind == KIND)
        .order_by(ArchitectureAssessment.as_of.desc(), ArchitectureAssessment.created_at.desc())
    )
    return list(rows.scalars().all())


async def pack(db: AsyncSession, scope: CardReadScope, *, draft: bool) -> dict[str, Any]:
    """The approved pack, or with ``draft`` the one being prepared.

    Every requirement counts, whichever building blocks are inactive: switching one
    off neither answers a requirement nor exempts from it."""
    packs = await _packs(db)
    in_force = next((p for p in packs if p.status in IN_FORCE), None)
    working = next((p for p in packs if p.status not in (*IN_FORCE, "superseded")), None)
    shown = working if draft else in_force
    items: dict[str, ArchitectureAssessmentItem] = {}
    if shown is not None:
        found = await db.execute(
            select(ArchitectureAssessmentItem).where(
                ArchitectureAssessmentItem.assessment_id == shown.id
            )
        )
        items = {i.criterion: i for i in found.scalars().all()}
    cards = {
        c.id: c
        for c in (
            await db.execute(
                select(Card).where(
                    Card.id.in_({i.card_id for i in items.values() if i.card_id}),
                    *scope.where(Card, mode="module"),
                )
            )
        ).scalars()
    }
    people = {i.recorded_by for i in items.values()}
    if shown is not None:
        people |= {shown.reviewed_by, shown.decided_by}
    names = dict(
        (await db.execute(select(User.id, User.display_name).where(User.id.in_(people - {None}))))
        .tuples()
        .all()
    )
    owners = await _owners(db, scope, list(cards))
    # With their names: the metamodel a page reads leaves an inactive type out.
    definitions = shipped_release().types
    inactive = {
        key: {
            "en": definitions[key]["label"],
            **(definitions[key]["translations"].get("label") or {}),
        }
        for key in await hidden_card_type_keys(db)
        if key in definitions
    }

    rows = []
    for key, entry in requirements().items():
        item = items.get(key)
        card = cards.get(item.card_id) if item and item.card_id else None
        approved = (
            card is not None and card.approval_status == "APPROVED" and card.status == "ACTIVE"
        )
        rows.append(
            {
                "id": key,
                **entry,
                "inactive": {t: inactive[t] for t in entry["types"] if t in inactive},
                "result": item.result if item else "not_assessed",
                "artifact": brief(card) if card else None,
                "owners": owners.get(card.id, []) if card else [],
                "artifact_hidden": bool(item and item.card_id and card is None),
                "artifact_approved": approved if card else None,
                "evidence": item.evidence if item else None,
                "recorded_by": names.get(item.recorded_by) if item and item.recorded_by else None,
                "ready": bool(item and item.result == "compliant" and approved),
            }
        )
    return {
        "requirements": rows,
        "pack": None
        if shown is None
        else {
            "id": str(shown.id),
            "title": shown.title,
            "scope": shown.scope,
            "status": shown.status,
            "as_of": shown.as_of.isoformat(),
            "rule_version": shown.rule_version,
            "reviewed_by": names.get(shown.reviewed_by) if shown.reviewed_by else None,
            "decided_by": names.get(shown.decided_by) if shown.decided_by else None,
            "decided_at": shown.decided_at.isoformat() if shown.decided_at else None,
            "decision_note": shown.decision_note,
        },
        "has_draft": working is not None,
        "has_approved": in_force is not None,
        "summary": readiness(rows, in_force=shown is not None and shown.status in IN_FORCE),
        "restricted": not scope.is_unrestricted(mode="module"),
    }
