# Next to do

Updated 2026-12-04, after v2.57.0 (audit fixes FR-01 to FR-05 and executive ROI, Batch 4.4).

Sources: `docs/audits/final-readiness/09-MINIMUM-REMEDIATION-PLAN.md`,
`docs/executive-dashboard-implementation/PROGRESS_REPORT.md`, `DECISION_LOG.md`.

## 1. Fix the tests the new approval rules break

The self-approval checks (FR-03) refuse what some existing tests do: create a record and approve it
as the same user. Have a second user approve in each.

- [ ] `backend/tests/api/test_arb.py::test_create_get_decide`
- [ ] Exception approval tests in `backend/tests/api/test_tech_standards.py` (approval flow, expired exception)
- [ ] Check `test_governance_transitions_api.py`, `test_decision_actions_api.py`, `test_nora_program.py`, `test_risk_governance_api.py`, `test_disclosure_regression.py`

These need a database: run them only with the owner's go-ahead (no Docker).

## 2. Demo seeding on Windows

- [ ] The NORA seeders print `✓`; on a Windows console that is not UTF-8 the print raises and the
      seeder logs itself as **FAILED**, so a fresh Windows install can miss NORA demo data. Make the
      output encoding-safe (or drop the glyph). Workaround meanwhile: run the backend with
      `PYTHONUTF8=1`.

## 3. Pilot gates (operations, not code) — report 09

- [ ] Gate 1: native staging service (supervised backend, PostgreSQL, built SPA, DrawIO, HTTPS); reset and demo flags off
- [ ] Gate 2: identities and least privilege (close self-registration, roles, governance mode / SoD where needed)
- [ ] Gate 3: internal isolation (deny unapproved egress; AI web search stays off)
- [ ] Gate 4: recovery (scheduled PostgreSQL backups, one restore rehearsal; workspace ZIP is not the recovery plan)
- [ ] Gate 5: small functional and Arabic acceptance with two EA staff

## 4. Turn ROI on for real data

- [ ] Create a tag named `roiScope` and put it on every initiative to measure
- [ ] Switch the instance currency to SAR in Admin → Settings (D-05 attestation given)
- [ ] Optional: tag a few demo initiatives in `seed_demo_executive` so a demo shows ROI

## 5. Automated tests still owed

- [ ] Benefits register (Batches 4.1–4.3) — written none, on the owner's instruction of 2026-10-27
- [ ] ROI (`services/executive/roi.py`, `ExecutiveRoiSection`)
- [ ] FR-01 to FR-05 regressions; run the Phase 3 tests that were written but never executed
- [ ] FR-05 two-instance round-trip: successor link and approval steps survive import; re-import is a no-op

## 6. Later

- [ ] D-16 (IMP-03) — still deferred
- [ ] FR-06 wording (plateau views are projections), FR-08 (department isolation — only if the authority requires it), FR-09 (production operations)
- [ ] Optional: backport upstream `f1b951c8` (#1324, MCP host allowlist) if MCP runs behind a proxy
- [ ] Next upstream fetch — fetch only; merge only with an explicit go-ahead
- [ ] Confirm whether GitHub Actions now runs on the fork (recent commits fix "main's red CI")
