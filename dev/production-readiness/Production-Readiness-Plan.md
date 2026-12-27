# Production readiness: plan

A corrective exercise in three phases, not feature development. Each phase starts only after the owner has approved the gate before it.

| Phase | Content | Gate |
|---|---|---|
| 1 | Report correctness and consistency (F01 to F09, WP1.1 to WP1.10) | Gate 1 |
| 2, first part | Report navigation, report UX, overlapping reports, loading, Excel import and export (WP2.1 to WP2.5) | Gate 2 |
| 2, second part | Operational readiness: data set, approval and governance workflows, executive reporting, DGA evidence, daily use (OR1 to OR5; WP2.1 to WP2.5 of the second brief) | Gate 2 |
| 3 | Production acceptance testing (WP3.1 to WP3.8) | Gate 3 |

Beside the phases: **EA management and governance reporting** (MR0 to MR6), requested on 27 December 2026. Its [baseline and plan](EA-Reporting-Baseline-and-Plan.md) has the findings, the revised scope and the acceptance steps. MR1 (reporting integrity, 2.84.2) is implemented on a branch and waits for the owner's check on the GovOrg installation; MR2 to MR6 are not started. The work enhances existing reports, adds none, and proposes no metamodel change.

## Rules for every phase

- The GovOrg metamodel and the decisions in the [decision register](../govorg-metamodel/decision-register.md) stay as they are. A new building block, attribute or relationship needs the owner's approval.
- No new report, no unrelated refactoring, no organization-specific name or value in the code.
- An application defect is corrected in the application, never by changing test data. Missing test data is recorded as missing test data.
- P0 blocks or corrupts, P1 is incorrect or misleading, P2 is usability or operation, P3 is minor. No open P0 or P1 passes a gate without the owner's written acceptance.
- Merging, publishing, deploying and changing an operational database each wait for the owner.

## Counting rules set in Phase 1

The user manual states them for readers: [What the architecture reports count](../../docs/guide/reports.md#report-counts).

| Rule | Where it is defined |
|---|---|
| A KPI value is read once, for every report. A missing value stays missing; zero is a value | `backend/app/services/kpi_values.py` |
| A cancelled project counts nowhere as work or budget; it is listed apart where history matters. Every other status counts | `objective_paths` in `govorg_reports/strategy.py` |
| A project and its budget count once, however many ways lead to it | `strategy_map_service.py` |
| A relationship that is not in effect today does not count | `services/lifecycle.py` |
| An asset is listed once per data center, at its most specific place | `backend/app/services/placement.py` |
| A service trace goes on through dependencies only, never through an owner, a project or context | `backend/app/services/service_trace.py` |
| An application is an Application card. Modules and functions stand apart | `govorg_reports/strategy.py` |
| "Only used" means used and not changed by the same project | `govorg_reports/change.py` |

## Deviations from the brief

- The corrections are committed by layer (calculations, screens, records), with the finding IDs in the message, not one commit per finding: the findings share `reports.py`, the translations and the test files.
- The second Phase 2 brief numbers its work packages WP2.1 to WP2.5 like the first one. They are called OR1 to OR5 here, so that an ID means one thing.
- At the owner's instruction no automated test was written or run for OR1 to OR5. They are deferred, not passed.
