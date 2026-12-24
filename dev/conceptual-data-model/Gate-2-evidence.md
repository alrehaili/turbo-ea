# Gate 2 — Conceptual designer WP-D

> Some pictures named here are not kept in the repository.

Date: 2026-12-16. Branch: `feature/conceptual-data-model`. Gate 2 evidence is
collected for user review. **WP-E and WP-F have not started. No PR, merge or
release was made. VERSION remains 2.73.2; the release target remains 2.74.0.**

## Implemented

- Conceptual relationship create/edit dialog built on `relationshipForm.ts`:
  concept or context endpoints, required wording, optional reverse wording and
  definition, optional eligible inventory type for a manual relationship,
  directed/undirected manual relationships. Inventory endpoints, type and
  direction remain fixed. No PK/FK/column controls. Blank cardinality displays
  **Not stated**, persists as null, and is offered only between concepts.
- Editable concept, context and group inspectors. A draft stays model-local;
  linking uses the existing card picker, restricted by the effective concept
  roles. Concept name/definition and group membership are model edits. Linked
  card attributes are fetched on demand, labelled **From inventory — read-only**,
  and use metamodel field/option labels. Context shows its role and relationships.
  Group editing includes name, definition, order and explicit visible domain
  association. Removing a group leaves its concepts intact.
- Group frames can move their members together via view-layout patches. The
  auto-layout keeps groups contiguous and context in a separate band. Context
  can be hidden or filtered by type without changing saved semantics; display
  choices are per-user browser preferences. The approved shared `WorkspaceSidePanel`,
  `SideResizer` (through that panel), `catalogLayout` and `useElementWidth` are
  reused without modifying them.
- On-demand inventory comparison: matched/changed/missing/manual/new counts,
  reason labels, new-relation endpoint names, explicit accept and keep-as-designed
  (detach) actions. Matching manual relations are replaced atomically with a new relationship
  id, keeping model wording/cardinality (Undo restores the prior identity). All writes use the command API and
  shared undo session. No operation writes an inventory relation.
- Permanent card-deletion dialog reads `data_model_references`, names only the
  models the API permits the reader to see, and explains draft effects and
  historical snapshots. Archiving does not show that permanent-deletion warning.
- Closed logged test gaps: comparison API (including immutable published
  snapshot comparison), archive-impact dependency counts/access filtering and
  the group/context/link/concept-relationship audit item families. Group order
  changes now emit the existing `data_group.changed` item kind.
- Browser testing found and fixed: an empty MUI cardinality select needed an
  explicit rendered value to say “Not stated”; discovery help still described
  the superseded context behavior; an undone/deleted concept could leave an
  empty editor selected. Regression tests cover these where applicable.

## Automated checks actually run

| Check | Result |
|---|---|
| Vitest: `src/features/data-models` + `src/features/cards/ArchiveDeleteDialog.test.tsx` | **472 passed, 43 files** |
| TypeScript: `tsc --noEmit` | Passed |
| ESLint: conceptual folder, ArchiveDeleteDialog, types | Passed |
| Backend: conceptual API, audit, conceptual workspace transfer, existing model API, physical semantics, conceptual semantics, shared semantics | **197 passed + 1 additional targeted API test passed** |
| `ruff format .` and `ruff check .` in backend | Passed |
| Fixture script Ruff format/check | Passed |
| `alembic check` against isolated NORA database | **No new upgrade operations detected** |
| `git diff --check` | Passed |

The backend regression command was:

```text
python -m pytest tests/api/test_data_model_conceptual.py
  tests/services/test_data_model_audit.py
  tests/services/test_workspace_io_conceptual.py tests/api/test_data_models.py
  tests/services/test_data_model_physical.py tests/services/test_data_model_conceptual.py
  tests/services/test_data_model_semantic.py -o addopts='' -q
```

A final targeted run of `test_matching_manual_relationship_is_accepted_atomically_and_undo_restores_it` also passed: accepting a matching manual relationship must use a new id because the existing id is still reserved until the transaction persists. The UI sends one delete/create command and preserves wording; its three comparison-panel tests were rerun successfully.

Tests used only `127.0.0.1:5433/turboea_test` with `TEST_DB_REQUIRED=1`.
The warnings were the existing short JWT test-secret warnings, not failures.
Node 26 used a scratch `--localstorage-file` for Vitest, as documented in the
existing Explore Catalog evidence. No mutation testing was run.

## Isolated environments and schema

The handover's port-5433 instance was not running on this PC. With the user's
explicit approval, a new loopback-only PostgreSQL 18 cluster was initialized at
`F:/Dev/turbo-ea-cdm-gate2/pgdata`. No connection was made to the populated
Docker database or the local `turboea` database.

| Purpose | Database | Backend | Browser frontend |
|---|---|---|---|
| NORA browser evidence | `turboea_cdm` | 18921 | 18922 |
| Separate TOGAF regression | `turboea_cdm_togaf` | 18923 | 18924 |
| Automated database tests | `turboea_test` | pytest | — |

Both browser databases used the product's fresh-start path (`create_all`,
stamp 1194, metamodel seed), with NORA/TOGAF selected by `SEED_PROFILE`.
This session did **not** rerun migration upgrade/downgrade; that evidence remains
in Gate 1. The [schema evidence](g2-schema-evidence.json) captures the actual
1194 revision, typed columns, foreign keys and effective NORA modelling roles.
The nine further relation types remain off. No schema or seed-default change
was needed for WP-D.

`gate2_fixtures.py` builds only the synthetic test fixtures and refuses any port
other than 5433 or database other than the two named browser databases. Service/HR
are test fixtures only, never new product seeds. Credentials are outside Git.

## Browser evidence actually collected

| File | Verified |
|---|---|
| [Service desktop](g2-service-desktop.jpg) | 1440×900; NORA; concept/context distinction, saved directed relationships, group frames and concept inspector |
| [Service compact](g2-service-compact.jpg) | 950×900; shared floating inspector rather than squeezing the canvas |
| [Arabic RTL, dark](g2-service-ar-rtl-dark.jpg) | 950×900; `document.documentElement.dir === 'rtl'`, dark theme, no horizontal document overflow |
| [Discovery preview](g2-discovery-preview.jpg) | 1280×720; integrated picker → preview on TOGAF; Employee + Employee Onboarding + recorded process→concept relation; cancelled without applying |
| [Relationship dialog](g2-relationship-not-stated.jpg) | 1280×720; manual relationship between two concepts; both cardinalities visibly Not stated; no key/FK fields |
| [Physical FK regression](g2-physical-fk-regression.jpg) | 950×900; existing Physical designer still opens its referenced-key and ordered FK mapping editor; cancelled |
| [TOGAF group/domain regression](g2-togaf-domain.jpg) | 1280×720; visible DataDomain picker offers Supply Chain; explicit association saved and read back |

Additional browser checks: NORA comparison returned 3 matched + 3 manual and
no changed/missing/new relations. In TOGAF, created a draft concept, edited its
name/definition, saved a manual relationship with both cardinalities null, and
undid the relationship, inspector edit and draft creation. The temporary
concept disappeared while Supplier remained. These operations changed only
the isolated fixture model. The explicit Supply Chain association was kept.

## Limits and deferred work

- Arabic **layout** and dark mode were verified; new strings deliberately remain
  English for WP-F's `/translate` pass. This is not final Arabic acceptance.
- WP-E (role registry admin, revision-viewer/traceability UI and other governance
  items), WP-F (translation, guide/pages.ts captures, CHANGELOG/version) and Gate 3
  remain pending. The current card inspector reads permission-shaped card fields;
  cross-model links and the full governance experience are WP-E.
- No live OpenMetadata connection was available in these isolated environments.
  Physical regression used synthetic saved tables/keys/FKs. Explore Catalog's
  automated regression suite passed; a new live connector walkthrough was not run.
- No production build, full repository-wide backend suite, coverage aggregate,
  mutation run, docs build or release validation is claimed at Gate 2.
- The screenshot dimensions are browser viewport overrides, not physical-device
  testing. Overrides were reset after the checks.

## Main changed files

Conceptual UI: `ConceptRelationshipDialog`, `ConceptualInspector`,
`InventoryComparisonPanel`, `conceptualLayout`, `ConceptualWorkspaceBody`,
`conceptualProjection`, `relationshipForm`, their tests, the shared types and
English strings. Card UI: `ArchiveDeleteDialog` and its test. Backend:
`data_model/audit.py`, `test_data_model_audit.py`, `test_data_model_conceptual.py`.
Plan §12 tracks completion. This report, schema JSON, fixture script and the
screenshots are the Gate 2 evidence artifacts.

Commit/push: the WP-D/Gate 2 commit containing this report is the review point
(`git log --oneline --grep='Finish conceptual modelling WP-D'`). The parent is
`958d5535c` (which already contains the relationship-form commit `be5ba630e`). No work was merged into main.
