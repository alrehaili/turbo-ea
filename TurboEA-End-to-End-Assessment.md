# Turbo EA end-to-end functional and business assessment

Assessed 19 December 2026, using Chrome at http://localhost:8920. This consolidated report supersedes the earlier limited assessment. All five scenarios were exercised through their available workflows; incomplete business outcomes, missing source data and multi-user blockers are identified individually. A PARTIAL scenario is not a claim that its end-to-end outcome passed.

## Environment, method and controls

Version **2.77.0**, branch **main**, commit **a1389f8609dd5b11c56365207d1d0dd804051a2d**. Running backend and frontend OCI revision labels match this commit; backend /app/VERSION reports 2.77.0. See build provenance (`build-provenance.txt`, not kept in the repository).

The user explicitly authorized synthetic writes in this non-production instance. Tests used the current Demo Admin session. Existing records were inspected; synthetic cards, relations, documents, models and planning records were created. A synthetic target was linked to an existing predecessor, and synthetic initiatives were linked to existing architecture records. Existing application attributes and lifecycle dates were not changed. No source code, NORA metamodel, credentials or role permissions were changed. No fixes, commits, pushes or merges were performed. The replacement scenario was not merged into the repository.

PASS means the stated operation and observed result agree. FAIL means the stated user workflow did not deliver the expected outcome. PARTIAL means a useful portion worked but the whole business outcome was not established. NOT TESTED is reserved for a concrete blocker. UI controls, documentation, exported artifacts and tested behavior are distinguished below. Scores are independent judgments of demonstrated business usefulness and workflow completeness, not percentages of test cases passed. Unverified security or resilience is not presumed defective.

Evidence consists of accessibility-state captures, screenshots and actual UI-downloaded artifacts in the evidence directory (`folder`, not kept in the repository). Captures are point-in-time: synthetic additions changed subsequent totals. Counts from before and after those additions must not be treated as same-time contradictions. No screenshots are fabricated. Some text captures contain off-screen content; screenshots establish the visible rendering.

## Scenario 1 — Digital project architecture assessment

**Overall: PARTIAL — 7/10.**

**Expected result:** register an ITSM project, assess strategic/capability fit, reuse and duplication, applications, dependencies, risks, principles and standards; submit a review; preserve a decision, actions and evidence; obtain independent approval and implementation verification.

| Test | Actual result | Status | Evidence |
|---|---|---|---|
| Register synthetic project | Initiative QA-20261219 ITSM Modernisation persisted with name, description and own URL | PASS | itsm-created.txt/png |
| Structured strategic alignment | Saved supports relation to Accelerate Digital Transformation | PASS | itsm-strategy-linked.txt |
| Capability and application scope | Saved improves relation to IT Service Management and affects relation to ServiceNow; several Objective relation types remained separate choices | PASS | itsm-structured-assessment.txt |
| Reuse and duplication assessment | Existing ServiceNow was identified as a reuse candidate. Assessment records compare reuse, extension and new procurement; no unsupported claim of a confirmed duplicate | PASS | itsm-assessment-comment.txt; itsm-adr-content.txt |
| Dependency and risk assessment | Recorded HR identity/data dependencies and visibility, privacy and migration risks, referencing the tested impact workbench | PASS | itsm-assessment-comment.txt; hr-change-impact.txt |
| Principle/standard assurance | Assessment explicitly requires integration/security standards evidence. Executive standards assessment reports no standard category references, so automated conformance cannot provide assurance | PARTIAL | itsm-assessment-comment.txt; executive-governance.txt |
| Principle catalogue review | Reuse before Buy before Build, Business value-driven Architecture and Exit Strategy are already imported; rationale and implications are readable. No reference principles were changed | PASS | principles-catalogue.txt |
| Standards/waiver evidence | Radar has 19 standards across preferred/allowed/tolerated/sunset/prohibited. Exceptions show justification, compensating controls, expiry and status; requester/remediation-submitter verification is disabled | PASS | technology-standards.txt; standards-exceptions.txt |
| Unassessed standards reporting | Compliance tab shows zero violations and No standards violations detected, while executive detail says no categories are referenced and assessment is unavailable | FAIL | standards-compliance.txt/png; executive-governance.txt |
| Submit review | Linked QA-20261219 ITSM architecture assessment appears Scheduled and in executive pending-review records | PASS | self-approval-rejected.txt; executive-decisions.txt |
| Requester self-approval | Rejected: “The person who raised a review cannot decide it.” | PASS | self-approval-rejected.txt/png |
| Record decision rationale | Created linked ADR-017; saved context, proposed decision, alternatives and consequences | PASS | itsm-adr-created.txt; itsm-adr-content.txt |
| Capture work and evidence | Saved an assigned card todo and assessment comment. ADR captures rationale. These are not counted as approved-decision implementation actions | PASS | itsm-todo.txt; itsm-assessment-comment.txt |
| Independent approval; decision implementation actions; independent verification | Review approval is required before its implementation actions can be added. The current requester cannot approve; no second account credentials were supplied. No bypass or false verification was attempted | NOT TESTED | self-approval-rejected.txt; itsm-review-approved.txt |

The filename itsm-review-approved.txt is an intermediate approval-dialogue capture, **not proof of approval**. The review remains Scheduled and ADR-017 remains Draft.

**Business usefulness:** this is more than a form repository: strategy, capability, application and review records can be connected, and separation of duties is enforced even in the administrator session. An architect can capture a defensible reuse recommendation and hand it to a reviewer. The board highlights approved decisions lacking plans, preventing an approval count from masquerading as delivery.

**Limitations:** an empty or sparsely related project initially reports zero impact; that does not establish low risk. Principle/standard assurance depends on configured and evidenced rules. A generic todo does not close the governed implementation loop. No independent decision or verification was fabricated.

**Recommended improvements:** show assessment completeness beside impact; make the required reviewer/implementer/verifier roles evident before submission; link evidence requirements to the specific approval/action rather than relying on narrative alone. Operationally, configure standards scope and supply evidence before procurement approval.

The principle catalogue provides useful review criteria, but generic reference prescriptions require organisation-specific judgment: one solution per capability or a fixed customization threshold is not universally correct architecture. The standards Compliance tab should expose its assessment population instead of implying reassurance from an empty result.

## Scenario 2 — Application replacement

**Overall: PARTIAL — 6/10.**

**Expected result:** trace an HR application across business, data, interfaces and infrastructure; distinguish context from dependency propagation; develop current/target/transition architecture, gaps and a delivery roadmap; evaluate retirement without harming the existing landscape.

| Test | Actual result | Status | Evidence |
|---|---|---|---|
| Select and understand current application | SAP SuccessFactors shows SaaS, Business Critical, TIME Tolerate, 2,800 users and lifecycle dates | PASS | successfactors.txt/png |
| Capability/process/data trace | Human Capital Management, Recruitment & Hiring, Employee Onboarding and Employee Data CRUD are linked | PASS | successfactors.txt |
| Interfaces/infrastructure scope | UI reports two hidden-type connected cards; no complete interface/infrastructure chain was established. This is a scoped result, not proof of no dependencies | PARTIAL | successfactors.txt; hr-change-impact.txt |
| Connected-context analysis | Depth 2 returns 12 visible connected cards, including ServiceNow through Employee Onboarding; explicitly says this is review context, not failure prediction | PASS | hr-change-impact.txt |
| Directed dependency analysis | Returns four cards; discloses eight context-only relations not followed and hidden-card omissions | PASS | hr-directed-impact.txt |
| Isolated replacement scenario | Added a proposed successor and SuccessFactors retirement; scenario reports 1 Added, 1 Retired and 4 impacted cards | PASS | replacement-scenario.txt/png |
| Transition design | Saved current/target description, Q1–Q3 phases, reconciliation, privacy, rollback, retention and independent-acceptance gates | PASS | replacement-transition-description.txt |
| Target/transition inventory states | Created synthetic HR Target Platform and HR Replacement Delivery; target and transition states persist | PASS | hr-target-card.txt; hr-delivery-created.txt; gap-trace-resolved.txt |
| Current-to-target predecessor | Added SuccessFactors as predecessor of synthetic target; this does not retire the source | PASS | hr-target-predecessor.txt |
| Gap-to-delivery assignment | Target initially untraceable; assigning HR Replacement Delivery displays introduces relation on gap report | PASS | gap-analysis-target.txt; gap-trace-resolved.txt |
| Replacement classification consistency | Predecessor linkage does not by itself change New to Replacement; report still shows Replaces blank. The tested workflow does not explain the separate classification requirement | PARTIAL | gap-replacement-linked.txt |
| Delivery trace termination | Transition initiative itself appears as a New untraceable change requiring a delivering initiative | FAIL | gap-trace-resolved.txt |
| Roadmap rendering | Both synthetic changes appear in Unscheduled with no planned date; status distinguishes planned target and in-transition initiative | PASS | transition-roadmap.txt |
| End-to-end sequenced roadmap | Scenario description holds sequencing, but the tested scenario editor only has name/description; dates and waves were not delivered as a structured scenario plan | PARTIAL | replacement-transition-description.txt; transition-roadmap.txt |
| Apply retirement to existing HR application | Blocked by preserving the existing landscape and the user's no-merge instruction; scenario merge would apply its existing-card retirement. No retirement was applied | NOT TESTED | replacement-scenario.png |

**Business usefulness:** strong discovery and option assessment. Directed propagation and context are sensibly distinguished; the scenario retirement impact agrees with the four-card directed result. A target can be tied to delivery and surfaced in a roadmap.

**Limitations:** the current workspace lacks complete visible integration/infrastructure information. SuccessFactors annual cost is SAR 220k on the card versus SAR 350k in the portfolio decision; effective date or scope is not explained. Scenario planning, predecessor lineage, gap classification and roadmap scheduling are separate concepts and do not form a seamless replacement workflow. Describing a transition in prose is not proof of a schedulable dependency-aware roadmap.

**Recommended improvements:** reconcile dated cost baselines; clarify predecessor versus replacement semantics and link the actions; define a terminating delivery-trace rule for initiatives; connect scenario phases to dates/waves and acceptance evidence. Preserve explicit hidden-dependency warnings.

## Scenario 3 — Enterprise data architecture

**Overall: PARTIAL — 7/10.**

**Expected result:** create Employee conceptual/logical/physical models, trace them to inventory and each other, read OpenMetadata schemas and lineage, reverse-engineer safely, validate, publish, compare revisions, share and export.

| Test | Actual result | Status | Evidence |
|---|---|---|---|
| Conceptual model | Created Employee Conceptual with Employee Data concept and Employee Onboarding business context | PASS | employee-conceptual-import.txt |
| Inventory relationship preview | Preview correctly stated no recorded relation connects the selected pair; no relationship was silently invented | PASS | employee-conceptual-import.txt; conceptual-published.txt |
| Logical model | Imported Employee Data and six inventory attributes plus generated identifier; retained inventory trace | PASS | employee-logical-import.txt; exported JSON |
| Physical model from inventory | Created Employee Physical with seven columns and inventory link. Native database types remain Not recorded rather than inferred | PASS | employee-physical-import.txt |
| Publish models | All three published revision 1; working drafts remain distinct | PASS | conceptual-published.txt; logical-published.txt; physical-published.txt |
| Negative logical validation | Removing PK produced DM_PK_MISSING and disabled revision 2 publication; PK restored afterward | PASS | logical-no-pk-validation.txt |
| Physical completeness advice | Inventory-derived physical model with unknown native types published with zero warnings. Structurally valid publication does not mean implementation-ready schema | PARTIAL | physical-publish-validation.txt |
| Immutable revision view | Revision 1 opens read-only with captured PK despite subsequent draft edits | PASS | logical-immutable-revision.txt |
| Revision comparison | Existing HR comparison distinguished 10 semantic additions from 1 layout change, with table/column/key/FK/inventory-link categories | PASS | model-comparison.txt/png |
| Cross-model refinement workflow | Same inventory trace on conceptual/logical/physical models did not create refinement links. Concept inspector says No cross-model links recorded; tested inspectors expose no authoring control | FAIL | cross-model-reference-test.txt; employee-logical-import.txt |
| OpenMetadata read integration | Connected catalogue loads 131 tables, with service/database/schema hierarchy and search | PASS | openmetadata-diagram.txt; catalog-lineage.png |
| Reverse engineering | Membership table brought two parents; saved Observed physical draft contains 3 tables, 15 columns, 3 PKs and 2 FKs with native types | PASS | catalog-draft-created.txt/png |
| Metadata uncertainty | Preview disclosed unverified key order and missing defaults/checks/referential actions; unknowns were not guessed | PASS | openmetadata-findings.txt; catalog-draft-created.txt |
| Catalogue lineage request | Lineage tab returns explicit no-recorded-lineage result for selected table | PASS | catalog-lineage.txt/png |
| Positive upstream/downstream lineage traversal | Source catalogue contains no lineage for tested table; changing the source integration data is outside the authorized synthetic Turbo EA fixtures | NOT TESTED | catalog-lineage.txt |
| EA impact of data | Employee Data and six attributes appear in HR context traversal; directed analysis separately identifies Employee Data | PASS | hr-change-impact.txt; hr-directed-impact.txt |
| Sharing state | Saved Conceptual as Restricted and confirmed library badge | PASS | model-restricted-list.txt; final-model-library.png |
| Cross-user view/edit/deny enforcement | No second authenticated role/account available | NOT TESTED | model-sharing.txt; model-restricted-list.txt |
| Model export | Logical JSON downloaded and parses; contains format version, semantics, views and revisions | PASS | QA-20261219 Employee Logical.json; export-verification.txt |
| Diagram export | Catalogue PNG downloaded, 35,717 bytes | PASS | Sample_Service.sample_dev.public-erd.png |

**Business usefulness:** useful multi-level documentation tied to EA inventory, with real metadata ingestion and publication controls. The observed physical model is clearly different from a designed model. Semantic comparison and explicit unknowns support review and reduce false certainty.

**Limitations:** concept-to-logical-to-physical refinement was not achieved through the tested UI; common inventory links are not a substitute. Catalogue FK diagrams are not data-pipeline lineage. Employee import defaulted Hire Date to logical text, requiring review. Publishing a physical model is not database deployment or executable DDL assurance. Export was validated as an artifact; cross-instance re-import was not required or claimed.

**Recommended improvements:** provide a discoverable explicit refinement workflow with revision pinning; warn on missing physical source types; preserve distinctions between logical mappings, observed native types and actual database changes. Keep catalogue incompleteness visible. Cross-user enforcement still needs separate release assurance.

## Scenario 4 — DGA assessment evidence

**Overall: PARTIAL — 5/10.**

**Expected result:** assess whether NORA metamodel, tracker, viewpoints, reference models, deliverables, maturity and approval records can produce usable evidence; compare evidence categories with official requirements without asserting formal compliance.

| Test | Actual result | Status | Evidence |
|---|---|---|---|
| NORA structure | Seven phases plus practice establishment; requirements, segments, plateaus and evidence-pack sections exist. No metamodel changes performed | PASS | nora-pack-created.txt |
| Tracker versus repository | Initial programme 0/44, 362 visible current cards and 360 approved. Initial enrichment warning cleared; later synthetic additions changed totals | PASS | nora-program.txt; nora-pack-created.txt |
| View Library | 67/67 renderers available, but only 22/52 measured views have all building blocks; UI explicitly separates renderer availability, data coverage and conformance | PASS | view-library.txt |
| Active conformance policy | No policy active. Views cannot establish conformance merely because they draw | PARTIAL | view-library.txt |
| View execution | Strategic Objectives catalog opens the objective inventory view | PASS | strategy-view.txt |
| Reference models | Business kit preview is Draft with five items; six domain tabs show sparse coverage. Business export downloaded and contains five records plus header | PASS | reference-models-actual.txt; exported reference workbook |
| Architecture deliverable | Created and saved QA NORA architecture work evidence as a Draft SoAW; title/preparer persist, with signature-request controls. This is not an approved EA strategy | PASS | nora-document-created.txt |
| Maturity workflow | Created synthetic assessment, 8 dimensions with repository suggestions; submitted at 0/8; approval disabled until all dimensions assessed | PASS | maturity-created.txt; maturity-incomplete-submit.txt; maturity-approval-gate.txt |
| Independent deliverable/maturity approval | No independent account; incomplete maturity evidence also blocks approval | NOT TESTED | maturity-approval-gate.txt; self-approval-rejected.txt |
| Evidence generation/download | Generated pack record; downloaded valid XLSX with seven worksheets | PASS | nea_evidence_2026-12-19_1651.xlsx; workbook-inspection.json |
| Evidence sufficiency | Pack records no maturity assessment, empty approval history, zero BRM coverage and notStarted programme rows; it is insufficient as a complete submission | PARTIAL | workbook-inspection.json; exported workbook |

The pack has 44 phase deliverables plus ten practice-establishment rows, explaining 54 detail records. It was generated before the later synthetic maturity/document additions, so their absence is not evidence of snapshot failure. Pack current/approved card counts (480/478) differ from visible dashboard counts (362/360 at the earlier loaded observation). Hidden-type or scope differences may explain this, but the workbook does not make that reconciliation obvious. No access-control leak is inferred from an administrator export.

**Official evidence comparison:** DGA's indexed Digital Transformation Basic Standards V4.0, section 5.3.2, identifies methodology, principles, metamodel, segments, requirements, current/future architecture, gaps and roadmap documentation among the evidence categories. The tested functions cover parts of these categories; a posture workbook does not replace approved substantive documents. The official PDF could not be fully retrieved by the browsing tool, so current applicability and full clause-by-clause acceptance were not verified. This is a preliminary category mapping, not formal compliance. [DGA V4.0](https://dga.gov.sa/sites/default/files/2025-10/Digital%20Transformation%20Basic%20Standards%20-%20V4.0.pdf)

**Business usefulness:** usable for preparing and tracking an EA evidence programme and exporting a dated posture snapshot. The distinction between card approval, deliverable completion and conformance is valuable. Draft reference kits must not be presented as authoritative national certification.

**Limitations:** workspace content is incomplete; no conformance policy is active; independent approvals are not demonstrated; the pack is a summary rather than a complete evidence dossier. A submitted but unassessed maturity record is not a maturity result.

**Recommended improvements:** make source/visibility scope and applicable methodology version explicit in packs; map each required evidence category to approved artifacts and owners; retain approval provenance and distinguish practice establishment from development-cycle progress. Confirm the applicable official framework version before assessment submission.

## Scenario 5 — Executive decision support

**Overall: PARTIAL — 8/10.**

**Expected result:** distinguish strategy outcomes from delivery, verify reported arithmetic and source traceability, separate forecasts from realised value, and avoid mistaking governance activity for effectiveness.

| Test | Actual result | Status | Evidence |
|---|---|---|---|
| Strategy headline | 2 of 5 measured KPIs on target; 5 of 6 measured; one unratified target and three objectives without KPIs disclosed | PASS | executive-strategy.txt |
| KPI source trace | Digital-channel KPI has verified Q4 value 81, baseline 55, ratified target 92; (81−55)/(92−55)=70.3%, matching attainment | PASS | kpi-digital-transactions.txt; executive-strategy.txt |
| Strategy versus delivery | Execution separately reports initiative delivery; objective self-reported progress not treated as outcome | PASS | executive-strategy.txt |
| Delivery arithmetic/coverage | 7/11=63.6% on track, 11/19=57.9% coverage in initial snapshot, with eight unknowns | PASS | executive-overview.txt/png |
| Freshness | Reports of any age count as current; oldest counted report 1 February 2026; warning is visible | PARTIAL | executive-overview.txt |
| Governance coverage | Five governed of ten requiring review gives 50%; 11/23 assessed gives 47.8% after initial synthetic initiative addition | PASS | executive-governance.txt |
| Implementation effectiveness | 3/7 on-time independently verified gives 42.9%; late, pending, in-progress and no-plan states disclosed separately | PASS | executive-governance.txt |
| Exception effectiveness | 2/5 on-time verified gives 40%; late remediation and requests rejected not silently counted successful | PASS | executive-governance.txt |
| Risk escalations | Three records fit stated critical-or-high-overdue rule. R-000009 source confirms Critical, Identified, due 4 January 2027 | PASS | executive-decisions.txt; escalated-risk-source.txt |
| Benefit categories | FY2026 savings/revenue 280k and cost avoidance 750k separated; 450k awaiting Finance excluded from realised value | PASS | executive-benefits.txt; benefits-register.txt |
| Allocations | 600k direct +100k contributing +330k unallocated =1.03m confirmed total; EA contribution never monetized as ROI | PASS | executive-benefits.txt |
| Forecast/ROI | 390k run-rate distinguished from realised; ROI unavailable because no initiative tagged in scope | PASS | executive-benefits.txt |
| Overview governance presentation | Headline value absent on captured overview although detail provides 42.9%; overview and detail are not equally informative | PARTIAL | executive-overview.png; executive-governance.txt |
| Financial/source-system truth | No independent Finance ledger or KPI source-system access supplied. Verified labels and generic evidence text cannot establish external truth | NOT TESTED | kpi-digital-transactions.txt; executive-benefits.txt |

The strategy page contains questionable demo business mappings, such as manufacturing objectives measured by CR issuance time. This is a content-quality concern, not proof of calculation failure. An organisation must validate KPI relevance as well as measurement arithmetic.

**Business usefulness:** strongest assessed area. Coverage, provenance class, period/current-state distinctions, unknowns, forecast exclusions and original-deadline implementation measures support more honest executive discussion. Small reporting populations are suppressed rather than overinterpreted. Benefits are not automatically credited to EA.

**Limitations:** transparent arithmetic cannot repair stale reports or weak external evidence. Metrics remain conditional on allowed records, definitions and scope. Demo labels and data require business validation. Some source totals were sampled rather than exhaustively independently audited.

**Recommended improvements:** configure a freshness policy; show KPI baseline-adjusted formula near attainment; make overview governance value/unavailability explicit; require durable source evidence for verified measurements and Finance confirmation; reconcile card/portfolio cost scope.

## Production readiness, architecture correctness and integration

Observed architecture strengths include data-driven relation choices, business-context versus directed propagation, per-type propagation explanation, temporal analysis date, model-local versus inventory semantics, source-native type preservation, immutable revision UI, publication validation and enforced requester/reviewer separation.

Observed operational strengths: running build provenance matches checkout; actual OpenMetadata metadata exchange and saved-draft ingestion work; JSON/XLSX/PNG artifacts are retrievable; no source database changes were needed. Existing warnings were generally explicit rather than silently converting unknowns into healthy zeros.

**Conclusion: suitable for a controlled pilot with accountable data owners; not supported for unrestricted production or formal DGA sign-off by this evidence.** Significant readiness issues are stale delivery eligibility, inconsistent business baselines, incomplete standards/conformance setup, weak cross-model authoring and fragmented transition planning. No P0 was demonstrated.

Functional testing in one authenticated session cannot establish tenant isolation, complete RBAC, performance under concurrent load, audit tamper resistance, restoreability or failover. No destructive operational tests, source credential inspection, privilege creation or cryptographic testing were performed. These remain release-assurance evidence requirements; their absence is not a discovered implementation defect.

## Concrete blockers and retained artifacts

1. No second authenticated account/credentials: independent review approval, approved-review implementation actions, independent verification and cross-user sharing/RBAC cannot be completed legitimately in the requester session.
2. Tested source table has no lineage: positive lineage traversal requires actual upstream/downstream source metadata; FK relationships do not substitute for it.
3. Existing HR retirement would require applying the scenario to existing inventory; no scenario merge or source retirement was performed.
4. Independent Finance/KPI truth requires external source evidence not available through this session.
5. Formal DGA acceptance requires confirmed applicable requirements and full official review; only indexed official category evidence was available.

Created and retained for review: ITSM initiative 30343d1f-cb68-4332-b77f-51a58bd2ef1a; linked Scheduled ARB review; ADR-017 d4c53830-f813-4805-9953-101e70b0df5d; assessment comment and assigned todo; HR target fc257f8e-d649-4138-b561-7b3c26eac238; HR delivery initiative 695b51d6-7ebf-4c6a-b938-88b0adec56b1; HR scenario; Conceptual model 80f962e8-fc84-4876-869f-50314e382829 (Restricted); Logical fcd0e41c-054d-4af9-8a71-133ff89201c1 (PK restored, draft edit 3, revision 1 preserved); Physical 563d692b-33d8-468d-9aff-33d6cdc30234; Observed catalogue model cbe070b7-7e28-43bc-857f-41dc4d277a24; submitted synthetic maturity assessment; Draft SoAW 9343713b-9126-45bd-bba7-c0cddbeb3812; retained evidence pack.

No feature is proven unnecessary. Keep optional modules hidden when an organisation has no owner or operating process for them. Prioritize complete, evidenced decisions and trustworthy data over adding features. Stop after this assessment; no implementation round is authorized.

