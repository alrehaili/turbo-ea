# NDMO reverse engineering — screen designs and implementation specification

**Status:** Proposed UX, 13 Dec 2026. These are design wireframes, not screenshots of implemented features. Existing Studio is working; authenticated metadata sample and nine FK mappings passed independent database comparison. Full pilot fidelity, lineage evidence and implementation approval remain gates.

## 1. Navigation decisions

Keep Turbo EA shell and MUI, existing Data Models route and card/detail conventions. No new top-level module; no extra designer. Architecture > Modelling > Data Models (/data-models) is the single entry point. Admin > Settings > Integrations > OpenMetadata is the configuration location. Architecture > Data Layer (and Application/DataVault inventory card detail) links to existing models. Existing diagrams and reports stay separate from modeling. Technical lineage remains owned by OpenMetadata; the Studio links to source lineage without equating FK and lineage.

| Screen | Exact placement | Main user | Priority |
|---|---|---|---|
| S01 Connection configuration | Existing Admin Settings > Integrations hub, new OpenMetadata tab | Admin | P0 |
| S02 Model catalog | /data-models, extend existing page | Architect, reviewer | P0 |
| S03 Reverse-engineer wizard: source and scope | Modal or full-width route-local dialog from S02 | Architect | P0 |
| S04 Preview and create draft | Step 3/4 of same wizard | Architect | P0 |
| S05 Physical model workspace | /data-models/:id, existing workspace | Architect | P0 |
| S06 Source and lineage inspector | S05 entity panel / source toolbar | Architect, steward | P0 |
| S07 Revisions and current/target lifecycle | S05 revisions drawer / model options menu | Reviewer, architect | P0 minimum |
| S08 Data Layer & inventory context | Existing architecture Data summary and Application/DataVault cards | EA, executive, steward | P1 |

P0 includes observed baseline, published snapshot, manual target/transition draft and explicit version references. Full automated drift reconciliation, automatic write-back and advanced comparisons are P2. All wireframe names/counts not labeled confirmed are illustrative.

## 1A. NEW: Explore catalog without saving (P0)

**Owner direction raised 13 Dec:** allow generating a readable ERD directly from selected OpenMetadata assets without creating a persisted Turbo EA data model. This is a distinct, first-class workflow within the same Data Models module, not a second designer application.

From the catalog header use **Explore catalog** (view-only) alongside **New model** and **Reverse engineer** (save draft); alternatively these two catalog actions can share one dropdown to reduce header clutter. Both reuse the same source/scope picker (S03) and normalization/validation pipeline. In view mode, the review step offers **Open visualizer** rather than Create physical draft. The visualizer uses existing ERD projection/layout with a read-only adapter, not the persisted-model command engine. Do not create model/entity/attribute/relation/view/revision/inventory records or persist layout preferences tied to the observation. Fetch authorized, bounded metadata via backend reads; transient response and in-memory state only, with an expiry and explicit refresh. Do not create server-side preview rows just to visualize; a bounded ephemeral cache, if necessary, must be short-lived, access-scoped, non-durable and not presented as a saved model. Security/audit access logs may still record access metadata, not raw payload or secrets.

```text
Architecture / Modelling / Data Models / Explore catalog
Sample Service / sample_dev / public    [ VIEW ONLY — NOT SAVED ]
Source observed [timestamp]        [ Refresh ] [ Save as physical draft ]
[ Select tables ] [ Search ] [ Fit ] [ Auto-arrange ] [ Show columns ]
+-------------------+--------------------------------+-------------------+
| Selected tables   | Read-only physical ERD         | Source details    |
| [x] Assessment   |  Table A --- FK ---> Table B   | Native types      |
| [x] Users        |  Self / parallel edges         | Keys & references |
| [x] Projects     |                                | OpenMetadata ↗    |
| Dependency scope | Zoom / layout / minimap        | Lineage status    |
+-------------------+--------------------------------+-------------------+
Transient layout and filters reset on leaving; no design persisted.
```

- Zoom, pan, temporary arrangement, show/hide columns, inspection, fit, search, filter and select dependencies are allowed; semantic edits, publish, inventory creation and DDL/write-back are not. The display is read-only to both Turbo EA design records and OpenMetadata. No draft revision or fake Saved label.
- Explicit **Save as physical draft** opens the existing S04 preview/confirmation. Carry the exact current scope and verified observation identity/hash, validate expiry and source change; if expired show a fresh preview before confirmation. Only authorized editors can save. Conversion is atomic and idempotent; never imply a view refresh updates a saved draft or approved baseline. Save may carry selected transient layout into the draft after explicit confirmation.
- Visualizer is appropriate for quick exploration, technical discovery, and demonstrating the visualization capability. It is **not** authoritative historical evidence of approved As-Is architecture. For that, persist a dated observation and publish/approve a version through the design workflow.
- Add visualizer UI acceptance: one real source selection, render self and parallel FKs, inspect and arrange, refresh read-only, close/reopen; compare before/after model, entity, attribute, relation, view, revision and inventory counts (unchanged). Assert no mutation API is invoked during open/refresh/close. Verify read-only user can explore when scoped, cannot save, and no source payload is written to browser local storage or logs. Explicitly save as new physical draft and verify only that action creates one model. Both flows use identical normalized FK mapping and source access checks.

## 2. Screens

### S01 — Admin: OpenMetadata integration

```text
Admin / Settings / Integrations
[ ServiceNow ] [ OpenMetadata ] [ existing extensions ... ]
OpenMetadata               [Not configured | Healthy | Error]
Connection
Endpoint                 [ https://metadata.example.internal    ]
Authentication           [ Bearer token                     v ]
Credential               [ •••••••••••  ] [ Replace ]
Allowed services         [ + Select approved database services ]
Scope                    [ service/database/schema allowlist ]
Timeout                  [ 15 s ]       [ Test connection ]
API version: —   Last successful request: —   Last ingest: —
[ Save configuration ]       [ Cancel ]
```

Use IntegrationsHub's stable tab key, existing settings style. Test runs backend read-only metadata request; status shows API version, timestamp, auth/permission/network error. Do not echo token, connection strings from catalog, sample rows or secret fields. Source scope is enforced server-side; token replacement is masked and blank means unchanged. Permission gating and audit; no broad access for ordinary model viewers. Credentials encrypted at rest, not workspace export. Endpoint validation, approved hosts/ports and TLS except explicit loopback development. Preserve ServiceNow and extension tabs and URL navigation.

### S02 — Data Models catalog

```text
Architecture / Modelling / Data Models
Data Models       [ Explore catalog ] [ Reverse engineer ] [ + New model ]
[ Search by name ] [ Kind v ] [ Architecture state v ] [ Source v ]
+----------------------------+ +---------------------------+
| Sample Service — physical    | | Customer orders           |
| Physical  Observed draft   | | Logical  Manual draft     |
| Source: OpenMetadata       | | Revision 1                |
| Observed: 13 Dec, 21:20    | | Source: Manual            |
| Draft rev 1 | Baseline —   | | Draft rev 1               |
| [Open]             [ ... ] | | [Open]            [ ... ] |
+----------------------------+ +---------------------------+
```

Existing manual create remains primary method; reverse engineer is distinct and permission-gated. Filter semantic kind, architecture state, provenance. Use status labels with text, timestamps and separate draft/published revision. Menu: existing export/archive as permitted, new source history and Create target draft from approved version. Show empty vs unavailable and retry. If integration not configured, prompt to contact admin (admin link only for admins). An observed draft is not an approved baseline.

### S03 — Reverse-engineer wizard: source and scope

```text
Reverse engineer from catalog          1 Source > 2 Scope > 3 Review > 4 Create
Connection: OpenMetadata [Healthy]    Last checked [timestamp]
Service [ Sample Service  v ]   Database [ sample_dev v ]
Schema  [ public         v ]   [ Search tables... ]
129 cataloged tables (verified development schema UI count)
[ ] Select current page                [ ] Add referenced dependencies
[ ] Table                   Columns     PK/FK       Last observed
[ ] Table A                 ...         ...            ...
[ ] Table B                 ...         ...            ...
                Page 1 of N     [ < ] [ > ]
Selected: 0            [ Cancel ] [ Back ] [ Review selection > ]
```

Browse authorized services, databases, schemas and tables with server pagination; scope selection persists across pages. Show selected count, table/view type, metadata completeness and last observation only if known. Dependencies: explicit toggle, preview additions and bounds, no hidden cross-scope access. Select current page is distinct from selecting all results; no default all-129 import. Recommend 25–50 for initial pilot, then more subject-area views. Errors distinguish network, forbidden, missing, stale and truly empty. Show no business rows or profile results. Do not create inventory cards during browsing.

### S04 — Preview and create draft

```text
Reverse engineer from catalog               3 Review
Model name [ Sample Service - pilot physical ]   Kind [Physical / fixed]
Architecture state [Observed draft / fixed]   Source observed [timestamp]
Selected / dependencies / excluded: [calculated actual counts]
+------------+ +------------+ +------------+ +------------------+
| Tables  —  | | Columns —  | | Keys/FKs — | | Unresolved —     |
+------------+ +------------+ +------------+ +------------------+
[ Tables ] [ Constraints ] [ External references ] [ Findings ]
Finding                       Severity / impact          Action
Unresolved target              Warning / boundary        Inspect
Unsupported type               Warning or blocking       Inspect
[ ] Confirm creating a new editable draft; no live DB or cards modified.
[ Back ] [ Cancel ]                      [ Create physical draft ]
```

Backend-issued immutable or expiring preview identity/hash; no writes before confirm. Counts from actual payload only, unknown distinct from zero. Display primary/unique/FK counts, duplicate source identity, unsupported features, out-of-scope references, stale status, exact source versions. Blocking errors prevent apply; user may explicitly proceed with flagged nonblocking boundary references. Create with idempotency, progress states and recoverable retry; if interrupted, resume result rather than duplicate draft. Atomic apply; cancel before commit leaves no visible model. After success open S05; no automatic publication or inventory duplication.

### S05 — Physical model workspace (existing designer)

```text
< Models / Sample Service — physical       PHYSICAL | OBSERVED DRAFT
Rev 1 [Saved]  [Validate] [Auto-arrange] [Source] [Revisions] [Publish]
View: Core tables v   [Canvas | Entity grid]    Source observed [timestamp]
+------------------+--------------------------------+---------------------+
| Search entities  | governance_assessments         | Entity inspector    |
| Selected scope   | +----------------------------+ | [Definition]        |
| > assessments    | | PK id : bigint             | | [Attributes]        |
| > users          | | FK project_id : bigint     | | [Keys]              |
| > projects       | | FK baseline_id : bigint    | | [Relationships]     |
| [Add entity]     | +-------------+--------------+ | [Source / EA links] |
| [Import inventory]|       |         self-FK        | Native type         |
|                  |     [projects]    [users]     | Nullability / keys  |
|                  | zoom / fit / minimap          | [Open source]       |
+------------------+--------------------------------+---------------------+
```

Illustrative drawing; actual assessment column identifiers are preserved, do not rename. Reuse CanvasPalette, EntityNode, EntityEditor, RelationshipDialog, KeyDialog, erdProjection/layout, CrowsFootEdge, PanelResizer and semantic commands. Entity nodes display schema context, exact native types, PK/FK labels, required/unknown status, collapsed rows and counts. Multi-table same name must show unambiguous namespace. Show distinct parallel and self edges, composite ordered mapping; no FK guessing. Reference boundary stubs use distinct appearance and are not fabricated entities. Entity grid provides accessible bulk browse; canvas bounded by subject-area views, not all catalog tables in one view. Read-only observed source details separate from editable design. Manual inventory import remains separate. Save/change errors, revision conflict recovery, permission restrictions and no silent mutation of approved state.

### S06 — Source and lineage inspector

```text
Source & EA links            [ Open in OpenMetadata ↗ ]
Provider      OpenMetadata       Source entity ID [read only]
FQN           service.database.schema.table
Observed      [timestamp]        Catalog version [version]
Source coverage   [Known / Unknown / Unsupported]
[ Source columns ] [ Constraints ] [ EA links ] [ Lineage ]
Lineage: [ No recorded edges ]   [ Open impact analysis ↗ ]
FK relationship ≠ data lineage
EA context: Application [link existing]    DataVault [link existing]
```

Show source observation, catalog entity version and ingestion timestamp separately; actual system state is observation only. Governance fields read-only, links to OpenMetadata; model ownership separate. The initial sample had no lineage edges; show truthful empty state, not simulated flows. If catalog edge exists, label lineage direction, reported source and time. Link only approved local/allowed provider URL (no secret). EA links use existing inventory search and explicit linkage; no column card explosion. Lineage inaccessible vs no edges distinct. P0 deep link and factual status; embedded advanced graph deferred.

### S07 — Lifecycle and revision history

```text
Revisions / Architecture state                      Model: Sample Service
Approved current baseline [ v1 — approved timestamp ] [ View read-only ]
Working design            [ Draft v2 ]  [ Validate ] [ Publish for approval ]
Latest source observation [ Obs #2 — timestamp ] [ View snapshot ]
---------------------------------------------------------------
v1 Approved current         Author / approval authority / date
v2 Target draft             Derived from v1; editable
Obs #2 Observed             Source version/time; immutable
[ Create target draft from v1 ]  [ Create transition draft ]
[ Refresh source observation ]   [ View before / after ]
```

Separate axes: semantic kind (conceptual/logical/physical), architecture state (current/target/transition/observed), design workflow status (draft/published or approved by authority as defined). Do not treat latest scan or latest edit as approved as-is. The approved revision remains immutable through refresh. Refresh produces another observation; initial comparison can be manual side-by-side summary, not automatic adoption. When IT implements target changes, compare actual observation with intent and explicitly approve new baseline; previous one remains historical. Define named approver, reason, authority and date, block unauthorized publish. Existing publish must create immutable revision; whether approval requires second distinct permission/role is a design gate, not implicit authority. Show states even when no baseline exists.

### S08 — Data architecture / inventory links

```text
Architecture / Data Layer / Data Summary
Existing data architecture metrics and views
[ Linked data models ]     [ Data exchange map ]
Application / DataVault detail
Data Models
Model                         Kind      Approved baseline / observation
Sample Service physical         Physical  v1 / observed timestamp   [Open]
Business domain conceptual    Conceptual v2                        [Open]
[ Link existing model ] (authorized)
```

Contextual deep links to /data-models and /data-models/:id. Reuse DataVault database subtype and Application links, existing governed DataObjects only where justified. Existing report and card data remain authoritative; no background changes to metamodel. Do not show relationships between systems as verified lineage unless confirmed by source. Empty and error are separate. P1 after core import works; no new navigation or mass inventory changes.

## 3. Interaction / accessibility contract

- Existing MUI 6, Material Symbols, theme and dark mode; Arabic/English i18n, use logical CSS properties; technical FQNs, types, key order and digits LTR isolated. Keyboard reachable wizard, dialogs, grid, edges and focus management; no color-only status. Responsive three-panel desktop, single collapsible inspector in narrow window. Empty, loading, error, forbidden, stale, partial, offline and retry states designed for every API surface.
- Permissions enforced backend; hide or disable non-authorized actions with explanation when appropriate. Read-only model views cannot change drafts, source or approval. No raw credentials client state, screenshots or exports.
- Preserve manual modeling, existing imported inventory and existing published revisions. No automatic layout change on open; fit/auto-arrange explicit. Graph must show each relation keyed by semantic constraint id. Distinguish view remove vs semantic delete.
- P0 screenshot acceptance: S01 configured (masked), S02 list, S03 select from actual 129-table catalog, S04 preview with actual counts, S05 generated graph including parallel/self FK, S06 source and genuine lineage/no-edge status, S07 approved history and new observed snapshot, Arabic and English. No screenshots containing secrets or business rows. Mockups do not count as NDMO operational evidence.

## 4. Implementation plan (sequenced; initial 15 working days, not a commitment)

| Gate | Days | Work | Concrete completion criterion |
|---|---|---|---|
| G0 | 1–2 | Review this screen specification with owner; finish source API paging, 25–50 table parity, PK/unique/composite/optional/cross-schema and security scope. Validate current build. | Existing sample 13/13 passes; remaining cases measured or unsupported explicitly; design acceptance; no code until gate approved. |
| G1 | 3–5 | Extend semantic physical schema, stable source identity/observations, validation, external refs and revision metadata. Migrations and workspace transfer plan, tests first. | Physical semantics exact for supported metadata, all pure semantic tests pass, old models round-trip, no synthetic FK. |
| G2A | 6–7 | S01 secure admin integration and catalog read API; encrypted secret, source scope, version health, paging. | RBAC, secrets, SSRF, paging/failure tests, real local read-only GET. |
| G2B | 8–9 | S02–S04 shared source browse, transient read-only visualizer, preview/apply, transaction and audit, bounded import. | Exact pilot parity, transient visualization causes zero model writes; no pre-confirm write, retry/idempotence, no duplicate drafts or inventory. |
| G3A | 10–11 | S05/S06 reuse physical canvas in both view-only and designer modes, native attributes, self/parallel/composite keys, source/lineage indicator. | Existing workspace reused; graph, edit, validation, reload, AR/EN, no overlaps; performance measured. |
| G3B | 12 | S07 revision/current/target/transition minimum; preserve approved revisions on source refresh; S08 contextual links if time. | New observation leaves approved hash unchanged; authority and source history auditable; export/import transfer. |
| G4 | 13–15 | End-to-end QA; real pilot and evidence capture; Data Office/EA/IT review; release only on explicit authorization. | All P0 pass; known limitations documented; no unsupported claims of NDI compliance. |
| Later | — | Advanced drift reconciliation, automatic sync, larger estates, other dialects, embedded lineage and controlled catalog write-back. | Separate scope, approval and security assessment. |

### Code placement — proposed extension, not a second application

- Existing frontend files: frontend/src/features/admin/IntegrationsHub.tsx (stable built-in OpenMetadata tab; preserve existing extension selection); add a proposed OpenMetadataAdmin.tsx. DataModelsPage.tsx (S02 and wizard launch); proposed ReverseEngineeringWizard.tsx and child step components in frontend/src/features/data-models/. DataModelWorkspace.tsx, EntityNode.tsx, EntityEditor.tsx, RelationshipDialog.tsx, KeyDialog.tsx, erdProjection.ts, erdLayout.ts, CrowsFootEdge.tsx for physical metadata and source UI; use existing panels and routes. Existing Application/DataVault card views and Data Summary contextual links; inspect actual integration point first. All new public interfaces in src/types/index.ts, use api/client and existing i18n. No new UI library.
- Backend: extend existing backend/app/models/data_model.py, backend/app/services/data_model/{semantic,service,store,inventory}.py where applicable; introduce source-neutral catalog provider interface and OpenMetadata adapter under services/data_model/ (proposed, names finalized at G0). Extend existing backend/app/api/v1/data_models.py and use appropriate integration/settings domain for config; register new routers if any. Follow core/permissions.py with explicit least privilege; every mutating endpoint guarded. Source connector is server-side, read-only and secrets encrypted. Use SQLAlchemy ORM, Alembic, workspace_io/sections.py and secrets.py when needed, test export/transfer; generate docs/api/openapi.json. No application raw SQL; PostgreSQL catalog queries are only independent evaluation probes.
- Tests: existing data-model semantic/API and frontend suites, network fixture adapter tests, permission and source scope, migration/round-trip, idempotent apply, role/UI routing, Arabic and English, accessibility, actual E2E on verified disposable DB. Ruff format/check before any approved commit; no commit/push/deploy or production DB migration without owner approval.

## 5. Owner decisions before implementation

1. Approve placement (one Studio), distinction between observed and approved baseline and proposed eight screens.
2. Approve first release P0 and P1 conditional scope; defer P2 automation.
3. Confirm authority for model approval versus publish permission and scope of the 25–50 table pilot.
4. Confirm OpenMetadata role scope/security and complete source fidelity sample. Do not manufacture lineage to satisfy documentation.

See [evaluation](NDMO-Reverse-Engineering-Evaluation.md) and [Claude handoff](NDMO-Reverse-Engineering-Claude-Prompt.md). The earlier [general designer UX proposal](DataModelDesignerUX.md) remains useful for interaction details; this document is authoritative for reverse engineering screen placement and flow.
