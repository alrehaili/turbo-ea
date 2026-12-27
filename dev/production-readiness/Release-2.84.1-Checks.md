# Release 2.84.1: final checks and residual risks

27 December 2026, branch `release/production-readiness`. Covers a **new** installation from source with `deploy/docker/`. Not merged, tagged or deployed.

## Verdict: GO for a new Docker installation, with conditions

No known defect blocks it. Before real users and data:

1. Done: the owner approved Gate 2 (browser review) on 2026-12-27.
2. An administrator decides who verifies KPI values, confirms benefits, reads the executive pages and submits cards, and grants those rights (decision 3 below).
3. The server's own settings are in place and tried there: HTTPS in front of the gateway, e-mail, a scheduled backup copied off the server, and monitoring of `/api/health`.
4. An administrator decides whether cards need the two-step review (chief architect, then the governance committee). It is **off** in a new installation: Administration, Settings.

## Results

| Check | Result |
|---|---|
| Organization data in the final diff and all tracked files | 0 findings; no picture was added |
| Backend tests in the 14 files that failed on Windows, on Linux | 1,005 passed, none failed or skipped |
| MCP tests in the 2 files that failed on Windows, on Linux | 125 passed |
| New Docker installation, empty database, new volumes | 59 of 59: GovOrg 1.6.0 only, one administrator, no demo, test or UAT data |
| Containers | All healthy, none runs as root, only the gateway has a port, on 127.0.0.1 |
| Restart, and containers replaced with volumes kept | 18 of 18 identical, both times |
| Backup, restored into a second new installation | 18 of 18 identical |
| Browser, on the Docker installation | 13 pages, the diagram editor and the Arabic layout opened without errors |
| Database stopped and started again | The application recovered without a restart |

Reused from the earlier run: the full backend suite on Windows (23,334 tests), the full MCP suite, migrations, production build, type check, linters, the manual, dependency audit.

With four parallel workers one run of the backend tests also reported 4 errors: the test database ran out of lock slots while all workers dropped their tables. With more slots there were none.

### Acceptance installation

The two defects found above are corrected: `/api/health` answers 503 when the database does not answer, `/api/health/live` only says that the process runs, and a malformed user or invitation id gives 404. 196 targeted tests passed on Linux; the id tests fail on the code before the correction.

Browser smoke test on a throwaway installation of the same images, removed afterwards:

| Area | Result |
|---|---|
| Cards | Created with a required field, edited with Arabic text, related, all in the browser |
| Designers | Process, data model and diagram: drawn, saved, there after reopening |
| Governance | Submission refused without the owning unit and required fields; two reviewers approved in the browser; the wrong reviewer and a viewer were refused; an edit after approval was marked |
| Reports and governance pages | 42 of 42 opened |
| Permissions | A viewer had no create button and no administration pages; five calls were refused |
| Database outage | 503, containers unhealthy, `/api/health/live` 200; healthy again without a restart |
| Server log | No errors |

The acceptance installation itself was created new afterwards and not used: 55 building blocks, 472 relationship types, one administrator, no cards.

### Installation guide, upgrade and rollback

The commands of `deploy/docker/README.md` were run as written in a separate installation, with the images already built. The upgrade went to a simulated 2.85.0 with one new migration and a new metamodel release.

| Step | Result |
|---|---|
| Install, check, remove the administrator's password, restart | 53 checks passed; the account and all content stayed |
| Upgrade | Migrated 1207 to 1208; cards, relations, diagram, file, users, roles, settings and the customized metamodel identical |
| New metamodel release | Waited for the administrator; applied, it kept the local fields, types, icon and colour |
| Old version on the migrated database | Does not start, as the guide says |
| Rollback, restore on an empty server, new database password | Content identical each time |

## Business decisions

None blocks the technical deployment.

| Decision | Without it | Needed |
|---|---|---|
| 1. Figure for service digitization and automation | The executive tile says *Not available* | Later |
| 2. KPI behind each executive tile's target and owner | *No approved target yet*, *Not assigned yet*. Needs a metamodel change | Future release |
| 3. Roles that verify, confirm and read | Only the administrator can: other standard roles lack these rights | **Before real users**; a setting, no code |
| 4. Whether a verified KPI updates the card | Both are entered; the scorecard says verified only when they agree | Before KPI reporting starts |
| 5. Working calendar | Working-day figures say *Not available*; calendar days are shown | Before turnaround is reported |

## Not run

| Skipped | Residual risk |
|---|---|
| Frontend unit tests, skipped by the owner (123 frontend files changed since `main`) | A fault in a dialog or an unusual state may be missed; the browser check opened pages only |
| CI on GitHub for Phase 1, Phase 2 and this branch: coverage, mutation, Playwright, image scan | Rules that only CI enforces are unproven. Run it before a merge to `main` |
| Regression tests deferred for Phase 2 (list in the test matrix) | Those corrections could break again unnoticed |
| Load and real data volumes | Response time with many users or cards is unknown |
| Upgrade of an older, real workspace through Docker | Only the way from 2.84.1 to a simulated next release was tried (above) |
| E-mail, single sign-on, HTTPS and the production server itself | Must be tried on that server |

## Known limits

- The Azure, Google Cloud and AWS templates under `deploy/` install the original project's images, not this edition. Used with images of this edition, their restart probes would have to point at `/api/health/live`.
- A malformed id in an address other than the user and invitation ones may still give a server error. Nothing is changed by it.
- The process designer opened by its address without a draft shows an editor that cannot save. No link in the application leads there.
- The published images do not exist: build from source. `INSTALL.md` names tag `v2.84.1`, which waits for approval.
- A personal e-mail address is in the author field of 21 commits that are already public. History was not rewritten.
- EA Project Assessment and all new features are deferred to a future release.

Repeat the Docker check on any Docker host with `bash scripts/ci/docker-install-check.sh`.
