# Data Model Designer — handoff for the next AI coding agent

Read this first. It says where the work stands, which rules apply, how to rebuild the isolated environment on a new machine, and what to do next. Last updated **2026-12-12**.

## 1. Where we are

- **Phase:** isolated POC. It is **stopped at the POC evidence review gate**. On 2026-12-12 the user chose to stop instead of approving a second POC gate.
- **Branch:** `DataModel`, pushed to `origin` (`alrehaili/turbo-ea`). It was cut from `main` @ `0f446482a` (VERSION 2.63.0). **It is not merged and must not be merged** without the user's explicit approval.
- **Evidence:** [`DataModelDesignerPOCReport.md`](DataModelDesignerPOCReport.md) has the measured results, test outcomes, status of each hard criterion, the revised decision matrix (C 4.07 · B 3.81 · D 3.14 not evaluated · A 2.28) and the recommendation (**keep Option C**: a dedicated semantic domain with a React Flow adapter).
- **Design set:** [`promoteDATA.md`](promoteDATA.md) is the entry point. It references [`DataModelDesignerEvaluation.md`](DataModelDesignerEvaluation.md), [`DataModelDesignerArchitecture.md`](DataModelDesignerArchitecture.md), [`DataModelDesignerUX.md`](DataModelDesignerUX.md), [`DataModelDesignerPOC.md`](DataModelDesignerPOC.md) and [`DataModelDesignerWorkplan.md`](DataModelDesignerWorkplan.md).

### Commits on `DataModel`

| Commit | Content |
|---|---|
| `c34d7d98b` | Backend: models, migration `1190`, semantic service, command API, permissions, 56 POC tests, guard wiring |
| `60c972afb` | Frontend: React Flow ERD workspace, `inverse_ops` optimisation, renamed request schemas, EN/AR strings |
| `d9077a7a5` | POC evidence report |
| (this commit) | This handoff plus `poc-tools/` (benchmark, migration check, schema compare, env template, results) |

### Code map

| Area | Path |
|---|---|
| Tables (11) | `backend/app/models/data_model.py` |
| Migration (ISOLATED POC ONLY) | `backend/alembic/versions/1190_poc_data_models.py` (revision `1190`, down `1189`) |
| Pure semantics: ops, validation, canonical hash, diff/inverse, copy plan | `backend/app/services/data_model/semantic.py` |
| Load and persist a state | `backend/app/services/data_model/store.py` |
| Per-process cache of the last committed state | `backend/app/services/data_model/state_cache.py` |
| Service: commands, views, publish, export/import, read scope | `backend/app/services/data_model/service.py` |
| Synthetic fixtures (`scaled_ops(..., seed=20261212)`) | `backend/app/services/data_model/fixtures.py` |
| API `/api/v1/data-models` | `backend/app/api/v1/data_models.py` (registered in `router.py`) |
| Permission keys `data_models.view/edit/publish/export/import` | `backend/app/core/permissions.py` |
| Tests | `backend/tests/services/test_data_model_semantic.py`, `backend/tests/api/test_data_models.py`, plus edits in `test_audit_log_guard.py` and `test_read_scope_sentinel_sweep.py` |
| Frontend | `frontend/src/features/data-models/` (`erdProjection.ts`, `CrowsFootEdge.tsx`, `EntityNode.tsx`, `EntityEditor.tsx`, `RelationshipDialog.tsx`, `DataModelWorkspace.tsx`, `DataModelsPage.tsx`) |
| Frontend wiring | `Dm*` types in `frontend/src/types/index.ts`; routes in `App.tsx`; `ROUTE_PERMISSIONS` in `lib/routePermissions.ts`; strings under `dataModels` in `i18n/locales/{en,ar}/diagrams.json` |
| POC tooling | `docs/DataModelDesinger/poc-tools/` |

## 2. Rules that still apply

- **Approval gates.** Production implementation, production migrations, merging into `main`, deployment and new dependencies each need the user's **separate, explicit** approval. Migration `1190` is POC-only.
- **No new dependencies** without approval and a license/security review. ERD Editor (option D) is not evaluated for this reason.
- **Leave the user's running app alone.** Its PostgreSQL is on 5432, the backend on :8000, Vite on :5173, and there are Docker containers. Only ever use the isolated cluster on **port 55432**. Every POC script asserts that port.
- **No Docker.** Never start containers, including `scripts/test.sh`. Ask before running tests that need a database.
- **Tests were postponed by the user.** Don't spend time on tests unless the user asks. When reporting, mark anything untested as **not verified**.
- **Repository rules** (`CLAUDE.md`, `.claude/rules/*`):
  - no raw SQL in app code
  - a permission check on every endpoint
  - `CardReadScope` for anything naming cards
  - translations are EN and AR only in this fork
  - no hardcoded hex colours
  - run `python -m ruff format . && python -m ruff check .` in `backend/` before every commit
  - never post on GitHub (comments or reviews) on the user's behalf
  - fetch upstream only; never merge it without a go-ahead

## 3. Rebuild the isolated environment on a new machine

Windows with PostgreSQL 18 binaries installed, Python 3.12+ and Node 22. Run the commands in Git Bash.

```bash
git fetch origin && git worktree add .claude/worktrees/DataModel DataModel   # or: git switch DataModel
cd .claude/worktrees/DataModel

# 1. A separate cluster on 55432. It does not use the system service.
PGBIN="/c/Program Files/PostgreSQL/18/bin"
POCDIR=/d/dev/turbo-ea-datamodel-poc           # any folder outside the repo (was /f/Dev/... on the first machine)
mkdir -p $POCDIR && echo poc_local_only_pw > $POCDIR/pwfile
"$PGBIN/initdb" -D $POCDIR/pgdata -U poc_admin --pwfile=$POCDIR/pwfile -E UTF8
"$PGBIN/pg_ctl" -D $POCDIR/pgdata -o "-p 55432 -c listen_addresses=127.0.0.1" -l $POCDIR/postgres.log start
PGPASSWORD=poc_local_only_pw "$PGBIN/psql" -h 127.0.0.1 -p 55432 -U poc_admin -d postgres \
  -c "CREATE ROLE turboea_poc LOGIN PASSWORD 'poc_local_only_pw' CREATEDB" \
  -c "CREATE DATABASE turboea_poc OWNER turboea_poc" \
  -c "CREATE DATABASE turboea_poc_test OWNER turboea_poc" \
  -c "CREATE DATABASE turboea_poc_import OWNER turboea_poc"

# 2. Environment (synthetic, local-only credentials)
source docs/DataModelDesinger/poc-tools/env.example.sh

# 3. Backend deps (already pinned in the repo, nothing new)
cd backend && pip install -e ".[dev]" && cd ..

# 4. Frontend deps: npm ci, or a junction to another checkout's node_modules
cd frontend && npm ci && cd ..
```

Stop the cluster with `"$PGBIN/pg_ctl" -D $POCDIR/pgdata stop`.

### Commands (only against 55432)

```bash
source docs/DataModelDesinger/poc-tools/env.example.sh
cd backend
python -m pytest tests/services/test_data_model_semantic.py -q          # pure, no DB
python -m pytest tests/api/test_data_models.py -q                       # uses turboea_poc_test
python -m pytest tests/api/test_read_scope_sentinel_sweep.py tests/services/test_audit_log_guard.py -q
python ../docs/DataModelDesinger/poc-tools/migration_check.py            # DROPS and rebuilds turboea_poc's public schema
python ../docs/DataModelDesinger/poc-tools/schema_compare.py             # 0 diffs expected
python ../docs/DataModelDesinger/poc-tools/bench_backend.py large        # small|medium|large|stress; writes poc-tools/results/
cd ../frontend && node node_modules/typescript/bin/tsc -b --noEmit && npx eslint src/features/data-models
```

Gotchas:
- A main checkout with an editable `app` install shadows the worktree unless `PYTHONPATH` points at the worktree's `backend` (the env file does this).
- `alembic upgrade head` from an empty database fails (missing `subscriptions` table). That was already true before the POC. `migration_check.py` builds the base tables with `create_all`, stamps `1189`, then runs upgrade → downgrade → upgrade.
- Don't commit a locally regenerated `docs/api/openapi.json`. Local package versions add `format: binary` noise. CI's `openapi-spec` job is the generator.
- One command is capped at 5,000 ops (`MAX_OPS_PER_COMMAND`). Seed large fixtures in chunks.

## 4. What to do next (only once the user approves)

Second POC gate, in order (report §10):

1. **Re-run the POC suites** (42 semantic, 14 API, the guards above) against the current code. Two changes landed after the last green run and are **not verified**:
   - `inverse_ops` now re-emits attribute order only for entities the batch touched (`semantic.py`, helper `_rows_by_entity`). The 300-case undo/redo property test must pass again.
   - The request schemas were renamed (`DataModelCreate`, `DataModelCommandRequest`, `DataModelViewCreate`, `DataModelViewPatch`, `DataModelCopyPlanRequest`, `DataModelImportRequest`).
2. ~~**Fix the latency of command round-trips.**~~ **Done 2026-12-12**: a revision-checked state cache (`services/data_model/state_cache.py`). Large is 25 / 29 ms and Stress 60 / 72 ms. See report §5.1 for the limits (cold first command, read paths uncached, writers that bypass commands must invalidate).
3. **Collect browser evidence** on a production build (`npm run build` + preview) against a backend on the isolated DB. Never point it at :8000. Record:
   - browser, OS, CPU, RAM and viewport
   - cold and warm time to interactive
   - pan/zoom FPS over 30 s
   - pointer p95 and long tasks
   - heap over 10 open/close cycles
   - rows aligned with handles at 5/20/100 rows
   - all four Crow's Foot ends at both ends, plus self and parallel edges
   - a relationship created with the keyboard only
   - an Arabic-named model (canvas stays LTR, names `dir="auto"`)
4. **Write Vitest tests** next to the sources:
   - `erdProjection.ts`: handle ids keyed by attribute id, stubs, collapse falling back to the summary handle, PK/FK/AK badges
   - the workspace's command, 409-conflict and undo/redo flow, with `vi.mock("@/api/client")`
5. *(Optional)* Repair DrawIO in the isolated environment only: serve the pinned `jgraph/drawio` v32.7.10 under `/drawio/` for the POC dev server. Then run the DrawIO comparator spike (option A and the "canvas-only DrawIO" hybrid).
6. *(Optional, needs dependency approval first)* Evaluate option D (ERD Editor), including its license/SBOM.

Then update the report, re-score the matrix, and stop at the gate again.

### Production follow-up order (user decision, 12 December 2026)

The designer is merged into the fork's `main` and running live. The user set this order for what comes next:

1. **UI/UX overhaul of the designer: first, before anything else.** The user finds the general UI weak and compares it with the BPM process editor (BPMN), which they consider much better: match its look, toolbar, panels and editing feel. Known problems seen live:
   - Entity boxes overlap: imported or added entities land on top of each other (Customer Data hidden behind Employee Data and Bill of Materials). Needs automatic layout and non-overlapping placement.
   - Attribute names are cut off in the side panel's attribute table ("BOM Comp…"): the name column is far too narrow.
   - The connection dots on the boxes don't say what they are for (dragging between them creates a relationship).
   - After Apply in the relationship dialog the canvas didn't show the new relationship until a page reload (seen once on live; cause not found).
   Agreed not to fix now; it is the first fix later.
2. Workspace transfer for the 11 data-model tables (see the gaps below).
3. ~~Audit events for semantic commands.~~ **Done in v2.71.0** (`admin.data_model.created/edited/published/imported`, items from `services/data_model/audit.py`).
4. ~~Per-model access control.~~ **Done in v2.72.0**: owner + Open/Restricted + per-person View/Edit shares, admins override (`services/data_model/access.py`, migration `1191`).
5. ~~User manual page.~~ **Done**: `docs/guide/data-models.md` and its Arabic sibling (no screenshots yet).

### Gaps a production implementation would have to close (not POC work)

- Register the 11 tables with `workspace_io` transfer. Read `.claude/rules/workspace-transfer.md`.
- ~~Audit or card events for semantic commands.~~ Done in v2.71.0.
- ~~A per-model object ACL.~~ Done in v2.72.0.
- Typed Pydantic op schemas instead of `dict` ops.
- A bulk-create or import path past the 5,000-op cap, and smaller inverse payloads for very large creates.
- A production migration renumbered after the fork's head at that time.
- The user manual, screenshots, `CHANGELOG.md` and a VERSION bump.
- `/translate` for EN/AR parity.
- A PR built from `.github/pull_request_template.md`.

## 5. Not done, so don't assume it

- No browser run of any kind. The frontend compiles (`tsc` clean, ESLint 0 errors) but has never been rendered.
- No frontend tests.
- No re-run of the existing DrawIO, notation or E2E regression suites.
- No auto-layout. New entities are placed on a simple grid.
- User remap on import was not asserted separately. The creator travels as an email.
