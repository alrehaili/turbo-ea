# GFSA metamodel review - decision register

**Status: Under Review.**

**Coverage:** accepted Stage 0 baseline and pending Stage 1 Business Architecture proposals only.

**Authority:** the user approves design decisions. No item below authorizes source, database, configuration, deployment, migration, commit, push or release work.

## Status and action vocabulary

**Accepted baseline** records an accepted finding, not endorsement of the current metamodel. **Pending** means a proposal awaiting discussion/approval. **Approved design** will mean agreement on the target semantics only, unless a separate explicit implementation authorization is recorded. **Deferred** postpones the design decision to its stated gate. No Business design decision is approved yet.

Actions: Retain, Modify, Add, Restore, Consolidate, Retire, Defer. An action in a pending row is a proposed action only. Retire means future removal from routine use after approved continuity/mapping work; it never authorizes data deletion. Essential / Recommended / Optional indicate design priority, not implementation authorization.

## Accepted baseline

| ID | Decision | Status / authority | Consequence |
|---|---|---|---|
| S0-01 | Accept [Stage 0](00-Current-State-Assessment.md) as the independently reviewed current-state assessment baseline | **Accepted baseline** - user instruction, 20 December 2026 | Reuse dated evidence; distinguish deployment, configuration, software and data/process findings. Existing model is not approved |
| S0-02 | Proceed with Business Architecture only | **Authorized assessment scope** - user instruction | Review all 18 Business types and related boundary contracts; do not start Application Architecture or implementation |
| S0-03 | Use supplied NORA workbooks as collection references | **Accepted input** - user clarification | Business workbook informs definitions and practical collection needs; examples/instructions do not become authoritative GFSA facts or new authorization. Other domains remain unopened |

## Business Architecture proposals requiring approval

All detail, attribute definitions, relationships, examples and evidence are in [01-Business-Architecture.md](01-Business-Architecture.md). The proposal is reviewable as one domain package; decisions may be approved with amendments by ID. Every row is currently **Pending**.

| ID | Proposed decision and action | Priority | Why / trade-off | Implication and condition | Status |
|---|---|---|---|---|---|
| BA-01 | **Consolidate** internal organization records under OrganizationalUnit; **Modify** ownership semantics; preserve external/legal/customer cases for classification | Essential | One accountable hierarchy instead of parallel generic/native units; existing Organization may contain non-unit identities | Design direction only. BPMN explicitly requires Organization and reports retain legacy keys. Compatibility prerequisite before any mapping or visibility change; no automatic name matching | Pending |
| BA-02 | **Retain/Modify** BusinessCapability as stable same-type hierarchy with one accountable unit, contributors and dated/evidenced maturity/targets | Essential | Supports investment, maturity and coverage without confusing structure, automation, application count and capability level | R05 new accountability verb distinct from R06 achieved-through. L1-L3 planning preferred; deeper/macro support remains available. BRM mapping is not an automatic level match | Pending |
| BA-03 | **Defer** restoring Mandate; **Retain/Modify** sourced unit responsibilities and authorizing Policy/document references first | Recommended default; separate Mandate Optional | Most duties do not need independent card identity. Avoid a second legal catalogue | Reconsider only with a real reusable delegation/authority lifecycle case, Legal maintainer, approved source and analysis consumer. Conditional attributes/relations in sections 5.4 and 6.4 are not activated | Pending |
| BA-04 | **Retain** ProcessesGroup as optional catalogue taxonomy; **Modify** BusinessProcess hierarchy to executable decomposition; **Consolidate** inverse memberships | Recommended | Avoid duplicate group representations while preserving a recognized process catalogue | One primary group per root process, descendants inherit for display; existing category/group process subtypes require review. ProcessMap compatibility may need code changes | Pending |
| BA-05 | **Retain/Modify** BusinessProcess with explicit trigger/result/owner; **Defer** routine Activity cards in favor of BPMN | Essential process semantics; Activity Optional | Architecture-significant processes stay discoverable; every task need not become an inventory card | Activity identities only for independently reused/governed steps. Workflow instances stay in Digital Work. BPMN element unit links and inventory ownership are not automatically equivalent | Pending |
| BA-06 | **Modify** GovService display to Business Service; use existing publicService/businessService keys for external/internal services, add internal beneficiary option | Essential | One service vocabulary supports beneficiary outcomes and internal organizational offerings | Legacy subtype meanings need validation; scoped external catalogue/DGA exports required. No second InternalService card or duplicate service-scope field | Pending |
| BA-07 | **Retain/Modify** curated Policy and ModelTemplate references with source version, applicability and ownership; use existing document/governance workspaces for issued deliverables | Essential Policy; Recommended ModelTemplate | Govern authoritative instruments/templates without copying full documents or creating Product cards per assessment | Add owner relation/source revision metadata; distinguish template, process model, evidence artifact and ADR. References must point to controlled sources | Pending |
| BA-08 | **Retain** selective ServiceProvider references and agreement-qualified delivery contributions; **Modify** provider multiplicity and remove routine copied certifications/contracts | Recommended | Architecture dependency visibility without replacing Procurement/vendor assurance | Procurement owns source. Internal unit remains service accountable owner. Many providers allowed per service; no assertion of certified compliance from EA text | Pending |
| BA-09 | **Defer** broad Position population; **Retain** Role and Product only where reusable identity is demonstrated | Optional | HR remains source of posts/qualifications/grade; business role is not RBAC; a case output is not automatically a reusable Product | Sparse Position references permitted for enduring authority. Optional RACI/Role maintenance has a named business owner and no implicit software rights | Pending |
| BA-10 | **Consolidate** classified BusinessContext uses into appropriate canonical concepts; **Defer** generic catch-all reuse and beneficiary legacy decisions | Recommended | Removes ambiguity without discarding genuine value-stream analysis or experience history | Preserve 18 existing BusinessContext records and dependent views until individual classification. Journey, BeneficiaryPersona, JourneyImprovement await Beneficiary review; no new ValueStream card proposed | Pending |
| BA-11 | **Retain/Modify/Add** the complete attribute dictionary and source/evidence-qualified acceptance gates; **Retire** routine duplicated owner/participant/hierarchy/risk text only after continuity review | Essential | Every maintained field has a consumer, source and accountable maintainer. Missing/unassessed is explicit | Section 5 and all 102 existing fields in Appendix A govern scope. Required means before authoritative approval, not before draft creation. Built-in protection, source controls and validation are prerequisites | Pending |
| BA-12 | **Retain/Modify/Add/Consolidate** relationship contracts R01-R30 and provisional X contracts; single stored meaning with inverse projections; explicit propagation and cardinality | Essential | Reliable ownership, process/service coverage and material-change review; endpoint-pair equality does not prove duplication | Appendix B covers all 120 touching definitions. No automatic inverse deletion. Existing cardinality write-path defect, cross-row minima, noSupport exclusion and projection behavior need later software consideration | Pending |
| BA-13 | **Modify** stakeholder semantics: steward versus accountable owner; preserve separation among business Role, HR Position, stakeholder role, RBAC and approval authority | Essential | Avoid making the data-entry architect the business owner or granting approver rights through labels | Responsible currently has broad rights and an accountable-card definition; proposed “steward” meaning is a governance change. No permission changes authorized; independent approval retained | Pending |
| BA-14 | **Defer** profile implementation; prefer a versioned GFSA agency overlay over a verified NORA baseline as future feasibility direction | Recommended | Durable tailoring without duplicated metamodel inventories/seeds | A third profile is not currently supported. Requires profile API/UI/startup/version/conflict and compatibility work. Final choice after all domains and verified framework version/applicability; no profile switch now | Pending |

## Cross-domain reservations

| Reservation | Owner review / gate | Constraint on current Business proposal |
|---|---|---|
| Applications, functional coverage and technical versus business ownership | Application Architecture, after Business approval | X01-X04 are business-facing contracts only; no application attribute/product/instance design |
| Provider, product/version, technology ownership and compliance | Technology Architecture | Existing tech/security owner/provider relations preserved; no propagation values invented for deferred definitions |
| Data accountability and conceptual/metadata trace | Data Architecture; Data Office validation | Business unit/capability ownership does not transfer metadata stewardship from OpenMetadata/Data Office |
| Formal policy/control applicability and cyber authority | Security Architecture plus authoritative Legal/Cybersecurity input | Business Policy review does not replace cyber GRC or grant compliance status |
| Strategy/Initiative/Project/KPI, replacement lineage and delivered artifacts | Strategy and Transformation | Existing workspace references used; no new architecture deliverable card, KPI catalogue or delivery execution model |
| Persona, Journey, beneficiary segments, channels and improvement identity | Beneficiary and Experience Architecture | No legacy consolidation approved; canonical connections are provisional and preserve records |
| DGA binding requirements and issued reference version | Compliance mapping and final consolidation | Local December 2024 draft, collection worksheets and source mappings are not all mandatory. NORA published artifact guidance is distinguished from agency extensions |

## Existing software/configuration findings - separate from design decisions

| ID | Finding | Evidence/status | Treatment in this review |
|---|---|---|---|
| E-01 | Checkout 2.78.0 / deployed backend 2.77.0 at accepted baseline | Stage 0 verified | No deployment; merged corrections not assumed live |
| E-02 | Organization-only BPMN assignments conflict with proposed OrganizationalUnit canonical identity | `bpm.py::update_element`, process element model/reports; focused source inspection | Compatibility constraint; no fix performed |
| E-03 | Single/bulk relation cardinality guards differ; n:1 not explicitly constrained by the inspected bulk helper | Stage 0 plus source reference | Proposed end counts are design rules, not claims of current enforcement |
| E-04 | Capability Coverage and other configured calculations have stored errors | Stage 0 verified; no execution repeated | Do not use calculation result as accepted coverage/maturity proof; no formula edit |
| E-05 | Business-touching relations include 81 unassessed propagation definitions | Derived from accepted export | Decide owned Business semantics through BA-12; deferred domain values remain unassessed |
| E-06 | Native process taxonomy, Organization filters, and profile reapplication constrain pure configuration changes | Focused source inspection, section 9 | Assess required code separately during authorized future planning |

## Approval and change history

| Date | Record | Authority |
|---|---|---|
| 20 December 2026 | Stage 0 accepted; Stage 1 Business Architecture assessment authorized | User instruction |
| 20 December 2026 | BA-01..BA-14 proposed; none approved; illustrative example is not GFSA factual data | Assessment deliverable |

To record future approval, update the relevant row with the user's actual decision, any amendment, date and exact scope. Do not infer blanket approval from acceptance of the assessment, discussion of an example, a positive comment, or agreement to continue the next domain. Implementation approval remains a separate explicit authorization.
