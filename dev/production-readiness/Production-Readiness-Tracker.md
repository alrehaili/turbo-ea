# Production readiness: tracker

Status values: Pending, In progress, Implemented, Automated test passed, Browser verified, Blocked, Accepted, Closed. Evidence is in the [test matrix](Production-Readiness-Test-Matrix.md).

| ID | Phase | Work package | Finding | Priority | Acceptance criteria | Status | Evidence | Commit |
|---|---|---|---|---|---|---|---|---|
| F01 | 1 | WP1.1 | KPI Scorecard shows no actual value, unit or progress | P1 | Recorded values shown; missing is not zero; achievement needs verified and ratified | Browser verified | Matrix F01 | `8a66142dc`, `5cfb43dde` |
| F02 | 1 | WP1.2 | Executive Strategy Map counts a cancelled project and its budget | P1 | Cancelled work left out of counts and budgets; each project once | Browser verified | Matrix F02 | `8a66142dc`, `5cfb43dde` |
| F03 | 1 | WP1.3 | Data entities shown as ungrouped | P1 | Entities under their recorded domain | Browser verified | Matrix F03 | `8a66142dc`, `5cfb43dde` |
| F04 | 1 | WP1.5 | Virtual machines listed twice | P1 | One place per data center | Browser verified | Matrix F04 | `8a66142dc`, `5cfb43dde` |
| F05 | 1 | WP1.5 | Located assets shown as unassigned | P1 | Only assets without a containment path are unassigned | Browser verified | Matrix F05 | `8a66142dc`, `5cfb43dde` |
| F06a | 1 | WP1.4 | CRUD matrix is a lineage table and reads Read into general links | P1 | A matrix that shows recorded operations and marks the unknown | Browser verified | Matrix F06 | `5cfb43dde` |
| F06b | 1 | WP1.4 | The metamodel cannot record Read, Update and Delete | P2 | Operations can be recorded | Blocked | Waits for the owner: see the handover |  |
| F07 | 1 | WP1.6 | Service trace spreads through owners and projects | P1 | Only dependencies lead further; the path is shown | Browser verified | Matrix F07 | `8a66142dc`, `5cfb43dde` |
| F08 | 1 | WP1.7 | A module counts as an application | P1 | Applications only; modules apart; equal to Capability Map | Browser verified | Matrix F08 | `8a66142dc`, `5cfb43dde` |
| F09 | 1 | WP1.8 | Changed assets shown as only used | P1 | No changed asset is only used; totals unique | Browser verified | Matrix F09 | `8a66142dc`, `5cfb43dde` |
| S01 | 1 | WP1.9 | Freshness and Data Quality both say stale for different things | P2 | Never confirmed, overdue and not edited told apart | Browser verified | Matrix WP1.9 | `8a66142dc`, `5cfb43dde` |
| S02 | 1 | WP1.9 | Target counted 89 with a card that has no state | P1 | 83 current, 88 target | Browser verified | Matrix WP1.9 | `5cfb43dde` |
| S03 | 1 | WP1.9 | Value chain says there is no capability | P2 | Says that none is classified as core | Browser verified | Matrix WP1.9 | `5cfb43dde` |
| S04 | 1 | WP1.9 | Readiness counts a data model card as current | P2 | Same current count as Current vs Target | Browser verified | Matrix WP1.9 | `8a66142dc` |
| S05 | 1 | WP1.9 | GovOrg KPI target ratified without unit and direction, so it could never count as achieved | P1 | Unit and direction recorded at ratification | Automated test passed | `test_report_corrections.py`; not tried in the browser | `8a66142dc` |
| T01 | 1 | WP1.10 | Regression tests of Phase 1 | P1 | A test for each correction; CI passes | Automated test passed | Test matrix; CI not run yet | `8a66142dc`, `5cfb43dde` |
| M01 | 1 | WP1.6 | Layer names on Service Traceability are English in Arabic | P3 |  | Pending | Older than Phase 1; belongs to WP2.2 |  |
| M02 | 1 | WP1.8 | The project field stays empty when Project Alignment is opened by a link | P3 |  | Pending | Belongs to WP2.2 |  |
| M03 | 1 | WP1.9 | Target Architecture Landscape shows type keys, not labels | P3 |  | Pending | Belongs to WP2.2 |  |
| WP2.1 | 2 | WP2.1 | Report navigation | | As in the brief | Pending | Waits for Gate 1 | |
| WP2.2 | 2 | WP2.2 | Report UX consistency | | As in the brief | Pending | Waits for Gate 1 | |
| WP2.3 | 2 | WP2.3 | Overlapping reports | | As in the brief | Pending | Waits for Gate 1 | |
| WP2.4 | 2 | WP2.4 | Performance and loading | | As in the brief | Pending | Waits for Gate 1 | |
| WP2.5 | 2 | WP2.5 | Excel import and export | | As in the brief | Pending | Waits for Gate 1 | |
| WP3.1 | 3 | WP3.1 | Architecture domain acceptance | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.2 | 3 | WP3.2 | Governance and approval | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.3 | 3 | WP3.3 | Roles and permissions | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.4 | 3 | WP3.4 | Designers and model persistence | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.5 | 3 | WP3.5 | Executive reporting | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.6 | 3 | WP3.6 | Evidence readiness | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.7 | 3 | WP3.7 | Performance and scalability | | As in the brief | Pending | Waits for Gate 2 | |
| WP3.8 | 3 | WP3.8 | Deployment and operation | | As in the brief | Pending | Waits for Gate 2 | |
