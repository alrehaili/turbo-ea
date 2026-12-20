# GFSA Business Architecture metamodel proposal

**Status: Under Review - proposal, not approved.**

**Scope:** Stage 1, Business Architecture only.

**Baseline:** Stage 0 accepted by the user on 20 December 2026; acceptance establishes the assessment baseline, not approval of the existing model or permission to change it.

**Authority:** discussion and documentation only. No implementation, data migration, profile switch, deployment or subsequent domain review is authorized.

## 1. Recommendation for discussion

Use five essential business card types: **Organizational Unit, Business Capability, Business Process, Business Service, and Policy**. Keep Process Group, Service Provider, and Model/Template as selective supporting catalogues. Use Role and Product only where a reusable business identity earns independent maintenance. Prefer BPMN for detailed activities and HR references for positions. Do not restore any hidden type by default.

The recommended organizational vocabulary is `OrganizationalUnit`. The proposed business-service vocabulary uses the existing `GovService` key, with an external/internal distinction; it does not create a second service type. Mandates start as sourced responsibilities of a unit, supported by authoritative Policy/document references. A separate Mandate card remains an optional future choice only if GFSA demonstrates a need to govern reusable delegations independently.

This is a smaller **required operating model**, not a deletion list. Existing records and historical semantics must be preserved until an approved mapping and compatibility plan exist. Most types already exist; the proposal adds **no new card type** and recommends **no immediate hidden-type restoration**.

The largest compatibility issue is organizational consolidation. BPMN step/pool/lane organization links explicitly require `Organization`, while the proposed canonical internal unit is `OrganizationalUnit`. Some reports and filters also retain old keys. This proposal cannot be implemented safely by hiding or relabeling types alone.

## 2. Evidence and interpretation

### 2.1 Reused verified baseline

The accepted [Stage 0 assessment](00-Current-State-Assessment.md), [live evidence summary](current-state-evidence.json), and [metamodel export](../../Metamodel-Export/Metamodel-Current-State.json) are the source of the current catalogue. Business contains **18 configured types: 12 visible and 6 hidden**, with **102 leaf attributes**, **44 relationships internal to these types**, and **120 relationship types touching at least one Business type**. Of those 120, 81 have unassessed impact, 28 explicitly have no propagation, four propagate source-to-target, and seven target-to-source. Appendix A reviews every type; Appendix B inventories all 120 touching relationships and assigns a proposed disposition.

These are dated baseline observations, not a fresh live snapshot. No full database/browser reassessment was repeated. Stage 0's repository 2.78.0 / running backend 2.77.0 distinction still qualifies compatibility conclusions; no deployment was attempted. Counts of demonstration/QA records are not adoption measurements.

### 2.2 Collection workbook supplied by the user

The [Business Architecture collection workbook](<../../NORA/وثيقة نماذج حصر البيانات - بنية الأعمال -.xlsx>) was read without saving it. Its service, process, model/template, policy and stakeholder directories include field definitions, controlled lookups and illustrative rows. The process/template/policy directories each contain one nonempty example row after their headings; the stakeholder directory contains two. These examples are not treated as an authoritative GFSA inventory.

The workbook is useful because it exposes practical collection needs: service eligibility, inputs/outputs, application support, automation, channels, owner, volume and SLA; process trigger, rules, inputs/outputs and completion duration; controlled document templates; policy scope and ownership. It is a collection format, not a requirement to implement each column as a separate attribute.

| Collection pattern | Proposed handling | Reason |
|---|---|---|
| Owning general administration and owning department repeated as text | One accountable leaf-unit relationship; derive ancestor administration from the organization hierarchy | Avoid two independently edited owners |
| Application/process/service names embedded in cells | Relations to stable card identities | Reliable coverage, reuse and change analysis |
| Process main/sub classification and parent name | Actual parent hierarchy; classification is a projection | Avoid a contradictory second hierarchy |
| Detailed service execution steps | Short service-facing instructions or authoritative URL; internal flow in BPMN | Customer instructions and process implementation serve different readers |
| Templates and policy clauses | Reusable catalogue reference plus controlled document/version or clause locator | Avoid manually maintaining duplicate documents |
| Monthly requests and SLA | Optional period-qualified external actuals and explicit target/calendar | Do not mistake an undated number for current performance |
| Stakeholder influence/interest/engagement strategy | Specialized stakeholder analysis/evidence when needed; not automatic user permissions or new cards | The workbook's stakeholder is broader than a Turbo EA user-role assignment |

The five other supplied domain workbooks are reserved for their respective reviews. Their presence does not reopen or predesign those domains.

### 2.3 NORA evidence classes

**N1 - verified published guideline:** DGA's NORA V1.0, document DGA-1-2-1-212, section 8.4.2 describes organization, business-function/process and service-catalogue artifacts and governance approval. This supports maintaining connected business architecture artifacts; it does not establish that every software card type is mandatory. [Official DGA guideline](https://dga.gov.sa/sites/default/files/2024-03/Guideline%20for%20National%20Overall%20Reference%20Architecture%20%28NORA%29%20-%20V1.0_0.pdf#page=30).

**N2 - verified local reference recommendation:** [EA Content Meta Model draft](<../../الحقيبة التوعوية - البنية المؤسسية الوطنية/الدليل الإسترشادي لبناء النموذج  العام/The “EA Content Meta Model” Document-Draft.pdf>), cover December 2024, version 1.0. PDF page 9 (printed page 8), section 5.2 explicitly describes tailoring, choosing mandatory/optional blocks, unique definitions and controlled values. This page was visually checked; relevant Business text/tables on PDF pages 25-46 were extracted. Section 5.3.2 defines twelve Business building blocks. These are **verified reference contents**, not verified binding requirements for GFSA.

**N3 - implementation mapping:** the fork's NORA profile, seeds and `NORAreadiness.md` map attributes and types to national material. They are evidence of implementation intent. That readiness document cites a June 2025 Arabic baseline; the local English draft has a different cover date and numbering. They must not be silently treated as the same issued document.

**G - proposed GFSA extension/tailoring:** operating rules, accountability minima, evidence-qualified maturity, internal-service semantics, maintenance priorities and propagation recommendations below. These are design choices awaiting approval.

**Unverified:** exact currently applicable DGA controls, binding clause/version, and whether any assessment requires a particular exchange format or block at a specified granularity. No mandatory claim is inferred from a seed comment, worksheet column, or the existence of a viewpoint. Approval of this proposal would not constitute DGA conformance sign-off.

## 3. Existing versus proposed card catalogue

Names below are display concepts; existing stable keys are preserved unless a later approved mapping explicitly changes them. Each card has common identity/lifecycle fields and document/stakeholder links described in section 5.

| Existing key / state | Proposed definition and purpose | Representation; action / priority | Accountable maintainer and authoritative source | Practical decision/use; NORA mapping |
|---|---|---|---|---|
| `Organization` hidden | Existing generic includes internal units, legal entities, regions, teams and customers. This is too broad for one accountability hierarchy. | **Consolidate internal units** into OrganizationalUnit, pending compatibility. Keep external/legal/customer cases unresolved until individually classified. Essential | Organization design/HR owns internal structure; EA reconciles references; official approved chart | Find true owners without parallel org charts. N3 legacy generic, not an additional N2 business block |
| `OrganizationalUnit` visible | A formally recognized part of GFSA's structure with a defined remit and accountable leadership. Root GFSA may be represented to anchor the chart; no card per employee. | **Card; Modify. Essential** | Organization design/HR validates structure and effective changes; unit steward maintains architecture-facing responsibilities | Ownership, reorganization review, mandate coverage. N2 Organizational Unit; N1 organization artifact |
| `Mandate` hidden | Reusable legally/administratively assigned authority with its own source and validity, only when it needs independent allocation/change analysis. Not every duty or task. | **Attribute plus source/Policy relationship initially; Defer restoration. Optional** | Legal/organization design and issuing authority; approved charter/delegation instrument | Verify whether EA can assess/approve a project. N3 extension; separate card not established as N2 requirement |
| `BusinessCapability` visible | Stable ability GFSA needs to achieve an outcome, independent of organization chart, application or detailed workflow. | **Card and same-type hierarchy; Modify. Essential** | Named business capability owner validates scope/maturity; EA curates map; approved strategy and business assessment | Coverage, duplication, investment and maturity priorities. N2 Business Capability; BRM mapping is classification, not automatic equivalence |
| `ProcessesGroup` visible | A logical catalogue grouping of related processes, typically supporting a capability; not executable behavior or another organization level. | **Card as optional taxonomy grouping; Retain with restricted use. Recommended** | Quality/process office curates approved process taxonomy with EA | Browse process catalogue and evidence. N2 Processes Group. At most one primary group per root process |
| `BusinessProcess` visible | Repeatable behavior with trigger, accountable owner and result, potentially spanning units; subprocesses are real decomposition. | **Card plus specialized BPMN; Modify. Essential** | End-to-end business process owner; Quality/process office controls published procedure/BPMN | Identify automation, delay, control and application dependencies. N2 Business Process; N1 process artifact |
| `Activity` visible | A step within a process. Most activity detail belongs inside a published BPMN model, not independently maintained inventory. | **Specialized model by default; Defer routine card population. Optional card only for independently reused/governed activity** | Process owner; published BPMN/procedure | Identify a decision/hand-off without duplicating every task. N2 Activity can be represented at appropriate detail; exchange representation remains to validate |
| `GovService` visible | A defined outcome/value offered by GFSA or a unit to an identifiable beneficiary, through one or more processes. Proposed display name **Business Service**. | **Card; Modify. Essential.** Reuse key, external/internal distinction through existing subtypes | Service owner; approved public/internal service catalogue and applicable service policy | Service duplication, service levels and impact. N2 Service includes value from an organizational unit; N1 service catalogue |
| `BusinessContext` hidden | Current catch-all mixes processes, value streams, journeys, products and ESG capabilities. Useful analytic identity cannot be inferred merely from that label. | **Consolidate classified records; Defer generic reuse. Recommended** | EA with relevant business/process owners validates each record and references | Existing value-stream analysis is useful only for actual end-to-end value flow. No generic replacement card proposed. N3 legacy extension |
| `Position` visible | Approved post/position reference used only where enduring authority must be traced to a post independently of its holder. Not a personnel record. | **Externally maintained information; Defer broad population. Optional reference card** | HR/organization design; approved position register | Resolve delegated sign-off or key role succession; N2 Position, tailored optional. Exclude qualifications and grade copies by default |
| `Role` visible | Reusable business responsibility such as Architecture Assessor or Architecture Approver, independent of a person or HR post. | **Selective card; Retain/clarify. Optional** | Process/governance owner; approved RACI and governance charter | Segregate assessing from approving across processes. N2 Role. Separate from application RBAC and stakeholder role definitions |
| `Policy` visible | Architecture-relevant business policy/regulatory instrument reference with controlled source, scope and effectiveness; no full legal library. | **Card referencing authoritative document; Modify. Essential** | Policy custodian/Legal; official approved instrument repository | Identify processes/services requiring redesign when a policy changes. N2 Policy |
| `ServiceProvider` visible | External party contributing to architecturally significant delivery under an authoritative agreement; not an internal unit or every vendor contact. | **Selective reference card; Modify. Recommended** | Procurement/contract owner maintains source; business service owner confirms dependency | Outsourcing concentration and provider change. N2 Service Provider. Commercial contract detail remains external |
| `Product` visible | Reusable named business output/offering whose independent identity, ownership and consuming services warrant governance. Not a purchased software product or every completed assessment document. | **Selective card; Retain/clarify. Optional; otherwise output attribute/document** | Business product owner and authoritative output catalogue | Reuse of a governed business output. N2 Product. Software products await Application/Technology review |
| `ModelTemplate` visible | Controlled reusable form/template used by services/processes, with version and source link; not a BPMN/Data Model or each architecture deliverable instance. | **Reference card when reused; Modify. Recommended; otherwise document link** | Quality/document-control custodian; authoritative template repository | Ensure assessment requests use the current template. N2 Model/Template |
| `BeneficiaryPersona` hidden | Legacy archetypal beneficiary concept overlaps visible Persona. | **Defer new use and consolidation decision to Beneficiary review. Recommended** | Experience/service owner; validated research | Preserve viewpoint references and any history. N3 duplicate vocabulary; N2 Persona belongs to Experience |
| `Journey` hidden | Legacy experience/value-flow/path concept overlaps visible BeneficiaryJourney but may contain different content. | **Defer new use and record-level mapping to Beneficiary review. Recommended** | Experience/service owner | Avoid two journey vocabularies. N3 legacy; N2 Beneficiary Journey belongs to Experience |
| `JourneyImprovement` hidden | Candidate improvement linked to an experience journey. | **Defer to Beneficiary/Transformation reviews. Optional** | Service/experience owner; approved improvement backlog | Use existing governed opportunity/work mechanisms where sufficient. No new improvement catalogue designed here |

No automated name/subtype matching is proposed for consolidation. Similar names can conceal different objects, and several relation types can legitimately connect the same ordered type pair.

## 4. Modeling rules and practical trade-offs

### 4.1 Organization, responsibility and authority

Use one internal hierarchy under OrganizationalUnit. Separate formal parentage from cooperation and execution. A unit's `mandates` is a concise numbered summary of approved responsibilities, each traceable to an authoritative instrument/section; its description states purpose and boundaries. Policy links say what authorizes/governs the unit. A new department name does not create a new capability.

Represent a mandate as a card only if GFSA needs to assign the same independently identified authority to multiple units/posts, manage its own validity, and query governed work on a change to that authority. This requires a named Legal/organization-design maintainer and a sample of real instruments. Free-text duties alone do not justify restoration. The optional schema is specified in section 5.4 so this choice is reviewable; it is not in the default proposal.

Internal structure should not duplicate all national agencies, contractors, beneficiaries or HR positions. External provider identities remain Procurement references. External parties that are neither providers nor beneficiaries require a later cross-domain decision; do not force them into OrganizationalUnit or discard them.

### 4.2 Capability hierarchy and ownership

Keep parent-child decomposition within BusinessCapability. Prefer a practical L1-L3 planning view; the platform's supported deeper levels remain available when justified. Macro capability roots are optional catalogue groupings, not mandatory GFSA levels. `capabilityLevel` and `hierarchyLevel` are computed; they are not manually independent classifications.

One accountable organizational unit and one accountable business owner/steward are required for each approved in-scope capability. Multiple contributing units are permitted. Ownership of a parent does not silently override an explicit owner of a child. Maturity is evidence-qualified and dated; missing evidence means **not assessed**, not maturity zero. Do not infer maturity from application count or documentation completeness. Target maturity is an aspiration and must have a target date; no automatic average of heterogeneous child capabilities.

### 4.3 Process Group, process hierarchy and Activity

Retain ProcessesGroup only as catalogue taxonomy when the process office uses it. BusinessProcess parentage models executable process/subprocess/variant decomposition. Do not describe the same group as both a ProcessesGroup card and a BusinessProcess with subtype `group`.

Proposed new authoring uses BusinessProcess subtype `process` or `variant`; existing `category`/`group` records remain legacy taxonomy pending individual mapping. Process Group membership belongs on a root process and may be inherited for catalogue display by descendants, not copied as additional relations. A root process may have zero or one group; using no group is valid when capability navigation suffices. Process ownership remains explicit across unit boundaries.

BPMN holds tasks, events, gateways, lanes and call activity detail. A BPMN task called “Review solution” is not automatically an Activity card, a capability, a service, or a Digital Work task. A task instance belongs to work management. A reusable callable process is a BusinessProcess reference. Optional Activity cards require a documented need outside the containing flow; otherwise maintain one source in BPMN. Existing task-to-unit links do **not** automatically create process-to-unit inventory relations.

### 4.4 Service semantics

Reuse `GovService`; propose display **Business Service**. Existing subtype `publicService` means **external service** (including government/business beneficiaries), and `businessService` means **internal organizational service** for new GFSA use. Existing records with either subtype need review before mapping because their historical meaning may differ. No additional service-scope attribute is proposed. Add `internal` to the existing controlled beneficiary-type vocabulary and distinguish internal catalogue exports/views from external public-service reporting.

“Digital Project Architecture Assessment” is an internal service if GFSA exposes a defined intake, outcome, owner and service commitment to project sponsors. “Perform digital project architecture assessment” is its process. “Architecture Assessment” is the ability that process realizes. “Architecture Governance” is the broader capability. These can have similar names but different identities and maintenance rules.

A service may use several processes; a process may enable several services. Avoid one-service-per-task. A multi-process service is not fully automated merely because its intake form is digital. Keep automation of execution separate from digital service maturity. Internal services should not be forced into public-facing proactive-service maturity categories.

### 4.5 BusinessContext, Product, ModelTemplate and deliverables

BusinessContext currently offers a genuine value-stream matrix, but its mixed subtypes make its aggregate “maturity” misleading. Keep existing data for continuity; classify process/journey/product/capability cases against canonical concepts. A value stream is an end-to-end sequence of value-creating stages across functions; use the existing specialized view only if a named business owner needs that analysis. No ValueStream card is introduced in this review.

An architecture assessment template is ModelTemplate; an issued project assessment is a controlled document/governance work product; an assessment decision is an ADR/review record. Neither becomes a Product card merely because it is an output. Product is useful only for a reusable business output type with its own owner/lifecycle. Architecture work packages and program evidence stay in their existing workspaces; do not create an ArchitectureDeliverable card.

### 4.6 Proposed subtype policy

| Type(s) | Proposed subtype handling |
|---|---|
| OrganizationalUnit | No new subtypes; unitType carries formal kind/level. Do not reproduce Organization's subtype hierarchy as a second editable classification |
| BusinessCapability, ProcessesGroup | No subtypes; hierarchy and existing controlled classifications suffice |
| BusinessProcess | New process/variant authoring only; category/group are preserved legacy taxonomy pending classification against ProcessesGroup. No automatic conversion |
| GovService | Keep publicService/businessService keys; new display/meaning External service/Internal organizational service. Validate all legacy records before adopting the narrower meaning |
| Policy | Retain businessPolicy/regulation; policyType separately identifies internal/external issuing source |
| ServiceProvider, Role, Product | No new subtypes; use the controlled fields and relations specified below |
| ModelTemplate | New reusable form/template records use template. Existing processModel subtype remains legacy reference; an executable process model belongs to BPMN, not a duplicate template identity |
| Activity, Mandate | No subtype additions; optional alternatives do not require another taxonomy |
| Position | executive/manager/specialist remain source/legacy classifications, not a new mandatory HR catalogue |
| Organization, BusinessContext | Preserve existing subtypes for record-level mapping; no new target authoring under the mixed vocabularies |
| BeneficiaryPersona, Journey, JourneyImprovement | Preserve; defer target subtype decisions to Beneficiary review |

## 5. Complete proposed attribute dictionary

This dictionary specifies the target authored information for this Business proposal. It is not a patch payload. Appendix A assigns an action to **every existing Business attribute**, including fields proposed for projection, external maintenance or deferral. “Remove from routine authoring” never means deleting stored values. Proposed new keys are illustrative stable names for later implementation planning; collision/built-in protections must be checked then.

### 5.1 Common identity, provenance and evidence

Applies to all maintained/reference cards. **R** = required before approval/use as an authoritative in-scope artifact; **C** = conditionally required as stated; **O** = optional; **D** = derived/read-only. These are proposed business acceptance gates, not assertions about current API enforcement. Draft creation remains lightweight. A required relationship is not an attribute. “Not assessed” is stored as empty/unknown, never a fabricated score.

| Field / representation | Description; type and allowed values | Requirement | Source / maintenance | Purpose and action |
|---|---|---|---|---|
| `name` shared | Preferred business name; text, Arabic/English translations where approved | R | Accountable source owner; steward validates | Retain; identifiable concept |
| `description` shared | Definition, scope, result and exclusions; text | R | Relevant business owner | Modify guidance; distinguish capability/process/service |
| `reference` shared | System-assigned stable EA reference, if enabled; string | D/O | Turbo EA | Retain; do not invent a custom code in addition |
| `external_id` shared | Source-system record identifier; text | C for synchronized/reference records | HR, Quality, service catalogue, Procurement or policy repository | Retain; never use a person's identity as the unit key |
| `source_system` shared | Authoritative source registry key; controlled reference value (organization register, process repository, service catalogue, policy repository, supplier register, GFSA EA) | R | EA curates list; steward declares | Existing column; controlled vocabulary is proposed, not yet enforced |
| `confidence` shared | low / medium / high; evidence confidence, not approval | O | Steward, documented rubric | Retain; avoid treating self-declaration as verification |
| `last_confirmed_at` shared | Last owner confirmation timestamp | R for authoritative baseline; refreshed on review | Owner confirmation workflow | Retain; freshness report, not a new duplicate date field |
| lifecycle / `status` shared | Effective planned/active/phase-out/end dates and recoverable inventory status | C when lifecycle change planned | Source owner | Retain shared mechanisms; avoid a second generic active flag |
| `approval_status` shared | Existing workflow status | D | Authorized approver/workflow | Retain; approval does not prove source accuracy or independence |
| `architecture_state`, `change_type`, `successor_id` shared | Existing current/transition/target and typed change/replacement metadata | C for planned architecture changes | EA and relevant owner | Retain; no new “target unit” or “target capability” type |
| `parent_id`, `parent_label` shared | Parent within the same concept hierarchy; label from configured vocabulary | C for nonroot unit/capability/process/service | Hierarchy owner | Retain; no duplicated parent-name attribute |
| Document/resource links, not new fields | Authoritative source URL plus instrument/section/version where relevant; controlled link records | R for formal mandate/policy; C for assessed or sourced claims | Authoritative document repository | Retain specialized links, not manual document duplication |
| Stakeholders, not new fields | Named accountable individual and steward via existing definitions | R for approved in-scope objects | Relevant business owner and user/identity directory | Clarify roles; no free-text owner field |

### 5.2 Essential cards

| Card | Attribute / name | Description; type; allowed values | Req. | Source | Justification; proposed action |
|---|---|---|---|---|---|
| OrganizationalUnit | `unitType` / Unit type | Formal level/kind; single_select: existing ministry, authority, agency, sector, publicAdministration, department; add generalAdministration, section, team, committee only when officially recognized | R | Approved organization chart | Modify controlled list. Do not infer type from depth; Arabic general administration must remain distinct from legal entity kind |
| OrganizationalUnit | `mandates` / Approved responsibilities | Concise numbered responsibilities with source clause references; text | R | Approved charter/delegation instrument, Legal/organization design | Retain/clarify; initial mandate representation |
| OrganizationalUnit | `geographicLocation` / Location scope | High-level principal location/scope; text | O | Organization register | Retain reference only; no office/asset inventory |
| OrganizationalUnit | `organizationalDependency` / Organizational affiliation | Parent/ancestor path display | D | `parent_id` hierarchy | Consolidate manual text into projection; preserve legacy text pending reconciliation |
| OrganizationalUnit | `hierarchyLevel` | Tree depth; number | D | Hierarchy service | Retain computed field |
| BusinessCapability | `capabilityType` | strategic / operational / supporting; single_select | R | Approved capability map | Retain classification; this is not priority |
| BusinessCapability | `capabilityLevel` | Macro, L1-L5; single_select computed except explicit macro designation | D | Hierarchy/catalogue | Retain supported contract |
| BusinessCapability | `hierarchyLevel` | Raw tree depth; number | D | Hierarchy service | Retain; different from macro-aware capabilityLevel |
| BusinessCapability | `strategicImportance` | low / medium / high / critical; single_select with agreed business criteria | O | Strategy and capability owner | Retain; prioritization rather than another “digital priority” field |
| BusinessCapability | `maturity` | initial / managed / defined / measured / optimized; single_select, empty = unassessed | O | Owner-approved evidence assessment | Retain; define observable rubric; never derive from card count |
| BusinessCapability | `maturityAssessmentDate` | Date of accepted current maturity evaluation; date | C if maturity populated | Approved assessment | Add; distinguishes stale from current maturity |
| BusinessCapability | `maturityEvidenceUrl` | Controlled assessment evidence/revision URL; url | C if maturity populated | Approved assessment repository | Add; assessment content stays external/document workspace |
| BusinessCapability | `targetMaturity` | Same five maturity values; empty = no adopted target | O | Capability improvement decision | Add; keep target separate from current |
| BusinessCapability | `targetMaturityDate` | Agreed achievement date; date | C if targetMaturity populated | Approved improvement plan | Add; actionable target without duplicating project execution |
| BusinessCapability | `brmCode` | Approved BRM reference code; text | C when mapped | Current approved national/sector/agency BRM | Retain; code is a mapping, not capability identity |
| BusinessCapability | `brmLevel` | businessArea / lineOfBusiness / businessFunction / subBusinessFunction | C with brmCode | BRM source | Retain; never automatically equate L1 with businessArea |
| BusinessProcess | `processType` | core / support / management; single_select | R | Process taxonomy | Retain; map management to administrative at exchange where needed |
| BusinessProcess | `processClassification` | main / sub; computed projection from process parent, not taxonomy group | D | Process hierarchy | Modify authoring behavior; preserve existing values until mapped |
| BusinessProcess | `hierarchyLevel` | Process decomposition depth; number | D | Hierarchy | Retain |
| BusinessProcess | `triggerEvent` | Condition/event that starts a case; text | R | Approved procedure | Retain; defines process boundary |
| BusinessProcess | `processInputs` | Architectural input summaries; text | R | Procedure/process owner | Retain; detailed schema belongs to data/model sources |
| BusinessProcess | `processOutputs` | Outcome and completion evidence summary; text | R | Procedure/process owner | Retain; not a new Product card per output |
| BusinessProcess | `businessRules` | Important rules/constraints with clause links; text | O | Policy/procedure owner | Retain summary; legal text remains authoritative elsewhere |
| BusinessProcess | `documentationUrl` | Approved procedure or published model URL; url | R | Quality/process repository | Retain; distinguish draft from approved revision |
| BusinessProcess | `automationLevel` | manual / partiallyAutomated / fullyAutomated; empty = unknown | O | Process owner, corroborated by IT | Retain; assessed execution, not digital-channel availability |
| BusinessProcess | `frequency` | adHoc / daily / weekly / monthly / quarterly / yearly / continuous | O | Process owner | Retain; useful operating context, not live volumes |
| BusinessProcess | `durationDays` | Agreed target case completion in days; number >= 0 | O | Approved process commitment | Retain explicitly as target, not observed average |
| BusinessProcess | `durationCalendar` | businessDays / calendarDays; single_select | C with durationDays | Quality/service agreement | Add; exact cutoff/holiday policy in source document |
| BusinessProcess | `beneficiaryType` | government / privateSector / individual / internal; multiple_select | O | Process/service owner | Retain segments; no personal records |
| BusinessProcess | `regulatoryRelevance` | Whether a binding regulatory obligation applies; boolean, empty = unassessed | O; source clause required if true | Legal/Compliance | Retain; not a computed synonym for any policy relation |
| BusinessProcess | `maturity` | Existing five-level rubric as capability maturity; process-specific evidence criteria | O | Owner-approved process maturity assessment | Retain; do not map 0-100 workspace scores to levels without an approved rubric |
| BusinessProcess | `maturityAssessmentDate`, `maturityEvidenceUrl` | Date and evidence URL, same definitions as capability, applied to process assessment | C with maturity | Quality/process assessment | Add two fields; specialized assessment history remains the source |
| GovService | subtype (shared) | `publicService` display External service; `businessService` display Internal organizational service | R | Approved service catalogue | Modify definitions/labels, not key; review legacy records first |
| GovService | `serviceCode` | Approved service-catalogue code; text | C if source supplies one | Official/internal catalogue | Retain; map external_id if it is the same source identifier, do not require both independently |
| GovService | `serviceStatus` | Catalogue availability active / inactive; single_select | R for operational service baseline | Authoritative service catalogue | Retain sourced business availability, distinct from archive and approval; no inferred lifecycle mapping |
| GovService | `serviceType` | administrative / core / supporting; single_select | R | Service owner | Retain; independent of audience and hierarchy |
| GovService | `serviceClassification`, `hierarchyLevel` | Main/sub projection and numeric depth | D | Service parent hierarchy | Retain/derive; two separate fields, neither manually competes with parent |
| GovService | `beneficiaryType` | Existing citizen / resident / business / government / visitor; add internal; multiple_select | R | Service owner, official catalogue | Modify options. External subtype excludes internal-only services |
| GovService | `serviceRequirements` | Eligibility and request prerequisites; text | R | Service policy/catalogue | Retain; supports viable intake |
| GovService | `serviceInputs`, `serviceOutputs` | Required request information and promised outcome summaries; text | R | Service owner | Retain two fields; detailed schemas and deliverables are linked |
| GovService | `automationLevel` | manual / partiallyAutomated / fullyAutomated; empty = unassessed | O | Service owner + process evidence | Retain independently from maturity |
| GovService | `serviceMaturity` | informational / interactive / transactional / proactive; empty = unassessed or inapplicable | O, external digital-service assessment only | Service/experience owner | Retain scoped rubric; not required for internal professional services |
| GovService | `geoCoverage` | Service geographic scope; text controlled by service catalogue | O | Official service catalogue | Retain high-level scope |
| GovService | `executionSteps` | Concise instructions for requesting/receiving the service; text | O | Published service instructions | Retain; not a manual copy of BPMN internals |
| GovService | `deliveryChannel` | portal / mobileApp / serviceCenter / callCenter / kiosk; add internalWorkflow / email if used; multiple_select | O | Service owner | Retain summary until Channel domain contract approved; avoid concurrent manual relationship and list |
| GovService | `feeModel` | free / paid; single_select, no implicit free default | O | Finance/approved service catalogue | Retain; professional internal service need not invent a fee |
| GovService | `serviceFee` | Approved amount/currency; cost >= 0 | C for single-tariff paid service | Approved tariff | Retain; complex tariffs external, never a false zero |
| GovService | `slaDays` | Committed turnaround in days; number >= 0 | O | Approved SLA/service standard | Retain target; measured performance belongs to KPI/source |
| GovService | `slaCalendar` | businessDays / calendarDays | C with slaDays | Service standard | Add; clock start/pause/holiday terms in source |
| GovService | `monthlyTransactions` | Optional volume snapshot; nonnegative number | O | Service operations source | Externally maintained; never a manually perpetuated current KPI |
| GovService | `volumePeriod` | Month represented by monthlyTransactions, date using first day of month | C if volume retained | Same operations extract | Add; source timestamp/evidence link required |
| GovService | `bxrmCode` | Approved beneficiary-experience reference-model code; text | O when a verified mapping exists | Approved reference model | Retain, no inferred mapping |
| GovService | `sharedServiceConsumer` | Whether service consumes a national shared service; boolean | O | Service owner/IT | Retain; not a general outsourcing flag |
| GovService | `serviceNotes` | Material bounded assumptions/exceptions; multiline text | O | Service owner | Retain; not a task backlog |
| Policy | `policyCode` | Official instrument code; text | R | Policy repository | Retain; reconcile with source ID |
| Policy | `policyType` | internal / external; single_select | R | Legal/policy custodian | Retain; external means externally imposed instrument |
| Policy | `policyStatus` | active / suspended / cancelled | R | Authoritative policy register | Retain as legal effectiveness distinct from inventory ACTIVE |
| Policy | `activationDate` | Effective date; date | R for active policy | Approved instrument | Retain exact live key, not older draft `policyEffectiveDate` |
| Policy | `policyLink` | Authoritative controlled document URL; url | R | Document control | Retain; may use common resource link, not two independent URLs |
| Policy | `policyScope` | Applicability/exclusions summary; text | R | Policy custodian | Retain |
| Policy | `policyClauses` | Architecture-relevant clause summary/locators; text | O | Controlled document | Retain summary; no duplicate full policy manual |
| Policy | `documentVersion` | Effective document revision identifier; text | R | Document control | Add; separates a current link from the reviewed version |

Existing `isCoreCapability`, `neaAlignment`, process `riskLevel`, participating-entity text fields, and Policy `policyOwner` are not new authored target attributes. Their disposition and replacement are explicit in Appendix A. No assessment-score calculation or synchronization is implied by these dictionary rows.

### 5.3 Supporting and optional maintained cards

All inherit section 5.1. Conditional required fields apply only if GFSA elects to maintain that catalogue.

| Card | Attribute / name | Description; type; allowed values | Req. | Source | Justification; action |
|---|---|---|---|---|---|
| ProcessesGroup | `code` | Approved process taxonomy code; text | R | Quality/process taxonomy | Retain; stable grouping identity |
| ProcessesGroup | `groupType` | core / administrative / supporting; single_select | R | Process taxonomy | Retain; no artificial maturity/automation for a group |
| ServiceProvider | `providerStatus` | active / inactive interaction; single_select | R | Procurement/contract owner | Retain sourced snapshot; not enterprise-wide vendor compliance |
| ServiceProvider | `fieldOfActivity` | multiple_select: businessService, technology, security, hardware, other | O | Supplier register | Modify free text into controlled specialization; contract participation stays on relation |
| ServiceProvider | `geographicLocation` | High-level principal operating location; text | O | Supplier register | Retain externally sourced reference |
| ServiceProvider | source and agreement documents (links) | Stable supplier ID plus agreements/certification evidence; resource references | C for an actual delivery dependency | Procurement/vendor GRC | Replace manual certification, servicesProvided and relationshipStatus copies; no local compliance attestation |
| Role | `roleType` | core / supporting; single_select | O | Approved business RACI | Retain; no RBAC meaning |
| Product | `code` | Approved reusable business output/offering code; text | R | Business output catalogue | Retain |
| Product | `productType` | physical / technical / document; single_select | R | Product owner | Retain; technical refers to business output, not application-stack product |
| ModelTemplate | `code` | Approved reusable template code; text | R | Document control | Retain |
| ModelTemplate | `modelType` | serviceRequestForm / dataCollectionForm / guideTemplate / policyTemplate / other | R | Document control | Retain; BPMN/Data Models are separate specialized workspaces |
| ModelTemplate | `modelLink` | Controlled template URL; url | R | Document repository | Retain; no local file duplicate required |
| ModelTemplate | `documentVersion` | Approved reusable template revision; text | R | Document control | Add; report obsolete template use |
| ModelTemplate | `effectiveDate` | Effective date of revision; date | O | Document control | Add; use source revision history rather than inventing another workflow |

Product owner/beneficiary text and Provider contractualRelationship are replaced by the relationships in section 6 when those optional catalogues are used. No personal/contract financial information is required here.

### 5.4 Deferred concepts and conditional schemas

These define the boundary of the optional alternative, not additional population requirements.

| Concept | Conditional information if later approved | Current recommendation |
|---|---|---|
| Mandate card | Common identity; `authorityReference` text (instrument and clause, required), `authorityUrl` url (required), `mandateKind` single_select statutory/delegated/internalResponsibility (required), `effectiveFrom` date (required), `effectiveTo` date (optional), `delegationLimits` text (optional). Legal is authoritative; R-M1..R-M3 below carry allocation and governed work. | Defer restoration. Unit mandates and Policy/resource evidence suffice until a real independent-lifecycle case is approved |
| Activity card | Existing code, inputs, deliverables, automationLevel and timeline remain; code required if exchanged. Detailed timeline remains in procedure/BPMN, not new manual execution metrics. | Defer routine authoring; prefer BPMN element IDs and published revision |
| Position reference | Shared name/description, HR external_id/source_system and belongs-to unit; positionTasks may be a sourced remit summary; qualifications/jobGrade stay in HR. | Optional sparse external reference only; do not collect employee dossiers |
| Organization, BusinessContext | No new target attributes or subtypes; preserve historical values for classification. | No new duplicate internal structures or catch-all records |
| BeneficiaryPersona, Journey, JourneyImprovement | No Business-specific attribute additions; preserve existing dictionary. | Pending their domain review; no consolidation implementation approved here |

### 5.5 Assessment and collection rules

For capability/process maturity: initial = ad hoc; managed = repeatable with accountable owner; defined = standardized and documented; measured = controlled using agreed measures; optimized = evidenced continuous improvement. These are proposed GFSA rubrics; a short evidence checklist must be accepted by the assessment owner. High maturity is not equivalent to high automation. Existing periodic process assessments score efficiency/effectiveness/compliance/automation on 0-100 scales; preserve their history and do not silently convert those scores to five-level maturity.

Use a three-month review of the initial governance/assessment slice and event-driven review on approved organization/policy/process changes. Once stable, owners may adopt a six-month cycle for changing process/service data and an annual capability-map confirmation. These are **Recommended operating cadences**, not new timer implementations. A report should expose missing/old source confirmation and unknown coverage before a manager interprets color as assurance.

## 6. Proposed relationship catalogue

### 6.1 How to read cardinality and impact

Cardinality uses explicit end counts to avoid the current platform's ambiguous `1:n` write-path interpretation. “S per T / T per S” means how many source objects may relate to one target, then how many targets per source. A draft may be incomplete. Required minima apply to approved, active, **in-scope** objects; conditional exceptions need rationale. Platform configuration alone does not enforce all minima, uniqueness, inherited membership or row-attribute-dependent propagation.

Impact is the direction of a **material architecture change** requiring review, not a claim that every edit causes an outage. `S>T` = source_to_target, `T>S` = target_to_source, `none` = contextual navigation/accountability only. Ownership and taxonomy are intentionally none; a restructuring review explicitly queries owned objects. Policy/template changes propagate review impact only. A type-level propagation flag cannot distinguish a cosmetic correction from a material change. Human review remains necessary.

Examples use the illustrative GFSA slice in section 8, not verified organization records. Boundary relations to applications, data, strategy, beneficiaries or projects remain subject to their own domain reviews. Do not duplicate inverse edges merely to display the reverse label.

### 6.2 Canonical Business relationships

| ID | Source -> target; meaning / reverse meaning | S per T / T per S; applicability/minimum | Impact | Existing basis and proposed action; example |
|---|---|---|---|---|
| R01 | OrganizationalUnit -> OrganizationalUnit: reports to / has sub-unit | 0..* / 0..1; exactly one parent for nonroot formal unit; acyclic | none | Shared parent_id, not another relation row. EA Department reports to Digital Transformation General Administration |
| R02 | BusinessCapability -> BusinessCapability: decomposes into / is part of | 0..1 / 0..*; one parent for nonroot, no cycles | none | Shared parent hierarchy (direction here parent -> child for display); Architecture Governance contains Architecture Assessment |
| R03 | BusinessProcess -> BusinessProcess: decomposes into / is subprocess of | 0..1 / 0..*; each child one decomposition parent | none | Shared parent hierarchy, distinct from calls; Assess project contains Perform compliance checks |
| R04 | GovService -> GovService: decomposes into / is sub-service of | 0..1 / 0..*; optional hierarchy, genuine offering decomposition | none | Shared parent hierarchy; illustrative EA Advisory service contains Project Architecture Assessment only if catalogue owners recognize that offering structure |
| R05 | BusinessCapability -> OrganizationalUnit: accountable to / is accountable for | 0..* / 1; exactly one accountable unit per approved capability | none | Add distinct ownership relation. Existing achieved-through relation is participation, not proof of accountability. Architecture Governance accountable to EA Department |
| R06 | BusinessCapability -> OrganizationalUnit: achieved through / contributes to | 0..* / 0..*; optional contributors separate from owner | none | Retain `relNora2BusinessCapabilityOrganizationalUnit`, clarify label/meaning. Digital Transformation office contributes to Governance |
| R07 | BusinessProcess -> OrganizationalUnit: is owned by / owns process | 0..* / 1; exactly one end-to-end owner unit | none | Add canonical OrganizationalUnit ownership; legacy `relProcessToOrg` points to Organization. Assess project owned by EA Department |
| R08 | BusinessProcess -> OrganizationalUnit: is executed with / participates in | 0..* / 0..*; significant collaborating units only | none | Add distinct participation type; do not overload ownership. IT participates in assessment |
| R09 | GovService -> OrganizationalUnit: is owned by / owns service | 0..* / 1; one accountable service owner unit | none | Retain `relNora2GovServiceOrganizationalUnit`; internal assessment service owned by EA Department |
| R10 | Policy -> OrganizationalUnit: is owned by / owns policy reference | 0..* / 1; local custodian for externally imposed policy too | none | Add instead of `policyOwner` text. EA governance policy custodian EA Department |
| R11 | OrganizationalUnit -> Policy: operates under / authorizes or governs remit of | 0..* / 1..* when formal remit is evidenced by a modeled instrument; otherwise document link satisfies source gate | T>S | Add. Digital Transformation remit governed by approved organization/EA charter instrument; only architecture-relevant instruments become Policy |
| R12 | BusinessProcess -> BusinessCapability: realizes/supports / is realized by | 0..* / 1..* for in-scope executable processes; taxonomy nodes exempt | S>T | Retain `relProcessToBC`, `supportType` leading/supporting. Assess project realizes Architecture Assessment. Legacy noSupport is negative evidence, not coverage |
| R13 | GovService -> BusinessCapability: delivers/supports / is exposed through | 0..* / 1..* for approved in-scope service | S>T | Retain `relGovServiceToBC`, set propagation. Assessment service exposes Architecture Assessment |
| R14 | GovService -> BusinessProcess: is delivered through / delivers service | 0..* / 1..* for operational service; target design may lack realized process with gap recorded | T>S | Retain `relGovServiceToProcess`. Assessment service delivered through assessment process |
| R15 | BusinessProcess -> ProcessesGroup: has primary catalogue group / groups processes | 0..* / 0..1; root processes only, child display inherits | none | Keep one canonical `relNora2BusinessProcessProcessesGroup`; project inverse `relNora2ProcessesGroupBusinessProcess`. Assess project in Architecture Management group |
| R16 | ProcessesGroup -> BusinessCapability: groups work supporting / has grouped processes | 0..* / 0..*; optional summary, not automatic executable coverage | none | Prefer `relNora2ProcessesGroupBusinessCapability`; inverse existing capability-group definition becomes projection. Architecture Management supports Governance |
| R17 | BusinessProcess -> BusinessProcess: depends on / is prerequisite for | 0..* / 0..*; explicit functional dependency, exclude decomposition | T>S | Retain `relProcessDependency`. Assess Project depends on Validate Proposal Completeness, if modeled as a separate process |
| R18 | BusinessProcess -> BusinessProcess: calls / is called by | 0..* / 0..*; reusable called process, no self/call cycles without documented semantics | T>S | Retain `relProcessCalls`; Assess Project calls reusable Evaluate Integration Design. Reconcile BPMN call dependency rather than double-author it |
| R19 | Policy -> BusinessProcess: governs / is governed by | 0..* / 0..*; source required for regulated/controlled process | S>T | Retain `relPolicyToProcess`; inverse `relNora2BusinessProcessPolicy` projected. Assessment policy governs assessment process |
| R20 | Policy -> GovService: governs / is governed by | 0..* / 0..*; required where service eligibility/authority defined by policy | S>T | Retain `relPolicyToGovService`; service standard governs assessment service |
| R21 | Policy -> BusinessCapability: constrains / is constrained by | 0..* / 0..*; direct material constraints only, do not duplicate every process-policy path | S>T | Retain `relPolicyToBC`; governance charter constrains governance capability |
| R22 | BusinessProcess -> Role: is performed by / performs | 0..* / 0..*; optional role catalogue, use when responsibility reused across processes | T>S | Retain `relNora2BusinessProcessRole` plus RACI attribute. Assessment performed by Architecture Assessor |
| R23 | GovService -> ServiceProvider: is delivered with / contributes to delivery of | 0..* / 0..*; only external dependency, internal owner remains R09 | T>S | Modify `relNora2GovServiceServiceProvider` from single provider to many contributions. External advisory party supports assessment, if contracted |
| R24 | OrganizationalUnit -> ServiceProvider: manages agreement with / has agreement managed by | 0..* / 0..*; explicit agreement context, no copies of every procurement transaction | none | Retain `relNora2OrganizationalUnitServiceProvider`; Procurement manages provider agreement |
| R25 | BusinessProcess -> ModelTemplate: uses / is used by | 0..* / 0..*; approved reusable templates only | T>S | Retain `relNora2BusinessProcessModelTemplate`; Assess project uses intake template |
| R26 | GovService -> ModelTemplate: accepts or uses / is used by service | 0..* / 0..*; avoid duplicate manual mapping if merely inherited from process | T>S | Modify `relGovServiceToTemplate` meaning from ambiguous implements. Assessment service accepts request form |
| R27 | BusinessProcess -> Product: produces reusable output type / is produced by | 0..* / 0..*; optional Product catalogue, not each case instance | S>T | Modify `relNora2BusinessProcessProduct`; conditional non-EA example: Issue Certificate produces a governed Certificate output type. Individual assessment report remains document |
| R28 | GovService -> Product: delivers offering/output type / is delivered by | 0..* / 0..*; optional Product catalogue | S>T | Modify `relNora2GovServiceProduct`; hypothetical Certification service delivers Certificate output type, not a card per issued certificate |
| R29 | Product -> OrganizationalUnit: is owned by / owns product | 0..* / 1 if Product used | none | Retain `relNora2ProductOrganizationalUnit`; Certificate output type owned by accountable issuing unit; replaces productOwner text |
| R30 | OrganizationalUnit -> OrganizationalUnit: cooperates with / cooperates with | 0..* / 0..*; optional purposeful coordination, unordered pair unique, not reporting line | none | Retain `relOrgUnitToOrgUnit`; EA cooperates with IT. Platform must avoid reverse duplicates |

R02-R04 use parent -> child display direction; the stored child carries parent_id. Their end counts are written for that displayed direction. R01 instead shows child -> parent. None implies a second structural relation.

### 6.3 Business-facing cross-domain contracts (provisional)

| ID | Source -> target; meaning / reverse | S per T / T per S; applicability | Impact | Basis, use and boundary |
|---|---|---|---|---|
| X01 | BusinessProcess -> Application: is supported by / supports process | 0..* / 0..*; required only when application-supported; manual process is valid | T>S | Keep `relProcessToApp` canonical. Inverse Application automates Process must not overstate automation. Assess project supported by Turbo EA |
| X02 | GovService -> Application: is supported by / supports service | 0..* / 0..*; direct dependency only or explicitly derived through process | T>S | Keep `relGovServiceToApp`; no independently maintained transitive duplicates. Internal assessment supported by Turbo EA |
| X03 | Application -> BusinessCapability: supports / is supported by | 0..* / 0..*; not proof of sufficient functional coverage | S>T | Preserve `relAppToBC`; app detail/rationalization left to Application review |
| X04 | Application -> OrganizationalUnit: is owned by / owns application | 0..* / 1 accountable business unit if application is in scope | none | Existing `relNora2ApplicationOrganizationalUnit`. Technical ownership versus usage must remain separate later |
| X05 | Objective -> BusinessCapability: improves / contributes to objective | 0..* / 0..*; strategic priorities only | none | Retain `relObjectiveToBC`; architecture governance supports illustrative objective Improve investment decision quality |
| X06 | BusinessProcess -> Objective: contributes to / is supported by process | 0..* / 0..*; direct performance contribution only | none | Retain `relProcessToObjective`; usually infer via capability to reduce manual duplication |
| X07 | Objective / Initiative / Project / KPI -> OrganizationalUnit: is accountable to / is accountable for | 0..* / 1 per applicable object; delivery participation is a different relation | none | Existing NORA owner relations and KPI unit relation; no strategy schema changes in this review |
| X08 | KPI -> BusinessProcess / GovService: measures / is measured by | 0..* / 0..*; selected measure with defined source/period, not every operational metric | none | Existing `relKPIToBusinessProcess`, `relKPIToGovService`; turnaround/conformance measures for illustrative service |
| X09 | BusinessProcess -> DataObject: uses / is used by process | 0..* / 0..*; architecture-significant concepts only | T>S | Preserve `relProcessToDataObj`; project proposal/assessment concepts illustrative, subject to Data review |
| X10 | GovService -> DataObject: uses / is used by service | 0..* / 0..*; direct dependence or derived, choose one authoring source | T>S | Preserve `relGovServiceToDO`; OpenMetadata remains metadata authority |
| X11 | GovService -> Beneficiary: is provided to / receives | 0..* / 1..* segment when approved service; no person-per-card | none | Prefer `relNora2GovServiceBeneficiary`; reverse existing benefits-from is projection. Internal project sponsor segment provisional |
| X12a | Persona -> GovService: uses / serves persona | 0..* / 0..*; experience evidence only | none | Prefer existing relPersonaToGovService direction provisionally; final Experience approval pending. No new legacy BeneficiaryPersona records |
| X12b | BeneficiaryJourney -> GovService: covers / participates in journey | 0..* / 0..*; experience evidence only | none | Prefer existing relJourneyToGovService; relGovServiceToJourney is a candidate inverse projection only after Experience review |
| X13 | OrganizationalUnit -> Project: executes / is executed by | 0..* / 0..*; execution participation distinct from project accountability | none | Preserve `relOrgUnitExecutesProject`; execution planning remains PMO |
| X14 | Policy -> DataObject: applies to / is governed by | 0..* / 0..*; explicit architecture-relevant requirement | S>T | Preserve `relNora2PolicyDataObject`; ownership/control content deferred to Data/Security reviews |
| X15 | BusinessCapability <- DataObject: is supported by data / supports capability | 0..* / 0..*; contextual conceptual coverage, not data ownership | none | Preserve `relDataObjectToCapability`; Data Office ownership is not reassigned to capability owner |
| X16 | Product -> Beneficiary / Application: is provided to / receives; is delivered through / delivers | 0..* / 0..*; only if optional Product catalogue used | none for beneficiary; T>S for application | Existing `relNora2ProductBeneficiary`, `relNora2ProductApplication`; other-domain semantic approval pending |

X07/X08/X16 are explicitly grouped contracts: their target variants are independent relation types, never one polymorphic relation row. Appendix B lists the actual existing keys separately. Other technology/security owner/provider links in that appendix remain unchanged and **deferred to their domain reviews**, with no inferred propagation changes here.

### 6.4 Deferred relationship alternatives

| ID | Source -> target; meaning / reverse | End counts; applicability | Impact | Why deferred |
|---|---|---|---|---|
| R-M1 | Mandate -> OrganizationalUnit: is assigned to / holds authority | S per T 0..*; T per S 1..* if adopted; one lead assignment designated by relation attribute | none | Requires independently governed Mandate catalogue; same authority may involve several units |
| R-M2 | Mandate -> BusinessProcess: authorizes/requires / executes under authority | 0..* / 0..*; material explicit authority only | S>T | Initial proposal uses Policy/source reference and unit responsibilities |
| R-M3 | Mandate -> GovService: authorizes/requires / operates under authority | 0..* / 0..*; source-backed | S>T | Avoid a second parallel legal-policy catalogue without Legal maintenance |
| R-D1 | Position -> OrganizationalUnit: belongs to / contains position | 0..* / 1 for source-linked position | none | Existing `relNora2PositionOrganizationalUnit`; HR remains source |
| R-D2 | Position -> Role: performs / is performed by position | 0..* / 0..* | none | Existing `relNora2PositionRole`; reference assignment not software authorization |
| R-D3 | Activity -> BusinessProcess: belongs to / contains activity | 0..* / 1 if Activity card used | S>T | Prefer BPMN element parentage; inverse process-to-activity should be projection |
| R-D4 | Activity -> Role / Policy / ModelTemplate: is performed by / performs; governed by / governs; uses / is used by | 0..* / 0..*; independently governed activity only | T>S | No population requirement; keep existing role/policy/template links intact pending decision |
| R-D5 | BusinessProcess -> BusinessProcess: succeeds / is predecessor of | 0..* / 0..* lineage, distinct from composition/call | none | Preserve `relProcessSuccessor`; shared successor_id replacement mechanics must be reconciled in Transformation review |

Historical Organization ownership links, BusinessContext, legacy journeys/personas, and remaining cross-domain links are all explicitly inventoried with dispositions in Appendix B. Defer means retain existing stored direction/cardinality/meaning/propagation for compatibility, with **no new target-model authoring contract approved**; it does not mean silently assign none to an unassessed type.

### 6.5 Proposed relationship attributes

| Applies to | Attribute; description/type/allowed values | Required/source/justification |
|---|---|---|
| R12 process supports capability | Existing `supportType`: leading / supporting; legacy noSupport retained as negative evidence only | R for approved coverage link; process/capability owners. Exclude noSupport from coverage and propagation, requiring consumer behavior review |
| R19-R21, R11, X14 | `clauseReference`: text clause/section/version locator | C for formal/legal claim; Legal/policy owner; trace decision to exact authority |
| R22 process-role | `raci`: multiple_select R / A / C / I | C when RACI is maintained. At least one R and exactly one distinct A per approved scoped process; one role may be R+A. Process owner authorizes; app permission remains independent |
| R23 service-provider | `participationRole`: single_select prime / supporting / supplier; `agreementReference`: text source ID; `criticalDependency`: boolean | First two R when external dependency asserted; Procurement and service owner. Do not copy full contract. `criticalDependency` O and must not be presumed to alter type-level propagation automatically |
| R24 unit-provider | `agreementReference`: text authoritative agreement ID | C when a specific agreement is the basis; Procurement. Multiple agreements may require source links rather than duplicate same-pair relation rows |
| R25/R26 process/service-template | `requiredVersion`: text approved template revision | C if pinned; document custodian. A changed template triggers review, not automatic case invalidation |
| X01 process-application | Existing `usageType` values retained for historical compatibility; prospective meaning = business support with supporting evidence | O; process owner/IT. Current creates/reads/updates/deletes labels on an application relation do not define data CRUD. Do not invent row-level impact behavior |

Relations can use existing lifecycle/date support when time-bounded. These dates describe the relation's applicability, not source-system synchronization. The target model needs an explicit read model for inverse projections; adding reverse stored edges for convenience would recreate duplicate maintenance.

## 7. Ownership, source of truth and maintenance

| Information | Authoritative owner/source | Turbo EA maintainer | Who validates and consumes |
|---|---|---|---|
| Organization, positions, formal responsibilities | Organization design/HR and approved organizational instruments; Legal for delegated authority | Unit steward references approved source | Unit head validates; EA uses reorganization/ownership views |
| Capability map and scope | Business leadership with EA; approved agency/sector reference mappings | EA curator and assigned capability owner | Investment/strategy and architecture reviews |
| Capability maturity and targets | Evidence assessment accepted by capability owner | EA records dated level, evidence and target | Business leadership prioritizes gaps; no automatic count-based maturity |
| Process taxonomy, procedure, BPMN | Quality/process office and end-to-end process owner | Process steward | Service owners, EA and IT use impact and automation assessments |
| Service identity, commitment and volume | Public/internal catalogue owner; operations source for volumes | Service steward | Sponsors/beneficiaries and governance consume service-level/coverage analysis |
| Policies and reusable templates | Legal/document control/policy custodian | Reference steward, not copy editor of authoritative documents | Reviews query exact applicable source/revision |
| External providers/agreements/certifications | Procurement/contract and vendor assurance sources | Selective reference steward | Service owner/EA analyzes dependency; no local certification attestation |
| Roles/RACI | Governance/process owner; position register for post mapping | Process/EA steward | Independent review/approval accountability; not IAM provisioning |
| Apps and infrastructure | IT/application owners and operational systems | Referenced boundary only here | IT corroborates automation/support; EA assesses cross-domain effect |
| Data concepts and metadata | Data Office; OpenMetadata for technical metadata/stewardship | Referenced boundary only | EA connects architecture context without assuming Data Office authority |
| Work, projects, benefits and strategic actuals | Digital Work, PMO/project systems, Strategy/Finance | Link through existing workspaces | EA tracks architecture conditions/decisions, not project execution duplication |

### Stakeholder roles

All 18 current Business types have responsible and observer. BusinessCapability additionally has `domain_owner`, BusinessProcess has `processOwner`, and GovService has `service_owner` - **39 definitions** in this scope. Existing responsible permissions include edit, relations/documents/stakeholders management, archive and approval-status rights; observer is passive. Some owner roles also carry broad editing rights; processOwner has BPM approval. Exact current grants are retained in the export.

Proposed semantics: responsible = **record steward**, domain_owner = **capability business owner**, processOwner = **end-to-end process owner**, service_owner = **service owner**. For other maintained types, assign an accountable custodian through a documented owner responsibility; add a distinct owner stakeholder definition only if steward and owner need different accountability/rights. A business organizational owner relation is required even when the named user changes. Avoid assigning the EA analyst as business owner merely because they entered the record.

Changing the responsible definition is a proposed governance change, not just cosmetic terminology: current description says accountable for the card. Existing rights must not silently change with a renamed label. RBAC, stakeholder roles, business Role cards, HR Positions, document approval and ARB authority are five separate mechanisms. Preserve least privilege and independent approvals; owner metadata alone must not grant an approver the right to approve their own submission.

## 8. Illustrative Digital Transformation / EA example

**Fictional design example, not verified GFSA organization, authority, systems inventory or SLA.** Names are supplied for illustration; no records are created. Any adoption requires HR/organization design and the relevant authority to validate them.

| Element | Illustrative representation and connection |
|---|---|
| GFSA / Digital Transformation General Administration / EA Department | OrganizationalUnit hierarchy; EA Department's exact formal position follows approved chart |
| “Establish architecture standards and assess digital project alignment” | EA Department mandates attribute, with approved charter section link; related Policy is the architecture governance instrument if it has independent applicability |
| Architecture Governance | BusinessCapability, accountable to EA Department; decomposes into Architecture Assessment, Architecture Decision Management, and Architecture Compliance Follow-up if useful at chosen planning depth |
| Digital Project Architecture Assessment | Business Service, internal subtype; beneficiary = internal project sponsors; owned by EA Department; realizes Architecture Assessment capability |
| Perform Digital Project Architecture Assessment | BusinessProcess; trigger = complete proposal submitted; inputs = proposal/business case/design; output = assessment and recommendation; supported capability = Architecture Assessment |
| Architecture Management | Optional ProcessesGroup; assessment process membership is catalogue classification, not an executable parent workflow |
| Architecture Assessor / Architecture Approver | Optional Role cards for reusable responsibility; assessor prepares assessment, separate authorized body/role decides; approver membership/authority remains in governance/identity sources |
| Intake completeness check, evaluate alignment, consult IT/Data/Security, prepare recommendation | BPMN activities in the process; no compulsory Activity cards; execution tasks go to Digital Work if operationally assigned |
| Assessment Request Template | ModelTemplate referencing authoritative approved version; used by service/process |
| Turbo EA | Application boundary reference supporting architecture records/review; Digital Work and project platform references only for actual support relationships confirmed by owners |
| Improve digital investment decision quality | Illustrative Objective linked to Architecture Governance; no claim this is an approved GFSA strategic objective |
| Project assessment, target architecture diagram, alignment matrix and ADR | Existing review/documents/diagram/ADR records; program deliverable evidence references selected approved artifacts. No new deliverable or Product card per project |
| Turnaround and recommendation closure measures | Selected KPI references with source, definition and period; counts of documents/cards alone do not prove EA value |

An illustrative target of five business days may be recorded as slaDays=5/slaCalendar=businessDays only after GFSA agrees intake start, clock pauses, consultation responsibilities and acceptance authority. It is not a recommendation that five days is the correct GFSA commitment.

```mermaid
flowchart TB
  DT["Organizational Unit: Digital Transformation General Administration"] -->|contains| EA["Organizational Unit: EA Department"]
  EA -. "mandates + approved source" .-> AUTH["Policy / authoritative charter"]
  CAP["Capability: Architecture Governance"] -->|decomposes into| AC["Capability: Architecture Assessment"]
  CAP -. "accountable to" .-> EA
  AC -. "accountable to" .-> EA
  SVC["Business Service: Digital Project Architecture Assessment"] -->|supports| AC
  SVC -. "owned by" .-> EA
  SVC -->|delivered through| PROC["Business Process: Perform project architecture assessment"]
  PROC -->|realizes| AC
  PROC -. "owned by" .-> EA
  GROUP["Optional Process Group: Architecture Management"] -. "groups" .-> PROC
  AUTH -->|governs| PROC
  APP["Application boundary: Turbo EA"] -->|supports| PROC
  TMPL["ModelTemplate: assessment request form"] -->|used by| PROC
  PROC --> BPMN["BPMN: intake / assess / consult / recommend"]
  PROC -. "produces case evidence" .-> ART["Existing review, document, diagram and ADR workspaces"]
  OBJ["Objective boundary: improve investment decision quality"] -. "improves" .-> CAP
  BEN["Beneficiary boundary: internal project sponsors"] -. "receives" .-> SVC
```

Solid dependency arrows in this explanatory diagram do not replace the stored directions in section 6. Dotted edges show contextual/accountability/evidence relationships, not invented propagation. BPMN/evidence links are workspace traces, not proposed generic relation rows.

### Practical validation

| Question | Walk through the proposed model | Expected output / limit |
|---|---|---|
| Who is accountable for architecture assessment and under what authority? | Service/process/capability owner unit -> hierarchy; unit mandates -> controlled charter/Policy; user owner/RACI separate | Named accountable unit/owner and exact authority source; do not derive signing powers from a label |
| Does a new project duplicate an existing ability or service? | Proposal/review links to service/capability, then supported processes/applications | Reuse candidates and uncovered needs; detailed application functionality awaits Application review |
| What changes if the assessment policy changes? | Policy -> governed processes/services -> supported capability and review artifacts | Review candidate set with evidence; ownership/taxonomy does not cause blanket outage propagation |
| What changes if Turbo EA is replaced? | Application -> supporting processes/services -> capabilities through dependency paths | Affected business behavior/service and record stewardship; impact completeness still qualified by maintained relations |
| What changes if the EA Department reorganizes? | Owned-object query plus unit hierarchy and authority instruments | Accountability reassignment worklist. No automatic ownership inheritance or runtime-outage claim |
| Can we show capability maturity/automation gaps? | Dated capability assessment plus process automation and application coverage | Distinguish unassessed, manual-by-design, incomplete support and unmet target; no score from record count |
| Can we prepare maintained business architecture evidence? | Approved organization/capability/process/service/policy sources, templates and workflow artifacts | Reproducible source/revision-qualified evidence; formal DGA applicability still separately validated |

## 9. Configuration versus software implications

This is feasibility analysis, not an implementation plan or approval to modify anything.

| Proposal | Configuration feasible in principle | Software/compatibility constraint and actual source |
|---|---|---|
| Field help, controlled options, proposed optional fields, labels | Metamodel configuration; built-in protections apply | [`metamodel.py`](../../backend/app/api/v1/metamodel.py), built-in merge/help handling; no key renaming inferred |
| Canonical internal OrganizationalUnit | Relations and data mapping are configurable in principle | [`bpm.py::update_element`](../../backend/app/api/v1/bpm.py#L458), especially lines 542-564, validates Card.type == Organization; [`ProcessElementOrganization`](../../backend/app/models/process_element.py) and BPM reports require coordinated compatibility |
| Owner vs contributor relations | Several relation types may share an ordered pair | Existing NORA seed deliberately skips modeled pairs; [`nora_profile.py::apply_nora_profile`](../../backend/app/services/nora_profile.py#L8682). Do not rely on seed reapplication to create the new verbs |
| Exact-one owner, required coverage and RACI minima | Required/mandatory flags can describe intent | Cross-row, approval-time and inherited rules require validators/read models; [`relations.py::_require_cardinality_room`](../../backend/app/api/v1/relations.py#L550) differs between write paths and does not explicitly constrain n:1 |
| Group taxonomy versus process decomposition | Can preserve existing types/subtypes/hierarchy | [`ProcessMapReport.tsx`](../../frontend/src/features/reports/ProcessMapReport.tsx#L4) expects category/group/process/variant under BusinessProcess; separate group navigation/inheritance may require report changes |
| Organization filters and value stream analysis | Some reports are type-driven | [`CapabilityMapReport.tsx`](../../frontend/src/features/reports/CapabilityMapReport.tsx#L332) has Organization legacy fallback; [`bpm_reports.py`](../../backend/app/api/v1/bpm_reports.py#L514) value-stream matrix explicitly loads Organization and relProcessToOrg/relProcessToBizCtx |
| Unit type levels | Options can be extended | [`OrgChartReport.tsx`](../../frontend/src/features/reports/OrgChartReport.tsx#L62) reads unitType/subtype; clarify generalAdministration versus publicAdministration labels without assuming equal semantics |
| Capability hierarchy and catalogue | Existing hierarchical configuration | [`card_write_service.py::_check_hierarchy_depth`](../../backend/app/services/card_write_service.py#L651) allows 5 levels, 6 with Macro; `_sync_hierarchy_levels` maintains level attributes; [`capability_catalogue_service.py`](../../backend/app/services/capability_catalogue_service.py) retains catalogue identities |
| Maturity evidence and periodic assessment | Added metadata fields possible | [`ProcessAssessment`](../../backend/app/models/process_assessment.py), [`bpm_assessments.py`](../../backend/app/api/v1/bpm_assessments.py#L81) store periodic 0-100 scores. No assumed mapping/synchronization to maturity levels |
| Internal/external Business Service | Display labels, beneficiary options and curated saved filters | [`ServiceCatalogueReport.tsx`](../../frontend/src/features/reports/ServiceCatalogueReport.tsx) consumes GovService attributes; external exports/views need explicit scope to prevent reporting internal services as public offerings |
| Inverse and derived relationship display | Could be documented operationally first | Projected edges/group membership/derived parent fields need a consistent read model; two independent stored inverses are not an adequate substitute |
| Impact settings | Type-level propagation is configurable | [`impact_semantics.py`](../../backend/app/services/impact_semantics.py) has no row-level material-change semantics; excluding noSupport or varying criticality needs consumer checks |
| Program deliverables and evidence | Existing workspace can hold sources and approved artifacts | [`EaProgramDeliverable`](../../backend/app/models/nora_program.py) has evidence links and approval; do not duplicate into a new card type |
| Export and historical continuity | Workspace transfer carries configurable metamodel | [`workspace_io`](../../backend/app/services/workspace_io/) preserves stable references/module associations. Any future schema additions must follow its coverage rules; no schema addition proposed for approval now |

### 9.1 Separate GFSA framework profile: feasible, not currently configurable as a third profile

The current application is a single metamodel/landscape with a profile overlay, not parallel isolated framework inventories. [`FRAMEWORK_PROFILES`](../../backend/app/services/nora_profile.py#L358) only lists togaf/nora; [`FrameworkProfilePayload`](../../backend/app/api/v1/settings.py#L573) accepts those two; [`useFrameworkProfile.ts`](../../frontend/src/hooks/useFrameworkProfile.ts#L11) has the same union. The NORA startup hook upgrades stored profile versions, and apply pass 8 hides listed non-NORA types again. An administrative one-time unhide is not a durable framework strategy.

Three future options:

| Option | Benefit | Limitation / recommendation |
|---|---|---|
| Tailor live NORA configuration under current mechanism | Lowest initial change effort | NORA reapplication/visibility and built-in guards remain; document overlays and upgrade behavior. Suitable interim configuration policy only after authorization |
| GFSA profile as a versioned agency overlay over a pinned/verified NORA baseline | Durable separation between reference mapping and GFSA operating choices; one canonical inventory | **Recommended direction for feasibility**, requires code for profile registration/validation/UI/startup dispatch, overlay precedence/versioning, conflict reporting, tests and safe switching. No second copy of each card |
| Clone/fork the entire NORA seed into a GFSA copy | Superficially independent | Not recommended: duplicate definitions, security/feature drift and difficult framework updates |

A future overlay should distinguish source baseline version, agency override version, admin customizations and migration state; add missing objects idempotently; never re-hide approved GFSA concepts unintentionally; preserve stable keys and NORA export mappings; surface incompatible upgrades for review. It must be tested against saved reports, BPMN, role registries, exports, impact, governance and fresh/existing installs. A `gfsa` string written into settings alone is not implementation. Scope/profile design remains pending cross-domain consolidation; no profile is selected or changed here.

## 10. Recommendations requiring approval

The [Decision Register](08-Decision-Register.md) is authoritative for status. All BA items are **Pending**. Essential means necessary for a useful coherent proposal, not permission to implement.

1. **Essential:** canonical internal OrganizationalUnit, explicit accountable unit/owner versus contributors, and no parallel manually maintained org chart.
2. **Essential:** stable capability hierarchy; evidence-qualified maturity; clear process/service/capability boundaries; no forced automation equivalence.
3. **Essential:** reuse GovService for internal and external business services with scoped reporting; retain key compatibility.
4. **Recommended:** one process taxonomy grouping and one executable process hierarchy; detailed activities in BPMN; controlled policy/template references.
5. **Recommended:** canonical single relation per meaning, inverse projections and explicit impact semantics; compatibility work is a prerequisite to future adoption.
6. **Optional/deferred:** Mandate restoration, Activity/Position/Role/Product catalogues beyond demonstrated use; BusinessContext and experience legacy consolidation require record/domain decisions.
7. **Recommended feasibility direction:** a versioned GFSA overlay over a verified NORA baseline, considered after all domain designs, not a cloned seed or a profile switch now.

Approval questions are consolidated as BA-01 through BA-14 in the register. Business Architecture approval would authorize the design only; software/database/configuration/deployment work remains unapproved. Stop here for discussion; Application Architecture has not been reviewed or opened.

## Appendix A. Complete existing Business type review and field disposition

Generated from the accepted export; current definitions and subtypes are reproduced as configuration evidence, not endorsed terminology. Fields not carried into section 5 remain stored legacy/reference information. Per-type existing stakeholder roles and dependent reports/views are included; Appendix B supplies every touching relation, cardinality and propagation value.

### A.1 Organization (`Organization`)

**Current:** hidden; 5 fields; hierarchy enabled; 28 active baseline records (includes demo/QA). **Configured definition:** Organizational units, regions, legal entities, teams, and customers.

**Current subtypes:** `businessUnit` (Business Unit); `region` (Region); `legalEntity` (Legal Entity); `team` (Team); `customer` (Customer); `sector` (Sector); `generalDepartment` (General Department); `department` (Department); `sectionUnit` (Section / Unit).

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `headCount` / Head Count | number | No | Externally maintained: HR workforce aggregate; omit from routine EA authoring unless a named decision needs a dated source. |
| `location` / Location | text | No | Consolidate architecture-significant scope into OrganizationalUnit.geographicLocation after record review. |
| `hierarchyLevel` / Hierarchy Level | number | No | Derived depth; retain history, no manual maintenance. |
| `orgUnitType` / Administrative Type | single_select; ministry, authority, agency, sector, publicAdministration, department | No | Consolidate: classify legal-entity kind versus internal level before mapping to unitType; do not copy ambiguous values blindly. |
| `mandates` / Mandates | text | No | Consolidate verified duties into OrganizationalUnit.mandates with approved source evidence. |

**Existing feature/report dependencies:** built_in_report: BeneficiaryLandscape (/reports/beneficiary-landscape); built_in_report: CapabilityMapReport (/reports/capability-map); built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); built_in_report: OrgChartReport (/reports/org-chart); built_in_report: StrategicHouseReport (/reports/strategic-house); built_in_report: StrategicHouseSpecReport (/reports/strategic-house-nora); built_in_report: StrategyCascadeReport (/reports/strategy-cascade); saved_report: Application Portfolio by Organization [portfolio, public]; viewpoint: APP_ORG_LAND — Applications Viewpoint by Organizational Unit; viewpoint: APP_ORG_MTX — Application/Organizational Unit; viewpoint: BIZ_CAP_ORG_MTX — Business Capabilities/Organizational Units; viewpoint: BIZ_INTERACTION_DIAG — Interaction Model for the Entity / Organizational Unit; viewpoint: BIZ_MANDATE_POS_MTX — Mandates/Positions; viewpoint: BIZ_ORG_STRUCTURE — Organizational Structure; viewpoint: BIZ_ORG_SVC_MTX — Organizational Units/Services.

**Relationship/impact exposure:** 10 touching type definitions; 9 none, 1 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.2 Business Context (`BusinessContext`)

**Current:** hidden; 5 fields; hierarchy enabled; 18 active baseline records (includes demo/QA). **Configured definition:** Business processes, value streams, customer journeys, and products.

**Current subtypes:** `process` (Process); `valueStream` (Value Stream); `customerJourney` (Customer Journey); `businessProduct` (Business Product); `esgCapability` (ESG Capability).

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `maturity` / Maturity | single_select; initial, defined, managed, optimized | No | Defer legacy authoring; preserve for classification (section 3). |
| `hierarchyLevel` / Hierarchy Level | number | No | Defer legacy authoring; preserve for classification (section 3). |
| `productType` / Product Type | single_select; physicalProduct, technicalProduct, document | No | Defer legacy authoring; preserve for classification (section 3). |
| `productOwner` / Product Owner | text | No | Defer legacy authoring; preserve for classification (section 3). |
| `productBeneficiary` / Targeted Beneficiary | text | No | Defer legacy authoring; preserve for classification (section 3). |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business).

**Relationship/impact exposure:** 5 touching type definitions; 5 none. Every key and current/proposed treatment appears in Appendix B.

### A.3 Beneficiary Persona (`BeneficiaryPersona`)

**Current:** hidden; 1 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** Archetypical beneficiary profiles with demographics, needs, and behaviors.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `age` / Age Group | text | No | Defer legacy authoring; preserve for classification (section 3). |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); viewpoint: BEN_BENEF_PERSONA_MTX — Beneficiaries/Beneficiary Personas; viewpoint: BEN_PERSONA_CARD — Beneficiary Persona Card; viewpoint: BEN_PERSONA_JOURNEY_MTX — Beneficiary Personas/Beneficiary Journeys; viewpoint: BEN_SVC_PERSONA_MTX — Services/Beneficiary Personas.

**Relationship/impact exposure:** 3 touching type definitions; 3 none. Every key and current/proposed treatment appears in Appendix B.

### A.4 Journey (`Journey`)

**Current:** hidden; 5 fields; hierarchy enabled; 5 active baseline records (includes demo/QA). **Configured definition:** Customer journeys, user experience flows, and service delivery pathways.

**Current subtypes:** `customerJourney` (Customer Journey); `userExperienceFlow` (User Experience Flow); `serviceDeliveryPath` (Service Delivery Path).

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `stages` / Journey Stages | text | No | Defer legacy authoring; preserve for classification (section 3). |
| `touchpoints` / Touchpoints | text | No | Defer legacy authoring; preserve for classification (section 3). |
| `satisfaction` / Satisfaction Level | single_select; veryLow, low, medium, high, veryHigh | No | Defer legacy authoring; preserve for classification (section 3). |
| `painAreasDescription` / Pain Areas Description | text | No | Defer legacy authoring; preserve for classification (section 3). |
| `hierarchyLevel` / Hierarchy Level | number | No | Defer legacy authoring; preserve for classification (section 3). |

**Existing feature/report dependencies:** built_in_report: ExperienceHeatmap (/reports/experience-heatmap); built_in_report: JourneyMap (/reports/journey-map); built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); built_in_report: PersonaBeneficiaryMapping (/reports/persona-beneficiary-mapping).

**Relationship/impact exposure:** 4 touching type definitions; 3 none, 1 source_to_target. Every key and current/proposed treatment appears in Appendix B.

### A.5 Mandate (`Mandate`)

**Current:** hidden; 0 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** Organizational mandates and authority delegations.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

No custom fields. Shared identity, lifecycle, source and stakeholder data still apply. Proposed Mandate alternative is in section 5.4.

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); viewpoint: BIZ_MANDATE_POS_MTX — Mandates/Positions.

**Relationship/impact exposure:** 2 touching type definitions; 1 none, 1 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.6 Journey Improvement (`JourneyImprovement`)

**Current:** hidden; 1 fields; hierarchy enabled; 0 active baseline records (includes demo/QA). **Configured definition:** Improvements and enhancements to beneficiary journeys.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `hierarchyLevel` / Hierarchy Level | number | No | Defer legacy authoring; preserve for classification (section 3). |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); viewpoint: BEN_JOURNEY_IMPROVE_LIST — List of Improvements to Beneficiary Journeys; viewpoint: BEN_JOURNEY_PRIORITY_MTX — Beneficiary Journeys / Experience Improvement Priorities.

**Relationship/impact exposure:** 1 touching type definitions; 1 none. Every key and current/proposed treatment appears in Appendix B.

### A.7 Business Capability (`BusinessCapability`)

**Current:** visible; 9 fields; hierarchy enabled; 90 active baseline records (includes demo/QA). **Configured definition:** Stable decomposition of what the business does, independent of how it is done.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality), `domain_owner` (Domain Owner; quality-counting). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `capabilityLevel` / Capability Level | single_select; Macro, L1, L2, L3, L4, L5 | No | Retain; target definition/source/applicability in section 5. |
| `isCoreCapability` / Core Capability | boolean | No | Consolidate/retire routine authoring: document whether core means capabilityType or strategicImportance; no automatic equivalence or value deletion. |
| `hierarchyLevel` / Hierarchy Level | number | No | Derived depth; retain history, no manual maintenance. |
| `strategicImportance` / Strategic Importance | single_select; low, medium, high, critical | No | Retain; target definition/source/applicability in section 5. |
| `maturity` / Capability Maturity | single_select; initial, managed, defined, measured, optimized | No | Retain; target definition/source/applicability in section 5. |
| `brmCode` / BRM Code | text | No | Retain; target definition/source/applicability in section 5. |
| `brmLevel` / BRM Level | single_select; businessArea, lineOfBusiness, businessFunction, subBusinessFunction | No | Retain; target definition/source/applicability in section 5. |
| `neaAlignment` / NEA Alignment | text | No | Externally maintained/Defer: replace unstructured claim with verified BRM/reference-model mapping and evidence; keep history. |
| `capabilityType` / Capability Type | single_select; strategic, operational, supporting | No | Retain; target definition/source/applicability in section 5. |

**Existing feature/report dependencies:** built_in_report: CapabilityMapReport (/reports/capability-map); built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); built_in_report: MatrixReport (/reports/matrix); built_in_report: ReferenceModelsReport (/reports/reference-models); built_in_report: SavedReportsPage (/reports/saved); built_in_report: TransformationRoadmap (/reports/transformation-roadmap); built_in_report: ValueChainReport (/reports/value-chain); calculated_field: Capability Coverage; saved_report: Capabilities/Organizational Units Matrix [matrix, private]; saved_report: Data Entity/Business Capability Matrix [matrix, private]; viewpoint: BIZ_CAP_ORG_MTX — Business Capabilities/Organizational Units; viewpoint: BIZ_VALUE_CHAIN — Business Value Chain; viewpoint: DAT_ENTITY_CAP_MTX — Data Entity/Business Capability.

**Relationship/impact exposure:** 14 touching type definitions; 6 none, 3 source_to_target, 5 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.8 Processes Group (`ProcessesGroup`)

**Current:** visible; 2 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** Logical set of interrelated business processes serving one or more specific business capabilities.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `groupType` / Type | single_select; core, administrative, supporting | No | Retain; target definition/source/applicability in section 5. |
| `code` / Code | text | No | Retain; target definition/source/applicability in section 5. |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business).

**Relationship/impact exposure:** 5 touching type definitions; 5 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.9 Business Process (`BusinessProcess`)

**Current:** visible; 16 fields; hierarchy enabled; 43 active baseline records (includes demo/QA). **Configured definition:** Business processes with BPMN 2.0 flow modeling, lifecycle, and maturity tracking.

**Current subtypes:** `category` (Process Category); `group` (Process Group); `process` (Process); `variant` (Process Variant).

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `processOwner` (Process Owner; quality-counting), `observer` (Observer; quality-counting). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `processType` / Process Type | single_select; core, support, management | Yes | Retain; target definition/source/applicability in section 5. |
| `maturity` / Maturity (CMMI) | single_select; initial, managed, defined, measured, optimized | No | Retain; target definition/source/applicability in section 5. |
| `automationLevel` / Automation Level | single_select; manual, partiallyAutomated, fullyAutomated | No | Retain; target definition/source/applicability in section 5. |
| `riskLevel` / Risk Level | single_select; low, medium, high, critical | No | Externally maintained/Defer manual duplicate risk rating; architecture risk records/source assessment are authoritative, no automatic aggregate inferred. |
| `hierarchyLevel` / Hierarchy Level | number | No | Derived depth; retain history, no manual maintenance. |
| `frequency` / Execution Frequency | single_select; adHoc, daily, weekly, monthly, quarterly, yearly, continuous | No | Retain; target definition/source/applicability in section 5. |
| `documentationUrl` / Process Documentation URL | url | No | Retain; target definition/source/applicability in section 5. |
| `regulatoryRelevance` / Regulatory Relevance | boolean | No | Retain; target definition/source/applicability in section 5. |
| `processClassification` / Process Classification | single_select; main, sub | No | Modify to hierarchy projection; preserve and reconcile legacy authored value first. |
| `triggerEvent` / Trigger Event | text | No | Retain; target definition/source/applicability in section 5. |
| `businessRules` / Business Rules | text | No | Retain; target definition/source/applicability in section 5. |
| `durationDays` / Duration (days) | number | No | Retain; target definition/source/applicability in section 5. |
| `processInputs` / Process Inputs | text | No | Retain; target definition/source/applicability in section 5. |
| `processOutputs` / Process Outputs | text | No | Retain; target definition/source/applicability in section 5. |
| `beneficiaryType` / Beneficiary Type | multiple_select; government, privateSector, individual, internal | No | Retain; target definition/source/applicability in section 5. |
| `participatingEntities` / Participating Entities | text | No | Consolidate into R08 participant relations or source references; no parallel free-text unit list. |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); built_in_report: ProcessMapReport (/reports/process-map); saved_report: Application/Business Process Matrix [matrix, private]; saved_report: Business Processes Catalog [inventory, private]; saved_report: Services/Business Processes Matrix [matrix, private]; viewpoint: APP_PROC_MTX — Application/Business Process; viewpoint: BIZ_PROC_DIAG — Business Process Diagram; viewpoint: BIZ_PROC_LIST — Business Processes Catalog; viewpoint: BIZ_SVC_PROC_MTX — Services/Business Processes; viewpoint: BIZ_VALUE_CHAIN — Business Value Chain.

**Relationship/impact exposure:** 23 touching type definitions; 1 source_to_target, 6 target_to_source, 4 none, 12 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.10 Activity (`Activity`)

**Current:** visible; 5 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** Details the mechanism for executing a specific business process.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `timeline` / Agreed Timeline | text | No | Defer card authoring; BPMN/procedure is primary (sections 4.3/5.4). |
| `activityInputs` / Activity Inputs | text | No | Defer card authoring; BPMN/procedure is primary (sections 4.3/5.4). |
| `activityDeliverables` / Activity Deliverables | text | No | Defer card authoring; BPMN/procedure is primary (sections 4.3/5.4). |
| `automationLevel` / Automation Level | single_select; fullyAutomated, partiallyAutomated, manual | No | Defer card authoring; BPMN/procedure is primary (sections 4.3/5.4). |
| `code` / Code | text | No | Defer card authoring; BPMN/procedure is primary (sections 4.3/5.4). |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business).

**Relationship/impact exposure:** 5 touching type definitions; 5 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.11 Organizational Unit (`OrganizationalUnit`)

**Current:** visible; 5 fields; hierarchy enabled; 0 active baseline records (includes demo/QA). **Configured definition:** Part of the entity's organizational structure with specific mandates; may consist of sub-organizational units.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `unitType` / Type | single_select; ministry, authority, agency, sector, publicAdministration, department | No | Retain; target definition/source/applicability in section 5. |
| `organizationalDependency` / Organizational Dependency | text | No | Modify to hierarchy projection; preserve and reconcile legacy authored value first. |
| `mandates` / Mandates | text | No | Retain; target definition/source/applicability in section 5. |
| `geographicLocation` / Geographic Location | text | No | Retain; target definition/source/applicability in section 5. |
| `hierarchyLevel` / Hierarchy Level | number | No | Derived depth; retain history, no manual maintenance. |

**Existing feature/report dependencies:** built_in_report: CapabilityMapReport (/reports/capability-map); built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); built_in_report: OrgChartReport (/reports/org-chart); built_in_report: StrategicHouseReport (/reports/strategic-house); built_in_report: StrategicHouseSpecReport (/reports/strategic-house-nora); built_in_report: StrategyCascadeReport (/reports/strategy-cascade); built_in_report: ViewLibraryPage (/view-library); saved_report: Application/Organizational Unit Matrix [matrix, private]; saved_report: Capabilities/Organizational Units Matrix [matrix, private]; saved_report: Mandates/Positions Matrix [matrix, private]; saved_report: Organization/Services Matrix [matrix, private]; saved_report: Organizational Structure - Hierarchy [org-chart, private].

**Relationship/impact exposure:** 28 touching type definitions; 28 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.12 Position (`Position`)

**Current:** visible; 3 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** Organizational roles, positions, and job titles.

**Current subtypes:** `executive` (Executive); `manager` (Manager); `specialist` (Specialist).

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `positionTasks` / Tasks | text | No | External HR reference; remit only where needed, no routine grade/qualification copy. |
| `positionQualifications` / Qualifications | text | No | External HR reference; remit only where needed, no routine grade/qualification copy. |
| `jobGrade` / Job Grade | text | No | External HR reference; remit only where needed, no routine grade/qualification copy. |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); saved_report: Mandates/Positions Matrix [matrix, private]; viewpoint: BIZ_MANDATE_POS_MTX — Mandates/Positions.

**Relationship/impact exposure:** 5 touching type definitions; 2 none, 3 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.13 Role (`Role`)

**Current:** visible; 1 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** Behavior a specific position embodies when contributing to a process or service; a position can hold several roles.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `roleType` / Role Type | single_select; core, supporting | No | Retain; target definition/source/applicability in section 5. |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business).

**Relationship/impact exposure:** 5 touching type definitions; 5 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.14 Policy (`Policy`)

**Current:** visible; 8 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** Business policies, regulations, and governance rules.

**Current subtypes:** `businessPolicy` (Business Policy); `regulation` (Regulation).

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `policyCode` / Code | text | No | Retain; target definition/source/applicability in section 5. |
| `policyType` / Policy Type | single_select; internal, external | No | Retain; target definition/source/applicability in section 5. |
| `policyStatus` / Status | single_select; active, suspended, cancelled | No | Retain; target definition/source/applicability in section 5. |
| `activationDate` / Effective Date | date | No | Retain; target definition/source/applicability in section 5. |
| `policyLink` / Policy Link | url | No | Retain; target definition/source/applicability in section 5. |
| `policyScope` / Policy Scope | text | No | Retain; target definition/source/applicability in section 5. |
| `policyClauses` / Policy Clauses | text | No | Retain; target definition/source/applicability in section 5. |
| `policyOwner` / Owner | text | No | Consolidate into R10 owner-unit relation and named custodian stakeholder; keep historical text. |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); saved_report: Policy Catalog - NORA [inventory, private]; viewpoint: BIZ_POLICY_LIST — Policy Catalog.

**Relationship/impact exposure:** 6 touching type definitions; 6 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.15 Service Provider (`ServiceProvider`)

**Current:** visible; 7 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** External entity or individual participating in the execution of the entity's business or services under a joint agreement.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `contractualRelationship` / Type of Contractual Relationship | single_select; externalPartner, authorizedProvider, serviceProvider, techProvider, securityProvider | No | Consolidate per-agreement participation into R23/R24/source agreement; a party can hold different roles in different agreements. |
| `servicesProvided` / Services Provided | text | No | Consolidate into R23 and source scope document; no second manual service-name list. |
| `providerStatus` / Service Provider Status | single_select; active, inactive | No | Retain; target definition/source/applicability in section 5. |
| `complianceCertifications` / Compliance and Certifications | text | No | Externally maintained by Procurement/vendor assurance; authoritative certificate/status references, no self-attested EA compliance. |
| `fieldOfActivity` / Field of Activity | text | No | Modify to controlled specialization list (section 5.3), source supplier register. |
| `relationshipStatus` / Relationship Status | text | No | Externally maintained source relationship summary/evidence; no uncontrolled status alongside providerStatus. |
| `geographicLocation` / Geographic Location | text | No | Retain; target definition/source/applicability in section 5. |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business).

**Relationship/impact exposure:** 18 touching type definitions; 18 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.16 Government Service (`GovService`)

**Current:** visible; 22 fields; hierarchy enabled; 0 active baseline records (includes demo/QA). **Configured definition:** Government services delivered to beneficiaries and other stakeholders.

**Current subtypes:** `publicService` (Public Service); `businessService` (Business Service).

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality), `service_owner` (Service Owner; quality-counting). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `serviceCode` / Service Code | text | No | Retain; target definition/source/applicability in section 5. |
| `serviceStatus` / Service Status | single_select; active, inactive | No | Modify: source catalogue availability active/inactive, retained as source snapshot distinct from archive; do not infer it from lifecycle without agreed mapping. |
| `hierarchyLevel` / Hierarchy Level | number | No | Derived depth; retain history, no manual maintenance. |
| `serviceClassification` / Service Classification | single_select; main, sub | No | Modify to hierarchy projection; preserve and reconcile legacy authored value first. |
| `serviceType` / Service Type | single_select; administrative, core, supporting | No | Retain; target definition/source/applicability in section 5. |
| `automationLevel` / Automation Level | single_select; fullyAutomated, partiallyAutomated, manual | No | Retain; target definition/source/applicability in section 5. |
| `geoCoverage` / Geographic Coverage | text | No | Retain; target definition/source/applicability in section 5. |
| `serviceRequirements` / Service Requirements | text | No | Retain; target definition/source/applicability in section 5. |
| `serviceInputs` / Service Inputs | text | No | Retain; target definition/source/applicability in section 5. |
| `serviceOutputs` / Service Outputs | text | No | Retain; target definition/source/applicability in section 5. |
| `participatingEntities` / Participating Entities | text | No | Consolidate into owner/provider/process participation trace; preserve external-party cases for classification, not free-text duplicate master data. |
| `executionSteps` / Execution Steps | text | No | Retain; target definition/source/applicability in section 5. |
| `serviceFee` / Service Fee | cost | No | Retain; target definition/source/applicability in section 5. |
| `bxrmCode` / BXRM Code | text | No | Retain; target definition/source/applicability in section 5. |
| `beneficiaryType` / Beneficiary Type | multiple_select; citizen, resident, business, government, visitor | No | Retain; target definition/source/applicability in section 5. |
| `deliveryChannel` / Delivery Channels | multiple_select; portal, mobileApp, serviceCenter, callCenter, kiosk | No | Retain; target definition/source/applicability in section 5. |
| `serviceMaturity` / Service Maturity | single_select; informational, interactive, transactional, proactive | No | Retain; target definition/source/applicability in section 5. |
| `feeModel` / Fee Model | single_select; free, paid | No | Retain; target definition/source/applicability in section 5. |
| `slaDays` / SLA (days) | number | No | Retain; target definition/source/applicability in section 5. |
| `monthlyTransactions` / Monthly Transactions | number | No | Externally maintained optional period-qualified snapshot; volumePeriod and source evidence required if retained. |
| `sharedServiceConsumer` / Uses National Shared Services | boolean | No | Retain; target definition/source/applicability in section 5. |
| `serviceNotes` / Notes | multiline_text | No | Retain; target definition/source/applicability in section 5. |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); built_in_report: ReferenceModelsReport (/reports/reference-models); built_in_report: ServiceCatalogueReport (/reports/service-catalogue); built_in_report: ServiceTouchpointTraceability (/reports/service-touchpoints); built_in_report: ServiceTraceabilityReport (/reports/service-traceability); saved_report: Organization/Services Matrix [matrix, private]; saved_report: Service Catalog - NORA Standard [inventory, private]; saved_report: Services/Applications Matrix [matrix, private]; saved_report: Services/Beneficiary Journeys Matrix [matrix, private]; saved_report: Services/Beneficiary Personas Matrix [matrix, private]; saved_report: Services/Business Processes Matrix [matrix, private]; saved_report: Services/Models Matrix [matrix, private]; viewpoint: APP_SVC_MTX — Application/Business Service; viewpoint: BEN_SVC_JOURNEY_MTX — Services/Beneficiary Journeys; viewpoint: BEN_SVC_PERSONA_MTX — Services/Beneficiary Personas; viewpoint: BIZ_ORG_SVC_MTX — Organizational Units/Services; viewpoint: BIZ_SVC_APP_MTX — Services/Applications; viewpoint: BIZ_SVC_LIST — Service catalog; viewpoint: BIZ_SVC_PROC_MTX — Services/Business Processes; viewpoint: BIZ_SVC_TEMPLATE_MTX — Services/Models; viewpoint: BIZ_VALUE_CHAIN — Business Value Chain.

**Relationship/impact exposure:** 17 touching type definitions; 4 none, 2 target_to_source, 11 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.17 Product (`Product`)

**Current:** visible; 4 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** Final deliverable resulting from successfully executing an activity or providing a service; may be a tangible or digital commodity.

**Current subtypes:** none.

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `productType` / Product Type | single_select; physical, technical, document | No | Retain; target definition/source/applicability in section 5. |
| `productOwner` / Product Owner | text | No | Consolidate into R29 and accountable stakeholder; no free-text person/unit as owner master. |
| `beneficiary` / Beneficiary | text | No | Consolidate into X16 beneficiary reference/segment; defer exact Experience contract. |
| `code` / Code | text | No | Retain; target definition/source/applicability in section 5. |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business).

**Relationship/impact exposure:** 5 touching type definitions; 5 unassessed. Every key and current/proposed treatment appears in Appendix B.

### A.18 Model/Template (`ModelTemplate`)

**Current:** visible; 3 fields; hierarchy disabled; 0 active baseline records (includes demo/QA). **Configured definition:** Business process models, templates, and reference implementations.

**Current subtypes:** `processModel` (Process Model); `template` (Template).

**Current stakeholder roles:** `responsible` (Responsible; quality-counting), `observer` (Observer; passive/non-quality). Proposed ownership/source/use and priority are in section 3; role semantics and permission caveats in section 7.

| Existing key / label | Type; allowed values | Current required | Proposed disposition |
|---|---|---|---|
| `code` / Code | text | No | Retain approved template code; common source ID is reconciled, not independently duplicated. |
| `modelType` / Model / Template Type | single_select; serviceRequestForm, dataCollectionForm, guideTemplate, policyTemplate, other | No | Retain; target definition/source/applicability in section 5. |
| `modelLink` / Link | url | No | Retain; target definition/source/applicability in section 5. |

**Existing feature/report dependencies:** built_in_report: LayerSummaryReport (/layers/business-summary); built_in_report: LayerSwimlaneOverview (/layers/business); saved_report: Model/Template Catalog [inventory, private]; saved_report: Services/Models Matrix [matrix, private]; viewpoint: BIZ_SVC_TEMPLATE_MTX — Services/Models; viewpoint: BIZ_TEMPLATE_LIST — Model/Template Catalog.

**Relationship/impact exposure:** 4 touching type definitions; 1 none, 3 unassessed. Every key and current/proposed treatment appears in Appendix B.

## Appendix B. Every existing Business-touching relationship

This is a complete 120-definition inventory for the accepted baseline, not 120 proposed active Business relationships. Current end flags are optional throughout the baseline; section 6 proposes scoped minima. Current cardinality codes are reproduced verbatim and are not interpreted as proven API constraints. Current impact `?` means unassessed, not none. Existing relation-attribute options remain in the export; prospective authored attributes are in section 6.5.

For Deferred rows the target direction, cardinality, labels and propagation stay as stored for continuity, with no new use mandated. Such a row has no newly approved target semantics. Cross-domain decisions remain reserved.

| Current key | Current source -> target | Current meaning / reverse | Stored cardinality / impact | Proposed disposition and contract |
|---|---|---|---|---|
| `relObjectiveToBC` | Objective -> BusinessCapability | improves / is improved by | n:m / none | Retain boundary; X05 |
| `relInitiativeToBC` | Initiative -> BusinessCapability | improves / is improved by | n:m / none; attrs transitionRole | Defer Transformation/Technology design; preserve current contract. |
| `relOrgToObjective` | Organization -> Objective | owns / is owned by | n:m / none | Consolidate after identity and accountable-versus-contributor check; X07 |
| `relOrgToInitiative` | Organization -> Initiative | owns / is owned by | n:m / none; attrs transitionRole | Consolidate after identity/role check; X07 |
| `relOrgToBizCtx` | Organization -> BusinessContext | owns / is owned by | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relOrgToApp` | Organization -> Application | uses / is used by | n:m / none; attrs usageType | Classify usageType owner/user/stakeholder; only owner maps to X04, remaining semantics await Application review; X04 |
| `relOrgToITC` | Organization -> ITComponent | owns / is owned by | n:m / none | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relAppToBC` | Application -> BusinessCapability | supports / is supported by | n:m / S>T; attrs supportType | Retain boundary; X03 |
| `relAppToBizCtx` | Application -> BusinessContext | supports / is supported by | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relDataProductToBC` | DataProduct -> BusinessCapability | supports / is supported by | n:m / S>T | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relBizCtxToBC` | BusinessContext -> BusinessCapability | is associated with / is associated with | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relProcessToBC` | BusinessProcess -> BusinessCapability | supports / is supported by | n:m / S>T; attrs supportType | Retain/Modify; R12 |
| `relProcessToApp` | BusinessProcess -> Application | is supported by / supports | n:m / T>S; attrs usageType | Retain boundary canonical support; X01 |
| `relProcessToDataObj` | BusinessProcess -> DataObject | uses / is used by | n:m / T>S; attrs crudCreate, crudRead, crudUpdate, crudDelete | Retain boundary; X09 |
| `relProcessToITC` | BusinessProcess -> ITComponent | uses / is used by | n:m / T>S | Defer Transformation/Technology design; preserve current contract. |
| `relProcessDependency` | BusinessProcess -> BusinessProcess | depends on / is depended on by | n:m / T>S | Retain; R17 |
| `relProcessToOrg` | BusinessProcess -> Organization | is owned by / owns | n:m / none | Consolidate owner after unit identity mapping; R07 |
| `relProcessToInitiative` | BusinessProcess -> Initiative | is affected by / affects | n:m / none; attrs transitionRole | Defer Transformation/Technology design; preserve current contract. |
| `relProcessToObjective` | BusinessProcess -> Objective | supports / is supported by | n:m / none | Retain/derive only where valid; X06 |
| `relProcessToBizCtx` | BusinessProcess -> BusinessContext | realizes / is realized by | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relProcessSuccessor` | BusinessProcess -> BusinessProcess | succeeds / is succeeded by | n:m / ? | Defer replacement/lineage convergence; R-D5 |
| `relProcessCalls` | BusinessProcess -> BusinessProcess | calls / is called by | n:m / T>S | Retain; R18 |
| `relOrgToGovService` | Organization -> GovService | provides / is provided by | n:m / none | Consolidate only verified ownership; provides is not automatically owns; R09 |
| `relGovServiceToTemplate` | GovService -> ModelTemplate | implements / is implemented by | n:m / none | Modify; R26 |
| `relGovServiceToProcess` | GovService -> BusinessProcess | executes via / executes | n:m / T>S | Retain; R14 |
| `relGovServiceToApp` | GovService -> Application | supported by / supports | n:m / T>S | Retain boundary; X02 |
| `relPersonaToOrg` | Persona -> Organization | belongs to / has | n:m / none | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relGovServiceToPersona` | GovService -> BeneficiaryPersona | serves / is served by | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relGovServiceToJourney` | GovService -> BeneficiaryJourney | part of journey / includes service | n:m / none | Defer inverse consolidation to Experience; X12b |
| `relJourneyToCapability` | Journey -> BusinessCapability | maps to / is mapped by | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relBeneficiaryToPersona` | Beneficiary -> BeneficiaryPersona | has personas / personas of | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relJourneyToContext` | Journey -> BusinessContext | manifests through / manifests | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relJourneyToPersona` | Journey -> Persona | targets / experiences | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relPersonaToJourney` | BeneficiaryPersona -> BeneficiaryJourney | experiences / experienced by | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relOrgToPosition` | Organization -> Position | defines / defined by | n:m / none | Consolidate inverse only after unit/position validation; R-D1 |
| `relPersonaToCapability` | Persona -> BusinessCapability | supports / is supported by | n:m / none | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relAppToJourney` | Application -> Journey | supports / is supported by | n:m / S>T | Defer legacy classification/Experience review; preserve current contract. |
| `relJourneyToImprovement` | BeneficiaryJourney -> JourneyImprovement | has improvement / improves | n:m / none | Defer legacy classification/Experience review; preserve current contract. |
| `relDataObjectToCapability` | DataObject -> BusinessCapability | supports / supported by data | n:m / none | Retain contextual boundary, not data ownership; X15 |
| `relPositionToMandate` | Position -> Mandate | holds mandate / held by | n:m / none | Defer post-held delegation; not automatically unit allocation; R-M1 |
| `relOrgToMandate` | Organization -> Mandate | operates under / governs | n:m / ? | Defer Mandate restoration and unit remap; R-M1 |
| `relGovServiceToBC` | GovService -> BusinessCapability | supports / is supported by | n:m / ? | Retain/Modify impact; R13 |
| `relGovServiceToDO` | GovService -> DataObject | uses / is used by | n:m / ? | Retain/assess boundary impact; X10 |
| `relKPIToGovService` | KPI -> GovService | measures / is measured by | n:m / ? | Retain boundary; X08 |
| `relPersonaToGovService` | Persona -> GovService | uses / is used by | n:m / ? | Defer final Experience contract; retain current direction; X12a |
| `relJourneyToGovService` | BeneficiaryJourney -> GovService | covers / is covered by | n:m / ? | Defer final Experience contract; retain current direction; X12b |
| `relPolicyToBC` | Policy -> BusinessCapability | governs / is governed by | n:m / ? | Retain/Modify impact; R21 |
| `relPolicyToGovService` | Policy -> GovService | governs / is governed by | n:m / ? | Retain/Modify impact; R20 |
| `relPolicyToProcess` | Policy -> BusinessProcess | governs / is governed by | n:m / ? | Retain/Modify impact; R19 |
| `relKPIToBusinessProcess` | KPI -> BusinessProcess | measures / is measured by | n:m / ? | Retain boundary; X08 |
| `relKPIToOrgUnit` | KPI -> OrganizationalUnit | belongs to / owns | n:1 / ? | Retain boundary; X07 |
| `relOrgUnitToOrgUnit` | OrganizationalUnit -> OrganizationalUnit | interacts with / interacts with | n:m / ? | Retain/clarify cooperation; R30 |
| `relOrgUnitExecutesProject` | OrganizationalUnit -> Project | executes / is executed by | n:m / ? | Retain execution, separate from ownership; X13 |
| `relModelTemplateToActivity` | ModelTemplate -> Activity | is input or output of / uses | n:m / ? | Defer; input versus output must be clarified before inverse mapping; R-D4 |
| `relNoraServerOrganizationalUnit` | Server -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraPhysicalHostOrganizationalUnit` | PhysicalHost -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraNetworkDeviceOrganizationalUnit` | NetworkDevice -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraStorageOrganizationalUnit` | Storage -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraContainerizationEngineOrganizationalUnit` | ContainerizationEngine -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraInfrastructureServiceOrganizationalUnit` | InfrastructureService -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraInfrastructureManagementToolOrganizationalUnit` | InfrastructureManagementTool -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraPeripheralDeviceOrganizationalUnit` | PeripheralDevice -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraLicenseOrganizationalUnit` | License -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraNetworkCircuitOrganizationalUnit` | NetworkCircuit -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraServerServiceProvider` | Server -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraPhysicalHostServiceProvider` | PhysicalHost -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraNetworkDeviceServiceProvider` | NetworkDevice -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraStorageServiceProvider` | Storage -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraContainerizationEngineServiceProvider` | ContainerizationEngine -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraInfrastructureServiceServiceProvider` | InfrastructureService -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraInfrastructureManagementToolServiceProvider` | InfrastructureManagementTool -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraPeripheralDeviceServiceProvider` | PeripheralDevice -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNoraLicenseServiceProvider` | License -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2VisionOrganizationalUnit` | Vision -> OrganizationalUnit | is owned by / owns | n:1 / ? | Retain boundary; Vision ownership also context-only; X07 |
| `relNora2ProjectOrganizationalUnit` | Project -> OrganizationalUnit | is owned by / owns | n:1 / ? | Retain boundary ownership; X07 |
| `relNora2ProjectServiceProvider` | Project -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2BusinessCapabilityOrganizationalUnit` | BusinessCapability -> OrganizationalUnit | is achieved through / achieves | n:m / ? | Retain contribution; R05 accountability is distinct; R06 |
| `relNora2BusinessCapabilityProcessesGroup` | BusinessCapability -> ProcessesGroup | is implemented through / implements | n:m / ? | Consolidate inverse into projection; R16 |
| `relNora2OrganizationalUnitServiceProvider` | OrganizationalUnit -> ServiceProvider | enters into contracts with / is contracted by | n:m / ? | Retain/clarify; R24 |
| `relNora2PositionOrganizationalUnit` | Position -> OrganizationalUnit | belongs to / comprises | n:1 / ? | Defer broad population; optional HR reference; R-D1 |
| `relNora2GovServiceOrganizationalUnit` | GovService -> OrganizationalUnit | is owned by / owns | n:1 / ? | Retain; R09 |
| `relNora2GovServiceBeneficiary` | GovService -> Beneficiary | is provided to / receives | n:m / ? | Retain canonical service beneficiary; X11 |
| `relNora2GovServiceServiceProvider` | GovService -> ServiceProvider | is provided by / provides | n:1 / ? | Modify multiplicity/participation; R23 |
| `relNora2GovServiceProduct` | GovService -> Product | produces / is produced by | 1:n / ? | Modify if optional Product used; R28 |
| `relNora2ProcessesGroupBusinessProcess` | ProcessesGroup -> BusinessProcess | contains / is part of | 1:n / ? | Consolidate inverse into projection; R15 |
| `relNora2ProcessesGroupPosition` | ProcessesGroup -> Position | is executed by / executes | n:m / ? | Defer; group is taxonomy, position does not execute a grouping; R-D1/R-D2 |
| `relNora2ProcessesGroupBusinessCapability` | ProcessesGroup -> BusinessCapability | is achieved through / achieves | n:m / ? | Retain canonical group support; R16 |
| `relNora2BusinessProcessProcessesGroup` | BusinessProcess -> ProcessesGroup | belongs to / comprises | n:1 / ? | Retain one primary root-process group; R15 |
| `relNora2BusinessProcessModelTemplate` | BusinessProcess -> ModelTemplate | uses / is used by | n:m / ? | Retain/qualify revision; R25 |
| `relNora2BusinessProcessRole` | BusinessProcess -> Role | is executed by / executes | n:m / ? | Retain optional business RACI; R22 |
| `relNora2BusinessProcessPolicy` | BusinessProcess -> Policy | is governed through / governs | n:m / ? | Consolidate inverse into projection; R19 |
| `relNora2BusinessProcessProduct` | BusinessProcess -> Product | produces / is produced by | 1:n / ? | Modify if optional Product used; R27 |
| `relNora2BusinessProcessActivity` | BusinessProcess -> Activity | is provided through / delivers | n:m / ? | Defer cards; inverse projection if adopted; R-D3 |
| `relNora2ActivityBusinessProcess` | Activity -> BusinessProcess | belongs to / comprises | n:1 / ? | Defer cards; canonical parent if adopted; R-D3 |
| `relNora2ActivityRole` | Activity -> Role | is executed by / executes | n:m / ? | Defer cards; R-D4 |
| `relNora2ActivityPolicy` | Activity -> Policy | is governed through / governs | n:m / ? | Defer cards; R-D4 |
| `relNora2ProductBeneficiary` | Product -> Beneficiary | is provided to / receives | n:m / ? | Defer Experience approval if Product adopted; X16 |
| `relNora2ProductApplication` | Product -> Application | is provided through / delivers | n:m / ? | Defer Application approval if Product adopted; X16 |
| `relNora2ProductOrganizationalUnit` | Product -> OrganizationalUnit | is owned by / owns | n:1 / ? | Retain optional Product owner; R29 |
| `relNora2PositionRole` | Position -> Role | performs / is performed by | n:m / ? | Retain optional source-linked assignment; R-D2 |
| `relNora2RoleDataObject` | Role -> DataObject | is responsible for / is under responsibility of | n:m / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2PolicyDataObject` | Policy -> DataObject | applies to / is governed by | n:m / ? | Retain boundary with proposed material-review propagation; X14 |
| `relNora2ModelTemplateDataObject` | ModelTemplate -> DataObject | uses / is used by | n:m / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2BeneficiaryGovService` | Beneficiary -> GovService | benefits from / benefits | n:m / ? | Consolidate inverse after Experience approval; X11 |
| `relNora2BeneficiaryServiceProvider` | Beneficiary -> ServiceProvider | interacts with / interacts with | n:m / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2BeneficiaryOrganizationalUnit` | Beneficiary -> OrganizationalUnit | interacts with / interacts with | n:m / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2DataObjectOrganizationalUnit` | DataObject -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2ApplicationRole` | Application -> Role | is managed by / manages | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2ApplicationOrganizationalUnit` | Application -> OrganizationalUnit | is owned by / owns | n:1 / ? | Retain business owner boundary; X04 |
| `relNora2ApplicationBusinessProcess` | Application -> BusinessProcess | automates / is automated by | n:m / ? | Consolidate inverse only where support/automation meaning validated; X01 |
| `relNora2DatacenterServiceProvider` | Datacenter -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2NetworkCircuitServiceProvider` | NetworkCircuit -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2SecurityHardwareServiceProvider` | SecurityHardware -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2SecuritySoftwareServiceProvider` | SecuritySoftware -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2SecurityServiceServiceProvider` | SecurityService -> ServiceProvider | is provided by / provides | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2ObjectiveOrganizationalUnit` | Objective -> OrganizationalUnit | is owned by / owns | n:1 / ? | Retain boundary ownership; X07 |
| `relNora2InitiativeOrganizationalUnit` | Initiative -> OrganizationalUnit | is owned by / owns | n:1 / ?; attrs transitionRole | Retain owner and existing transitionRole; defer transformation semantics; X07 |
| `relNora2SecurityHardwareOrganizationalUnit` | SecurityHardware -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2SecuritySoftwareOrganizationalUnit` | SecuritySoftware -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |
| `relNora2SecurityServiceOrganizationalUnit` | SecurityService -> OrganizationalUnit | is owned by / owns | n:1 / ? | Defer owning-domain design; preserve current contract (reservation in section 6.3). |

Current rows with inverse meanings require **semantic and row-level validation**, not simple key substitution. In particular Process Group membership, process-policy, application-process support, service-beneficiary and service-journey inverses may encode different history or attributes. No deletion/migration plan is authorized at this stage.
