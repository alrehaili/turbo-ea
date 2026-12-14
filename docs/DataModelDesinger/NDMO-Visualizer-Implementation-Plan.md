# NDMO Data Model Visualizer and Reverse Engineering: proposed implementation plan

**Status:** A and B conditionally approved (13 Dec 2026, [NDMO-Visualizer-Gate0-Review.md](NDMO-Visualizer-Gate0-Review.md)); C–E not started. The mandatory review corrections are in **§R** and **override any earlier text in this plan that conflicts with them**. Derived from [NDMO-Visualizer-Gate0-Results.md](NDMO-Visualizer-Gate0-Results.md).
**Branch:** `feature/ndmo-data-model-visualizer` (based on `origin/main` v2.72.0). Nothing is merged or pushed until the owner reviews and approves.
**Order:** A shared read-only adapter → **B Visualizer** (first usable slice, no semantic migration) → C Reverse Engineering → D Lifecycle and governance → E QA and evidence.

Conventions throughout follow `CLAUDE.md` / `AGENTS.md`: `async` handlers in `api/v1/`, permission keys in `core/permissions.py`, SQLAlchemy ORM only, sequential Alembic migrations, workspace-transfer checklist on every model change, `CardReadScope` on anything naming a card, English-only strings in the implementation session (`/translate` before the PR), Material Symbols, MUI 6, tokens from `theme/tokens.ts`, `useApiQuery` / `useAbortableEffect` for filter-driven GETs, a test for every change, mutation score in the PR, and a CHANGELOG entry plus one version bump per PR.

---

## R. Gate 0 review: mandatory corrections (incorporated, binding for A and B)

Decisions recorded by the review: **D-1** a read-only OM bot is required before any shared or VPS use; the evaluation credential stays local and GET-only. **D-2** `catalog.view` and `catalog.manage`, admin only at first; Explore needs `catalog.view` **and** `data_models.view`. **D-3** OpenMetadata only for A+B. **D-4** smoke test = the sample governance table with `users`, `projects`, `departments` (4 nodes); pilot of 25–50 tables later. **D-5** no invented lineage: B shows "no recorded edges" and "unavailable" as different states, with a source link. **D-6** approve vs publish deferred to D. **D-7** only A and B are authorized; one integrated release after A–E.

### R.1 Security and scope (supersedes A.2 `base_url`, A.4 and the client-hardening paragraph where they differ)

- **The connection is made in Turbo EA's UI** (owner request, 13 Dec 2026). An administrator with `catalog.manage` creates, tests, scopes, edits, disables and deletes the OpenMetadata connection on **Admin → Settings → Integrations → OpenMetadata** (S01): choose the server from the approved list, paste the bot token (masked; stored encrypted; never shown again), **Test connection**, then pick the database schemas from a list discovered live from OpenMetadata, and save. No connection, token or scope is configured through files, environment or the OpenMetadata side. The only setting outside the UI is the operator's list of servers Turbo EA may reach (next bullet); the UI shows that list as a dropdown and explains when it is empty.

- **Egress is operator-controlled, not connection data.** `CATALOG_ALLOWED_ORIGINS` (environment) lists exact origins `scheme://host:port`. A connection's `base_url` must equal one of them, checked on create, on update **and before every request** (an origin removed from the environment makes the stored connection unusable at once; it is reported, not silently re-allowed). Admin configuration can never add an origin.
- **HTTPS by default.** Plain `http` is allowed only for an origin also listed in `CATALOG_DEV_HTTP_ORIGINS` (exact match, development only). In the local stack this is the address the **backend container** reaches (`http://host.docker.internal:8585`), not the Windows host's `localhost`.
- **Private addresses stay blocked.** Every resolved address of the host is checked at connect time; loopback, private, link-local, CGNAT, multicast, reserved and unspecified addresses are refused unless that exact origin is also in `CATALOG_PRIVATE_ORIGINS`. There is no global switch.
- **DNS rebinding.** The host is resolved once per request, every address is validated, and the connection is made to the validated IP (Host header and TLS SNI keep the name), so a second lookup cannot redirect it.
- **No redirects** (`follow_redirects=False`; a 3xx is `CATALOG_REDIRECT_REFUSED`). GET only, enforced in the client and by a test transport.
- **Health test** (`POST /admin/catalog-connections/{id}/test`) calls only `GET /api/v1/system/version` and, when a scope is set, one scoped `GET /databaseSchemas/{id}` on the approved origin.
- **Scope bootstrap without connection config.** Discovery for the admin (`catalog.manage`) reads `GET /databases` and `GET /databaseSchemas?database=` (entity references only). It never calls `/services/databaseServices` or any endpoint that returns a service's connection configuration. Users with only `catalog.view` never browse outside the stored scope; there is no unscoped browsing route.
- **Every response is checked against the scope by stable id and FQN:** a table is accepted only when its `databaseSchema.id` is a scoped schema id **and** its FQN starts with that schema's FQN. A table the client names is looked up only **inside the scoped membership the server listed itself**; an unknown or out-of-scope UUID is refused (`CATALOG_SCOPE_DENIED`) and is never sent upstream. Closure follows FK parents by FQN within that membership.
- **"Outside the selection" ≠ "outside the authorized scope".** A parent in scope but not selected is a named boundary stub. A parent outside the scope is never named: it is counted (`redacted_out_of_scope_parents`), and the FK is listed as "references a table outside the authorized scope".
- **Lineage is scope-filtered.** Nodes and edges outside the scope are removed and counted; the result says `filtered: true` when anything was removed, `unavailable` on error or 403, `no_recorded_edges` only when the source answered with none. Never a false zero.
- **Signed cursors.** The table-list cursor is HMAC-signed and bound to (connection id, schema id, provider cursor); a tampered or foreign cursor is 400.
- **Tests:** 403 without the permission; cross-scope table id; stale scope (schema removed after browsing) and revoked origin; malicious FQN and UUID; cursor tampering; redirect, origin and private/rebinding address checks with a fake resolver.

### R.2 Smoke test (replaces Acceptance B's "10 tables")

The sample table has **9 FKs** (6 → `users`, 1 self-reference, 1 → `projects`, 1 → `departments`) and therefore **4 distinct nodes**. The smoke test asserts exactly 4 nodes, no duplicate node, and 9 distinct FK edges, each with its exact column mapping, including the self-edge and the six parallel edges to `users`. Composite-FK ordering is tested only with synthetic fixtures; the live source has no composite FK, so live composite order is never claimed as verified.

### R.3 Physical truth

- Unknown nullability and unknown endpoint optionality render as **unknown** — on the node (`?` badge), in accessible text, in the relationship description and in the inspector. The `DmContent.nullable` boolean is not used to carry physical data at all: the backend projection carries `nullable: true | false | null` and the parent end as `mandatory | optional | unknown`, and the explorer never derives cardinality from a placeholder.
- Unverified key order and unsupported features are labelled. The logical-type hint is marked as a hint, is not a source type and is not editable. An unrecognized native type keeps its exact text with an "unmapped" indicator.
- Per-table catalog `version` / `updatedAt` are shown separately from `fetched_at`; catalog age is not database freshness. A table still at version 0.1 with no `tableConstraints` is flagged "constraints may not be ingested yet" — the explorer never infers that a table has no FKs. No lineage claims.

### R.4 One projection contract (supersedes B.1 `physicalProjection.ts` and B.2)

- Canonical mapping **and** the projection to the graph (nodes, attributes, keys, edges, end optionality, findings) live in the backend (`services/catalog/projection.py`). The frontend adapts the DTO to React Flow, displays and lays out; it does no second mapping and no cardinality inference.
- Ids: UUIDv5 over (connection id, service id, entity id) for tables; over (table id, column name) for columns; an FK id from the full canonical ordered mapping (child FQN, child columns in order, parent FQN, parent columns in order). Duplicate constraints (same mapping twice) and ambiguous ones (array length mismatch, mixed parents, unknown column) are findings, never rendered as guesses.
- `content_hash` = SHA-256 of canonical JSON of the projection **including** each table's source version and `updatedAt`, **excluding** `fetched_at` and any health timestamp. Refreshing an unchanged source returns the same hash.
- **Bounds** (environment, with defaults): selection default 50, hard max `CATALOG_GRAPH_MAX_TABLES` 150 (129 is tested); total columns 10 000; edges 5 000; upstream pages per request 40; one response body 16 MB (read as a stream and cut off); wall time 45 s; at most 4 concurrent upstream calls per process; the request URL's query string ≤ 8 KB (150 ids fit). A request over a bound gets a clear error, never a truncated graph presented as complete. The client cancels an in-flight request when the selection changes or the page closes.
- GET is kept: 150 comma-separated UUIDs fit in 8 KB and under the edge nginx's 16 KB buffers. No POST transport is introduced.

### R.5 Studio

- `ErdCanvas` is extracted with tests written first; the workspace's behaviour and its existing test file stay unchanged and passing.
- Route `/data-models/explore` is declared in `ROUTE_PERMISSIONS` with **both** `catalog.view` and `data_models.view` (following the actual matcher, and ordered before `/data-models/:id`). The backend independently requires `catalog.view` and the scope.
- Distinct states: no permission, no connection configured, health failed, 403 from the source, empty schema.
- "Save as physical draft" is **disabled and labelled "coming later"**; it never reports success.
- Explore, refresh and close write nothing: no model, entity, revision, card, relation, view layout or browser-storage key. Admin configuration is a separately authorized write.
- A adds migration `1192_catalog_connections`; B adds no `data_model` migration. Downgrading 1192 drops every catalog connection (the encrypted token included): before a rollback, note each connection's settings; after it, an administrator reconfigures them and re-enters the token. A database backup restores them only with the same `SECRET_KEY`.

### R.6 Quality and UX

MUI desktop layout; EN and AR with identifiers isolated LTR; keyboard access to selection, canvas actions and the inspector; source links built only from the configured origin, opened with `rel="noopener noreferrer"`; loading and abort; partial, error, empty and unknown states. Actual EN/AR screenshots and measured times at 25, 50 and 129 tables. Arabic translations and regression checks are part of A+B acceptance. No version bump or commit without authorization. Ruff, typecheck, lint, OpenAPI dump, tests and the workspace-transfer exclusion test are run. Per-model sharing applies to saved models later (C); the transient graph is governed by the connection's source scope only.

---

## 0. P0, P1, P2

| Priority | Scope |
|---|---|
| **P0: first release** | A (adapter, S01 admin), B (Visualizer mode V: browse → select → transient ERD), C (S03/S04 wizard, Save as physical draft, S05/S06 physical display in the existing workspace), D minimum (observation snapshot immutable, architecture-state label, published revision unchanged by refresh, S07 minimum), E (QA, EN/AR, evidence capture for what exists). |
| **P1** | Metadata-only PostgreSQL adapter for the F-1/F-3 gaps (if D-3 says so); S08 inventory/Data Layer links; manual before/after comparison of two observations; ingestion-run freshness. |
| **P2** | Automated drift reconciliation, scheduled refresh, catalog write-back, other dialects and providers, embedded lineage graph. |

---

## A. Shared secure read-only catalog adapter (≈3 days)

### A.1 Backend layout (source-neutral core, provider at the edge)

```
backend/app/services/catalog/
  __init__.py
  normalized.py     # frozen dataclasses: the one physical graph contract (A.3)
  provider.py       # CatalogProvider Protocol + ProviderError taxonomy
  scope.py          # allowlist check (service / database / schema) applied before every call
  projection.py     # normalized graph -> transient DmContent + physical sidecar (B), -> semantic ops (C)
  fidelity.py       # findings: unknown / unsupported / unverified, with denominators
  openmetadata/
    client.py       # httpx.AsyncClient: GET only, follow_redirects=False, timeout, bounded retry/backoff, cursor-loop guard
    adapter.py      # OM 2.1.x JSON -> normalized.py (all Gate 0 rules live here)
backend/app/models/catalog_connection.py
backend/app/api/v1/catalog.py          # GET-only routes (admin config routes separated, see A.4)
backend/app/api/v1/catalog_admin.py    # S01: config CRUD + test connection
```

Register both routers in `api/v1/router.py` and the model in `models/__init__.py`.

### A.2 Connection storage (instance-local)

New table `catalog_connections`, following the `servicenow_connections` pattern:

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `provider` | `String(30)`, check `IN ('openmetadata')` | extendable |
| `name` | `String(200)` | |
| `base_url` | `String(500)` | an **origin only**, which must equal one of the operator's `CATALOG_ALLOWED_ORIGINS` (§R.1). The row never widens egress. |
| `credentials` | JSONB `{"_enc": "enc:…"}` | `encrypt_value()`; never returned by any API (`has_credentials: bool` only) |
| `scope` | JSONB `{"schemas":[{"id","fqn","database_id","database_fqn","service_id","service_fqn"}]}` | server-side allowlist by stable id **and** FQN, enforced on every call (§R.1) |
| `timeout_seconds` | Integer, default 15, 1–60 | |
| `enabled` | Boolean | |
| `last_check_at`, `last_check_status`, `last_check_error`, `api_version` | | health for S01; the error is redacted |
| `created_at` / `updated_at` | `server_default=sa.func.now()` | migration rule |

Migration `1192_catalog_connections.py` (fork numbering continues at 1192).
**Workspace transfer:** deliberately **not** exported. Add the table to the transfer guard's allowlist with the reason "instance connection + secret", and add a test that the bundle contains no `catalog_connections` sheet. The audit log redacts `credentials`.

### A.3 Normalized contract (sketch)

```python
@dataclass(frozen=True)
class SourceRef:                      # identity, never a display name
    provider: str                     # "openmetadata"
    connection_id: str                # Turbo EA catalog_connections.id
    service_id: str; service_fqn: str
    entity_id: str                    # OM table UUID
    fqn: str                          # exact, unescaped
    version: str | None               # "0.2"
    updated_at: int | None            # catalog change time (ms)

@dataclass(frozen=True)
class PhysicalColumn:
    name: str; ordinal: int; ordinal_source: Literal["source", "array_order"]
    native_type: str                  # dataTypeDisplay, verbatim
    data_type: str                    # OM dataType enum, verbatim
    length: int | None                # only for character/binary types; None for bigint etc.
    precision: int | None; scale: int | None
    nullable: bool | None             # None = unknown
    nullable_basis: Literal["source", "pk_rule", "unknown"]

@dataclass(frozen=True)
class PhysicalKey:
    kind: Literal["primary", "unique"]
    columns: tuple[str, ...]
    order_verified: bool              # False for every OM composite (F-1)
    name: str | None = None           # None: source does not provide names

@dataclass(frozen=True)
class PhysicalForeignKey:
    key: str                          # stable: sha1(child fqn + ordered child cols + parent fqn + ordered parent cols)
    child_columns: tuple[str, ...]; parent_ref: str  # parent table FQN
    parent_columns: tuple[str, ...]
    parent_in_scope: bool
    name: None = None; on_delete: None = None; on_update: None = None  # unsupported by OM

@dataclass(frozen=True)
class PhysicalTable:
    ref: SourceRef; namespace: str    # "source_db.public"
    name: str; table_type: str        # Regular / View / Partitioned / ...
    columns: tuple[PhysicalColumn, ...]
    keys: tuple[PhysicalKey, ...]; foreign_keys: tuple[PhysicalForeignKey, ...]

@dataclass(frozen=True)
class Observation:
    connection_id: str; scope: tuple[str, ...]      # schema FQNs
    fetched_at: datetime                            # Turbo EA time; not DB truth
    tables: tuple[PhysicalTable, ...]
    boundary: tuple[str, ...]                       # referenced FQNs outside the selection
    findings: tuple[Finding, ...]                   # unknown / unsupported / unverified with counts
    content_hash: str                               # sha256 of canonical JSON, the preview identity in C
```

**Adapter rules (each fixture-tested):**
- `nullable`: `NOT_NULL`/`PRIMARY_KEY` → False; `NULL` → True; a member of a table-level PK → False with basis `pk_rule`; `UNIQUE` or missing → **None**.
- `ordinal`: `ordinalPosition` if present, else array index + 1, with basis `array_order`.
- `length`: from `dataLength` only when `dataType` is a character/binary type; otherwise None.
- Single-column PK/UNIQUE from the column `constraint`, composite from `tableConstraints`. Composites get `order_verified=False`.
- FK from `tableConstraints[FOREIGN_KEY]`: map `columns[i]` → `referredColumns[i]` by index, and refuse a constraint whose arrays differ in length (finding, not a guess). Parent table = `referredColumns` FQN minus the last segment; reject mixed parents.
- Defaults, check, constraint name, actions and identity → recorded as **unsupported** counts, never filled in.
- Unknown fields are ignored; a missing required field (id, fqn, name, columns) is a `MALFORMED_SOURCE` finding for that table, never a crash.
- FQN parsing must honour OM quoting (`"a.b"` segments). Fixture-tested even though this source has none.

### A.4 Routes (all `GET` except admin config)

| Route | Permission | Notes |
|---|---|---|
| `GET /api/v1/catalog/connections` | `catalog.view` | id, name, provider, health. No URL for non-admins, never credentials. |
| `GET /catalog/connections/{id}/schemas` | `catalog.view` | services → databases → schemas, **filtered by the scope allowlist** |
| `GET /catalog/connections/{id}/tables?schema=&q=&cursor=&limit=` | `catalog.view` | `limit ≤ 100`. The provider cursor is wrapped (HMAC-signed and bound to connection and schema) so a client cannot steer it. Returns name, type, column count, FK count and `updated_at`. |
| `GET /catalog/connections/{id}/graph?table=<uuid>&table=…&closure=none|parents|both` | `catalog.view` | ≤ 150 tables after closure (configurable). Returns the transient graph (B.2). |
| `GET /catalog/connections/{id}/tables/{tid}/lineage-status` | `catalog.view` | `{state: "none"|"edges"|"unavailable", upstream, downstream, link}` |
| `GET/POST/PATCH/DELETE /admin/catalog-connections[...]`, `POST …/{id}/test` | `catalog.manage` | S01. `POST test` performs GET `/system/version` and one scoped GET only. Writes go to the Security & admin log (`audit_log.record`, labels only, credentials redacted). |

**Permissions** (`core/permissions.py`): `catalog.view` ("Browse approved catalog metadata and open read-only diagrams") and `catalog.manage` ("Configure catalog connections and their scope"). Defaults: admin only, viewer/member False (D-2).

**Client hardening:** GET only (a client method guard plus a test transport that fails on anything else), `follow_redirects=False`, redirect = error, TLS verify on, timeout from the row, ≤ 2 retries with backoff on 429/502/503/504 only, max pages = ceil(limit cap / page size) + 1, and a cursor seen twice = abort. Responses capped at 20 MB. Errors map to `CATALOG_UNAUTHORIZED` (401), `CATALOG_FORBIDDEN` (403), `CATALOG_NOT_FOUND` (404), `CATALOG_RATE_LIMITED` (429), `CATALOG_UNAVAILABLE` (5xx/timeout/network), `CATALOG_SCOPE_DENIED` (outside the allowlist; no upstream call made) and `CATALOG_MALFORMED`. Never request `sampleData`, `profile`, `queries`, `testSuite`, `usageSummary`, or service connection config. No external call at render time: only on explicit browse, open or refresh.

**DB sessions:** catalog routes do not hold a DB session across the upstream call (`.claude/rules/db-sessions-events-audit.md`): read the connection row → close the session → call the provider.

### A.5 S01 Admin UI

The whole connection lifecycle happens here, from Turbo EA to OpenMetadata (§R.1 first bullet): server chosen from the operator-approved origins, token, test, live schema discovery and scope selection, enable/disable, delete.

`frontend/src/features/admin/OpenMetadataAdmin.tsx`, a new built-in tab in `IntegrationsHub.tsx` next to ServiceNow (stable tab key `openmetadata`, existing extension tabs preserved). It has endpoint, credential (masked; blank = unchanged; Replace), scope picker (loaded live after a successful Test), timeout, Test connection, and a health line (API version, last success, last error). Shown only with `catalog.manage`.

### A.6 Tests for A

`tests/services/test_catalog_openmetadata_adapter.py` (pure; every rule in A.3 against sanitized fixtures `tests/fixtures/catalog/om_*.json` with invented names), `test_catalog_client.py` (MockTransport: GET-only, no redirect, retry, cursor loop, page cap, error mapping, timeout), `test_catalog_scope.py`, `tests/api/test_catalog_admin.py` (CRUD, 403, credential never echoed, audit entry, invalid URL rejected), `tests/api/test_catalog_routes.py` (GET-only route table, scope-denied makes no upstream call, 403 for viewer), plus a workspace-transfer exclusion test and `OpenMetadataAdmin.test.tsx`.

**Acceptance A:** with the local OM and the evaluation token entered in S01, Test shows 2.1.1. Schemas list only `public`. Table paging returns 129 with no duplicates. No credential appears in any response, log line or audit entry. A non-GET attempt in the client fails its test.

---

## B. Data Model Visualizer: Explore catalog (≈3–4 days) — first usable slice

**No `data_model_*` schema change and no records.** Needs only package A.

### B.1 Frontend

| File | Change |
|---|---|
| `features/data-models/ErdCanvas.tsx` (**new, extracted**) | Presentational ReactFlow host: node/edge types, fit/zoom/minimap, selection, `readOnly`, optional drag. Takes `content: DmContent`, `view: DmView`, `physical?: PhysicalSidecar`, callbacks. |
| `DataModelWorkspace.tsx` | Swap its inline ReactFlow block for `<ErdCanvas>`. **Behaviour unchanged**: the existing 1,490-line test file must pass unmodified (refactor rule). |
| `features/data-models/catalog/CatalogExplorerPage.tsx` (**new**) | Route `/data-models/explore`. Layout per UI-UX §1A: banner "View only: not saved", source + observed time, toolbar (Select tables, Search, Fit, Auto-arrange, Show columns, Refresh, Save as physical draft [C]), left: selection list; centre: ErdCanvas; right: source inspector (S06 read-only). |
| `catalog/SourceScopePicker.tsx` (**new, shared with C**) | Connection → schema → paginated table grid (server paging, search debounced 300 ms, selection persists across pages, "Select page" ≠ "Select all", dependency-closure toggle with a preview count, hard cap with explanation). |
| `catalog/useCatalogGraph.ts` | `useApiQuery` over the graph route. In-memory only, no storage. Explicit `refresh()` that bumps a key. |
| `catalog/physicalProjection.ts` | Pure: graph DTO → `DmContent` + `DmView` (auto layout via `erdLayout.autoLayout`) + `PhysicalSidecar`. |
| `EntityNode.tsx` | Optional physical rendering: native type text (LTR-isolated), `?` marker for unknown nullability, namespace subtitle, "order unverified" hint on composite key rows, boundary-stub style for out-of-scope parents. Default rendering unchanged. |
| `DataModelsPage.tsx` | Header action **Explore catalog** (visible with `catalog.view` and at least one enabled connection). Empty and unavailable states. |
| `App.tsx` / `lib/routePermissions.ts` | Lazy route `/data-models/explore`. `ROUTE_PERMISSIONS` entry `catalog.view`, declared **before** `/data-models/:id` so `explore` is never read as an id. |
| `types/index.ts` | `CatalogConnection`, `CatalogSchema`, `CatalogTableRow`, `CatalogGraph`, `PhysicalSidecar`, `CatalogFinding`. |
| `i18n/locales/en/diagrams.json` | `dataModels.catalog.*` keys (EN only; `/translate` fills AR). |

**Local layout state only:** moving nodes and auto-arrange change React state. Leaving the page discards it. Nothing is written to `localStorage`/`sessionStorage`, and no `patch_view` is ever called.

### B.2 Graph DTO (server → client)

```jsonc
{
  "connection": {"id": "…", "name": "OpenMetadata (local)", "provider": "openmetadata"},
  "fetched_at": "2026-12-13T21:50:00+03:00",
  "source_updated_range": [1797179819834, 1797179843271],
  "content": {               // DmContent shape: renders through project() unchanged
    "schema_version": 1, "kind": "physical", "revision": 0,
    "entities": [{"id": "<uuid5(entity_id)>", "name": "…"}],
    "attributes": [{"id": "<uuid5(entity_id,col)>", "entity_id": "…", "name": "…",
                    "logical_type": "integer", "nullable": true, "ordinal": 0}],
    "keys": [...], "relationships": [...], "traces": [], "descriptions": {}
  },
  "physical": {
    "entities":   {"<id>": {"fqn": "…", "namespace": "source_db.public", "table_type": "Regular",
                            "source_id": "…", "version": "0.2", "updated_at": 0, "boundary": false}},
    "attributes": {"<id>": {"native_type": "character varying(200)", "nullable": null,
                            "nullable_basis": "unknown", "ordinal_source": "array_order"}},
    "keys":       {"<id>": {"order_verified": false}},
    "relationships": {"<id>": {"fk_key": "…", "parent_in_scope": true}}
  },
  "findings": [{"code": "SRC_NULLABILITY_UNKNOWN", "count": 96, "of": 2084, "object_ids": ["…"]}],
  "unsupported": {"defaults": "not_provided", "check_constraints": "not_provided",
                  "constraint_names": "not_provided", "referential_actions": "not_provided"}
}
```

Ids are deterministic UUIDv5 over (connection id, OM entity id, column name / FK key). Re-opening yields the same ids, so a later "Save as physical draft" can carry a transient layout over exactly. `logical_type` is a **display hint** from an explicit native → logical table (`int8`→`integer`, `numeric`→`decimal`, `float8`→`decimal`, `varchar/text`→`text`, `bytea`→`binary`…). The native type is always shown beside it. An unknown nullability renders `?` (`nullable: true` in `content` only so the renderer type stays satisfied; the sidecar is authoritative).

### B.3 Error and empty states

Not configured (admin sees a link to S01; others see "Ask an administrator"), connection unhealthy, 401/403 (credential rejected / scope denied), 404 (table gone since browsing), 429/timeout (retry), malformed source (per-table finding, rest renders), empty schema ("No tables in this schema"), selection over the cap, partial closure (boundary stubs + count), stale freshness (catalog `updated_at` older than N days, configurable).

### B.4 Tests and acceptance for B

Vitest: `physicalProjection.test.ts` (all fixture shapes: self loop, 6 parallel edges distinct, boundary stub, unknown nullability `?`, unverified order), `CatalogExplorerPage.test.tsx` (**no `api.post/patch/put/delete` through open → select → arrange → refresh → close**; storage spy shows only the 3 existing preference keys; banner and timestamps shown; error states), `SourceScopePicker.test.tsx` (paging keeps the selection, page ≠ all, cap), `ErdCanvas.test.tsx`, unchanged `DataModelWorkspace.test.tsx`. Backend: graph route `before_flush` spy shows **zero** flushes, `data_model_*`/`cards`/`relations` counts unchanged, and the closure cap holds.

**Acceptance B:** on the live local stack, select the governance table plus its 9 FK targets → the graph shows 10 tables, 9 FK edges including the self-loop and the parallel edges to one parent drawn separately, with native types exact. Refresh shows a new `fetched_at` and identical content. Close and reopen keeps no layout. DB counts are unchanged and the network log shows only GETs. A viewer without `catalog.view` gets 403 and no menu entry. Works in EN and AR (identifiers LTR). Render time for 25, 50 and 129 tables is measured and reported (proposed budget: p95 < 2 s for 50 tables).

---

## C. Reverse Engineering: Save as physical draft (≈4–5 days)

### C.1 Semantic extension (migration `1193_data_model_physical.py`)

| Table | New columns | Notes |
|---|---|---|
| `data_models` | `architecture_state String(20)` check `IN ('none','observed','current','target','transition')` default `'none'`; `source_observation_id UUID NULL` FK → `data_model_observations.id` | `none` keeps every existing model untouched |
| `data_model_entities` | `namespace String(300) NULL`, `source_ref JSONB NULL` | |
| `data_model_attributes` | `native_type String(200) NULL`, `physical JSONB NULL` (`{length, precision, scale, nullable_basis, ordinal_source}`), `nullable_known Boolean NOT NULL server_default true` | `nullable` stays boolean for old code; `nullable_known=false` means unknown |
| `data_model_keys` | `order_verified Boolean NOT NULL server_default true`, `source_ref JSONB NULL` | |
| `data_model_relationships` | `source_ref JSONB NULL` (`{fk_key, provider, unsupported: [...]}`) | |
| **new** `data_model_observations` | `id`, `model_id NULL`, `connection_label`, `provider`, `scope JSONB`, `fetched_at`, `source_versions JSONB`, `content_hash`, `snapshot JSONB` (normalized graph, metadata only), `findings JSONB`, `created_by`, `created_at` | **Immutable** (ORM before_update/before_delete listeners, like revisions) |

`semantic.py`: `SCHEMA_VERSION = 2`. `from_canonical` accepts v1 (new fields default). `canonical()` emits the new fields **only when set**, so the hash of every existing model and published revision is unchanged (guard test). For `kind == "physical"`: entity uniqueness on `(namespace, exact name)` instead of the casefold; `DM_FK_TYPE_MISMATCH` compares `native_type` when both are set; keyless entities allowed; findings `DM_NULLABILITY_UNKNOWN` and `DM_KEY_ORDER_UNVERIFIED` (info, advisory). Logical/conceptual rules unchanged.

**Workspace transfer:** the new columns on existing sections transfer by introspection. Add `EntitySection("DataModelObservations", …, user_fk_columns=("created_by",), immutable=True)` **before** `DataModels` (model points to it), or make `data_models.source_observation_id` a deferred link (decide during implementation; round-trip test either way). `source_ref`/`snapshot` hold no card, relation or tag ids, so they are allowlisted in `test_workspace_io_id_bearing_columns.py` with that reason. The model export JSON (`/export`, `/import`) bumps to schema v2 and v1 files still import.

### C.2 Preview and apply

- `POST /api/v1/data-models/reverse-engineering/preview` (`catalog.view` + `data_models.import`). It reads the scope, normalizes, projects to ops, and validates with `semantic.validate()` **in memory**. It returns counts (tables, columns, PK, UNIQUE, FK, boundary, unknown, unsupported), findings, `content_hash`, `expires_at` (15 min) and a signed preview token (HMAC over connection, scope, hash and expiry). **No DB write.** POST is used only because the body carries the selection; it is covered by the `before_flush` spy.
- `POST /api/v1/data-models/reverse-engineering/apply` (`data_models.import` + `data_models.edit` + `catalog.view`, `Idempotency-Key` header). It verifies the token, re-reads the source and **refuses on hash change** (409 `PREVIEW_STALE`, so the UI shows a fresh preview). In **one transaction** it then inserts the observation, creates a `physical` model with `architecture_state='observed'` through `service.create_model`, and applies all ops through `execute_commands` (existing validation, diff, idempotency log). Optionally it copies the transient layout into the Main view. On any error it rolls back and leaves no model. A repeated key returns the first result. Card event / audit: Security & admin log entry "Reverse-engineered data model created" with labels and counts. No `cards` are written.
- Boundary references (FK parent outside the selection): user choice in S04. Either **include** the parents (closure) or keep them as **boundary stubs**: an entity with `source_ref.boundary=true` and only the referenced key columns, clearly styled, counted as boundary. A boundary stub is a real referenced table, never an invented one. A FK whose target key cannot be represented is reported and **skipped**, never guessed.

### C.3 Frontend

`catalog/ReverseEngineeringWizard.tsx` (S03 → S04: reuses `SourceScopePicker`, then a preview with count tiles, findings table, confirm checkbox and **Create physical draft**). Launched from `DataModelsPage` (**Reverse engineer**) and from the explorer's **Save as physical draft** (carries the current scope and layout). Workspace (S05): the physical rendering from B on persisted models, an entity-inspector **Source** tab (S06: FQN, source id, catalog version, fetched_at, unknown/unsupported lists, lineage status, "Open in OpenMetadata" link built only from the configured base URL), and an architecture-state chip. Manual creation and **Import from inventory** stay unchanged.

### C.4 Tests and acceptance for C

Pure: projection → ops for every fixture shape; v1/v2 canonical hash stability; physical validation rules. API: preview makes zero flushes; apply creates exactly one model; replay with the same key creates nothing new; an injected failure mid-apply leaves zero rows; a stale hash gives 409; permission matrix (viewer 403, member without `catalog.view` 403); a restricted-model owner is set to the caller. Round-trip: export/import a reverse-engineered model and compare canonical; workspace transfer with observations. Frontend: wizard steps, confirm required, error states, idempotent retry UI.

**Acceptance C:** the pilot selection (D-4) is imported, then the parity harness compares the model content with `pg_catalog`: **100% of supported fields equal, 0 fabricated keys or edges**, unknown and unsupported counted exactly as the preview stated. The model opens in the existing workspace and validates with no errors. Edit / undo / save / reload / publish work. The self and parallel FKs are distinct.

---

## D. Lifecycle and governance minimum (≈3 days, P0 minimum)

- **Axes kept apart:** `kind` (conceptual/logical/physical), `architecture_state` (observed/current/target/transition), `status` (draft/published/archived) and **approval** (new `data_model_approvals`: revision number, approver, authority/role label, reason, approved_at; immutable).
- **Permission** `data_models.approve` (D-6), separate from `publish`.
- **Refresh** on a saved model = **new observation row** only. The working draft and every published revision stay unchanged (guard test: the hash of revision 1 is identical after refresh). P0 shows the two observations' summary counts side by side. A diff is P1.
- **S07:** revisions drawer lists the approved baseline, working draft and latest observation, plus "Create target draft from vN" (uses existing `plan_copy`/import) and "Refresh source observation".
- Lineage and EA links: the S06 lineage status is factual ("No recorded lineage" today). EA context links use existing traces (`stored_in` → DataVault card) through `CardPicker`, with no card or column explosion.
- Transfer: `data_model_approvals` as an `EntitySection` (user FK `approver_id`), immutable.

---

## E. QA, evidence and release (≈3 days)

- **Disposable test DB only** (`./scripts/test.sh`; conftest drops tables, so never point it at the running stack). Ruff format/check, `npm run lint`, typecheck, `npm run test:run`, `python scripts/dump_openapi.py`, `mkdocs build --strict`, then `/translate` for Arabic.
- Live local run on the correct build: S01 configure (masked), V explore, S03/S04 import of the pilot, S05 edit/validate/publish/reload, S06 source/lineage status, S07 refresh shows revision unchanged, in **EN and AR**. Screenshots only when authorized, with no credentials and no business rows.
- Performance: 25/50/129-table explore render, preview and apply time, 100-entity view edits; report measured numbers.
- Docs: `docs/guide/data-models.md` (Explore catalog, Reverse engineer, physical details, observed vs approved), `docs/admin/` integration page, glossary terms (observation, boundary reference), and `scripts/screenshots/pages.ts` entries with matching doc references.
- **Not claimed:** NDI compliance, lineage coverage or enterprise-wide parity. Evidence index items E02/E03/E06 can be produced, E05 waits for D-5, and E07 needs the Data Office's catalog update workflow.

---

## Screens

| Screen | Package | Priority | Placement |
|---|---|---|---|
| S01 OpenMetadata connection | A | P0 | Admin → Settings → Integrations → OpenMetadata tab |
| S02 Data Models catalog (Explore catalog, Reverse engineer, New model; kind, state and source chips) | B/C | P0 | `/data-models` |
| **V Visualizer mode** (view only, not saved) | B | **P0** | `/data-models/explore` |
| S03 Source and scope picker | B (shared) / C | P0 | Inside V and the wizard |
| S04 Preview and create draft | C | P0 | Wizard step 3–4 |
| S05 Physical model workspace | C | P0 | `/data-models/:id` (existing workspace) |
| S06 Source and lineage inspector | B (read-only) / C | P0 | Right panel in V and S05 |
| S07 Revisions and lifecycle | D | P0 minimum | S05 revisions drawer |
| S08 Data Layer / inventory links | — | P1 | Existing Data summary, Application and DataVault cards |

---

## Dependencies, rollback and schedule

| Package | Depends on | Migration | Rollback |
|---|---|---|---|
| A | D-1 for non-local use, D-2 | `1192` (new table only) | Downgrade drops the table; no other data touched |
| B | A | none | Remove the route/menu; nothing persisted |
| C | A, B, D-3, D-4 | `1193` (nullable columns + new table) | Downgrade drops the new columns/table. Existing models unaffected (`architecture_state='none'`, hash-stable canonical) |
| D | C, D-6 | `1194` (approvals) | Drop the table |
| E | all | — | — |

**Estimate:** A 3 d + B 3–4 d + C 4–5 d + D 3 d + E 3 d ≈ **16–18 working days**, one developer. The visualizer slice (A+B) is ≈ 6–7 days; it is not released on its own (D-7).

**Release (D-7):** one integrated release after A–E. A+B is an internal slice on the feature branch, reviewed on its own but not released, versioned or merged by itself. Nothing is committed, pushed or merged without approval.

---

## Owner approval checklist

1. Approve the order A → B → C → D → E and the PR split.
2. Approve P0 / P1 / P2 (§0) and screens S01–S08 + V.
3. Decide D-1 … D-6 (Gate 0 results §10). Only D-2 is needed to start A+B; D-1 is needed before any non-local deployment.
4. Confirm the new permission keys `catalog.view`, `catalog.manage`, and (package D) `data_models.approve`.
