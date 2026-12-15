# Claude Prompt — Explore Catalog Final UX Refinements

## 1. Context

The redesigned Explore Catalog has been independently reviewed in the live Turbo EA application running at `http://localhost:8920`.

The current implementation has improved from **6.1/10 to 8.3/10** in UI/UX quality.

The three-panel design is approved. Do not redesign or rebuild the feature.

## 2. Objective

Resolve the remaining usability issues, complete regression testing, and establish reusable UI patterns for the Physical, Logical and Conceptual Model Designers.

Target UX quality: **9/10**.

## 3. Required improvements

| ID | Priority | Requirement |
|---|---|---|
| UX-13 | P1 | Responsive workspace management |
| UX-14 | P1 | Long table name readability |
| UX-15 | P2 | Remove duplicated diagram status controls |
| UX-16 | P2 | Improve selection counter layout |
| UX-17 | P2 | Correct singular and plural formatting |
| UX-18 | P2 | Improve minimap behavior |

### UX-13 — Responsive workspace

At approximately 950px browser width, the catalog and inspector panels consume most of the available canvas.

Implement responsive panel behavior:

| Available width | Recommended behavior |
|---|---|
| 1440px and above | All three panels visible |
| 1024–1439px | Compact, resizable side panels |
| 768–1023px | Automatically collapse the inspector; allow opening it as a drawer |
| Below 768px | Prioritize the canvas with catalog and inspector drawers |

The breakpoints are proposed starting points. Adjust them based on actual browser testing.

Requirements:

- The diagram must remain the primary workspace.
- Preserve user-selected panel widths where practical.
- Automatically refit the diagram when panel sizes change.
- Avoid page-level horizontal or vertical scrolling.
- Ensure toolbar controls remain accessible.
- Support RTL and Arabic layouts.

### UX-14 — Catalog tree readability

- Provide tooltips showing complete table names.
- Reduce unnecessary tree indentation.
- Improve the visibility of column and foreign-key counts.
- Preserve the selected and displayed-in-diagram indicators.
- Ensure long table names remain distinguishable.

### UX-15 — Duplicate controls

The current interface displays **Diagram up to date** in both the catalog footer and the diagram toolbar.

Review whether both are necessary.

Consolidate the primary Open/Update Diagram action and its status into a consistent, discoverable location without introducing additional clicks.

### UX-16 — Selection counter

Replace truncated text such as:

```text
3 selected
up to 50 per diagr...
```

With a clean presentation:

```text
3 selected · Limit: 50
```

Ensure the text remains readable at supported panel widths.

### UX-17 — Singular and plural formatting

Correct grammatical issues such as:

```text
1 relationships
1 foreign keys
```

Expected:

```text
1 relationship
1 foreign key
2 relationships
2 foreign keys
```

Review English and Arabic pluralization using the existing i18n architecture.

### UX-18 — Minimap

Improve the minimap's use of diagram space:

- Preserve manual show/hide controls.
- Consider hiding it by default for very small diagrams.
- Make it more useful for larger diagrams.
- Respect explicit user preferences.
- Ensure it does not obscure important diagram content.

## 4. Additional diagram polish

Review and improve where necessary:

- Relationship label positioning.
- Overlapping labels and cardinality indicators.
- Selected and related table highlighting.
- Excessive dimming of unrelated tables.
- Truncated data types.
- Fit-to-screen behavior.
- Toolbar grouping and tooltips.

Do not replace React Flow or change established ERD semantics.

## 5. Architectural guardrails

Preserve all existing functionality:

- OpenMetadata integration.
- Read-only catalog exploration.
- Metadata provenance and quality warnings.
- Physical model draft creation.
- Crow's foot notation.
- PK, FK and unique constraint indicators.
- Existing permissions.
- Existing selection and search behavior.
- Light and dark themes.
- Arabic translations.

Exploration must not create inventory cards or saved models.

Avoid unnecessary backend changes, migrations and new dependencies.

## 6. Establish reusable modeling workspace components

Evaluate which Explore Catalog components can be reused across future modeling workspaces:

- Resizable and collapsible panels.
- Diagram toolbar.
- Inspector panel.
- Full-screen workspace.
- Diagram legend.
- Display modes.
- Responsive layout.
- Diagram export.
- Selection highlighting.

Extract shared components only where there is a clear benefit. Do not introduce unnecessary abstractions.

The future direction is:

| Workspace | Purpose |
|---|---|
| Explore Catalog | Read-only discovered metadata |
| Physical Model Designer | Physical database architecture |
| Logical Model Designer | Entities, attributes and relationships |
| Conceptual Model Designer | Business-level information concepts |

**Do not implement or redesign the other designers during this package.** Prepare the reusable foundation and document the recommendations only.

## 7. Testing requirements

Test using Chrome and the running application.

### Responsive testing

| Resolution | Required |
|---|---|
| 1920 × 1080 | Yes |
| 1440 × 900 | Yes |
| 1366 × 768 | Yes |
| 1024 × 768 | Yes |
| 950 × 900 | Yes |
| 768 × 1024 | Yes |

### Functional testing

- Search for `budget` and verify three matching tables out of 129.
- Preserve selections while searching.
- Test 1, 3, 10, 25 and 50 selected tables.
- Test panel resizing and collapsing.
- Test full-screen mode.
- Test all three diagram display modes.
- Test relationship selection.
- Test metadata warnings.
- Test PNG export.
- Test physical draft preview without unnecessarily creating a model.
- Test light and dark modes.
- Test English and Arabic RTL layouts.

### Automated testing

Run applicable:

- TypeScript checks.
- ESLint.
- Vitest.
- Localization tests.
- Backend catalog API tests, including previously unexecuted database-backed tests.
- Any required project CI checks.

Do not claim a test passed unless it was actually executed successfully.

## 8. Deliverables

Update the existing `ExploreCatalogUX-Summary.md` with:

1. Resolved findings and implementation details.
2. Before-and-after screenshots.
3. Responsive testing results.
4. Automated test results.
5. Remaining limitations.
6. Recommended reusable components for future Data Model Designers.
7. Release readiness assessment.

## 9. Execution instructions

- Read the current repository instructions.
- Review the existing feature branch and latest implementation.
- Preserve unrelated work.
- Implement the refinements incrementally.
- Validate the actual running browser interface.
- Do not merge into `main` or publish a release without my approval.

**The objective is to finish Explore Catalog, not to enter another endless redesign cycle.**
