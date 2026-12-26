# Production readiness: handover

State on 26 December 2026. Phase 1 is complete and was tested independently, except for the later completion of F06. Phase 2 is implemented and waits at Gate 2.

Phase 2 is on `fix/production-readiness-phase2`, which builds on the Phase 1 branch. Version 2.84.0, not pushed.

## Open in Phase 2

- WP2.2: search, sorting, page size and print were not made the same on every report; each keeps what it had. The words for a missing value (not recorded, not assessed, not applicable, not verified) were checked in the Phase 1 reports only.
- Four reports have new names. No report was removed or merged.
- The CI has run for neither phase.

- Branch `fix/production-readiness-phase1`, from `main` at `705b163f0`. Not pushed, no pull request. Version 2.83.1.
- [Plan and counting rules](Production-Readiness-Plan.md), [tracker](Production-Readiness-Tracker.md), [test matrix](Production-Readiness-Test-Matrix.md).

## Waits for the owner

1. **The push that starts the CI.** Its result is open for Phase 1, mutation scores included.
2. **Metamodel 1.6.0** on each existing workspace: an administrator applies it under Admin, Metamodel. Without it the CRUD matrix says that operations cannot be recorded.

## Decisions taken in Phase 1

| Decision | Reason |
|---|---|
| "Produces" is shown as Create | Its definition says that the source creates the target. "Uses" says what is recorded on it (GD-45), and nothing recorded is Unknown. When both link one pair, one Yes is enough |
| Every project that is not cancelled counts, proposed and completed ones included | Strategy Contribution already did so |
| Technology Landscape shows planned assets, Infrastructure Concentration only current ones | They answer different questions; the page says so |
| Current vs Target counts what remains after every change; Target Architecture Landscape lists only planned cards | Different scopes: 88 and 5 on the acceptance data |

## Good to know

- KPI targets ratified before 2.83.1 have to be ratified again: their unit and direction were not recorded.
- A GovOrg KPI has no field that links it to a tile of the executive dashboard.
- On the acceptance data, the cloud environment has no recorded data center. That is missing data, not a defect.
