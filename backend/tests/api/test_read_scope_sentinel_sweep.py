"""Behavioural guard: no GET endpoint hands a restricted reader a hidden card.

A card of a type the reader's role may not View is seeded with a unique
sentinel name and wired into everything that can reference a card — a
relation, an ADR, a risk, a diagram link, a todo, a favourite, a comment, a
shared OData bookmark and the event log — and, for the security remediation
track (SEC-1, findings S-01..S-22), into every governance record and report
input: an ARB review, a standard exception, rationalization decisions, an
improvement opportunity, an EA requirement, an ADM workspace and card
artefact, a roadmap (its timeline and a milestone), a scenario change, a NORA
segment, a reference-model mapping, and the impact / strategy-map /
traceability / freshness reports around it. Then every GET route under
``/api/v1`` is called as a role holding every non-admin permission, and the
sentinel's name and id must appear in no response body.

The static scan (``tests/services/test_card_read_scope_guard.py``) proves a
module considered the read scope; this proves the queries inside it apply it.
A route whose path parameter this file cannot fill must be listed in
``UNMAPPED_PARAMS`` or skipped with a reason, so a new route forces a decision.
The sentinel is also MENTIONED in the decision's text, in a SoAW section and
in a comment in the discussion of each (``EXTRA_CALLS`` adds the list calls
whose optional query parameters add text fields), so a serialiser that
forgets to resolve mentions leaks it.

Two controls keep the sweep honest: as admin the sentinel must show up on a
good number of routes (so an empty sweep cannot pass vacuously), and a second
card of the hidden type held through a stakeholder role must still be listed
for the restricted reader.
"""

from __future__ import annotations

import re
import uuid
from datetime import date

import pytest
from sqlalchemy import select

from app.core.permissions import ALL_APP_PERMISSION_KEYS
from app.models.card_type import CardType
from app.models.custom_locale import CustomLocale
from app.models.data_collection import CollectionAssignment, CollectionRound
from app.models.rationalization import AssessmentDecision, RationalizationHistory
from app.models.reference_model import (
    ReferenceModel,
    ReferenceModelItem,
    ReferenceModelMapping,
)
from app.models.turbolens import (
    TurboLensAnalysisRun,
    TurboLensAssessment,
    TurboLensDuplicateCluster,
    TurboLensVendorAnalysis,
)
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card_type,
    create_relation_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

SENTINEL = "ZZSENTINELHIDDEN4711"
HELD = "ZZHELDVISIBLE9876"

# Path parameters the sweep does not fill, with the reason. Routes carrying
# one are not called.
UNMAPPED_PARAMS = {
    "asset_path": "extension asset bytes",
    "attachment_id": "no attachment seeded (the list route is covered)",
    "batch_id": "mutation ledger is admin audit data",
    "calc_id": "admin",
    "code": "viewpoint definitions are metamodel configuration",
    "conn_id": "ServiceNow admin",
    "gap_id": "GovOrg only: hidden cards in tests/api/govorg/test_capability_assessments.py",
    "initiative_id": "PPM — no Initiative seeded",
    "install_id": "extension admin",
    "mapping_id": "ServiceNow admin",
    "migration_id": "migration admin",
    "pack_id": "NEA evidence packs are generated documents — none seeded",
    "portal_id": "portal admin",
    "process_id": "BPM — no process seeded",
    "product": "endoflife.date proxy (network)",
    "report_id": "saved reports — none seeded",
    "role_key": "metamodel config",
    "slug": "public publications are out of scope by design",
    "survey_id": "surveys are addressed by an admin — out of scope",
    "table": "ServiceNow admin",
    "table_id": "OpenMetadata table: the route reads the catalog over the network, no card",
    "task_id": "none seeded",
    "template_key": "static templates",
    "transfer_id": "workspace transfer admin",
    "user_id": "user directory",
    "version": "extension assets",
    "version_id": "BPM — no process seeded",
}

# Routes never called: they stream, reach the network, or are heavy admin jobs.
SKIP_PREFIXES = (
    "/api/v1/events/stream",
    "/api/v1/eol/products",
    "/api/v1/admin/extensions",
    "/api/v1/extensions",
    "/api/v1/capability-catalogue",
    "/api/v1/process-catalogue",
    "/api/v1/value-stream-catalogue",
    "/api/v1/principles-catalogue",
    "/api/v1/admin/workspace",
    "/api/v1/migration/export",
    "/api/v1/web-portals/public",
    "/api/v1/diagrams/public",
    "/api/v1/ext-assets",
)


def _get_paths(app) -> list[tuple[str, list[dict]]]:
    spec = app.openapi()
    out = []
    for path, ops in spec["paths"].items():
        if "get" in ops:
            out.append((path, ops["get"].get("parameters", [])))
    return out


async def _latest_version(client, headers, kind: str, doc_id: str) -> str:
    """The id of the newest timeline row of a document (a ``save``)."""
    resp = await client.get(f"/api/v1/{kind}/{doc_id}/history", headers=headers)
    assert resp.status_code == 200, resp.text
    newest = resp.json()["entries"][0]
    assert newest["kind"] == "save", newest
    return newest["id"]


@pytest.fixture
async def world(db, client):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    restricted_perms = {k: True for k in ALL_APP_PERMISSION_KEYS if not k.startswith("admin.")}
    await create_role(db, key="restricted", label="Restricted", permissions=restricted_perms)
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="Secret", label="Secret")
    await create_relation_type(
        db,
        key="relAppToSecret",
        label="uses",
        source_type_key="Application",
        target_type_key="Secret",
    )
    await create_stakeholder_role_def(
        db, card_type_key="Secret", key="responsible", permissions={"card.view": True}
    )
    admin = await create_user(db, email="admin@sweep.test", role="admin")
    reader = await create_user(db, email="reader@sweep.test", role="restricted")
    ah = auth_headers(admin)

    async def post(path, json):
        resp = await client.post(path, json=json, headers=ah)
        assert resp.status_code in (200, 201), (path, resp.status_code, resp.text)
        return resp.json()

    anchor = await post(
        "/api/v1/cards",
        {"type": "Application", "name": "Anchor App", "lifecycle": {"active": "2024-01-01"}},
    )
    # A lifecycle date puts the sentinel on roadmap timelines too.
    sentinel = await post(
        "/api/v1/cards",
        {"type": "Secret", "name": SENTINEL, "lifecycle": {"active": "2024-01-01"}},
    )
    held = await post("/api/v1/cards", {"type": "Secret", "name": HELD})
    await post(
        "/api/v1/relations",
        {"type": "relAppToSecret", "source_id": anchor["id"], "target_id": sentinel["id"]},
    )
    await post(
        "/api/v1/relations",
        {"type": "relAppToSecret", "source_id": anchor["id"], "target_id": held["id"]},
    )
    await post(
        f"/api/v1/cards/{held['id']}/stakeholders",
        {"user_id": str(reader.id), "role": "responsible"},
    )
    # A mention of the sentinel in the decision's text and in a SoAW section:
    # each reader gets it resolved for them, a restricted one as a bare token.
    mention = f'<span data-type="mention" data-kind="card" data-id="{sentinel["id"]}"></span>'
    adr = await post(
        "/api/v1/adr",
        {
            "title": "Decision",
            "linked_card_ids": [anchor["id"], sentinel["id"]],
            "context": f"<p>Because of {mention}</p>",
            "decision": f"<p>Retire {mention} and keep it in mind.</p>",
        },
    )
    soaw = await post(
        "/api/v1/soaw",
        {"name": "Plan", "sections": {"1.1": {"content": f"<p>Scope: {mention}</p>"}}},
    )
    # A picture in decision text: its route is swept like any other GET.
    resp = await client.post(
        "/api/v1/document-images/adr",
        files={"file": ("p.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 16, "image/png")},
        headers=ah,
    )
    assert resp.status_code == 201, resp.text
    image = resp.json()
    # One saved version of each holds the mention too: the version GET resolves
    # it per reader (the restricted reader may view versions: it holds
    # ``adr.manage`` / ``soaw.manage``).
    resp = await client.patch(f"/api/v1/adr/{adr['id']}", json={"title": "Decision v2"}, headers=ah)
    assert resp.status_code == 200, resp.text
    resp = await client.patch(f"/api/v1/soaw/{soaw['id']}", json={"name": "Plan v2"}, headers=ah)
    assert resp.status_code == 200, resp.text
    adr_version = await _latest_version(client, ah, "adr", adr["id"])
    soaw_version = await _latest_version(client, ah, "soaw", soaw["id"])
    # The discussion of each mentions it too: the comments GET resolves it per reader.
    comment = await post(f"/api/v1/adr/{adr['id']}/comments", {"body": f"<p>{mention}</p>"})
    await post(f"/api/v1/soaw/{soaw['id']}/comments", {"body": f"<p>On {mention}</p>"})
    risk = await post(
        "/api/v1/risks", {"title": "Risk", "card_ids": [anchor["id"], sentinel["id"]]}
    )
    diagram = await post(
        "/api/v1/diagrams", {"name": "Diagram", "card_ids": [anchor["id"], sentinel["id"]]}
    )
    bookmark = await post(
        "/api/v1/bookmarks",
        {"name": "All", "visibility": "public", "odata_enabled": True, "filters": {}},
    )
    await post(
        f"/api/v1/cards/{sentinel['id']}/todos",
        {"description": "Look at it", "assigned_to": str(reader.id)},
    )
    await post(f"/api/v1/cards/{sentinel['id']}/comments", {"content": "note"})
    # Starred before the deny exists: a favourite outlives a later deny.
    resp = await client.post(f"/api/v1/favorites/{sentinel['id']}", headers=auth_headers(reader))
    assert resp.status_code in (200, 201), resp.text

    # ── Governance records and report inputs (SEC-1) ─────────────────────
    # Free-text titles never carry the sentinel: free text is out of scope by
    # design, the references are what must not leak.
    review = await post("/api/v1/arb", {"title": "Review", "subject_card_id": sentinel["id"]})
    standard = await post("/api/v1/tech-standards", {"name": "Std"})
    hidden_exception = await post(
        f"/api/v1/tech-standards/{standard['id']}/exceptions",
        {"card_id": sentinel["id"], "justification": "waiver"},
    )
    await post(
        f"/api/v1/tech-standards/{standard['id']}/exceptions",
        {"card_id": anchor["id"], "initiative_id": sentinel["id"], "justification": "waiver"},
    )
    assessment = await post(
        "/api/v1/rationalization/assessments", {"name": "Rationalization", "status": "active"}
    )
    # Written to the tables: the route takes applications only, and the sentinel
    # is of a type of its own.
    aid = uuid.UUID(assessment["id"])
    for card, successor in ((sentinel, None), (anchor, sentinel)):
        db.add(
            AssessmentDecision(
                assessment_id=aid,
                card_id=uuid.UUID(card["id"]),
                time_decision="migrate",
                successor_id=uuid.UUID(successor["id"]) if successor else None,
            )
        )
        db.add(
            RationalizationHistory(
                assessment_id=aid, card_id=uuid.UUID(card["id"]), action="decision_added"
            )
        )
    await db.commit()
    opportunity = await post(
        "/api/v1/improvement-opportunities",
        {
            "title": "Opportunity",
            "card_ids": [anchor["id"], sentinel["id"]],
            "journey_card_id": sentinel["id"],
        },
    )
    # A benefit names the cards it affects: the sentinel is one of them.
    benefit = await post(
        "/api/v1/benefits",
        {
            "title": "Benefit",
            "benefit_type": "non_financial",
            "measurement": "qualitative",
            "decision_kind": "opportunity",
            "decision_id": opportunity["id"],
            "affected": [anchor["id"], sentinel["id"]],
        },
    )
    requirement = await post(
        "/api/v1/ea-requirements",
        {"title": "Requirement", "card_ids": [anchor["id"], sentinel["id"]]},
    )
    # Its journey (fix plan Part 12) names the delivering initiative: the
    # hidden sentinel, so the journey must withhold it.
    resp = await client.patch(
        f"/api/v1/ea-requirements/{requirement['id']}",
        json={"initiative_id": sentinel["id"]},
        headers=auth_headers(admin),
    )
    assert resp.status_code == 200, resp.text
    workspace = await post(
        "/api/v1/adm/workspaces", {"name": "Workspace", "initiative_id": sentinel["id"]}
    )
    phase_id = workspace["phases"][0]["id"]
    await post(
        f"/api/v1/adm/phases/{phase_id}/artefacts",
        {"kind": "card", "ref_id": sentinel["id"], "title": "Artefact"},
    )
    roadmap = await post(
        "/api/v1/roadmaps",
        {"name": "Roadmap", "config": {"type": "Secret", "group_by": "Application"}},
    )
    await post(
        f"/api/v1/roadmaps/{roadmap['id']}/milestones",
        {"label": "M1", "target_date": "2027-01-01", "initiative_id": sentinel["id"]},
    )
    scenario = await post("/api/v1/scenarios", {"name": "Scenario"})
    await post(
        f"/api/v1/scenarios/{scenario['id']}/changes",
        {"op": "retire", "target_card_id": sentinel["id"]},
    )
    segment = await post(
        "/api/v1/nora-segments",
        {"name": "Segment", "root_card_id": sentinel["id"], "include_related": True},
    )
    plateau = await post("/api/v1/nora-plateaus", {"name": "Plateau", "target_date": "2027-01-01"})
    rm = ReferenceModel(domain="applications", name="ARM", status="published")
    db.add(rm)
    await db.flush()
    rm_item = ReferenceModelItem(model_id=rm.id, code="A1", name="Item")
    db.add(rm_item)
    await db.flush()
    db.add(
        ReferenceModelMapping(model_id=rm.id, item_id=rm_item.id, card_id=uuid.UUID(sentinel["id"]))
    )

    # A vendor analysis row is written by a background job, never by a route:
    # seed it directly so `/turbolens/vendors` carries the sentinel's name.
    db.add(
        TurboLensVendorAnalysis(
            vendor_name="Vendor X", category="ERP", app_count=1, app_list=[SENTINEL]
        )
    )

    # An assessment is the Architecture AI's own text over the whole landscape:
    # it names cards in its title, its requirement and all through its session.
    ai_assessment = TurboLensAssessment(
        title=f"Replace {SENTINEL}",
        requirement=f"Move off {SENTINEL}",
        session_data={"cards": [{"id": sentinel["id"], "name": SENTINEL}]},
    )
    db.add(ai_assessment)
    # Its run keeps the same mapping, and a cluster the model's comparison of
    # its members, the hidden one included.
    run = TurboLensAnalysisRun(
        analysis_type="architect",
        status="completed",
        results={"proposedCards": [{"existingCardId": sentinel["id"], "name": SENTINEL}]},
    )
    db.add(run)
    db.add(
        TurboLensDuplicateCluster(
            cluster_name="Overlap",
            card_type="Secret",
            card_ids=[anchor["id"], held["id"], sentinel["id"]],
            card_names=["Anchor App", HELD, SENTINEL],
            evidence=f"{SENTINEL} does the same",
            recommendation=f"Retire {SENTINEL}",
        )
    )
    await db.flush()

    # A custom language, so the ``/custom-locales/{code}/…`` reads are swept.
    db.add(CustomLocale(code="nl", name="Nederlands", english_name="Dutch", enabled=True))

    # A data model (Data Model Designer POC) whose trace and published
    # baseline both name the sentinel, so its content, search, export and
    # revision reads are swept with the hidden card inside them.
    dm = await post("/api/v1/data-models", {"name": "Sweep model"})
    dm_entity, dm_attr = str(uuid.uuid4()), str(uuid.uuid4())
    await post(
        f"/api/v1/data-models/{dm['id']}/commands",
        {
            "expected_revision": 0,
            "idempotency_key": "sweep-seed-0001",
            "ops": [
                {"op": "entity.create", "id": dm_entity, "name": "Sweep entity"},
                {
                    "op": "attribute.create",
                    "id": dm_attr,
                    "entity_id": dm_entity,
                    "name": "id",
                    "logical_type": "identifier",
                    "nullable": False,
                },
                {
                    "op": "key.set",
                    "entity_id": dm_entity,
                    "kind": "primary",
                    "name": "pk",
                    "members": [dm_attr],
                },
                {
                    "op": "trace.create",
                    "entity_id": dm_entity,
                    "card_id": sentinel["id"],
                    "mapping_kind": "realizes_concept",
                },
            ],
        },
    )
    await post(f"/api/v1/data-models/{dm['id']}/publish", {})

    ct = (await db.execute(select(CardType).where(CardType.key == "Secret"))).scalar_one()
    # GovOrg only: these routes answer 404 here. The scope itself is tested in
    # tests/api/govorg/test_data_collection.py.
    asked = CollectionRound(name="Round", due_date=date(2027, 1, 1))
    db.add(asked)
    await db.flush()
    collected = CollectionAssignment(
        round_id=asked.id,
        unit_card_id=uuid.UUID(sentinel["id"]),
        type_keys=["Application"],
        content="current",
        status="draft",
    )
    db.add(collected)
    await db.flush()

    ct.role_permissions = {"restricted": {"inventory.view": False}}
    await db.commit()
    PermissionService.invalidate_type_permission_cache()

    return {
        "admin": admin,
        "reader": reader,
        "ids": {
            "card_id": anchor["id"],
            "adr_id": adr["id"],
            "soaw_id": soaw["id"],
            "comment_id": comment["id"],
            # The decision's version; the SoAW's is reached through EXTRA_CALLS.
            "entry_id": adr_version,
            "soaw_entry_id": soaw_version,
            "risk_id": risk["id"],
            "diagram_id": diagram["id"],
            "bm_id": bookmark["id"],
            # Two features name their path parameter alike (PATH_IDS).
            "turbolens_assessment_id": str(ai_assessment.id),
            "run_id": str(run.id),
            "key": "Application",
            "type_key": "Application",
            "review_id": review["id"],
            # /adr|arb/{decision_id}/implementation (D-41): the review of the
            # hidden sentinel, so the ARB route must answer 404.
            "decision_id": review["id"],
            # /kpis/metrics/{metric_key}/history (D-19): landscape-wide history.
            "metric_key": "TR-03",
            # /reports/govorg/views/{view}: one of the structure views.
            "view": "hosting",
            # /reports/govorg/project-alignment/{project_id}: the hidden card, so
            # the answer must be 404.
            "project_id": sentinel["id"],
            # /tech-standards/exceptions/{exception_id}/transitions (D-35): the
            # exception about the hidden sentinel, so it must answer 404.
            "exception_id": hidden_exception["id"],
            "standard_id": standard["id"],
            "assessment_id": assessment["id"],
            "workspace_id": workspace["id"],
            "phase_id": phase_id,
            "roadmap_id": roadmap["id"],
            "scenario_id": scenario["id"],
            "segment_id": segment["id"],
            "plateau_id": plateau["id"],
            "benefit_id": benefit["id"],
            "requirement_id": requirement["id"],
            "model_id": str(rm.id),
            "data_model_id": dm["id"],
            "entity_id": dm_entity,
            "number": 1,
            "item_id": str(rm_item.id),
            "kind": "adr",
            "image_id": image["id"],
            "code": "nl",
            "round_id": str(asked.id),
            "assignment_id": str(collected.id),
        },
        "sentinel_id": sentinel["id"],
        "held_id": held["id"],
    }


# GET calls the route walk cannot make on its own: an optional query
# parameter that adds payload fields (the spreadsheet export's text), and the
# SoAW's saved version (``entry_id`` is the decision's). ``{name}`` is filled
# from the world's ids.
EXTRA_CALLS: tuple[tuple[str, dict[str, str]], ...] = (
    ("/api/v1/adr", {"include_content": "true"}),
    ("/api/v1/soaw", {"include_earlier": "true"}),
    ("/api/v1/soaw/{soaw_id}/history/{soaw_entry_id}", {}),
)

QUERY_FILL = {
    "types": "Application,Secret",
    "type": "Application",
    "relation_type": "relAppToSecret",
}


# [FORK] Path parameters that another feature names alike: prefix → the key of
# ``ids`` that fills them there.
PATH_IDS = {"/api/v1/turbolens/": {"assessment_id": "turbolens_assessment_id"}}


async def _sweep(app, client, db, user, ids) -> tuple[dict[str, str], list[str]]:
    """GET every mappable route; return {path: body} and the errors met."""
    bodies: dict[str, str] = {}
    errors: list[str] = []
    headers = auth_headers(user)
    for path, params in _get_paths(app):
        if path.startswith(SKIP_PREFIXES):
            continue
        names = re.findall(r"\{(\w+)\}", path)
        unknown = [n for n in names if n not in ids]
        if unknown:
            assert all(n in UNMAPPED_PARAMS for n in unknown), (
                f"{path}: map {unknown} in the sweep or list them in UNMAPPED_PARAMS"
            )
            continue
        url = path
        own = next((m for p, m in PATH_IDS.items() if path.startswith(p)), {})
        for n in names:
            url = url.replace("{" + n + "}", str(ids[own.get(n, n)]))
        # Required query parameters come from QUERY_FILL, or from the seeded
        # ids — so `GET /reports/impact?card_id=` is centred on the anchor card,
        # whose neighbour is the sentinel.
        query = {
            p["name"]: QUERY_FILL.get(p["name"], ids.get(p["name"]))
            for p in params
            if p["in"] == "query"
            and p.get("required")
            and (p["name"] in QUERY_FILL or p["name"] in ids)
        }
        try:
            resp = await client.get(url, params=query, headers=headers)
        except Exception as exc:  # noqa: BLE001 — a crash is reported, not a leak
            errors.append(f"{path}: {type(exc).__name__}: {exc}")
            await db.rollback()
            continue
        bodies[path] = resp.text
    for path, query in EXTRA_CALLS:
        resp = await client.get(path.format(**ids), params=query, headers=headers)
        assert resp.status_code == 200, (path, resp.text)
        bodies[f"{path}?{'&'.join(f'{k}={v}' for k, v in query.items())}"] = resp.text
    return bodies, errors


async def test_no_get_route_leaks_a_hidden_card(app, client, db, world):
    bodies, errors = await _sweep(app, client, db, world["reader"], world["ids"])
    leaks = sorted(
        path for path, body in bodies.items() if SENTINEL in body or world["sentinel_id"] in body
    )
    assert not leaks, f"Hidden card leaked by: {leaks}"
    assert not errors, errors

    # Control 1: a card of the hidden type held through a stakeholder role
    # granting card.view is still visible to the same reader.
    listing = await client.get(
        "/api/v1/cards", params={"type": "Secret"}, headers=auth_headers(world["reader"])
    )
    names = [c["name"] for c in listing.json()["items"]]
    assert names == [HELD]


async def test_the_sweep_is_not_vacuous(app, client, db, world):
    """As admin the sentinel shows up widely, so a clean restricted sweep means something."""
    bodies, _ = await _sweep(app, client, db, world["admin"], world["ids"])
    seen = [path for path, body in bodies.items() if SENTINEL in body]
    assert len(seen) >= 20, seen
    assert "/api/v1/turbolens/assessments" in seen
    assert "/api/v1/turbolens/assessments/{assessment_id}" in seen
    assert "/api/v1/turbolens/analysis-runs" in seen
    assert "/api/v1/turbolens/analysis-runs/{run_id}" in seen
    assert "/api/v1/turbolens/duplicates" in seen


async def test_a_saved_version_reads_the_mention_restricted(client, world):
    """The restricted reader may view versions, and sees the hidden card as a
    restricted chip in each one — no id, no name."""
    ids = world["ids"]
    headers = auth_headers(world["reader"])
    for path in (
        f"/api/v1/adr/{ids['adr_id']}/history/{ids['entry_id']}",
        f"/api/v1/soaw/{ids['soaw_id']}/history/{ids['soaw_entry_id']}",
    ):
        resp = await client.get(path, headers=headers)
        assert resp.status_code == 200, resp.text
        assert 'data-kind="card" data-restricted="true" data-token="' in str(resp.json()["content"])
        assert SENTINEL not in resp.text and world["sentinel_id"] not in resp.text
    admin = await client.get(
        f"/api/v1/adr/{ids['adr_id']}/history/{ids['entry_id']}",
        headers=auth_headers(world["admin"]),
    )
    assert f"@{SENTINEL}" in admin.json()["content"]["decision"]
