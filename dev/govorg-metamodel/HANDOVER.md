# GovOrg 2.80.0: handover

State on 24 December 2026. WP1 to WP4.1 are closed. WP5 is prepared and accepted; merging, publishing and releasing wait for the owner's approval.

> **Status of 29 December 2026.** 2.80.0 was merged on 24 December. The metamodel is now 1.7.0 and `main` is at 2.88.0. The present state is in the [development handover](../production-readiness/handover12292026.md); the text below is kept as it was written.

The production readiness review after this release has its own [handover](../production-readiness/Production-Readiness-Handover.md).

## What is delivered

- The GovOrg metamodel 1.5.0: 55 building blocks, 714 attributes, 502 relationships, 67 viewpoints, English and Arabic. It is the default on an empty database.
- Reports, assessments, gaps, technology standards, evidence pack, data model link and the Excel workbook.
- Three ways to install: [INSTALL.md](../../INSTALL.md).

## Commits

| Commit | Content |
|---|---|
| `2ecf1a8cf` | WP4 closed: tests of the GovOrg screens, two display fixes |
| `11f41c1f3` | Fresh installation: first administrator in the published-image setup, `INSTALL.md` |
| `ee3f0b93d` | Decision GD-40, handover |
| `20271a42a` | Handover update; CI passed on it, except Guard Ratchet and the unfinished mutation jobs |
| `91f320673` | `main` merged in, with the owner's approval authority for Guard Ratchet (`0e0a78168`, pull request 34) |
| The commit after it | Release date and this update. It is the release candidate: the head of pull request 33 |

## What was checked

| Check | Result |
|---|---|
| Nine acceptance scenarios, 67 viewpoints | Pass |
| CI on `2ecf1a8cf` | Pass, except Guard Ratchet (11 findings accepted). Both mutation jobs were still running |
| Changed lines covered by tests | Backend 91 %, frontend 94 % (80 % needed) |
| Empty database, production settings, no Docker | Ready in 22 s: GovOrg 1.5.0, 55 types, 472 relation types, 0 cards, 1 user. A second start changes nothing |
| Empty database in containers | All five images build and start; sign-in, app and diagram editor answer. Built on GitHub for amd64, not published |
| Names and secrets scan of the tracked files | No findings |

Not checked: the installation on the real server, HTTPS with the real certificate, mail, single sign-on, and the arm64 images.

## Release steps, each after the owner's approval

1. The owner applies the `guard-change-approved` label to pull request 33, after its last commit. It approves the 11 findings accepted on 24 December 2026.
2. Take the pull request out of draft and merge it into `main`.
3. Only for published images: enable the workflow *Publish Docker images to GHCR*. It publishes on every push to `main` and on every tag, so enable it after the merge, and disable it again afterwards if that is not wanted. Enable *Publish GitHub Release* for the release page.
4. Create the tag `v2.80.0` on the merge commit and push it. *Publish Helm Chart* is disabled, because no chart is needed.
5. After the first publication, set the visibility of the packages. Private ones need `docker login ghcr.io` on the server.
6. Install with [INSTALL.md](../../INSTALL.md).

Going back: install the previous tag on its own database. A database that 2.80.0 has opened is not read by an older version.

## After the installation

- Assign the assessment roles to named people (L-20) and set the name of the organization.
- Review the Arabic wording (L-01).
- Set up and try the backup.
- The accepted limitations are in the issues register, L-01 to L-59.

## Corrections in 2.83.0

Seven business architecture findings and one server-side gap are corrected: [BUSINESS-ARCHITECTURE-CORRECTIONS.md](BUSINESS-ARCHITECTURE-CORRECTIONS.md). Migration 1207 adds two empty columns; stored data is not changed. Not pushed and not deployed to a server.

## The earlier workspace

Untouched: its database, files and settings stay as they were. Nothing of it is needed for the new installation.

## Where things are

| What | Where |
|---|---|
| Metamodel definition and its generator | `backend/app/metamodel/govorg/`, `scripts/govorg/build.py` |
| Decisions GD-01 to GD-50 | [decision-register.md](decision-register.md), generated from `scripts/govorg/decisions.txt` |
| Rules for changing the metamodel | `.claude/rules/govorg-metamodel.md` |
| Plan, issues and test log | `ASSESSMENT-AND-PLAN.md`, `ISSUES-REGISTER.md` (kept locally, not in the repository) |
