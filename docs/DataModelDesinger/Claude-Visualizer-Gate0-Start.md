# Claude start prompt — NDMO Data Model Visualizer and Reverse Engineering

You are taking over the Turbo EA fork located at F:\Dev\turbo-ea. Read AGENTS.md and the current source. The production direction is a single Data Models module, using OpenMetadata as read-only discovery and Turbo EA as durable architecture design. Work on one feature branch and merge to main only after explicit owner review and approval.

## 0. Branch and preserve work

- Check git status, current branch, VERSION and existing work. Current observed branch is main, v2.70.0; three NDMO design documents are untracked and must be preserved. Do not discard, stash away, reset, overwrite or delete them. If main has moved, inspect and report, do not force update.
- Create or switch to feature/ndmo-data-model-visualizer from the current appropriate main baseline; if a branch already exists, inspect it and avoid overwriting other work. Keep all work there. Never push or merge to main; no production deployments. Do not commit unrelated changes. If a commit is later authorized, run the mandatory repository checks.
- Read:
  - docs/DataModelDesinger/NDMO-Reverse-Engineering-Evaluation.md
  - docs/DataModelDesinger/NDMO-Reverse-Engineering-UI-UX.md (especially section 1A, read-only visualizer)
  - docs/DataModelDesinger/NDMO-Reverse-Engineering-Claude-Prompt.md (conditional implementation requirements)
  - docs/DataModelDesinger/DataModelDesignerUX.md (existing design context)
- The folder really is spelled DataModelDesinger. Treat the most recent continuation sections as authoritative over old historical blockers.

## 1. Gate 0 only: finish factual evaluation, do not implement features yet

Current local development environment:
- Turbo EA on localhost:8920; Data Models page works, existing Human resources logical model renders three entities, self-referential FK and passes validation. Confirm runtime version, migration head and permission conventions without touching live business data.
- OpenMetadata 2.1.1 on localhost:8585. Authenticated Postman GET using a local vault reference was verified. User manages credentials locally; do not ask for secrets in chat, output them, put them into files, inspect raw tokens, or reuse anything expired. Verify least-privilege source scope before broader calls. Use read-only metadata API only.
- Digital Work PostgreSQL development DB worktask_dev on localhost:5432. Use the already authorized local DB connection or user-provided local secret management. Never run destructive tests on it; query information_schema and pg_catalog only, no business rows, no database writes. Tests requiring DB creation/drop must use a separately identified disposable DB and verify identity first.
- Confirmed sample: 129 regular/partitioned tables in public and 129 cataloged tables, zero views in PostgreSQL and zero stored procedures on both sides. One sample governance table has 70 columns, id bigint PK, nine independently matched FK mappings (six parallel to same target, one self FK, two other targets). Postman 13/13 passed. Source lists FK via tableConstraints[].columns and referredColumns (column FQNs); single PK is column.constraint. Sample lineage graph showed only the base node, no edges, downstream impact 0. Do not claim actual cross-system lineage exists without evidence.

Complete remaining read-only checks:
1. Verify authenticated service/database/schema/table-list pagination (bounded cursor loops), exact identity/FQN, deletion, version/observed timestamps and source role. Compare all 129 table identities for the approved dev public schema; test manageable pilot (25–50 selected tables including dependencies), independent DB catalog parity for ordered fields/native types/nullability, PK/alternate/unique/FK ordered mappings, defaults, precision/scale, names and referential actions if supported. Identify keyless tables, composite keys, cross-schema references and case collisions; when source lacks a case in actual DB, state that and test a synthetic fixture later. Do not infer FK or requiredness and never fabricate keys. Report supported, unsupported, unknown and mismatches with denominators. Correct prior assertions if new findings differ.
2. Verify actual catalog lineage for appropriate asset(s), separately from ER FK. If no real flow exists, report that and recommend the controlled evidence workflow; do not create fake lineage or business data.
3. Review source code: existing semantic model/command/validation, ERD projection, React Flow, model workspace and inventory import; identify what can render from transient normalized state without mutations and what requires extension. Audit existing module authorization and workspace-transfer behavior, and identify current source metadata gaps. Reuse existing renderer, no parallel designer or card explosion.
4. Identify concrete test strategy for no writes during transient open/refresh/close and exact import fidelity. Sketch source-neutral read-only provider, common normalized graph projection, scoped ephemeral state, explicit preview/apply, stable identity and immutable observed/approved snapshots. No application code changes, migrations or new secrets for Gate 0.
5. Create **docs/DataModelDesinger/NDMO-Visualizer-Gate0-Results.md** on the feature branch with factual counts, actual tests, pass/fail, source contract examples sanitized, unsupported fields, findings, risks, unresolved decisions, branch/status, and exact recommended architecture. Include actual UI observations; screenshots only if authorized, sanitized, and no credentials/business rows. No invented results.
6. Create **docs/DataModelDesinger/NDMO-Visualizer-Implementation-Plan.md** as a *proposed* plan derived from findings. Include prioritized packages, concrete files/components, data contract sketches, migration/transfer needs, RBAC, error states, test cases, acceptance criteria, dependencies, QA/rollback, UI screen S01–S08 plus visualizer mode, and estimated time. Use current code conventions in AGENTS.md; do not implement.

## 2. Expected plan ordering (adjust only with rationale from findings)

A. Shared secure OpenMetadata read-only adapter, admin settings, source authorization, bounded paging, normalized physical graph and fidelity checks. Extend semantic contract where necessary; one common mapping, no mass cards, no DDL.
B. **Data Model Visualizer first**: Architecture > Modelling > Data Models > Explore catalog. Source, schema and table selection; read-only transient ERD through existing renderer, inspect/filter/search/zoom/temporary arrange; no model/entity/attribute/relationship/view/revision/inventory records and no metadata payload localStorage. Backend GET-only source, no database design write. Explicit no-save banner and source timestamp. Prove no mutation during explore, refresh, close. This is an independently usable vertical slice.
C. **Reverse Engineering** second: same selection/normalization/visualizer preview; explicit Save as physical draft, then validated/atomic/idempotent import to existing designer. Existing ERD editing, validation and revision engine; preserve source IDs, native types, FK mappings, unknowns and boundary references. Save only on permission+confirmation. Keep manual model creation and inventory import intact.
D. Lifecycle and governance: observed source separate from current approved baseline, target and transition; historical revisions immutable; refresh observation does not replace baseline; explicit authority/approval and export/transfer. Source and genuine lineage indicators/deep links, EA context links.
E. End-to-end QA and NDMO evidence, English and Arabic, schema fidelity, real flow where available, security, performance, regression; merge request only after owner review and approval. Defer advanced automated drift, write-back and extra dialects.

## 3. Stop at decision gate

Present concise findings, blockers, recommended plan, and proposed screen changes. Distinguish Gate 0 (discovery/evidence/approval) from P0 (mandatory priority of the first release). Do not proceed into A–E implementation until Abdulrahim reviews Gate 0 results and approves the proposed plan. If more information is required, specify the smallest missing item and continue all independent work. Do not fabricate evidence or claim NDI compliance from tool availability. Do not merge or deploy.
