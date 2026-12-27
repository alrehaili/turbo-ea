# EA Governance Workflow and NORA Program Assessment

| | |
|---|---|
| Version assessed | 2.85.0 (branch `fix/reporting-integrity-mr1`, commit `bfea9d39c`), as deployed at `http://127.0.0.1:8930` |
| Metamodel profile | GovOrg |
| Date | 27 December 2026 |
| Type | Analysis only. No code, configuration or data was changed. No test, build or deployment was run. |
| Status | Waiting for approval. No work package below has started. |

**How to read the evidence.** Every finding comes from one of three sources:

- **Code**: the source file was read. Paths start at the repository root and line numbers refer to the commit above.
- **Live**: the page was opened on the running site, or its records were read through a read-only database session.
- **Design**: the statement comes from a design document in the repository.

Section 10.4 lists what could not be verified.

---

## 1. Executive summary

### 1.1 Conclusion

The platform already has most of the governance building blocks. Several are strong: decision records, technology exceptions, capability gaps, and the follow-up of approved decisions. What is missing is the **connection between them for a digital project**. A project is assessed in one place and approved by the board in another, and neither step knows about the other.

The EA department can start using project assessment now, under a written procedure and tighter roles (section 7.1). **It is not yet strong enough to serve as a formal gate in digital project governance.** Four things prevent that:

1. **Two unconnected approvals.** The Project Architecture Alignment assessment and the Architecture Review Board (ARB) review both approve the same project. The board can approve a project that has no assessment, and the board screen does not show the assessment.
2. **Conditions are only text.** A project can be approved with conditions, but a condition has no owner, due date, evidence or closure. The approved specification requires closure to be measured (FC05-24-R02).
3. **Nobody is told.** Assessments, board reviews, exceptions and gaps send no notification and have no assignee or reminder.
4. **The board decision is weakly protected.** On the live site, five roles may decide a review, including the ordinary *Member* role. A decided review can be changed, re-decided or deleted.

### 1.2 Status of the ten governance workflows

| # | Workflow | Classification |
|---|---|---|
| 1 | EA project assessment and alignment | **Partially implemented** |
| 2 | Architecture Review Board | **Partially implemented** |
| 3 | Architecture decisions and approvals | **Fully implemented** |
| 4 | Conditional approvals and condition closure | **Partially implemented**: approval exists, closure is missing |
| 5 | Principles and standards compliance | Standards: **Fully implemented**. Principles: **Manual recordkeeping only** |
| 6 | Exceptions and waivers | Technology: **Fully implemented**, without reminders. Other subjects: **Missing** |
| 7 | Architecture change management | **Partially implemented** |
| 8 | Gap remediation | **Fully implemented** for business capabilities, without owner or due date |
| 9 | Governance escalation | **Partially implemented**: figures are shown, nothing is escalated |
| 10 | Audit trails and accountability | **Fully implemented**, with weak points in the board review |

No workflow was found to be "Not required".

### 1.3 The NORA Program: is your understanding correct?

Your understanding is that the NORA Program was primarily intended to automate evidence and supporting documents for DGA NORA certification. **This is only partly correct.**

- The design documents give its main purpose as **running and tracking the NORA methodology**: stages, deliverables, evidence links and approval.
- The *New NORA Document* menu was designed to **write, sign and export governed documents by hand**. It opens a template with section headings and empty text boxes. **Nothing is filled in from the repository.**
- Only the **NEA Evidence Pack**, a separate button on the same page, generates evidence automatically. Its stated use is "federation and audit".
- The words "certification" and "accreditation" are not the stated goal of the NORA plan. Accreditation appears only in `NORAreadiness.md`, in connection with the maturity model.

The newer **DGA Evidence** report is the better route to certification evidence. It was built for the GovOrg metamodel, and it accepts only evidence that points to an approved card.

### 1.4 Recommendation in brief

1. **Now, without development:** adopt the interim procedure and correct the roles (section 7.1).
2. **First development package:** one connected project review, conditions as records, and a protected board decision (WP-1 to WP-3).
3. **Next:** notifications and deadlines, then project intake (WP-4 and WP-5).
4. **NORA Program:** keep it unchanged for now. Use the few documents the department needs for daily operation, and defer all certification automation.

---

## 2. Existing governance workflow inventory

### 2.1 EA project assessment and alignment

**Classification: Partially implemented.** The assessment itself is an enforced workflow. Its place in project governance is not.

| Aspect | What exists |
|---|---|
| Page | *Reports → Project Architecture Alignment*, `/reports/project-alignment` |
| Components | `frontend/src/features/govorg-reports/ProjectAlignmentReport.tsx`, `AlignmentAssessment.tsx`, `ActionDialog.tsx`, `alignmentDocx.ts` |
| API | `/architecture-assessments` with `/items`, `/submit`, `/review`, `/decide` (`backend/app/api/v1/architecture_assessments.py:1037-1260`); `/reports/govorg/project-alignment/{id}` |
| Data model | `architecture_assessments`, `architecture_assessment_items`, `governance_transitions` |
| How initiated | An EA user opens the report, chooses a project and starts an assessment. There is no request from the project side. |
| Criteria | Nine mandatory criteria: strategy, target change, ownership, reuse, impact, data, security, cloud and standards (`ALIGNMENT_CRITERIA` in `backend/app/services/govorg_reports/change.py`) |
| Statuses | Draft → Submitted → Reviewed → Approved, Approved with conditions, or Rejected. A new approval supersedes the previous one. |
| Responsibility | Prepare: `assessments.manage`. Review: `assessments.review`. Decide: `governance.approve_step`. |
| Enforcement | Strong. The preparer, reviewer and approver must be different people. Evidence text is required for each result. Unconditional approval is refused while a criterion is not aligned or not assessed. Conditions or a reason are mandatory. (`backend/app/services/architecture_assessments.py:313-416`) |
| Evidence | Free text per criterion. No file, link or fingerprint on the criterion. |
| Notifications and deadlines | None |
| Exceptions | A criterion can carry an approved exception in the API, but the screen offers no way to choose one (`AlignmentAssessment.tsx:21`). |
| Follow-up | None after approval |
| Reports | EA Value shows the alignment status. Word export is available. |

**Whether a review is needed** is recorded separately, as *Required* or *Not required* with criteria and a justification. The record is append-only (`ea_review_applicability_assessments`, `/cards/{id}/ea-applicability`, permission `governance.assess_applicability`). The only place to enter it is the governance page of the Executive dashboard (`frontend/src/features/dashboard/executive/AssessApplicabilityDialog.tsx`). It cannot be entered from the project.

**The project gate** (`backend/app/services/govorg_reports/gate.py`) reports whether the review was completed before the project started. It is a detective control, not a preventive one: nothing stops a project from moving to *Active* without a review. The gate reads **only the ARB review** and ignores the alignment assessment (`backend/app/services/ea_applicability.py:186-193`).

### 2.2 Architecture Review Board

**Classification: Partially implemented.** It records a decision and one independence rule, but it does not run a board.

| Aspect | What exists |
|---|---|
| Page | *Governance → Review Board*, `/arb` |
| Component | `frontend/src/features/arb/ArchitectureReviewBoard.tsx` |
| API | `/arb`, `/arb/{id}`, `/arb/{id}/transitions` (`backend/app/api/v1/arb.py`) |
| Data model | `arb_reviews`, `governance_transitions`, `decision_implementations` |
| How initiated | *New review*, or raised from an EA requirement. The subject project is optional. |
| Statuses | Scheduled, Approved, Rejected, Deferred. **There is no conditional outcome.** |
| Responsibility | One permission, `arb.manage`, covers creating, editing, deciding and deleting. |
| Enforcement | The person who raised a review cannot decide it. An approval must say whether implementation is needed. |
| Evidence | The review shows change impact, risks, decisions and exceptions of the subject card. It has no attachments and **does not show the alignment assessment**. |
| Notifications and deadlines | None for the review. An implementation deadline can be set at approval. |
| Follow-up | Good. The *Implementation* section creates actions with an owner, due date and evidence, then needs independent verification. |
| Reports | EA Value, gate figures, Executive dashboard |

There is no record of board members, attendance, agenda, meeting date, votes or minutes. One person records the decision.

### 2.3 Architecture decisions and approvals

**Classification: Fully implemented.**

| Aspect | What exists |
|---|---|
| Pages | *Governance → Risk & Compliance → Governance → Decisions*, and `/ea-delivery/adr/{id}` |
| API | `/adr/*` (`backend/app/api/v1/adr.py`), `/decisions/implementation-queue` |
| Data model | `architecture_decisions`, `decision_implementations`, `signatures`, `governance_transitions` |
| Workflow | Draft → In review → Signed, with request changes, reject, withdraw, reopen and revise. A decision already taken elsewhere can be recorded with its committee and meeting date (`adr.record`). |
| Responsibility | Named signatories. Permissions `adr.manage`, `adr.sign`, `adr.record`. |
| Evidence | Files, diagrams, linked cards, linked decisions |
| Notifications | Signature requests, to-dos, signed and rejected notices |
| Follow-up | Actions with an owner, due date and evidence, then independent verification (`governance.verify_implementation`). The original due date is kept when a date changes. |
| Remaining limits | There is no matrix of who may approve which kind of decision. No rule was found that stops an author from being one of the signatories. |

### 2.4 Conditional approvals and condition closure

**Classification: Partially implemented. Closure is missing.**

- *Approved with conditions* exists only on the alignment assessment. The conditions are stored in one text field, `decision_note`.
- The board has no such outcome. In the live data, the *Unified Case and Permit Platform Delivery* project is approved **with conditions** in the assessment and **approved** without qualification by the board.
- The EA Value page states the limit openly: "Conditions are shown as the approver wrote them. Whether they were met is not recorded."
- The approved specification requires more. FC05-24-R02 defines condition closure as conditions independently verified closed, divided by conditions due.

### 2.5 Principles and standards compliance

**Technology standards: Fully implemented.** The *Technology Radar* page (`/tech-standards`) holds standards and where they apply. A daily calculation compares deployed products and versions with them (`backend/app/services/deployment_compliance.py`, `standard_rules.py`). The result can be recorded as an assessment, then reviewed and approved (`POST /architecture-assessments/from-standards-check`).

**Principles: Manual recordkeeping only.** Principles are stored in `ea_principles` and shown under *Risk & Compliance*. A principle cannot be linked to an assessment criterion, a project, a decision or an exception. Compliance with a principle therefore cannot be shown.

**Metamodel conformance policies** also exist (`/conformance`). They check required fields, owners and relationships on cards. They do not measure project compliance.

### 2.6 Exceptions and waivers

**Technology exceptions: Fully implemented.** This is the most complete workflow in the platform.

| Aspect | What exists |
|---|---|
| Pages | *Technology Radar* (request and decide), *Exceptions & Waivers* report |
| API | `/tech-standards/exceptions/*` (`backend/app/api/v1/tech_standards.py:531-1000`) |
| Data model | `tech_standard_exceptions` |
| Workflow | Requested → Approved or Rejected → remediation submitted → verified. Withdrawal and expiry are supported. |
| Enforcement | An end date is required. The requester cannot approve. The scope is locked after the decision. An approved exception cannot be extended; a new request is needed. Evidence of remediation is fingerprinted and verified by another person. |
| Gaps | No notification to the approver or requester. No reminder before expiry. A rejection needs no reason. |

**Exceptions to anything else: Missing.** Every exception must name a technology standard. There is no exception to a principle, a data or security criterion, or an architecture decision.

### 2.7 Architecture change management

**Classification: Partially implemented.** The parts exist without a single path through them.

| Part | Where | State |
|---|---|---|
| Planned changes by project | *Architecture Changes & Roadmap* report; `Changes` relationship with action, state, delivery status and evidence | Working |
| Approval of a card | Submit → Chief Architect → EA Governance Committee, with separation of duties and notifications (`backend/app/services/governance_service.py`; `cards.py:3549-3985`) | Enforced; active on the live site |
| Promotion of target architecture | Requires approval (`promotionRequiresApproval` is on) | Enforced |
| Change request | *EA Requirements* register: proposed → approved → in cycle → fulfilled; links to a board review, project and benefits (`backend/app/api/v1/ea_requirements.py`) | Working, but sits on the NORA Program page and needs `nora.manage` |
| Scenarios and ADM governance | `/scenarios`, `/ea-delivery/adm` | Available, optional |

The EA Requirements register is the natural front door for change requests. Users will not look for it under NORA. Approving a requirement needs `governance.approve_step`; every other status change needs only `nora.manage`, in any order.

### 2.8 Gap remediation

**Classification: Fully implemented for business capabilities.**

- Page: *Capability Gaps* report. API: `/architecture-gaps*` and `/capability-assessments*`. Service: `backend/app/services/capability_gaps.py`.
- A gap can exist only after an owner confirms the current maturity and a target is approved.
- Projects can be linked. Completing a project does **not** close the gap. Closure needs a later confirmed reassessment, evidence and an independent approver.
- Limits: a gap has no owner, due date or priority, and sends no notification.
- *Improvement opportunities* are a simple status record without an approval workflow.

### 2.9 Governance escalation

**Classification: Partially implemented. The information is displayed; no escalation takes place.**

- The Executive dashboard escalates **risks only**: critical, or high and overdue (`backend/app/services/executive/decisions.py:1-20`). The code states that no approved rule escalates decisions, board reviews or exceptions.
- Gate bypasses are counted. *Significant gaps* and *overdue exceptions* show "Not available" because their thresholds are not ratified (`backend/app/services/reporting_rules.py`). On the live site no reporting rule has been ratified.
- There is no escalation path, target person, time limit or message.

### 2.10 Audit trails and accountability

**Classification: Fully implemented, with weak points in the board review.**

- `governance_transitions` keeps an append-only history for decisions, board reviews, exceptions, implementation, maturity, capability assessments, gaps and assessments. The live site holds this history for all UAT records.
- Signatures keep the person's name. Cards with approval records cannot be permanently deleted. Administrative actions have a separate audit log.
- Weak points: see GAP-05 and GAP-06.

---

## 3. End-to-end workflow coverage matrix

✔ enforced by the system · ◐ partly, or recorded only · ✖ not available

| Stage | 1 Project assessment | 2 Review Board | 3 Decisions | 4 Conditions | 5a Standards | 5b Principles | 6 Technology exceptions | 7 Change management | 8 Capability gaps | 9 Escalation |
|---|---|---|---|---|---|---|---|---|---|---|
| Initiation | ◐ EA only | ✔ | ✔ | ◐ | ✔ calculated | ◐ | ✔ | ◐ | ✔ | ✖ |
| Responsible person per stage | ◐ by role | ✖ | ✔ named | ✖ | ◐ | ✖ | ◐ by role | ◐ | ◐ by role | ✖ |
| Controlled statuses | ✔ | ◐ | ✔ | ✖ | ✔ | ✖ | ✔ | ◐ | ✔ | ✖ |
| Approval authority separated | ✔ | ◐ | ✔ | ✖ | ✔ | ✖ | ◐ | ✔ | ✔ | ✖ |
| Role enforcement | ✔ | ◐ one permission | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✖ |
| Evidence and attachments | ◐ text | ✖ | ✔ | ✖ | ✔ | ✖ | ✔ | ◐ | ◐ text | ✖ |
| Notifications | ✖ | ✖ | ✔ | ✖ | ✖ | ✖ | ✖ | ◐ card approval | ✖ | ✖ |
| Deadlines | ✖ | ◐ implementation | ✔ | ✖ | ✖ | ✖ | ✔ end date | ◐ | ✖ | ✖ |
| Exception handling | ◐ API only | ✖ | ✔ | ✖ | ✔ | ✖ | ✔ | ✖ | ✔ withdraw | ✖ |
| Follow-up and closure | ✖ | ✔ | ✔ | ✖ | ✔ | ✖ | ✔ | ◐ | ✔ | ✖ |
| History | ✔ | ◐ | ✔ | ✖ | ✔ | ✖ | ✔ | ✔ | ✔ | ✖ |
| Reports and dashboards | ✔ | ✔ | ✔ | ◐ text | ✔ | ◐ | ✔ | ✔ | ✔ | ◐ |

### 3.1 The digital project journey, step by step

| Step | Expected | Today | Result |
|---|---|---|---|
| 1. The PMO registers a project | Project enters the EA queue | A project card is created. EA is not told. | ✖ |
| 2. EA decides if a review is needed | Recorded with a reason | Recorded, but only from the Executive dashboard | ◐ |
| 3. The project team supplies evidence | Structured submission | EA collects it outside the system | ✖ |
| 4. EA assesses alignment | Nine criteria with evidence | Works | ✔ |
| 5. Independent review | Different person | Enforced | ✔ |
| 6. The board decides | Based on the assessment | A separate record; the assessment is not shown or required | ✖ |
| 7. Conditions are set | Each has an owner and due date | Text only | ✖ |
| 8. The project proceeds | Gate respected | Reported afterwards, never blocked | ◐ |
| 9. Conditions are closed | Verified independently | Not recorded | ✖ |
| 10. Management sees compliance | Reliable figures | Available on EA Value and the dashboard | ✔ |

### 3.2 Can the assessment process realistically be adopted?

**Inside the EA department: yes, now**, with the interim procedure in section 7.1. Steps 4, 5 and 10 are sound.

**As a gate in digital project governance: not yet.** Steps 1, 3, 6, 7 and 9 would depend on email and personal follow-up. WP-1 to WP-3 are the minimum, and WP-4 makes the process sustainable.

---

## 4. Confirmed functional gaps with source references

Priority: **P1** blocks reliable use in project governance · **P2** needed for sustained operation · **P3** useful later.

| ID | Gap | Evidence | Priority |
|---|---|---|---|
| GAP-01 | **The assessment and the board review are not connected.** The board can approve with no assessment, or against a rejected one. Reports read the two separately. | `arb.py:316-411` has no assessment check; `ea_applicability.py:186-193` uses only the board review. Live: *Digital Complaint Handling* is board-approved with no assessment. | P1 |
| GAP-02 | **Conditions are not records.** No owner, due date, evidence, verifier or closure. | `decision_note` in `architecture_assessments.py:410`; `govorg_reports/value.py:121-169`; specification FC05-24-R02 | P1 |
| GAP-03 | **The board cannot approve with conditions.** The same project can be conditional in one record and unconditional in the other. | `ARB_STATUSES`; live: *Unified Case and Permit Platform Delivery* | P1 |
| GAP-04 | **Too many people can decide a board review.** One permission covers raising, deciding and deleting. *Member*, *BPM Admin*, *EA Working Team*, *Chief Architect* and *EA Governance Committee* all hold it. Administrators hold every permission. | `permissions.py:128,805,935`; live role records | P1 |
| GAP-05 | **A decided review is not locked.** It can be re-decided, given another title or subject, or deleted. An edited title or subject leaves no history. | `arb.py:316-424`. Live: a rejected review still offers Approve, Reject, Defer, Edit and Delete. | P1 |
| GAP-06 | **The board's reasoning is not visible.** Decision notes are stored, but the screen neither shows nor asks for them. A rejection needs no reason. | No use of `decision_notes` in `ArchitectureReviewBoard.tsx`. Live: the rejected review has notes in the database and none on the screen. | P1 |
| GAP-07 | **A past board decision cannot be recorded with its real date.** The decision date is always the entry date, so a project approved in the past appears as "Approved after the start". Decision records already support this case; board reviews do not. **This affects the data entry now under way.** | `governance_transitions.py:207`; no date in `ReviewUpdate`, `arb.py:47-65` | P1 |
| GAP-08 | **No notifications or assignees** for assessments, board reviews, exceptions, gaps or applicability. | No such type in `NOTIFICATION_TYPE_SPECS`, `backend/app/models/user.py` | P2 |
| GAP-09 | **No reminders** for expiring exceptions, waiting reviews or overdue items. | No such job among the scheduled jobs in `backend/app/main.py` | P2 |
| GAP-10 | **No project intake.** Applicability can be entered only from the Executive dashboard. Neither the project card nor the *Projects* module links to the assessment or the board review. | Only `ExecutiveGovernance.tsx` uses `AssessApplicabilityDialog`; no reference to these endpoints in `features/cards` or `features/ppm` | P2 |
| GAP-11 | **Assessment evidence is text only.** | `architecture_assessment_items.evidence` | P2 |
| GAP-12 | **An approved exception cannot be used in an alignment assessment from the screen**, although the API supports it. | `AlignmentAssessment.tsx:20-21`; no field sets `exception_id` | P2 |
| GAP-13 | **Exceptions cover technology standards only.** | Every exception requires `standard_id` | P2 |
| GAP-14 | **Principles are not used in any assessment or decision.** | `backend/app/models/ea_principle.py`; no link in the assessment, decision or exception services | P2 |
| GAP-15 | **No escalation process**, and the thresholds for significant gaps and overdue exceptions are not ratified. | `executive/decisions.py:1-20`; `reporting_rules.py`; live: no rule stored | P2 |
| GAP-16 | **Capability gaps have no owner, due date or priority.** | `architecture_gaps` model; `capability_gaps.py` | P3 |
| GAP-17 | **The change request register is under NORA Program** and needs a NORA permission. | `ea_requirements.py`, `nora.manage` | P2 |
| GAP-18 | **A review raised from a requirement has no first history entry.** | `ea_requirements.py:402-440` creates the review without `record_transition` | P3 |
| GAP-19 | **No board administration**: members, attendance, meeting date, minutes, attachments. | `backend/app/models/arb_review.py:25-48` | P2 |
| GAP-20 | **Board buttons do not follow the user's permission**, and a refused rejection or deferral shows no message. | `ArchitectureReviewBoard.tsx` | P3 |
| GAP-21 | **Every NORA document is titled "Statement of Architecture Work"** on screen and in the Word and PDF files, whatever its type. | `soawExport.ts:89,192,448-496`; `SoAWEditor.tsx:715,1150`. Live: a new *EA Governance Model* opens as "New Statement of Architecture Work". | P2 |
| GAP-22 | **The NEA Evidence Pack does not match current data.** See section 5.3. | `backend/app/services/nea_evidence.py` | P3 |

---

## 5. NORA document creation inventory

### 5.1 Facts that apply to all 14 options

- All open the same editor at `/ea-delivery/soaw/new?type=…` and are stored in `statement_of_architecture_works` with a `doc_type`.
- **Automatic content: none.** The template provides section titles only, without guidance text (`frontend/src/features/ea-delivery/soawTemplate.ts:80-118`).
- **Manual entry: all content.**
- **Export: yes.** Each produces a real Word and PDF file. The heading is wrong (GAP-21).
- **Workflow: complete.** Draft → In review → Signed, with named signatories, notifications, discussion and revisions.
- **Dependencies:** a user needs `nora.manage` to see the menu and `soaw.manage` to create the document.
- The document is **not linked automatically** to its NORA deliverable. The user adds it as evidence by hand.
- No document, evidence pack or NORA evidence link exists on the live site yet. Progress is 0 of 44.

### 5.2 The *New NORA Document* menu

| Option | Original purpose | Intended user | Sections | Operation or certification | Overlap | Recommendation |
|---|---|---|---|---|---|---|
| EA Project Strategy | NORA Stage 1 strategy | EA head | Value, goals, scope, approach, cost | Program start-up; also evidence | *EA strategy* section of the Operating Model | Retain for certification |
| EA Project Plan | NORA Stage 2 plan | EA program manager | Teams, approach, work plan, schedule, risks | Program start-up; also evidence | *Projects* module (schedule, risks) | Consolidate: keep the plan in *Projects* |
| Environment Analysis / SWOT | NORA Stage 3 analysis | EA and strategy | Requirements, internal, external, S, W, O, T | Both | Structured SWOT entries, opportunities, EA Requirements | Retain for certification |
| EA Usage Plan | NORA Stage 9: how EA is used | EA head | Purpose, stakeholders, value, communication | Both | Interaction Model | Consolidate with Interaction Model |
| EA Management Plan | NORA Stage 9: running EA | EA head | Operating model, repository, reviews, compliance | **Operation** | Governance Model, Processes | Retain for operation |
| EA Mandates | Practice guideline | EA head | Context, mandates, obligations, review | Both | *Mandate* and *Policy* cards | Consolidate: cards are the source |
| EA Services | Practice guideline | EA department | Purpose, services, consumers, delivery | **Operation** | Operating Model section | Retain for operation |
| EA Organizational Structure | Practice guideline | EA head, HR | Structure, roles, responsibilities, staffing | Both | Organization cards; Operating Model section | Consolidate into Operating Model |
| EA Governance Model | Practice guideline | EA head, committee | Committees, authorities, processes, escalation | **Operation** | Operating Model section | **Retain; use now** |
| EA Processes | Practice guideline | EA department | Overview, definitions, RACI, tools | **Operation** | *Process* cards and BPM; Operating Model section | **Retain; use now** |
| EA Interaction Model | Practice guideline | EA, PMO, IT, data, security | Stakeholders, interfaces, cadence, channels | **Operation** | Usage Plan; Operating Model section | Retain for operation |
| EA KPIs | Practice guideline: KPI framework | EA head | Objectives, definitions, measurement, reporting | Both | KPI cards and EA Value hold the values | Consolidate: keep definitions on KPI cards |
| EA Vocabulary | Practice guideline | All EA users | Scope, terms | Certification | Metamodel descriptions; Operating Model section | Defer |
| EA Operating Model | Practice guideline: umbrella document | EA head | Ten sections: summary, strategy, services, structure, governance, processes, interaction, KPIs, vocabulary, tools | Both | **Repeats seven of the eight practice documents** (all except EA Mandates) | Retain as the single certification document |

"Consolidate" means agreeing which source is used. It does not mean removing the option.

### 5.3 Other parts of the NORA Program page

| Part | Purpose | Automatic? | Assessment | Recommendation |
|---|---|---|---|---|
| Program tracker (7 phases, 44 deliverables; a 10-stage version also exists) | Track NORA execution, evidence and approval | Titles are seeded. Status and evidence are manual. | Working. Owner and due date exist in the API but not on the page. Approval needs `governance.approve_step`, and an owner cannot approve their own item. | Retain for certification |
| Practice checklist (10 items) | Track establishment of the EA practice | Manual, with a *Create document* shortcut | Working | Retain for certification |
| Executive Dashboard tiles | Live summary | Yes | Repeats the Executive dashboard and reports | Consolidate later |
| EA Requirements | Change and requirement register | No | **Operational**, in the wrong place (GAP-17) | Retain; move the access point to Governance |
| NEA Evidence Packs | Dated Excel snapshot with seven sheets | **Yes** | Works technically, but does not fit current data (below) | Defer |
| Plateaus & Segments | View the landscape at future dates | Calculated from lifecycle dates | Working; optional | Defer |

**Why the NEA Evidence Pack should not be submitted yet** (code review; no pack was generated):

1. **Approval History omits card approvals.** The pack searches for the event `card.approval_status_changed` (`nea_evidence.py:38`). The system records `card.approval_status.approve`, `.submit` and `.reject` (`cards.py:3627`). The live site holds 319 such events that the pack would leave out.
2. **BRM Coverage and Shared Services would be empty.** They read `brmCode`, `sharedService` and `sharedServiceConsumer`. No GovOrg card type has these fields.
3. **Progress differs from the page.** The pack counts all stored deliverables, including the ten practice items; the page counts 44.
4. **Maturity may be a draft.** The pack takes the latest assessment without checking that it is approved.

### 5.4 Reconciliation with the original design

| Design source | What it states | Result today |
|---|---|---|
| `NORA.md:5` | Make the platform usable by government entities as a NORA-compliant EA tool | Broadly delivered |
| `noraPlan.md` WP3.1 | Track the NORA journey with evidence and approval | Delivered |
| `noraPlan.md` WP3.2 | Write, version, sign and export NORA documents | Delivered. Section hints were deliberately omitted. |
| `noraPlan.md` WP5.3 | Evidence pack for "federation and audit" | Delivered for the NORA profile; does not fit GovOrg |
| `noraPlan.md` WP6.8 | Ten practice artifacts leading to one Operating Model | Delivered as nine templates and a checklist |
| `noraPlan.md` WP5.2 | Qiyas maturity export | Blocked: no published submission format is available |
| `noraPlan.md` WP5.3, deferred | Evidence pack including diagrams and attachments | Not built |
| `NORAreadiness.md:20,73` | DGA maturity model with eight domains; accreditation from level 3 | The eight domains are active on the live site; no maturity assessment is recorded |
| Specification FC05-23 | Requirement-by-requirement DGA evidence | Delivered as the *DGA Evidence* report |

The DGA data-collection workbooks can be both imported and exported. Export was listed as deferred and was delivered later (`noraPlan.md:33`).

---

## 6. Operational EA versus certification functionality

| Classification | Functionality |
|---|---|
| **Operational EA: use now** | Project Architecture Alignment; review applicability; Review Board; Decisions; decision implementation; Technology Radar and exceptions; Capability Gaps; card approval; Architecture Changes & Roadmap; EA Value; EA Requirements; EA Governance Model, EA Processes, EA Services, EA Interaction Model and EA Management Plan documents |
| **Serves both** | EA Maturity; KPI cards; principles; EA Operating Model; EA Mandates; SWOT |
| **Certification evidence: retain, do not extend yet** | NORA program tracker; practice checklist; DGA Evidence report; NEA Evidence Pack; EA Project Strategy; EA Project Plan |
| **Duplicate or overlapping** | NORA dashboard tiles and the Executive dashboard; NEA Evidence Pack and DGA Evidence; EA Operating Model and the seven documents it repeats; EA Mandates document and Mandate cards |
| **Defer** | Automatic document content; automatic evidence links; evidence package with attachments; Qiyas export; EA Vocabulary; Plateaus & Segments |

**Main certification path.** Use the *DGA Evidence* report as the primary source. It covers 734 source items, accepts only approved cards as evidence, needs a reviewed and approved pack, and exports to Word. The NEA Evidence Pack should remain secondary.

---

## 7. Prioritized recommendations

### 7.1 Immediately, without development

These steps use existing functions. **None has been applied**; each needs your approval.

**Role changes**

| Role | Proposed change | Reason |
|---|---|---|
| Member, BPM Admin | Remove `arb.manage` and `tech_standards.approve_exception` | Ordinary users should not decide |
| EA Working Team | Remove `arb.manage` and `tech_standards.approve_exception` | The team prepares; it does not decide |
| Chief Architect | Keep `arb.manage`; raises reviews | Separates raising from deciding |
| EA Governance Committee | Keep `arb.manage` and `governance.approve_step`; decides | Clear decision authority |

**Interim procedure for each project**

1. The Chief Architect records whether an EA review is required, with a reason.
2. The EA Working Team prepares the alignment assessment. Supporting files are attached to the project card and named in the evidence text.
3. The Chief Architect reviews it.
4. The Chief Architect raises the board review and selects the project as its subject.
5. The committee decides the assessment first, then the board review, with the same outcome.
6. If there are conditions, the committee approves the board review with "implementation required". Each condition is entered as an **implementation action** with an owner and due date. This gives assignment, evidence and verification today.
7. A person who did not do the work verifies completion. Today only the Chief Architect and administrators hold `governance.verify_implementation`.

**Limits of this procedure.** The system will not enforce steps 4 to 6. Reports will not calculate condition closure. A rejected or deferred review still needs its reason recorded elsewhere.

**Projects that started before governance took effect.** Agree a policy before entering them (BD-6). Otherwise they will reduce the gate compliance figure permanently.

### 7.2 Development, in order

| Order | Recommendation | Closes |
|---|---|---|
| 1 | One connected project review | GAP-01, 03, 12 |
| 2 | Conditions as records with verified closure | GAP-02 |
| 3 | Protected and transparent board decisions, including past dates | GAP-04 to 07, 18, 20 |
| 4 | Notifications, assignees and reminders | GAP-08, 09 |
| 5 | Project intake and the change request front door | GAP-10, 11, 17 |
| 6 | Escalation, principles and wider exceptions | GAP-13 to 16 |
| 7 | Correct NORA document titles | GAP-21 |
| Later | NORA evidence automation | GAP-22 |

### 7.3 What should not be built

- A new governance module, approval engine or to-do list. The existing ones are sufficient.
- A second exception register. Extend the current one.
- A new certification module. *DGA Evidence* already fills this role.
- New card types for conditions, assessments or decisions. The approved specification keeps them as workspace records.

---

## 8. Proposed next development work packages

Relative size: **S** small, **M** medium, **L** large. No package has been started.

### WP-1: One connected project review (P1, M)

- Link the board review to the alignment assessment of its project.
- Show the assessment, its criteria and its result inside the board review.
- Refuse board approval of a project until the assessment has been independently reviewed.
- Add *Approved with conditions* to the board, and record one outcome for both records (BD-1).
- Allow an existing approved exception to be selected in the assessment.
- **Reuses:** `architecture_assessments`, `arb_reviews`, `governance_transitions`.
- **Accepted when:** a project has one outcome everywhere, and a board approval without a reviewed assessment is refused with a clear message.

### WP-2: Condition register and closure (P1, M)

- Record each condition with a description, owner, due date and required evidence.
- Closure is submitted by the owner and verified by a different person.
- Create a to-do for the owner through the existing service.
- Calculate condition closure in EA Value under FC05-24-R02, showing *Not applicable* when none are due.
- **Reuses:** the action, evidence and verification logic of `decision_implementation.py`.
- **Accepted when:** an overdue condition is visible in EA Value and cannot be closed by its owner alone.
- **Depends on:** WP-1.

### WP-3: Board decision integrity (P1, M)

- Separate permission to raise a review from permission to decide it.
- Lock a decided review. A change requires reopening it with a reason.
- Require and display the decision reason. Show the history.
- Record committee, meeting date, attendees, minutes and attachments.
- Record a past decision with its real date, clearly marked as recorded later, as decision records already allow.
- Show only the buttons a user may use.
- **Accepted when:** no decided review can be altered silently, and the reason for every decision is visible.

### WP-4: Notifications, assignees and reminders (P2, M)

- Notify the next responsible person when an assessment, review, exception, gap or condition needs action.
- Notify the requester of the result.
- Remind before an exception expires and when an item passes its deadline.
- **Reuses:** existing notifications, to-dos, email settings and business calendar.
- **Depends on:** WP-1 to WP-3 for the final steps.

### WP-5: Project intake and governance navigation (P2, M)

- Show the governance status on the project card and in *Projects*: applicability, assessment, board decision and conditions.
- Allow applicability to be recorded there.
- Provide an EA queue of projects without a determination or assessment.
- Offer *EA Requirements* under Governance. The current page remains.
- Allow links or files as evidence per criterion.
- **Depends on:** WP-1.

### WP-6: Escalation, principles and exceptions (P2, L)

- Apply the ratified thresholds, then escalate overdue items to a defined role.
- Link principles to assessment criteria.
- Extend exceptions to principles, architecture criteria and decisions.
- Add an owner and target date to capability gaps.
- **Depends on:** WP-4, BD-5 and BD-7.

### WP-7: NORA document corrections (P2, S)

- Show the correct document title on screen, in Word and in PDF.
- No other NORA change.

### WP-8: NORA evidence automation (P3, L, deferred)

- Adapt the NEA pack to the GovOrg metamodel, or retire it in favour of *DGA Evidence*.
- Fill selected document sections from the repository.
- Link documents to deliverables automatically.
- Start only when the certification scope and the required format are confirmed.

**Suggested batches:** WP-1, WP-2, WP-3 and WP-7 as the first package; WP-4 and WP-5 as the second; WP-6 as the third. WP-8 stays deferred.

---

## 9. Business decisions requiring your approval

| ID | Decision | Options | Recommendation |
|---|---|---|---|
| BD-1 | Who gives the final project approval? | A. The board decision also completes the assessment. B. Two separate approvals, checked against each other. | **A.** One decision, one outcome. It amends approved decision D-37 and the use of GD-32 for projects. |
| BD-2 | Is a reviewed assessment mandatory before the board decides? | Mandatory for all; mandatory only where a review is required; optional | **Mandatory where a review is required** |
| BD-3 | Should the gate block a project from starting? | Report only; warn; block | **Report and warn first.** Consider blocking after one quarter of reliable data. |
| BD-4 | Who may raise, review, decide and verify? | Role table in section 7.1 | **Approve the table**, and name a second person who can verify |
| BD-5 | Ratify the four reporting rules | Automation level for digitization; project start as the gate; gap importance threshold; exception risk threshold | **Ratify the first two as proposed.** Choose *High* for both thresholds unless the committee prefers another level. |
| BD-6 | How should projects that started earlier be treated? | Assess fully; mark *Not required* with a stated reason; set a governance start date | **Set a governance start date** and mark earlier projects *Not required* with that reason |
| BD-7 | May exceptions be granted beyond technology? | Technology only; also principles and criteria | **Extend**, using the same rules and approver |
| BD-8 | Notification and escalation periods | Working days before a reminder and before escalation, and to whom | EA department to propose; needed before WP-4 |
| BD-9 | How will the PMO take part? | PMO works in the platform; EA enters projects; connection to the PMO system | **EA enters projects at first.** Revisit after WP-5. |
| BD-10 | Scope of the NORA Program | Keep; hide; extend | **Keep unchanged.** Use it for certification later, and only the operational documents now. |
| BD-11 | Which source leads for certification evidence? | DGA Evidence; NEA Evidence Pack; both | **DGA Evidence** |

---

## 10. Dependencies and risks

### 10.1 Dependencies

| Dependency | Affects |
|---|---|
| Version 2.85.0 has not been regression tested, merged or pushed | New packages should follow its acceptance |
| A dedicated test session authorized by you | Verification of every package. The testing rule remains in force. |
| BD-1 and BD-2 | WP-1, and therefore WP-2 and WP-5 |
| BD-5 | Dashboard figures and WP-6 |
| Named holders for each governance role | The interim procedure |
| A confirmed DGA scope and format | WP-8 |

### 10.2 Risks of continuing without change

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A project is approved by the board without an assessment | High | High | Interim procedure; WP-1 |
| Conditions are forgotten | High | High | Enter them as implementation actions; WP-2 |
| An ordinary user decides a review or exception | Medium | High | Role changes in 7.1 |
| Compliance figures show old projects as late | High | Medium | BD-6; WP-3 |
| An exception expires unnoticed | Medium | Medium | Monthly check of the *Exceptions & Waivers* report; WP-4 |
| An incomplete NEA pack is submitted as official evidence | Low | High | Use *DGA Evidence* only |
| Users write the same content in two NORA documents | Medium | Low | Follow section 5.2 |

### 10.3 Risks of the proposed work

| Risk | Mitigation |
|---|---|
| Existing board reviews have no linked assessment | Keep them valid and show "No assessment linked". Do not alter past decisions. |
| New permissions change what users can do | Give the new permissions only to the approved roles, and list the effect before deployment |
| Stricter steps delay projects | Start with warnings, not blocking (BD-3) |
| Too many notifications | Notify only the next responsible person; agree the periods first (BD-8) |
| Reported figures change | Show the old and new calculation once, with the reason |
| Later platform updates conflict with local changes | Extend existing services instead of creating parallel ones |

### 10.4 What was not verified

- No create, submit, approve or export action was performed, to avoid changing data.
- The live site was viewed with one signed-in account. Behaviour for other roles comes from the code and stored role permissions.
- Word and PDF headings were confirmed in the code and on the editor screen, not in a generated file.
- No NEA Evidence Pack was generated. Its findings come from the code and the live metamodel.
- Arabic screens were not reviewed.
- Most project governance records on the site are `[UAT]` samples loaded on 27 December 2026. Their decision dates reflect the loading date, so the current gate figures do not measure real performance.
- Official DGA certification requirements were not checked. Statements here describe what the platform and its design documents contain.

---

**This assessment is complete. No development will start until you approve the work packages and business decisions.**
