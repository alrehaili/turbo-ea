# Explore Catalog — UX summary

> Some pictures named here are not kept in the repository.

## Final refinements (UX-13 – UX-18)

Branch: `feature/explore-catalog-tests` · Version: 2.73.2 · Date: 2026-12-15 · **Not committed, not merged, not released.**

The three-panel design was kept. This round fixes the six open findings and the diagram polish items, makes the workspace responsive, and prepares the side-panel layout for reuse. No backend change, no migration, no new dependency, no permission change.

### 1. Resolved findings

| ID | Finding | What changed |
|---|---|---|
| UX-13 | At ~950 px the side panels took most of the window | A pure layout function (`catalogLayout.ts`) gives each side panel a mode from the **measured** workspace width. ≥ 1440: both docked at the chosen or default width (300 / 360). 1024–1439: both docked, compact (260 / 300) unless the person dragged a width, which is kept where it fits. 768–1023: the inspector **floats** over the diagram. < 768: both float. In every band a docked panel never leaves the diagram under 440 px: it narrows first, then floats. A floating panel opens from its rail, starts below the diagram toolbar (the toolbar stays reachable), opens by itself when a table or key is picked, and closes on Esc or a canvas click. Only one floats at a time. The diagram refits ~180 ms after its canvas changes size, unless the person has zoomed or panned (Fit to screen restores that). The diagram toolbar drops the display-mode words below 760 px (icons with tooltips stay). The "Read from the catalog …" time shows from 1200 px only, so the summary bar stays on one line. RTL mirrors everything (`inset-inline-*`). |
| UX-14 | Long table names hard to read | Tooltip with the full name, its FQN and both counts. Names wrap to two lines, breaking after `_`, `.` and `-` (`<wbr>`), so names sharing a prefix stay apart. Indentation is 10 px per level instead of 12. The connection root level was dropped (it is in the header), which saves one level. Column and FK counts are icon + number tags, with the FK count in the primary colour when > 0 and the full plural phrase as the accessible name. Selected rows keep their tick and bold, plus a start-edge bar. The in-diagram icon stays. |
| UX-15 | "Diagram up to date" shown twice | The catalog footer button is the one Open / Update action and the one status (check icon + "Diagram up to date", or "Update diagram"). The toolbar shows **Update diagram** only while the footer is out of sight (catalog folded, or floating and closed) and the diagram is stale. Either way there are no extra clicks. |
| UX-16 | "3 selected / up to 50 per diagr…" | One line: **3 selected · Limit: 50**, turning orange as **Limit reached: 50**. Clear selection became an icon button, so the text keeps its room at 260 px. |
| UX-17 | "1 relationships", "1 foreign keys" | Sentences that put numbers into fixed plural text were replaced with plural-aware keys: `tablesCount`, `relationshipsCount`, `foreignKeysCount` (and the existing `columnsCount`), joined with " · ". Boundary texts now pluralise on their total too. Arabic has all six forms (zero / one / two / few / many / other). Removed keys: `rowSummary`, `summaryCounts`, `limitNote`, `limitReached`. |
| UX-18 | Minimap | Without a stored choice it shows only for diagrams of 8+ tables on a canvas ≥ 640 px wide. Toggling stores an explicit choice, which always wins (the tooltip says when it is automatic). It is smaller (168 × 112) and stays in the bottom-right corner. |

**Diagram polish**

- Labels: labels of parallel keys stack 20 px apart instead of overlapping. When a table is selected, faded keys keep their line but hide their label, so the focused labels and cardinality marks read cleanly.
- Dimming: unrelated tables fade to 0.6 opacity (was 0.45) and unrelated keys to 0.4 (was 0.3).
- Data types: the table node is 420 px wide (was 380). The column name never gives way to its type: the type shrinks first, down to 48 px. In the budget diagram (52 columns) no column name is cut, and only "timestamp without time zone" and one "character varying(50)" are shortened (both whole in the tooltip).
- Fit: refit on every canvas resize (see UX-13). Zoom-in/out from the toolbar counts as the person's own view.
- Toolbar: View group (auto layout, zoom, fit, full screen) and Display group (mode, labels, minimap) as labelled `role="group"`s; legend and export at the end.
- Layout fix found in testing: the two switches no longer stick out past the panel's left edge.

Guardrails held: React Flow and the ERD semantics (Crow's Foot ends, PK / FK / UQ / UQ+ badges, nullability marks, unknowns) are unchanged. Exploration still writes nothing; panel widths, open state, display mode, labels and minimap are browser preferences only.

### 2. Implementation

New:

- `catalog/catalogLayout.ts`: `catalogLayout(available, chosenWidths, open)` → docked or overlay, width, resizer max per side. Also `minimapShown(choice, tables, canvasWidth)`. Pure, no catalog knowledge.
- `catalog/WorkspaceSidePanel.tsx`: one panel for either side. Docked + resizer, rail, or floating. Its content stays mounted in every mode, so a search or an open branch survives folding and crossing a band. Holds the former page-local `Rail` and `PanelHeader`.

Changed:

- `CatalogExplorerPage.tsx`: measures the body (`useElementWidth`, shared with the designer). Keeps a stored docked open state and a session-only floating state per side. Opening one floating panel closes the other. Plural summary.
- `CatalogDiagram.tsx`: canvas `ResizeObserver` refit, own-view tracking (`onMoveStart` with an event, toolbar zoom), minimap rule, compact toolbar, groups, `showUpdate`, `onPaneClick`, toolbar-height callback.
- `CatalogTreePanel.tsx`: row redesign, indentation, no connection root, footer line, icon Clear.
- `PhysicalFkEdge.tsx`, `PhysicalTableNode.tsx`, `catalogGraphAdapter.ts` (420 px), `catalogPrefs.ts` (`readChosenWidth`, `readChoice`), `catalogTree.ts` (`breakable`), `catalogQuality.ts`, `CatalogInspector.tsx` (count-based boundary text), `ErdCanvas.tsx` (`miniMapProps` passthrough).
- `i18n/locales/en|ar/diagrams.json`: 3 plural families, boundary plurals, `limitShort`, `limitReachedShort`, `limitHelp`, `minimapAuto`, `toolbarView`, `toolbarDisplay`.
- `docs/guide/data-models.md` + `.ar.md`, `CHANGELOG.md` (2.73.2), `VERSION`.

### 3. Screenshots (`dev/explore-catalog-ux/`)

| File | Shows |
|---|---|
| `before-final-950-v2.73.1.jpg` | **Before**, released 2.73.1 at 950 × 900: diagram 278 px wide, four-line toolbar, "Diagram up to date" twice, "up to 50 per diagr…", "1 foreign keys", minimap over the tables |
| `final-02-950-inspector-floating.jpg` | **After**, same size and table: diagram 644 px, inspector floating below the toolbar, one status, "3 selected · Limit: 50" |
| `final-01-1440.jpg` | 1440 × 900, three docked panels, tree counts, the up-to-date footer |
| `final-04-1366x768.jpg` | 1366 × 768, compact panels, related-table highlight |
| `final-03-768x1024.jpg` | 768 × 1024, inspector on its rail, icon-only display modes |
| `final-05-950-rtl-dark-floating.jpg` | Arabic RTL + dark mode at 950, floating inspector mirrored to the left |
| `final-06-50-tables-minimap.jpg` | 50 selected (53 drawn, 700 columns, 57 keys), automatic minimap in the corner |
| `final-07-columns-and-types.png` | All columns: names whole, the unrelated table faded to 0.6, the faded key's label hidden |
| `final-08-rtl-long-names.png` | Arabic tree: "budget_audit_ / events" wraps at the underscore |

### 4. Browser testing (Chrome, http://localhost:5173 → backend :8920, live OpenMetadata)

The Chrome window was maximized and ignored resize requests (it stayed 1920 px wide). Each size was therefore tested by loading the page in a **same-origin iframe of exactly that size** inside the tab. The app's layout and media queries use the iframe's width; tall frames are shown scaled down in the screenshots. 1920 × 1080 was tested this way too. Full screen was tested in the real window (1920 × 855), because the iframe does not allow full screen.

| Size | Catalog | Inspector | Diagram | Page scroll | Toolbar |
|---|---|---|---|---|---|
| 1920 × 1080 | docked 300 | docked 360 | 1248 × 864 | none | 1 line |
| 1440 × 900 | docked 300 | docked 360 | 768 × 684 | none | 1 line |
| 1366 × 768 | docked 260 | docked 300 | 794 × 552 | none | 1 line |
| 1024 × 768 | docked 260 | docked 300 | 452 × 530 | none | 1 line |
| 950 × 900 | docked 260 | floats (300) | 644 × 662 | none | 1 line |
| 768 × 1024 | docked 260 | floats | 462 × 786 | none | 1 line, icon modes |
| 600 × 900 (extra) | floats | floats | 520 × 662 | none | 1 line, icon modes |

The diagram's zoom differed at every size (it refit each time).

| Functional check | Result |
|---|---|
| Search `budget` | ✓ 3 matching tables out of 129; Select matching → 3 |
| Selection kept while searching | ✓ 3 stay selected while "users" shows 2 rows; still 3 after clearing |
| 1 / 10 / 25 / 50 tables | ✓ "1 table · 10 columns · 0 relationships"; 10 → 11 tables, 2 relationships; 25 → 27 tables, 5 relationships; 50 + parents → limit error and the footer says Update diagram, not up to date; 50 without parents → 53 tables · 700 columns · 57 relationships. Each opened in about 2–2.5 s. The minimap was off at 1 table and on from 10. "Limit reached: 50" in orange, other rows disabled |
| Panels | ✓ In the browser: the floating inspector opens on a table click and closes on Esc; the bands switch as the width changes; RTL mirrors. Unit tests only (not done by hand in the browser this round): dragging a width and keeping it, fold to rail and back keeping the search, a canvas click closing a floating panel, and one floating panel closing the other |
| Full screen | ✓ The real button enters full screen with the toolbar (canvas 1920 × 816) and refits; Esc leaves |
| Display modes | ✓ All columns / Tables only / Keys only switch (All columns at 700 columns takes ~1.7 s in the dev build) |
| Relationship selection | ✓ Inspector shows the foreign key, child `budget_audit_events.item_id` → parent |
| Table selection | ✓ Related table full strength, unrelated at 0.6 |
| Metadata warnings | ✓ "3 metadata findings" chip brings back the summary with its warnings while a table is selected |
| PNG export | ✓ `Sample_Service.sample_dev.public-erd.png`, a 260 KB PNG data URL (download intercepted in the page; no file written) |
| Physical draft preview | ✓ 3 tables, 52 columns, 3 PKs, 6 unique keys, 2 FKs, 4 unknown-nullability columns, 2 unverified key orders; **cancelled** |
| Nothing created | ✓ 4 data models and 362 cards before and after |
| Light / dark | ✓ both |
| English / Arabic RTL | ✓ Arabic plurals ("3 جداول · 52 عمودًا · علاقتان", "مفتاح أجنبي واحد", "3 جداول محددة · الحد: 50") |

Issues found and fixed during testing: the floating inspector covered the legend and export buttons (it now starts below the toolbar); the summary bar wrapped at 950; switches stuck out past the panel's left edge; Arabic names broke mid-word; and a first type/name balance cut short names (replaced by "type gives way first").

### 5. Automated checks (all run in this session)

- `tsc --noEmit`: pass.
- ESLint `src/features/data-models`: 0 errors, 7 warnings (`react-refresh/only-export-components`), the same 7 as before.
- Vitest `src/features/data-models` + `src/i18n`: **673 passed** (39 files). The catalog folder alone: 162 passed in 15 files. New tests:
  - `catalogLayout.test.ts`: every band, kept / capped / restored widths, the inspector taking a folded catalog's room, the minimap rule.
  - `CatalogExplorerPage`: wide / laptop / tablet / phone bands, floating open-on-pick, Esc and canvas click, one floating panel at a time, Update only when the catalog is hidden, search kept across folding.
  - `CatalogTreePanel`: singular/plural counts, the hover tooltip, the one-line footer, the status button, `breakable`.
  - `CatalogDiagram`: no toolbar Update when current, nothing selected, or the footer visible; pane click; the automatic and stored minimap.
  - `PhysicalFkEdge`: faded labels hidden, parallel labels stacked.
  - `catalogPrefs`: chosen width and stored choice.
- Source-scan guards (raw colours, static labels, lazy routes, …): 64 passed.
- `check_locales.py report`: 0 fatal UI gaps; no doc page changed without its sibling.
- Backend, against a throwaway Postgres (`test/docker-compose.test.yml`, removed afterwards): `tests/api/test_catalog.py` **44 passed** (the database-backed tests not run last round), plus `test_catalog_egress_client.py` 62, `test_catalog_adapter_projection.py` 32 and `test_catalog_finding_labels.py` 5 = **143 passed**. `ruff check` and `ruff format --check`: clean. (No backend code changed in this round.)
- **Not run:** `mkdocs build --strict` (mkdocs is not installed here) and mutation testing (left to the PR's CI jobs, per the project rule). Locally on Node 26, Vitest needs `NODE_OPTIONS=--localstorage-file=<file>`; CI's Node 24 does not.

### 6. Remaining limitations

- Real window resizing was not possible (maximized Chrome). Sizes were emulated by the iframe width, which is what the layout measures. Touch devices and real tablets were not tested.
- A floating panel's open state is not remembered between visits (on purpose); a docked one is.
- After the person zooms or pans, a panel change no longer refits; Fit to screen restores automatic refitting.
- The minimap can still cover a table drawn in the bottom-right corner after a manual zoom.
- The model designer has its own `workspaceLayout()` and `PanelResizer`, and the explorer now has `catalogLayout()` and `SideResizer`. They follow the same rules but are separate code (see 7).
- Carried over: UX-11 (source link uses the server-side catalog address), no MUI tooltips in full screen, PNG export without Material Symbol icons, search limited to the active schema, and the 50-table limit with parents.

### 7. Recommended reusable components for the Data Model Designers

Extracted now, because the explorer itself uses them on both sides:

| Component | Where | Reuse |
|---|---|---|
| `catalogLayout()` | `catalog/catalogLayout.ts` | Responsive dock / compact / float rules from a measured width. No catalog knowledge |
| `WorkspaceSidePanel` (+ `Rail`, `PanelHeader`) | `catalog/WorkspaceSidePanel.tsx` | Docked + resizer, rail, or floating panel for either side, content kept mounted, Esc to close, starts below a toolbar |
| `SideResizer` | `catalog/SideResizer.tsx` | Pointer + keyboard resizer for either side, RTL-aware (the designer's `PanelResizer` handles the end side only) |
| `useElementWidth` | `useElementWidth.ts` | Already shared by the explorer and the designer |
| `ErdCanvas` `miniMapProps` | `ErdCanvas.tsx` | Any ERD can size and label its minimap |

Recommended when the Physical designer is next changed (not done now, to avoid speculative abstraction):

1. Move `catalogLayout`, `WorkspaceSidePanel` and `SideResizer` to `features/data-models/workspace/`. Point `DataModelWorkspace` at them, retiring its `workspaceLayout()` / `PanelResizer`, so one set of responsive rules serves every designer.
2. Extract from `CatalogDiagram` three small pieces with no catalog state: `useFullscreen(hostRef)`, `exportDiagramPng(host, bounds, name)` and `useRefitOnResize(canvasEl, fit)`, plus `ToolButton` / `ToolGroup` into a `DiagramToolbar` module. The designer has no full screen or PNG export today.
3. Keep per-workspace: the legend (physical badges and Crow's Foot ends; a conceptual model needs different marks), the display modes (Physical: tables / keys / all; Logical: entities / identifiers / attributes; Conceptual: names only) and the inspector body. Share only the shell (`PanelHeader`, tabs layout).
4. Selection highlighting: the related / dimmed computation in `catalogGraphAdapter.toFlow` depends only on relationship endpoints. Lift it into a `focusSets(relationships, focusId)` helper when a second diagram needs it.

| Workspace | Reuses | Own |
|---|---|---|
| Explore Catalog | all of the above | read-only catalog tree, provenance, quality findings |
| Physical Model Designer | layout, side panel, resizer, toolbar, full screen, export, refit, focus | editing, physical legend and modes |
| Logical Model Designer | same shell | entity / attribute notation, logical modes |
| Conceptual Model Designer | same shell, no columns | business-concept notation and legend |

### 8. Release readiness

**Ready for review, not released.** All six findings and the polish items are implemented and checked in the running app at every required size, in light and dark mode and in English and Arabic. Unit, localization, guard and catalog backend tests pass, and nothing is persisted by exploring. Before merging: commit (nothing is committed yet), let CI run the mutation jobs and the full suites, and run `mkdocs build --strict` there. Per your instruction, nothing was merged into `main` and no release was published. The version was bumped to 2.73.2 in `VERSION` / `CHANGELOG.md` only.

---

## Earlier round (2.73.0)

Branch: `feature/explore-catalog-ux` · Version: 2.73.0 · Date: 2026-12-15 (earlier round, kept for reference)

Architecture → Data models → **Explore catalog** is now a three-panel workspace (catalog tree · diagram · inspector) that fits the window. Working behaviour was kept: the read-only graph API, the 413 limit, crow's-foot edges, expand/collapse, and the explicit **Save as physical draft** flow.

### Guardrails kept

- Exploring creates nothing. Checked in the browser: 3 data models and 362 cards before and after a full exploration session, including opening the Save-draft preview and cancelling it.
- Saving a physical draft is still an explicit action: a preview dialog, a confirmation checkbox, then **Create draft**.
- No migration, no new dependency, no new endpoint, no permission change. The backend gained two read-only response fields (below).
- Nothing is invented. The tree shows only the service and database names the administrator's scope captured from OpenMetadata, and skips a level it does not have. Unknown nullability, unverified key order, a parent end that is not reported and unmapped types stay marked as unknown. The display mode changes only what is drawn.

### UX findings → fixes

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

### Screenshots

`dev/explore-catalog-ux/`:

- `before-01-diagram.jpg` — before: cut-off controls, flat list, "3 tables in schema".
- `after-02-table-selected.jpg` — three panels, a selected table, its related table highlighted, the findings banner kept.
- `after-03-legend-relationship.jpg` — the legend open and a foreign key inspected.
- `after-04-dark-mode.jpg` — dark theme, including the minimap.

### Browser testing (running app, http://localhost:5173 → backend :8920, real OpenMetadata)

| Scenario | Result |
|---|---|
| A — budget_items, budget_transactions, budget_audit_events in Sample Service › sample_dev › public | ✓ "3 matching tables out of 129"; Select matching (3); the diagram shows 3 tables · 52 columns · 2 relationships (`item_id → id`, mandatory parent, many children) |
| B — visualization | ✓ Tables only / Keys only / All columns, labels, legend, related-table highlight and dimming, relationship selection, full screen enter and exit (toolbar button), panel collapse to rails, page never scrolls, dark mode |
| C — sizes and edge cases | ✓ 3 and 53 tables (50 selected + 3 boundary, 700 columns, 57 FKs; All columns ≈ 745 ms in dev); 50 + parents → the limit error is shown correctly and the UI no longer claims "up to date"; fit shows every table. Not explicitly run: 1, 10, 25 tables, long names, empty search text, PNG export, Add referenced, keyboard resize |
| D — regression | ✓ No models or cards persisted (3 / 362 before and after); selection kept across search and schema switch; a moved table stays put when another is selected; the Save-draft preview shows 3 tables, 52 columns, 3 PKs, 6 unique keys, 2 FKs, 4 unknown-nullability columns and 2 unverified key orders (cancelled, not created); the Data models list page loads |

### Automated checks

- `tsc --noEmit`: pass. ESLint (`src/features/data-models`, `types`): 0 errors, 7 react-refresh warnings (5 pre-existing).
- Vitest, `src/features/data-models`: **380 passed** (32 files), including:
  - Updated for the new UI: `CatalogExplorerPage.test.tsx` (17), `PhysicalTableNode.test.tsx` (13), `PhysicalFkEdge.test.tsx` (7), `catalogGraphAdapter.test.ts` (15).
  - New: `CatalogTreePanel` (11), `CatalogInspector` (10), `CatalogDiagram` (14), `SideResizer` (7), `catalogTree` (11), `catalogPrefs` (6), `catalogColumns` (4), `catalogQuality` (6), and the `erdLayout` rank-direction / column options (2).
  - Running locally on Node 26 needs `NODE_OPTIONS=--localstorage-file=<file>`: Node 26's own `localStorage` shadows jsdom's, so the pre-existing `panelPrefs` and `DataModelWorkspace` tests fail without it. CI uses Node 24 and is unaffected.
- Vitest, `src/i18n`: 268 passed. `check_locales.py report`: 0 fatal UI gaps. Arabic has every catalog string, with the zero / one / two / few / many / other forms for its counts. Eleven English keys the redesign no longer uses were removed from `en` and `ar`, the only locales that carried them.
- Testing found and fixed an accessibility bug: the "Open in the catalog" link's tooltip had replaced the link's accessible name.
- Backend: `ruff format` and `ruff check` clean; `tests/services/test_catalog_egress_client.py` 62 passed. `tests/api/test_catalog.py` (DB-backed) was updated but **not run** locally.
- Mutation testing is left to the PR's CI jobs (per the project rule).

### Modified files

Backend: `api/v1/catalog.py` (service and database names per schema), `services/catalog/service.py` (`schema_total`), `tests/services/test_catalog_egress_client.py`, `tests/api/test_catalog.py`.

Frontend:
- New: `catalog/CatalogDiagram.tsx`, `CatalogInspector.tsx`, `CatalogTreePanel.tsx`, `SideResizer.tsx`, `catalogColumns.ts`, `catalogPrefs.ts`, `catalogQuality.ts`, `catalogTree.ts`.
- Rewritten: `CatalogExplorerPage.tsx`, `catalogGraphAdapter.ts`, `PhysicalTableNode.tsx`.
- Changed: `PhysicalFkEdge.tsx`, `ErdCanvas.tsx` (+ test), `erdLayout.ts`, `types/index.ts`, `i18n/locales/en/diagrams.json`.

Docs: `docs/guide/data-models.md`, `CHANGELOG.md` (2.73.0).

### Limitations

- UX-11: the source link still uses the server-side catalog address.
- Description, owners, stewards and classifications are not read by the current projection; the Governance tab says so rather than guessing.
- Incoming foreign keys are only those inside the diagram.
- Search covers the active schema only. Selections are kept per schema, and one diagram shows one schema.
- In full screen, MUI tooltips (portalled to `body`) are not visible.
- The PNG export leaves out Material Symbol icons.
- All-columns layouts of 50+ tables are large; Keys only is the practical view there.

### Recommendations

1. Add a browser-facing **public URL** per catalog connection (a column, a migration and an admin field) and build `source_link` from it — this fixes UX-11.
2. Later: cross-schema search, and reading description and ownership into the projection.
