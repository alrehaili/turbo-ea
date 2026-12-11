"""Data Model Designer POC — backend benchmark on the isolated cluster only.

5 warmups + 30 measured repetitions per operation; reports median/p95/max ms.
HTTP timings go through the real FastAPI app (in-process ASGI, real DB, real
auth dependency), so they include routing, validation and JSON serialisation
but not network latency.
"""
import asyncio, json, os, random, statistics, sys, time, uuid
assert os.environ["POSTGRES_PORT"] == "55432", "refusing: not the isolated POC cluster"
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from app.main import app
from app.database import async_session
from app.core.security import create_access_token, hash_password
from app.models.role import Role
from app.models.user import User
from app.services.card_read_scope import CardReadScope
from app.services.data_model import fixtures as fx, semantic as sm, service, store

SIZES = {"small": (25, 15, 35), "medium": (100, 20, 150), "large": (500, 25, 750), "stress": (1000, 30, 1500)}
WARM, REPS = 5, 30
only = sys.argv[1:] or list(SIZES)

def stats(xs):
    xs = sorted(xs); p95 = xs[min(len(xs) - 1, int(round(0.95 * (len(xs) - 1))))]
    return {"median": round(statistics.median(xs), 1), "p95": round(p95, 1), "max": round(xs[-1], 1), "n": len(xs)}

async def timed(fn, reps=REPS, warm=WARM):
    out = []
    for i in range(warm + reps):
        t = time.perf_counter(); await fn(); dt = (time.perf_counter() - t) * 1000
        if i >= warm: out.append(dt)
    return stats(out)

async def admin_user():
    async with async_session() as s:
        if not (await s.execute(select(Role).where(Role.key == "admin"))).scalar_one_or_none():
            s.add(Role(key="admin", label="Admin", permissions={"*": True}, is_system=True, color="#757575"))
        u = (await s.execute(select(User).where(User.email == "bench@poc.example"))).scalar_one_or_none()
        if not u:
            u = User(email="bench@poc.example", display_name="Bench", password_hash=hash_password("Bench-Pass-1"), role="admin", is_active=True)
            s.add(u)
        await s.commit(); await s.refresh(u)
        return u

async def main():
    user = await admin_user()
    hdr = {"Authorization": f"Bearer {create_access_token(user.id, user.role)}"}
    results = {}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://bench") as c:
        for name in only:
            e, a, r = SIZES[name]
            ops = fx.scaled_ops(e, a, r)
            res = {"entities": e, "attributes_per_entity": a, "relationships": r, "ops": len(ops)}
            # Fresh model; scaled ids are deterministic, so remove any earlier copy first.
            async with async_session() as s:
                for m in (await s.execute(select(service.DataModel).where(service.DataModel.name == f"bench-{name}"))).scalars():
                    await s.delete(m)
                await s.commit()
            m = (await c.post("/api/v1/data-models", json={"name": f"bench-{name}"}, headers=hdr)).json()
            mid = m["id"]
            # Group ops so each chunk is structurally valid on its own (an
            # entity with its attributes and key; an FK attribute with its
            # relationship), then pack groups under the 5,000-op command cap.
            groups, cur = [], []
            for op in ops:
                if op["op"] == "entity.create" and cur:
                    groups.append(cur); cur = []
                if op["op"] == "attribute.create" and op["name"].endswith(tuple(f"_id_{k}" for k in range(r))) and cur and cur[0]["op"] != "attribute.create" and cur[0]["op"] != "entity.create":
                    pass
                cur.append(op)
                if op["op"] == "relationship.create":
                    groups.append(cur); cur = []
            if cur: groups.append(cur)
            chunks, chunk = [], []
            for g in groups:
                if len(chunk) + len(g) > 5000:
                    chunks.append(chunk); chunk = []
                chunk += g
            if chunk: chunks.append(chunk)
            rev, total_ms, req_bytes, resp_bytes = 0, 0.0, 0, 0
            for ch in chunks:
                body = json.dumps({"expected_revision": rev, "idempotency_key": f"seed-{uuid.uuid4().hex}", "ops": ch})
                t = time.perf_counter()
                resp = await c.post(f"/api/v1/data-models/{mid}/commands", content=body, headers={**hdr, "content-type": "application/json"})
                total_ms += (time.perf_counter() - t) * 1000
                assert resp.status_code == 200, resp.text[:500]
                rev = resp.json()["revision"]; req_bytes += len(body); resp_bytes += len(resp.content)
            res["seed_commands"] = len(chunks)
            res["seed_command_ms"] = round(total_ms, 1)
            res["seed_request_bytes"] = req_bytes
            res["seed_response_bytes"] = resp_bytes

            async with async_session() as s:
                model = await service.get_model(s, uuid.UUID(mid))
                state = await store.load_state(s, model.id, model.kind)
                res["attributes_total"] = len(state.attributes)
                async def load():
                    async with async_session() as s2:
                        await store.load_state(s2, model.id, model.kind)
                res["service_load_full_state"] = await timed(load)
            def v_struct(): sm.validate(state)
            def v_full(): sm.validate(state, for_publish=True)
            def canon(): sm.semantic_hash(state)
            for label, fn in (("validate_structural_pure", v_struct), ("validate_publish_pure", v_full), ("semantic_hash_pure", canon)):
                async def run(fn=fn): fn()
                res[label] = await timed(run)

            ent_ids = sorted(state.entities)
            attr_ids = [x.id for x in state.attributes.values() if x.name.startswith("attribute_")]
            rnd = random.Random(7)
            async def edit():
                nonlocal rev
                aid = rnd.choice(attr_ids)
                payload = {"expected_revision": rev, "idempotency_key": uuid.uuid4().hex,
                           "ops": [{"op": "attribute.update", "id": aid, "definition": f"d{rnd.random()}"}]}
                rr = await c.post(f"/api/v1/data-models/{mid}/commands", json=payload, headers=hdr)
                assert rr.status_code == 200, rr.text[:300]
                rev = rr.json()["revision"]
                res["edit_request_bytes"] = len(json.dumps(payload)); res["edit_response_bytes"] = len(rr.content)
            res["http_single_field_command"] = await timed(edit)

            # Bounded view: first 100 entities (or all).
            view = m_view = (await c.get(f"/api/v1/data-models/{mid}", headers=hdr)).json()["views"][0]
            layout = fx.grid_layout(ent_ids[:100])
            pv = await c.patch(f"/api/v1/data-models/{mid}/views/{view['id']}", json={"expected_view_revision": 0, "elements": layout}, headers=hdr)
            assert pv.status_code == 200
            async def view_content():
                rr = await c.get(f"/api/v1/data-models/{mid}/content", params={"view_id": view["id"]}, headers=hdr)
                assert rr.status_code == 200
                res["view_content_bytes"] = len(rr.content); res["view_entities_returned"] = len(rr.json()["entities"])
            res["http_view_content_100"] = await timed(view_content)
            async def full_content():
                rr = await c.get(f"/api/v1/data-models/{mid}/content", headers=hdr)
                res["full_content_bytes"] = len(rr.content)
            res["http_full_content"] = await timed(full_content)
            terms = ["attribute_1", "Entity00", "id_", "attribute_2", "Entity05", "fk", "attribute_0", "zzz"]
            async def search():
                rr = await c.get(f"/api/v1/data-models/{mid}/search", params={"q": rnd.choice(terms), "limit": 50}, headers=hdr)
                assert rr.status_code == 200
            res["http_search"] = await timed(search)
            async def validate():
                rr = await c.post(f"/api/v1/data-models/{mid}/validate", headers=hdr)
                assert rr.status_code == 200
            res["http_full_validation"] = await timed(validate)
            async def export():
                rr = await c.get(f"/api/v1/data-models/{mid}/export", headers=hdr)
                assert rr.status_code == 200
                res["export_bytes"] = len(rr.content)
            res["http_export"] = await timed(export, reps=10, warm=2)
            results[name] = res
            print(name, json.dumps(res), flush=True)
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results", "backend_bench.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    prev = json.load(open(out)) if os.path.exists(out) else {}
    prev.update(results); json.dump(prev, open(out, "w"), indent=2)

asyncio.run(main())
