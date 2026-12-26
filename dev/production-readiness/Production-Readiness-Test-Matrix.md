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
