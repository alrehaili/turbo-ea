# Data Model Designer architecture proposal

12 December 2026 · proposed, not implemented · baseline and evidence in [evaluation](DataModelDesignerEvaluation.md).

## Decision and boundaries

Adopt a specialized modeling domain inside Turbo EA, with shared authentication, MUI shell, API client, permissions, audit, repository context and transfer infrastructure. Prefer the installed React Flow library behind a renderer adapter, subject to POC. Do not store authoritative entity definitions in DrawIO XML, React Flow node data, or OpenMetadata cache payloads.

Metamodel configuration remains data-driven for EA card types, fields and relationships. Typed domain tables enforce modeling invariants, in the same broad way specialized platform modules have domain persistence. Do not hardcode new EA card types to make the editor work. Administrators select mappings to existing suitable types; optional defaults would be seed/config data and guarded migrations, with no existing-record conversion without approval.

```mermaid
flowchart TB
  UI[Data Models workspace: canvas, grid, inspector] --> Commands[Semantic command and undo layer]
  UI --> RA[Renderer adapter]
  RA --> RF[React Flow candidate]
  Commands --> API[Authenticated model API]
  API --> Auth[Permission and object scope checks]
  API --> Domain[Model service and validator]
  Domain --> DB[(Model domain tables and revisions)]
  Domain --> Bridge[EA mapping service]
  Bridge --> EA[(Existing cards and relations)]
  Domain --> Audit[Audit and committed change events]
  UI --> Views[Presentation API]
  Views --> DB
  Worker[Read-only metadata ingestion worker] --> OM[OpenMetadata API]
  Worker --> Obs[(Observed snapshots and external references)]
  Domain --> Obs
```

The renderer receives resolved read models, emits user intents, and has no authority to infer or persist a key. Reuse canvas controls and pure geometry helpers only after proving they do not depend on EA card dimensions/layer assumptions. Keep `LayeredDependencyView.tsx` and DrawIO APIs outside the domain service.

## Domain model and identity

Proposed names are illustrative; table count and revision representation require an ADR after POC.

| Aggregate/object | Meaning and constraints |
|---|---|
| Model | Stable UUID, name, owner/security scope, model kind (conceptual/logical/physical), architecture state, lifecycle, baseline links and revision pointers. |
| ModelRevision | Revision UUID/number, predecessor, author/time, schema version, validation report and immutable published state. Working draft is explicitly mutable with a monotonic revision token. |
| Entity | Stable semantic UUID within a model lineage; business definition and logical name. Revision rows carry its content; renaming never changes identity. Physical table is a distinct realization. |
| Attribute | Stable UUID, owning entity UUID, order, definition, logical type/parameters, nullability; no label-based reference. |
| Key / KeyMember | PK, candidate or alternate unique key; ordered members; at most one PK per entity per revision; no duplicate members. |
| Relationship / Endpoint | Stable UUID, semantic role names, each end min/max, identifying flag; two distinct relationships can connect the same entity pair. Self-relations supported. |
| ForeignKey / FKMember | Referenced unique key and ordered local-to-remote attribute pairs. FK arity must match key; all attributes belong to the correct endpoint entities and revision. FK is not merely a drawn line. |
| SubjectAreaMembership | View-independent grouping; an entity can participate in several subject areas without cloning. |
| Generalization | Later: super/subtype mapping, completeness/disjointness. Do not encode inheritance as an FK without an explicit transformation. |
| PhysicalSpecification | Later: dialect/version, databases/schemas/tables/columns, physical types/defaults/checks/indexes and ordered columns. Object identities distinct from logical entities. |
| TraceMapping | Typed many-to-many mappings: conceptual-to-logical, logical-to-physical, entity-to-card, attribute-to-external-column. Includes rationale, status, author and revision provenance. |
| ModelView / ViewElement / ViewEdge | Position, size, visibility, collapsed rows, row ordering overrides, routing and viewport; references semantic IDs. Deleting a view element does not delete semantics. |
| ExternalConnection / ExternalAsset / Observation | Connection UUID plus provider identity; asset identity and display FQN; immutable observed snapshot/time/version and collection completeness. Credentials stored separately. |

```mermaid
erDiagram
  MODEL ||--o{ REVISION : has
  REVISION ||--o{ ENTITY_VERSION : contains
  ENTITY_VERSION ||--o{ ATTRIBUTE_VERSION : defines
  ENTITY_VERSION ||--o{ KEY_VERSION : owns
  KEY_VERSION ||--|{ KEY_MEMBER : orders
  REVISION ||--o{ RELATIONSHIP_VERSION : contains
  RELATIONSHIP_VERSION ||--o| FOREIGN_KEY : realizes
  FOREIGN_KEY ||--|{ FK_MEMBER : maps
  REVISION ||--o{ MODEL_VIEW : presents
  MODEL_VIEW ||--o{ VIEW_ELEMENT : positions
  ENTITY_VERSION ||--o{ TRACE_MAPPING : maps
  TRACE_MAPPING }o--o| EA_CARD : references
  TRACE_MAPPING }o--o| EXTERNAL_ASSET : realizes
```

This diagram is a conceptual persistence sketch, not final DDL. Stable object identity and revision-row identity must be separate: use `(revision_id, semantic_id)` unique constraints, and composite revision-aware references or equivalent service/DB safeguards. Never allow a key member from revision 2 to silently point to an attribute from revision 3.

## Persistence and transactional editing

Use ORM tables and Alembic. Normalize entities, attributes, ordered keys/FKs and trace references; JSONB is appropriate for presentation settings, namespaced annotations and immutable interchange snapshots. Avoid an entire live model in a single mutable JSONB value. Final snapshot-vs-copy-on-publish representation is **POC-dependent**; default to relational draft rows plus immutable published semantic snapshots with a versioned schema and validated hash. If normalized revision rows are chosen instead, prove the same invariants and export behavior.

Atomic command batches include `expected_revision`, idempotency key and typed operations. Server locks/checks the model token, validates the proposed complete change, persists all operations and audit together, increments the token, then emits committed events. A stale token returns conflict; it never silently retries a destructive overwrite. Repeat idempotency keys return the prior result. A failed FK edit changes nothing. The diagram adapter is disposable and reconstructed from semantics plus layout.

Drafts can be incomplete (for example an entity without a key) and receive validation findings; structurally invalid references are rejected on every write. Publication requires blocking findings to be resolved, appropriate permission and an immutable baseline. New revisions copy stable semantic identities; they do not edit published snapshots. Restore creates a new draft from a baseline. Archive is recoverable initially; retention/purge needs explicit policy. Undo is grouped semantic command inversion on the draft, checked against current revision; it is not time travel over other users' edits.

Views either follow the active draft or pin a published revision. A shared model may have many views; hidden attributes retain semantic identity. Published views pin compatible presentation snapshots. Current/transition/target is an architecture axis, separate from draft/published/archived. Publication never declares a target design deployed.

## Validation contract

One server validator serves editing, import, publication and export. Version rules and dialect capabilities. Return stable rule code, severity, object IDs, field path and corrective explanation.

- Structural write rules: ownership/scope, ID existence, same revision, unique names within configured namespace, ordered positions, enum/type syntax, no dangling mappings.
- Logical publish rules: valid PK/unique key members; PK mandatory; FK references a candidate/alternate/primary unique key with matching arity and compatible types; optional FK nullability and identifying relationship rules; consistent end min/max; valid associative entity; forbidden cross-model FKs initially.
- Advisory rules: missing definitions, inconsistent naming, unreviewed mappings, likely repeating groups, functional dependency concerns. Normalization guidance requires declared dependencies; no claim of automatic proof from column names.
- Physical rules later: dialect-specific identifier limits, reserved words/quoting, precision/scale, valid default/check expressions, index support and deterministic dependency ordering. Unsupported features must fail or appear explicitly in a report, never disappear from output.

## Repository integration and traceability

Reuse the existing DataObject as an EA business/data concept **only when its meaning matches**. A broad DataObject may map to several logical entities, and one logical entity may realize several business concepts. No automatic identity collapse based on names. Existing NORA DataAttribute cards remain EA artifacts; do not migrate them into columns or duplicate every new attribute back into inventory. Offer explicit link/import-as-design with preview and provenance.

| EA context | Integration |
|---|---|
| Business object / DataObject / domain | Canonical concept/domain reference; administrator-selected type mappings; detect duplicate concepts before creating a card. |
| Capability / process / application / interface | Existing typed EA relations where valid, plus model/entity trace links; no pair-key deduplication. |
| Database / Data Vault / technology infrastructure | Context card points to intended physical specification and/or observed external asset; “Data Vault” label does not imply a vendor database schema or Data Vault modeling method. |
| Project / initiative | Model revision or change set linked as design deliverable and impacted scope. |

Conceptual entities express business meaning; logical entities refine it; physical specifications realize it. Preserve explicit split/merge transformations through mappings. Same real-world concept can share its EA identity while its different model representations retain separate identities and revision histories.

Attribute-level impact first traverses semantic relationships and realization mappings, then enters existing `impact_service` through mapped cards. Show reason paths and distinguish “FK depends on”, “implements”, “connected EA context”, and unassessed propagation. Never flatten observed technical lineage into logical FK dependencies or predict an outage from connectivity alone. Respect current/target and analysis date.

## Proposed API surface

All routes below are new proposals under `/api/v1/data-models`; register in `api/v1/router.py`. Schemas use typed Pydantic requests/responses; client uses `api` and interfaces in `frontend/src/types/index.ts`.

| Route | Responsibility |
|---|---|
| GET/POST `/data-models` | Scoped, paginated catalog / create a draft |
| GET `/data-models/{id}` | Summary, permissions, active revision and status |
| GET `/data-models/{id}/revisions/{rev}` | Pinned semantic content; bounded/paged entity detail for large models |
| POST `/data-models/{id}/commands` | Atomic typed operations with expected revision and idempotency key |
| POST `/data-models/{id}/validate` | Validate selected revision using same server rules |
| POST `/data-models/{id}/publish` | Immutable semantic publication after validation |
| POST `/data-models/{id}/drafts` | New draft from named baseline |
| PATCH `/data-models/{id}` | Metadata/archive with concurrency precondition |
| GET/POST `/data-models/{id}/views` | Multiple semantic-reference diagrams |
| PATCH `/data-models/{id}/views/{view}` | Presentation changes with separate view token and semantic baseline |
| GET `/data-models/{id}/export` | Permission-filtered pinned JSON; SVG/PNG via trusted rendered view |
| POST `/data-models/{id}/imports/preview` | Bounded staged import with loss/unsupported-feature report |
| POST `/data-models/{id}/imports/{job}/apply` | Explicit accepted changes, same command validator |

Later connection/job APIs should be separate admin/integration resources. Long ingestion/layout/export tasks require bounded jobs, cancellation and access rechecks. Generate `docs/api/openapi.json` using `scripts/dump_openapi.py` after actual route/schema changes. Add a small enabled setting to `/settings/bootstrap` and frontend bootstrap cache priming if a feature flag is needed; avoid new boot round-trips.

## OpenMetadata integration architecture

```mermaid
sequenceDiagram
  participant A as Authorized architect
  participant T as Turbo EA API
  participant W as Metadata worker
  participant O as OpenMetadata
  A->>T: Select source and assets
  T->>W: Authorized bounded pull job
  W->>O: Read metadata with scoped service identity
  O-->>W: Assets, versions, pagination
  W->>T: Immutable observation + completeness/provenance
  A->>T: Compare intended baseline with observation
  T-->>A: Differences, unsupported fields, stale evidence
  A->>T: Explicitly adopt selected differences into draft
  T->>T: Validate commands and record provenance
```

System-of-record boundary:

| Information | Authority | Turbo EA behavior |
|---|---|---|
| Business design definitions / logical keys | Turbo EA modeling domain | Edit/version/publish |
| EA capability/process/application links | Turbo EA repository | Reference existing cards and governed relations |
| Actual tables/columns | Database; observed through OpenMetadata | Read-only timestamped cache, never claim current certainty |
| Catalog owner/steward/classification/glossary | OpenMetadata | Display reference and source; refresh cache, no shadow stewardship workflow |
| Model design owner/approver | Turbo EA | Separate responsibility from technical asset stewardship |
| Technical lineage | OpenMetadata | Link/deep-link or scoped cached context; no duplicate lineage authoring |
| Logical-to-physical mapping / drift disposition | Turbo EA | Versioned explicit mappings and decisions |

Identity key is `(connection_id, asset_kind, provider_id)` when the installed API supplies a stable ID. Store service/FQN and source version as secondary locators. For columns lacking stable IDs, retain table identity + escaped nested path + observation version, and an explicit reconciliation history. Never use an unqualified name as identity or treat drop/recreate as rename without evidence.

Refresh only catalog-owned observation fields. Preserve designed values and accepted mappings. Complete successful scoped scans can mark candidates missing; partial/unauthorized scans cannot. Drift reports have baseline revision, observation ID, normalized comparison version, scan age and unsupported coverage. No blind last-writer-wins or bidirectional sync. Technical FK/constraint collection is connector-dependent; “not observed” must not become “does not exist”.

Security: backend-only credentials encrypted with `encrypt_value`; least-privilege read bot/OAuth supported by the actual deployment, short-lived tokens where available, TLS, bounded pagination/retries, rate limits and timeouts. Redact tokens and payload secrets from logs. Restrict configured destinations and redirects to prevent SSRF; protect internal metadata endpoints without arbitrary URL fetch. Scope cached assets to authorized audiences so a broad bot credential cannot bypass user visibility. Do not fetch sampled data, profiles or secrets. Deep links must be validated URLs. Installed version/auth contract is **unverified and a pre-integration gate**.

## Authorization, transfer and operational design

Proposed permission keys: `data_models.view`, `.create`, `.edit`, `.publish`, `.archive`, `.export`, `.import`, and connection-admin permission. Register in `core/permissions.py`; require `PermissionService.require_permission` or dependency on every mutating endpoint. Model object access and linked-card read scope are additional checks, not implied by global edit. Publishing need not confer public access. Hide inaccessible linked content from views, searches, thumbnails, validation errors, diffs and export. Background jobs recheck access before apply/download.

Audit semantic changes with actor, operation, object IDs, baseline, revision and source; emit after transaction success. Reuse existing conventions, with metadata-specific redaction. No automatic MCP writes in the initial release; any later tool needs dry-run, batch audit and size caps.

New model tables require `models/__init__.py`, sequential Alembic migrations and dependency-ordered workspace-transfer registrations. `ENTITY_SECTIONS` can cover scalar data, but composite revision FKs, embedded IDs and immutable snapshots may need custom remapping/validation. Declare card/user references and assets; never export credentials. Test a model with multiple views, self/composite FKs, archived cards and published baselines across two instances. UUID collisions must be rejected or reconciled explicitly, not silently treated as equal content. Preserve the documented transfer distinction between remapped card IDs and retained module IDs.

Use additive migrations, no automatic legacy card conversion, feature-gated rollout, restore-tested backups including assets and secrets managed outside exported bundles. Rolling back UI leaves new data intact; do not drop tables as routine rollback. Set retention and observation storage budgets before pilot.

## POC-dependent decisions

1. React Flow renderer vs DrawIO hybrid spike vs ERD Editor adapter.
2. Dynamic row handles and collapsed-row anchor strategy, routing/layout worker need and supported canvas size.
3. Revision storage representation and workspace transfer remapping of snapshots.
4. Core module vs extension: SDK restrictions and supported frontend navigation/data bridges must be demonstrated; do not bypass SDK to reduce apparent effort.
5. Installed OpenMetadata identity/auth/constraint coverage and selected first physical dialect.

Semantic/presentation separation, authoritative server validation, private-by-default access, explicit traceability and unidirectional observation are recommended invariants independent of renderer selection.
