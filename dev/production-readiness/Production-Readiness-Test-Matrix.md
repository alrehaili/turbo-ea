# Production readiness: test matrix

The browser checks use a throwaway database filled with a synthetic acceptance workbook (89 cards). It is no evidence about any organization.

## Phase 1

| Finding | Expected on the acceptance data | Automated test | Browser |
|---|---|---|---|
| F01 | Baseline 65, actual 75, target 95, unit Percentage, progress 33.3 %, recorded but not verified; two KPIs without values show no value, not zero | `test_kpi_values.py`, `TestKpiScorecard`, `reportCounting.test.tsx` | Pass, light and dark |
| F02 | 1 project counted, 1 cancelled named apart, its budget left out; same project count as Strategy Contribution | `test_report_corrections.py` | Pass |
| F03 | Both data entities under their one domain, none without a domain | `test_report_corrections.py`, `test_reports.py` | Pass |
| F04 | Both virtual machines once; 16 assets listed 16 times | `test_placement.py`, `test_report_corrections.py` | Pass |
| F05 | 1 asset without a data center (its link is not recorded); 4 products and licences apart | `test_placement.py`, `test_report_corrections.py` | Pass |
| F06 | 3 pairs. Before recording: 2 Create, 1 "?". After recording No, Yes, Yes, Unknown on one relationship: the matrix, the card and the Excel workbook show the same; a 1.5.0 database gets the attributes and keeps its relationships; no other relationship has them | `reportCounting.test.tsx`, `relationAttributeBadges.test.ts`, `TestOperationsOnData`, `test_govorg_metamodel.py` | Pass, light, dark and Arabic |
| F07 | The governance service shows no other service's cards and no cancelled project; the other service keeps all its layers | `test_report_corrections.py` | Pass, light, dark and Arabic |
| F08 | 2 applications, 1 module apart; Capability Map also counts 2 | `test_report_corrections.py`, `reports.test.tsx` | Pass |
| F09 | 13 changed, 6 only used, 19 affected; a cancelled project says so | `test_report_corrections.py`, `reportActions.test.tsx` | Pass, light, dark and Arabic |
| WP1.9 Freshness | 89 never confirmed, 0 overdue | `test_report_corrections.py` | Pass |
| WP1.9 Current and target | 83 current, 88 target, 5 new, 1 card without a state not counted | `reportCounting.test.tsx` | Pass |
| WP1.9 Value chain | Says that no capability is classified as core, and lists the three | `reportCounting.test.tsx` | Pass |
| WP1.9 Readiness | 89 drafts, readiness not assessed; 83 current cards not approved, as in Current vs Target | `test_report_corrections.py` | Pass |

## Independent test

The owner had version 2.83.1 tested independently in a local browser on 26 December 2026, on the synthetic acceptance data. F01 to F05, F07 to F09 and all five consistency checks between reports passed. Arabic, right to left and the dark theme passed on the Business Value Chain. The first load of that page was slow; this is L01 in the tracker. F06 was completed after this test.

## Test runs

On 26 December 2026, on a Windows computer:

| Run | Result |
|---|---|
| Backend, affected files (reports, KPI, read scope, executive dashboard, guards) | 759 passed. After the readiness correction, the readiness and correction tests again: 247 passed |
| Frontend, `features/reports` | 3046 passed, 1 failed on the old wording "Stale (90+ days)"; corrected and passed |
| Frontend, `govorg-reports`, `ppm`, `cards/sections`, `i18n`, `lib` | 5124 passed, 2 failed, both in unchanged files and caused by the computer, see below |
| Types, ESLint (0 errors), Ruff, API document, translation gaps, guard ratchet | Pass |

F06, afterwards: 382 backend tests (GovOrg reports, metamodel, workbook, relationship rules) and 50 frontend tests passed.

The two failures: `dateColumnFilter.test.ts` assumes a time zone near UTC and passes with `TZ=UTC`. `archimate.test.ts` looks for Unix line ends, which a Windows checkout does not have; this cause is read from the code, not run on Linux.

## Not verified

- The CI of the repository, mutation scores included: the branch is not pushed.
- The full backend and frontend suites; only the affected parts ran.
- `mkdocs build --strict`: MkDocs is not installed on this computer.
- The scan for organization names: its list of names is not on this computer. The generic rules ran and found nothing in the changed files, and the changes were searched by hand.
- Excel and Word files of the corrected reports, opened in Office. Their content is covered by automated tests only.
- Reports with real data volumes (WP3.7).

## Phase 2

Measured on 26 December 2026 with the synthetic acceptance data. Load times are for the first visit to a production build on a simulated 10 Mbit/s line with 40 ms delay.

| Page | Before | After |
|---|---|---|
| Business Value Chain | 2.7 s, 2221 KB | 2.1 s, 1447 KB |
| Application Portfolio | 6.9 s, 5411 KB | 3.4 s, 2158 KB |
| Inventory Readiness | 5.4 s; 545 database queries, 1.03 s | 2.4 s; 124 queries, 0.41 s |
| Cost | 6.2 s | 3.2 s |
| Technology layer | "No cards" after 4.0 s, then 212 more requests | Complete after 2.4 s, 33 requests |

L01: the slow first load in the independent test came from the development server, which sends 448 separate files (4.3 s, 11.9 MB). The production build on the same computer took 0.95 s.

An automated visit to 81 pages with delayed data, before and after: pages without a title while loading 19 and 1; a title without a loading sign, or a false message, 12 and 0; pages with internal names 4 and 1; repeated requests 10 and 1. The page without a title and the page with internal names were corrected afterwards. The repeated request on the cost page remains.

| Item | Check | Result |
|---|---|---|
| WP2.1 | All Reports and the Reports menu in Arabic, light and dark | Pass |
| WP2.1 | A report the user may not open is not listed; saved addresses unchanged | `ReportCatalogPage.test.tsx`, `navItems.test.ts` |
| WP2.5 | An untouched export, English and Arabic: 400 rows unchanged, 0 errors | Pass |
| WP2.5 | A new application with a value from every list the workbook offers is accepted | `test_workbook.py` |
| WP2.5 | A refused new card with four relationships: one error to correct, the four name its row | Pass, also in the browser |
| WP2.5 | Swapped From and To is recognized | Pass, also in the browser |
| WP2.5 | A file with errors writes nothing | `test_workbook.py` |

Local tests covered the changed files only, as the owner asked. The earlier import attempts (217 errors, then 1) could not be repeated: their files were not kept. The review of the template found missing guidance as the avoidable cause: allowed values of multi-value columns, the direction of a relationship, and which column belongs to which relationship were nowhere in the file, and every relationship of a refused card counted as an error of its own. No defect was found in what an accepted file writes.

## Phase 2, operational readiness

Checked by hand on 26 December 2026, on a production build with the operational data set. **Automated tests were deferred by the owner: none was written or run for these changes.** Only the type check, the linters, the translation check and the build ran.

Figures of the executive on this data set:

| Figure | Value |
|---|---|
| Cards | 125: 101 approved, 16 draft, 5 in review, 2 returned, 1 changed after approval |
| Strategy achievement | 1 of 3 on target; 3 of 6 strategic KPIs have a verified value |
| Project delivery | 33.3 % on track; 3 of 6 projects in flight have reported |
| Architecture review coverage | 66.7 %, 4 of 6 |
| Standards compliance | 71.4 % |
| Benefits | Planned 900,000; reported 90,000; confirmed by Finance 365,000 |
| Escalations | 2 of 4 open risks |
| Evidence pack | 734 of 734 mapped; 581 apply, 528 evidenced (90.9 %), 52 missing, 1 exception; 10 do not apply; 143 not assessed |

Time until the last data of the page, same computer: Business Value Chain 0.58 s, Service Traceability 0.53 s, CRUD Matrix 0.53 s.

Deferred regression tests: import and promotion in review mode; who may decide a step; "In review" in filters and pipeline; the benefit error; GovOrg process maturity; owners in the evidence pack; the connection given up when a page is left; card names in the reader's language; the two corrected tiles.
