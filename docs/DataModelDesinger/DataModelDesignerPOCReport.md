# Data Model Designer POC — evidence report

**Status:** stopped at the **POC evidence review gate** (2026-12-12). Nothing is merged, pushed, deployed or migrated outside the isolated environment. Production implementation, production migrations, merging, pushing and deployment each need separate approval.

## 1. Branch, commits and environment

| Item | Value |
|---|---|
| Branch | `DataModel`, a worktree at `.claude/worktrees/DataModel`, cut from `main` @ `0f446482a` (VERSION 2.63.0) |
| Commits (local only, not pushed) | `c34d7d98b` semantic domain, API, migration, tests · `60c972afb` React Flow ERD workspace · this report |
| Database | Separate PostgreSQL 18.4 cluster started from the installed binaries (no Docker), data dir `F:\Dev\turbo-ea-datamodel-poc\pgdata`, **port 55432**, listening on 127.0.0.1 only. Databases `turboea_poc`, `turboea_poc_test`, `turboea_poc_import`. Synthetic data only. |
| Running application | Not touched: PostgreSQL on 5432, uvicorn on :8000, Vite on :5173 and the `upstream-local-*` / `openmetadata_mysql` containers were never connected to, migrated or reconfigured. |
| Machine | Intel Core i7-8700 (6 cores / 12 threads, 3.2 GHz), 63.8 GB RAM, Windows 11 Pro; Python 3.13.7, FastAPI 0.138.1, SQLAlchemy 2.0.51, asyncpg 0.31.0; Node 22.20.0, `@xyflow/react` 12.10.1 |
| New dependencies | **None.** React Flow (`@xyflow/react`, MIT) was already in the lockfile. Nothing needed license or SBOM review. |

Housekeeping you should know about:
- The worktree's `frontend/node_modules` is a junction to the main checkout's existing `node_modules` (gitignored). This was done to run `tsc`/`eslint` without installing anything.
- One mistaken `npx tsc` call made npm download the deprecated stub package `tsc@2.0.4` into the **npx cache** (not the project). It only printed its "not the tsc you are looking for" notice. Nothing in the repository or lockfile changed. You can clear it with `npm cache clean --force` if you want.
- The isolated cluster is **still running**. Stop it with `pg_ctl -D F:/Dev/turbo-ea-datamodel-poc/pgdata stop`.

## 2. Findings revalidated from the evaluation

All still hold on `main` @ `0f446482a`:
- Upstream is unchanged since the evaluation. The remote tip is `624b9d0a2` and the local `upstream/main` is `14f22faa5`. Only `ls-remote` was used; nothing was fetched or merged.
- Migrations head is `1189` and no data-model routes existed before the POC.
- `Diagram` has no revision or concurrency token. LDV nodes are a fixed 200×80. React Flow 12.10.1 is installed.
- **DrawIO in development:** `vite.config.ts` proxies only `/api`, `frontend/public` has no `drawio/`, and the editor and viewer load `/drawio/index.html`. The Dockerfile clones `jgraph/drawio` v32.7.10 into the nginx image only. So in dev the iframe falls back to the SPA's own index and shows a nested Turbo EA.
- A fresh database cannot be built with `alembic upgrade head` because the `subscriptions` table is missing. This was already the case before the POC: fresh installs use `create_all` and then stamp head. The POC migration check accounts for it (§4).

## 3. What was built (Option C — dedicated semantic domain + React Flow adapter)

**Semantic domain** (`backend/app/services/data_model/`):
- **IDs and ordering.** Records use stable UUIDs. Attribute order is part of the semantics.
- **Keys and relationships.** Primary and alternate keys hold ordered members. Each relationship has min/max at both ends (parents per child, children per parent), an `identifying` flag and an ordered composite FK mapping to a named referenced key.
- **Commands.** A pure command layer (`apply_ops`) applies create/put/update/delete/move/reorder for entities, attributes, keys, relationships and traces.
- **Validation.** One validator returns structural, publish and advisory findings, each with a stable code.
- **Hashing.** The canonical form is hashed with SHA-256. Trace card ids are left out of the hash because they are local to an instance.
- **Undo and copy.** Inverse operations are derived from a diff. A copy plan remaps every id, including internal FKs.

**Persistence** (migration `1190`, 11 tables):
- Composite `(model_id, id)` foreign keys stop a key member or FK pair from pointing into another model.
- Every child table cascades from `data_models`.
- Published revisions are immutable snapshots. ORM listeners refuse to update or delete them.
- An idempotency table stores each command key with a hash of its request.

**Command API** (`/api/v1/data-models`):
- Each command carries an `expected_revision` and an idempotency key. It runs under `SELECT … FOR UPDATE` and is atomic: a failed command writes nothing.
- The response includes the server-built inverse ops.
- Views store layout only (x, y, collapsed). They have their own `view_revision` and are edited through a separate endpoint.
- Permissions are the new `data_models.view/edit/publish/export/import` keys.
- Traces apply `CardReadScope` in module mode. A hidden card returns 404 and its trace is omitted.
- Export writes an `access.export.data_model` audit entry.
- Import verifies the format, version and hash, remaps cards, reports unresolved ones and refuses id collisions.

**Frontend** (`frontend/src/features/data-models/`):
- **Adapter.** `erdProjection.ts` turns semantics + view into nodes and edges. Handles are keyed by **attribute id**, so a row's position never decides which attribute an endpoint means. Unplaced far ends appear as stub nodes. Collapsed rows route to a summary handle.
- **Edges and nodes.** `CrowsFootEdge.tsx` draws the four end markers, a dashed line when non-identifying, and an accessible verbal description. `EntityNode.tsx` shows PK/FK/AK badges (FK is derived from the mapping), a collapse toggle and per-row handles.
- **Workspace.** It has an entity rail with server search, an attribute grid with a PK editor, and a keyboard-operable relationship sheet with ordered mapping and cardinality at both ends. Dragging between rows only pre-fills that sheet.
- **Behaviour.** Undo and redo replay the server's inverse ops. A revision or view conflict reloads the model and clears history. Dragging a node writes layout only.
- **Other.** The canvas is pinned `dir="ltr"` while names use `dir="auto"`. Strings are in EN and AR. Routes are gated in `ROUTE_PERMISSIONS`.

## 4. Test results

The user asked midway through the POC to postpone tests ("no tests, later we do that"). Results below are **from before that instruction**. Everything written after it is listed as **not verified**.

| Suite (isolated DB `turboea_poc_test`) | Result |
|---|---|
| `tests/services/test_data_model_semantic.py` — 42 tests, including a 300-case random undo/redo property test, hash order-independence, copy remap and every validation code | **42 passed** |
| `tests/api/test_data_models.py` — 14 integration tests (list below the table) | **14 passed** |
| Guards: api_conventions, route_auth, permission_keys, card_read_scope, no_raw_sql, core/test_permissions, alembic_timestamp_defaults, workspace_io_id_bearing_columns, db_session_holding, publish_before_commit, audit_log_guard, read_scope_sentinel_sweep (data model seeded with a trace to the sentinel and published) | **562 passed, 0 failed, 0 skipped** (POC tests included) |
| Migration `1190` | upgrade → downgrade → upgrade on the isolated DB; `compare_metadata` reports **0 differences** between the models and the migration |
| Frontend | `tsc -b` **clean**; ESLint 0 errors, 3 `react-refresh/only-export-components` warnings. **No Vitest or browser tests.** |

The 14 integration tests cover:
- save and reload with an identical hash
- a failed command writing nothing
- a stale revision and idempotent replay or reuse
- two real concurrent writers on separate connections (one wins, the other gets a 409)
- the database refusing a key member from another model
- undo restoring the previous state
- copy remap
- views being layout-only, with stale and foreign view patches refused and a grid edit showing in both views
- deleting an entity removing its view occurrences
- publishing being gated and the published revision staying immutable, ORM included
- the role matrix (viewer, member, BPM admin, outsider 403, anonymous 401)
- a hidden-card trace being invisible and unwritable, with an admin check that proves the test is not vacuous
- a trace leaving the EA repository untouched
- export and import into a fresh DB, with card remap, an unresolved-card report, a canary check, collision refusal, and tampered or malformed bundles rejected
- a collision on the same instance

**Not re-run after code changes (not verified):**
- `inverse_ops` was optimised to re-emit attribute order only for the entities a batch touches. This came after the 42 tests passed, so the property test has not been re-run against the current code.
- The API request schemas were renamed (`DataModelImportRequest` etc.) after the OpenAPI check showed `ImportRequest` colliding with an existing schema.
- None of the frontend has been exercised.

## 5. Measured performance (backend only)

Method: the in-process ASGI app talked to the real isolated DB. Each case had 5 warm-ups then 30 repetitions (export: 10). Values are median / p95 in ms. The fixture is from `fixtures.scaled_ops(entities, attrs, rels, seed=20261212)` and is deterministic. Seeding was chunked because one command is capped at 5,000 ops.

| Measure | Small 25×15/35 (410 attrs) | Medium 100×20/150 (2,150) | Large 500×25/750 (13,250) | Stress 1000×30/1500 (31,500) |
|---|---|---|---|---|
| Load full state (service) | 8.2 / 8.5 | 23.5 / 26.5 | 116 / 240 | 408 / 434 |
| Structural validation (pure) | 0.3 / 0.3 | 1.4 / 1.8 | 8.6 / 10.4 | 21 / 22.6 |
| Semantic hash (pure) | 2.4 / 2.6 | 12.2 / 13.3 | 81.5 / 85.2 | 198 / 213 |
| **Single-field command, HTTP** (request ≈200 B, response ≈420 B) | 19.1 / 19.9 | 51.7 / 57.1 | **579 / 720** (max 1,056) | **2,768 / 3,321** |
| View content, 100-entity view | 26.7 / 29.2 (106 KB) | 86.6 / 88.8 (526 KB) | 133 / 255 (270 entities incl. stubs, 778 KB) | 147 / 289 (317 entities, 898 KB) |
| Full content | 22.7 / 24.0 | 73.2 / 77.8 | 407 / 526 (3.1 MB) | 1,116 / 1,277 (7.2 MB) |
| Model-wide search | 7.7 / 9.3 | 8.6 / 19.0 | **12.4 / 14.4** | 19.4 / 23.1 |
| Full validation, HTTP | 14.9 / 15.9 | 33.9 / 35.6 | **152 / 279** | 488 / 590 |
| Export | 29.1 / 32.5 | 90.1 / 205.7 | 556 / 622 (3.0 MB) | 1,385 / 1,495 (7.0 MB) |

Against the proposed budgets (local, large bounded view):
- **Search under 500 ms p95:** met (14 ms).
- **Full validation under 2 s p95:** met (279 ms).
- **Single-field edit sends only the delta:** met (≈200 B request).
- **Semantic command round-trip under 500 ms p95: missed at Large** (720 ms) and far missed at Stress.

Diagnosis of the miss: most of each command's time, by code inspection and not a profile, was an O(entities × attributes) scan inside `inverse_ops`. That scan is now fixed but **not re-measured**. The remaining cost is loading the whole model for every command (116 ms at Large, 408 ms at Stress). Meeting the budget at Stress will need command-scoped loading, or a cached state checked against the revision. Validation and hashing are already well inside budget.

### 5.1 Command latency fix — revision-checked state cache (2026-12-12, second gate item 2)

The command path now keeps each model's last committed semantic state in a small per-process cache (`services/data_model/state_cache.py`, up to 4 models). A command starts from the cached state only when the key `(model id, created_at, revision)` matches the model row it just locked. Otherwise it loads from the database as before. An entry is filled only by SQLAlchemy's `after_commit`, and a rollback drops it. `created_at` separates a model from a later import that reuses its id. The command also stopped computing the same diff twice.

Profile before the fix (Stress, one single-field command): load 282 ms, validate 13, inverse 8, diff 7, apply under 1. The load was almost all of it.

Re-measured on a different machine from the table above: i7-1365U, 15.7 GB RAM, Windows 11, Python 3.13.7, PostgreSQL 18.7. Same method (5 warm-ups + 30 runs, median / p95 ms):

| Single-field command, HTTP | Large 500×25/750 | Stress 1000×30/1500 |
|---|---|---|
| Before the cache, with the `inverse_ops` fix | 143 / 266 | 415 / 462 |
| With the cache | **25 / 29** | **60 / 72** |

The budget (under 500 ms p95 at Large) is **met**, and Stress is met too. Limits:
- The first command after a restart, an eviction, or a commit from another process still pays the full load (Large ≈ 80–210 ms, Stress ≈ 320–470 ms). Warm-ups hide that one cold command.
- Read paths (content, validation, publish, export) still load from the database. They read without the row lock, so they would need their own revision check before using the cache.
- In production, any future writer to the semantic tables that bypasses `execute_commands` must call `state_cache.invalidate`. Workspace-transfer restore is the known one.

Correctness check (isolated DB, scratch script, not a committed test): after creates, attribute create, a rejected command (422), a stale-revision command (409), delete plus its undo, a rolled-back session and 40 chained edits, the cached state's semantic hash equalled a fresh database load every time, and a rolled-back revision was never cached. `test_data_model_semantic.py`: 42 passed. **Not run:** `tests/api/test_data_models.py` and the guard tests.

**Not measured (no browser runs were done):** cold/warm time to interactive, pointer p95, pan/zoom FPS, long tasks, heap over 10 open/close cycles, and auto-layout. The POC has no auto-layout; new entities are placed on a grid.

## 6. Hard acceptance criteria — status

| Scenario | Status | Evidence / gap |
|---|---|---|
| Attribute rendering (5/20/100 rows) | **Not verified** | Implemented; never rendered in a browser |
| Row endpoints keep attribute ids | Backend **pass**; renderer by construction | Ids are stable across rename, reorder and delete in tests. Handles are keyed by attribute id but this was not checked in a browser |
| Crow's Foot, both ends, self and parallel edges | Semantics **pass**; drawing **not verified** | `crowsfoot_marker` and verbal descriptions are unit-tested; the SVG markers have not been inspected |
| Keys and composite FKs | **Pass** | Ordered round-trip; arity, order, type and optionality checks; identifying ⇒ FK in the PK |
| Semantic independence | **Pass** (API) | A layout patch never changes the revision; a grid edit shows in both views; deleting an entity drops its occurrences |
| Editing: undo/redo, copy, cancel | **Pass** before the optimisation; **re-test needed** | 300-case property test; copy remaps internal FKs; dialog cancel sends nothing (by construction) |
| Persistence | **Pass** | Hash identical after reload; a failed command writes nothing |
| Concurrency | **Pass** | Real concurrent writers; explicit 409 with current and expected revision; idempotent retry; a reused key with a different body is refused |
| Publication | **Pass** | Snapshot plus hash; immutable at the ORM and API layers |
| Security | **Pass** | Role matrix; outsider 403; anonymous 401; hidden-card traces invisible and unwritable (404); audited export; sentinel sweep |
| Metamodel | **Pass** | No new card type; traces only reference existing cards and change none |
| Transfer | **Pass** for semantics, views and cards | Fresh-DB import with card remap and an unresolved-card report. The creator travels as an email; user remap was not asserted separately |
| Accessibility / RTL | **Not verified** | Keyboard paths exist (grid, relationship sheet, verbal relationship list) and the canvas is pinned LTR with `dir="auto"` names. No keyboard or Arabic browser run was done |

No hard invariant **failed**. Four are open because they need browser evidence.

## 7. Not done (scope recorded but not reached)

- **DrawIO.** The isolated DrawIO repair (fetching the pinned v32.7.10 into the POC environment) and the DrawIO comparator spike (option A and the "canvas-only DrawIO" hybrid) were not done.
- **Option D (ERD Editor).** Not evaluated, because it needs dependency approval and a license/security review first.
- **Regression checks.** The existing frontend notation, DrawIO and E2E checks (`diagram-archimate.spec.ts` and the others) were not run.
- **Production gaps found** that a production implementation would need:
  - registering the new tables with `workspace_io` transfer
  - audit or card events for semantic commands (only export is audited)
  - per-model object ACL (today the permissions apply to every model)
  - typed Pydantic op schemas instead of dicts
  - a bulk-create path (the 5,000-op cap forces chunking; Stress seeding took 29 s across 8 commands)
  - smaller inverse-op payloads for very large creates
  - the user manual, screenshots and translations beyond EN/AR
- **OpenAPI spec.** Not committed. The local regeneration also carries `format: binary` noise from different package versions. CI's `openapi-spec` job is the right generator.

## 8. Architectural conclusions

1. **Keeping semantics and presentation apart works at the data layer.** Views never hold keys or FKs. Every semantic edit is a validated command with one revision line, and the hash shows that reload, export and import lose nothing. This is the core of both B and C, and it is proven at the API.
2. **The expensive part is the domain, not the canvas.** The command layer, validator, canonical hash, store, concurrency, publication, transfer and authorization make up most of the code and all of the passing evidence. B and C share all of it. The choice between them now rests only on the renderer, and the renderer is the one part not measured.
3. **React Flow fits without new dependencies.** Per-row handles keyed by attribute id, custom Crow's Foot edges, a stub-node projection and layout-only drags all fit its custom node and edge API. That is a point for C over B and D on ownership cost. How it behaves at 100 entities × 25 rows is still unknown.
4. **Scale needs a supported limit and one optimisation.** Bounded views (~100 entities) keep reads under 300 ms p95 even at Stress. The command path must stop loading the whole model before Large models meet budget. Until then, document Large as "supported with ~0.6–0.7 s edits".
5. **DrawIO stays out of semantic storage.** The development blocker is confirmed. No DrawIO evidence was gathered, so the "canvas-only DrawIO" variant is still unscored.

## 9. Revised weighted matrix

Changes are on evidence only. A, B and D were not rerun, so only the criteria the shared domain proved are moved for B.

| Criterion | Weight | A | B | C | Change and reason |
|---|---:|---:|---:|---:|---|
| Functional modeling suitability | 14 | 2 | 5 | 4 | unchanged; the C renderer is unverified |
| Integrity and semantic/presentation separation | 14 | 2 | 5 | 5 | unchanged; now **evidenced** at the API |
| UX, accessibility and RTL control | 10 | 2 | 4 | 4 | unchanged; **not measured** |
| Maintainability and ownership cost | 12 | 2 | 2 | 4 | unchanged |
| Platform consistency and merge isolation | 10 | 2 | 3 | 4 | unchanged; all changes are additive (one migration, new route file, new feature folder) |
| Performance and scalability | 8 | 3 | **2** | **2** | B and C −1: the command budget was missed at Large (domain cost shared by both) |
| Security and authorization | 8 | 3 | **5** | **5** | B and C +1: role matrix, read scope, audit and sentinel sweep pass |
| Testability and regression isolation | 8 | 2 | 4 | 4 | unchanged; the frontend is untested |
| Licensing and dependencies | 6 | 4 | 4 | **5** | C +1: no new dependency was needed |
| Migration and backward compatibility | 5 | 2 | 3 | 3 | unchanged |
| Extensibility and dialects | 5 | 2 | 4 | 4 | unchanged |
| **Weighted / 5** | 100 | **2.28** | **3.81** | **4.07** | D stays 3.14 (not evaluated) |

## 10. Updated recommendation

**Keep Option C (dedicated semantic domain + React Flow adapter).** No hard invariant failed. The semantic, concurrency, publication, security and transfer invariants pass with evidence. No new dependency was needed. The lead over B grew slightly (0.26).

This is **not yet** a sign-off for production scope. Before asking for architecture and production approval, close these at a second POC gate:
1. **Re-run the POC suites** (42 + 14 + guards) against the current code. Two changes landed after the last run: the `inverse_ops` optimisation and the schema renames.
2. ~~**Re-measure the command path**, and add command-scoped loading or a revision-checked state cache.~~ **Done 2026-12-12** (§5.1): a revision-checked state cache, 25 / 29 ms at Large and 60 / 72 ms at Stress.
3. **Collect browser evidence** on a production build against the isolated backend. That means warm and cold time to interactive, pan/zoom FPS, pointer p95, heap over 10 cycles, rows staying aligned at 5/20/100 rows, Crow's Foot drawing, a keyboard-only relationship task, and an Arabic model.
4. **Add Vitest tests** for `erdProjection` (handle ids, stubs, collapse, badges) and the workspace's command, conflict and undo flow.
5. Optionally, **repair DrawIO and run the comparator** in the isolated environment, and evaluate **D** only after dependency approval.

Then return for **architecture / production scope approval**. Production work would add `workspace_io` registration, auditing semantic commands, per-model ACL, typed ops, bulk import, documentation and translations.

**Decision requested now:** approve the second POC gate (items 1–4, optionally 5), or stop here.
