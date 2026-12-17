"""Synthetic Gate 2 browser fixtures, never product seed or production data.

Run from backend with PYTHONPATH=.; only the isolated port-5433 databases are allowed.
"""

import asyncio
import json
import os
import uuid
from pathlib import Path

from sqlalchemy import select

from app.config import settings
from app.database import async_session, engine
from app.models.data_model import DataModel, DataModelView
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.data_model import discovery, fixtures, service, store
from tests.conceptual_examples import SERVICE_SUSTAINABILITY, HR, build_example


async def main():
    assert settings.POSTGRES_PORT == "5433"
    assert settings.POSTGRES_DB in {"turboea_cdm", "turboea_cdm_togaf"}
    result = {}
    async with async_session() as db:
        user = (
            await db.execute(select(User).where(User.email == "gate2@example.com"))
        ).scalar_one()
        scope = CardReadScope.everything()
        for example in (SERVICE_SUSTAINABILITY, HR):
            name = f"Gate 2 {example.key}"
            existing = (
                await db.execute(select(DataModel).where(DataModel.name == name))
            ).scalar_one_or_none()
            if existing:
                result[example.key] = str(existing.id)
                continue
            cards = await build_example(db, example, settings.SEED_PROFILE)
            model = await service.create_model(
                db,
                user,
                name=name,
                kind="conceptual",
                description="Synthetic acceptance fixture",
            )
            plan = await discovery.discover(
                db, scope, model, [c.id for c in cards.values()], include_context=True
            )
            end = {}
            ops = []
            for c in plan["cards"]:
                if c["role"] == "domain":
                    continue
                oid = str(uuid.uuid4())
                if c["role"] == "concept":
                    end[c["id"]] = {"entity_id": oid}
                    ops += [
                        {
                            "op": "entity.create",
                            "id": oid,
                            "name": c["name"],
                            "definition": c["description"],
                        },
                        {
                            "op": "trace.create",
                            "entity_id": oid,
                            "card_id": c["id"],
                            "mapping_kind": "realizes_concept",
                        },
                    ]
                else:
                    end[c["id"]] = {"context_id": oid}
                    ops += [{"op": "context.create", "id": oid, "card_id": c["id"]}]
            for r in plan["relations"]:
                if r["source_id"] not in end or r["target_id"] not in end:
                    continue
                ops.append(
                    {
                        "op": "concept_relationship.create",
                        **{f"source_{k}": v for k, v in end[r["source_id"]].items()},
                        **{f"target_{k}": v for k, v in end[r["target_id"]].items()},
                        "inventory": {
                            k: r[k] for k in ("type", "source_id", "target_id")
                        },
                    }
                )
            for r in example.model_relationships:
                ops.append(
                    {
                        "op": "concept_relationship.create",
                        "name": r.name,
                        "source_entity_id": end[str(cards[r.source].id)]["entity_id"],
                        "target_entity_id": end[str(cards[r.target].id)]["entity_id"],
                    }
                )
            if example.key == "service":
                for n, members in (
                    ("Supply", ("supplier", "contract")),
                    ("Goods", ("product", "delivery")),
                ):
                    gid = str(uuid.uuid4())
                    ops.append({"op": "group.create", "id": gid, "name": n})
                    ops += [
                        {
                            "op": "entity.update",
                            "id": end[str(cards[ref].id)]["entity_id"],
                            "group_id": gid,
                        }
                        for ref in members
                    ]
            await service.execute_commands(
                db,
                user,
                scope,
                model.id,
                expected_revision=0,
                idempotency_key=str(uuid.uuid4()),
                ops=ops,
            )
            view = (
                await db.execute(
                    select(DataModelView).where(DataModelView.model_id == model.id)
                )
            ).scalar_one()
            elements = {
                next(iter(v.values())): {
                    "x": (i % 3) * 300,
                    "y": (i // 3) * 200,
                    "collapsed": False,
                }
                for i, v in enumerate(end.values())
            }
            await service.patch_view(
                db, model.id, view.id, expected_view_revision=0, elements=elements
            )
            result[example.key] = str(model.id)
        for kind in ("logical", "physical"):
            name = f"Gate 2 {kind} regression"
            model = (
                await db.execute(select(DataModel).where(DataModel.name == name))
            ).scalar_one_or_none()
            if model is None:
                model = await service.create_model(
                    db,
                    user,
                    name=name,
                    kind=kind,
                    description="Synthetic regression fixture",
                )
                ops = fixtures.customer_order_ops()
                raw = json.dumps(ops)
                for oid in {op["id"] for op in ops if "id" in op}:
                    raw = raw.replace(oid, str(uuid.uuid5(model.id, oid)))
                await service.execute_commands(
                    db,
                    user,
                    scope,
                    model.id,
                    expected_revision=0,
                    idempotency_key=str(uuid.uuid4()),
                    ops=json.loads(raw),
                )
            state = await store.load_state(db, model.id, kind)
            view = (
                await db.execute(
                    select(DataModelView).where(DataModelView.model_id == model.id)
                )
            ).scalar_one()
            if not view.elements:
                await service.patch_view(
                    db,
                    model.id,
                    view.id,
                    expected_view_revision=view.view_revision,
                    elements={
                        eid: {
                            "x": (i % 2) * 420,
                            "y": (i // 2) * 330,
                            "collapsed": False,
                        }
                        for i, eid in enumerate(state.entities)
                    },
                )
            result[kind] = str(model.id)
        await db.commit()
    Path(os.environ["GATE2_FIXTURE_OUTPUT"]).write_text(json.dumps(result, indent=2))
    print(json.dumps(result))
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
