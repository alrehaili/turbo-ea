# Turbo EA — Assessment Correction Results

| | |
|---|---|
| Branch | `fix/assessment-corrections` (merged to `main` in PR #29 on 2026-12-19; follow-up PR #30 adds the assessment reports and evidence) |
| Target version | 2.78.0 (`VERSION`, `CHANGELOG.md` heading `## [2.78.0] - 2026-12-19`) |
| Approved scope | F03, F04, F06, F07, F11 corrected; F05 limited to guidance; F08 conditional (investigate, then label); F01, F02, F09, F10 out of software scope |
| Plan | `TurboEA-Assessment-Correction-Plan.md` |
| Browser evidence | `TurboEA-Assessment-Correction-Evidence/`: round 1 (20 screenshots, `acceptance-results.json`), Technology Radar fix (2 screenshots), round 2 (8 screenshots, `acceptance-results-round2.json`); EN and AR |
| Review decisions | Correction package and Radar fix accepted. The evidence-pack inclusion policy for hidden card types is **retained**; no further F08 change. |

## 1. Summary by finding

| ID | Status | Resolution in one line |
|---|---|---|
| F03 | **Fixed** | Initiatives and Projects are delivery containers, never changes, in all three gap consumers (one shared rule). |
| F04 | **Fixed** | Cross-model links can be authored from logical and physical entity panels, using the existing backend. |
| F05 | **Guidance added** (limited, as approved) | Gap Analysis, the Succeeds field and the Lineage section say which one classifies a replacement. |
| F06 | **Fixed** | A non-blocking warning for physical columns without a native type. Nothing is inferred and Publish stays enabled. |
| F07 | **Fixed** | The governance headline shows its value and the previous period's value. |
| F08 | **Reconciled and labelled** | The whole difference is hidden card types (118 cards). Both populations are now named. Inclusion policy unchanged. |
| F11 | **Fixed** | The compliance scan says "Not assessed" with the reason instead of a bare zero, and shows coverage when it was assessed. |
| F01, F02, F09, F10 | **No software change** (as approved) | Configuration or data findings; see §4. |
| Radar | **Fixed** (found during acceptance) | The Technology Standards radar draws its rings and sector lines again and no longer cuts off category names, in English and Arabic. |

## 2. Details per corrected finding

### F03 — Delivery initiatives counted as gaps

**Confirmed root cause.** The "changed card" selection (target/transition, or current + retire) had three copies:

- `reports.py` `gap_analysis_report`;
- `nora_program.py` `_gaps`;
- `nora_authoring.py` `_untraceable`.

None of them excluded delivery containers. A transition-state Initiative therefore counted as a change, and as untraceable because no initiative delivered it.

**NORA metamodel check.**

- `Initiative` (core seed) is the deliverer: the gap join links a change to an Initiative.
- NORA's `Project` (`seed_nora_strategic.py`, Strategy category) has relations only to Initiative (contained by), Organization, ServiceProvider and KPI, and none to architecture elements. It is a delivery container that can never deliver or be a change.
- Both are therefore excluded as changes; the deliverer stays `Initiative`.

**Resolution.**

- New `backend/app/services/gap_scope.py` holds one rule, used by all three consumers:
  - `DELIVERY_CONTAINER_TYPES = ("Initiative", "Project")`;
  - `DELIVERING_TYPE = "Initiative"`;
  - `changed_card_clause()`;
  - `is_change()`.
- The authoring signal also now counts current + retire changes, matching the report. Its text says "Architecture changes not linked to any initiative".
- The Transition Roadmap is unchanged and still lists delivery initiatives, as required.
- The Gap Analysis page and the user guide state that Gap Analysis and the Transition Roadmap serve different purposes.

**Before / after.** In the regression test landscape (a transition Initiative, a Project, a traced target, an untraced target and a retiring app):

| Consumer | Before | After |
|---|---|---|
| Gap Analysis report | Lists the Initiative as a change and as untraceable | Lists 3 changes, 2 untraceable, no Initiative or Project |
| NORA gap tile | Counts the Initiative | Total 1, untraceable 0 when only the traced target is a change |

- Browser, demo data: the Gap Analysis API returns 2 changes and 0 untraceable, with no Initiative or Project among them (EN and AR).
- Evidence: `F03-F05-gap-analysis-{en,ar}.png`.

**Changed files.**

- `backend/app/services/gap_scope.py` (new)
- `backend/app/api/v1/reports.py`
- `backend/app/api/v1/nora_program.py`
- `backend/app/services/nora_authoring.py`

### F04 — No way to author cross-model links

**Confirmed root cause.** The backend was complete:

- ops `link.create` / `link.delete`;
- `LINK_KINDS`;
- `check_link_writes` (level, visibility, entity existence in the draft or the pinned revision);
- shaped `links` in the content;
- the links endpoint.

But no UI ever sent `link.create`. The conceptual inspector only displayed links.

**Resolution (UI only, no backend change).**

- **Entity panel.** `EntityEditor` gains a **Cross-model links** block on logical and physical models only. It lists the entity's outgoing links, each with:
  - the kind (Refines / Implements);
  - a link to the target, or to its pinned revision;
  - the target model's name;
  - the pinned revision;
  - a remove button (`link.delete`).
- **Add button.** The button reads **Refines a concept…** on a logical model and **Implements a logical entity…** on a physical one. It is disabled when the model is read-only (a published revision) or has unsaved edits, the same rule the existing inventory-trace button follows.
- **New `CrossModelLinkDialog`.**
  - Offers only models the reader may view (`GET /data-models`), of the required level, not archived.
  - Optionally pins a published revision (`GET /data-models/{id}`), whose entities are read from `GET /data-models/{id}/revisions/{n}`.
  - Sends exactly one `link.create` through the existing command path.
  - Server validation, permissions and audit are unchanged.
- **Suggestions, never auto-links.** Candidates that trace to the same inventory card as the source entity are listed first and marked **Suggested** (pure helper `crossModelLinks.ts`). Nothing is created until the user presses **Link**.
- **Conceptual side.** It stays a link target only. Its empty text now says where links are authored.

**Before / after.**

- Before: no control existed anywhere in the UI.
- After, browser on synthetic data, in EN and AR:
  1. Open the Human resources logical model and select Employee.
  2. Click Refines a concept…
  3. Choose Acceptance Concepts and Published revision 1. "Employee concept" (same inventory card) is listed first and marked Suggested; "Unrelated concept" is second.
  4. Before **Link** is pressed, 0 links exist.
  5. After it, 1 `refines` link is pinned to revision 1, and the conceptual entity's links endpoint lists it as incoming.
  6. Removing it leaves 0 links.
- Evidence: `F04-1-entity-panel-*`, `F04-2-dialog-*`, `F04-3-linked-*` (`-en`, `-ar`).

**Changed files.**

- `frontend/src/features/data-models/crossModelLinks.ts` (new)
- `frontend/src/features/data-models/CrossModelLinkDialog.tsx` (new)
- `frontend/src/features/data-models/EntityEditor.tsx`
- `frontend/src/features/data-models/conceptual/ConceptualInspector.tsx`
- `en|ar/diagrams.json`

### F05 — Lineage predecessor vs Succeeds (limited)

**Confirmed root cause.** Replacement classification reads `successor_id` (the **Succeeds** field), or change type replace/consolidate. Lineage predecessors are a separate relation and were never read. The two are not synchronised, and nothing in the UI said so.

**Resolution (guidance only).** Short explanatory text was added in three places:

- the Gap Analysis report (an info panel that also covers the F03 purpose statement);
- the Succeeds dialog;
- the Lineage section.

The user guide has a matching section. There is no auto-sync, and no scenario or roadmap change.

**Evidence.** `F03-F05-gap-analysis-{en,ar}.png`.

**Changed files.**

- `GapAnalysisReport.tsx`
- `SuccessorFieldSection.tsx`
- `SuccessorsSection.tsx`
- `en|ar/reports.json`
- `en|ar/cards.json`

### F06 — Physical columns without a native type

**Confirmed root cause.** `_physical_advisories` raised no finding for an empty `native_type`, so an unimplementable physical model looked clean.

**Resolution.**

- New advisory finding `DM_NATIVE_TYPE_MISSING`:
  - severity `warning`, so not blocking (`blocking()` filters errors only);
  - lists the affected column ids;
  - infers no type.
- The review dialog renders finding messages through a translatable key (`dataModels.findingMessage.<code>`), falling back to the server text.

**Before / after.**

- Before: no finding.
- After, browser:
  - English: the publish review shows "Blocking errors: 0 · Warnings: 1 · Columns without a native database type: 1 …" and **Publish revision 1** is enabled.
  - Arabic: the same, translated.
- Evidence: `F06-publish-review-{en,ar}.png`.

**Changed files.**

- `backend/app/services/data_model/semantic.py`
- `frontend/src/features/data-models/workspace/WorkspaceFrame.tsx`
- `en|ar/diagrams.json`

### F07 — Governance headline and previous value missing

**Confirmed root cause.** `ExecutiveOverview` had no `governance` branch. The tile got no value, and the previous value fell through to "Not available for Q3" although history existed.

**Resolution.** A `governance` branch renders the existing metric with `pct()` for both the current and the previous value. The period, permission and scope rules are those of the existing endpoint and are unchanged. When the metric is unavailable, the existing unavailable reason text shows, for example "no eligible decisions".

**Before / after.**

- Before: no headline, and "Not available for Q3".
- After, browser on demo data: **42.9%**, "Previous 50% in Q3 · FY 2026" (EN and AR).
- Evidence: `F07-executive-overview-{en,ar}.png`.

**Changed files.** `frontend/src/features/dashboard/executive/ExecutiveOverview.tsx`

### F08 — Evidence pack vs NORA dashboard populations

**Read-only investigation.**

- Run against the local Docker database (`turboea-db-1`) in a session with `default_transaction_read_only=on`.
- No record was written.

| Population | Non-archived | Approved |
|---|---|---|
| All cards (evidence pack rule) | 483 | 478 |
| Hidden card types | 118 | 118 |
| Visible card types (NORA dashboard rule, admin reader) | 365 | 360 |

**Hidden-type breakdown.**

| Card type | Cards |
|---|---|
| ITComponent | 32 |
| Organization | 28 |
| BusinessContext | 18 |
| TechCategory | 16 |
| Provider | 15 |
| Journey | 5 |
| Platform | 4 |
| **Total** | **118** |

No card has a type missing from the metamodel.

**Reconciliation.**

- The assessment recorded 480/478 for the pack and 362/360 on the NORA page. Both differences are exactly 118: 480 − 362 = 118 and 478 − 360 = 118.
- Today the database holds 3 more non-archived, non-approved cards in visible types (483/365). The difference is still exactly 118.
- **Hidden card types explain the whole difference.**
- For a non-admin reader the dashboard can be lower still, because it also applies the reader's card read scope.

**Confirmed root cause.**

- `nea_evidence.build_evidence_pack` counts every non-archived card.
- The NORA dashboard applies `CardReadScope` + `visible_type_clause` (decision D-01).
- Neither said which population it counted.

**Resolution (labelling only; inclusion policy unchanged).**

- **Pack Overview sheet.** It gains a "Card population" row naming the rule, plus three counts:
  - cards counted;
  - cards in hidden card types;
  - cards in visible card types.
- **Pack summary.** Gains the additive keys `cards_total`, `cards_hidden_types`, `cards_visible_types`. No frontend reads the summary, so nothing breaks.
- **NORA dashboard.** A caption under the first tile row states its population and why the pack's totals can be higher.
- Evidence: `F08-nora-population-{en,ar}.png`.

**Policy decision: retained.** Excluding hidden types from the pack would make the two totals agree, but would remove 118 cards from evidence an auditor receives, including ITComponent and Organization records. The reviewer decided to keep the existing inclusion policy; the pack is only labelled.

**Changed files.**

- `backend/app/services/nea_evidence.py`
- `frontend/src/features/nora/NoraProgramPage.tsx`
- `en|ar/nav.json`

### Technology Radar — rings missing and category names clipped

Found while checking F11 in the browser, then approved.

**Confirmed root cause.** `TechRadarPolar.tsx` has three defects:

1. It drew the rings, sector lines and label colours with MUI CSS variables (`var(--mui-palette-divider)` and others). This app's theme does not enable those variables, so the strokes resolved to nothing and only loose dots were drawn.
2. Category names sit outside the outer ring, but the SVG view box ended at the ring's edge, so long names were cut off ("gration", "Techno").
3. On an Arabic page the SVG inherited right-to-left direction, which reverses the meaning of `textAnchor` and would push the names into the rings.

**Resolution.**

- Colours are taken from the theme object (`useTheme().palette`).
- The view box is padded around the radar.
- The SVG is laid out left to right; Arabic text still reads correctly.
- The radar's layout, rings and placement rules are unchanged. This is not a redesign.

**Before / after.**

- Before: dots only, no rings or sector lines, and clipped names (`F11-tech-standards-en.png` from round 1, Radar tab).
- After: rings and sector lines drawn (34 visible strokes), and all six category names fully inside the radar in English and Arabic.
- Evidence: `radar-fixed-{en,ar}.png`.

**Test.** New `TechRadarPolar.test.tsx`, 4 tests. 3 of them fail on the old code and all pass with the fix.

**Changed files.**

- `frontend/src/features/tech-standards/TechRadarPolar.tsx`
- `frontend/src/features/tech-standards/TechRadarPolar.test.tsx` (new)

### F11 — Zero violations vs an unassessed population

**Confirmed root cause.** `GET /tech-standards/compliance-scan` returned only violation counts, so "0" was shown whether or not anything had been assessed.

**Resolution.**

- **API.** The scan reuses the existing GOV-03 assessment (`assess_standard_compliance`) and adds an `assessment` block:
  - `{status: "unavailable", reason: {code}}`, or
  - `status: "ok"` with `assessed`, `compliant`, `violating`, `population`, `compliance_pct`, `coverage_pct`.
  - It carries counts only, never rows, and the card read scope is applied (`scan_with_assessment` added to the read-scope guard).
- **API compatibility.**
  - The `summary` and `violations` keys are unchanged; the block is additive.
  - The only API consumer is the radar page.
  - An older server without the block is handled as "unknown" and falls back to the previous display.
- **UI.**
  - When unassessed, it shows an info panel with the reason, a **Not assessed** chip in place of the violations count, and an empty-table text saying nothing was assessed.
  - When assessed, it shows a coverage chip: "Assessed: n of N (p%)".

**Before / after.**

- Before: "0 violations" on demo data where no category is governed.
- After: "Not assessed", reason "No technology standard references a category yet, so there is nothing to assess." (EN and AR).
- Evidence: `F11-tech-standards-{en,ar}.png`.

**Changed files.**

- `backend/app/services/tech_standards_scan.py`
- `backend/app/api/v1/tech_standards.py`
- `frontend/src/features/tech-standards/complianceAssessment.ts` (new)
- `TechnologyStandardsRadar.tsx`
- `en|ar/reports.json`

## 3. Test results

| Suite | Scope | Result |
|---|---|---|
| Backend, DB-backed, isolated throwaway Postgres (`test/docker-compose.test.yml`, tmpfs, removed afterwards) | `test_governance_approval`, `test_nora_program`, `test_tech_standards`, `test_nea_evidence`, `test_data_models`, `test_tech_standards_scan`, `test_gap_scope`, `test_report_services_require_read_scope`, `test_data_model_physical`, `test_relation_lifecycle_guard`, `test_card_read_scope_guard` | **160 passed**, 0 failed |
| Backend regression proof | The 5 new API/service regression tests run against the pre-fix source (fix stashed) | **5 failed before, 5 passed after** |
| Frontend (Vitest) | 13 changed or new test files: data models, tech standards, executive overview, gap analysis, Succeeds/Lineage, NORA page | **235 passed** |
| Frontend regression proof (earlier in the session) | ExecutiveOverview governance test, and TechnologyStandardsRadar tests with the fix stashed | Failed before, passed after (the compatibility test passes in both, by design) |
| Browser acceptance (isolated stack, see below) | 29 scripted checks + 2 publish-review checks, EN and AR | **All passed**, no page errors |
| EN/AR locale parity | `scripts/i18n/check_locales.py report` | 0 fatal UI gaps; every changed doc page has its Arabic sibling |
| Lint and types | `ruff format` / `ruff check` on the whole backend; `tsc --noEmit`; ESLint on changed files | Clean (ESLint: 2 warnings on lines this branch did not touch) |
| OpenAPI spec | `scripts/dump_openapi.py` | No change from this branch (the local run produced unrelated upload-schema formatting drift, which was reverted) |

**Isolated browser environment.**

- The branch backend ran on port 8011 against its own `turboea_accept` database, inside the throwaway test container, with `SEED_DEMO=true`.
- The branch frontend ran under Vite on port 5179.
- System Chrome was driven by Playwright from scratch scripts that were not added to the repository.
- Fixtures were created through the API in that database only: a conceptual model with one published revision, a physical model, and one inventory link on the HR model.
- The user's running instance and its database were only read for F08, never written.

**Round 2 (outstanding verification), on a fresh throwaway database with `SEED_DEMO=true`.**

Test data was created through the API in that database only:

- **F04:** HR logical model published as revision 1; a physical model; a view-only role and user.
- **F11:** two technology categories, one governed by a *preferred* standard and one by a *prohibited* standard. Each has one IT component and one application using it.

21 checks were run: 20 passed and 1 failed, with no page errors.

| Area | Check | Result |
|---|---|---|
| F04 Implements (EN) | A physical table's panel offers **Implements a logical entity…**; the dialog is titled for the implements link | Pass |
| F04 Implements (EN) | Only logical models are offered as targets (Customer orders, Human resources, الخدمات الحكومية) | Pass |
| F04 Implements (EN) | Pinning to Published revision 1 lists that revision's entities (Department, Employee, Position) | Pass |
| F04 Implements (EN) | `link.create` records one `implements` link to Human resources / Employee, pinned to revision 1 | Pass |
| F04 Implements (AR) | The dialog opens in Arabic | Pass |
| F04 read-only | The published revision page (`/data-models/{id}/revisions/1`) offers no link authoring and no links block | Pass |
| F04 read-only | A write sent against an old revision number is refused (HTTP 409) | Pass |
| F04 read-only (EN, AR) | A view-only user sees the link, but **Implements…** and remove are disabled | Pass |
| F04 read-only (EN, AR) | That user's `link.delete` sent directly to the API is refused (HTTP 403) | Pass |
| F04 pinning label | After renaming the target entity in the logical **draft**, the pinned link should still show revision 1's name | **Fail**: it shows the draft's new name (see §5) |
| F11 assessed (API) | `status: ok`, assessed 4, compliant 2, violating 2, population 60, coverage 6.7% | Pass |
| F11 assessed (EN, AR) | Coverage chip "Assessed: 4 of 60 (6.7%)" / "المُقيَّم: 4 من 60 (6.7%)"; no "Not assessed" state | Pass |
| F11 assessed (EN, AR) | Both violating cards are listed (the Oracle component directly, the application via that component); both compliant cards are absent | Pass |

Evidence:

- `F04-implements-dialog-{en,ar}.png`
- `F04-implements-linked-en.png`
- `F04-published-revision-readonly-en.png`
- `F04-readonly-viewer-{en,ar}.png`
- `F11-assessed-{en,ar}.png`
- `acceptance-results-round2.json`

The throwaway database was removed afterwards.

One unrelated flaky result: a run of the whole `features/data-models` folder failed 3 `ConceptRelationshipDialog` tests (one took 15 s). The file was not changed, and it passed 27/27 when run alone.

## 4. Findings with no software change (as approved)

- **F01:** the initiative report staleness threshold is an administrator setting (`initiativeReportStalenessDays`).
- **F02, F09, F10:** content, configuration or process items recorded in the plan.

## 5. Remaining limitations and untested parts

- **F04, label of a pinned link (existing backend behaviour, not changed).**
  - **What works:** a link pinned to a published revision stores that revision, the server checks the target entity against it, and the link opens that revision.
  - **What does not:** the target's displayed *name* is looked up in the target model's current draft (`_shape_links` → `entity_names`, `backend/app/services/data_model/conceptual.py`). After a draft rename, a pinned link shows the new name. If the entity were deleted from the draft, it would likely show "Entity removed" although the pinned revision still holds it; this case was not tested.
  - **Why it was left:** fixing it is a backend change outside the approved F04 scope ("no backend redesign"). It is recorded here for a separate decision.
- **F11 and F04 verification gaps from round 1** are closed by round 2 (§3).
- **F06, Arabic finding header.** The severity and code line in the review dialog ("WARNING · DM_NATIVE_TYPE_MISSING") stays in English. This is existing behaviour for every finding and was left unchanged.
- **F06, API-created tables.** Entities created through the API have no layout in the Main view, so the canvas reads "This model is empty" for the fixture model. This is existing behaviour, unrelated to the change.
- **Docs build.** `mkdocs build --strict` was not run because MkDocs is not installed here. The additions are plain text with no new images or links.
- **Mutation testing.** Not run locally, per the repository rule. It runs in CI; read the `Backend` / `Frontend` / `MCP Mutation Tests` results on PR #29.
- **Other locales.** Dormant locales (de, fr, es, it, pt, zh, ru, da) were not translated, per the fork's EN/AR rule.
- **Full suites.** Not run, per the instruction to avoid full-suite repetition.

## 6. Deviations from the plan

- **Technology Radar.** The radar fix was not in the plan. It was found during acceptance, reported, and approved.

- **F08.** Beyond the pack Overview rows, the pack summary gained three additive count keys. The labelling uses the NORA dashboard caption rather than a per-tile caption: one note covers every count on the page.
- **F05.** Guidance was placed in three spots (report, Succeeds dialog, Lineage section) and the user guide, with no other change.
- **F03.** The NORA authoring "untraceable" signal now also counts current + retire changes. It previously used a narrower copy of the rule; aligning it was part of "correct all three consumers".
- **F04.** Existing EN/AR strings ("Cross-model links", "Refines", "Implements", "Entity removed") were reused rather than duplicated.
- **Documentation.** Gap Analysis, technology standards compliance and the NORA vs evidence-pack populations had no guide page. Short sections were added to `docs/guide/reports.md` (and its Arabic sibling) rather than new pages.
