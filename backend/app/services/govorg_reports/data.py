"""Data ownership and sources (FC05-16) and the trace between data models (FC05-17)."""

from __future__ import annotations

import re
import uuid
from itertools import combinations
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.data_model import (
    DataModel,
    DataModelAttribute,
    DataModelEntity,
    DataModelEntityLink,
    DataModelTrace,
)
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.data_model import access as dm_access
from app.services.data_model import card_link
from app.services.data_model.lineage import link_issue
from app.services.data_model.semantic import LINK_KINDS, UNMAPPED_TYPE
from app.services.govorg_reports.graph import (
    Graph,
    Linked,
    attribute,
    brief,
    briefs,
    linked,
    load_graph,
)
from app.services.govorg_reports.strategy import percent
from app.services.permission_service import PermissionService

_OWNS, _DOMAIN_OWNS, _ATTRIBUTE_OWNS = "govorgRel049", "govorgRel117", "govorgRel806"
_CONTAINS_DATA, _CONTAINS_ATTRIBUTE = "govorgRel138", "govorgRel106"
_PRODUCES = ("govorgRel110", "govorgRel126", "govorgRel127", "govorgRel128")
_CONSUMES = ("govorgRel111", "govorgRel119", "relGovServiceToDO")
_MAINTAINS, _CUSTODIAN = "govorgRel112", "govorgRel113"
_STORED = "govorgRel107"
_SOURCES = ("govorgRel133", "govorgRel134")
_ATTRIBUTE_SOURCES = ("govorgRel135", "govorgRel136")

Node = tuple[uuid.UUID, uuid.UUID]


# ── Ownership and authoritative sources ──────────────────────────────────


def _sources(links: Linked, card_id: uuid.UUID) -> list[dict[str, Any]]:
    return [
        {**brief(card), "scope": str((r.attributes or {}).get("sourceScope") or "").strip() or None}
        for card, r in sorted(links.get(card_id, []), key=lambda pair: pair[0].name.lower())
    ]


def conflicting(sources: list[dict[str, Any]]) -> str | None:
    """``conflict`` when two different sources have the same scope, no scope, or
    one scope inside the other; ``review`` when their scopes only read
    differently. A scope is free text, so no overlap can never be assumed."""
    scopes = [
        (s["id"], frozenset(re.findall(r"\w+", (s["scope"] or "").casefold()))) for s in sources
    ]
    pairs = [(a, b) for (i, a), (j, b) in combinations(scopes, 2) if i != j]
    if not pairs:
        return None
    # No words is no scope, which is inside every other.
    return "conflict" if any(a <= b or b <= a for a, b in pairs) else "review"


def _attribute_row(
    card: Card, entity_owners: list[Card], graph_owners: Linked, sources: Linked
) -> dict[str, Any]:
    own = linked(graph_owners, card.id)
    found = _sources(sources, card.id)
    return {
        **brief(card),
        # An attribute follows its entity until an owner of its own is recorded.
        "owners": briefs(own or entity_owners),
        "owner_inherited": not own and bool(entity_owners),
        "sources": found,
        "source_conflict": conflicting(found),
        "classification": attribute(card, "informationClassification"),
        "glossary": attribute(card, "glossaryTermReference"),
    }


async def ownership(db: AsyncSession, scope: CardReadScope) -> dict[str, Any]:
    graph: Graph = await load_graph(
        db,
        scope,
        {"DataObject", "DataAttribute", "DataDomain", "DataVault", "OrganizationalUnit"}
        | {"Application", "BusinessProcess", "GovService"},
        {_OWNS, _DOMAIN_OWNS, _ATTRIBUTE_OWNS, _CONTAINS_DATA, _CONTAINS_ATTRIBUTE}
        | {*_PRODUCES, *_CONSUMES, _MAINTAINS, _CUSTODIAN, _STORED}
        | {*_SOURCES, *_ATTRIBUTE_SOURCES},
    )
    owners, domains = graph.sources(_OWNS), graph.sources(_CONTAINS_DATA)
    domain_owners = graph.sources(_DOMAIN_OWNS)
    producers, consumers = graph.sources(*_PRODUCES), graph.sources(*_CONSUMES)
    maintainers, custodians = graph.sources(_MAINTAINS), graph.sources(_CUSTODIAN)
    stored, sources = graph.targets(_STORED), graph.targets(*_SOURCES)
    attributes = graph.targets(_CONTAINS_ATTRIBUTE)
    attribute_owners = graph.sources(_ATTRIBUTE_OWNS)
    attribute_sources = graph.targets(*_ATTRIBUTE_SOURCES)

    rows: list[dict[str, Any]] = []
    for card in graph.of("DataObject"):
        own, domain = linked(owners, card.id), linked(domains, card.id)
        found = _sources(sources, card.id)
        # Only what is recorded: a consumer or a custodian is never the owner.
        held = {
            "owner": own,
            "domain": domain,
            "glossary": attribute(card, "glossaryReference"),
            "source": found,
            "classification": attribute(card, "informationClassification"),
        }
        rows.append(
            {
                **brief(card),
                "owners": briefs(own),
                "steward": attribute(card, "dataSteward"),
                "domains": briefs(domain),
                "domain_owners": briefs(o for d in domain for o in linked(domain_owners, d.id)),
                "producers": briefs(linked(producers, card.id)),
                "maintainers": briefs(linked(maintainers, card.id)),
                "consumers": briefs(linked(consumers, card.id)),
                "custodians": briefs(linked(custodians, card.id)),
                "stored_in": briefs(linked(stored, card.id)),
                "sources": found,
                "source_conflict": conflicting(found),
                "classification": held["classification"],
                # A fact of its own: it never follows from the classification.
                "personal_data": attribute(card, "personalData"),
                "retention_years": attribute(card, "retentionPeriod"),
                "glossary": held["glossary"],
                "missing": [key for key, value in held.items() if value in (None, "", [])],
                "attributes": [
                    _attribute_row(a, own, attribute_owners, attribute_sources)
                    for a in linked(attributes, card.id)
                ],
            }
        )
    lacking = {
        key: sum(key in row["missing"] for row in rows)
        for key in ("owner", "domain", "glossary", "source", "classification")
    }

    def flagged(kind: str) -> int:
        return sum(
            kind in (row["source_conflict"], *(a["source_conflict"] for a in row["attributes"]))
            for row in rows
        )

    return {
        "data": rows,
        "summary": {
            "data": len(rows),
            "owned": len(rows) - lacking["owner"],
            "owned_pct": percent(len(rows) - lacking["owner"], len(rows)),
            **{f"without_{key}": count for key, count in lacking.items()},
            "personal_data": sum(row["personal_data"] == "yes" for row in rows),
            "personal_data_not_assessed": sum(
                row["personal_data"] not in ("yes", "no") for row in rows
            ),
            "conflicts": flagged("conflict"),
            "source_review": flagged("review"),
        },
        "restricted": not scope.is_unrestricted(mode="module"),
    }


# ── Conceptual, logical and physical ─────────────────────────────────────


async def trace(db: AsyncSession, user: User, scope: CardReadScope) -> dict[str, Any]:
    """Every concept of an approved conceptual model and what realizes it.

    Only an explicit link between entities is a trace; a shared name is not. A
    concept may reach a table directly (GD-28). Whether the table is bound to the
    catalog is answered apart: an approved target may not exist there yet (GD-35).
    An observed model shows what exists and is never called approved.
    """
    if not await PermissionService.has_app_permission(db, user, card_link.VIEW):
        return {"available": False, "concepts": [], "summary": None, "restricted": True}
    visible = await dm_access.visible_filter(db, user)
    query = select(DataModel)
    if visible is not None:
        query = query.where(visible)
    models = {m.id: m for m in (await db.execute(query)).scalars().all()}
    revisions = await card_link.published_revisions(db, models)
    standing = {
        mid: card_link.standing(m.architecture_state, revisions.get(mid))
        for mid, m in models.items()
    }
    entities: dict[Node, Any] = {
        (e.model_id, e.id): e
        for e in (
            await db.execute(
                select(
                    DataModelEntity.model_id,
                    DataModelEntity.id,
                    DataModelEntity.name,
                    DataModelEntity.namespace,
                    DataModelEntity.source_ref,
                ).where(DataModelEntity.model_id.in_(models))
            )
        ).all()
    }
    down: dict[Node, list[DataModelEntityLink]] = {}
    links = await db.execute(
        select(DataModelEntityLink).where(DataModelEntityLink.model_id.in_(models))
    )
    for link in links.scalars().all():
        down.setdefault((link.to_model_id, link.to_entity_id), []).append(link)
    untyped = {
        (mid, eid): count
        for mid, eid, count in (
            await db.execute(
                select(DataModelAttribute.model_id, DataModelAttribute.entity_id, func.count())
                .where(
                    DataModelAttribute.model_id.in_(models),
                    DataModelAttribute.logical_type == UNMAPPED_TYPE,
                )
                .group_by(DataModelAttribute.model_id, DataModelAttribute.entity_id)
            )
        ).all()
    }
    described: dict[Node, list[Card]] = {}
    traces = await db.execute(
        select(DataModelTrace.model_id, DataModelTrace.entity_id, Card)
        .join(Card, Card.id == DataModelTrace.card_id)
        .where(
            DataModelTrace.model_id.in_(models),
            Card.type == "DataObject",
            Card.status == "ACTIVE",
            *scope.where(Card, mode="module"),
        )
    )
    for mid, eid, card in traces.all():
        described.setdefault((mid, eid), []).append(card)

    def step(link: DataModelEntityLink) -> dict[str, Any]:
        node = (link.model_id, link.entity_id)
        model, entity = models[link.model_id], entities.get(node)
        target = models[link.to_model_id]
        issues = []
        in_catalog: bool | None = None
        kind_from, kinds_to = LINK_KINDS.get(link.kind, ("", ()))
        if model.kind != kind_from or target.kind not in kinds_to:
            issues.append("wrong_kind")
        latest = revisions.get(link.to_model_id)
        known = link_issue(link, (link.to_model_id, link.to_entity_id) in entities, latest)
        if known:
            issues.append(known)
        if link.to_revision_number is None:
            issues.append("not_pinned")
        if standing[link.model_id] != "approved":
            issues.append(f"model_{standing[link.model_id]}")
        if model.kind == "physical":
            ref = (entity.source_ref if entity else None) or {}
            in_catalog = bool(ref.get("source_id") or ref.get("fqn"))
            if untyped.get(node):
                issues.append("untyped")
        return {
            "model_id": str(model.id),
            "model": model.name,
            "kind": model.kind,
            "entity": entity.name if entity else None,
            "namespace": entity.namespace if entity else None,
            "standing": standing[link.model_id],
            "pinned": link.to_revision_number,
            "latest": latest,
            "untyped_columns": untyped.get(node, 0),
            "issues": issues,
            "in_catalog": in_catalog,
        }

    rows = []
    for node, entity in entities.items():
        model = models[node[0]]
        if model.kind != "conceptual":
            continue
        chains: list[list[dict[str, Any]]] = []
        for link in down.get(node, []):
            first = step(link)
            below = down.get((link.model_id, link.entity_id), [])
            chains += [[first, step(lk)] for lk in below] or [[first]]
        # Untyped columns are shown; they do not break the trace itself.
        traced = [
            chain
            for chain in chains
            if chain[-1]["kind"] == "physical"
            and all(not set(s["issues"]) - {"untyped"} for s in chain)
        ]
        tables = [chain[-1]["in_catalog"] for chain in traced or chains]
        tables = [found for found in tables if found is not None]
        rows.append(
            {
                "id": f"{node[0]}:{node[1]}",
                "concept": entity.name,
                "model_id": str(model.id),
                "model": model.name,
                "standing": standing[model.id],
                "counted": standing[model.id] == "approved",
                "data": briefs(described.get(node, [])),
                "status": "complete" if traced else "partial" if chains else "not_assessed",
                "catalog": None if not tables else "verified" if any(tables) else "not_verified",
                "chains": chains,
            }
        )
    rows.sort(key=lambda r: (r["model"].lower(), r["concept"].lower()))
    counted = [r for r in rows if r["counted"]]
    complete = sum(r["status"] == "complete" for r in counted)
    return {
        "available": True,
        "concepts": rows,
        "summary": {
            "concepts": len(counted),
            "complete": complete,
            "coverage_pct": percent(complete, len(counted)),
            "catalog_verified": sum(
                r["status"] == "complete" and r["catalog"] == "verified" for r in counted
            ),
            "partial": sum(r["status"] == "partial" for r in counted),
            "not_assessed": sum(r["status"] == "not_assessed" for r in counted),
            "not_approved": len(rows) - len(counted),
        },
        # A model the reader may not open is missing from the chains.
        "restricted": visible is not None or not scope.is_unrestricted(mode="module"),
    }
