# NDMO Visualizer — Package C report (Reverse engineering)

Branch `feature/ndmo-c-reverse-engineering`, from main `25c6d0bb4` (14 Dec 2026).
Package C turns a catalog selection from the read-only explorer (A+B) into a
saved **physical draft** data model. C1 is the backend, C2 the frontend.

## What it does

- **Explore catalog → Save as physical draft.** A preview (no write) lists what
  the draft will hold and what the catalog left unknown. The person names the
  model, confirms, and saves. The server reads the catalog again and refuses
  with `409 PREVIEW_STALE` if the content changed since the preview; the dialog
  then shows the new preview. One idempotency key per dialog: a retry returns
  the first model, never a second one.
- **The draft is a `physical` model with `architecture_state = observed`**, its
  Main view laid out as the explorer showed it, and an immutable
  `data_model_observations` row recording the catalog read (connection label,
  scope, table versions, content hash, findings, a metadata-only snapshot with
  no link to the catalog server).
- **Nothing is guessed.** Unknown nullability stays unknown (`nullable_known =
  false`, drawn `?`); unknown parent optionality stays unknown
  (`parent_min_known = false`, drawn `?` at the parent end, and the
  relationship's sentence says so); a type with no logical equivalent keeps its
  native text as `unmapped` (drawn `*`); a composite key's unverified order is
  kept; a foreign key whose parent key the catalog did not report keeps its
  columns in `source_ref` and is not attached to an invented key.
- **Physical validation:** exact per-schema table names and exact column names;
  `unmapped` only with a native type and only in a physical model; FK type
  check on native types; no nullability contradiction drawn from an unknown;
  advisory (never blocking) findings for each kind of unknown on publish.
- **Existing models are untouched:** the new fields appear in the canonical
  form only when set, so every existing model and published revision keeps its
  semantic hash (pinned against main's fingerprints in
  `test_data_model_physical.py`). `schema_version` is 2 only for a model that
  uses them.

## API

| Route | Permissions | Writes |
|---|---|---|
| `POST /data-models/reverse-engineering/preview` | `data_models.view`, `catalog.view`, `data_models.import` | nothing |
| `POST /data-models/reverse-engineering/apply` | `data_models.edit`, `catalog.view`, `data_models.import` | model, rows, Main view, observation, Security & admin log entry `admin.data_model.reverse_engineered` |

Both release the database connection before reading the catalog.

## Departures from the implementation plan

- **No signed preview token.** Apply re-reads the catalog and compares the
  previewed content hash, which gives the same guarantee; a token would add no
  trust because apply never relies on the preview's content.
- **The observation points at its model** (`model_id`, cascade) instead of the
  model pointing at the observation (`source_observation_id`), which avoids a
  circular link in workspace transfer.
- **Rows are written with `store.persist`** (as the JSON import does), not
  through `execute_commands`, so a large selection is not capped by the
  per-command operation limit; validation runs before the write.

## Tests

- Backend: `test_data_model_physical.py` (hash stability, physical validation,
  unknowns, undo), `test_data_model_reverse_engineering.py` (mapping, pure),
  `tests/api/test_data_model_reverse_engineering.py` (preview writes nothing,
  permissions, apply, replay, stale 409, rollback on failure, layout), a
  physical round trip in `test_workspace_io_data_models.py`. Migration 1193
  upgraded, downgraded and re-upgraded on a local database.
- Frontend: `SaveDraftDialog.test.tsx`, `CrowsFootEdge.test.tsx`, and new cases
  in the explorer, entity node, projection, entity editor and model list tests;
  the new and edited files also pass under the race probe.

## Not done here

- Screenshots for the new dialog and the physical markers (no demo catalog in
  the screenshot run).
- Arabic text for the new strings: `/translate` before the PR.
- A Source tab in the workspace showing the observation (plan S06), and
  re-observing a model against a newer catalog read: later packages.
- CHANGELOG entry and version bump: held until the owner asks.
