# Production readiness: tracker

The owner had Phase 1 tested independently in a local browser on 26 December 2026 (version 2.83.1): F01 to F05, F07 to F09 and the five consistency checks between reports passed. Arabic, right to left and the dark theme were checked on the Business Value Chain. F06 was sent back for completion, see F06b.

Status values: Pending, In progress, Implemented, Automated test passed, Browser verified, Blocked, Accepted, Closed. Evidence is in the [test matrix](Production-Readiness-Test-Matrix.md).

| ID | Phase | Work package | Finding | Priority | Acceptance criteria | Status | Evidence | Commit |
|---|---|---|---|---|---|---|---|---|
| F01 | 1 | WP1.1 | KPI Scorecard shows no actual value, unit or progress | P1 | Recorded values shown; missing is not zero; achievement needs verified and ratified | Accepted | Independent test 2026-12-26; Matrix F01 | `8a66142dc`, `5cfb43dde` |
| F02 | 1 | WP1.2 | Executive Strategy Map counts a cancelled project and its budget | P1 | Cancelled work left out of counts and budgets; each project once | Accepted | Independent test 2026-12-26; Matrix F02 | `8a66142dc`, `5cfb43dde` |
| F03 | 1 | WP1.3 | Data entities shown as ungrouped | P1 | Entities under their recorded domain | Accepted | Independent test 2026-12-26; Matrix F03 | `8a66142dc`, `5cfb43dde` |
| F04 | 1 | WP1.5 | Virtual machines listed twice | P1 | One place per data center | Accepted | Independent test 2026-12-26; Matrix F04 | `8a66142dc`, `5cfb43dde` |
| F05 | 1 | WP1.5 | Located assets shown as unassigned | P1 | Only assets without a containment path are unassigned | Accepted | Independent test 2026-12-26; Matrix F05 | `8a66142dc`, `5cfb43dde` |
| F06a | 1 | WP1.4 | CRUD matrix is a lineage table and reads Read into general links | P1 | A matrix that shows recorded operations and marks the unknown | Browser verified | Matrix F06 | `5cfb43dde` |
| F06b | 1 | WP1.4 | The metamodel cannot record Read, Update and Delete | P2 | Yes, No and Unknown for each operation, on *Application Uses Data Entity* only | Browser verified | Matrix F06; decision GD-45, metamodel 1.6.0; not yet part of an independent test | `ff70d3cd4` |
| F07 | 1 | WP1.6 | Service trace spreads through owners and projects | P1 | Only dependencies lead further; the path is shown | Accepted | Independent test 2026-12-26; Matrix F07 | `8a66142dc`, `5cfb43dde` |
| F08 | 1 | WP1.7 | A module counts as an application | P1 | Applications only; modules apart; equal to Capability Map | Accepted | Independent test 2026-12-26; Matrix F08 | `8a66142dc`, `5cfb43dde` |
| F09 | 1 | WP1.8 | Changed assets shown as only used | P1 | No changed asset is only used; totals unique | Accepted | Independent test 2026-12-26; Matrix F09 | `8a66142dc`, `5cfb43dde` |
| S01 | 1 | WP1.9 | Freshness and Data Quality both say stale for different things | P2 | Never confirmed, overdue and not edited told apart | Accepted | Independent test 2026-12-26; Matrix WP1.9 | `8a66142dc`, `5cfb43dde` |
| S02 | 1 | WP1.9 | Target counted 89 with a card that has no state | P1 | 83 current, 88 target | Accepted | Independent test 2026-12-26; Matrix WP1.9 | `5cfb43dde` |
| S03 | 1 | WP1.9 | Value chain says there is no capability | P2 | Says that none is classified as core | Accepted | Independent test 2026-12-26; Matrix WP1.9 | `5cfb43dde` |
| S04 | 1 | WP1.9 | Readiness counts a data model card as current | P2 | Same current count as Current vs Target | Accepted | Independent test 2026-12-26; Matrix WP1.9 | `8a66142dc` |
| S05 | 1 | WP1.9 | GovOrg KPI target ratified without unit and direction, so it could never count as achieved | P1 | Unit and direction recorded at ratification | Automated test passed | `test_report_corrections.py`; not tried in the browser | `8a66142dc` |
| T01 | 1 | WP1.10 | Regression tests of Phase 1 | P1 | A test for each correction; CI passes | Automated test passed | Test matrix; CI not run yet | `8a66142dc`, `5cfb43dde` |
| M01 | 1 | WP1.6 | Layer names on Service Traceability are English in Arabic | P3 | Layer names in the reader's language | Browser verified | Matrix, Phase 2 | `feat` commit of 2.84.0 |
| M02 | 1 | WP1.8 | The project field stays empty when Project Alignment is opened by a link | P3 | The field names the project | Browser verified | Matrix, Phase 2 | `feat` commit of 2.84.0 |
| M03 | 1 | WP1.9 | Target Architecture Landscape shows type keys, not labels | P3 | Names, also in the four other reports with the same defect | Automated test passed | Matrix, Phase 2 | `25a8d2eef` |
| M04 | 2 | WP2.2 | Arabic texts with a number turn English for 0, 2 and 3 to 99 | P2 | Every plural form present; a guard test | Browser verified | `arabicPlurals.test.ts` | `feat` commit of 2.84.0 |
| L01 | 2 | WP2.4 | The Business Value Chain is slow on its first load | P2 | Measured before and after; cause named | Automated test passed | Matrix, Phase 2: the development server was the cause; production build measured | `25a8d2eef` |
| WP2.1 | 2 | WP2.1 | Report navigation | | As in the brief | Browser verified | Matrix, Phase 2 | `feat` commit of 2.84.0 |
| WP2.2 | 2 | WP2.2 | Report UX consistency | | As in the brief | In progress | Titles, descriptions, loading, errors and labels done; see the handover for the rest | `25a8d2eef`, `feat` commit of 2.84.0 |
| WP2.3 | 2 | WP2.3 | Overlapping reports | | As in the brief | Implemented | `docs/guide/reports.md`, Reports that look alike | `feat` commit of 2.84.0 |
| WP2.4 | 2 | WP2.4 | Performance and loading | | As in the brief | Automated test passed | Matrix, Phase 2 | `25a8d2eef` |
| WP2.5 | 2 | WP2.5 | Excel import and export | | As in the brief | Browser verified | Matrix, Phase 2 | `feat` commit of 2.84.0 |
| WP3.1 | 3 | WP3.1 | Architecture domain acceptance | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.2 | 3 | WP3.2 | Governance and approval | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.3 | 3 | WP3.3 | Roles and permissions | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.4 | 3 | WP3.4 | Designers and model persistence | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.5 | 3 | WP3.5 | Executive reporting | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.6 | 3 | WP3.6 | Evidence readiness | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.7 | 3 | WP3.7 | Performance and scalability | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.8 | 3 | WP3.8 | Deployment and operation | | As in the brief | Pending | Waits for Gate 2 | |
| OR1 | 2 | WP2.1 (second brief) | The acceptance data had one state for everything: no approvals, results or decisions | P2 | A repeatable data set with every operational scenario | Implemented | Loaded twice into an empty database, 0 refusals | `feat` commit "operational readiness" |
| OR2a | 2 | WP2.2 (second brief) | An Excel import or a target promotion could store a card as approved without its reviewers | P1 | In review mode only the reviewers approve | Implemented | API: an import asking for Approved is stored as Draft with the reason. The promotion is not tried | `feat` commit "operational readiness" |
| OR2b | 2 | WP2.2 (second brief) | Cards in review could not be found: the state was missing from filters, charts and import | P2 | "In review" wherever a status is chosen or counted | Browser verified | Browser | `feat` commit "operational readiness" |
| OR2c | 2 | WP2.2 (second brief) | Review steps showed internal role keys, actions were offered to people who may not decide, and the reason for a return was hidden | P2 | Role names, own actions only, reason in view | Browser verified | Browser, as chief architect; the other people through the API | `feat` commit "operational readiness" |
| OR3a | 2 | WP2.3 (second brief) | Validating, changing or closing a benefit ended in a server error | P1 | The benefit is saved and shown | Implemented | API, in the load | `feat` commit "operational readiness" |
| OR3b | 2 | WP2.3 (second brief) | Process maturity was always unknown on GovOrg | P1 | Recorded levels are counted | Implemented | API | `feat` commit "operational readiness" |
| OR3c | 2 | WP2.3 (second brief) | The overview showed planned savings of 0 where none is recorded, and 33.3 % "of 8 projects" where 3 had reported | P1 | Missing is not zero; the base of a share is named | Browser verified | Browser | `feat` commit "operational readiness" |
| OR4 | 2 | WP2.4 (second brief) | The evidence pack did not name an owner and could not be filtered | P2 | Requirement, element, approved card, owner, evidence and exception in one row | Browser verified | Browser, English and Arabic | `feat` commit "operational readiness" |
| OR5a | 2 | WP2.5 (second brief) | Pages stalled for seconds: each page left behind kept its live connection until the browser had none free | P1 | A page that is left gives up its connection | Browser verified | Browser: a card page loads its data in about 1 s instead of 4 s | `feat` commit "operational readiness" |
| OR5b | 2 | WP2.5 (second brief) | GovOrg reports called cards by their English name in Arabic | P2 | The Arabic name where one is recorded | Browser verified | Browser | `feat` commit "operational readiness" |
| OR5c | 2 | WP2.5 (second brief) | Service Traceability opened empty without a hint; report labels were cut off | P3 | A hint; whole labels | Implemented | Browser | `feat` commit "operational readiness" |

## EA management and governance reporting

Requested on 27 December 2026. Baseline, root causes and acceptance criteria are in [EA reporting: baseline and plan](EA-Reporting-Baseline-and-Plan.md). MR0 is done. **MR1 to MR6 are implemented as one package (2.85.0).** It is on `main` with 2.86.0 since pull request 42. *Regression run pending* below refers to the time before that merge. Open: the owner's browser review. The list of what is not verified is in section 13 there. D1 to D11 are the defects named there.

| ID | Work package | Finding | Priority | Acceptance criteria | Status | Evidence |
|---|---|---|---|---|---|---|
| MR0 | Baseline reconciliation | The reviewed workspace holds the NORA metamodel, so the GovOrg reports are hidden there | P1 | The owner approves the plan | Implemented | Baseline, sections 1 to 3; GovOrg test environment, section 1a |
| MR1.1 | Reporting integrity | D1: the exception matrix shows an expired exception as pending, a submitted one as approved, and omits closed ones | P1 | Same split as the register | Implemented | All seven states in tests; GovOrg 4, NORA copy 9 in the browser |
| MR1.2 | Reporting integrity | D2: on NORA the Strategy Map refers to a report that is not there | P3 | No text names a missing report | Implemented | NORA copy in the browser |
| MR1.3 | Reporting integrity | D3, D9: the Process Map does not know the stored automation and maturity levels | P1 | Every recorded level coloured, on both metamodels | Implemented | Every GovOrg level in tests; both metamodels in the browser |
| MR1.4 | Reporting integrity | D4, D5, D6, D10, D11: the gap reports count by different rules, mix project status with kind of change and show an estimated priority | P1 | One total; no value nobody recorded | Implemented | 22 changes in all four reports; tests fail on the code before |
| MR1.5 | Reporting integrity | D7: a stored update notice of the original project survives the update | P2 | No such notice | Implemented | Tests; NORA copy after start |
| MR1.6 | Reporting integrity | D8: the executive page counts a cancelled project, EA Value does not | P2 | Same number of projects in every state | Implemented | 8 and 8; tests for four states |
| MR2 | Strategic coverage | Capabilities without an objective, by unit and type, are not shown | P1 | Each capability once; operational ones are not failures | Implemented | Regression run and browser review pending |
| MR3 | Digitalization candidates (FC05-06) | No link from a candidate to the project that changes it | P1 | Direct and indirect apart; a link proves no completion | Implemented | Regression run and browser review pending. Rule 1 is shown as proposed |
| MR4 | Governance compliance | A bypass is not told apart from a pending review | P1 | One state for each project; no invented closure of conditions | Implemented | Regression run and browser review pending; 35 cases of the state passed. Rule 2 is shown as proposed |
| MR5 | Architecture changes | No totals by domain | P1 | Domain totals add up to the shared total | Implemented | Regression run and browser review pending |
| MR6 | Executive Dashboard (FC05-24) | Five figures in existing sections | P2 | Each figure equals its report | Implemented | Regression run and browser review pending. Rules 3 and 4 have no threshold, so two figures read *Not available*. Planned benefits and planned savings are two measures |

## EA governance workflow

Requested on 27 December 2026 after the [assessment](../../EA-Governance-and-NORA-Program-Assessment.md). Details are in the [implementation plan for WP-1 to WP-3](EA-Governance-WP1-WP3-Implementation-Plan.md). **The owner approved the plan in principle, and G1 to G7 are implemented as 2.86.0, and are on `main` since pull request 42. *Tests not run* below refers to the time before its CI.** The workflow is inactive. The browser review is open. A1 to D5 are the acceptance criteria in its section 16, Q1 to Q11 the decisions in its section 2; section 20 records the result and what is not verified.

| ID | Work package | Finding | Priority | Acceptance criteria | Status | Evidence or next step |
|---|---|---|---|---|---|---|
| G0 | Implementation plan, WP-1 to WP-3 | The assessment and the board can give a project two outcomes | P1 | The owner approves the plan | Implemented | Approved in principle on 27 December 2026 |
| G1 | WP-3, protected decisions | GAP-05, 06, 18, 20: a decided review can be changed, decided again or deleted, and its reason is not shown | P1 | C1, C2 | Implemented | `18056a77b`; tests written, not run |
| G2 | WP-3, decision date, replacement, void | GAP-07, 19: only the entry date exists | P1 | C3, C4, C5 | Implemented | `18056a77b`; tests written, not run |
| G3 | WP-1, one project review | GAP-01, 03, 12: assessment and board are not connected | P1 | A1 to A6 | Implemented | `635b966f8`, `745beb6e6`; tests written, not run |
| G4 | WP-2, conditions as records | GAP-02: a condition has no owner, date, evidence or verifier | P1 | B1 to B5 | Implemented | `635b966f8`, `745beb6e6`; tests written, not run |
| G5 | WP-3, projects that predate governance | Old projects read as late or undetermined | P1 | C6 | Implemented | `635b966f8`, `745beb6e6`; tests written, not run. The date is not set (Q2) |
| G6 | WP-1 to WP-3, reports and warnings | "Approved" is defined in several places | P1 | D1, D4 | Implemented | `635b966f8`, `745beb6e6`; tests written, not run. Comparison with 2.85.0 (D1) open |
| G7 | WP-1 to WP-3, manual, translation, transfer, registers |  | P2 | D5 | Implemented | Manual, Arabic, registers and changelog written. `mkdocs build` and the transfer test open |
| G8 | Roles and capabilities | GAP-04. Section 7.1 of the assessment is **not approved** | P1 | Decided in a separate session | Blocked | [Assessment](../../EA-Roles-and-Permissions-Assessment.md) delivered, documentation only. Waits for the owner's decisions D-01 to D-20 (Q11) |
| G9 | Activation of the connected workflow | | P1 | Roles approved, effective date set, rule 2 ratified | Blocked | Waits for the testing session and G8; Q2, Q10 |
| WP-4 to WP-6 | Notifications, project intake, escalation and wider exceptions | GAP-08 to 11, 13 to 17 | P2 | To be planned | Pending | Not part of the current direction |
| WP-7, WP-8 | NORA documents and evidence automation | GAP-21, 22 | - | - | Pending | **Deferred by the owner.** NORA stays unchanged |
| SV1 | Repository content, GD-50 | Names, descriptions and aliases were entered twice, and an Arabic change did not break an approval | P1 | One value in any language; the same in both screen languages; a changed name, description or alias breaks an approval or restarts a review; a retired field is refused | Implemented | 2.87.0, metamodel 1.7.0, migration `1211` (deletes the Arabic copies). Accepted on copies of two databases: the migration removed the Arabic copies and changed nothing else, and the screens were checked in both languages. Corrections of 28 December 2026 (import errors, text direction in lists and diagrams) are not seen in a browser; their tests run in CI |
| WT1 | Workspace transfer into an empty GovOrg workspace | The import stops with `UniqueViolationError` on `ea_program_deliverables_key_key`: a new workspace already has the programme deliverables with the same `key` but other ids, and the section matches rows by id only. Present in 2.86.0 and 2.87.0, not caused by GD-50 | P1 | A full bundle imports into a new GovOrg workspace; existing deliverables are matched by `key`, and a second import changes nothing | Implemented | 2.87.1. The maturity dimensions had the same fault and are fixed too. An untouched seeded row takes the bundle's values; one with work on it keeps its own. Tests run in CI; not repeated with a real bundle on a new workspace. Not covered: a target installed before 2.84.1 still holds the sample reference models, which clash the same way |
| RZ1 | Application rationalization (2.89.0) | Two separate records of the same decision | P1 | One page; completing writes the decision to the card | In progress | Pull request 46, migration `1212`. Frontend checks fail; the causes are not examined |
| DC1 to DC4 | Tracked data collection (GD-51, 2.90.0) | Nobody can see who was asked for data, and files of departments that name each other's cards block each other | P2 | See the [collection plan](../govorg-metamodel/COLLECTION-PLAN.md), section 6 | Implemented | `feature/data-collection-rounds`, pull request to `main`, migration `1213`. One round passed through the API of a running server; tests first run in CI; no page seen in a browser |
