# Next to do

## 0. Handover — assessment corrections (v2.78.0), 2026-12-19

State: the code fixes are on `main` (PR #29, squash-merged). Follow-up PR #30 on
`fix/assessment-corrections` adds only the reports, evidence and this handover. Not yet redeployed. Details: `TurboEA-Assessment-Correction-Results.md` (plan:
`TurboEA-Assessment-Correction-Plan.md`; assessment: `TurboEA-End-to-End-Assessment.md`,
`TurboEA-Assessment-Findings.md`, `TurboEA-Assessment-Summary.md`; raw evidence:
`TurboEA-Assessment-Evidence/` and its `.zip`; browser evidence for the fixes:
`TurboEA-Assessment-Correction-Evidence/`; metamodel snapshot: `Metamodel-Export/`).
These files were removed for release 2.84.1; they are in the Git history at `a3ba99b9c`.

To pick up on another PC:

1. `git fetch && git switch fix/assessment-corrections && git pull`
2. Check PR #29's mutation jobs and note any surviving mutants (mutation is CI-only, never local).
3. Run `mkdocs build --strict` once where MkDocs is installed (never run for these changes).
4. Merge PR #30 (docs/evidence only) with the owner's go-ahead; redeploy the `:main` images via Coolify.

Open decisions / known gaps:

- [ ] F04: a link pinned to a published revision shows the target entity's **draft** name
      (`_shape_links` in `backend/app/services/data_model/conceptual.py`). Backend change, needs a decision.
- [ ] F06: Arabic review dialog keeps the "WARNING · CODE" line in English (existing behaviour, all findings).
- [ ] F01, F02, F09, F10: configuration / content / process items, no code — see the correction plan.
- [ ] Full backend and frontend suites not run; only change-scoped tests (160 backend, 235 frontend passed).

---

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

- [x] The NORA seeders print `✓`; on a Windows console that is not UTF-8 the print raised and the
      seeder logged itself as **FAILED**. Fixed in v2.70.1: the glyphs are gone and
      `configure_logging` makes stdout/stderr escape what the console cannot encode.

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
