# Explore Catalog — UX redesign summary

Branch: `feature/explore-catalog-ux` · Version: 2.73.0 · Date: 2026-12-15

Architecture → Data models → **Explore catalog** is now a three-panel workspace (catalog tree · diagram · inspector) that fits the window. Working behaviour was kept: the read-only graph API, the 413 limit, crow's-foot edges, expand/collapse, and the explicit **Save as physical draft** flow.

## Guardrails kept

- Exploring creates nothing. Checked in the browser: 3 data models and 362 cards before and after a full exploration session, including opening the Save-draft preview and cancelling it.
- Saving a physical draft is still an explicit action: a preview dialog, a confirmation checkbox, then **Create draft**.
- No migration, no new dependency, no new endpoint, no permission change. The backend gained two read-only response fields (below).
- Nothing is invented. The tree shows only the service and database names the administrator's scope captured from OpenMetadata, and skips a level it does not have. Unknown nullability, unverified key order, a parent end that is not reported and unmapped types stay marked as unknown. The display mode changes only what is drawn.

## UX findings → fixes

| # | Finding | Root cause | Fix |
|---|---|---|---|
| UX-01 | "3 tables in schema" during a search | The list API's `total` counts matches, not the schema | Backend adds `schema_total`; the UI shows "3 matching tables out of 129" |
| UX-02 | Controls and minimap cut off below the window | The page used `calc(100vh-64px)` without cancelling AppLayout's padding | Negative margin like `DataModelWorkspace`, `100dvh`, `overflow: hidden`; the side panels scroll on their own |
| UX-03 | Flat table list | No hierarchy in the UI | Tree: service → database → schema → Tables / Views / Other, built from the connection scope's FQNs |
| UX-04 | Small, truncated text | Node 300 px wide, small rows | Node 380 px, 15 px header, 28 px rows; the name has priority over the type; full name in a tooltip |
| UX-05 | No bulk select | — | Select matching (pages through the API, capped at the limit), Add referenced, Show selected only, Clear selection |
| UX-06 | Warnings disappear when a table is selected | The inspector replaced the summary | A findings banner with **Review** stays while something is selected; Metadata quality tab per table |
| UX-07 | Open diagram button wraps | Narrow panel | Full-width Open / Update button in the panel footer, and a copy in the diagram toolbar |
| UX-08 | No legend | — | Legend popover: badges, nullability marks, line ends (zero-many, zero-one, one-one, unknown), boundary and out-of-scope |
| UX-09 | "3 of 50 tables selected" was confusing | Mixed page size and selection | "N selected" plus a separate limit note; an "in diagram" icon on each table |
| UX-10 | Empty diagram gave no guidance | — | A three-step empty state with a read-only note and an Open button |
| UX-11 | OpenMetadata link points at `host.docker.internal` | `source_link` is built from the connection's server-to-server `base_url` | **Not fixed** (would need a migration and admin UI). The link's tooltip names the target host. See recommendations. |
| UX-12 | Raw keys such as `column_defaults` | Keys were shown as-is | Plain labels ("Column defaults", "Referential actions", …) under "What OpenMetadata does not carry" |

## Screenshots

`dev/explore-catalog-ux/`:

- `before-01-diagram.jpg` — before: cut-off controls, flat list, "3 tables in schema".
- `after-02-table-selected.jpg` — three panels, a selected table, its related table highlighted, the findings banner kept.
- `after-03-legend-relationship.jpg` — the legend open and a foreign key inspected.
- `after-04-dark-mode.jpg` — dark theme, including the minimap.

## Browser testing (running app, http://localhost:5173 → backend :8920, real OpenMetadata)

| Scenario | Result |
|---|---|
| A — budget_items, budget_transactions, budget_audit_events in Digital Work › worktask_dev › public | ✓ "3 matching tables out of 129"; Select matching (3); the diagram shows 3 tables · 52 columns · 2 relationships (`item_id → id`, mandatory parent, many children) |
| B — visualization | ✓ Tables only / Keys only / All columns, labels, legend, related-table highlight and dimming, relationship selection, full screen enter and exit (toolbar button), panel collapse to rails, page never scrolls, dark mode |
| C — sizes and edge cases | ✓ 3 and 53 tables (50 selected + 3 boundary, 700 columns, 57 FKs; All columns ≈ 745 ms in dev); 50 + parents → the limit error is shown correctly and the UI no longer claims "up to date"; fit shows every table. Not explicitly run: 1, 10, 25 tables, long names, empty search text, PNG export, Add referenced, keyboard resize |
| D — regression | ✓ No models or cards persisted (3 / 362 before and after); selection kept across search and schema switch; a moved table stays put when another is selected; the Save-draft preview shows 3 tables, 52 columns, 3 PKs, 6 unique keys, 2 FKs, 4 unknown-nullability columns and 2 unverified key orders (cancelled, not created); the Data models list page loads |

## Automated checks

- `tsc --noEmit`: pass. ESLint (`src/features/data-models`, `types`): 0 errors, 7 react-refresh warnings (5 pre-existing).
- Vitest, `src/features/data-models`: **380 passed** (32 files), including:
  - Updated for the new UI: `CatalogExplorerPage.test.tsx` (17), `PhysicalTableNode.test.tsx` (13), `PhysicalFkEdge.test.tsx` (7), `catalogGraphAdapter.test.ts` (15).
  - New: `CatalogTreePanel` (11), `CatalogInspector` (10), `CatalogDiagram` (14), `SideResizer` (7), `catalogTree` (11), `catalogPrefs` (6), `catalogColumns` (4), `catalogQuality` (6), and the `erdLayout` rank-direction / column options (2).
  - Running locally on Node 26 needs `NODE_OPTIONS=--localstorage-file=<file>`: Node 26's own `localStorage` shadows jsdom's, so the pre-existing `panelPrefs` and `DataModelWorkspace` tests fail without it. CI uses Node 24 and is unaffected.
- Vitest, `src/i18n`: 268 passed. `check_locales.py report`: 0 fatal UI gaps. Arabic has every catalog string, with the zero / one / two / few / many / other forms for its counts. Eleven English keys the redesign no longer uses were removed from `en` and `ar`, the only locales that carried them.
- Testing found and fixed an accessibility bug: the "Open in the catalog" link's tooltip had replaced the link's accessible name.
- Backend: `ruff format` and `ruff check` clean; `tests/services/test_catalog_egress_client.py` 62 passed. `tests/api/test_catalog.py` (DB-backed) was updated but **not run** locally.
- Mutation testing is left to the PR's CI jobs (per the project rule).

## Modified files

Backend: `api/v1/catalog.py` (service and database names per schema), `services/catalog/service.py` (`schema_total`), `tests/services/test_catalog_egress_client.py`, `tests/api/test_catalog.py`.

Frontend:
- New: `catalog/CatalogDiagram.tsx`, `CatalogInspector.tsx`, `CatalogTreePanel.tsx`, `SideResizer.tsx`, `catalogColumns.ts`, `catalogPrefs.ts`, `catalogQuality.ts`, `catalogTree.ts`.
- Rewritten: `CatalogExplorerPage.tsx`, `catalogGraphAdapter.ts`, `PhysicalTableNode.tsx`.
- Changed: `PhysicalFkEdge.tsx`, `ErdCanvas.tsx` (+ test), `erdLayout.ts`, `types/index.ts`, `i18n/locales/en/diagrams.json`.

Docs: `docs/guide/data-models.md`, `CHANGELOG.md` (2.73.0).

## Limitations

- UX-11: the source link still uses the server-side catalog address.
- Description, owners, stewards and classifications are not read by the current projection; the Governance tab says so rather than guessing.
- Incoming foreign keys are only those inside the diagram.
- Search covers the active schema only. Selections are kept per schema, and one diagram shows one schema.
- In full screen, MUI tooltips (portalled to `body`) are not visible.
- The PNG export leaves out Material Symbol icons.
- All-columns layouts of 50+ tables are large; Keys only is the practical view there.

## Recommendations

1. Add a browser-facing **public URL** per catalog connection (a column, a migration and an admin field) and build `source_link` from it — this fixes UX-11.
2. Later: cross-schema search, and reading description and ownership into the projection.
