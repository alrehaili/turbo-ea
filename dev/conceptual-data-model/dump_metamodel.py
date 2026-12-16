"""Read-only dump of the live metamodel from the local database (WP-A evidence)."""

import asyncio
import json
import sys

from sqlalchemy import func, select

from app.database import async_session
from app.models.app_settings import AppSettings
from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.models.relation_type import RelationType


async def main(out: str) -> None:
    async with async_session() as db:
        types = (await db.execute(select(CardType).order_by(CardType.key))).scalars().all()
        rels = (await db.execute(select(RelationType).order_by(RelationType.key))).scalars().all()
        card_counts = dict(
            (
                await db.execute(
                    select(Card.type, func.count())
                    .where(Card.status != "ARCHIVED")
                    .group_by(Card.type)
                )
            ).all()
        )
        rel_counts = dict(
            (await db.execute(select(Relation.type, func.count()).group_by(Relation.type))).all()
        )
        version = None
        try:
            from sqlalchemy import text  # alembic_version is not an ORM table

            version = (await db.execute(text("select version_num from alembic_version"))).scalar()
        except Exception as exc:  # noqa: BLE001
            version = f"error: {exc}"
        settings = (await db.execute(select(AppSettings))).scalars().first()
        gs = getattr(settings, "general_settings", None) or {}
        data = {
            "alembic_version": version,
            "general_settings_keys": sorted(gs.keys()),
            "card_types": [
                {
                    "key": t.key,
                    "label": t.label,
                    "category": t.category,
                    "built_in": t.built_in,
                    "is_hidden": t.is_hidden,
                    "has_hierarchy": t.has_hierarchy,
                    "subtypes": [s.get("key") for s in (t.subtypes or [])],
                    "fields": [
                        {"section": sec.get("section"), "key": f.get("key"), "type": f.get("type"),
                         "options": [o.get("key") for o in (f.get("options") or [])]}
                        for sec in (t.fields_schema or [])
                        for f in (sec.get("fields") or [])
                    ],
                    "active_cards": card_counts.get(t.key, 0),
                }
                for t in types
            ],
            "relation_types": [
                {
                    "key": r.key,
                    "label": r.label,
                    "reverse_label": r.reverse_label,
                    "source": r.source_type_key,
                    "target": r.target_type_key,
                    "cardinality": r.cardinality,
                    "built_in": r.built_in,
                    "is_hidden": r.is_hidden,
                    "lifecycle_enabled": r.lifecycle_enabled,
                    "attributes": [a.get("key") for a in (r.attributes_schema or [])],
                    "relations": rel_counts.get(r.key, 0),
                }
                for r in rels
            ],
        }
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=1, ensure_ascii=False)
    print(f"types={len(data['card_types'])} relations={len(data['relation_types'])} alembic={version}")


asyncio.run(main(sys.argv[1]))
