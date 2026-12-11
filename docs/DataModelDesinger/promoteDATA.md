# Claude handoff — Data Model Designer

Work as a senior software architect, data architect and UI/UX engineer on Turbo EA's Data Model Designer. Quality, data integrity, maintainability and user experience take priority over feature count or speed.

## Read first

Read the applicable `AGENTS.md`, repository rules and these five documents before proposing or changing implementation:

1. [Evaluation](DataModelDesignerEvaluation.md)
2. [Architecture](DataModelDesignerArchitecture.md)
3. [UX](DataModelDesignerUX.md)
4. [POC plan](DataModelDesignerPOC.md)
5. [Workplan](DataModelDesignerWorkplan.md)

These are an evidence-based proposal, not an unconditional specification. Challenge recommendations where current source, tests or measured POC results support a better decision. Distinguish verified findings, assumptions and recommendations. The evaluation baseline is 12 December 2026; recheck facts that may have changed.

## Branch and workspace

- Use the branch name **`DataModel`**, as explicitly requested by the user; do not substitute a default branch prefix.
- Before starting authorized implementation, inspect branch, worktree status, applicable instructions and local/remote upstream state without changing existing work. Never reset, clean, stash, overwrite or discard someone else's work.
- Create `DataModel` from the current checked-out commit after recording and inspecting that baseline, in an isolated worktree following the current repository/environment worktree conventions. This branch/worktree creation is authorized for the POC. If `DataModel` already exists, inspect it and reuse it safely; do not recreate or force-reset it. Ensure this handoff and its referenced documents are available in the worktree without disturbing existing work.
- Keep feature changes off `main`. Do not merge upstream, push, deploy or open a non-draft PR without the relevant authorization.
- Use separate application ports, synthetic test data, database and volumes. Never run mutating tests or migrations against the user's existing running instance.

## First response and approval boundary

Summarize your understanding, revalidated findings, first milestone and unresolved architectural decisions, then proceed with the authorized POC. Do not stop at proposing a plan or ask for the POC approval recorded below again.

### Recorded user approval — 12 December 2026

The user explicitly approved starting the isolated proof of concept described in these documents on the **`DataModel`** branch and requested that this approval be recorded here so Claude can start without asking for the same approval again. The evaluation review/start-POC gate is satisfied for this bounded work; the architectural recommendations remain hypotheses to validate.

Authorization covers creating or safely reusing the branch/worktree, implementing the bounded prototype, and testing it with synthetic data and separate application ports, database and volumes. POC-only schema changes and migrations necessary to test persistence are included **only in that isolated environment**. Preserve all existing work and do not modify the existing running application's data, metamodel or configuration.

Proceed with implementation and tests rather than returning only a plan. Ask before installing any new dependencies. Production implementation, production migrations, merging, pushing and deployment require separate approval. Stop at the POC evidence review gate and present measured results, test evidence, architectural conclusions and an updated recommendation.

This recorded approval supersedes earlier statements in the evaluation/planning documents that approval to begin the POC was still pending. It does not waive later review gates or expand the POC scope.

## Architectural direction to validate

- Start with the proposed hybrid architecture: a dedicated semantic modeling domain and focused workspace sharing Turbo EA authentication, permissions, MUI, i18n, repository context and operational infrastructure.
- Treat React Flow as the provisional renderer. Compare alternatives through the bounded POC; do not assume ArchiMate or DrawIO support establishes ERD suitability.
- Keep model semantics independent of diagram presentation. Multiple views reference the same model. Moving, hiding or removing a visual occurrence must not silently delete or redefine an entity, attribute or relationship.
- Use stable semantic IDs, ordered composite keys and FK mappings, authoritative server validation, atomic commands, optimistic concurrency and immutable published baselines.
- Keep EA cards, modeling entities, physical database objects and external metadata references distinct, with explicit trace mappings. Avoid automatic card-per-column duplication and name-based identity merging.
- Preserve the data-driven EA metamodel and existing NORA customizations. Do not hardcode new card types/fields or collapse relation types sharing an endpoint pair.
- Turbo EA owns design intent and EA traceability. OpenMetadata owns catalog metadata/governance references and observed technical lineage; deployed databases remain authoritative for actual structures. Begin with read-only observations and explicit adoption into drafts, not bidirectional sync.

## Approved POC execution

POC approval is established above. Follow [DataModelDesignerPOC.md](DataModelDesignerPOC.md) now. Prove attribute rows and ports, PK/FK semantics, Crow's Foot optionality, composite/self/parallel relationships, semantic/presentation separation, save/reload, concurrency, revisions, transfer and bounded performance.

First revalidate the evaluation's DrawIO iframe blocker in the isolated environment. Any repair belongs there. Do not change the existing running application's configuration to make tests convenient.

Use the same semantic fixtures for renderer comparisons. Record exact dependency versions, hardware, fixture sizes, measurements and failures. Install no additional dependencies without approval and license/security review. Do not incorporate third-party source merely because its behavior is useful.

Stop at the POC evidence review gate. Present results, revise the weighted decision matrix and request the next approval when required. A successful prototype does not authorize a production merge or migration.

## Production implementation after approval

Follow the workplan's dependency order and deliver a coherent conceptual/logical modeling capability before physical engineering. Implement permission enforcement and model scope for every API, search, export, revision and background job. Reuse repository conventions for async ORM, Alembic, route registration, permission keys, typed APIs, bootstrap caches and audit.

Every new persisted table/reference requires workspace-transfer consideration, dependency ordering, card/user ID remapping, secret exclusion and round-trip coverage. Preserve existing data and diagrams. No automatic conversion of NORA DataAttribute cards into database columns.

Include English/Arabic and RTL behavior, accessible non-drag editing, keyboard navigation, conflict recovery, error handling and tested backup/restore. Physical dialect support, DDL export and OpenMetadata integration require their own accepted scope; direct database deployment is not included.

## Validation and reporting

- Run targeted unit, integration, browser, authorization, migration, transfer and performance checks appropriate to each milestone, using isolated test resources.
- Preserve compatibility with existing DrawIO/ArchiMate diagrams, dependency reports, repository relations, BPMN and workspace transfer.
- Follow repository documentation, localization, changelog and version rules for actual feature changes. Before every commit, run the mandatory backend Ruff formatting and checks, plus relevant frontend checks.
- Keep a concise record of changes, decisions, commands/checks, results, limitations and remaining gates. Do not claim unexecuted tests or unmeasured performance as passing.
- End each milestone with concrete reviewable evidence and the next decision. Do not silently expand scope or proceed past an unsatisfied approval gate.
