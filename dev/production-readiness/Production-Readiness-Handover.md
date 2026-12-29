# Production readiness: handover

State on 26 December 2026. Phase 1 is accepted. Phase 2, both parts, is implemented and waits at Gate 2. Version 2.84.0 on `fix/production-readiness-phase2`, which builds on the Phase 1 branch. The branch is pushed; there is no pull request and the CI has not run. To set up another computer, see [handover-2026-12-26.md](handover-2026-12-26.md).

> **Status of 29 December 2026.** Everything up to 2.88.0 is on `main`, the connected governance workflow included, which is inactive. The present state is in [handover12292026.md](handover12292026.md).
>
> **Status of 27 December 2026.** Phases 1 and 2 are on `main` as 2.84.1. The current package is 2.86.0: EA reporting (MR1 to MR6) and the connected governance workflow (G1 to G7, inactive), on `fix/reporting-integrity-mr1` with a pull request to `main`. Details are in the [tracker](Production-Readiness-Tracker.md). The text below is kept as it was written.

[Plan and counting rules](Production-Readiness-Plan.md), [tracker](Production-Readiness-Tracker.md), [test matrix](Production-Readiness-Test-Matrix.md).

## Browser acceptance of the operational data

The application runs at `http://127.0.0.1:5199`. The people and their sign-ins are in `govorg-uat-logins.local` in the project folder (not in git). At most 10 sign-ins a minute.

1. **Architect**: Inventory, filter *Rejected*, open "Legacy Indicator Spreadsheet Tool". The reason for the return is in view. Correct a field, then submit.
2. **Architect**: open a card in review. *Approve step* and *Return for correction* are not available.
3. **Reviewer** (chief architect): Inventory, filter *In review*. Approve the first step of one card and return another; a comment is required.
4. **Committee**: approve the second step. The card becomes Approved. Edit an approved card: it becomes Broken.
5. **Executive**: Dashboard, Executive. Compare the tiles with the figures in the test matrix. Then EA Value.
6. **Executive**: DGA Evidence Pack. Filter by result to see missing evidence and the approved exception. *Mapped in the design* is not readiness.
7. Switch to Arabic and repeat step 6.

To load the data again (the script was removed for release 2.84.1; check out commit `a3ba99b9c`): start the backend on an empty database with `SEED_PROFILE=govorg`, then run `scripts/govorg/operational_data.py`. Its first lines say how. It refuses any other computer and any workspace that has cards.

## What the data set cannot show

- Everything is recorded on the day of the load. Turnaround is therefore 0 days, and earlier periods are empty.
- The implementation rate of decisions counts deadlines that have passed. The verified decision is due on the day of the load, so the figure appears the day after.
- There are no process diagrams, no rationalization decisions and no overdue confirmations.
- Most names have no Arabic version, so they stay English in Arabic.

## Business decisions still open

| Question | Today |
|---|---|
| Which figure stands for service digitization and process automation (D-08, D-09)? | The executive tile says *Not available* and leads to the report |
| Which KPI gives each executive tile its target and owner? A GovOrg KPI has no field for that link, so it needs a metamodel change | *No approved target yet*, *Not assigned yet* |
| Which official roles verify KPI values, confirm benefits and read the executive pages? | The data set adds three roles of its own and lets the EA working team submit cards, which it may not do by default |
| Should a verified KPI value update the value on the card? | Both are entered; the scorecard says verified only when they agree |
| Which working calendar applies? | Turnaround is in calendar days only |

## Open defects and limits

- Reports outside the GovOrg group still call cards by their English name in Arabic. Role names have no translation.
- Not tried: a target promotion in review mode, and the workflow steps of the committee and the architect in the browser (they ran through the API).
- WP2.2: search, sorting, page size and print were not made the same on every report; each keeps what it had. The words for a missing value (not recorded, not assessed, not applicable, not verified) were checked in the Phase 1 reports only.
- Four reports have new names. No report was removed or merged.
- The CI has run for neither phase. The automated tests of the operational changes are deferred, not passed; the list is in the test matrix.

## Waits for the owner

1. **The pull request that starts the CI.** Its result is open for Phase 1, mutation scores included.
2. **Metamodel 1.6.0** on each existing workspace: an administrator applies it under Admin, Metamodel. Without it the CRUD matrix says that operations cannot be recorded.

## Recommended for Phase 3

1. Write the deferred regression tests, open the pull request, and let the CI run once for both phases.
2. Settle the business decisions above before real data is loaded.
3. Try the product with real volumes, and through the same web server as production.
4. Give every report the Arabic card names, and the same search, sorting and print.

## Decisions taken in Phase 1

| Decision | Reason |
|---|---|
| "Produces" is shown as Create | Its definition says that the source creates the target. "Uses" says what is recorded on it (GD-45), and nothing recorded is Unknown. When both link one pair, one Yes is enough |
| Every project that is not cancelled counts, proposed and completed ones included | Strategy Contribution already did so |
| Technology Landscape shows planned assets, Infrastructure Concentration only current ones | They answer different questions; the page says so |
| Current vs Target counts what remains after every change; Target Architecture Landscape lists only planned cards | Different scopes: 88 and 5 on the acceptance data |

## Good to know

- KPI targets ratified before 2.83.1 have to be ratified again: their unit and direction were not recorded.
- On the acceptance data, the cloud environment has no recorded data center. That is missing data, not a defect.
