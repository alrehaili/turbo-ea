# Data Model Designer POC plan

12 December 2026 · **plan only; no POC implemented**. Approval of the evaluation is required before branch creation or prototype code. See [architecture](DataModelDesignerArchitecture.md) and [evaluation](DataModelDesignerEvaluation.md).

## Purpose and hypotheses

Prove or reject the expensive assumptions before committing to a renderer or persistence design.

| Hypothesis | Evidence still needed |
|---|---|
| Existing React Flow can render usable attribute rows and stable row ports | Dynamic height, reorder/collapse, RTL, zoom, off-screen rows, self/composite FKs |
| Modeling semantics can remain independent of canvas | Same model edited through grid and canvas; renderer removed/rebuilt without semantic change |
| One server command validator can protect all write paths | Invalid edits/imports fail atomically; stale revisions conflict; no UI-only integrity |
| Hybrid reuse costs less over time than an external engine | Compare measured interaction fidelity and adapter/maintenance work, not lines of prototype code |
| A bounded canvas supports realistic models | Measured render, interaction, layout, memory and save budgets |
| EA mappings avoid metamodel contamination | Existing DataObject/DataAttribute cards unchanged, multiple relation types preserved |
| Published revision and transfer identity are reliable | Multi-view baseline, snapshot/normalized representation, export/import/remap and restore tests |

## Isolation and branch strategy after approval

Record the then-current clean/dirty state and exact baseline; preserve all work. Refresh upstream understanding with approval for any synchronization changes. Create `codex/data-model-designer-poc` in a Git worktree under `C:\Users\user\.codex\worktrees\data-model-designer-poc\turbo-ea`, attach it to the chat, and use separate ports, test database, credentials and volumes. Do not mount production data. Synthetic Customer/Order/OrderLine examples only. Dependency additions need separate approval and license review; installed dependencies can be used as-is.

Restore a synthetic backup to verify isolation before running mutating tests. Repair/provide DrawIO static serving only in the isolated environment; the current localhost iframe failure is a POC precondition, not authorization to fix production configuration.

## Comparative scope

Primary candidate: C with React Flow and a small independent semantic service. Comparator: a bounded A/C DrawIO row-port spike using the **same semantic fixture**, not XML as truth. Test D (ERD Editor) only after separate dependency/license approval, starting with a serialization/command adapter spike rather than full embedding. Do not build three full products. Stop a comparator as soon as it fails a hard invariant and retain the evidence.

Minimum semantic fixture: conceptual Customer/Order; logical Customer, Order, OrderLine, Product and associative membership; 20 attributes on one entity; PK, alternate key, composite PK/FK, nullable FK, self-reference, two relationships between the same entities, renamed attributes, two views and a target/current mapping. Add malformed fixtures deliberately.

Implement only enough isolated persistence to exercise entity/attribute/key/FK commands, expected-revision checks, two views, immutable published baseline and a versioned export. No production importer, catalog sync, polished module, actual database connection or DDL deployment. A physical property example may test extensibility without claiming full engineering support.

## Scenarios and hard acceptance criteria

| Scenario | Pass criterion | Failure / response |
|---|---|---|
| Attribute rendering | 5/20/100 rows, names/types/PK/FK readable at normal zoom; focus and selection stable | Re-render loops, misaligned ports, uneditable rows → redesign renderer or reject |
| Row endpoints | Reorder, rename, resize, collapse, filter and reload never change attribute IDs or FK members | Any silent endpoint reassignment is a hard fail |
| Crow's Foot | 0..1, 1..1, 0..many, 1..many at both ends, self and parallel edges correct; equivalent verbal description | Direction or optionality reversal is a hard fail |
| Keys/FKs | Ordered composite mappings survive round-trip; PK/alternate membership and identifying behavior validated | Boolean badges without constraints fail |
| Semantic independence | Move/hide/delete a view occurrence changes only layout; grid change appears in both views | XML/node data becomes sole definition → fail architecture |
| Editing | Undo/redo grouped operations; copy remaps new IDs/internal FKs; cancel leaves no semantic delta | Partial rollback or dangling external reference fails |
| Persistence | Save/reload has identical canonical semantic hash; failure leaves no partial write | Lost/duplicated objects or mixed revisions is a hard fail |
| Concurrency | Two clients editing same token: one succeeds, second gets explicit conflict; retry idempotent | Last-writer-wins data loss fails |
| Publication | Published baseline immutable; later draft edits cannot alter its semantics or pinned view | Mutation of published content fails |
| Security | Viewer cannot mutate through API; outsider cannot enumerate model/hidden-card links/export/job results | Any unauthorized content/action is a hard fail |
| Metamodel | No required new card type; NORA and standard mappings work; no changes to existing cards | Forced card-per-column or pair-key collapse fails |
| Transfer | Synthetic export/import into fresh instance preserves semantics/views and remaps card/user IDs | Old embedded UUIDs or skipped incompatible collision fails |
| Accessibility/RTL | Key tasks keyboard-operable; Arabic/Latin rows and endpoint meaning retained | Drag-only core task or reversed semantics blocks sign-off |

## Performance benchmarks

These are **proposed acceptance budgets, not measurements**. Ratify them against representative user hardware before testing; record browser/OS/CPU/RAM, viewport, build mode, exact library versions, network and database resources. Use a production frontend build and local test API; separate cold load, warm load and semantic fetch from rendering.

| Fixture | Entities × average attributes | Relationships | Expected working view |
|---|---:|---:|---|
| Small | 25 × 15 | 35 | All entities/rows |
| Medium | 100 × 20 | 150 | All entities, collapsed detail where chosen |
| Large | 500 × 25 | 750 | Bounded 100-entity view plus grid/search over full model |
| Stress | 1,000 × 30 | 1,500 | 100 visible entities; full-scene render is exploratory only |

After five warmups, collect at least 30 repetitions for load/save/validate; report median/p95 and worst case. Record 30-second pan/zoom/drag traces, long tasks and heap across ten open/close cycles. Seed generation is deterministic and synthetic.

- Small/medium: interactive within 2 seconds warm and 4 seconds cold at agreed test latency; pointer/keyboard response p95 under 100 ms, sustained pan/zoom at least 45 FPS on reference hardware.
- Large bounded view: interactive within 4 seconds warm; complete model search under 500 ms p95; full-model validation under 2 seconds p95; semantic command round-trip under 500 ms p95 locally.
- Auto-layout: 100 visible entities under 2 seconds; 500 under 8 seconds with progress/cancel and no UI freeze beyond 200 ms. Evaluate worker only if necessary and separately review dependency changes.
- No monotonic heap growth over ten identical open/close cycles after GC; investigate retained heap over 20% above stabilized baseline. Record absolute memory; agree production ceiling after baseline measurement.
- Save operations must avoid serializing/re-uploading the entire 30,000-attribute fixture for a single field edit. Zero semantic loss is required regardless of timing.

Missing a budget is evidence for optimization or reduced supported view scope, not automatic permission to substitute unmeasured claims. If acceptable behavior requires showing only a small subset, document that supported limit openly.

## Regression checks

Run relevant existing frontend notation, DrawIO shape/message/sync/viewer tests and backend diagrams/metamodel/relations/transfer tests on an isolated test database. Run `frontend/e2e/diagram-archimate.spec.ts` with real pinned DrawIO, plus dependency notation switching, create-diagram export, BPMN smoke and inventory/card relation flows. Verify old diagrams without notation still use standard, unmapped types fall back correctly, inverse endpoints stay correct and existing public diagram sanitization remains unchanged.

Add model unit/property tests for canonicalization and key/FK invariants; integration tests for concurrent commands, rollback, permissions, revisions and transfer; browser tests for keyboard/RTL and multiple views. Test malformed SVG/XML/JSON imports, script payloads, oversized files and foreign frame messages. Do not run repository-wide mutating E2E against the supplied live application.

## Exit decision and approval

Produce a POC report with branch/commit, exact fixture generator parameters, trace evidence, test outcomes, license/SBOM findings, adapter boundaries, measured budgets, unresolved failures and revised decision matrix. No test merely “looks good”.

Select C if hard invariants pass, bounded performance meets ratified budgets and reuse avoids dependency-view coupling. Select D only if its adapter is lossless, controllable and materially reduces sustained ownership cost. Consider DrawIO hybrid if row editing and semantics remain independent with acceptable UX. Consider B if all reusable canvases impose unacceptable constraints. A failed hard invariant cannot be offset by weighted points.

Required gates: evaluation review → isolated POC authorization → optional new-dependency approval → POC evidence review → architecture/production scope approval. None is implied by this plan. No merge, production migration or deployment follows automatically from POC success.
