# Gate A follow-up evidence — environment, fixtures, baseline screenshots, WP-B1

> Some pictures named here are not kept in the repository.

| | |
|---|---|
| Date | 2026-12-16 |
| Branch | `feature/conceptual-data-model` |
| Stop point | Before WP-B2 implementation: GA-1b group schema awaits the user's approval (`WP-B2-group-schema-proposal.md`). Gate 1 not reached. |

## 1. Isolated environment (GA-6)

- The local `turboea` database was **not** used. The `turboea` role cannot create databases and the `postgres` superuser password is not available here, so a **separate PostgreSQL 18 cluster** was initialised with the installed binaries (`initdb`, trust auth, `localhost:5433`, data directory in the session scratchpad). Databases: `turboea_cdm` (app) and `turboea_test` (pytest).
- Backend: `uvicorn app.main:app` on `:8000` with `POSTGRES_PORT=5433`, `POSTGRES_DB=turboea_cdm`, `SEED_PROFILE=nora`, `SEED_DEMO=true`, `SEED_NORA=true`, a bootstrap admin, and only those variables (`env -i`). The product's fresh-install path built the schema (`create_all` + Alembic stamp at `1193`) and applied the NORA profile ("215 fields across 42 types"); NexaTech and NORA demo data seeded. `GET /api/health` → `2.73.2`.
- Frontend: Vite dev server `:5173` (working tree) proxying to `:8000`. A second Vite server on `:5174` served commit `4209d78cb` (pre-B1) from a temporary git worktree for the "before" screenshots.

## 2. Service and HR fixtures in the isolated database

Built with `tests/conceptual_examples.build_example(db, example, "nora")` against `turboea_cdm`, then read back by type, source, target and attributes:

| Example | Cards (NORA) | Inventory relations | Result |
|---|---|---|---|
| Service Sustainability | 6 (capability, process, 4 concepts; domain card dropped — no visible domain type under NORA) | `relProcessToBC`, `relProcessToDataObj` (crudRead/Update), `relDataObjectToCapability` | 3 / 3 OK |
| HR | 6 (capability, process, OrganizationalUnit, Application, concept, GovService) | `relProcessToBC`, `relProcessToDataObj`, `relAppToDataObj`, `relNora2DataObjectApplication` (same pair, opposite direction), `relNora2DataObjectOrganizationalUnit`, `relProcessToApp`, `relGovServiceToDO` | 7 / 7 OK |

None of the role types used under NORA is hidden there. The HR application was renamed **Workforce Records System**, because the NexaTech demo already has an Application called *HR Information System* and the name-based read-back picked the wrong one (the fixture itself was correct; tests use ids).

TOGAF: covered by `test_build_example_inserts_every_planned_relation[togaf-*]` against `turboea_test` (pytest builds the TOGAF types itself). A full TOGAF-profile *application* database was not started.

## 3. Baseline ("before") screenshots — from `4209d78cb`, 1440×900, English, light

| File | Shows |
|---|---|
| `before-models-list.png` | Models list incl. the conceptual model "Service Sustainability (baseline)" |
| `before-create-dialog.png` | Create dialog: name + kind only, **Logical** pre-selected (G-10) |
| `before-conceptual-model-erd.png` | A conceptual model open in the ERD workspace: entity rail, ERD palette, crow's-foot edge, "attributes and keys" panel; the kind is only a chip (G-1) |
| `before-relationship-dialog-keys.png` | Relationship dialog on that conceptual model: "holds the foreign key", key warning, identifying checkbox (G-7) |
| `before-import-dialog-add-key.png` | Import review step: "Give each entity an identifier column as its primary key" **ticked by default** (G-3) |

The model was created through the API: two entities traced (`realizes_concept`) to the fixture's Supplier and Contract cards, and one relationship.

## 4. WP-B1 — ERD body extracted, no behaviour change

- `DataModelWorkspace.tsx` (1 143 lines) is now a 30-line shell: it opens the session and renders the body. Every kind still gets the ERD body; the conceptual body arrives in WP-B3.
- `workspace/useModelSession.ts`: model and view loading, commands with undo/redo, layout saves, validate, publish (moved verbatim).
- `workspace/WorkspaceFrame.tsx`: page frame, header (back, name, kind, revision, undo/redo, *tools slot*, share, publish), banners, findings dialog; `WorkspaceGate` (error / retry / progress).
- `workspace/commandErrors.ts`: `errorCode` / `errorText`.
- `erd/ErdWorkspaceBody.tsx`: entity rail, ERD canvas, editors, import, ERD tools, keyboard shortcuts (moved verbatim). It keeps its own hooks and the loading gate, so hook order and lifecycles are as before.
- Explore Catalog (`catalog/`), `WorkspaceSidePanel`, `SideResizer`, `catalogLayout`: untouched.

Evidence:
- `DataModelWorkspace.test.tsx` **unchanged**: 73 / 73 pass; also 73 / 73 under the race probe (`npm run test:race`).
- `tsc --noEmit` clean; ESLint clean on the new and changed files.
- Same five screens captured from the B1 build and compared pixel by pixel with the baseline: the three workspace screens (conceptual model, relationship dialog, import dialog) are **identical (0 differing pixels)**. The models list and create dialog differ only in one card's Arabic text, rendered in the web font in one run and the fallback font in the other (font-load timing; `DataModelsPage` is not touched by B1).
- B1 smoke in Chromium: logical model "Customer orders" renders 4 entities with keys and relationships (`b1-logical-model.png`); Explore Catalog loads with no page error, showing its "no metadata catalog connected" state (`b1-explore-catalog.png`) — this environment has no OpenMetadata connection, so the catalog workspace itself was not exercised in a browser.

## 5. Regression runs

| Suite | Where | Result |
|---|---|---|
| Backend data-model + transfer + inventory API (10 files: `test_data_model_*`, `test_seed_data_models`, `test_workspace_io_data_models`, `tests/api/test_data_model*.py`, `test_data_models.py`) | isolated `turboea_test` | **178 passed** |
| `test_conceptual_examples.py` (pure + DB, NORA and TOGAF) | isolated `turboea_test` | **17 passed** |
| Frontend `src/features/data-models/**` (33 files, incl. Explore Catalog and Logical/Physical designer) | local, Node 26 with `--no-experimental-webstorage` | run 1: 404/405; run 2: **405/405**; run 3: 404/405 |

The one failure in runs 1 and 3 is `ShareModelDialog.test.tsx` › "lets an administrator hand the model to another owner": `findByRole("combobox")` followed by a synchronous `toHaveValue("Owner Person")` before the owner list has loaded (the "early read" pattern in `.claude/rules/testing-ci.md`). It is load-dependent (backend and Vite were running), passes 5/5 under the race probe, and the test imports only `ShareModelDialog`, which B1 does not change: **pre-existing flaky test, not fixed in this package**. Its earlier run-1 failure was not captured by name (output truncated); run 3 identified it.

Not run: the full backend suite, the full frontend suite, Playwright e2e, mutation testing (CI only). Physical models: none in the demo data; covered by the unit tests above (the physical designer is the same ERD body), not by a browser run.
