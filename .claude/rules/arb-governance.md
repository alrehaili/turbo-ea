---
paths:
  - "backend/app/api/v1/arb.py"
  - "backend/app/services/arb_*.py"
  - "backend/app/services/project_governance.py"
  - "backend/app/services/governance_settings.py"
  - "backend/app/services/architecture_assessments.py"
  - "backend/app/services/govorg_reports/gate.py"
  - "backend/app/services/govorg_reports/value.py"
  - "frontend/src/features/arb/**"
---

# Architecture Review Board, conditions and the connected project workflow

Fork-only. Plan and decisions: `dev/production-readiness/EA-Governance-WP1-WP3-Implementation-Plan.md`, GD-46 to GD-49.

- **"Approved" has one definition: `services/arb_status.py`.** Never compare `ArbReview.status == "approved"`: that misses a conditional approval and counts a replaced or voided one. Readers use its helpers (`approval_in_force`, `current_decision`).
- **A review is written through `services/arb_decisions.py` only**, a condition through `arb_conditions.py`. A decided review is locked on both metamodels, whether or not the workflow is active: it is replaced, corrected or voided, never edited or deleted.
- **Two dates, two groups of people.** `decided_on` is the date of the decision and the one reports use; the entry has its own. Decision makers are not the recorder. A recorded decision counts only once confirmed.
- **Two answers.** Whether a project passed the gate in time (`gate.py`) and whether its approval is valid today (`approval_now`). A replacement changes only the second.
- **Two settings.** `govorgProjectWorkflow` (activation) and `eaGovernanceEffectiveDate` are separate and audited. With both unset, every figure equals 2.85.0. Deactivation lifts no lock and stops no condition.
- **Conditions** are decision work of kind `arb_cond` on the existing implementation service, outside GOV-05. The closure figure counts closed **and verified** conditions among those **due**; waived is never closed.
- **Never block a project status change.** Reports show `warnings` instead.
- `arb.decide`, `arb.record_decision`, `arb.confirm_record` and `arb.void_decision` count only when granted by name (`holds_explicitly`); no role holds them.
- The screen draws its buttons from `actions` of `GET /arb/{id}`; do not derive them from status and permissions in the client. A new refusal code needs a text under `govorg.error.*`.
