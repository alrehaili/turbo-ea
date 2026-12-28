# EA management and governance reporting: baseline and plan

27 December 2026, baseline of version 2.84.1 (`main` at `1b18617fb`). Reconciles the read-only UI review of the same day with the source code and the live local database.

> **MR1 to MR6 are implemented on the branch `fix/reporting-integrity-mr1` (2.85.0) as one package. It is published together with 2.86.0 in one pull request to `main`. The regression run is the CI of that pull request; the owner's browser review is open.** Section 13 has the result of MR2 to MR6 and the acceptance checklist for the whole package. Section 12 holds what the independent UI review of the GovOrg reports changed, the result of MR1 and its acceptance steps. Sections 2 to 4 describe the state before MR1.

The work packages of the brief are called **MR0 to MR6** here, because WP1 to WP3 already name the production readiness work.

## 1. Main result

1. **The reviewed workspace does not run the GovOrg metamodel.** It holds the older NORA metamodel with the NexaTech sample data (`frameworkProfile = nora`). Its start log says that this metamodel is left as it is (GD-37). On such a workspace every GovOrg report is hidden and its API answers 404. Several capabilities the review calls missing exist and can only be seen on a GovOrg workspace.
2. **Eleven defects are confirmed** (section 3) and corrected by MR1. Three of them, D9 to D11, came from the independent review of the GovOrg reports.
3. **Much of MR2 to MR5 exists on GovOrg.** What is missing is mostly the reverse view (from capability or unit to objective), the link from a digitalization gap to a project, and the test whether a project has passed its gate.
4. **No metamodel change is needed** for the proposed scope. Figures without a source are shown as *Not available* or *Not recorded*.

## 1a. GovOrg test environment

Installed on 27 December 2026 for the owner's browser review. It stands beside the NORA workspace and shares nothing with it but the images.

| | GovOrg test environment | NORA workspace, kept for comparison |
|---|---|---|
| Address | `http://127.0.0.1:8930`, this computer only | `http://localhost:8920` |
| Compose project | `turboea-govorg` | `turboea` |
| Database and volumes | Own, new and empty at installation | Unchanged: 491 cards, 992 relationships, 10 users, 89 events before and after |
| Commit | `1b18617fb` at first; now the images `govorg-uat-2.85.0`, built from `fix/reporting-integrity-mr1` | `1b18617fb` (2.84.1) |
| Version, last migration | 2.85.0, `1207` | 2.84.1, `1207` |
| Metamodel | **GovOrg 1.6.0** (FC06.1): 55 building blocks, 472 relationship types, no update pending, no local change | NORA |

Use the two addresses as written. With the same host name, signing in to one would sign out of the other.

The settings, the passwords and the loader are in a folder outside the repository, `turbo-ea-govorg-uat`. No password belongs in this public repository.

**Data set.** The operational UAT data set of Phase 2, the most complete one there is. It was removed from the repository before the release and was taken from the history (`a3ba99b9c`), unchanged and with its neutral names. It went in through the API, each step as the person who would do it: 0 refusals.

| Content | Count |
|---|---|
| Cards | 125 in all 55 building blocks: 101 approved, 16 draft, 5 in review, 2 returned, 1 changed after approval |
| Architecture state | 118 current, 6 target, 1 transition |
| Relationships, users | 415; 10, the administrator included |
| Capabilities, objectives, KPIs, units | 10, 4, 8, 5 |
| Processes by automation level | 0: 1, 1: 1, 3: 2, not recorded: 2 |
| Government services by automation level | 1: 1, 3: 2, 4: 1, not assessed: 1, not recorded: 1 |
| Projects | 9: 4 active, 1 approved, 1 proposed, 1 suspended, 1 completed, 1 cancelled |
| Board reviews | 7: 4 approved, 1 rejected, 1 deferred, 1 scheduled |
| Review applicability | 7 projects assessed: 6 required, 1 not required |
| Standards, exceptions | 4; 4 exceptions: 2 approved, 1 requested, 1 rejected |
| Project alignment assessments | 6: 2 approved, 1 conditional, 1 reviewed, 1 submitted, 1 draft |
| Capability gaps, risks, evidence packs | 3, 5, 2 |

**Checked** in an automated browser as the administrator: all 58 reports of *All Reports* and 19 more pages (dashboard, the executive pages, review board, standards, GRC, benefits, layers, projects, processes) opened. No server error, no script error. The one refused request is the View Library asking for a conformance policy, and none is active. Project Alignment answers for all 9 projects and Service Traceability for all 6 services. The executive's sign-in works. Whether each figure is right was **not** checked; that is the owner's review.

**What the data set cannot show**

| Missing | So this cannot be seen |
|---|---|
| Expired, submitted or remediated exceptions | D1. Use the NORA workspace, or let an exception expire |
| Projects without a start that went ahead after a rejection, objectives without a project, processes at levels 2 and 4 | These cases of MR2 to MR4 |
| History before the day of loading | Earlier periods; turnaround is 0 days |
| Process diagrams, rationalization decisions | Those pages are empty |

## 2. Baseline

### Installed version

| Observation | Finding |
|---|---|
| Running now | 2.84.1, in the API and in the account menu's source (`VERSION`) |
| During the review | Images of 2.83.0 ran until the update to 2.84.1 on the same day. Which one the reviewer saw depends on the time |
| "Update available" 2.250.1 | A release of the **original** project, whose numbers are unrelated. Until 2.84.0 the check asked that project. 2.84.1 asks this repository, but the old answer stays stored (defect D7) |

### Capability reconciliation

"On NORA" is the reviewed workspace. *GovOrg only* means hidden elsewhere by design.

| Report | Route and page | Calculation | On NORA | On GovOrg | Classification |
|---|---|---|---|---|---|
| Strategy Contribution | `/reports/strategy-cascade`, `StrategyContributionReport.tsx` | `govorg_reports/strategy.py` `contribution` | Not available (404) | Available, and found in the menu under its name | Available; wrong pointer on NORA (D2) |
| Strategy Cascade | `/reports/strategy-cascade`, `StrategyCascadeReport.tsx` | `reports.py` `strategy_cascade_report` | Available, lists unaligned initiatives | Replaced by Strategy Contribution | Available |
| Executive Strategy Map | `/reports/strategy-map`, `ExecutiveStrategyMap.tsx` | `strategy_map_service.py` | Available, names a report that is not there (D2) | Available | Available, wrong pointer |
| Process Landscape Map (*Process Map*) | `/reports/process-map`, `ProcessMapReport.tsx` | `bpm_reports.py` `/reports/bpm/process-map`; colours in the page | Automation heatmap defective (D3) | Automation heatmap defective (D3) | Defective |
| Service Catalogue | `/reports/service-catalogue`, `ServiceCatalogueReport.tsx` | Card list | Empty: 0 Government Services | Available | Data-dependent |
| Service and process digitization | `/reports/digitization`, `ServiceDigitizationReport.tsx` | `govorg_reports/digitization.py` | GovOrg only | Available: levels, owners, applications, channels | Partial (MR3) |
| Project Alignment | `/reports/project-alignment`, `ProjectAlignmentReport.tsx` | `govorg_reports/change.py` `alignment` | GovOrg only | Available, one project at a time | Partial (MR4) |
| EA Value | `/reports/executive-value`, `ExecutiveValueReport.tsx` | `govorg_reports/value.py` | GovOrg only | Available: review outcome of every project | Partial (MR4) |
| Capability Coverage | `/reports/capability-coverage` | `strategy.py` `capabilities` | GovOrg only | Available: realization, not strategic alignment | Partial (MR2) |
| Architecture Review Board | `/arb`, `ArchitectureReviewBoard.tsx` | `api/v1/arb.py` | Available | Available | Available |
| Executive Governance | `/?tab=executive&page=governance` | `executive/governance.py`, `ea_applicability.py` | Available | Available | Available |
| Exception & Waiver Matrix | `/reports/exceptions-waivers`, `ExceptionWaiverMatrix.tsx` | **In the page itself** | Defective | Defective | Defective (D1) |
| Technology Standards exceptions | `/tech-standards` | `tech_standards.py` `_exception_dict` | Available, correct | Available, correct | Available; the canonical source |
| Current vs Target | `/reports/current-vs-target`, `CurrentVsTargetComparison.tsx` | **In the page itself** | Different scope (D4, D5) | Different scope (D4, D5) | Defective |
| Gap Analysis | `/reports/gap-analysis`, `GapAnalysisReport.tsx` | `reports.py` `gap_analysis_report`, `gap_scope.py` | Available | Replaced by `architecture_changes` in `change.py` | Partial (MR5) |
| Gap Summary | `/reports/gap-summary`, `GapSummaryReport.tsx` | `/reports/gap-analysis`; priority **in the page** | Available | Uses another calculation than Gap Analysis (D6) | Partial |
| Initiative-to-Gap Traceability | `/reports/initiative-gap-traceability` | `/reports/gap-analysis` | Available | As Gap Summary (D6) | Partial: does not list the gaps nobody closes, although its description says so |
| Executive Dashboard | `/?tab=executive` | `api/v1/executive_overview.py`, `services/executive/` | Available | Available | Available; service tile waits for D-08 and D-09 |

No report of the brief is obsolete. All need `reports.ea_dashboard` or their own permission, and all apply the card read scope on the server.

### FC05 requirements

The originals are in `docs/GovOrg-EA-Metamodel-FC06-Implementation-Specification.json`, section `fc05/catalog`. All are marked "proposed; design only".

| ID | Requirement | State |
|---|---|---|
| FC05-06, service and process digitization (P1) | Maturity apart from automation 0 to 4; unknown is not 0; services and processes counted apart with numerator, denominator and assessed share; no score from an application or channel link; manual bottlenecks | Built in `digitization.py` (GD-38). Missing: projects, automation status by unit |
| FC05-11, standards, radar, exceptions, compliance (P0) | An expired or out-of-scope exception does not pass; exceptions shown apart from compliant; no assessment is never a green zero | Built in `deployment_compliance.py` and `standard_rules.py` (GD-33). **The matrix breaks this rule (D1)** |
| FC05-24, EA value and governance (P0) | Coverage of eligible projects by the required gate, unreviewed and late apart; condition closure; measured benefits apart from forecasts | Built in `value.py` (GD-35). Missing: condition closure and confirmed bypass |

## 3. Findings and root causes

### Confirmed defects

| ID | Priority | Defect | Root cause | Evidence |
|---|---|---|---|---|
| D1 | P1 | The matrix shows Apache Kafka (expired) as *Pending* and Anomaly Detection Service (remediation submitted, past expiry) as *Approved*, and leaves out three remediated exceptions | `statusFor` in the page has no case for `expired` and falls back to pending. It reads `remediation_submitted` as approved and ignores `past_expiry`. A filter drops `remediated` and `withdrawn` without saying so. The data source is right: matrix and register call the same API | Register: 9 = 2 approved, 1 expired, 1 submitted, 1 requested, 1 rejected, 3 remediated. Matrix: 6. Executive Governance: the same split as the register. `exceptionStatusReports.test.tsx` fixes the wrong reading as expected |
| D2 | P2 | On NORA the Strategy Map sends the reader to *Strategy Contribution*, a report that is not there | The text is the same for every metamodel. **Corrected on 27 December:** on GovOrg the menu entry is called *Strategy Contribution* and its search finds it. An earlier version of this document said otherwise | Text `strategyMap.scope`; menu searched in the browser on GovOrg |
| D3 | P1 | *New.* The automation heatmap of the Process Map leaves almost every automated process without a colour or a level | The page knows `manual`, `partially`, `fully`. NORA stores `manual`, `partiallyAutomated`, `fullyAutomated`; GovOrg stores `0` to `4`. The unit tests use the page's own wrong keys, so they pass | NORA: 33 of the 40 processes with a level are not recognized. **GovOrg, seen in the browser: all 6 processes show "—", although 4 have a level**; the legend shows Manual, Partially and Fully Automated |
| D4 | P2 | Current vs Target counts delivery work as an architecture element | The page counts every card with a state. The gap reports leave out initiatives and projects (`gap_scope.py`) | Two planned cards: the application *HR Target Platform* and the initiative *HR Replacement Delivery*. Hence 2 new here and 1 there |
| D5 | P2 | *New.* Current vs Target reads the *Succeeds* field the wrong way round | The field on the new card names the card it replaces, as Gap Analysis reads it. The page takes it as the card's own successor: it drops the new card from the target and keeps the old one | Found in code; no card uses the field here. `reportCounting.test.tsx` fixes this reading |
| D6 | P1 | *New.* On GovOrg, Gap Analysis (*Architecture Changes & Roadmap*) disagrees with Gap Summary and Traceability | Two calculations. `architecture_changes` also counts every card a project says it changes and leaves out cancelled projects; `/reports/gap-analysis` does neither | **Seen on GovOrg: 22 changes in one, 7 in the others.** The 15 more are current cards that a project says it changes |
| D7 | P2 | After the update to 2.84.1 the workspace still holds "2.250.1 available" of the original project | The stored answer is only replaced by a successful check. This repository has no published release yet, so the check fails and the old answer stays | `updateCheck` in the settings: error "Could not reach GitHub", latest 2.250.1 |
| D8 | P2 | *New.* The executive page and EA Value count different projects | EA Value leaves out cancelled projects, as the counting rules say; the executive review coverage includes them | GovOrg: 9 projects with 2 undetermined against 8 with 1. Requiring review (6) and completed (4) agree |
| D9 | P1 | *From the independent review.* The maturity heatmap of the Process Map is blank for all 6 GovOrg processes, although the digitization report shows a maturity for 4 | The page read the field `maturity` and its levels. GovOrg stores `processMaturity` with 1 to 5 | Seen on GovOrg |
| D10 | P1 | *From the independent review.* Project-to-Gap Traceability shows the kind of change (*introduces*, *retires*) as the status of the project, cuts gap names off, has no link to a card, and knows 2 projects with 7 gaps | The page printed the role of the link under "Status" and never read the project's own status. The number follows from D6 | GovOrg: 8 projects make the 22 changes |
| D11 | P1 | *From the independent review.* Gap Summary shows all 7 changes with priority *Low* | Calculated in the page from the state of the card and the number of linked projects. **No metamodel records a priority for a change** | The option list of `priority` exists on Project, AI Use Case and Step only |

The brief's gap figures are explained: *Current vs Target* counts as a gap only what is modified (0) and shows new elements apart (2). *Gap Analysis* counts every change to architecture elements (1), and *Gap Summary* lists the same one. After D4 the first shows 1 new element.

### Unsupported labels

These presented a guess as a fact. MR1 removed both.

- **Gap priority.** Gap Summary shows *Critical* and *High*, calculated from the kind of change and whether an initiative is linked. Nobody recorded a priority.
- **Exception risk.** The matrix calculates *High risk* from the expiry date and the mandate. It is urgency, not residual risk.

### Missing data, configuration and functionality

| Kind | Points |
|---|---|
| Missing data in this workspace | No Government Service. No pillar. 34 of 90 capabilities, 4 of 9 objectives (KPI) and 3 of 24 initiatives have no direct strategic link. None of the 7 organizational units has an objective; the 7 that have one are cards of the hidden type *Organization*. 3 of 43 processes have no automation level. Applicability undetermined for 13 of 24 initiatives |
| Missing configuration | The GovOrg metamodel (by design). No category under standards governance, so the compliance tile is not available |
| Missing definitions | D-08 and D-09 (digitalization source, eligible processes). Eligibility of capabilities for strategic coverage. A critical architecture gap |
| Missing functionality | Section 5 |

Counts are direct links only, read on 27 December 2026.

## 4. What is reused

| Need | Reuse |
|---|---|
| Exception lifecycle | `_exception_dict`, `WAIVER_ACTIVE_STATUSES`, `governance_transitions.py`; status labels of the standards page |
| Residual risk of an exception | The existing link between a risk and an exception (`risk_governance.py`), with the risk's residual level |
| Strategic paths | `objective_paths`, `descendants` and `children_of` in `strategy.py` |
| Digitalization | `digitization.report`; *Changes* links from Project to Business Process (REL-690) and Government Service (REL-691) with action, delivery status and evidence |
| Review state | `ea_applicability.classify`, `review_outcome` in `value.py`, project alignment assessments (GD-34) |
| Changes and gaps | `architecture_changes`, `gap_scope.py`, `architecture_gaps` with target, evidence and closure |
| Layers and units | `eaLayers()`, ownership relationships |
| Page, filters, export, print | `GovorgReport`, `parts.tsx`, `ReportShell`, `CardPicker`, `useApiQuery` |
| Executive figures | `services/executive/`, KPI targets, periods and drill-downs |

## 5. Work packages

MR1 is corrected for every metamodel where a defect applies. MR2 to MR6 are for GovOrg. Their scope was **revised on 27 December 2026** after the independent review, and again against the code as it is after MR1. The rules they need are in section 10 and wait for ratification.

### MR1: reporting integrity (P1), implemented

| Item | What was built |
|---|---|
| D1 | The matrix lists every exception with the status its register gives it, closed ones included, and says when a submitted remediation is past its date. The estimated risk is gone: the page shows the highest level of the open risks linked to the exception, else *Not recorded*, or *Not shown to your role* |
| D2 | NORA only: the Strategy Map refers to *Strategy Cascade* |
| D3, D9 | The Process Map reads the field, its levels, order and names from the metamodel. The lowest level is coloured. *Not Assessed* is named and uncoloured; "—" means nothing recorded. A cell has the shade of its level in the legend. Risk is not offered where no field holds it |
| D4, D5 | Current vs Target leaves projects and initiatives out and says how many. The card that succeeds stays, the one it succeeds goes. Its changes come from the shared calculation |
| D6, D10, D11 | **One calculation: `load_changes` in `gap_scope.py`.** Gap Analysis, Gap Summary, Traceability, Current vs Target, *Architecture Changes & Roadmap* and the NORA dashboard tile read it. A cancelled project makes no change. A change whose kind nobody recorded is *Change not recorded*. No priority is shown for a change. Traceability shows project status, project priority and kind of change apart, with full names and links |
| D7 | A stored release counts only if it is one of this repository. Notices about releases of the original project are marked as read. A repository without a release is reported as that, not as unreachable. Nothing was updated from the original project |
| D8 | One rule for current projects, `delivery_work.py`: cancelled ones are left out and their number is shown. Reviews and decisions that took place stay counted as events. The indicator GOV-01 has version 2, because its population changed; earlier stored measurements are untouched |

How one kind is chosen: GovOrg asks the project's *Changes* link first, then the card; the standard metamodel asks the card first. If several are recorded, retirement comes before replacement, new and modification. A card in the *target* state without any record is new, because its state says that it does not exist yet.

### MR2: reverse strategic coverage (P1)

*Strategy Contribution* already goes from the objective down. Only the reverse view is missing. It becomes a second view there, not a new report.

- Capabilities without an objective, and coverage by organizational unit and by capability type.
- Direct alignment apart from a valid indirect one. Each path is shown. Every capability counts once, in its strongest class.
- Eligible capabilities without coverage are the gaps. **Operational capabilities are listed and are not failures.** Capabilities whose eligibility is not known are a group of their own.
- **Type and strategic importance are two facts and are shown as two.** *Beneficiary Service Delivery* is operational, has critical importance and supports an objective directly: it is covered, and stays operational.

Not in scope: the objective, KPI and project lists that exist.

### MR3: digitalization candidates and their delivery (P1)

*Service and process digitization* already has levels, owners, applications and channels. It gains one thing: for each eligible candidate, the projects that change it, with action, project status, delivery status and end date.

- Known examples: *Handle Complaints* (level 0) with *Digital Complaint Handling*; *Plan and Carry Out Inspections* (level 1) with *Mobile Inspection*.
- A project that changes the service or process itself is direct. One that changes only an application or activity it uses is indirect and named so.
- **A linked project or application never shows that the digitalization is done.** Only the recorded level does.
- Projects and kinds of change come from `load_changes`.

### MR4: governance compliance (P1)

*EA Value* is the main place, *Project Alignment* the detail of one project. The review outcomes of EA Value stay as they are. Added are only:

- compliance and bypass at the mandatory gate;
- late, pending, exempt and undetermined kept apart;
- the same projects everywhere, by `delivery_work.py`, which MR1 made the one rule;
- the approval conditions that are recorded, listed as text. **Whether a condition was met is not recorded and is not stated.** No condition workflow is built;
- from each figure to its projects.

### MR5: architecture changes (P1)

MR1 did the larger part. The capability gap register with its maturity, target and closure is a **separate workflow and stays apart**. What remains:

- filter and totals by architecture domain in *Architecture Changes & Roadmap*, where the shared calculation makes them reliable;
- from a domain total to its changes; a domain without planned cards reads *No target recorded*, never *no gap*.

No other gap report is added.

### MR6: Executive Dashboard (P2)

The dashboard is not redesigned. Existing sections gain five figures, each from the function of its report: strategic capability coverage (MR2), digitalization (existing report), confirmed bypasses (MR4), significant unresolved gaps, significant overdue exceptions. The last two stay *Not available* until rules 3 and 4 of section 10 are ratified.

**Planned benefits and planned savings are two measures, not a defect.** *EA Value* shows SAR 900,000 from the **benefits register**: the planned amounts of the fiscal year. The dashboard's *planned savings* come from the **rationalization decisions** of applications: a yearly forecast without a fiscal year, and none is recorded here. Both are right and must not be added up, because a saving can also be entered as a benefit. MR6 names the source beside each figure.

## 6. Metamodel changes

**None proposed.** Three wishes of the brief have no source. They are shown as not recorded and listed here for a later decision.

| Wish | Would need | Recommendation |
|---|---|---|
| Target automation level | An attribute on Business Process and Government Service | Later, if owners will maintain it |
| Closure of review conditions | Conditions as records with due date and verifier. A database table, not a metamodel change | Later. FC05-24-R02 asks for it |
| Recorded gap priority | A value on the change link | Not now; use the project's priority |

## 7. Sequence

| Step | Content | Depends on |
|---|---|---|
| 1 | MR1 | Done; the owner's browser check |
| 2 | MR4 | Rule 2 |
| 3 | MR2 | Eligible capabilities |
| 4 | MR3 | Rule 1 |
| 5 | MR5 | Step 1 |
| 6 | MR6 | Steps 2 to 5, rules 3 and 4 |

On 27 December 2026 the owner made MR1 to MR6 **one package**: local commits for each part, one regression run, one build and one deployment to the GovOrg environment, then the owner's review. This replaces a pull request for each step.

## 8. Acceptance criteria

MR1 has its own steps in section 12.

| Package | Accepted when |
|---|---|
| MR2 | The classes add up to all capabilities the reader may see, each once. *Beneficiary Service Delivery* is covered directly, operational and of critical importance. No operational capability is counted as a gap. Unknown eligibility is a group of its own |
| MR3 | *Handle Complaints* names *Digital Complaint Handling*, *Plan and Carry Out Inspections* names *Mobile Inspection*, both direct and without a claim that they are digital. A cancelled project is not named |
| MR4 | The states add up to the 8 projects of EA Value and of Executive Governance. A pending review is never a bypass. A project without the needed dates is undetermined. Conditions are shown without a closure status |
| MR5 | The domain totals add up to the 22 changes of all change reports. A domain without a target never reads *no gap* |
| MR6 | Each figure equals its report for the same reader and day. A figure without a ratified rule reads *Not available* |
| All | Hidden cards appear in no row or count. Unknown is never 0 and in no denominator. Export and print keep working. English, Arabic right to left, light and dark |

## 9. Test plan

Backend tests go into `backend/tests/api/govorg/` with the existing fixtures, frontend tests beside the pages. Each defect first gets a test that fails. Two existing tests state the wrong behaviour of D1 and D5 and are corrected with it. Only changed areas run locally; the CI runs everything once per pull request.

| Scenario | Expected |
|---|---|
| Capability linked directly, through a project, through its parent, through several, not at all | One class each, no double count |
| Unit with complete, partial and no alignment | Each apart; no data is not a failure |
| Manual process with approved, proposed, cancelled, plain-linked and no project | Four answers; a cancelled project does not count |
| Service at level 0, 2, 4 and not assessed; no service at all | Groups; an empty state with a reason |
| Process Map with the real option keys of NORA and GovOrg | Every level coloured |
| Project undetermined, before the gate, in review, approved, conditional, rejected, exempt, bypassed, active after rejection, without a start date | One state each |
| Exception requested, approved, due soon, expired, submitted before and after expiry, returned, remediated, rejected, withdrawn | Status, expiry and remediation apart; same totals in register, matrix and executive page |
| Changes in several layers, with and without a project, only used, with *Succeeds* | Same total in all gap reports |
| Executive figures against their reports | Equal |
| Reader without a card type, without `assessments.view`, without `reports.ea_dashboard` | Omitted; *restricted*; refused |

## 10. Decisions of the owner

Accepted **in principle** on 27 December 2026. The details become final with the scope after the browser review.

| No. | Decision | Still to settle |
|---|---|---|
| 1 | MR2 to MR6 are for GovOrg. Corrections of shared defects apply to both metamodels where relevant | - |
| 2 | Strategic coverage evaluates strategic capabilities first. An operational capability without a strategic link is not automatically a gap | Whether *supporting* capabilities are treated like operational ones (proposed: yes) |
| 3 | Digitalization candidates are eligible current processes and active services at levels 0 and 1 | The approved definition of *eligible* (D-08, D-09) |
| 4 | A bypass is an initiative that passed a mandatory governance gate without the required approval. Missing applicability or milestones stay undetermined | Which gates are mandatory (proposed: the project's start, GD-35) |
| 5 | Escalations follow approved criteria and include confirmed bypasses, critical unresolved gaps and significant overdue mandatory exceptions | What makes a gap *critical* and an overdue exception *significant*: neither is recorded today |

### Proposed business rules, **not ratified**

Recorded from the review of 27 December 2026. **None is applied as an approved rule.** Since 2.85.0 they are settings under *Settings, Reporting rules*: rules 1 and 2 are shown as *Proposed rule*; rules 3 and 4 have no threshold and their figures read *Not available*. An administrator records the approval there.

| No. | Proposed rule | Needed for | To be ratified |
|---|---|---|---|
| 1 | Digitalization candidates are eligible, current, operational services and processes at levels 0 and 1. Unknown eligibility is disclosed | MR3, MR6 | Who states eligibility, and where it is recorded (D-08, D-09) |
| 2 | A bypass needs evidence that the project passed an applicable mandatory gate without the required approval | MR4, MR6 | Which gates are mandatory, and what counts as evidence |
| 3 | A gap is critical because of a recorded priority or an approved impact and risk method | MR6 | The method. Nothing records it today |
| 4 | A significant overdue exception is past its expiry, not resolved, and has a residual risk that meets approved escalation criteria | MR6 | The level. MR1 makes the linked risk visible |

## 11. Not verified

- The figures of the GovOrg reports outside MR1 were not checked one by one.
- D5, and exceptions that are expired, remediated or withdrawn, have no example on the GovOrg environment. Tests with their own data cover them; the NORA data shows the expired, submitted and remediated ones.
- Print, and the pages as each of the nine people, were not looked at in the browser. The Excel export of the new pages is tested by unit tests only.
- The mutation tests and the whole suite run in the CI, once the branch is pushed.

## 12. MR1: result and acceptance

### Reconciliation with the independent review

| Finding | Result |
|---|---|
| D1 | Correction kept. GovOrg's four exceptions agreed before and after, because they hold no affected state |
| D2 | Lowered to a wrong reference on NORA |
| D3 to D8 | Confirmed and corrected |
| D9, D10, D11 | New, confirmed and corrected |

### Tests

- **Backend**: `test_reporting_integrity.py` (one calculation, cancelled projects, status apart from change, succession, hidden cards, one project population), `test_gap_scope.py` (every kind on both metamodels), and additions to the tests of applicability, standards and update notices. Run against the code before MR1, 11 of these tests fail.
- **Frontend**: `gapReports.test.tsx`, `ProcessMapReport.scales.test.tsx` (every GovOrg level), `exceptionStatusReports.test.tsx` (all seven states), `reportCounting.test.tsx` (succession). Two tests that stated the wrong behaviour of D1 and D5 were corrected, and one set of level names that only the test knew.

### Acceptance on GovOrg, `http://127.0.0.1:8930`, version 2.84.2

| No. | Open | Expected |
|---|---|---|
| 1 | *Gap Summary*, *Project-to-Gap Traceability*, *Current vs Target*, *Architecture Changes & Roadmap* | **22 changes** in each |
| 2 | *Gap Summary* | 12 new, 0 replacement, 8 modification, 2 retirement, 1 delivered. *Case Management System* is a **retirement** here and in the roadmap. Priority reads *Not recorded* in every row |
| 3 | *Project-to-Gap Traceability* | 8 projects. *Open Data Service* reads *Suspended*, *Services Portal Renewal* *Completed*. Every change has its full name and opens its card |
| 4 | *Current vs Target* | 13 projects and initiatives are named as not counted and none is listed |
| 5 | *Process Map*, metric *Maturity* | 3, 1, 2 and 3 for the four assessed processes; "—" for *Prepare the Annual Budget* and *Digital Project Architecture Alignment Review* |
| 6 | *Process Map*, metric *Automation* | *Handle Complaints* 0 and coloured, *Plan and Carry Out Inspections* 1, two processes 3; the same two "—". No metric *Risk* |
| 7 | *Exceptions & Waivers* | 4: 1 requested, 2 approved, 1 rejected. Linked risk *Low* and *High* for the approved ones, *Not recorded* for the others |
| 8 | Dashboard, *Executive*, *Governance*; and *EA Value* | 8 projects in both. The first adds *Cancelled projects, not counted: 1* |
| 9 | Administration, update status | No version of the original project |
| 10 | The pages above in Arabic and in the dark theme | Right to left, translated, readable |

NORA was checked on a copy of its database, which was deleted afterwards: 9 exceptions (1 requested, 2 approved, 1 expired, 1 submitted and past its date, 3 remediated, 1 rejected), *Apache Kafka* expired, *Anomaly Detection Service* submitted; 1 change in each gap report; the automation levels coloured; the Strategy Map refers to *Strategy Cascade*. **The NORA workspace itself still runs 2.84.1.**

The GovOrg environment keeps its data: 125 cards, 415 relationships and 10 users before and after. Going back means the image tag `govorg-uat-1b18617fb` in its settings file; no migration was added.

## 13. MR2 to MR6: result and acceptance

### What was built

| Package | Where | Calculation |
|---|---|---|
| MR2 | *Strategy Contribution*, second view **By capability**. Totals by type and by unit, filter by type, the whole path of each indirect link | `govorg_reports/coverage.py` |
| MR3 | *Service & Process Digitization*, table **Digitalization candidates** | `digitization.py`, with the projects of `load_changes` |
| MR4 | *EA Value*, **Mandatory review**: compliance, confirmed bypasses, one state for each project, filter by state, recorded conditions. *Project Alignment* names the state of its project | `govorg_reports/gate.py` |
| MR5 | *Architecture Changes & Roadmap*, table **Changes by architecture domain** and a filter | `change.py`, over the rows of `load_changes` |
| MR6 | Dashboard, *Executive*: two figures under *Strategy*, three under *Governance* | `govorg_reports/indicators.py`, which calls the functions above |
| Rules | *Settings, Reporting rules* | `reporting_rules.py`, stored in the application settings |

No report, card type, relationship type, table or migration was added.

### Choices made without asking

| Choice | Why | Alternative |
|---|---|---|
| An approval recorded **after** the start is a state of its own, *Approved after the start*. It counts against compliance and is not a confirmed bypass | The review took place, and the brief wants late ones apart | Count it as a bypass |
| A project without approval whose review is still open is *Started, review still open*, not a bypass | A pending review is never a bypass | - |
| *Went ahead despite a rejection* counts as a confirmed bypass | It passed the gate without the required approval | A figure of its own |
| Only *Active* and *Completed* show that work began. *Suspended* and past planned dates do not | A plan is no evidence | - |
| Supporting capabilities are listed like operational ones | The proposal of decision 2 | Count them as gaps |
| An indirect path needs a project that changes the capability, or what realizes it, **and** contributes to an objective | Processes have no link of their own to an objective in the metamodel | - |
| A process counts as in operation only when its lifecycle records it; a service by its status | No other source exists (D-08, D-09) | A separate attribute |
| Rule 3 uses the recorded strategic importance of the capability; rule 4 the highest open risk linked to the exception | These are the only recorded values that fit | Another method, once approved |

### Pending verification

| Item | State |
|---|---|
| Consolidated regression run, backend and frontend | **Not run.** The owner gives a time for it. New tests are written |
| `test_govorg_gate.py` (35 cases) | Passed on 27 December |
| `test_management_reports.py` | On 27 December one test failed because of its own test data (a reference that is too long). It was corrected. The run after that reported no failure |
| New page tests | 12 of 13 passed. The last one expected the wrong label, was corrected and **not run again** |
| Page snapshots of three reports | **Out of date.** To be refreshed with `npx vitest run src/features/govorg-reports -u`. The path goes before `-u`; after it, the whole suite runs |
| Mutation tests, full CI | Run after a push |
| Browser: pages, Arabic, dark theme, print, Excel, each role | The owner's review |

### Acceptance checklist for the whole package, `http://127.0.0.1:8930`, version 2.85.0

The expected values were read from the server once, after the deployment, as the administrator. **Nobody has looked at the pages yet.** The ten steps of MR1 in section 12 belong to this checklist and still apply.

| No. | Open | Expected |
|---|---|---|
| 1 | *EA Value*, **Mandatory review** | 8 projects, each in one state: 1 approved in time, 3 approved after the start, 1 started with an open review, 1 not required, 1 need not determined, 1 cannot be determined. 0 confirmed bypasses. Compliant at the gate: 0 of 4. The rule reads *Proposed rule* |
| 2 | *EA Value*, select a state | Only its projects are listed; a second click shows all 8. *Mobile Inspection* is *Started, review still open*, not a bypass. *Application Rationalization* has no start date and *cannot be determined* |
| 3 | *EA Value*, **Recorded conditions** | Only *Unified Case and Permit Platform Delivery*, with its text. Nothing says that the conditions were met |
| 4 | *Project Alignment*, any project | The same state as in EA Value |
| 5 | *Strategy Contribution*, **By capability** | 10 capabilities: 3 direct, 1 through a project, 6 without a link. Strategic: 1 of 2 linked; the gap is *Strategy and Performance Management*. *Beneficiary Service Delivery* is operational, critical and direct |
| 6 | The same, *Field Inspection* | *Through a project*, with the whole path |
| 7 | *Service & Process Digitization*, **Digitalization candidates** | 3. *Handle Complaints* (0) with *Digital Complaint Handling*, *Plan and Carry Out Inspections* (1) with *Mobile Inspection*, both direct. *Submit a Complaint* (1) only indirectly. 4 more have no assessed level |
| 8 | *Architecture Changes & Roadmap*, **by domain** | Application 8, Business 8, AI 4, Data 1, Technology 1: 22 together. Strategy, Beneficiary Experience and Security read *No target recorded* |
| 9 | Dashboard, *Executive*, *Strategy* | Strategic capability coverage 50%, digitalization candidates 3, each with a link to its report |
| 10 | Dashboard, *Executive*, *Governance* | Confirmed bypasses 0. Significant gaps and overdue exceptions read *Not available* |
| 11 | *Settings, Reporting rules* | Nothing approved, both thresholds empty. Setting one fills its figure; emptying it brings *Not available* back |
| 12 | *EA Value*, planned benefits; Dashboard, planned savings | The first names the benefits register, the second the rationalization decisions |
| 13 | Steps 1 to 11 in Arabic and in the dark theme; Excel export; print; as the executive and as a viewer | Right to left, translated, readable; the file holds every row whatever filter is set |

**Read step 1 with care.** The three late approvals come from the test data: all board decisions were entered on the day the data was loaded, 27 December 2026, after these projects had started. The report is right about the records. On real data the figure depends on the decision dates. *Open Data Service* is recorded both as *review not required* and as *rejected* by the board; the applicability decision comes first, so it reads *Review not required*. That contradiction is in the data too.

The environment kept its data: 125 cards, 415 relationships and 10 users before and after. No migration was added. The database was saved before the deployment. Going back means the image tag `govorg-uat-mr1` (2.84.2) in the settings file.
