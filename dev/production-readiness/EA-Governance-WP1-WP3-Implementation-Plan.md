# EA governance: implementation plan for WP-1, WP-2 and WP-3

27 December 2026. **Approved in principle by the owner on the same day, with corrections and decisions, which are worked in below. G1 to G7 are authorized for local development.** The connected workflow stays inactive. No role is changed and no permission is granted. **On 27 December 2026 the owner authorized the push and a pull request to `main` for version 2.86.0.** The merge is the owner's; deployment and activation still need the owner's word. The automated tests run in the CI of the pull request; no local test runs until the owner opens a testing session. Section 20 records what was built.

It details three packages of the [assessment](../../EA-Governance-and-NORA-Program-Assessment.md): one connected project review (WP-1), conditions as records (WP-2) and protected board decisions (WP-3). It was checked against the code at `bfea9d39c`, version 2.85.0, database migration `1207`.

## 1. The plan in short

1. **The Architecture Review Board decision is the one final outcome of a project assessment.** The reviewed assessment is the recommendation. When the board decides, the same step writes the result to the assessment, so the two can no longer differ.
2. **The board cannot approve a project that needs EA review until somebody independent has reviewed its assessment.**
3. **Conditions become records.** Each has an owner, a due date, evidence and an independent verifier. They use the existing implementation and verification service.
4. **A decided review is locked.** It is never edited, reopened or deleted. A new review replaces it, or it is voided with a reason. The first decision stays readable.
5. **The date a decision was taken and the date it was entered are two values.** Reports use the first. A decision entered from minutes names its decision makers apart from the person who recorded it, and counts only after a second person has confirmed it.
6. **Projects older than the governance effective date form their own group**, apart from exempt ones. They can be brought under review without their start being called a bypass.
7. **No project status change is ever blocked.** Reports and warnings show what is missing.
8. **The connected workflow is off until it is activated.** Until then every figure stays as it is today. Activation waits for the separate session on roles. Switching it off again removes neither the protection of decisions nor any record.
9. **Whether a project passed the gate in time and whether its approval is valid today are two answers.** A later replacement changes only the second.

One table is added. No report, module, card type, relationship or workflow engine is added.

## 2. Decisions of the owner

| No. | Decision | Where it applies |
|---|---|---|
| Q1 | Approval is refused until it is recorded whether the project needs EA review | 3.3 |
| Q2 | The governance effective date is deferred | 9; the setting stays empty |
| Q3 | Authorized decision makers decide in the platform; designated secretaries record documented committee decisions | 3.1, 8 |
| Q4 | A decision recorded afterwards needs independent confirmation | 8.2 |
| Q5 | Whether an earlier approval remains valid is stated explicitly | 6.2 |
| Q6 | A condition may be waived with a justification and the proper authority. Waived is not closed | 7 |
| Q7 | Decisions are protected on both metamodels | 6.1 |
| Q8 | Implementation plans and approval conditions stay separate | 7.3 |
| Q9 | Development starts now. 2.85.0 and this package are tested together in an authorized session | 15 |
| Q10 | Ratification of the mandatory gate is deferred | 14 |
| Q11 | Roles and permissions follow in a separate session | 13 |

Settled before: the board gives the one outcome (BD-1), a reviewed assessment is mandatory (BD-2), warnings come before blocking (BD-3), NORA stays unchanged (BD-10), WP-4 to WP-8 are deferred. Section 7.1 of the assessment is not approved.

**Corrections of the owner:** the closure figure counts closed conditions only among those that are due (7.4); past gate compliance is kept apart from the validity of an approval today (6.4, 12); projects that predate governance can come under review without a bypass (9); decision makers are kept apart from the recorder (8); activation and effective date are two audited settings (9.1); deactivation removes no protection and no record (5).

## 3. Proposed workflow

```mermaid
flowchart TD
  A[EA review need recorded] -->|Required| B[Assessment: Draft]
  A -->|Not required| X[Exempt, reason kept]
  P[Started before the effective date] --> Y[Predates governance]
  B --> C[Submitted]
  C -->|Returned| B
  C -->|Accepted by an independent reviewer| D[Reviewed]
  D --> E[Board review: Scheduled]
  E -->|Deferred| F[Deferred]
  F --> E
  F -->|Assessment returned| B
  E --> G[Approved]
  E --> H[Approved with conditions]
  E --> I[Rejected]
  H --> J[Conditions: completed, then verified independently]
  G -->|Project changes| K[New assessment and new review]
  H --> K
  I --> K
```

A review may be raised before the assessment is ready. Only the final approval waits for it.

### 3.1 Transitions of a board review

| From | To | Needs | Written |
|---|---|---|---|
| - | Scheduled | Title, subject | First history entry, also for a review raised from a requirement (GAP-18) |
| Scheduled, Deferred | Approved | Rules of 3.3; a reason | Review, assessment, history |
| Scheduled, Deferred | **Approved with conditions** (new) | Rules of 3.3; a reason; at least one complete condition | Review, assessment, conditions, their to-dos, history |
| Scheduled, Deferred | **Recorded** (new) | A decision taken outside the platform, entered with its makers, date and evidence. **It counts nowhere yet** | Review, history |
| Recorded | Approved, Approved with conditions, Rejected | Confirmation by another person than the recorder. All rules are checked again | As a direct decision |
| Recorded | Scheduled | Returned by the confirming person with a reason | Review, history |
| Scheduled, Deferred | Rejected | A reason. No assessment is needed: a rejection opens no door | Review, assessment if linked, history |
| Scheduled | Deferred | A reason and, as today, who caused the delay | Review, history. Optionally returns the assessment to *Draft* |
| Deferred | Scheduled | - | History |
| Any decided status | **None** | - | Replace or void it (section 6) |

- *Deferred* is still not a decision (D-35).
- A review keeps *Approved with conditions* after all its conditions are closed. The decision does not change; "3 of 3 conditions closed" is shown beside it.
- The new status is offered only where the connected workflow is active. Reviews of other subjects, and the NORA workspace, keep the statuses they have.

### 3.2 Transitions of a project assessment

| From | To | Change |
|---|---|---|
| Draft → Submitted → Reviewed | | None. Nine criteria, evidence and independence rules stay |
| Reviewed | Draft | **New.** Only when the board defers and returns it, with the reason. Today a reviewed assessment cannot go back |
| Reviewed | Approved, Conditional, Rejected | **Written by the board decision only**, for project alignment. Every other kind of assessment keeps its own approval step |
| Rejected | Draft | **Closed for project alignment.** Today a rejected assessment can be edited and submitted again, which clears its decision, date and reason from the record. *Start a new assessment from this one* copies the answers and keeps the original |
| Approved, Conditional | Superseded | One assessment in force for each project. Today the match also needs the same scope **text**, so two can be in force |

### 3.3 When the board may approve a project

| Project | Reviewed assessment | Result |
|---|---|---|
| Review required | Linked and *Reviewed* | May be approved. Plain approval is refused while a criterion is not aligned or not assessed (existing rule of GD-34); approval with conditions or rejection remains |
| Review required | Missing, draft or only submitted | **Refused**, with the step that is missing |
| Need not determined, a project that predates governance included | Any | **Refused** until somebody records whether review is needed (Q1) |
| Not required | None needed | May be approved, with a warning. If an assessment is linked, it must be reviewed |
| Subject is not a project, or no subject | - | As today |

These checks refuse a *board approval*. They never refuse a change of the project's own status.

### 3.4 Separation of duties

The server checks persons, not job titles, and an administrator gets no exception.

| Step | May not be the person who | Exists today |
|---|---|---|
| Review the assessment | prepared or submitted any part of it | Yes |
| Decide the review | prepared or reviewed the assessment | Yes, on the assessment; moves to the board step |
| Decide the review | raised the review | Yes |
| Verify a condition | owns, completed or submitted it | Yes (D-41); applied to conditions |
| Waive a condition | owns it | New |
| Confirm a recorded decision | entered it | New |
| Void a decision | took, entered or confirmed it | New |

If a secretary records the decision, the rules for deciding apply to the **named decision makers**, not to the secretary. A decision maker without an account is kept by name, and the record says that independence was not checked for that person.

## 4. What is reused

| Need | Reused |
|---|---|
| Assessment, criteria, independence, signatures | `architecture_assessments.py`, `assessment_governance.py` |
| Board review and its context | `arb.py`, `arb_reviews`, `ArchitectureReviewBoard.tsx` |
| To-dos, evidence, due date changes, submission, verification | `decision_implementation.py`, `decision_actions.py`, `DecisionImplementationPanel.tsx` |
| Append-only history | `governance_transitions` |
| Recording a decision taken elsewhere | The pattern of decision records: `decided_on`, `recorded_by`, `recorded_at` |
| Need for review | `ea_review_applicability_assessments` (D-37), unchanged |
| Approved exceptions | `standard_exceptions`; the assessment can already store one, only the field on the screen is missing (GAP-12) |
| Figures | `gate.py`, `value.py`, `indicators.py`, `executive/governance.py` |
| Read scope and hidden cards | `CardReadScope`; a review of a hidden project does not exist for the reader (D-30) |
| Audit log | `audit_log.record`, `event_bus` |

**One new service file, `services/arb_decisions.py`.** Today the board rules sit inside one route, and a second route creates reviews on its own. Raising, deciding, deferring, recording, replacing and voiding move into this one writer. It is a relocation of rules, not a second workflow.

## 5. WP-1: one connected project review

1. **Link.** An assessment names the board review that decides it. One review has at most one assessment. The review can be raised from the assessment, or the assessment chosen in the review. Both must be about the same project.
2. **One decision.** The board decision locks both rows, checks section 3.3, and writes review, assessment, conditions and history in one transaction. If one part fails, nothing is stored. The separate *Approve* step of a project assessment is refused with a pointer to the review.
3. **Board page.** It shows the assessment: status, preparer, reviewer, the nine criteria with result, evidence and exception, and the reviewer's note. Missing steps are listed before the decision, not after it. The assessment needs its own view permission; without it the page says that it is withheld.
4. **Project Alignment page.** It shows the board outcome, reason and conditions, and links to the review.
5. **Exception field.** An approved exception for the same card can be chosen in the assessment. The validity rules exist already.
6. **Activation.** An audited setting switches the connected workflow on and stores the date. It exists only on GovOrg workspaces, because project assessments exist only there.

**Reviews already open at activation** follow the new rules. Reviews decided before are not touched and need no assessment.

**Deactivation** only stops new links and the check for new reviews. Everything else stays: the lock on decided reviews and assessments, conditions and their verification, recorded decisions, history, and the rules of a review that already has an assessment.

## 6. WP-3: decision integrity

### 6.1 A decided review is locked

| Today | Planned |
|---|---|
| Title, subject, summary, notes and outcome can be changed after the decision | All refused after the decision (`409 review_decided`) |
| A rejected review can be approved with one click | Refused. A new review is needed |
| Any holder of `arb.manage` can delete it, with its actions and evidence | **A decided review cannot be deleted.** An undecided one still can, with a history entry |
| The reason is optional and not shown | Mandatory for every decision and deferral, and shown |
| An edit before the decision leaves no trace | Old and new values are kept |
| Two people can decide at the same moment | The second gets `409` and sees the first decision |
| Deleting a project for good leaves the review without a subject | Held, as decided assessments already are. The project can still be archived |
| The decider's name is lost when the account is deleted | A copy of the name is kept, as in assessments |

A test will also check that no other code writes the outcome of a review.

### 6.2 Correcting or changing a decision

| Case | What happens |
|---|---|
| **The project changed, or a rejected project comes back** | A new review names the earlier one. Whatever its outcome, the decider must state whether the earlier approval **remains valid** or is **no longer valid** (Q5). Nothing is assumed |
| **The decision was entered with a mistake** | A new record replaces it, marked *Correction*, with a reason. It is not counted as a second decision |
| **It should never have been entered** (wrong project, test) | *Voided* with a reason, by somebody who did not take, enter or confirm it. It stays readable, counts nowhere, and cannot be restored. A decision it had replaced is in force again |

The assessment suggested *reopening* a decided review. Replacement is proposed instead, because reopening would overwrite the outcome that this package protects.

Open conditions of a replaced decision end as *Replaced* and are listed in the new review, where they can be taken over. None disappears silently.

### 6.3 Board details

Committee, meeting date, participants, minutes reference and evidence. Evidence cites documents and files of the project card, or a reference such as a letter number, as decision actions do (D-41). No second file store is added.

### 6.4 Two questions about a decision

| Question | Answered from | Changed by a later replacement? |
|---|---|---|
| Did the project pass the gate with a valid approval? | The decisions in force **on the start date** | **No** |
| Does the project have a valid approval today? | The decisions in force now | Yes |

A replaced decision keeps the day from which it is replaced. A corrected or voided one never counted, so it leaves both answers: that is a correction of the record, not a change of the past.

### 6.5 Screen

The server says which actions the reader may use, and only those are shown. A refused step always gives its reason (GAP-20). The page shows the reason, the history, and for a replaced decision a link in both directions.

## 7. WP-2: approval conditions

### 7.1 The record

| Value | Rule |
|---|---|
| Condition text | Mandatory; frozen with the decision |
| Evidence that will show it is met | Mandatory |
| Owner | Mandatory; a platform user, who receives a to-do. An outside party is named in the text |
| Due date | Mandatory. A later change needs a reason; the original date is kept (D-41) |
| Assessment criterion | Optional link to the criterion it comes from |

### 7.2 States

| State | Meaning | Source |
|---|---|---|
| Open | Work not submitted | Existing implementation state |
| Overdue | Open or submitted after the due date | Calculated, never stored |
| Awaiting verification | Owner submitted it with a note and at least one piece of evidence | Existing |
| Closed | Verified by an independent person with a written confirmation | Existing |
| Returned | Verifier sent it back with a reason; open again | Existing |
| Waived | No longer required, by the authority that may decide, with a reason. **Never counted as closed** | New |
| Replaced | The decision was replaced or voided | Calculated |

### 7.3 How it uses the existing service

Conditions become a third kind of decision in `decision_implementation.py`, beside decision records and board reviews. Recording a condition creates its implementation record, due date and one to-do. Completion, submission, verification, due date changes and history then run through the existing code.

They cannot simply be actions of the board review, because that service verifies a decision **as a whole**. Closure of each condition could then not be shown.

The implementation plan of the board review itself stays as it is. GOV-05 and the implementation queue leave conditions out, so nothing is counted twice.

### 7.4 The closure figure (FC05-24-R02)

**Conditions that are due and verified as closed ÷ conditions due**, on the report date. The numerator is always part of the denominator.

- Due means that the **original** due date has passed, so moving a date does not improve the figure.
- Nothing due reads *Not applicable*, never 0% or 100%.
- A condition closed before its due date enters both sides on the day it falls due. Until then it is shown as *closed before the due date*.
- Beside it: overdue, awaiting verification, closed on time, waived, not yet due.
- Conditions entered after the event count for closure but not for *on time*.
- Conditions that exist only as text are listed as *Not tracked* and are outside the figure.

## 8. Historical decisions

### 8.1 Two dates

| Value | Meaning | Used for |
|---|---|---|
| **Decision date** (`decided_on`, new) | The day the board decided | Gate, on time or late, order of decisions, activity of a period |
| **Entry time** (`decided_at`, existing) and the history | When it was entered in Turbo EA, set by the system and not editable | Audit, "entered N days later" |

A decision that a person takes in the platform has both on the same day. A decision entered from minutes, whether last week's or last year's, is marked **Recorded**. It keeps apart: the committee and its decision makers, the person who recorded it, and the person who confirmed it.

### 8.2 Rules for a recorded decision

- **It counts only after another person has confirmed it (Q4).** Until then the review reads *Recorded, not confirmed* and is a review in progress in every report.
- Decision date not in the future and not before a replaced decision; the committee or decision makers; the reason; and at least one piece of evidence.
- **Dated before activation:** it needs no assessment, because none may be invented. It reads *No reviewed assessment on record*.
- **Dated on or after activation:** it must meet section 3.3, and the assessment must have been reviewed by the decision date. Recording is then no way around the workflow.
- Conditions of the past are recorded with their real due dates. If they are already met, evidence is attached and verified now. The verification date is the real one.
- Nothing is created automatically, not even for the records of the test environment.

This agrees with D-34, which forbids *manufacturing* a historical decision. Recording a documented one with its source does not manufacture it.

### 8.3 Effect on time figures

| Figure | Recorded decisions |
|---|---|
| Gate, on time or late | Decision date |
| GOV-07 time to decide | **Left out** and counted as *recorded later*; entry minutes are not processing time |
| GOV-05 implementation on time | **Left out** and counted apart, so a closed period does not change afterwards |
| Stored daily and verified values | Never recalculated |

### 8.4 Existing records

| Record | At the upgrade |
|---|---|
| Reviews already decided | Unchanged and locked. `decided_on` stays **empty**: nobody recorded it. Reports use the entry date, as today, and mark it *entry date* |
| Conditional assessments with text conditions | Stay text, *Not tracked* |
| Projects decided differently in the two records | Both stay. Reports keep today's reading and add a warning *Outcomes differ* |

An authorised person can correct a wrong date with a *Correction* (6.2).

Read-only check of the GovOrg test environment, sample data: 7 reviews, all about projects, and 5 of them decided. *Unified Case and Permit Platform Delivery* has two outcomes, approved by the board and conditional in the assessment. *Digital Complaint Handling* was approved without an assessment. All decision dates are the day the data was loaded. The NORA workspace has 14 reviews with the four existing statuses, so the new status check fits both databases.

## 9. Projects that predate governance

| State | Meaning | Source |
|---|---|---|
| **Exempt** | Somebody decided, with a reason, that no EA review is needed | Recorded decision (D-37) |
| **Predates governance** (new) | It started before the effective date | Calculated from the start date and the setting |
| **Undetermined** | Nobody has decided, or the start date is missing | As today |

A project predates governance when its **start date is before the effective date** and its status shows that work began: active, suspended or completed. Order of evaluation:

1. *Not required* on record: **Exempt**.
2. *Required* on record: the project is subject to today's review requirements and counts for review coverage as usual. The **gate** still reads *Predates governance*: its start is never late and never a bypass.
3. No record, and it predates: **Predates governance**.
4. Otherwise **Undetermined**.

Consequences:

- The group is outside the denominators of compliance and coverage, and its size is always shown. It is never a bypass.
- It is not stored on the project, so correcting a start date corrects the state. The card history keeps the change. The report shows the start date beside each project, because moving it back would also move a project into this group.
- A project planned before the effective date but not started follows the normal workflow.
- While no effective date is set, the group does not exist and today's figures stay.

### 9.1 Two settings

| Setting | Meaning | Kept with it |
|---|---|---|
| **Activation of the connected workflow** | Technical: from when the platform applies the rules | Every switch on and off, with date, person and reason |
| **Governance effective date** | Formal: from when EA governance applies, with its basis | Every change, with date, person and reason |

Neither sets or implies the other. Both are written to the security and admin log. The activation belongs to one installation and is not copied by the workspace transfer; the effective date is.

## 10. Database changes

Three additive migrations, from the next free number (today `1208`). Nothing is filled in from guesses.

| Migration | Change |
|---|---|
| 1, decision integrity | `arb_reviews`: `decided_on`, `origin`, `decision_makers`, `recorded_by`, `recorded_at`, `confirmed_by`, `confirmed_at`, `committee`, `meeting_date`, `participants`, `minutes_reference`, `decision_evidence`, `proposed`, `supersedes_id`, `supersede_kind`, `earlier_approval`, `replaced_on`, `replaced_kind`, `voided_at`, `voided_by`, `void_reason`. Status check with the four existing values, `conditional` and `recorded` |
| 2, link | `architecture_assessments.arb_review_id`, unique, optional. Deleting an undecided review clears it |
| 3, conditions | Table `arb_conditions`: `review_id`, `position`, `text`, `evidence_required`, `criterion`, `owner_id`, `due_date`, `waived_at`, `waived_by`, `waive_reason`. Kind `arb_cond` in `decision_implementations` and `todos`; instrument `condition` in `governance_transitions` |

- The link sits on the assessment, because the workspace transfer loads reviews before assessments. The other direction would break an import.
- `arb_cond` has eight characters, the length of the existing columns, so they need no change.
- Whether a decision is in force is **calculated** from its replacement and void marks. These marks are all that is ever added to a decided row; its outcome, reason, dates and people are never rewritten.
- The two settings go into the application settings under two keys. No migration.
- `ea_review_applicability_assessments` is not changed.
- **Workspace transfer:** new columns, the self-reference of `arb_reviews`, the condition table and the card references inside the evidence must be covered.
- **Going back:** the migrations can be reverted while no new kind of record exists. After that, the way back is to switch the workflow off, or the backup taken before the upgrade. A downgrade that would lose decisions refuses to run.

## 11. API changes

Existing paths stay. English texts and Arabic through the usual translation step.

| Route | Change |
|---|---|
| `GET /arb`, `GET /arb/{id}` | Adds decision date, origin, in force, replaced by, conditions, linked assessment, warnings, and the actions this reader may use |
| `POST /arb` | Optional assessment and earlier review |
| `PATCH /arb/{id}` | Undecided reviews only. A status sent here runs through the same rules as the routes below |
| `DELETE /arb/{id}` | Undecided reviews only |
| `POST /arb/{id}/decide` | **New.** Outcome, reason, board details, conditions |
| `POST /arb/{id}/defer` | **New.** Reason, cause, optional return of the assessment |
| `POST /arb/{id}/record` | **New.** A decision taken elsewhere, with its date and evidence |
| `POST /arb/{id}/confirm` | **New.** Confirms a recorded decision, or returns it with a reason |
| `POST /arb/{id}/void` | **New.** Reason |
| `GET /arb/{id}/history` | **New.** Transitions, edits, earlier and later decisions |
| `PUT /arb/{id}/assessment` | **New.** Link or unlink before the decision |
| `/arb_cond/{id}/implementation…`, `/actions…` | The **existing** action, submission, verification and due date routes, registered for the third kind |
| `POST /arb/{id}/conditions/{condition}/waive` | **New.** Reason |
| `POST /architecture-assessments/{id}/decide` | Project alignment: `409 decided_by_board` when the workflow is active. Other kinds unchanged |
| `POST /architecture-assessments/{id}/new-version` | **New**, project alignment only. Copies the answers of a decided assessment into a draft |
| `POST /ea-requirements/{id}/raise-review` | Uses the common writer |
| `GET /settings/project-governance`, `PATCH …/activation`, `PATCH …/effective-date` | **New.** Two settings, each with a reason |

New refusals: `review_decided`, `reason_required`, `assessment_required`, `assessment_not_reviewed`, `applicability_undetermined`, `unresolved_findings`, `conditions_required`, `not_independent`, `decision_evidence_required`, `decided_by_board`. Each has a readable message in the screen.

Reasons and evidence follow today's rules: decision reasons for readers of the review; delay reasons, evidence and verification notes for the people involved (I-37, I-48).

## 12. Impact on reports

**The rule "approved" is written separately in eight backend files besides the board itself, and in one screen**: `ea_applicability.py`, `gate.py`, `value.py`, `executive/governance.py`, `decision_implementation.py`, `benefits.py`, `risk_governance.py`, `ea_requirements.py` and `BenefitFormDialog.tsx`. With a second approving status, each must give the same answer. One shared definition replaces them: *approved* or *approved with conditions*, and in force.

| Place | Today | Change |
|---|---|---|
| **EA Value**, outcome | Combines board status and alignment | Board outcome when both are linked; old records keep today's reading |
| EA Value, conditions | Text of the latest conditional assessment | Condition list with state, and the closure figure |
| EA Value, alignment coverage | Latest decided assessment, rejected ones included | Unchanged rule; the assessment now carries the board outcome |
| **Mandatory gate** (MR4) | Entry date of the review | Judged on the start date by decision date; new state *Predates governance*; a later replacement changes nothing. The validity of the approval today is a column of its own |
| GOV-01 review coverage | Any approved review, ever | Approved or conditional **and in force**. New definition version `GOV-01@3`; stored values stay |
| GOV-09 delivery comparison | Four groups | Fifth group, shown apart and not compared |
| GOV-05 implementation | Approved reviews | Adds conditional ones; leaves out conditions and recorded decisions, with their number |
| GOV-07 time to decide | First approve or reject entry | Adds conditional; leaves out recorded, corrected and voided ones |
| Decision activity | By entry date | By decision date; conditional shown apart |
| Executive decisions, pending | Scheduled and deferred | Unchanged; replaced and voided are never pending |
| Executive, bypasses (MR6) | From the gate | Follows the gate |
| Implementation queue | Approved reviews | Adds conditional reviews; conditions are listed under their review |
| Benefits | May cite an approved review | A conditional one too. An existing link to a replaced decision stays and is marked |
| Risks linked to a review | *Approved* mark | The shared definition |
| Requirement journey | *Decided* mark | Adds conditional |
| Project Alignment, print and Excel | Assessment outcome | Adds the board decision and conditions |
| Exceptions, gaps, principles, decision records | - | Unchanged |
| NORA dashboards, documents, NEA Evidence Pack | - | Unchanged |

**New warnings, no new report**, in EA Value and on the board page: required review without an assessment; decision without a reviewed assessment; outcomes differ; condition overdue; started without approval; *Exempt* although the board has decided (as *Open Data Service* in the test data).

**Check of today's figures.** With the workflow off, no effective date and no new record, every figure equals 2.85.0.

## 13. Permission capabilities for the separate session

**Nothing is assigned here.** Four new keys are registered without any holder: `arb.decide`, `arb.record_decision`, `arb.confirm_record` and `arb.void_decision`. Like the approval of assessments, they count only when granted by name, so the administrator does not hold them either. No role is changed.

| Capability | Covers | Today |
|---|---|---|
| Raise and edit an undecided review | Raise, link the assessment, delete before the decision | `arb.manage` |
| **Decide a review** | Approve, with conditions, reject, defer, waive a condition | `arb.manage`, together with raising. **Proposed as a separate key.** Alternative: reuse `governance.approve_step`, which also approves targets and gap closures |
| **Record a decision taken elsewhere** | Section 8, for designated secretaries | Does not exist for reviews; `adr.record` does for decision records |
| **Confirm a recorded decision** | Section 8.2 | Does not exist |
| **Void a decision** | Section 6.2 | Does not exist |
| Manage conditions after the decision | Change owner or due date | Implementation part of `arb.manage` |
| Verify a condition | Independent verification | `governance.verify_implementation`, unchanged |
| Prepare; review an assessment | Unchanged | `assessments.manage`; `assessments.review` |
| Record whether review is needed | Unchanged | `governance.assess_applicability` |
| Set activation and effective date | Section 9.1 | `admin.settings`, or a key of its own |

For the session to decide: who holds each capability; whether administrators are excluded from deciding, as they are for assessments; committee membership and quorum; delegation; whether a project's own manager may take part.

**Until then.** The locks of section 6.1 can work without any role change: they only refuse what nobody should do. Recording and voiding stay unavailable, because nobody holds the capability. Before activation, `arb.manage` decides as today. Activation is refused while nobody holds the deciding capability.

## 14. Approved decisions that need amendment

The new texts are in the registers as GD-46 to GD-49 and in the amendments of 27 December 2026 in the executive decision log.

| Decision | Now | Proposed amendment |
|---|---|---|
| **D-37**, with I-58, I-59, I-60, I-61 | A required review is completed by an approved board review. Four groups. "No additional approval workflow" | Completed by a board decision **in force**, approved or with conditions; after activation it rests on a reviewed assessment. Fifth group *Predates governance*. No approval step is added: two become one. The append-only table is unchanged |
| **GD-32** | Shared assessments are reviewed and then decided by somebody who took part in neither | For project alignment, that decision **is** the board decision. A rejected project assessment is final, and a new one starts. Other kinds unchanged. Independence unchanged |
| **GD-35** | On time when approved by the start date; outcomes listed | Uses the decision date. The board gives the outcome. Adds *Predates governance* |
| I-12 | `decided_at` is the latest decision date and is overwritten | Never overwritten after a decision. The decision date is a separate value |
| D-41, with I-42 to I-47 | Two kinds of decision; GOV-05 counts approved decisions | Conditions are a third kind, verified one by one and outside GOV-05. Conditional reviews can be implemented. Recorded deadlines are outside the on-time rate |
| D-35, I-37 | History and reasons | Clarified: replacement, correction and void are kept in the history |
| D-43 | A benefit cites an approved decision | Clarified: a conditional approval counts |
| MR4, reporting plan section 6 | "No condition workflow is built"; "Later" | Replaced by WP-2 |

**Unchanged:** D-13 (actions need owner, due date and evidence), D-20, D-30, D-32 (implemented only when verified), D-34 (nothing invented), D-39, D-40 (exceptions; the board is stricter, because a decided review is never deleted), GD-33, GD-34.

Reporting rule 2, the project start as the mandatory gate, is still a *proposal*. Its ratification is deferred (Q10); compliance keeps its label *Proposed rule* until then.

## 15. Implementation steps

WP-3 comes first, because WP-1 and WP-2 write through its service.

| Step | Package | Content | Size | Depends on |
|---|---|---|---|---|
| G1 | WP-3 | One writer for reviews; lock; mandatory reasons; history; allowed actions; error messages; first history entry; held projects | M | - |
| G2 | WP-3 | Decision date, recorded decisions and their confirmation, board details, replacement, correction, void | M | G1 |
| G3 | WP-1 | Link, conditional status, one decision, checks of 3.3, new version, exception field, activation | L | G2 |
| G4 | WP-2 | Condition table, third kind, closure, waiver, screen | M | G3 |
| G5 | WP-3 | Effective date and *Predates governance* | S | G1 |
| G6 | All | Shared definition of *approved*, reports, warnings, GOV-01 version | M | G3 to G5 |
| G7 | All | Manual, translation, API description, transfer, decision registers, changelog | S | G6 |

G3, G4 and G6 are delivered together: a conditional approval without conditions, or one that reports do not count, must never exist. Everything is one local package with separate commits. Nothing is pushed, deployed or activated without the owner's word.

**Activation, later and separate:** roles approved and assigned; effective date set; rule 2 ratified; warnings reviewed; historical decisions entered; workflow switched on.

## 16. Acceptance criteria

| No. | Accepted when |
|---|---|
| **WP-1** | |
| A1 | A project has the same outcome on the board page, in Project Alignment, EA Value, the gate and the Executive Dashboard |
| A2 | Approving a project that needs review is refused without an independently reviewed assessment, by screen and by API, also for an administrator |
| A3 | Plain approval is refused while a criterion is not aligned or not assessed |
| A4 | The preparer, the reviewer and the person who raised the review cannot decide it |
| A5 | A failed decision leaves review, assessment and conditions unchanged |
| A6 | A project assessment cannot be decided outside the board; every other kind can, as before |
| **WP-2** | |
| B1 | An approval with conditions is refused without a complete condition |
| B2 | Each condition has a to-do for its owner and closes only by independent verification with evidence |
| B3 | An overdue condition is visible in EA Value and on the board page |
| B4 | The closure figure follows FC05-24-R02; nothing due reads *Not applicable*; waived is not closed; a moved date changes nothing |
| B5 | GOV-05 does not change because conditions exist |
| **WP-3** | |
| C1 | No value of a decided review can be changed or deleted by screen or API |
| C2 | Every decision shows reason, decider, decision date, entry date and history |
| C3 | A replaced, corrected or voided decision stays readable and is counted once or not at all, as described |
| C4 | A decision of 10 March entered in December counts as 10 March at the gate, shows its entry date, and does not enter GOV-07 or GOV-05 |
| C5 | A recorded decision dated after activation cannot avoid the assessment, and no recorded decision counts before another person has confirmed it |
| C6 | A project that started before the effective date is *Predates governance*: neither exempt, undetermined nor a bypass. Once review is required it counts for coverage, and its gate state stays the same |
| C7 | Replacing an approval after the start changes its validity today, not the gate result |
| C8 | A replacement decision without a statement on the earlier approval is refused |
| C9 | After deactivation decided reviews are still locked, and conditions can still be completed and verified |
| **All** | |
| D1 | With the workflow off and no date set, every figure equals 2.85.0 |
| D2 | No project status change is refused |
| D3 | No role, permission assignment or existing record is changed by the upgrade |
| D4 | Hidden projects appear in no row or count; exceptions, decision records, NORA functions and other assessments work as before |
| D5 | English and Arabic, light and dark, export and print, transfer to a second workspace and back |

**Tests** are written with each step and run only in a session the owner opens for testing. They extend the existing files for the board, decision actions, applicability, gate, EA Value, executive figures, transitions, read scope and transfer. The sensitive cases are the matrix of 3.3, every pair of persons in 3.4, two people deciding at once, and one case for each file named in section 12.

## 17. Risks

| Risk | Treatment |
|---|---|
| A place that reads *approved* is missed and a conditional project looks unapproved | One shared definition; a test that finds direct comparisons |
| The workflow is activated before roles exist, and nobody can decide | Activation is refused |
| Too few people for preparer, reviewer, decider and verifier: up to four different persons | Role session. Verifying may be done by the decider if not involved in the work (D-41) |
| Recording past decisions improves the figures without proof | Mandatory evidence, a second person, visible mark, own count |
| Start dates are moved to reach *Predates governance* | Shown in the report; card history |
| The lock surprises current users of the board | It is described in the manual and the changelog |
| Two untested packages lie on top of each other | Accepted by the owner (Q9); one joint testing session. The commits stay separate |

## 18. Remaining decisions

| Decision | Needed for |
|---|---|
| The governance effective date and its formal basis (Q2) | *Predates governance* |
| Ratification of the mandatory gate (Q10) | Reporting compliance to management |
| Holders of the four new capabilities; committee membership, quorum and delegation; whether a project's own manager may take part (Q11) | Recording, confirming, voiding, activation |
| A time for the joint testing session (Q9) | Acceptance of 2.85.0 and of this package |

## 19. Not in scope

Notifications and reminders beyond the existing to-dos (WP-4), project intake (WP-5), exceptions beyond technology and escalation (WP-6), NORA documents and evidence automation (WP-7 and WP-8, deferred), role changes, blocking of project status changes, committee membership and quorum.

## 20. What was built

27 December 2026, version 2.86.0, database migrations `1208` to `1210`, on the branch `fix/reporting-integrity-mr1`, published with a pull request to `main`. **G1 to G7 are implemented. When it was published, no test of them had run and nothing had been tried in a browser or on a database.** The first run is the CI of the pull request. The connected workflow is inactive, no effective date is set, no role was changed.

| Step | Built | Commit |
|---|---|---|
| G1, G2 | One writer for reviews, lock, reasons, history, two dates, recorded decisions with confirmation, replacement, correction, void | `18056a77b` |
| G3 to G6, server | One decision for review and assessment, conditions, effective date, one definition of *approved* in every report, warnings | `635b966f8` |
| G1 to G6, screens | Board page, decision dialog, conditions, links from Project Alignment, EA Value, Executive governance, two settings | `745beb6e6` |
| G7 | Manual, Arabic, API description, transfer, registers, changelog | The commit with this section |

**Where things are.** Board page `/arb`, a single review `/arb?review=<id>`; *Settings, Governance of projects*; *Reports, Project Architecture Alignment* and *EA Value*. Rules for later changes: [`.claude/rules/arb-governance.md`](../../.claude/rules/arb-governance.md).

**Visible at once, without activation:** decided reviews are locked and every decision needs a reason, on both metamodels. A rejected project assessment continues in a new version. Everything else waits for the activation, the effective date or the permissions of section 13.

### Checks done

Lint and types of backend and frontend, the production build, the API description (no difference), the three migrations rendered as SQL, the metamodel build (content unchanged), and the Arabic texts (no gap).

### Outstanding verification

| What | How |
|---|---|
| All automated tests, for 2.85.0 and 2.86.0. The new ones of 2.86.0 were written and had **never run** when the branch was published, so some may need correction themselves | CI of the pull request, then the testing session of the owner |
| Page snapshots of three reports. They were out of date before this package; *EA Value* has two more columns now | `npx vitest run src/features/govorg-reports -u`, then read the difference |
| Migrations `1208` to `1210` on a copy of real data, up and down | Testing session |
| Two people deciding the same review at once | Testing session |
| Every screen, in English and Arabic, light and dark; print and export | Browser review with the criteria of section 16 |
| D1: with the workflow off, every figure equals 2.85.0 | Compare both versions on the same data |
| Transfer to a second workspace and back | Testing session |
| The manual, `mkdocs build --strict` | MkDocs is not installed on this computer |
| Scan for real organization names | `python scripts/sanitize/scan.py tree`. The private list of names is not on this computer; only the generic rules ran |
| Mutation score of the changed lines | CI of the pull request |

### Roles and permissions

The [assessment of roles and permissions](../../EA-Roles-and-Permissions-Assessment.md) of version 2.86.0 is delivered. It is documentation only: nothing in it is implemented or approved. Its decisions D-01 to D-20 are for the owner. It recommends that the workflow is activated only after its packages 1 to 5.

### Limits

- Evidence of a board decision is entered as a reference in text. The API also accepts a document or file of a linked card; the screen does not offer it yet.
- The history of a review shows reasons only to those who may read them (I-37).
- Open conditions are taken over into a new decision by a button, never on their own.
