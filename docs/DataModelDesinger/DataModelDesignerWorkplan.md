# Data Model Designer workplan

12 December 2026 · planning only. **This workplan does not authorize implementation, dependency installation, POC, migration, merge or deployment.**

Inputs: [evaluation](DataModelDesignerEvaluation.md), [architecture](DataModelDesignerArchitecture.md), [UX](DataModelDesignerUX.md), [POC](DataModelDesignerPOC.md).

## Delivery principles

Release coherent capabilities with integrity, recovery and accessible workflows. Do not ship an editable canvas ahead of authoritative validation, revision control and permission enforcement. Do not label a physical viewer as a complete physical designer. Time/cost estimates require the approved POC and available staffing; the phases below are dependency order, not date commitments.

## Phases and acceptance gates

| Phase | Work and dependencies | Acceptance evidence / explicit gate |
|---|---|---|
| 0 — Review | Discuss recommendation, current browser blocker, upstream baseline, real user workflows, expected scale, first DB dialect, OpenMetadata installed version and ownership boundary | **G0:** user approves evaluation and bounded isolated POC scope; disagreements recorded. No coding before this. |
| 1 — Isolated POC | Separate worktree/test environment; compare renderer candidates; semantics/presentation, row handles, key/FK, revisions, transfer and performance tests | **G1:** POC report passes hard invariants and ratified budgets; architect/user selects renderer and approves domain ADR. New dependencies require explicit approval before install. |
| 2 — Domain foundation | ORM/schema, commands, validator, revision/publish/archive, scope, audit; OpenAPI; model/view query API and transfer integration | **G2:** isolated integration tests, concurrent edits, migration/restore and permission matrix pass; approved API/schema review before production foundation release. |
| 3 — Conceptual/logical product | Catalog/navigation, canvas/grid/inspector, definitions/domains, ordered keys/FKs, optionality, associative entities, multiple views, undo/copy/search/layout/export; EA mappings; English/Arabic | **G3:** coherent workflow acceptance, accessibility/RTL, regression/performance/security and recovery checks pass; user authorizes limited pilot deployment. |
| 4 — Stabilization and general release | Pilot issues, telemetry with content redaction, support docs, retention/restore runbook, operational limits and upstream merge rehearsal | **G4:** named product/data architecture owner accepts pilot evidence and supported limits; separate release/deployment approval. |
| 5 — OpenMetadata observations | Versioned adapter contract, read-only credential handling, selected asset pull, identity reconciliation, source timestamps/completeness, external mapping and drift view | **G5:** installed API contract/security/visibility tests pass; explicit integration and connection approval. No design write-back. Can follow phase 3 independently of physical authoring. |
| 6 — Physical engineering | One ratified dialect/version; logical derivations, schemas/tables/columns, types/defaults/constraints/indexes, deterministic DDL export, technical observation comparison | **G6:** dialect golden/round-trip tests and DBA review; physical release separately approved. No DDL execution in scope. |
| 7 — Advanced / future | Inheritance, dependency-based normalization guidance, richer layouts, additional dialects; later collaboration/version merge only for demonstrated demand | Separate business case, license/security review and approval per capability. |

## Technical task breakdown

### Persistence, API and integration

1. Write ADRs for aggregate scope, stable identity vs revision-row identity, snapshot representation, EA mappings, core vs extension and supported import/export shape. Confirm extension SDK bridges if that packaging is selected; do not import core internals from extensions.
2. Add domain models, imports in `models/__init__.py`, typed schemas, services and async routes. Register permissions centrally and routes in `router.py`. Use ORM throughout; Alembic is the schema mechanism.
3. Implement transactional command validation, expected revision checks, idempotency, object-level scope, audit and after-commit events. Ensure every writer/import path uses the same validator.
4. Implement immutable baseline publication, new draft, archive and restore-to-draft. Keep state independent from current/target and card lifecycle. Define initial single-active-draft policy explicitly.
5. Add model-scoped pagination/search, object details, multiple views and scoped export. Regenerate committed OpenAPI using `scripts/dump_openapi.py` after real API changes.
6. Add administrator-configured repository mappings and optional seed defaults without hardcoded EA types. No automatic conversion of existing NORA cards. Preserve relation-type identity and same-pair alternatives.
7. Register all new sections in workspace transfer in dependency order; card/user FK remap, assets, embedded snapshot IDs and collision detection. Add round-trip and re-import tests. Update format version only for incompatible on-disk changes.
8. Add encrypted external connection configuration only in the approved integration phase; exclude secrets from transfer. Build read-only adapters, partial-scan protection, reconciliation and comparison provenance.

### Frontend and UX

1. New lazy route and feature directory; shared types in `src/types/index.ts`, existing `api` client and MUI only. Add bootstrap flag/cache invalidation if needed.
2. Renderer adapter and read-model projection; independent semantic command history. Do not fork or expand the dependency view into a full editor.
3. Attribute grid, PK/alternate key editor and ordered FK mapping sheet; entity-level conceptual relationships and row-level logical handles. Accessible non-drag workflows first-class.
4. Multiple view management, subject-area filtering, layout preview/pinning, inspector, validation focus and model search. Explicit remove-from-view versus delete semantics.
5. Save/conflict/error recovery, paste preview and ID remapping, draft/publication indicators, history and external mapping context.
6. English/Arabic strings, mixed-direction identifiers, fonts/export fidelity, high contrast, keyboard focus, reduced motion and responsive review workflow. Extend other enabled locales according to repository i18n policy before release.

## Quality and verification requirements

| Test layer | Required cases |
|---|---|
| Unit/property | Keys/FK ordering, rename invariance, min/max optionality, identifying/associative constraints, type compatibility, canonical serialization and command inverses |
| Integration | Atomic rollback, invalid import, concurrent stale token, idempotent retry, revision immutability, cross-model reference rejection, archive and recover |
| Authorization | Viewer/member/editor/publisher/admin matrix, object scope and hidden linked card; direct API bypass, search/export/thumbnails/diffs/jobs; revoked access |
| Migration | Empty install and populated upgrade, guarded config defaults, no existing card mutation, predecessor-version compatibility, safe downgrade strategy or forward recovery |
| Transfer/recovery | Full bundle export/import/re-import, preserved module UUIDs/remapped cards/users, embedded IDs, archived references, assets, collision rejection; actual backup restore |
| Browser | Entity/attribute/relationship editing, keys, composite/self/parallel FK, cancel/undo/paste, multi-view reflection, reload, network failure and conflict recovery |
| Regression | Existing DrawIO diagrams/notation/sync/publishing, dependency graphs, inventory/relations, BPMN and workspace transfer; old data without new fields |
| Performance | Ratified POC fixtures and budgets in production build, p95 traces, bounded graph views, query counts, payload growth, memory cycles and cancelable layout |
| Security | Untrusted text/import/XSS, XML entity handling, oversized/zip-bomb files, SSRF/redirects, credential redaction, bot cache scope, unauthorized exports and new dependency scan |
| Accessibility/i18n | WCAG 2.2 AA review, keyboard-only and screen reader, 200% zoom, English/Arabic mixed-script data, RTL endpoints and exported fonts |
| Engineering later | Dialect-specific DDL golden fixtures, deterministic ordering/quoting, unsupported-feature reporting, schema import/export equivalence on isolated disposable DB only |

Run appropriate existing and new targeted checks once per meaningful change. Use test database isolation/savepoint conventions; never point mutating tests at live data. Repository mandates backend Ruff format/check before every commit. Run frontend lint/build and relevant Vitest/Playwright suites for actual implementation. No source changes or commits are part of this evaluation, so formatter execution over the repository is unnecessary here.

## Migration and operational strategy

Add tables and optional configuration without changing existing cards/relations. Gate UI and APIs consistently; hiding navigation is not authorization. Adopt existing data only through an explicit previewed mapping/import workflow. Feature-off preserves ordinary diagrams, repository behavior and historical published models.

Before pilot, back up database and assets and rehearse restore into a fresh instance. Version semantic exports, validate embedded IDs and reject unsupported major versions. Document retention for drafts, baselines and observations, plus encrypted connection backup/rotation separately from portable bundles. Test with a copy of representative synthetic data; customer data needs a separately approved confidentiality process.

Deploy with migrations before enabling the module, compatibility checks and monitoring for failed commands/conflicts, validation duration and payload size without model content logging. Rollback disables access and returns to the prior compatible frontend/backend; preserve new tables. Prefer forward corrective migrations over destructive downgrade. Record exact supported app/dialect/OpenMetadata versions.

## Priorities and scope controls

Essential release: complete conceptual/logical workflow with keys/FKs, server validation, revision safety, EA traceability, multiple views, accessible English/Arabic editing and safe export/restore. A polished canvas with missing integrity does not meet this threshold.

Advanced release: inheritance, declared-dependency normalization guidance, richer physical design and one-dialect DDL, observed-vs-intended comparison. Future: real-time collaboration, semantic branch merging, additional dialects and direct reverse-engineering connectors. Bidirectional metadata sync and automatic database deployment require separate strategic approval; they are not assumed roadmap commitments.

Upstream compatibility is a release requirement: pin baseline, isolate module/adapters, avoid shared renderer behavior changes, maintain old diagrams' defaults, and rehearse merges in an isolated worktree. The remote upstream tip already differs from the local tracking ref; resolve this baseline fact before starting the approved POC, without treating evaluation as permission to merge it.

## Review decisions requested

Approve or revise the dedicated-domain direction, initial conceptual/logical scope, OpenMetadata ownership boundary, proposed performance budgets and isolated comparative POC. Agree named acceptance roles (product owner, architect, data architect, security reviewer, QA and DBA for engineering). Approval to discuss these documents is not approval to implement them.
