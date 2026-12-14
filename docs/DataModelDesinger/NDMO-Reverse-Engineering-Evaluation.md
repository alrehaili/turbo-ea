# Data Architecture and Reverse Engineering — Evaluation (13 Dec 2026)

**Decision gate:** Evaluation only. Proposed direction is conditional on completing authenticated API/DB comparison and live Studio verification. No code, migrations, metamodel or business records were modified. One temporary evaluation bot was created with the owner's explicit authorization.

## Gate 0 continuation — authenticated API and independent PostgreSQL sample

Postman Local Vault entry was configured with allowed domain `http://localhost:8585`, and a local GET request uses `{{vault:OpenMetadata JWT Token}}` as its Bearer Token (never the literal credential in the request). HTTP 200 observed twice, 25–67 ms; expanded assertions passed 13/13. Request remains open in Postman as a local unsaved tab; no external publication. DBeaver existing authorized localhost connection was used, enabling its Show all databases display setting, and the SQL console was scoped to `public@sample_dev`. No credentials were saved by this evaluation, business records were not queried, and no database writes were made.

| Independent compare | PostgreSQL catalog | OpenMetadata live | Result |
|---|---:|---:|---|
| Public regular/partitioned tables | 129 | 129 cataloged tables (UI) | Count match, identities not yet exhaustively compared |
| Public views/materialized views | 0 | No distinct view count yet | DB verified |
| Public stored procedures | 0 | 0 (UI) | Count match; functions not measured |
| Sample table columns | 70 | 70 (API) | Count match |
| Sample primary key | 1 (`id`) | 1 (`id` from column constraint) | Match |
| Sample foreign keys | 9 | 9 (API) | Count and all nine source/referenced-column pairs match, zero extras |

Live JSON contract: table `id`, `fullyQualifiedName`, `version`, `updatedAt`, `tableType`, `columns[]`; column shows `name`, `dataType`, `dataTypeDisplay`, `dataLength`, `fullyQualifiedName`, `constraint` (PK represented on column). `tableConstraints[]` has `constraintType: FOREIGN_KEY`, `columns[]`, `referredColumns[]` (fully qualified column names), `relationshipType`. The observed test table had six separate FKs to one target, a self-FK and two other target tables; all nine map exactly to independent `pg_constraint` + ordinal `conkey/confkey` and `pg_attribute` metadata. Do not infer column length from `dataLength` alone (observed bigint had dataLength=1); use dialect-specific display/native type and confirm precision, defaults and nullability. Constraint names and update/delete actions were not established in API; do not invent them. Composite FK, cross-schema reference, cursor paging, all 70 exact names/native types/nullability, broader table coverage, latest runtime version/migration head and actual cross-system lineage remain unverified. Gate 0 materially advanced, **not yet a full fidelity or compliance sign-off**.

## Gate 0 continuation — 13 Dec 2026, after application restart

This section supersedes the earlier live-availability observations below; the previous findings remain as historical context. No application data, code, permissions or migrations were changed in this continuation.

| Check | New observed result | Gate status |
|---|---|---|
| Data Models route | Live Architecture → Modelling → Data Models works on port 8920. Three existing logical draft samples (Customer orders, Human resources, and an Arabic government services sample), all revision 1. | Availability passed |
| Studio ERD | Human resources opened with 3 entities, 11 attributes, 3 PK/FK relationships including an Employee self-reference; relationship sidebar, inventory import, zoom, arrange and publish controls visible. Validate returned “No findings.” Existing model was not edited or published. | Read/validation passed; full CRUD, publishing, migration head and running version parity not yet verified |
| OpenMetadata catalog | Sample Service development database public schema shows 129 cataloged tables, 0 cataloged stored procedures, deleted tables excluded. These are UI catalog counts, not PostgreSQL parity. Sample table still shows 70 columns and nine FK icons. | UI verified; API/DB comparison pending |
| Lineage and impact | Sample table lineage graph shows the base node only, no visible edges; downstream impact count 0, “No data available.” Foreign keys do not establish data lineage. This is one sample, not an estate-wide conclusion. | Actual cross-system lineage proof missing |
| OpenMetadata API | Previous evaluation bot token explicitly expired at 21:00 Saudi time; Postman local vault is open and empty. No usable scoped credential configured; user asked to prepare a read-only authenticated GET without sharing token in chat. | Blocked |
| Direct PostgreSQL | Shell local sockets denied and Docker engine pipe permission denied. The only preconfigured DBeaver connection targets a different database than the development catalog; no query executed. | Blocked until correct development DB connection is available |

**Updated decision:** Existing Studio is a viable visual foundation; do not replace it merely because the older deployment lacked the route. The 129-table catalog is a realistic pilot source, but begin with 25–50 selected tables and dependency closure. No physical import or cross-system lineage completeness claims until authenticated API shapes and independent database metadata are reconciled. Keep the implementation gate closed and preserve existing drafts.

## 1. Executive decision

Extend the existing Data Model Studio, using OpenMetadata 2.1.1 as a read-only discovery provider and Turbo EA as the design/approval repository. Store a selected, timestamped observation in a dedicated semantic model snapshot; link important EA inventory cards explicitly. Do not replicate the entire data catalog as cards, do not make each physical column a card, do not use name similarity as identity, and do not silently overwrite approved models. ChartDB remains a contingency only if the existing semantic engine cannot meet the time/accuracy gate. Deployable DDL and automatic write-back are out of scope.

## 2. Evidence and access checklist

| Component | Evidence | Status |
|---|---|---|
| Repository | F:\Dev\turbo-ea, main, VERSION 2.70.0, originally clean | Confirmed |
| Turbo EA live | Port 8920, Demo Admin dashboard 286 cards; 15 Data Objects, 78 cross-layer links, zero intra-data links | Confirmed |
| Studio live | Architecture menu missing Studio; /data-models redirects to dashboard, despite route and nav in checkout | Blocked: build/permission mismatch, exact cause unverified |
| OpenMetadata | Actual authenticated Explore and table schema UI; GET /api/v1/system/version returns 2.1.1 | Confirmed |
| Sample Service | PostgreSQL service/catalog visible, development database/schema, real metadata not business records | Confirmed catalog only |
| API | Direct GET table name without bearer returns 401 Token not present; no valid JSON table payload yet | Partial |
| Postman | Running; local vault locked; authorized temporary one-hour non-impersonating evaluation bot created, default bot role assigned (least privilege not yet verified) | Blocked on vault, role validation |
| PostgreSQL direct metadata | Shell executor network probes could not reach local services; no DB catalog comparison yet | Blocked |
| NDI | Cover Version 2.0 Nov 2026, full DAM p50–54 & p169–177 reviewed; original filename misleading | Confirmed |
| Semantic tests | 46 pure tests passed with --noconftest, no DB access | Confirmed |
| Frontend tests | 221/221 passed (15 files) using NODE_OPTIONS=--no-experimental-webstorage on Node 26.15.0; first default run 143 pass/78 fail due to missing localStorage; no source edits, react act warnings | Confirmed automated, not UI |

## 3. Existing source and metamodel assessment

- `backend/app/models/data_model.py`: normalized semantic entities, attributes, ordered PK/alternate keys and ordered FK members, min/max, identifying relationships, explicit card trace, layout-only views, immutable revision rows and idempotency log. Native physical metadata fields are absent: schema/name case, dialect/raw types, precision, scale, defaults, constraints beyond keys, source IDs/timestamps. `semantic.py` enforces a small logical type enum and case-insensitive global entity name uniqueness. This cannot accurately represent arbitrary PostgreSQL physical models without extending the semantic contract. Do not coerce unsupported types to text or manufacture PKs. Physical models must allow keyless tables/views and preserve unknown values distinctly.
- `service.py`: command endpoint locks the aggregate, checks expected revision and idempotency, validates whole model, persists diff, returns inverse, caps 5,000 ops; cached semantic state keyed by revision. Publish validates and creates canonical hash snapshot, status published, but commands only block archived models. Distinguish mutable draft from published revision, not status alone. Existing revision endpoint can retrieve historical records. Add clear reference/approval state for as-is, target, transition instead of treating latest working copy as current approved state.
- `inventory.py`: selected active, readable cards, max 50; finds connected DataAttribute cards by either relation direction (not restricted to a specific relation type); omits hidden attributes; proposal only returns names/descriptions, dedup by card id. `inventoryImport.ts`: default text/nullable, optional synthetic PK, explicit `realizes_concept` trace. No database-relationship or native type reconstruction. Reuse preview/pattern/command pipeline, not mapping assumptions. Keep existing manual inventory import behavior separate.
- `DataModelWorkspace.tsx`, `EntityEditor`, `RelationshipDialog`, `KeyDialog`, `erdProjection`, `erdLayout`, `CrowsFootEdge`: existing UI provides canvas, column handles, editing, auto-arrange, undo/redo, search, view display, revision conflict handling. Source and unit tests support these claims; live Studio not yet tested. Existing real sample includes self-referencing and multiple FKs; verify both imported and editable/renderable (current UI tests mention no self connection when drawing manually).
- `DataModelsPage.tsx`: model list/kind and export. /data-models route & nav configured with `data_models.view`. No live navigation on observed build. Check running version, frontend artifact, permission/bootstrap and migration head before deployment; don't diagnose solely from redirect.
- Seed `DataObject` = enterprise business data objects, `DataAttribute` = meaningful data-element definitions, `DataVault` with existing database subtype = database/storage. NORA layer uses DataObject, DataAttribute, DataExchange, DataVault; existing app/data, object/attribute, vault/location and app/vault relations. No confirmed separate DatabaseTable or DatabaseSchema type; avoid adding/hiding existing types without dependency map. Existing `relDataObjectToAttribute`, `relAppToDataVault` and `relDataVaultToDomain` (target DataObject) warrant preserving semantics. `seed_nora_domain_relations.py` adds domain links. Technology database engine differs from database instance.
- `data_flow_service.py` traverses active readable inventory, grouping Data Objects by domain and adjacent apps/interfaces/components. Current adjacency is undirected, does not establish actual directional lineage. DataExchangeMapReport displays source/exchange/object/storage/target as a report, not a native ERD or verified query lineage; report API errors are swallowed into an empty state, confusing unavailable vs no flows. Add visible errors and provenance. No OpenMetadata integration found in backend/frontend (only references in docs and comment).
- Permissions `data_models.view/edit/publish/export/import` via dependencies; trace visibility uses CardReadScope. Model summary/search access is module-level; evaluate catalog metadata visibility and whether model-level scope is needed before organizational use. No browser token exposure. Workspace IO has existing model entity sections and remap hooks; any new model columns, source refs, observations and audit settings must round-trip, with secrets excluded using secrets.py. Follow AGENTS.md, not old POC limitations.

## 4. Actual metadata sample and completeness

OpenMetadata UI showed a Sample Service development table with 70 columns and nine explicit FK constraints, including a self reference and several FKs to the same user table, and others to project/department tables. It showed native PostgreSQL bigint, integer, boolean, text, varchar(200), timestamp without time zone and not-null/FK indicators. Pipeline health was recent and healthy. Table and visible column descriptions, ownership, domain, tags/glossary were absent on this sample. These are sample observations, NOT catalog coverage counts or DB reconciliation. No actual business data retrieved.

| Item | Observed | Further validation |
|---|---|---|
| Service, DB, schema, table, column FQN | visible in hierarchy | list all with paging; preserve exact case and escaping |
| Table UUID and column identity | not yet retrieved from API | stable service-instance + UUID + column identity; rename ambiguity |
| Native data type/length/nullability | visible | compare to pg_catalog, preserve unknowns |
| FK mappings | 9 sample | compare ordered child/referenced columns, self/parallel/composite/cross-schema |
| PK, alternate/unique, precision/scale, defaults, checks, views | not confirmed | count and compare actual catalog |
| Stored procedures/functions | not confirmed | discover list, document whether connector supports them; no bodies/secrets |
| Descriptions/ownership/steward/tag/glossary/domain | sample mostly absent | calculate per-field completion; no inference |
| Table and column lineage | tab exists, no edges verified | use real multi-system flow and confirm upstream/downstream; FK is not lineage |
| UpdatedAt, last ingestion and observedAt | entity UI shows healthy recent ingestion | distinguish catalog update from physical DB observation and retrieval timestamp |

## 5. API contract test matrix (read only)

2.1.x docs: https://docs.open-metadata.org/v2.1.x/api-reference/data-assets/tables . Installed contract, not docs alone, controls mapping. Use scoped bearer token via **local vault**, never save raw token in synced request, screenshots, logs, source, export. Temporary eval identity has default bot role; review policy and replace with verified read-only role before use if necessary. No impersonation. Production dedicated read-only role, expiring rotation, scoped to approved catalog resources, no sample data, profiling queries, connection secrets or write privileges. Revoke/expire temporary credential after test.

| GET endpoint (prefix /api/v1; query parameters to verify) | Test status/acceptance |
|---|---|
| /system/version | 200 observed, 2.1.1 |
| /tables/name/{encodedFQN} without token | 401 observed |
| /services/databaseServices | pending; service identity/type only; don't request connection details |
| /databases and /databaseSchemas | pending; filter approved service/database, follow paging.after until complete |
| /tables?databaseSchema=...&limit=...&fields=... | pending; counts per schema, cursor repeat protection, filter deleted |
| /tables/name/{encodedFQN}?fields=tableConstraints,owners,tags,domains | pending authenticated; inspect columns, tableConstraints, referenced FQNs/ordinal, version/updatedAt |
| /tables/{id} | pending; identical FQN & keys for same UUID |
| /tables/{id}/versions | pending; interpret version/updatedAt, not ingestion timestamp |
| /lineage/{entity}/{id} or /lineage/{entity}/name/{fqn} | pending exact live contract; scoped upstream/downstream and column mappings |
| stored procedure listing | pending exact installed contract; metadata only |

Database compare: DBA-approved read-only connection, read PostgreSQL catalog (information_schema and pg_catalog); inventory regular/view/materialized tables, column order and format_type, nullable, PK/unique and FK using pg_constraint conkey/confkey ordinal mapping, cross-schema references, composite key order, no business rows. Compare exact scope/time, count matched, missing, extra, unsupported, mismatch by field and constraint. No invented result. Do not label source completeness if source scan incomplete. Use fixture from sanitized metadata only; no sensitive names or raw JSON in git. For each field compare denominator with applicable source objects and calculate percentage; mark unavailable rather than zero.

## 6. NDI v2.0 compliance matrix (p50–54,169–177)

| Question / level | Required evidence scope | Proposal and gap |
|---|---|---|
| MQ1 L1 | report of actual DAM practices | Data Office prepares practice register; not verified |
| MQ1 L2 | approved DAM plan with milestones/resources/budget | Data Office leads; EA and IT align, not verified |
| MQ1 L2 DAM.3.1 | approved current/technical architecture, 3 model levels, processes, key components, data flow/lineage | Studio + EA inventory + OM; baseline actual and approve, pilot is not enterprise-wide coverage |
| MQ1 L2 DAM.3.2 | approved target architecture with 3 levels, target processes/components/flows/lineage | target designs not auto-generated from live DB; approval pending |
| MQ1 L2 DAM.3.3 | gap assessment current vs target | manual comparison/report initially; roadmap |
| MQ1 L2 DAM.1.1, DAM.2.1 | approved EA framework, DAM policy (all authority/ownership/version/control and alignment details) | reuse approved NORA/EA framework and policy; Data Office owns DAM policy, verify versions |
| MQ1 L3 | implementation progress percentages, EA framework implementation sample or national certificate | evidence actual plan achievement and sample, not tool install |
| MQ1 L4/5 | KPI report/indicator cards, periodic reviews, architecture change process, change control, SDLC checkpoints | later maturity; operating procedures needed, separate from tech |
| MQ2 L1 | current model/flow procedures, conceptual/logical models, lineage aligned to business | pilot evidence with business validation |
| MQ2 L2 DAM.3.4,3.5 / process | approved DAM procedures/RACI, neutral Big Data/data lake requirements and partition strategy including real-time/batch | Data Office and IT documentation, tool cannot replace |
| MQ2 L2 DAM.4.1 | selected standard notation in all three levels across SDLC | document Crow's Foot/UML convention; validate representative models |
| MQ2 L2 DAM.7.1 | DAM register for projects, references, designs | existing projects/docs and Studio revision register; register approved |
| MQ2 L2 | technical standards/best practices | approved naming/types/keys/deployment/optimization standard |
| MQ2 L3 | implemented data integration pattern diagrams | data exchange map + directional flows and operational proof |
| MQ2 L3 DAM.4.2 | architecture visualization and flow diagramming; drawing/edit objects/attributes/relationships, RE; maintained flows and impact | Studio + OM pilot; RE gap primary; true lineage not verified |
| MQ2 L3 | proof catalog updated based on new/updated models, logical glossary/technical links and SDLC usage | controlled Data Office catalog update + revision link and confirmation; ingestion alone is not evidence of approved model alignment |
| MQ2 L3 | 3 samples applying predefined standards | use three distinct reviewed models/screenshots and validation records |
| MQ2 L4/5 | approved KPI indicator report and continuous improvement including automation, periodic review, results and mechanisms | future, no claim of compliance |

## 7. Alternatives and architecture decision

| Option | Accuracy | Deadline | UX/scale | Long-term/security | Decision |
|---|---|---|---|---|---|
| Inventory-first replicate all | duplicates granular metadata, current import lossy | slower | noisy thousands of cards | stale/conflicting sources, heavy sync | reject as default |
| Direct OM live designer | reflects most recent scan, source outage impacts model | fast prototype | easy browse, no durable baseline alone | violates approved state boundary if live overwrite | reject alone |
| Hybrid observation + existing semantic Studio + selected EA trace | exact source contract, explicit unknowns | achievable if fidelity spike passes | scoped views, no inventory explosion | read-only source, immutable approved design, reusable | recommend |
| Direct PostgreSQL scanner | DB actual structure, strong completeness | medium | added credentials and connector maintenance | use only when OM missing explicit constraints or stale; metadata-only | contingency adapter, not default |
| ChartDB fallback | evaluates actual fidelity; extra tool | possible time-boxed stopgap | split UX | maintenance/approval/evidence duplication | only if failed IP gate |

Inventory: reuse DataVault(database) for database instance; link application/tech via existing metamodel. Schema is structured namespace in observed semantic records, not card unless business governance independently requires it. Table is physical model entity with source reference; optional selected business-critical table inventory card only if documented EA reporting demand; use approved subtype or new metamodel type via admin API/seed after dependency review, never hardcode. Columns remain normalized attribute rows under entity (structured metadata, not per-column card), while governed conceptual data elements use existing DataAttribute card when independently warranted. Explicit mapping conceptual DataObject ↔ logical entity ↔ one or more physical entities; keep distinct physical tables even matching names. Add cross-model trace only by approved mapping if not possible with existing EA card trace. Preserve provider-specific IDs, service instance, exact FQN and scoped key; model source and design IDs separate. Imported source snapshot is a timestamped observation, not the live DB; preview is immutable or short-lived with hash and commit guard. Native type length/precision/scale/nullability and constraint metadata in data model domain; validation must not infer confirmed FKs from names. Separate FK structural relation, data flow/lineage edge and EA dependency. Relationship cardinality derives from null semantics/unique constraint only when verified; mark optionality unknown when incomplete. Scope selection may omit referenced tables, show external references/unresolved list; never silently drop/guess or create synthetic key.

## 8. UX recommendation

Update: provide a first-class Explore catalog (read-only Data Model Visualizer) option, sharing source browse/normalization/ERD rendering with reverse engineering. Transient preview is not persisted; only explicit Save as physical draft enters the persistent designer. See UI-UX section 1A; no automatic model/inventory or source writes, and no implication that transient metadata is approved As-Is architecture.

Dedicated UX screen designs and implementation placement are in [NDMO-Reverse-Engineering-UI-UX.md](NDMO-Reverse-Engineering-UI-UX.md), including eight wireframes, screen-level actions, lifecycle, Arabic accessibility, P0/P1/P2 priorities, code placement and G0-G4 gates. The designs are proposals, not screenshots of implemented functions.

- Admin > Integrations > OpenMetadata: connection endpoint, service/account secret via encrypted settings, test and health, permission, allowed service scopes, timeout, version, last ingestion and last successful fetch; not visible to nonadmin. Enforce SSRF/egress allowlist, TLS for non-local, reject unsafe redirects, redact secrets, no arbitrary connection endpoints from user roles. No credentials in frontend.
- Architecture > Data Model Studio: create manual, import inventory (existing), reverse engineer from catalog (new). Select service/database/schema, search/paginate tables, show dependency closure toggle, metadata coverage/constraints/unresolved counts, explicit select and preview. Server-issued preview identity/hash, expiry, atomic apply creating a new draft. List of models shows type, state, source, observation and approval date. Reuse MUI, API client and React Flow, bilingual AR/EN, native identifiers LTR, RTL controls. Display compact table nodes, PK/FK badges, expanded native details, filter focus and auto layout; multiple views, no baseline mutation. Error vs empty, loading/progress/cancel, 401/403/404/timeout/partial ingest distinct. No automatic mass import. Limit scope per view and import jobs; large data needs paging/search, not all cards rendered.
- Model details: current working draft vs published revision, observed snapshot/source version, explicit save and approver; manual refresh to new observation then compare or import draft, no silent replacement. Initial minimum: capture and preserve before/after with manual comparison; later full drift diff, rename review, sync history. Use existing revision hash, audit and export/transfer. Links to OM lineage and glossary; show verified source lineage separately from design navigation.
- Inventory DataVault/Application: link to approved model and observed source (read-only). Data layer and Data Exchange Map: clear no data vs API error; only explicit direction; show evidence sources. Use existing architecture layer, avoid second navigation tree.

## 9. Implementation schedule (2–3 weeks) and gates

| Time | Scope | Gate |
|---|---|---|
| Days 1–2 | Correct live build, authenticated API sample incl. FKs, exact PostgreSQL catalog parity, verify lineage and read-only permissions; physical semantics spike; sample source selected | G0: source fields and constraints measured, decision approved; stop if no fidelity |
| Days 3–5 | Native type, qualified identity and source provenance extensions; model command/validation/roundtrip, explicit unknown and external reference semantics | G1: PK, unique, composite FK, parallel FK, self, cross-schema exactness, no invented constraints |
| Days 6–9 | Admin integration, safe paged retrieve, scoped preview+apply; import to semantic Studio, no required inventory duplication | G2: actual pilot exactness, idempotence, failure atomicity, permissions; secret redaction |
| Days 10–12 | Live UI: inspect/update, auto layout, save, reload, publish; separate observed vs baseline; diagram/report export and lineage link | G3: desktop tests on correct build, approval snapshot unchanged by refresh, perf budgets |
| Days 13–15 | EA/Data Office/IT jointly activate; three model standards samples, actual cross-system lineage evidence, catalog model alignment, current/target approvals and gap report | G4: evidence reviewed and signed, release only if reliable |
| After deadline | Advanced drift diff and reconciliation, automation, broad dialects, large-scale performance, richer cross-model traces, catalog write-back only after explicit security/governance decision | separately prioritized |

## 10. Acceptance and test cases

1. API list pages exhaustive, dual service same FQN, quoted names and punctuation, 401/403/429/500, timeouts, partial and stale pipeline clearly flagged; no credentials persisted plaintext or logs. Security test read-only bot cannot mutate or see out-of-scope assets, sample data or secret configs.
2. DB parity for selected pilot: 100% of supported source tables/columns/PK/FK ordered pairs/native types/nullability verified at matching ingestion time; 0 fabricated keys/edges; count every unsupported/unknown explicitly. Check no PK, composite unique, mixed nullable FK, self-FK, 2+ FKs same pair, cross-schema same table name, view, unsupported type, referenced target outside scope, incomplete source. Preserve FK constraint IDs/names, ordered mapping and data type exactly; do not mislabel referential FK as lineage. If unsupported physical data blocks pilot, stop and choose constrained fallback or adapter.
3. Preview selection and confirm: no writes before confirm, hash expiry, source/fetch version preserved; invalid model leaves no partial draft; repeat/timeout retry idempotent, no duplicate, no automatic inventory side effects. Existing manual import unaffected. Command revision conflict 409, undo/redo, layouts separate, publish permissions audited.
4. Existing Studio live: create/edit objects, attributes and keys; edit relationships; baseline save/reload/export/import preserves graph; view auto-arrange no overlaps for selected scope; self/parallel FKs distinctly visible. AR and EN keyboard navigation, narrow desktop panel, errors surfaced, no overlapping nodes/hidden buttons; check UI screenshots of actual authorized pilot, redact.
5. Historical integrity: published v1 snapshot/hash unchanged when observed metadata refreshes; new target/transition draft and approved v2, explicit approval owner/date; prior revision retrievable; test restart and workspace round-trip with remapped EA card refs and excluded encrypted secrets; if model transfer format changes incompatibly bump schema. Distinguish published baseline from working model status.
6. Performance: pilot 25–50 tables visible view and realistic database size; staged imports bounded, 100-entity view p95 <2s; search <500ms p95 locally, edit <500ms p95 in normal model; measure 500/1000 entities and 10K+ attributes stress with real metadata shape, avoid all-at-once canvas and giant batches. Targets proposed, not measured today; previous POC bench indicated possible command latency at large size; retest current cache under load.
7. Regression: pure semantic/15 frontend suites, existing database model API & inventory/permission/transfer tests on verified disposable database (fixtures drop tables; NEVER point at live data), openapi generated, Ruff lint/format, typecheck, translated strings. API auth tests and browser E2E for pilot. No commit, merge/push, migration on non-test DB or release before approval.

## 11. Organizational operating model and evidence

Data Office accountable for DAM policy, plan, catalog, metadata stewardship, classification, lineage and NDI submission; Digital Transformation/EA accountable for enterprise architecture design process, NORA mappings, review and approved EA artifacts; DBA/IT responsible for accurate deployed structure, ingestion and change implementation; application owners confirm system scope/producer-consumer; data owners/stewards validate glossary/business definitions and quality; authority holder approves enterprise current/target architecture and DAM plan as required, not automatic role inheritance. No assumption that DT GM manages Data Office.

Workflow: Data Office identifies pilot and data owners → IT/DBA ingests schema and validates constraint accuracy → EA selects data model scope and generates observed physical view → business/steward validates logical and conceptual interpretation → EA reviews and documents application/data/flow architecture → named authority approves baseline with version/date → IT changes under SDLC, target/transition model approved in change gate → real change observed/refreshed, reviewed vs intent, new approved baseline → Data Office updates catalog from reviewed model (manual controlled workflow sufficient for initial scope) and retains proof. Technical lineage is maintained in OM, with actual examples and impact review, not based solely on FK edges.

Evidence index: E01 tool/version and roles; E02 metadata ingestion plus DB parity summary and actual reverse-engineering import preview; E03 editable ERD (three levels across current and target with trace mappings), save/reload/revisions; E04 data/integration pattern diagram with source→interface→target and operational proof; E05 OM cross-system lineage and impact analysis with actual mapped sources/targets; E06 three separate models validated against approved technical standard; E07 catalog update proof referencing approved design version, glossary and technical attributes; E08 approved DAM plan/policy/EA framework and architecture reports; E09 current-target gap assessment and progress percentages; E10 register/change procedure/approval; E11 QA report. Mark tool-in-use evidence for DAM.4.2 separately from full DAM domain coverage. No screenshots of credentials or business data; redact identifiers where required. Data Office validates against acceptance checklist before upload.

## 12. Blockers and decision gate

- Authenticated API and DB parity remain unverified. Do not finalize adapter JSON mapping or claim complete ingestion or lineage yet. Local shell network inaccessible; browser available. Use Postman Local Vault unlocked by owner; temporary bot role must be checked.
- Live Studio not visible on 8920, even though code route/nav exists. Confirm running build/version/permissions and test correct latest build. No deployment was attempted.
- Need exact target database coverage and approved NDMO evidence scope from Data Office. Pilot does not establish enterprise-wide compliance.
- Recommendation is conditional, not approval to implement. User must agree direction after seeing findings; Claude must report G0 facts and obtain approval before code or migration. If one or both blockers persist, report and keep implementation gated; don't invent results.
