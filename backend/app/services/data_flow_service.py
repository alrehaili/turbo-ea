"""Data Architecture — Data Domain & Flow Map (Wave 4 #10).

Builds a data-centric view over the existing metamodel: for each Data Object
(the data entity), which Applications produce/consume it, which Interfaces carry
it, and which IT Components store it. The grouping is the recorded relationship
with a Data Domain card (``semantics`` role ``domain_data``), the one the Data
Ownership report reads. Only data without one falls back to the older
``dataDomain`` text field; ``domains`` is empty when neither is recorded, and
data in several domains is one entity listed under each.

No schema change — traverses the built-in ``relAppToDataObj`` /
``relInterfaceToDataObj`` (+ app→interface, app→ITC) relations. The
OpenMetadata connector that would *populate* these cards is a separate
integration tracked in plan.md #10.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.services import semantics
from app.services.card_read_scope import CardReadScope
from app.services.lifecycle import lifecycle_in_effect_sql

DATA_OBJECT_TYPE = "DataObject"
APP_TYPE = "Application"
INTERFACE_TYPE = "Interface"


def _domain(card: Card) -> str | None:
    val = (card.attributes or {}).get("dataDomain")
    return str(val) if val else None


async def gather_data_flow(db: AsyncSession, *, read_scope: CardReadScope) -> dict:
    """For each Data Object, resolve the apps/interfaces/components around it."""
    # The technology types a Data Object can sit on (Server, Storage, …).
    component_types = semantics.type_keys("infrastructure")
    ct_res = await db.execute(select(CardType.key, CardType.is_hidden))
    hidden = {k for k, h in ct_res.all() if h}

    cards_res = await db.execute(
        select(Card).where(Card.status == "ACTIVE", *read_scope.where(Card, mode="module"))
    )
    card_map: dict[uuid.UUID, Card] = {
        c.id: c for c in cards_res.scalars().all() if c.type not in hidden
    }

    rels_res = await db.execute(select(Relation).where(lifecycle_in_effect_sql(Relation)))
    relations = list(rels_res.scalars().all())
    domains_of: dict[uuid.UUID, set[uuid.UUID]] = {}
    for domain_id, data_id, _ in semantics.linked("domain_data", relations):
        if domain_id in card_map and data_id in card_map:
            domains_of.setdefault(data_id, set()).add(domain_id)
    adj: dict[uuid.UUID, set[uuid.UUID]] = {}
    for r in relations:
        if r.source_id in card_map and r.target_id in card_map:
            adj.setdefault(r.source_id, set()).add(r.target_id)
            adj.setdefault(r.target_id, set()).add(r.source_id)

    data_objects = sorted(
        (c for c in card_map.values() if c.type == DATA_OBJECT_TYPE),
        key=lambda c: c.name.lower(),
    )

    def brief(cid: uuid.UUID) -> dict:
        c = card_map[cid]
        return {"id": str(cid), "name": c.name, "type": c.type}

    rows: list[dict] = []
    by_domain: dict[str, int] = {}
    orphan_count = ungrouped = 0
    apps_touching: set[uuid.UUID] = set()

    for do in data_objects:
        neighbours = adj.get(do.id, set())
        apps = [n for n in neighbours if card_map[n].type == APP_TYPE]
        interfaces = [n for n in neighbours if card_map[n].type == INTERFACE_TYPE]
        components = [n for n in neighbours if card_map[n].type in component_types]
        apps_touching.update(apps)
        if not apps and not interfaces:
            orphan_count += 1
        recorded = sorted(card_map[d].name for d in domains_of.get(do.id, ()))
        written = _domain(do)
        domains = recorded or ([written] if written else [])
        ungrouped += not domains
        for domain in domains:
            by_domain[domain] = by_domain.get(domain, 0) + 1
        rows.append(
            {
                "id": str(do.id),
                "name": do.name,
                "domains": domains,
                "applications": [brief(a) for a in sorted(apps, key=lambda x: card_map[x].name)],
                "interfaces": [
                    brief(i) for i in sorted(interfaces, key=lambda x: card_map[x].name)
                ],
                "components": [
                    brief(c) for c in sorted(components, key=lambda x: card_map[x].name)
                ],
                "is_orphan": not apps and not interfaces,
            }
        )

    return {
        "summary": {
            "data_objects": len(data_objects),
            "domains": len(by_domain),
            "apps_touching_data": len(apps_touching),
            "orphans": orphan_count,
            "ungrouped": ungrouped,
        },
        "by_domain": [{"domain": k, "count": v} for k, v in sorted(by_domain.items())],
        "data_objects": rows,
    }
