# Gate 3 status — WP-E and WP-F

> Some pictures named here are not kept in the repository.

Date: 2026-12-17. Branch: `feature/conceptual-data-model`.

**Gate 3 is pending, not accepted.** The user instructed **“no tests”** during
this work. No tests or browser test workflows were started after that instruction.
Results below were obtained beforehand and do not certify the final edits.
No PR, merge, deployment or release was made.

## Implementation

- Create dialog: optional description and architecture state (none, current,
  target, transition). Conceptual models may select an effective, visible domain
  card as scope. Model creation and scope are one transaction; invalid or hidden
  scope rolls it back. Observed remains reserved for reverse engineering.
- The compact existing kind selector is retained rather than introducing the
  plan's three large level cards. Logical and Physical creation defaults and
  their workspace tests are unchanged.
- Read-only conceptual revision route `/data-models/:id/revisions/:number`:
  saved canvas, groups and relationships; captured card labels; publisher and
  date; separate live inventory rename/archive/removal notes; no semantic,
  connection, deletion or drag controls.
- Concept inspector: permission-shaped incoming/outgoing cross-model links,
  navigation to models or pinned target revisions, empty/error states, and a
  read-only legacy attributes/keys section. Existing inventory metadata remains
  read-only.
- Role registry editor at `/admin/conceptual-roles`, linked from the models list
  and conceptual workspace. It requires `admin.metamodel`, uses live visible
  metamodel options, enforces one role per card type, and preserves distinct
  relation types sharing an ordered pair. No extra relation type is enabled
  automatically. The nine further types in plan §11.6 remain unapproved/off.
- English and Arabic UI strings, corrected Arabic discovery help, both user
  guide pages, manual screenshots and screenshot automation definitions.
- VERSION and dated CHANGELOG set to 2.74.0. OpenAPI regenerated after the create
  request change; no DB schema or workspace-transfer format change in WP-E/F.

## Results obtained before “no tests”

| Check | Observed result |
|---|---|
| Frontend data-models, archive dialog and i18n suites | 743 passed, 51 files |
| Backend conceptual/model APIs, audit, semantic, physical, conceptual transfer and seed translations | 1,541 passed; 146 skipped |
| Atomic scope creation test | Passed after fixing explicit refresh and rollback |
| TypeScript | Passed before final small edits |
| Targeted frontend ESLint | Passed before final small edits |
| Locale report | No missing/empty/placeholder UI gaps; existing extra Arabic keys and untranslated planning documents reported |
| OpenAPI generation | Completed, 738 paths, version `latest` |
| `mkdocs build --strict` | Failed: eight broken code-file links in the untouched `docs/ADMImplementationPlan.md`; also informational navigation/anchor notices |

Backend tests used only `127.0.0.1:5433/turboea_test`. Browser fixtures used
`turboea_cdm` on the same isolated PostgreSQL instance. The running Docker app at
`localhost:8920` was read only; its model list was reachable and it served the
earlier build. Current code was served separately at `127.0.0.1:18922`.

Browser observations before the stop instruction:

- Arabic create form saved a local draft; NORA did not offer a hidden domain.
- Service: saved concepts/groups/context, comparison counts (3 matched, 3 manual),
  inventory metadata and empty cross-model list, publication, and revision link.
- Published Service revision opened read-only with publisher/date and saved nodes
  and relationships. No inventory drift was introduced for this browser check.
- Role editor showed NORA's effective types and saved the same eligible lists.
- HR: Employee plus five distinct context types and seven saved inventory
  relationships, in Arabic dark and English light modes.
- Tab reached the next labelled toolbar control; Escape dismissed the relation
  and comparison dialogs. DOM direction was RTL in Arabic and LTR in English;
  neither inspected layout had horizontal document overflow.

Screenshots:

- `g3-service-ar.jpg`
- `g3-hr-ar.jpg`, `g3-hr-en.jpg` (also included in the user guide)
- `g3-revision-ar.jpg`
- `g3-roles-ar.jpg` (taken before the final addition of relation keys to labels)

## Still not verified / release blockers

- No final rerun after the user's stop instruction. Small subsequent edits
  include scope audit items, trace status for archive drift, description wording,
  role option labels, documentation image references, and version metadata.
- Strict documentation build remains blocked by the eight existing planning
  document links. No unrelated documentation changes were made to mask them.
- Final browser rename/archive drift, populated cross-model links, TOGAF scope
  picker, compact revision viewer and a full screen-reader pass are not verified.
- No fresh demo DB copy migration or stored-hash audit in this continuation.
  Gate 1/2 migration, transfer, hash-stability and Physical/TOGAF browser evidence
  remain in their reports; they are not a new Gate 3 run.
- Local Docker validation builds were started before the stop instruction, under
  separate `turboea-cdm-gate3-*` tags. They do not deploy the app and cannot certify
  edits made after their build context was captured.
- Full repository suites, mutation testing and release validation were not run.

Wait for the user's approval before any PR, merge or release. Further tests
require the user to lift the latest **no tests** instruction.
