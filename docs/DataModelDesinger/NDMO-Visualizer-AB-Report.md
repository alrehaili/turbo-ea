# NDMO Data Model Visualizer — Packages A and B report

Branch: `feature/ndmo-data-model-visualizer` (base `0d8111611`). Committed and pushed to the fork for review; nothing is merged or deployed. Package C has not started.

## Status at a glance

| Area | State |
|---|---|
| A. Secure OpenMetadata integration and shared metadata adapter | Implemented. Automated tests pass. |
| A. Connection made from the Turbo EA UI (Settings → Integrations → OpenMetadata) | Implemented. Automated tests pass. |
| B. Read-only Data Model Visualizer (`/data-models/explore`) | Implemented. Automated tests pass. |
| Arabic UI strings | Filled through `/translate` (143 keys). Locale parity tests pass. |
| EN/AR UI walk-through, screenshots, timings at 6/25/50 tables | **Done against a stand-in catalog** on 14 Dec 2026. It found two display bugs, both fixed. See *Local run against a stand-in catalog*. |
| Run against the real OpenMetadata (129 tables) | **Not done.** No OpenMetadata server is reachable from the development PC. See *Still not verified*. |

## What was built

### Package A: secure read-only catalog adapter

- **Connection record** `catalog_connections` (migration `1192`, model `CatalogConnection`):
  - Fields: provider (`openmetadata` only), name, server origin and the encrypted token (`encrypt_value`).
  - Fields: schema scope (id plus FQN for each schema, with its database and service), timeout and tables per diagram.
  - Fields: enabled flag, and the last health check (status, error, API version).
  - Database check constraints cover the provider, timeout 1–60 and tables 1–1000.
- **Egress control** (`services/catalog/egress.py`). The operator sets the reachable servers in the environment; nothing saved in the UI can add one.
  - `CATALOG_ALLOWED_ORIGINS` lists the servers.
  - `CATALOG_DEV_HTTP_ORIGINS` lists those allowed over plain http.
  - `CATALOG_PRIVATE_ORIGINS` lists those allowed on a private address.
  - An origin is exact (scheme, host, port), with no user info, path, query or fragment.
  - DNS is checked at connect time and every resolved address must pass. Private, loopback, link-local, multicast, reserved, CGNAT and IPv4-mapped addresses are refused unless the origin is in the private list.
  - The connection is pinned to the checked IP, sending the original Host header and SNI.
- **Client** (`services/catalog/openmetadata/client.py`):
  - GET only. Redirects are refused, environment proxies are ignored (`trust_env=False`) and TLS is verified.
  - The origin is re-checked on every call.
  - Budget per request: 45 s wall time, 40 upstream calls and 16 MB per response body (streamed and capped). At most 4 calls run at once.
  - Up to 2 retries with backoff on 429/502/503/504.
  - Upstream 401/403 map to Turbo EA error codes. The token never appears in errors, logs or responses.
- **Scope** (`scope.py`). A table is in scope only when its schema id **and** FQN match a stored schema. A key to a table outside scope is counted, never named.
- **Signed cursors** (`cursor.py`). Paging cursors are HMAC-bound to the connection, schema and search text. A tampered or replayed cursor gets 400.
- **Adapter** (`openmetadata/adapter.py`). It turns one OpenMetadata table into a typed `PhysicalTable` using the Gate 0 rules.
  - Nullability is taken from the source, then from the PK rule; otherwise it stays **unknown**. A `UNIQUE` or missing constraint is never read as nullable.
  - Ordinal falls back to array order, and that fallback is flagged.
  - Length is kept only for character and binary types.
  - Composite keys are marked `order_verified=false`.
  - Foreign keys are mapped column by column. These findings are raised:
    - `SRC_FK_AMBIGUOUS`
    - `SRC_FK_DUPLICATE`
    - `SRC_KEY_UNKNOWN_COLUMN`
    - `SRC_CONSTRAINT_MALFORMED`
- **One projection** (`projection.py`). The backend builds the whole diagram contract and the frontend only lays it out.
  - Table ids are stable UUIDv5s. `content_hash` excludes the fetch time.
  - Table roles: `selected`, `closure` (referenced parents) and `boundary` (a stub showing only the referenced columns).
  - Each relationship carries:
    - parent optionality: `mandatory` / `optional` / `unknown`, never guessed
    - child minimum: always zero
    - child maximum, with its basis
    - parent key kind
    - a self-reference flag
    - its index among parallel keys
  - Findings carry counts. The unsupported list is explicit.
  - Hard caps: tables per diagram, 5,000 edges and 10,000 columns; going over any of them gets `CATALOG_LIMIT_EXCEEDED`.
- **Viewer API** (`api/v1/catalog.py`). It is read-only, and each route needs `catalog.view` + `data_models.view`.
  - `GET /catalog/connections`: name, health, cap and schemas; no server address and no token.
  - `GET /catalog/connections/{id}/tables?schema&q&cursor&limit`
  - `GET /catalog/connections/{id}/graph?schema&tables&closure=none|parents`
  - `GET /catalog/connections/{id}/tables/{table_id}/lineage?schema`: states `edges`, `no_recorded_edges` or `unavailable`. Nodes outside scope are counted, not named.
  - The database session is released before any upstream call.
- **Admin API** (`api/v1/catalog_admin.py`, `catalog.manage`):
  - `GET /admin/catalog-connections/origins` lists the servers the operator allowed.
  - Create, edit and delete a connection. An empty token keeps the stored one.
  - `POST …/{id}/test` checks the version and one scoped schema read, and stores the health line.
  - `GET …/{id}/discover` lists databases and schemas only, never a service's connection settings.
  - Saving a scope reads each chosen schema back from the source.
  - Each create, edit and delete is written to the Security & admin log (`admin.catalog.connection.*`). Edits record which fields changed and whether the token was replaced, never the token itself.
- **Permissions.** `catalog.view` and `catalog.manage` are new keys. They are off for every role except admin (`*`).
- **Workspace transfer.** `catalog_connections` is excluded on purpose (it holds an instance credential). A test pins this exclusion.

### The connection is made from the Turbo EA UI

Settings → Integrations → **OpenMetadata** (`OpenMetadataAdmin.tsx`) is a tab after ServiceNow, shown only with `catalog.manage`. From it an administrator can:

- add a connection by picking the server from the operator's allowed list
- paste a read-only bot token, in a masked field that is never shown again
- test the connection
- choose schemas, with checkboxes over what the server lists
- switch the connection on or off, and delete it with a confirmation

The tab shows the health, the OpenMetadata version and the last error. It marks a connection whose server is no longer allowed. When no server is allowed it explains that the operator sets `CATALOG_ALLOWED_ORIGINS`, and offers no Add button.

### Package B: read-only visualizer

- **Route.** `/data-models/explore` is lazy-loaded. It needs `{ allOf: ["catalog.view", "data_models.view"] }`; route permissions gained an `allOf` form. Data models shows an **Explore catalog** button to users with `catalog.view`.
- **Layout.**
  - Toolbar: connection and schema pickers and a Read-only chip.
  - Left: table list with server-side search, Load more (signed cursor), a capped multi-select, the referenced-parents switch, and Open / Clear / Refresh.
  - Centre: canvas.
  - Right: inspector.
- **Canvas.** `ErdCanvas` is extracted from the model workspace and shared, with React Flow and the same controls and minimap.
  - Nothing can be connected or deleted.
  - Dragging is local to the session and positions are never saved. Rearrange re-runs the layout.
  - Save as physical draft is visible but disabled, labelled as coming later (Package C).
- **Table node** (`PhysicalTableNode`):
  - The native type and identifiers are always left-to-right, including in Arabic.
  - Nullability shows ● not null, ○ nullable and **? not reported**.
  - Marks: PK, FK and U, plus "key order not verified" on composite keys.
  - An asterisk marks a native type with no logical type.
  - Info icons mark "constraints not reported" and "does not prove none".
  - A lock shows the count of keys that leave the allowed scope.
  - A boundary stub is drawn dashed, with "referenced only · n of m columns".
- **Edge** (`PhysicalFkEdge`, Crow's Foot):
  - Child end: zero to one or zero to many, as the projection says.
  - Parent end: two bars when mandatory, bar and circle when optional, and a **"?"** when unknown.
  - The screen-reader label is the same full sentence the inspector shows.
- **Inspector.**
  - With nothing selected: the findings with counts, and what is not read from the catalog.
  - A table: FQN, role, column count, catalog version against when it was fetched, "Open in the catalog" (`target=_blank`, `rel=noopener noreferrer`) and the lineage state.
  - Lineage states: recorded edges, "records no lineage — does not prove none", unavailable, and nodes filtered out of scope. A boundary stub is never asked for lineage.
  - A foreign key: its sentence, the basis for the child maximum, and why optionality is unknown.
- **States** shown on the page:
  - no permission (403)
  - no connection (a Settings link for managers only; a disabled connection counts as none)
  - failed health check
  - scope refusal
  - cap refusal
  - empty list
  - nothing opened yet
- **No writes.** The page sends GET requests only and keeps nothing in browser storage. A test asserts that no POST, PATCH or DELETE is sent.

## Design decisions (from the Gate 0 review)

| # | Decision |
|---|---|
| D-1 | The connection is configured in the Turbo EA UI. Only the list of reachable servers is operator-controlled (environment). |
| D-2 | Scope is checked by schema id **and** FQN. Anything outside scope is counted, never named. |
| D-3 | One backend projection. The frontend adapts and lays out, and infers nothing. |
| D-4 | Unknown stays unknown: nullability, key order, parent optionality and constraints not reported. |
| D-5 | Lineage absence is "no recorded edges", never "no lineage". No cross-system lineage is claimed. |
| D-6 | Explorer arrangements are not persisted. Save as draft waits for C. |
| D-7 | A and B ship as one integrated change. |

## Not read from the catalog in this release

`column_defaults`, `identity_columns`, `check_constraints`, `constraint_names`, `referential_actions`, `unique_indexes_without_constraint` are listed in every graph response and in the inspector.

## Migration and rollback

- Upgrade: `1191 → 1192` creates `catalog_connections` only. No existing table changes.
- Rollback: downgrading to `1191` drops the table, and with it the stored connections and encrypted tokens. An administrator then reconnects after upgrading again. Per the review, rollback was **not** run against any active database. It needs the owner's approval before it is run anywhere that matters.
- Configuration: unset `CATALOG_ALLOWED_ORIGINS` to cut off all egress immediately. Existing connections stay stored, show "Server no longer allowed", and every viewer call is refused.

## Automated tests (scoped to this change)

Backend tests ran against a disposable PostgreSQL 16 container (`turboea-test`, port 5433). Before the run I checked it was `turboea_test` with 0 tables. It was removed afterwards (`down -v`). the source development database was not touched.

| Suite | Result |
|---|---|
| `tests/services/test_catalog_adapter_projection.py` (29) | pass |
| `tests/services/test_catalog_egress_client.py` (44) | pass |
| `tests/api/test_catalog.py` (29) | pass |
| Guards: audit log, permission keys, route auth, API conventions, no raw SQL, card read scope, DB session holding, relation lifecycle, workspace IO, auth audit | pass |
| `ruff format` / `ruff check` | clean |
| `ErdCanvas.test.tsx` (2), `catalogGraphAdapter.test.ts` (7), `PhysicalTableNode.test.tsx` (8), `PhysicalFkEdge.test.tsx` (3), `CatalogExplorerPage.test.tsx` (11), `OpenMetadataAdmin.test.tsx` (9) | pass |
| `IntegrationsHub.test.tsx` (+3), `RequirePermission.test.tsx` (+1 `allOf`), `routePermissions.test.ts`, `pageTitle.test.ts`, the `data-models` folder (233 incl. the unchanged workspace suite) | pass |
| Race probe (`npm run test:race`) on the new test files | pass (51) |
| i18n parity, action labels, security-log labels after `/translate` | pass |
| `tsc -b` | clean |
| ESLint on changed files | 0 errors (only the fast-refresh warnings existing files already have) |

The fixtures use invented names only (`demo_svc.demo_db.app`, `orders`, `customers`, …). No raw catalog JSON is in the repository.

The backend smoke test reproduces the reviewed sample shape on fixtures: a 4-table graph with 9 foreign keys, including a self reference, six keys to one parent and one key out of scope. It asserts:

- zero database flushes during a graph read
- unchanged row counts for data models, entities, views, connections and audit entries
- GET-only upstream traffic

The OpenAPI spec (`docs/api/openapi.json`) was regenerated: 701 added lines and no removals. Two local-toolchain differences were reverted so the spec carries only this change:

- 13 `"format": "binary"` entries that a newer local FastAPI drops
- the renaming of ServiceNow's `ConnectionCreate` schema, avoided by naming the new ones `CatalogConnectionCreate` / `CatalogConnectionUpdate`

### Failures seen in this environment that are not from this change

- `frontend/src/lib/dateColumnFilter.test.ts`: listed in `.claude/test-baseline.md` (timezone).
- `frontend/src/lib/archimate.test.ts` (vocabulary parity) and `frontend/src/components/NotificationBell.test.tsx`: their inputs are unchanged on this branch.
- `frontend/src/features/data-models/ShareModelDialog.test.tsx`: flaky (1 of 4 runs). It reads the owner field before its value loads. The file was committed in v2.72.0 and is untouched here.
- `backend/tests/api/test_data_models.py::test_only_an_admin_changes_the_owner` and `::test_access_update_rejects_bad_input`: `MissingGreenlet` at test line 927, an expired attribute read in the test. The backend data-model code is untouched here.
- `backend/tests/core` pytester suites: `ModuleNotFoundError: metadata.generated`. A globally installed OpenMetadata `metadata` Python package shadows the import on this machine.

Mutation testing is CI's job (`Backend` / `Frontend Mutation Tests`). It was not run locally, so there is no score yet.

## Local run against a stand-in catalog (14 Dec 2026)

The development PC has no Docker and cannot reach an OpenMetadata server, so the UI was run natively against a stand-in instead of the real catalog.

**Setup**

- **Database:** a throwaway PostgreSQL 18 instance on port 5433 with its own data folder, holding database `turboea_ab`. All migrations up to `1192` applied cleanly. The development database was not touched.
- **Application:** the branch's backend (uvicorn) and frontend (Vite) ran from a separate worktree. The admin was created through `TURBO_EA_BOOTSTRAP_ADMIN_*`, and no demo data was seeded.
- **Stand-in OpenMetadata:** an HTTP server on `127.0.0.1:8585` that answers with the branch's own sanitized test fixtures (`tests/services/catalog_fixtures.py`). It serves the six fixture tables plus 44 invented `demo_*` tables, 50 in all, with paging at 25 per page. It is GET only and holds no real catalog data.
- **Egress settings:** `CATALOG_ALLOWED_ORIGINS`, `CATALOG_DEV_HTTP_ORIGINS` and `CATALOG_PRIVATE_ORIGINS` were each set to `http://127.0.0.1:8585`.

**What was checked**

| Check | Result |
|---|---|
| Allowed-origins list | `["http://127.0.0.1:8585"]`, hard maximum 150 |
| Create the connection, test it, discover schemas, save the scope | Test before scoping: healthy, API version 2.1.1. After scoping `demo_svc.demo_db.app`: `scope_ok: true` |
| Table list | 50 tables over two pages, followed with signed cursors |
| Settings → Integrations → OpenMetadata | Health chip, masked token ("stored"), version, last check and scoped schemas shown |
| Explorer, 6 tables (the four smoke-sample tables, plus `orders` and `order_lines`) | 6 tables and 11 foreign keys. The page shows the six keys from `reviews` to `people`, the self-reference, the composite key with "order not verified", unknown nullability ("?") and the out-of-scope lock |
| Foreign-key inspector | "reviews (project_id) references projects (id). Parent: mandatory. Children per parent: zero to many." |
| Arabic | Page laid out right to left; table and column names, and native types, stay left to right |
| Writes | No POST, PATCH or DELETE request from the explorer in either language. Row counts of `data_models`, `cards`, `relations`, `catalog_connections` and `audit_log` were the same before and after 18 graph reads |

**Timings against the stand-in** (median of 3 API reads; browser time to the nodes on screen):

| Tables | API, no closure | API, referenced parents | Response size | Browser |
|---|---|---|---|---|
| 6 | 311 ms | 313 ms | 24 KB | 0.54–0.69 s to the first node |
| 25 | 311 ms | 307 ms | 95 KB | 0.62–0.67 s until 25 nodes |
| 50 | 313 ms | 333 ms | 185 KB | not measured in the browser |

The API time barely moves with size, so it is mostly fixed per-request cost on this PC rather than projection work. These figures say nothing about a real OpenMetadata server's latency.

**Bugs found and fixed** (commit `fe9e692ef`)

1. **8 of the 13 finding messages showed the raw translation key** (`dataModels.catalog.finding.SRC_…`) in both languages. Their texts were stored without the `SRC_` prefix the backend sends. Now guarded by `backend/tests/services/test_catalog_finding_labels.py`, which checks that every code the projection and adapter emit has English and Arabic text, and that no text is orphaned.
2. **Arabic counts fell back to English** ("50 tables in schema"). The six count strings had only the `one`/`other` forms. Arabic `zero`/`two`/`few`/`many` forms were added, and `frontend/src/features/data-models/catalog/catalogLocale.test.ts` checks counts 0, 1, 2, 3, 11, 50 and 100.

Both tests failed before the fix and pass after it.

## Still not verified

- **The real OpenMetadata 2.1.1 and its 129 tables.** That covers timings at 50 and 129 tables against a real server, and the token entered by the owner. It needs a machine that can reach the server.
- **The request log for arrange, refresh and close.** Open was logged, with no writes.
- **Revoked-server and cross-scope denials in the running UI.** The automated API tests cover them on fixtures.
- **Whether the Arabic text reads well.** The layout was checked on screen; the wording has not been reviewed by an Arabic speaker.

To run it against the real server:

- Set the three `CATALOG_*` variables to the server's origin, adding it to the dev-http and private lists only if it uses `http://` or a private address. Then restart the backend.
- The owner pastes a read-only bot token in Settings → Integrations → OpenMetadata.

## Remaining issues

1. **The run against the real catalog** is outstanding (see *Still not verified*).
2. **Decided: the source link is for managers only.** "Open in the catalog" carries the server address, so the graph and lineage responses blank it unless the reader holds `catalog.manage` (owner, 14 Dec 2026). This is enforced in the API (`withhold_source_links`), and the page already hides an empty link. Covered by `TestSourceLinkIsForManagers` and the unit tests beside the projection.
3. **The minimap renders as an empty white box** on the explorer canvas. It is cosmetic and was not investigated.
4. **The Helm chart does not pass the `CATALOG_*` variables.** They are now in both compose files, the Coolify compose, the three `.env.example` files and `dev/ARCHITECTURE.md`. Helm was left out because the target install is bare metal.
5. **No user manual page yet.** Docs and the screenshot contract (`scripts/screenshots/pages.ts`) belong to Package E.
6. **No CHANGELOG entry or version bump.** Both wait for authorization.
7. **Mutation score** will only be known from the PR's CI jobs.

## Proposed corrections to C (not implemented)

- C must save from the same projection DTO, including the unknowns, rather than re-reading the catalog. A saved draft then records exactly what the diagram showed, `content_hash` included.
- C must not turn an `unknown` optionality into `optional` on save. Keep it as a draft finding the modeller resolves.
- The six unsupported fields should be either read or listed on the saved draft, so the draft never implies more than the source said.
