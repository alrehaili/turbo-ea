# NDMO Data Model Visualizer and Reverse Engineering: Gate 0 results

**Date:** 13 Dec 2026, 21:30–22:00 (Riyadh, UTC+3)
**Status:** Gate 0 complete. Evaluation only. No application code, migration, permission, setting, secret or business record was created or changed. Implementation waits on owner approval.
**Supersedes:** the "Gate 0 continuation" sections of [NDMO-Reverse-Engineering-Evaluation.md](NDMO-Reverse-Engineering-Evaluation.md) wherever they differ (see §9, *Corrections to earlier assertions*).

---

## 1. Verdict

| Question | Answer |
|---|---|
| Can OpenMetadata 2.1.1 supply what a read-only physical ERD needs for this source? | **Yes.** All 129 tables, all 2,084 columns (ordered names and exact native type text), all 128 primary keys, all 107 unique constraints (as sets) and **all 230 foreign keys with exact ordered column mappings** match the independent PostgreSQL catalog. |
| Is it exact for everything? | **No.** Four source gaps are measured and must be labelled, never filled in: composite key column order is unreliable, nullability is hidden for 106 columns, and defaults, check constraints, constraint names and referential actions are not exposed at all (§4). |
| Does real cross-system lineage exist? | **No.** The catalog holds one database service with 129 tables and **zero** pipelines, dashboards, stored procedures and topics. The sample table's lineage is empty at depth 3, and `processedLineage` is `false` on all 129 tables. Nothing exists to demonstrate lineage with (§5). |
| Is the OpenMetadata credential least-privilege? | **No.** The evaluation bot's `DefaultBotRole` carries `DataConsumerPolicy`, which allows edit operations (description, tags, glossary terms, tier, certification, tasks) on **All** resources, plus `ViewAll` across the whole catalog. Only GETs were sent during Gate 0, but a production credential must be replaced (§3). |
| Can the existing Studio render a transient graph without writes? | **Yes, with one refactor.** `project()` in `erdProjection.ts` is pure, and `EntityNode`, `CrowsFootEdge` and `erdLayout` take plain data. The canvas, however, lives inside the 1,159-line `DataModelWorkspace`, which is bound to a persisted model id and the command API. It has to be split into a shared presentational canvas (§6). |
| Recommendation | Proceed with the proposed plan: **A** shared read-only adapter, then **B** Visualizer (no schema migration needed), then **C** Reverse Engineering (needs a semantic extension and a migration). See [NDMO-Visualizer-Implementation-Plan.md](NDMO-Visualizer-Implementation-Plan.md). |

**Gate 0 is not P0.** Gate 0 is the discovery, evidence and approval step recorded here. P0 is the set of features the first release must contain. It is defined in the plan and still needs approval.

---

## 2. Environment, branch and preserved work

| Item | Observed |
|---|---|
| Repository | `F:\Dev\turbo-ea` |
| Local `main` | `e2f7ba51b` (v2.70.0), **5 commits behind `origin/main`**. Left untouched; not fast-forwarded or force-updated. |
| `origin/main` | `58384e8b8` (v2.72.0). Clean fast-forward of local main, adding per-model owner sharing (`access.py`, migration `1191_data_model_access`), Security & admin log entries for designer edits, and the Data Models user-manual page. |
| Feature branch | `feature/ndmo-data-model-visualizer`, created and based on **`origin/main` (v2.72.0)**, because per-model access is part of the authorization the visualizer and reverse engineering must respect. No commits. Nothing pushed. |
| Untracked documents | The four `docs/DataModelDesinger/*` files (Gate0-Start, Claude-Prompt, Evaluation, UI-UX) were preserved untouched across the branch switch, and these two Gate 0 documents were added alongside them. All six are **uncommitted**: committing was not authorized. |
| Turbo EA live (port 8920) | `GET /api/health` → `{"status":"ok","version":"2.72.0"}`. Matches the branch `VERSION`. |
| Turbo EA migration head | `alembic_version` = **`1191`** (read-only `SELECT` in the `turboea-db-1` container). Matches `1191_data_model_access.py`, the newest migration on the branch. |
| Turbo EA data models | 3 drafts, all `logical`, `access=open`, revision 1, 0 published revisions, 0 idempotency-log rows (only metadata columns were read: kind, status, counts). |
| OpenMetadata | `GET /api/v1/system/version` → `2.1.1` (revision `69b4f42`). Unauthenticated `GET /tables` → `401`. Containers: server, ingestion, Elasticsearch 9.3.0, MySQL, all 2.1.1. |
| Digital Work PostgreSQL | Native Windows PostgreSQL **18.4** on `localhost:5432`, database `worktask_dev`. Reached through the existing authorized DBeaver connection `PostgreSQL@localhost`. |
| Shell access | Unlike the earlier evaluation, the shell reached ports 8920 and 8585 and Docker this time. There is no shell credential for PostgreSQL or OpenMetadata, so authenticated work went through DBeaver and Postman. |

---

## 3. Credential and access checks (done before any broader call)

All OpenMetadata calls went through the existing Postman tab, whose bearer token is `{{vault:OpenMetadata JWT Token}}`. The token was never viewed, copied, logged or written to a file. Response bodies were moved to a scratch folder outside the repository through the clipboard and parsed there. The Postman tab was returned to its original request afterwards, and its 13/13 tests pass again.

| Check | Result |
|---|---|
| `GET /users/loggedInUser?fields=roles,teams,isBot` | Bot `turbo-ea-evaluation`, `isBot=true`, `isAdmin=false`, `allowImpersonation=false`, team `Organization`, role `DefaultBotRole`, no inherited roles. The token is still accepted (HTTP 200); its expiry was not inspected. |
| `GET /roles/name/DefaultBotRole?fields=policies` | Two policies: `DataConsumerPolicy`, `DefaultBotPolicy`. |
| `DefaultBotPolicy` rules | Deny Create/Delete on `bot`, `webhook`. Allow `EditIngestionPipelineStatus`, `ViewAll` on `ingestionPipeline`. Deny `EditDisplayName` on All. |
| `DataConsumerPolicy` rules | Allow **`EditCertification`, `EditDescription`, `EditGlossaryTerms`, `EditTags`, `EditTier`, `ViewAll` on All**. Allow `ExecuteSparqlQuery` on All. Allow `CreateTask`/`EditTask` on All. Allow Create on `task`, `conversation`, `contextMemory`. |
| **Finding S-1** | The credential is **not read-only and not scoped**. It could edit catalog metadata and see every asset the server ever ingests (`ViewAll` also covers sample data, queries and profiles where they exist). Turbo EA must never rely on "we only send GETs" as its protection. **Owner action:** create a dedicated bot with a custom role that grants only view operations on `databaseService`, `database`, `databaseSchema` and `table` (plus lineage read), denies `ViewSampleData`, `ViewQueries`, `ViewTests`, `ViewProfilerGlobalConfiguration`, `ViewUsage` and every Edit/Create/Delete operation, and is limited by condition to the approved service. The adapter will also enforce its own allowlist (plan §A). |
| Writes | **None.** Every OpenMetadata request was a `GET`. One accidental click opened Postman's AI agent, which proposed an edit to the tab's test script. The proposal was **rejected** in the panel ("You have rejected the changes") and nothing was applied. |
| Connection secrets | `services/databaseServices` was **deliberately not called**: its payload carries the service's connection configuration. Service identity (id, name, FQN, type `Postgres`) comes from the `service` reference embedded in database, schema and table entities. `ingestionPipelines` was not called for the same reason. |

PostgreSQL: the DBeaver SQL console was scoped to `public@worktask_dev`, and the session ran `SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY` first. The export confirms `transaction_read_only = on`. The query read **only `pg_catalog`** (pg_class, pg_namespace, pg_attribute, pg_type, pg_attrdef, pg_constraint, pg_index, pg_proc). No business table was selected from, and nothing was written to the database. The result was exported by DBeaver to a CSV in the session scratch folder, outside the repository.

---

## 4. Schema fidelity: OpenMetadata vs independent PostgreSQL catalog

**Scope:** service `Digital Work`, database `worktask_dev`, schema `public`. **Observed:** PostgreSQL catalog at 21:49:55 (+03). OpenMetadata entities last updated 19:36:59–19:37:23 (+03) by `ingestion-bot`. The schema has not drifted since ingestion: every comparable field matches.

### 4.1 Identity and paging

| Test | Denominator | Result |
|---|---:|---|
| Database list (`/databases?service=Digital%20Work&include=all`) | — | 1 (`worktask_dev`), `paging.total = 1`, not deleted |
| Schema list (`/databaseSchemas?database=…&include=all`) | — | 1 (`public`), `paging.total = 1` |
| Table identity: exact-name match PG ↔ OM | 129 / 129 | **Pass**. 0 PG-only, 0 OM-only |
| FQN form `Digital Work.worktask_dev.public.<table>` | 129 / 129 | **Pass** (the service name contains a space, so the FQN must be URL-encoded; `%20` verified) |
| OM table `id` (UUID) unique | 129 / 129 | **Pass** |
| `GET /tables/{id}` equals the list entry (id, FQN, version, updatedAt, columns, constraints) | 1 / 1 sampled | **Pass** |
| Deleted tables (`include=all`) | 0 / 129 | None present. Soft-delete behaviour still needs a fixture test. |
| Catalog-wide `GET /tables?limit=1` | — | `paging.total = 129`: this schema is the entire catalog |
| Cursor paging, `limit=50` | 3 pages | 50 / 50 / 29. `after` on pages 1–2, `before` on pages 2–3, none on page 3, `total=129` on every page, **0 duplicates, union = full set**, ordered by name. **Pass.** The cursor is base64 of `{"name","id"}`: treat it as opaque and never log it. |
| `GET /tables/name/<missing FQN>` | — | `404 {"code":404,"message":"table instance for … not found"}` |
| Case collisions / non-lowercase / names needing quotes | 0 / 0 / 0 | Not present in this source. **Must be tested with a synthetic fixture.** |
| Cross-schema references | 0 | Not present (1 schema). **Synthetic fixture required.** |

### 4.2 Columns

| Field | Denominator | Result |
|---|---:|---|
| Column count per table | 129 tables | 129 match. 2,084 = 2,084 columns. |
| Ordered column names (`columns[]` order vs `attnum`) | 129 tables | **129 exact** |
| Native type: OM `dataTypeDisplay` == PG `format_type()` (case-insensitive) | 2,084 | **2,084 exact**, e.g. `character varying(200)`, `bigint`, `timestamp without time zone`, `numeric(19,4)` |
| Precision/scale | 14 numeric | OM `precision`/`scale` present on all 14 and consistent with the display type |
| `dataLength` | 494 `bigint` | `dataLength = 1` on all 494. **Meaningless for non-character types: never display it as a length.** |
| `ordinalPosition` | 2,084 | Present on 1,520. **Absent on all 45 tables whose entity version is 0.1.** Where present it equals array index + 1. Array order is the reliable source. |
| Nullability known from OM `constraint` | 2,084 | 1,978 known, **1,978 / 1,978 correct**. **106 unknown:** 96 columns report `UNIQUE` (PG: 93 NOT NULL, 3 nullable) and 10 report no constraint (all are members of composite PKs). |
| Defaults | 111 PG columns with a default | **Not in OM.** Unsupported. |
| Identity columns | 73 | **Not in OM.** Unsupported. |
| Generated columns | 0 | Not present. |
| Column descriptions, tags | 2,084 | 0 described, 0 tagged in OM |
| PG base types present | — | varchar 855, int8 494, timestamp 342, bool 134, text 97, int4 91, date 41, numeric 14, bytea 7, timestamptz 4, float8 3, int2 1, uuid 1 |

### 4.3 Keys and constraints

| Test | Denominator | Result |
|---|---:|---|
| Tables with a PK | 128 / 129 | Keyless: 1 (`databasechangelog`, a migration-tool bookkeeping table). OM shows no PK for it. **Correct: no key may be fabricated.** |
| Single-column PK | 123 | Represented as column `constraint: PRIMARY_KEY`. 123 / 123 exact. |
| Composite PK | 5 | Represented as table-level `tableConstraints[PRIMARY_KEY]`. Its members carry no column constraint (the source of the 10 "unknown nullability" columns). **4 / 5 exact order.** |
| Unique constraints (as sets) | 107 | 96 single-column (column `constraint: UNIQUE`) + 11 composite (table-level). **107 / 107 as sets.** |
| **Composite column order** | 16 composite PK + UNIQUE | **11 / 16 exact.** 15 of 16 OM lists are alphabetical. PG had 10 already alphabetical, and 5 of the 6 non-alphabetical ones were **reordered** by OM. **Finding F-1: composite key order from OM is unreliable.** |
| Unique indexes without a constraint | 3 | **Not in OM.** No FK references them. |
| Check constraints | 28 | **Not in OM.** |
| Constraint names | 465 (PK + FK + UNIQUE) | **0 in OM.** `tableConstraints[]` has only `constraintType`, `columns`, `referredColumns`, `relationshipType`. |
| Foreign keys | 230 | **230 / 230 exact**, multiset-compared on (child table, ordered child columns, parent schema, parent table, ordered parent columns). 0 extra, 0 missing. |
| Composite FKs | 0 | Not present. Given F-1, composite FK order **must be fixture-tested** before it is trusted. |
| Self-referencing FKs | 8 on 6 tables | All matched |
| Parallel FKs (same child→parent pair) | 38 pairs, 97 FKs, max 6 on one pair | All matched, and each remains a distinct constraint |
| FK targets | 230 | 229 reference a PK, 1 references a UNIQUE constraint. Both are representable as a referenced key. |
| FK optionality (PG) | 230 | 103 all-NOT-NULL child columns, 127 all-nullable, 0 mixed |
| FK optionality derivable from OM alone | 230 | **216**. 14 FKs have a child column whose nullability OM hides (`UNIQUE`-marked). |
| Referential actions | 230 | PG: 229 `NO ACTION`/`NO ACTION`, 1 `ON DELETE CASCADE`, all `MATCH SIMPLE`, not deferrable, validated. **Not in OM.** |
| `relationshipType` | 230 | `MANY_TO_ONE` 226, `ONE_TO_ONE` 4. All 4 one-to-one have a unique child column in PG (**correct**). Usable as a hint only; derive cardinality from verified uniqueness. |

### 4.4 Versions and observation timestamps

| Item | Result |
|---|---|
| Entity `version` | 0.1 on 45 tables, 0.2 on 84 |
| Version history (`/tables/{id}/versions`, sample) | 2 versions, both by `ingestion-bot`. v0.1 had 70 columns and 0 constraints; v0.2, 17 s later, added `tableConstraints` (`changeDescription.fieldsAdded = ["tableConstraints"]`) and `ordinalPosition`. |
| **Finding F-2: two-pass ingestion** | Columns are written first and foreign keys in a second pass. 43 tables are still at v0.1 with no constraints, and all 43 genuinely have none (2 more v0.1 tables carry constraints). A read taken **between the two passes** would show tables without their FKs, indistinguishable from "no FKs". The adapter must record entity version and `updatedAt` per table, and the UI must show catalog freshness. Option for P1: read ingestion-pipeline run status with a credential allowed to (not available to a minimal role). |
| Timestamps available | Table `updatedAt` (catalog change time), `version`. Not available: a physical-DB observation time. Turbo EA must record its own `fetched_at` separately from catalog `updatedAt`. Neither proves current database state. |
| `entityStatus`, `sourceHash` | `Unprocessed` on all 129. `sourceHash` present (an ingestion change detector, usable as a cheap change hint). |
| Governance metadata | Owners 0 / 129, tags 0 / 129, domains 0 / 129, table descriptions 0 / 129. Supported fields, all empty in this source. |
| Routines | 0 in PG `public` (functions and procedures), 0 stored procedures in OM catalog-wide. |

### 4.5 Supported / unsupported / unknown summary (this source)

| Status | Facts |
|---|---|
| **Supported and exact** | Service / database / schema / table identity and FQN; table UUID; table type; ordered column names; native type text; precision/scale; single-column PK; composite PK and UNIQUE **membership**; FK ordered mapping (single-column, self, parallel, to-unique); entity version and `updatedAt`; paging. |
| **Supported with a rule** | Nullability: 1,978 direct. The 10 composite-PK members are NOT NULL by the SQL rule that PK columns are NOT NULL (a documented rule, not a guess). The 96 `UNIQUE`-marked columns stay **unknown**. Column order uses array order when `ordinalPosition` is absent. |
| **Unknown (must be labelled)** | Composite PK/UNIQUE column order (flag "order unverified" on every composite from OM); nullability of 96 UNIQUE-marked columns; FK optionality for 14 FKs; FK constraints during an in-flight ingestion. |
| **Unsupported by the source (must be labelled, never invented)** | Defaults (111), identity (73), check constraints (28), constraint names (465), referential actions (230), unique indexes without a constraint (3). |
| **Not present in source, needs a synthetic fixture** | Composite FK, cross-schema FK, case-colliding identifiers, quoted/dotted identifiers, views/materialized views, partitioned tables, deleted tables, multiple schemas/databases, FK to an out-of-scope table. |

**Fidelity statement for the 25–50-table pilot:** for any selection from this schema, OpenMetadata alone gives 100% of tables, columns, native types, PK membership and FK ordered mappings. The pilot is exact provided composite key order and the 96 UNIQUE-marked columns' nullability are shown as unverified/unknown. A metadata-only PostgreSQL adapter (contingency) would close every gap listed above. It is **not required for the visualizer**; whether reverse engineering needs it is decision D-3.

---

## 5. Lineage (kept separate from foreign keys)

| Test | Result |
|---|---|
| `GET /lineage/table/name/…governance_assessments?upstreamDepth=3&downstreamDepth=3` | `nodes = 0`, `upstreamEdges = 0`, `downstreamEdges = 0` |
| `processedLineage` on all tables | `false` on 129 / 129 |
| Catalog assets able to carry cross-system lineage | `pipelines` 0, `dashboards` 0, `storedProcedures` 0, `topics` 0 (`include=all`). One database service only. |
| Conclusion | **No real data lineage exists in this catalog, and none can be shown until a second system is ingested.** The 230 FKs are referential integrity inside one database, not data flow. |
| Recommendation | Controlled evidence workflow: the Data Office and DBA choose one real flow (e.g. a Digital Work table that feeds a reporting database, an ETL/integration job, or a downstream application database), ingest both ends plus the pipeline or query-log lineage into OpenMetadata, then verify direction and column mappings. **No lineage edge, pipeline or business record will be fabricated.** The Studio shows "No recorded lineage" truthfully and links to the OpenMetadata lineage page. NDMO evidence E05 stays open until then. |

---

## 6. Source code review (branch base v2.72.0)

### 6.1 What can render from transient, normalized state with no mutation

| Component | Finding | Reuse for the visualizer |
|---|---|---|
| `frontend/src/features/data-models/erdProjection.ts` | Pure `project(content: DmContent, view: DmView)` → React Flow nodes/edges. Handles are keyed by **attribute id**, so self-loops and parallel edges are keyed by relationship id. Unplaced far ends become `stub` nodes. | **Reuse as-is.** Feed it a transient `DmContent` built from the catalog graph. |
| `erdLayout.ts` | Pure `autoLayout`, `packGrid`, `estimateSize`, `placeBeside`, `freeSpot`. | Reuse for client-side "Auto-arrange" with no server `patch_view`. |
| `EntityNode.tsx`, `CrowsFootEdge.tsx` | Presentational. Callbacks come through a module-level `entityNodeCallbacks` object. | Reuse. Extend the node to show native type, "nullability unknown", namespace and external-reference styling. |
| `DataModelWorkspace.tsx` (1,159 lines) | Owns the canvas, toolbar, panels, undo/redo, commands, publish, search and validation. It fetches `/data-models/{id}`, `/content`, `/search` and posts `/commands`, `/validate`, `/publish`, `/views` (PATCH). `readOnly` already disables editing. | **Cannot host a transient graph unchanged:** it is keyed to a persisted `modelId`. Extract a presentational `ErdCanvas` (ReactFlow + node/edge types + fit/zoom/minimap + selection) used by both the workspace and the new explorer. Server search and validate stay workspace-only. |
| `panelPrefs.ts` | Writes UI preferences only (`turboea.dataModels.panelOpen/panelWidth/connectHint`) to `localStorage`. | Acceptable: no metadata payload. The explorer must write **no** source payload or layout to storage. |
| Server `semantic.py` | `ModelState`, `validate`, `canonical`, `semantic_hash`, `inverse_ops`, `plan_copy`. Pure. | The **projection to a semantic state** can be validated server-side with `validate()` without persisting, giving the preview findings for reverse engineering. |

### 6.2 What requires extension (reverse engineering, not the visualizer)

| Gap | Evidence in code | Impact |
|---|---|---|
| Logical type enum only | `LOGICAL_TYPES` = 10 values; `DataModelAttribute.logical_type` is the only type column. | Native type text (`character varying(200)`), precision/scale and length cannot be stored. Coercing to `text` is forbidden. Needs a `native_type` plus a physical-detail column. |
| Nullability is boolean, NOT NULL | `nullable: Mapped[bool]`, `nullable=False, default=True`. | "Unknown" cannot be stored. Needs a tri-state or a `nullable_known` flag. |
| Entity names unique by casefold across the whole model | `validate()` → `DM_NAME_DUPLICATE` on `e.name.casefold()`. | `Users` vs `users`, or `a.orders` vs `b.orders`, would be refused. Physical models need (namespace, exact name) uniqueness. |
| No namespace / source identity | No schema, FQN, source id, version or observed-at columns on any `data_model_*` table. | Needs `namespace` and `source_ref` on entities, attributes, keys and relationships, plus a model-level observation link. |
| Key order flag | Keys have ordered members, but no "order verified" marker. | F-1 needs `order_verified` on keys. |
| FK requires a referenced key | `DM_FK_NO_KEY` (structural). | Fine for this source: 229 FKs → PK, 1 → UNIQUE. A FK to a unique *index* without a constraint, or to an out-of-scope table, needs a boundary-stub design (plan §C). |
| Publish rules are logical-centric | Physical models skip `DM_PK_MISSING`, so a keyless table can be published. `DM_FK_TYPE_MISMATCH` compares `logical_type`. | Keep keyless allowed for physical. Compare native types for physical models. |
| Command cap | `MAX_OPS_PER_COMMAND = 5000`. | All 129 tables ≈ 129 + 2,084 + ~235 + 230 ≈ 2,700 ops: one batch. A 50-table pilot is well inside the cap. |
| Status vs approval | `status ∈ {draft, published, archived}`. Commands are blocked only on archived models; a published model still accepts commands to its working copy. | Needs a separate architecture-state axis (observed / current / target / transition) and an approval record (plan §D). |
| `inventory.py` / `inventoryImport.ts` | Name/description proposals from selected cards; default `text`/nullable, optional synthetic PK. | **Not reusable for catalog import**: its defaults would fabricate types and keys. Leave it untouched and separate. |

### 6.3 Authorization (current)

- Module permissions `data_models.view/edit/publish/export/import` live in `core/permissions.py`. Defaults: member role view + edit + export; viewer role view only.
- Per-model access (v2.72.0, `services/data_model/access.py`): `open` models follow the role permissions; `restricted` models are visible only to the owner, the people they are shared with (View/Edit) and admins. `_model(...)` enforces the level on every model route, and the list is filtered by `visible_filter`.
- Traces to cards use `CardReadScope` (`get_card_read_scope`), so hidden cards are dropped from content and export.
- `POST /data-models/{id}/validate` is a read-only POST. A "no mutation" test must therefore whitelist it rather than assert "GET only" for the workspace. The new catalog routes should be **GET-only**, so the assertion stays simple.
- **No catalog permission exists yet.** There is no OpenMetadata code at all (one mention in a comment in `data_flow_service.py`). The ServiceNow integration (`servicenow.view/manage`, `servicenow_connections` with an encrypted `{"_enc": …}` credential envelope, `httpx` client, 30 s timeout) is the closest pattern.

### 6.4 Workspace transfer (current)

- `workspace_io/sections.py` exports `DataModels` (user FKs `created_by`, `owner_id`), `DataModelShares` (by email), entities, attributes, keys, key members, relationships, FK members, traces (card FK), views, and revisions (immutable, `semantic` id-bearing, rewritten by `rewrite_data_model_revision_row`). `data_model_commands` stays behind on purpose.
- New columns on these models transfer automatically (introspection). A **new** table (observations) needs its own `EntitySection`. A catalog **connection** table must stay instance-local and its secret must never be exported (`secrets.py` rules).

### 6.5 Live UI observation (read-only)

- `/data-models` lists the three sample drafts (Customer orders, Human resources and an Arabic government-services sample), each "Logical · Draft · Revision 1", with an options menu and **New data model**.
- Human resources opens with **Department, Employee and Position** and three verbalised relationships ("reports to" is a self-relationship drawn as a loop beside Employee, plus "holds" and "works in"), PK/FK row icons, the view selector "Main", share, validate and publish controls.
- **Network on open:** apart from app-shell GETs, exactly `GET /api/v1/data-models/{id}` and `GET /api/v1/data-models/{id}/content?view_id=…`, both 200. **Zero non-GET calls.** Afterwards the DB showed revision still 1, 0 commands, 0 revisions and an unchanged `updated_at` for all three models. This is the baseline method for the "no mutation on open" test.
- No screenshots were saved: none were authorized.

---

## 7. Test strategy (for the implementation phase)

1. **No write during explore / refresh / close (backend).** (a) Route table test: every route under the catalog router is `GET`. (b) A test fixture installs a SQLAlchemy `before_flush` spy on the request session and fails if a catalog request flushes any new, dirty or deleted object. (c) Before/after row counts for every `data_model_*` table, `cards` and `relations` around explore → refresh → close. (d) The provider stub (`httpx.MockTransport`) fails the test on any non-GET method or followed redirect.
2. **No write (frontend).** Vitest with `vi.mock("@/api/client")`: through open → filter → arrange → refresh → close, `api.post/patch/put/delete` are never called. A `Storage.prototype.setItem` spy asserts no key other than the three existing UI-preference keys is written. No payload goes to `sessionStorage` or `localStorage`.
3. **No write (end to end, disposable instance).** A Playwright network listener records methods for `/api/` during an explore session (only GET allowed). DB counts are unchanged. This repeats §6.5 automatically.
4. **Normalization fidelity (pure).** Sanitized synthetic fixtures (invented names) reproducing every observed shape: alphabetical composite reorder, UNIQUE-masked nullability, missing `ordinalPosition`, `bigint dataLength=1`, keyless table, self FK, 6 parallel FKs, FK to UNIQUE, v0.1 table without constraints. Plus the **absent** shapes: composite FK, cross-schema FK, `Users`/`users`, dotted quoted names, views, partitioned, deleted, FK to an out-of-scope table, malformed or partial payloads, 401/403/404/429/5xx, timeout and a cursor loop.
5. **Parity harness (dev only, outside the app).** The Gate 0 comparison script, generalised: normalized graph vs a `pg_catalog` export, reporting supported/unsupported/unknown counts. Run it on the pilot selection before each acceptance.
6. **Import fidelity (reverse engineering).** Import → read content → canonical compare with the normalized graph on every supported field (100%), plus a second import of the same preview (idempotent: one model) and fault injection mid-apply (no partial model). The published revision hash is unchanged after a later observation.

---

## 8. Risks

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| S-1 | Evaluation bot can edit catalog metadata and see the whole catalog | High (production) | Dedicated view-only role scoped to the approved service before any non-local use. The adapter allowlists service/database/schema and never calls write or sample-data endpoints. |
| F-1 | Composite key order unreliable from OM | Medium | Store and show "order unverified". Reverse engineering refuses to treat a composite as exact unless a PG adapter confirms it (D-3). This source has 0 composite FKs. |
| F-2 | Two-pass ingestion can expose tables without FKs | Medium | Show catalog freshness (`updatedAt`, version). Refuse silent refresh into a saved model. Re-read before save. |
| F-3 | Defaults / checks / names / actions / identity absent | Low for visualizer, Medium for NDMO "technical standards" evidence | Labelled "not provided by source". PG metadata adapter is a contingency (D-3). |
| L-1 | No lineage exists | High for NDMO evidence E05 | Data Office ingests one real flow; truthful empty state meanwhile. |
| P-1 | 129 tables × up to 70 rows on one canvas | Medium | Default to the selection plus a dependency closure. Collapsed rows for stubs. Measure 129-node render (one table has 93 FK edges touching it). |
| A-1 | Explorer reveals schema metadata to anyone holding `data_models.view` | Medium | New `catalog.view` permission, default admin-only, granted deliberately. |
| T-1 | Connection table and observation table missed by workspace transfer | Medium | Explicit decisions in the plan (connection instance-local, observations transferred) and round-trip tests. |

---

## 9. Corrections to earlier assertions

| Earlier statement (Evaluation doc) | Gate 0 finding |
|---|---|
| "Shell local sockets denied and Docker engine pipe permission denied" | Superseded: shell reached 8920/8585 and Docker this session. |
| "Current observed branch is main, v2.70.0" | Local `main` is v2.70.0, but `origin/main` is v2.72.0. The feature branch is based on v2.72.0 and the live app runs 2.72.0 (migration head 1191). |
| "Temporary eval identity has default bot role (least privilege not yet verified)" | Verified: **not** least-privilege (S-1). |
| "Single PK is column.constraint" | True for single-column PKs (123). **Composite PKs (5) are table-level constraints with unreliable member order** (F-1). |
| "Constraint names and update/delete actions were not established in API" | Confirmed absent (0 of 465 names, 0 of 230 actions). |
| "Do not infer column length from dataLength alone (observed bigint dataLength=1)" | Confirmed on all 494 bigint columns. |
| "Composite FK, cross-schema reference, cursor paging, all exact names/native types/nullability … remain unverified" | Paging, names, native types: **verified 100%**. Nullability: 1,978 verified, 106 unknown. Composite FK and cross-schema: **absent from source**, fixture required. |
| "Human resources: 3 entities, 11 attributes, 3 relationships" | Re-observed: 3 entities (Department, Employee, Position), 3 relationships including the self-reference. Attribute count was not re-counted. |
| "Stored procedures: 0 (UI)" | Confirmed 0 in PG `public` and 0 in OM catalog-wide. Functions are also 0 in `public`. |

---

## 10. Owner decisions needed (smallest items first)

| # | Decision | Recommendation |
|---|---|---|
| D-1 | Provide a dedicated least-privilege OpenMetadata bot/role for Turbo EA (S-1) | Required before any shared or VPS deployment. Local development may continue with the evaluation bot under GET-only adapter controls. |
| D-2 | Who may explore the catalog | New `catalog.view` permission, admin by default, granted to named architects. |
| D-3 | Is OM-only fidelity (with labelled gaps) enough for reverse engineering, or is a metadata-only PostgreSQL adapter needed for exact composite order, defaults, checks, names and actions? | Visualizer: OM-only. Reverse engineering P0: OM-only with labels. PG adapter as P1, if the Data Office's technical-standards evidence needs those fields. |
| D-4 | Pilot table selection (25–50 plus dependency closure) | EA and DBA to name a subject area. Suggested: start from the 70-column governance table and its 9 FK targets, plus their closure. |
| D-5 | Lineage source to ingest for E05 | Data Office to name one real cross-system flow. |
| D-6 | Approval authority vs `data_models.publish` | Separate "approve baseline" permission (plan §D). |
| D-7 | Approve the plan, P0 scope, screen set S01–S08 and visualizer mode V | See the plan. |

**Artifacts:** raw comparison inputs (PG catalog CSV, OM JSON) and the comparison script are in the session scratch folder, **outside the repository**, and are not committed (they contain real table and column identifiers).
