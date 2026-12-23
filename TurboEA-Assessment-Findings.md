# Turbo EA assessment findings

19 December 2026. Consolidated register superseding the earlier version. Priorities describe business consequence; they do not imply a verified code root cause. No P0 security/data-integrity failure demonstrated. No P3 cosmetic issue warrants prioritization in this business assessment.

## Prioritized register

| ID | Priority | Classification | Finding | Business impact |
|---|---|---|---|---|
| F01 | P1 | Workspace configuration | Delivery reports of any age count as current | Old status can distort intervention and funding decisions |
| F02 | P1 | Data reconciliation | SuccessFactors annual cost differs between card and portfolio decision | Replacement and savings baselines lack a single explained basis |
| F03 | P1 | Functional workflow | Transition initiative is itself an untraceable New gap after delivering an application gap | Delivery completeness cannot be cleanly closed without another initiative |
| F04 | P1 | Functional usability | Explicit cross-model refinement cannot be authored through tested model inspectors | Three-level architecture traceability is incomplete despite shared inventory links |
| F05 | P2 | Planning integration | Scenario predecessor, replacement classification and roadmap sequencing remain separate | Architects must manually maintain a coherent transition story |
| F06 | P2 | Validation advice | Physical publication accepts unknown native types with zero findings | Published may be mistaken for implementation-ready |
| F07 | P2 | Reporting presentation | Executive overview omits governance headline value available in detail | Executive cannot see distance from target at a glance |
| F08 | P2 | Evidence scope | Pack and visible dashboard use different card populations without clear reconciliation | Assessment reviewers may see apparently inconsistent figures |
| F09 | P2 | Workspace readiness | No active conformance policy; incomplete programme evidence/reference coverage | Generated views and packs cannot establish formal conformance |
| F10 | P2 | Evidence quality | Verified KPI evidence is generic source-system narrative in sampled record | A verified label is harder to independently substantiate |
| F11 | P1 | Reporting semantics | Standards tab gives a healthy-looking zero despite unavailable assessment scope | Decision makers may mistake unassessed assets for compliant assets |

## Reproduction, evidence and recommendation

### F01 — report freshness

Dashboard → Executive → Overview → Initiative delivery. Read the warning that no staleness threshold is configured, with oldest report counted 1 February 2026. Expected: current health respects an agreed reporting cadence. Actual: age does not exclude a report. UI is transparent, so this is a readiness/configuration issue rather than a hidden calculation defect.

Evidence: overview (`executive-overview.txt`, not kept in the repository). Recommendation: configure a business-owned freshness threshold and classify expired reports separately. Do not silently remove unknowns from coverage.

### F02 — annual cost baseline

Inventory → search Success → SAP SuccessFactors. Compare Cost & Ownership annual cost SAR 220,000 with Portfolio Decisions annual cost SAR 350k. Expected: compatible scope/date or a clear explanation. Actual: captured card displays different amounts without explaining the relationship. Historical decision scope may be legitimate; root cause is unresolved.

Evidence: application (`successfactors.txt`, not kept in the repository). Recommendation: show source, scope and effective date; reconcile before using replacement ROI.

### F03 — delivery trace does not terminate

Create synthetic target application; Gap Analysis flags it untraceable. Create a transition-state Initiative and assign it to the target using Introduces. Expected: target becomes traceable to delivery with a clear terminal rule. Actual: target is linked correctly, while that Initiative becomes a New untraceable change needing a delivering initiative.

Evidence: before (`gap-analysis-target.txt`, not kept in the repository), after (`gap-trace-resolved.txt`, not kept in the repository). Recommendation: define and explain a terminating delivery rule for initiative/transition containers. No circular self-assignment was attempted.

### F04 — cross-model refinement workflow

Create conceptual, logical and physical Employee models from Employee Data inventory. Select conceptual Employee Data → Technical references. Inspect logical entity properties. Expected: explicit refinement can be created or a clear route given; shared inventory references need not automatically create it. Actual: conceptual section is read-only and says No cross-model links recorded; no authoring control appeared in the tested inspectors.

Evidence: reference panel (`cross-model-reference-test.txt`, not kept in the repository), logical import (`employee-logical-import.txt`, not kept in the repository). Documentation describes explicit links and revision pins, but displaying/supporting link data is not a successful authoring workflow. Recommendation: expose a discoverable link-authoring path. This finding does not assert the backend lacks link storage.

### F05 — transition concepts are fragmented

Create isolated HR scenario with successor and retirement; save transition phases in its description. Create target application, link predecessor SuccessFactors and delivering initiative. Open Gap Analysis and Transition Roadmap. Expected: the replacement story carries through with clear classification and sequencing. Actual: target remains New with Replaces blank; roadmap lists unscheduled items. Scenario editor exposes name/description, not phase/date sequencing.

Evidence: scenario (`replacement-scenario.txt`, not kept in the repository), gap (`gap-replacement-linked.txt`, not kept in the repository), roadmap (`transition-roadmap.txt`, not kept in the repository). Missing dates were not treated as a calculation defect. Recommendation: explain separate change classification, predecessor and delivery semantics and guide the architect through scheduling.

### F06 — physical completeness

Create physical model from inventory, import Employee Data, publish. Expected: structural validation can pass while missing native metadata is highlighted. Actual: native types remain Not recorded and publication reports zero warnings. This is not proof of invalid SQL generation; no SQL deployment was tested.

Evidence: import (`employee-physical-import.txt`, not kept in the repository), validation (`physical-publish-validation.txt`, not kept in the repository). Recommendation: add advice or a completeness label distinguishing descriptive publication from executable design readiness.

### F07 — overview governance headline

Dashboard → Executive → Overview. Governance card shows target 75%, status/owner/confidence, without headline result. Governance detail shows 42.9%, three of seven independently verified by deadline.

Evidence: overview screenshot (`executive-overview.png`, not kept in the repository), detail (`executive-governance.txt`, not kept in the repository). Recommendation: show the same result or explicit unavailable reason. The detailed arithmetic itself reconciles.

### F08 — pack scope

Generate/download NEA pack. Overview records current/approved cards 480/478; earlier visible NORA page shows 362/360. Expected: scope identifies whether hidden types or other records are included. Actual: a reviewer cannot readily reconcile populations from the displayed labels. This is not a proven count bug or authorization leak.

Evidence: workbook (`nea_evidence_2026-12-19_1651.xlsx`, not kept in the repository), loaded NORA state (`nora-pack-created.txt`, not kept in the repository). Recommendation: include visibility/population definitions. The 54 programme rows are not a defect: 44 phase rows plus ten practice entries.

### F09 — conformance/evidence prerequisites

Architecture → View Library: 67/67 renderers, 22/52 views with data in every measured block, No conformance policy active. Governance → Reference Models: sparse draft kits. Downloaded pack has no maturity result or approval-history events.

Evidence: views (`view-library.txt`, not kept in the repository), references (`reference-models-actual.txt`, not kept in the repository), workbook inspection (`workbook-inspection.json`, not kept in the repository). Recommendation: populate and approve actual evidence; configure applicable policy and map official evidence requirements. This is workspace readiness, not a claim that 67 views are unnecessary or broken.

### F10 — source evidence substance

Executive Strategy → digital-channel KPI source card. Q4 value 81 is Verified, with narrative Quarterly measurement from the source system. The sampled record does not expose an independently inspected source artifact.

Evidence: KPI source (`kpi-digital-transactions.txt`, not kept in the repository). Recommendation: durable evidence references, owners and source period should support verification. No source-data falsity is alleged.

## Additional reporting finding

### F11 — empty standards scope appears reassuring

Open Technology Standards → Compliance. It displays green Violations: 0 and No standards violations detected. Compare Executive → Governance: Technology standards compliance is Not available because no standard references a category. Expected: both surfaces distinguish no assessed population from assessed zero violations. Actual: the operational tab omits that qualifier.

Evidence: compliance screenshot (`standards-compliance.png`, not kept in the repository), tab state (`standards-compliance.txt`, not kept in the repository), executive explanation (`executive-governance.txt`, not kept in the repository). Recommendation: show assessed population and prerequisite status on the tab; do not infer formal compliance. This is a reporting failure, not proof that a configured rule misses violations.

## Additional positive controls

- Principle catalogue has reuse-first, business-value and exit-strategy rationale and implications.
- Standards exceptions expose compensating controls and expiry, and disable verification for the requester/remediation submitter.

- Requester self-approval rejected.
- Structured initiative/objective/capability/application relations persist.
- Directed impact separates propagation from connected context.
- Missing logical PK blocks publication; published snapshot remains read-only.
- OpenMetadata metadata and FK ingestion works; unknowns disclosed.
- JSON, PNG, reference XLSX and NEA XLSX artifacts downloaded.
- Sharing restriction persists.
- Maturity approval disabled for unassessed dimensions.
- Sampled strategy, delivery, governance and benefits arithmetic reconciles.
- Risk escalation links to a source record with matching criticality and date.

## Concrete blocked tests

| Test | Blocker | Disposition |
|---|---|---|
| Positive independent ARB decision, approved-review action lifecycle, independent verification | No second authenticated account; current requester is correctly barred | NOT TESTED |
| Non-admin and cross-user sharing enforcement | No alternate credentials/current role session | NOT TESTED |
| Positive source lineage traversal | Selected catalogue table has no lineage metadata | NOT TESTED; empty response tested |
| Apply planned existing HR retirement | Would merge scenario and change existing application; outside preserved-landscape/no-merge boundary | NOT TESTED |
| Independent Finance/KPI source-system audit | External ledger/source access not supplied | NOT TESTED |
| Formal DGA certification/acceptance | Full applicable official requirements and independent assessment not available | No compliance claim |

No fixes were implemented. Synthetic fixtures are retained in the full assessment's inventory. Evidence filenames reference captures, not inferred successes; itsm-review-approved.txt is an intermediate dialogue and must not be interpreted as approval.

