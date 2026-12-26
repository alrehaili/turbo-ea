# Production readiness: handover

State on 26 December 2026. Phase 1 is implemented and waits for Gate 1. Phase 2 has not started.

- Branch `fix/production-readiness-phase1`, from `main` at `705b163f0`. Not pushed, no pull request. Version 2.83.1.
- [Plan and counting rules](Production-Readiness-Plan.md), [tracker](Production-Readiness-Tracker.md), [test matrix](Production-Readiness-Test-Matrix.md).

## Waits for the owner

1. **Gate 1**, and the push that starts the CI. Gate 1 asks for passing CI, which is still open.
2. **F06b, a metamodel change.** Between an application and a data entity the metamodel has "Uses", "Produces" and "Has Authoritative Source", without operations. Smallest correction: four yes or no attributes on "Uses" (`crudCreate`, `crudRead`, `crudUpdate`, `crudDelete`) in a new metamodel version. The matrix already reads these keys. Nothing was added.

## Decisions taken in Phase 1

| Decision | Reason |
|---|---|
| "Produces" is shown as Create | Its definition says that the source creates the target. The page says so. "Uses" stays unknown |
| Every project that is not cancelled counts, proposed and completed ones included | Strategy Contribution already did so |
| Technology Landscape shows planned assets, Infrastructure Concentration only current ones | They answer different questions; the page says so |
| Current vs Target counts what remains after every change; Target Architecture Landscape lists only planned cards | Different scopes: 88 and 5 on the acceptance data |

## Good to know

- KPI targets ratified before 2.83.1 have to be ratified again: their unit and direction were not recorded.
- A GovOrg KPI has no field that links it to a tile of the executive dashboard.
- On the acceptance data, the cloud environment has no recorded data center. That is missing data, not a defect.
