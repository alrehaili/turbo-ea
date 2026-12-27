# Turbo EA: Roles and Permissions Assessment

| | |
|---|---|
| Version assessed | 2.86.0, commit `b5f18cb33` |
| Date | 27 December 2026 |
| Scope | The whole application: server, web interface, sign-in, integrations and governance workflows |
| Method | Reading the source code only. Nothing was changed, run or tested |
| Status | For review. No role in this document is approved or applied |

**How to read this document.** Every role and permission shown is the **default shipped in the code**. A running site can differ, because administrators can edit roles and an update never adds new permissions to existing roles. The site you use must be compared with section 4 before any change (decision D-01). File references open the exact line. API paths are written without the leading `/api/v1`.

**Contents:** 1 Executive summary · 2 Existing roles · 3 Permission inventory · 4 Role-permission matrix · 5 Functional access matrix · 6 Confirmed gaps · 7 Separation of duties · 8 Proposed role model · 9 Decisions needed · 10 Recommendations · Appendix A Pages · Appendix B API write operations · Appendix C Operations without a permission

---

## 1. Executive summary

Turbo EA has a sound permission mechanism. The server checks permissions itself and does not rely on the screens. **The default role assignments, however, are not suitable for formal governance.** They give ordinary users approval rights, and they give the governance committee too few.

### 1.1 Main conclusions

- **Ordinary members can approve.** The default *Member* role can decide board reviews (today all of them, because the new workflow is not active), approve technology exceptions, pass ADM gates, merge scenarios into the live repository, and sign decisions and Statements of Architecture Work.
- **The committee cannot do its job.** The default *EA Governance Committee* role cannot decide any board review, sign a decision or approve an exception.
- **Two administration permissions are each equal to full administrator.** Whoever manages users can give themself the Admin role. Whoever manages roles can add any permission to their own role. Importing a workspace has the same effect.
- **Administrators can still approve in most of the application.** The new board workflow (G1 to G7) excludes them unless they are named. The card review chain does the opposite: it accepts an administrator at every step.
- **One person holds one role.** Two duties need one role that contains both, or a software change. This is the main constraint on the new role model.
- **All role permissions are global.** They can be narrowed by card type or widened for single cards. There is no access by department, organizational unit or workspace.
- **Nobody holds the newer governance permissions.** 45 of the 130 permissions belong to no default role except Admin. For the four new board permissions, even Admin does not count.
- **No case was found where the server fails to enforce a protected change.** The interface-only rules found are listed in section 6.4. One matters: the lock on the Admin role exists only on the screen.

### 1.2 In numbers

| Item | Count |
|---|---|
| Default roles | 7 |
| Application permissions | 130 in 41 groups |
| Card permissions (through stakeholder roles) | 18 |
| API operations examined | 1072 (476 read, 596 write) |
| Pages with a declared permission | 161 |
| Application permissions that nothing enforces | 5 |
| Card permissions that only affect the screen | 5 |

### 1.3 What I recommend

1. **Before formal use, by configuration only:** agree the role model in section 8, then remove approval rights from ordinary roles and give them to the committee.
2. **First software package:** close the self-promotion paths, remove the administrator exception in the card review chain, and give every board decision the same protection.
3. **Later:** split the broad administration permissions, and decide whether one person may hold several roles.

NORA certification automation remains deferred. Nothing here depends on it.

---

## 2. Existing role inventory

### 2.1 Application roles

| Role | Key | Permissions | What it amounts to | Source |
|---|---|---|---|---|
| Admin | `admin` | All (wildcard) | Everything, through a wildcard. Protected: cannot be archived. | [seed.py:10841](backend/app/services/seed.py#L10841) |
| BPM Admin | `bpm_admin` | 79 | Member, plus process approval, managing comments and reviewing assessments, but without editing data models. | [seed.py:10851](backend/app/services/seed.py#L10851) |
| Member | `member` | 77 | **Default role.** Edits almost everything and holds many approval rights. | [seed.py:10861](backend/app/services/seed.py#L10861) |
| Viewer | `viewer` | 33 | Reads almost everything except costs. Can export the inventory. | [seed.py:10871](backend/app/services/seed.py#L10871) |
| EA Working Team | `ea_working_team` | 79 | Member without card approval, plus NORA, maturity and reference models. | [program_content.py:106](backend/app/services/program_content.py#L106) |
| Chief Architect | `chief_architect` | 81 | Member, plus the first review step, NORA, maturity and reference models. | [program_content.py:117](backend/app/services/program_content.py#L117) |
| EA Governance Committee | `ea_governance_committee` | 35 | Viewer, plus card approval and the last review step. | [program_content.py:128](backend/app/services/program_content.py#L128) |

The first four roles are created on every installation. The last three are created when the GovOrg metamodel is first installed ([govorg_metamodel.py:764](backend/app/services/govorg_metamodel.py#L764)). Administrators can add custom roles.

### 2.2 Stakeholder roles on a card

A person can also hold a role on one card, for example *Responsible* for an application. It gives rights on that card only.

| Card permission | Meaning | Responsible | Observer | Process Owner | Technical Application Owner | Business Application Owner | IT Project Manager |
|---|---|---|---|---|---|---|---|
| `card.view` | View this card's detail page | ● | ● | ● | ● | ● | ● |
| `card.view_costs` | View this card's cost fields without the costs.view permission | ● |  | ● | ● | ● | ● |
| `card.edit` | Edit this card's fields, name, description, lifecycle | ● |  | ● | ● | ● | ● |
| `card.archive` | Archive or restore this card | ● |  |  |  |  |  |
| `card.delete` | Permanently delete this card (admin) |  |  |  |  |  |  |
| `card.approval_status` | Approve, reject, or reset approval status | ● |  | ● |  |  | ● |
| `card.manage_stakeholders` | Add or remove other users' stakeholder assignments | ● |  | ● |  |  | ● |
| `card.manage_relations` | Add or remove relations on this card | ● |  | ● | ● | ● | ● |
| `card.manage_documents` | Add or remove document links | ● |  | ● | ● | ● | ● |
| `card.manage_comments` | Delete any comment (not just own) | ● |  |  |  |  |  |
| `card.create_comments` | Post comments on this card | ● | ● | ● | ● | ● | ● |
| `card.bpm_edit` | Edit BPM diagram and elements (process types only) | ● |  | ● |  |  |  |
| `card.bpm_manage_drafts` | Create, edit, and submit BPMN flow drafts | ● |  | ● |  |  |  |
| `card.bpm_approve` | Approve or reject submitted BPMN flow versions |  |  | ● |  |  |  |
| `card.bpm_withdraw` | Withdraw (unpublish) a published BPMN flow version |  |  |  |  |  |  |
| `card.manage_adr_links` | Link or unlink architecture decisions on this card | ● |  | ● | ● | ● | ● |
| `card.manage_diagram_links` | Link or unlink diagrams on this card | ● |  | ● | ● | ● | ● |
| `card.ratify_kpi_target` | Ratify this KPI's target as its authorized target approver |  |  |  |  |  |  |

GovOrg uses five roles: *Responsible*, *Observer*, *Accountable Owner* (rights of Business Application Owner), *Steward* (rights of Responsible) and *Technical Manager* (rights of Technical Application Owner). Source: [govorg_metamodel.py:98](backend/app/services/govorg_metamodel.py#L98).

### 2.3 Can one person hold several roles?

| Question | Answer | Source |
|---|---|---|
| Several application roles? | **No.** A user record has one role. | [user.py:152](backend/app/models/user.py#L152) |
| Several stakeholder roles? | **Yes**, on many cards and several on one card. The rights are added together. | [permission_service.py:422](backend/app/services/permission_service.py#L422) |
| How are the two combined? | Allowed if the application role **or** a stakeholder role on that card allows it. | [permission_service.py:276](backend/app/services/permission_service.py#L276) |
| Can a card type take a right away? | Yes. A denied *View* on a card type removes all global rights on that type. A stakeholder role on a card still works. | [permissions.py:692](backend/app/core/permissions.py#L692) |
| Does the administrator wildcard always count? | No. Some governance steps need the permission **by name**. A role taken on through *View as role* does not count there. | [permission_service.py:160](backend/app/services/permission_service.py#L160) |
| When does a role change apply? | The user's role is read on every request. A role's permissions are cached for up to five minutes and refreshed when the role is edited. | [permission_service.py:52](backend/app/services/permission_service.py#L52) |

### 2.4 Access scopes

| Scope | Supported? | Details |
|---|---|---|
| Whole application | Yes | All 130 application permissions are global. |
| Workspace | **No** | One installation is one workspace. *ADM workspaces* are a record type, not an access boundary. |
| Department or organizational unit | **No** | No permission looks at a unit. A unit on a card has no effect on access. |
| Card type | Yes, five permissions | `inventory.view`, `.create`, `.edit`, `.archive` and `.delete` can be allowed or denied per role and card type. An allow on *View* also opens the type to a role without the global right. |
| Single card | Yes | Through stakeholder roles. |
| Single data model | Yes | *Open* or *Restricted*, with an owner and people it is shared with. [access.py:60](backend/app/services/data_model/access.py#L60) |
| Capability assessment | Yes | Only the owner of a capability, or a person the owner names for a period, confirms its current maturity. |
| Costs | Yes, separately | `costs.view`, or `card.view_costs` for single cards. |
| Dashboards and portals | Yes | A dashboard can be limited to roles. A portal or diagram can be published to people without an account. |

A card that a person may not read is treated as missing, so its existence is not revealed. One shared rule covers lists, reports and relations. One exception was found (AG-20). ([card_read_scope.py:91](backend/app/services/card_read_scope.py#L91)).

### 2.5 How access is enforced

| Mechanism | Where | What it does |
|---|---|---|
| Sign-in | Server | Password, single sign-on or trusted proxy. The session is a protected cookie. Self-registration is closed. [deps.py:14](backend/app/api/deps.py#L14) |
| Directory groups | Server | Can set the role at each sign-in. No match gives the default role. [auth.py:370](backend/app/api/v1/auth.py#L370) |
| Permission check | Server | Each operation asks for its permission and answers 403 if it is missing. [permission_service.py:310](backend/app/services/permission_service.py#L310) |
| Card read scope | Server | Hides cards by card type and stakeholder role. |
| Person rules | Server | Compares people, for example "not the person who raised it". |
| By-name permission | Server | Ignores the wildcard and *View as role*. |
| Page guard and menu | Screen | One table gives each page its permission. [routePermissions.ts:30](frontend/src/lib/routePermissions.ts#L30) |
| Buttons | Screen | Read the user's permissions, the card rights, or the `actions` the server returns (board page). |
| AI connection (MCP) | Server | Acts as the signed-in user, with that user's rights. Revoking the connection ends it at once. |
| OData feed | Server | Needs a signed-in user, inventory access and access to the bookmark. |
| Rescue access (hosted sites) | Server | A signed request creates a temporary administrator. It is audited. [ops.py:53](backend/app/api/v1/ops.py#L53) |
| Audit log | Server | Records administration changes, sign-ins and who was behind *View as role*. |

---

## 3. Complete permission inventory

**Read** and **Write** give the number of API operations that use the permission. **Screen** shows whether a page or a button also checks it. The counts come from an automated reading of the code. They are a guide, not a test result. A dash under **Screen** means the screen does not read this permission directly. Some buttons use the card rights that the server returns instead.

**3.1 Inventory**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `inventory.view` | View card lists and detail pages | 7 | 2 | Page, Button | Can be set per card type |
| `inventory.create` | Create new cards | 0 | 5 | Button | Can be set per card type |
| `inventory.edit` | Edit any card (overrides stakeholder-level) | 1 | 9 | Button | Can be set per card type; Card equivalent `card.edit` |
| `inventory.archive` | Archive and restore cards | 0 | 4 | Button | Can be set per card type; Card equivalent `card.archive` |
| `inventory.delete` | Permanently delete cards (admin) | 0 | 3 | Button | Can be set per card type; Card equivalent `card.delete` |
| `inventory.export` | Export CSV or Excel data | 3 | 0 | Button |  |
| `inventory.approval_status` | Approve, reject, or reset approval status on any card | 2 | 3 | — | Card equivalent `card.approval_status` |
| `inventory.bulk_edit` | Bulk update multiple cards | 0 | 1 | — |  |

**3.2 Relations**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `relations.view` | View relations between cards | 0 | 0 | — | **Not enforced** (the application uses no check) |
| `relations.manage` | Create, edit, and delete relations | 0 | 4 | Button | Card equivalent `card.manage_relations` |

**3.3 Stakeholders**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `stakeholders.view` | View who is assigned to a card | 2 | 0 | Button |  |
| `stakeholders.manage` | Add or remove stakeholders on any card | 0 | 5 | Button | Card equivalent `card.manage_stakeholders` |

**3.4 Comments**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `comments.view` | View comments | 1 | 0 | — |  |
| `comments.create` | Post new comments | 0 | 1 | — | Card equivalent `card.create_comments` |
| `comments.manage` | Edit or delete any comment (not just own) | 0 | 2 | — | Card equivalent `card.manage_comments` |

**3.5 Documents**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `documents.view` | View document links | 5 | 1 | — |  |
| `documents.manage` | Add or remove documents on any card | 0 | 8 | Button | Card equivalent `card.manage_documents` |

**3.6 Diagrams**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `diagrams.view` | View free-draw diagrams | 6 | 4 | Page, Button |  |
| `diagrams.manage` | Create, edit, and delete diagrams | 2 | 10 | Page, Button | Card equivalent `card.manage_diagram_links` |
| `diagrams.publish` | Publish a diagram as a read-only public link for embedding | 0 | 2 | Button |  |

**3.7 Data Models (POC)**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `data_models.view` | View data models, their views and published revisions | 17 | 3 | Page, Button |  |
| `data_models.edit` | Create data models and edit drafts and views | 1 | 11 | Button |  |
| `data_models.publish` | Publish an immutable data-model baseline | 0 | 2 | Button |  |
| `data_models.export` | Export a data model as versioned JSON | 1 | 0 | Button |  |
| `data_models.import` | Import a data model from versioned JSON | 0 | 1 | Button |  |

**3.8 Metadata Catalog**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `catalog.view` | Browse approved catalog metadata and open read-only diagrams | 4 | 0 | Page, Button |  |
| `catalog.manage` | Configure catalog connections, their credential and scope | 3 | 4 | Button |  |

**3.9 BPM**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `bpm.view` | View process diagrams, elements, and published flows | 12 | 0 | Page |  |
| `bpm.edit` | Edit process diagrams and elements | 1 | 10 | — | Card equivalent `card.bpm_edit` |
| `bpm.manage_drafts` | Create, edit, and delete BPMN flow drafts | 0 | 0 | — | **Not enforced** (the application uses `bpm.edit`); Card equivalent `card.bpm_manage_drafts` |
| `bpm.approve_flows` | Approve or reject submitted BPMN flow versions | 1 | 2 | — | Card equivalent `card.bpm_approve` |
| `bpm.withdraw_flows` | Withdraw (unpublish) a published BPMN flow version | 1 | 1 | — | Card equivalent `card.bpm_withdraw` |
| `bpm.assessments` | Create, edit, and delete process assessments | 1 | 3 | — |  |

**3.10 PPM**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `ppm.view` | View PPM dashboard, Gantt chart, and initiative reports | 16 | 0 | Page, Button |  |
| `ppm.manage` | Create and manage status reports and tasks | 0 | 24 | — |  |

**3.11 Reports**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `reports.ea_dashboard` | View EA dashboard and reports | 48 | 1 | Page, Button |  |
| `reports.executive_dashboard` | View the executive dashboard (aggregates only) | 10 | 0 | Page, Button |  |
| `reports.bpm_dashboard` | View BPM dashboard and reports | 9 | 0 | Page, Button |  |
| `reports.ppm_dashboard` | View PPM dashboard and reports | 0 | 0 | — | **Not enforced** (the application uses `ppm.view`) |
| `reports.portfolio` | View the portfolio reports | 2 | 0 | Page, Button |  |
| `reports.roadmap_manage` | Create and edit saved transformation roadmaps | 0 | 6 | — |  |

**3.12 Application Rationalization**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `rationalization.view` | View application rationalization campaigns | 8 | 0 | Page, Button |  |
| `rationalization.manage` | Create and manage rationalization campaigns | 0 | 6 | — |  |

**3.13 Technology Standards**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `tech_standards.view` | View the technology standards catalogue and exceptions | 14 | 2 | Page, Button |  |
| `tech_standards.manage` | Create and manage technology standards and exceptions | 0 | 8 | Button |  |
| `tech_standards.approve_exception` | Approve or reject standard exception requests | 0 | 2 | Button |  |
| `tech_standards.delete_exception` | Permanently delete a standard exception recorded in error (audited) | 0 | 1 | Button |  |

**3.14 Architecture Review Board**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `arb.view` | View architecture review board reviews | 12 | 6 | Page, Button |  |
| `arb.manage` | Raise and edit architecture review board reviews and manage their implementation and conditions. Also decides them, except project reviews of the connected governance workflow. | 1 | 23 | Button |  |
| `arb.decide` | Decide project reviews of the connected governance workflow and waive approval conditions. Refused to whoever raised the review or prepared or reviewed its assessment. Administrator … | 0 | 4 | Button | **By name only. New in 2.86.0** |
| `arb.record_decision` | Record a documented committee decision taken outside Turbo EA, with its decision makers, date and evidence. It counts only after another person confirms it. Administrator rights alone … | 0 | 1 | — | **By name only. New in 2.86.0** |
| `arb.confirm_record` | Confirm or return a committee decision somebody else recorded. Administrator rights alone do not give this permission. | 0 | 1 | — | **By name only. New in 2.86.0** |
| `arb.void_decision` | Void a board decision that should never have been entered, with a reason. Refused to whoever took, recorded or confirmed it. Administrator rights alone do not give this permission. | 0 | 1 | — | **By name only. New in 2.86.0** |

**3.15 Scenario Planning**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `scenarios.view` | View transition-architecture scenarios | 3 | 0 | Page |  |
| `scenarios.manage` | Create and edit scenarios and their changes | 0 | 5 | — |  |
| `scenarios.merge` | Merge an approved scenario into the live repository | 0 | 1 | — |  |

**3.16 Surveys**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `surveys.respond` | Respond to surveys | 2 | 1 | Page |  |
| `surveys.manage` | Create, edit, and delete surveys, view results | 4 | 7 | Page |  |

**3.17 SoAW**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `soaw.view` | View SoAW documents | 11 | 5 | Page, Button |  |
| `soaw.manage` | Create and edit SoAW documents | 3 | 22 | Page, Button |  |
| `soaw.sign` | Sign and approve SoAW documents | 0 | 3 | — |  |
| `soaw.comment` | Comment on SoAW documents | 3 | 5 | — |  |

**3.18 Architecture Decisions**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `adr.view` | View architecture decision records | 24 | 10 | Page, Button |  |
| `adr.manage` | Create, edit, and duplicate architecture decisions | 4 | 31 | Page, Button | Card equivalent `card.manage_adr_links` |
| `adr.sign` | Sign architecture decisions | 0 | 3 | — |  |
| `adr.delete` | Delete architecture decisions | 0 | 1 | Button |  |
| `adr.record` | Record architecture decisions taken outside Turbo EA as decided | 0 | 1 | Button |  |
| `adr.comment` | Comment on architecture decisions | 3 | 5 | — |  |

**3.19 ADM Governance**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `adm.view` | View ADM governance workspaces and phase detail | 6 | 0 | Page, Button |  |
| `adm.manage` | Create and edit ADM workspaces, phases and artefact links | 0 | 9 | Button |  |
| `adm.approve_gate` | Approve, reopen, and skip ADM phase gates | 1 | 3 | Button |  |

**3.20 Tags**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `tags.manage` | Create, edit, and delete tag groups and tags | 0 | 9 | — |  |

**3.21 Bookmarks**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `bookmarks.manage` | Manage own bookmarks | 1 | 3 | Button |  |
| `bookmarks.share` | Share bookmarks with other users or make public | 0 | 2 | Button |  |
| `bookmarks.odata` | Enable OData feed on bookmarks | 0 | 2 | Button |  |

**3.22 Saved Reports**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `saved_reports.create` | Create and manage saved reports | 0 | 1 | — |  |

**3.23 End of Life**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `eol.view` | View EOL data | 8 | 1 | Button |  |
| `eol.manage` | Run EOL searches, link EOL data to cards | 0 | 9 | Page, Button |  |

**3.24 Web Portals**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `web_portals.view` | View published web portals | 0 | 0 | — | **Not enforced** (the application uses no check) |
| `web_portals.manage` | Create, edit, and delete web portals | 3 | 3 | Page |  |

**3.25 Notifications**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `notifications.manage` | Manage own notifications | 3 | 2 | — |  |

**3.26 ServiceNow**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `servicenow.view` | View ServiceNow integration settings and sync history | 8 | 0 | — |  |
| `servicenow.manage` | Manage ServiceNow connections, mappings, and trigger syncs | 2 | 11 | Page |  |

**3.27 TurboLens**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `turbolens.view` | View TurboLens analysis results and vendor insights | 9 | 0 | Page, Button |  |
| `turbolens.manage` | Manage TurboLens connections and trigger analyses | 3 | 16 | Page |  |

**3.28 Compliance**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `compliance.view` | View compliance reports | 4 | 1 | Button |  |
| `compliance.manage` | Trigger compliance scans and update finding status | 0 | 8 | Button |  |

**3.29 Risks**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `risks.view` | View the risk register and risks on cards | 16 | 2 | Page, Button |  |
| `risks.manage` | Create, edit, promote, and resolve risks | 0 | 16 | Button |  |

**3.30 GRC**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `grc.view` | View the GRC module (Governance, Risk, Compliance). Risk and Compliance subtabs additionally honour risks.view and compliance.view. | 4 | 0 | Page |  |
| `grc.manage` | Manage Governance content (AI risk classifications, ownership, principles) | 0 | 8 | Button |  |

**3.31 Governance workflow**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `governance.approve_step` | Approve or reject a step of a card's multi-step review chain (NORA stage gates). The user must also hold the chain role of the step being decided. | 4 | 24 | Button | By name for assessments; wildcard accepted elsewhere (AG-25) |
| `governance.assess_applicability` | Record whether an initiative requires EA governance review, against the approved applicability criteria, with a justification (append-only). | 1 | 1 | Button |  |
| `governance.verify_implementation` | Independently verify that an approved architecture decision (ADR or ARB review) was implemented. Refused to anyone who owns, completed or submitted the decision's implementation actions. | 0 | 3 | — |  |

**3.32 NORA EA Program**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `nora.view` | View the NORA EA Program tracker (stages, deliverables, evidence) | 15 | 0 | Page |  |
| `nora.manage` | Update NORA program deliverables — status, owner, evidence, custom deliverables. Marking a deliverable approved additionally requires governance.approve_step. | 2 | 17 | Button |  |

**3.33 KPI Measurement**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `kpis.measure` | Record KPI measurements and corrections for the KPI cards you can see | 1 | 2 | — |  |
| `kpis.verify` | Verify KPI measurements recorded by someone else (never your own); a verified measurement of a closed period is frozen | 1 | 1 | — |  |
| `kpis.ratify_targets` | Ratify KPI targets as the authorized target approver, on every KPI card you can see | 1 | 1 | — | Card equivalent `card.ratify_kpi_target` |

**3.34 EA Maturity**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `maturity.view` | View EA maturity assessments, dimensions and the radar/trend | 8 | 0 | Page |  |
| `maturity.manage` | Create and score maturity assessments, manage dimensions, and promote dimension gaps to improvement opportunities. Approving an assessment additionally requires governance.approve_step. | 2 | 9 | Button |  |

**3.35 Architecture assessments**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `assessments.view` | View capability assessments, architecture gaps and architecture assessments of the cards you can see | 14 | 15 | Page, Button |  |
| `assessments.manage` | Prepare assessments and collect their evidence, propose targets, open gaps, link projects and submit a closure. Current maturity is confirmed only by the capability's owner or the … | 4 | 25 | — | By name for assessments |
| `assessments.review` | Review an assessment somebody else prepared. Approving a target, a closure or an assessment requires governance.approve_step and is refused to its preparer and its reviewer. … | 1 | 9 | — | By name for assessments |

**3.36 Reference Models**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `reference_models.view` | Browse reference models and their classification items across all domains | 18 | 0 | Page, Button |  |
| `reference_models.manage` | Create, edit, import and archive reference models and their items. Publishing a model additionally requires governance.approve_step. | 2 | 13 | Page, Button |  |
| `reference_models.map` | Map inventory cards to reference-model items (create, edit and remove mappings with type, rationale and confidence) | 0 | 5 | Button |  |

**3.37 AI**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `ai.suggest` | Use AI-powered metadata suggestions when creating or editing cards | 1 | 3 | Button |  |
| `ai.portfolio_insights` | Generate AI-driven insights on the portfolio report | 1 | 1 | — |  |

**3.38 Costs**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `costs.view` | View cost fields on every card and the cost reports (a stakeholder role can show the costs of its own cards without it) | 23 | 2 | Page, Button | Card equivalent `card.view_costs` |

**3.39 Benefits**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `benefits.view` | View the benefits register and non-financial outcomes (amounts additionally need costs.view) | 4 | 0 | Page |  |
| `benefits.manage` | Create and edit benefits, link initiatives and affected cards, report actuals with evidence, record qualitative assessments, withdraw benefits | 2 | 5 | — |  |
| `benefits.validate` | Validate the financial basis of a benefit (method, baseline, counterfactual, planned amount) and reopen it | 2 | 2 | — |  |
| `benefits.confirm` | Independently confirm, reject or reverse reported actuals and allocate attributable amounts (Finance). Refused to the benefit's creator, owner, estimator and the actual's reporter, … | 2 | 4 | — |  |

**3.40 Users**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `users.invite` | Invite a new user from a stakeholder or owner picker. Invitees are restricted to non-privileged roles (member, viewer); elevated roles still require admin.users. | 0 | 0 | — | **Not enforced** (the application uses `admin.users`) |

**3.41 Admin**

| Permission | What the code says it allows | Read | Write | Screen | Notes |
|---|---|---|---|---|---|
| `admin.users` | Manage users (create, edit roles, deactivate) | 7 | 10 | Page, Button |  |
| `admin.roles` | Manage role definitions and permissions | 2 | 4 | — |  |
| `admin.metamodel` | Manage card types, fields, and relation types | 19 | 50 | Page, Button |  |
| `admin.settings` | Manage app settings (email, logo, SSO) | 18 | 48 | Page, Button |  |
| `admin.business_calendar` | Maintain the business calendar: working week, official holidays and confirmation per fiscal year | 1 | 3 | Button |  |
| `admin.mcp` | Manage MCP integration settings (AI tool access) | 2 | 2 | Button |  |
| `admin.events` | View audit trail and event stream | 8 | 1 | Button |  |
| `admin.todos` | View and manage other users' todos (not just your own) | 1 | 3 | — |  |
| `admin.migrate` | Run platform migration imports (e.g., LeanIX workspace snapshot). Lets the holder extend the metamodel and bulk-create cards, users, relations, tags, stakeholders, and documents in a … | 6 | 4 | — |  |
| `admin.impersonate` | Start a role-impersonation session — temporarily view the app as another role to verify what non-admin users see. The impersonator's real user id is captured on every event emitted … | 0 | 1 | Button |  |
| `admin.export_workspace` | Export the full workspace (metamodel, configuration, settings, and inventory) to a portable bundle. Secrets (SMTP/SSO/AI credentials) are always excluded. | 2 | 0 | Button |  |
| `admin.import_workspace` | Import a full-workspace bundle into this instance — upserts the metamodel, configuration, settings, users, cards, and relations. A dry-run preview is shown before anything is written. | 1 | 3 | — |  |
| `admin.manage_extensions` | Manage the Extension Store: upload and install vendor-signed extension bundles, apply their content, upload license files, and enable/disable or uninstall extensions. | 12 | 12 | Page, Button |  |
| `admin.trust_extension_publishers` | Trust the publisher of an extension from the community library, or remove that trust. A trusted publisher's extensions can run code inside Turbo EA, so this is kept apart from managing … | 0 | 2 | Button |  |
| `admin.dashboards` | Manage homepage dashboards (create, edit widgets and layout, duplicate, restrict by role) | 1 | 5 | Button |  |

The 18 card permissions are listed in section 2.2. Five of them only change what the screen shows (AG-19): `card.manage_relations`, `card.bpm_edit`, `card.bpm_manage_drafts`, `card.manage_adr_links`, `card.manage_diagram_links`.

---

## 4. Current role-permission matrix

● = granted. ○ = Admin passes through the wildcard only. ✕ = not granted to Admin, because the permission must be given by name. **Bold** = nobody except possibly Admin.

Columns: **Adm** = Admin, **BPM** = BPM Admin, **Mem** = Member, **View** = Viewer, **Team** = EA Working Team, **Chief** = Chief Architect, **Comm** = EA Governance Committee.

| Permission | Adm | BPM | Mem | View | Team | Chief | Comm |
|---|---|---|---|---|---|---|---|
| `inventory.view` | ○ | ● | ● | ● | ● | ● | ● |
| `inventory.create` | ○ | ● | ● |  | ● | ● |  |
| `inventory.edit` | ○ | ● | ● |  | ● | ● |  |
| `inventory.archive` | ○ | ● | ● |  | ● | ● |  |
| **`inventory.delete`** | ○ |  |  |  |  |  |  |
| `inventory.export` | ○ | ● | ● | ● | ● | ● | ● |
| `inventory.approval_status` | ○ | ● | ● |  |  | ● | ● |
| `inventory.bulk_edit` | ○ | ● | ● |  | ● | ● |  |
| `relations.view` | ○ | ● | ● | ● | ● | ● | ● |
| `relations.manage` | ○ | ● | ● |  | ● | ● |  |
| `stakeholders.view` | ○ | ● | ● | ● | ● | ● | ● |
| `stakeholders.manage` | ○ | ● | ● |  | ● | ● |  |
| `comments.view` | ○ | ● | ● | ● | ● | ● | ● |
| `comments.create` | ○ | ● | ● |  | ● | ● |  |
| `comments.manage` | ○ | ● |  |  |  |  |  |
| `documents.view` | ○ | ● | ● | ● | ● | ● | ● |
| `documents.manage` | ○ | ● | ● |  | ● | ● |  |
| `diagrams.view` | ○ | ● | ● | ● | ● | ● | ● |
| `diagrams.manage` | ○ | ● | ● |  | ● | ● |  |
| **`diagrams.publish`** | ○ |  |  |  |  |  |  |
| `data_models.view` | ○ | ● | ● | ● | ● | ● | ● |
| `data_models.edit` | ○ |  | ● |  | ● | ● |  |
| **`data_models.publish`** | ○ |  |  |  |  |  |  |
| `data_models.export` | ○ |  | ● |  | ● | ● |  |
| **`data_models.import`** | ○ |  |  |  |  |  |  |
| **`catalog.view`** | ○ |  |  |  |  |  |  |
| **`catalog.manage`** | ○ |  |  |  |  |  |  |
| `bpm.view` | ○ | ● | ● | ● | ● | ● | ● |
| `bpm.edit` | ○ | ● | ● |  | ● | ● |  |
| `bpm.manage_drafts` | ○ | ● | ● |  | ● | ● |  |
| `bpm.approve_flows` | ○ | ● |  |  |  |  |  |
| **`bpm.withdraw_flows`** | ○ |  |  |  |  |  |  |
| `bpm.assessments` | ○ | ● | ● |  | ● | ● |  |
| `ppm.view` | ○ | ● | ● | ● | ● | ● | ● |
| `ppm.manage` | ○ | ● | ● |  | ● | ● |  |
| `reports.ea_dashboard` | ○ | ● | ● | ● | ● | ● | ● |
| **`reports.executive_dashboard`** | ○ |  |  |  |  |  |  |
| `reports.bpm_dashboard` | ○ | ● | ● | ● | ● | ● | ● |
| `reports.ppm_dashboard` | ○ | ● | ● | ● | ● | ● | ● |
| `reports.portfolio` | ○ | ● | ● | ● | ● | ● | ● |
| `reports.roadmap_manage` | ○ | ● | ● |  | ● | ● |  |
| `rationalization.view` | ○ | ● | ● | ● | ● | ● | ● |
| `rationalization.manage` | ○ | ● | ● |  | ● | ● |  |
| `tech_standards.view` | ○ | ● | ● | ● | ● | ● | ● |
| `tech_standards.manage` | ○ | ● | ● |  | ● | ● |  |
| `tech_standards.approve_exception` | ○ | ● | ● |  | ● | ● |  |
| **`tech_standards.delete_exception`** | ○ |  |  |  |  |  |  |
| `arb.view` | ○ | ● | ● | ● | ● | ● | ● |
| `arb.manage` | ○ | ● | ● |  | ● | ● |  |
| **`arb.decide`** | ✕ |  |  |  |  |  |  |
| **`arb.record_decision`** | ✕ |  |  |  |  |  |  |
| **`arb.confirm_record`** | ✕ |  |  |  |  |  |  |
| **`arb.void_decision`** | ✕ |  |  |  |  |  |  |
| `scenarios.view` | ○ | ● | ● | ● | ● | ● | ● |
| `scenarios.manage` | ○ | ● | ● |  | ● | ● |  |
| `scenarios.merge` | ○ | ● | ● |  | ● | ● |  |
| `surveys.respond` | ○ | ● | ● | ● | ● | ● | ● |
| **`surveys.manage`** | ○ |  |  |  |  |  |  |
| `soaw.view` | ○ | ● | ● | ● | ● | ● | ● |
| `soaw.manage` | ○ | ● | ● |  | ● | ● |  |
| `soaw.sign` | ○ | ● | ● |  | ● | ● |  |
| `soaw.comment` | ○ | ● | ● |  | ● | ● |  |
| `adr.view` | ○ | ● | ● | ● | ● | ● | ● |
| `adr.manage` | ○ | ● | ● |  | ● | ● |  |
| `adr.sign` | ○ | ● | ● |  | ● | ● |  |
| **`adr.delete`** | ○ |  |  |  |  |  |  |
| **`adr.record`** | ○ |  |  |  |  |  |  |
| `adr.comment` | ○ | ● | ● |  | ● | ● |  |
| `adm.view` | ○ | ● | ● | ● | ● | ● | ● |
| `adm.manage` | ○ | ● | ● |  | ● | ● |  |
| `adm.approve_gate` | ○ | ● | ● |  | ● | ● |  |
| `tags.manage` | ○ | ● | ● |  | ● | ● |  |
| `bookmarks.manage` | ○ | ● | ● | ● | ● | ● | ● |
| `bookmarks.share` | ○ | ● | ● |  | ● | ● |  |
| `bookmarks.odata` | ○ | ● | ● |  | ● | ● |  |
| `saved_reports.create` | ○ | ● | ● |  | ● | ● |  |
| `eol.view` | ○ | ● | ● | ● | ● | ● | ● |
| `eol.manage` | ○ | ● | ● |  | ● | ● |  |
| `web_portals.view` | ○ | ● | ● | ● | ● | ● | ● |
| **`web_portals.manage`** | ○ |  |  |  |  |  |  |
| `notifications.manage` | ○ | ● | ● | ● | ● | ● | ● |
| **`servicenow.view`** | ○ |  |  |  |  |  |  |
| **`servicenow.manage`** | ○ |  |  |  |  |  |  |
| `turbolens.view` | ○ | ● | ● |  | ● | ● |  |
| **`turbolens.manage`** | ○ |  |  |  |  |  |  |
| `compliance.view` | ○ | ● | ● | ● | ● | ● | ● |
| **`compliance.manage`** | ○ |  |  |  |  |  |  |
| `risks.view` | ○ | ● | ● | ● | ● | ● | ● |
| `risks.manage` | ○ | ● | ● |  | ● | ● |  |
| `grc.view` | ○ | ● | ● | ● | ● | ● | ● |
| `grc.manage` | ○ | ● | ● |  | ● | ● |  |
| `governance.approve_step` | ○ |  |  |  |  | ● | ● |
| **`governance.assess_applicability`** | ○ |  |  |  |  |  |  |
| **`governance.verify_implementation`** | ○ |  |  |  |  |  |  |
| `nora.view` | ○ | ● | ● | ● | ● | ● | ● |
| `nora.manage` | ○ |  |  |  | ● | ● |  |
| **`kpis.measure`** | ○ |  |  |  |  |  |  |
| **`kpis.verify`** | ○ |  |  |  |  |  |  |
| **`kpis.ratify_targets`** | ○ |  |  |  |  |  |  |
| `maturity.view` | ○ | ● | ● | ● | ● | ● | ● |
| `maturity.manage` | ○ |  |  |  | ● | ● |  |
| `assessments.view` | ○ | ● | ● | ● | ● | ● | ● |
| `assessments.manage` | ✕ | ● | ● |  | ● | ● |  |
| `assessments.review` | ✕ | ● |  |  |  |  |  |
| `reference_models.view` | ○ | ● | ● | ● | ● | ● | ● |
| `reference_models.manage` | ○ |  |  |  | ● | ● |  |
| `reference_models.map` | ○ | ● | ● |  | ● | ● |  |
| `ai.suggest` | ○ | ● | ● |  | ● | ● |  |
| `ai.portfolio_insights` | ○ | ● | ● |  | ● | ● |  |
| `costs.view` | ○ | ● | ● |  | ● | ● |  |
| **`benefits.view`** | ○ |  |  |  |  |  |  |
| **`benefits.manage`** | ○ |  |  |  |  |  |  |
| **`benefits.validate`** | ○ |  |  |  |  |  |  |
| **`benefits.confirm`** | ○ |  |  |  |  |  |  |
| `users.invite` | ○ | ● |  |  |  |  |  |
| **`admin.users`** | ○ |  |  |  |  |  |  |
| **`admin.roles`** | ○ |  |  |  |  |  |  |
| **`admin.metamodel`** | ○ |  |  |  |  |  |  |
| **`admin.settings`** | ○ |  |  |  |  |  |  |
| **`admin.business_calendar`** | ○ |  |  |  |  |  |  |
| **`admin.mcp`** | ○ |  |  |  |  |  |  |
| **`admin.events`** | ○ |  |  |  |  |  |  |
| **`admin.todos`** | ○ |  |  |  |  |  |  |
| **`admin.migrate`** | ○ |  |  |  |  |  |  |
| **`admin.impersonate`** | ○ |  |  |  |  |  |  |
| **`admin.export_workspace`** | ○ |  |  |  |  |  |  |
| **`admin.import_workspace`** | ○ |  |  |  |  |  |  |
| **`admin.manage_extensions`** | ○ |  |  |  |  |  |  |
| **`admin.trust_extension_publishers`** | ○ |  |  |  |  |  |  |
| **`admin.dashboards`** | ○ |  |  |  |  |  |  |
| **Total** |  | **79** | **77** | **33** | **79** | **81** | **35** |

For `governance.approve_step` Admin counts everywhere except in architecture assessments.

---

## 5. Functional access and authorization matrix

This section follows the work: page, action, operation, permission and the default roles that pass. Admin passes everywhere unless stated, so *Nobody* means nobody except Admin. Appendix A lists every page and Appendix B every write operation.

### 5.1 Architecture content

| Function | Page and button | Operation | Permission | Default roles | Extra rule |
|---|---|---|---|---|---|
| Read cards | *Inventory*, card page | `GET /cards` | `inventory.view` | BPM Admin, Member, Viewer, EA Working Team, Chief Architect, EA Governance Committee | Card read scope |
| Create, edit | *New card*, card fields | `POST /cards`, `PATCH /cards/{id}` | `inventory.create`, `inventory.edit` | BPM Admin, Member, EA Working Team, Chief Architect | Per card type; stakeholders may edit their card |
| Archive, delete | Card menu | `POST /cards/{id}/archive`, `DELETE /cards/{id}` | `inventory.archive`, `inventory.delete` | Archive: BPM Admin, Member, EA Working Team, Chief Architect. Delete: Nobody | — |
| Export | *Export* | `GET /cards/export/…`, `/govorg-workbook` | `inventory.export` | BPM Admin, Member, Viewer, EA Working Team, Chief Architect, EA Governance Committee | — |
| Assign people to a card | *Stakeholders* tab | `POST /cards/{id}/stakeholders` | `stakeholders.manage` or `card.manage_stakeholders` | BPM Admin, Member, EA Working Team, Chief Architect | None: a person can assign themself (AG-14) |
| Relations | *Relations* section | `POST /relations` | `relations.manage` | BPM Admin, Member, EA Working Team, Chief Architect | Card-level grant is not honoured (AG-19) |
| See costs | Cost fields and reports | Many | `costs.view` or `card.view_costs` | BPM Admin, Member, EA Working Team, Chief Architect | Costs removed on the server |
| Diagrams | *Diagrams* | `/diagrams` | `diagrams.manage`; public link: `diagrams.publish` | BPM Admin, Member, EA Working Team, Chief Architect. Publish: Nobody | — |
| Data models | *Data Models* | `/data-models` | `data_models.edit`, `.publish` | Edit: Member, EA Working Team, Chief Architect. Publish: Nobody | Access per model; the editor may publish |
| Metamodel, principles, standards | *Administration > Metamodel* | `/metamodel/*` | `admin.metamodel` | Nobody | GovOrg structure is locked |

### 5.2 Approval of cards

| Function | Page and button | Operation | Permission | Default roles | Extra rule |
|---|---|---|---|---|---|
| Approve, review chain **off** (default) | Card, approval menu | `POST /cards/{id}/approval-status` | `inventory.approval_status` or `card.approval_status` | BPM Admin, Member, Chief Architect, EA Governance Committee | **None.** Own cards too |
| Submit, chain on | *Submit* | Same, `action=submit` | Same | BPM Admin, Member, Chief Architect, EA Governance Committee | EA Working Team cannot submit (AG-08) |
| Approve or return a step, chain on | *Approve*, *Return* | Same, `action=approve` or `reject` | The permission above **and** `governance.approve_step` **and** the role of the step | Chief Architect, EA Governance Committee | Submitter refused if the setting is on. Admin passes every step: [cards.py:3581](backend/app/api/v1/cards.py#L3581) |
| Reset an approved card | *Reset* | Same, `action=reset` | `inventory.approval_status` | BPM Admin, Member, Chief Architect, EA Governance Committee | Deletes the recorded steps |

### 5.3 Project governance and the board (G1 to G7)

| Function | Page and button | Operation | Permission | Default roles | Extra rule |
|---|---|---|---|---|---|
| Say whether a review is needed | Executive dashboard, project page | `POST /cards/{id}/ea-applicability` | `governance.assess_applicability` | Nobody | Append-only |
| Prepare an assessment | *Project Architecture Alignment* | `/architecture-assessments` | `assessments.manage`, by name | BPM Admin, Member, EA Working Team, Chief Architect | — |
| Review an assessment | *Review* | `/architecture-assessments/{id}/review` | `assessments.review`, by name | **BPM Admin only** | Not the preparer |
| Approve an assessment outside the board | *Approve* | `/architecture-assessments/{id}/decide` | `governance.approve_step`, by name | Chief Architect, EA Governance Committee | Not the preparer or reviewer |
| Raise and edit a board review | *Review Board* | `POST /arb` | `arb.manage` | BPM Admin, Member, EA Working Team, Chief Architect | — |
| Decide a **connected project review** | *Decide* | `POST /arb/{id}/decide` | `arb.decide`, by name | Nobody, Admin included | Not the raiser, preparer or reviewer |
| Decide **any other review** | *Decide* | Same | `arb.manage` | BPM Admin, Member, EA Working Team, Chief Architect | Not the raiser. [project_governance.py:233](backend/app/services/project_governance.py#L233) |
| Record a committee decision | *Record decision* | `POST /arb/{id}/record` | `arb.record_decision`, by name | Nobody, Admin included | Counts only after confirmation |
| Confirm or return a record | *Confirm* | `POST /arb/{id}/confirm` | `arb.confirm_record`, by name | Nobody, Admin included | Not the recorder |
| Void a decision | *Void* | `POST /arb/{id}/void` | `arb.void_decision`, by name | Nobody, Admin included | Not a decision maker, recorder or confirmer |
| Waive a condition | *Conditions* | `POST /arb/{id}/conditions/{id}/waive` | `arb.decide`, by name | Nobody, Admin included | Not the owner; reason needed |
| Verify that a decision was implemented | *Implementation* | `POST /adr or /arb or /arb_cond/{id}/implementation/verify` | `governance.verify_implementation` | Nobody | Not anyone who did the work |
| Activate the workflow, set the effective date | *Administration > Settings* | `PATCH /settings/project-governance/…` | `admin.settings` | Nobody | Activation needs a role that holds `arb.decide` |

### 5.4 Other approvals and governance steps

| Function | Page and button | Operation | Permission | Default roles | Extra rule |
|---|---|---|---|---|---|
| Request / approve a technology exception | *Technology Standards* | `/tech-standards/{id}/exceptions`, `/tech-standards/exceptions/{id}/decision` | `tech_standards.manage` / `tech_standards.approve_exception` | BPM Admin, Member, EA Working Team, Chief Architect | The requester cannot approve |
| Write / sign a decision (ADR) | *Decisions* | `/adr/{id}/request-signatures`, `/sign` | `adr.manage` / `adr.sign` | BPM Admin, Member, EA Working Team, Chief Architect | Named signatories only; the author may name only themself |
| Record a past decision (ADR) | ADR editor | `POST /adr/{id}/record` | `adr.record` | Nobody | No second person |
| Write / sign a SoAW | SoAW editor | `/soaw/{id}/…` | `soaw.manage` / `soaw.sign` | BPM Admin, Member, EA Working Team, Chief Architect | `soaw.manage` alone also signs |
| Pass, skip or reopen an ADM gate | *ADM Workspaces* | `/adm/phases/{id}/…` | `adm.approve_gate` | BPM Admin, Member, EA Working Team, Chief Architect | **None** |
| Edit / merge a scenario | *Scenarios* | `/scenarios/{id}/merge` | `scenarios.manage` / `scenarios.merge` | BPM Admin, Member, EA Working Team, Chief Architect | Merge does not require status *approved*; each card change needs its own edit right |
| Run a rationalization campaign | *Rationalization* | `/rationalization/assessments` | `rationalization.manage` | BPM Admin, Member, EA Working Team, Chief Architect | No approval step |
| Publish a reference model | *Manage reference models* | `POST /reference-models/{id}/publish` | `reference_models.manage` **and** `governance.approve_step` | Chief Architect | The submitter may publish |
| Approve a maturity assessment | *EA Maturity* | `PATCH /maturity/assessments/{id}` | `maturity.manage` **and** `governance.approve_step` | Chief Architect | Not the creator |
| Approve a NORA deliverable | *NORA Program* | `PATCH /nora-program/deliverables/{id}` | `nora.manage` **and** `governance.approve_step` | Chief Architect | Not the owner |
| Approve an EA requirement | NORA pages | `PATCH /ea-requirements/{id}` | `nora.manage` **and** `governance.approve_step` | Chief Architect | **None** |
| Accept a risk | *Risk Register* | `PATCH /risks/{id}` | `risks.manage` | BPM Admin, Member, EA Working Team, Chief Architect | Reason needed; the owner may accept |
| Approve a process revision | Process flow tab | `…/flow/versions/{id}/approve` | `bpm.approve_flows` or `card.bpm_approve` | BPM Admin; process owners | Separate approver only if the setting is on (off by default) |
| KPI: record / verify / ratify target | KPI card | `/kpis/{id}/measurements`, `…/verify`, `…/target-ratifications` | `kpis.measure` / `kpis.verify` / `kpis.ratify_targets` | Nobody | Recorder cannot verify. No check on who set the target |
| Benefits: enter / validate / confirm | *Benefits* | `/benefits/{id}/…` | `benefits.manage` / `.validate` / `.confirm` | Nobody | Confirmation is independent. Validation is not checked |

### 5.5 Administration

| Function | Page and button | Operation | Permission | Default roles | Extra rule |
|---|---|---|---|---|---|
| Users | *Administration > Users & Roles* | `/users` | `admin.users` | Nobody | The last administrator is protected |
| Roles | Same page, *Roles* tab | `/roles` | `admin.roles` | Nobody | The page itself needs `admin.users` (AG-17) |
| Settings | *Administration > Settings* | `/settings/*` | `admin.settings` | Nobody | A directory role map also needs `admin.users` |
| Audit log | Settings, *Audit log* tab | `GET /admin/audit-log` | `admin.events` | Nobody | The page itself needs `admin.settings` (AG-17) |
| Workspace export / import | Settings, *Migration* tab | `/admin/workspace/*` | `admin.export_workspace` / `admin.import_workspace` | Nobody | Import can replace roles (AG-02) |
| Extensions | *Administration > Extensions* | `/admin/extensions` | `admin.manage_extensions`, `admin.trust_extension_publishers` | Nobody | Extensions run code in the application |
| View as role | User menu | `POST /auth/impersonate` | `admin.impersonate` | Nobody | Never as Admin; audited |
| Portals | *Settings > Web portals* | `/web-portals` | `web_portals.manage` | Nobody | Can publish to people without an account |

---

## 6. Confirmed gaps

Priority: **P1** resolve before formal governance use. **P2** resolve in the next packages. **P3** improve later. Type: **Config** = correct by assigning roles. **Code** = needs a software change.

### 6.1 Summary

| ID | Priority | Type | Gap |
|---|---|---|---|
| AG-01 | P1 | Code | User and role administration equal full administrator |
| AG-02 | P1 | Code | Workspace import can change roles and governance settings |
| AG-03 | P1 | Code | An administrator can decide every step of the card review chain |
| AG-04 | P1 | Code | By-name permissions can be self-granted |
| AG-05 | P1 | Config | Ordinary users hold approval rights |
| AG-06 | P1 | Code | Two different rules for board decisions |
| AG-07 | P1 | Config | Card approval has no second person by default |
| AG-08 | P2 | Code | Submit, approve and reset share one permission |
| AG-09 | P2 | Code | An archived role still gives access |
| AG-10 | P2 | Code | The default role can become an administrator role |
| AG-11 | P2 | Code | Approving requires the right to edit |
| AG-12 | P1 | Code | No independence rule on several approvals |
| AG-13 | P2 | Code | Risk acceptance has no authority of its own |
| AG-14 | P2 | Both | People can make themselves the owner |
| AG-15 | P2 | Code | `admin.settings` covers technical and governance matters |
| AG-16 | P2 | Code | `admin.metamodel` covers architecture policy |
| AG-17 | P2 | Code | Some delegated administrators cannot reach their page |
| AG-18 | P2 | Code | Five permissions have no effect |
| AG-19 | P1 | Code | Five card permissions are not honoured by the server |
| AG-20 | P2 | Code | Review comments of a hidden card can be read |
| AG-21 | P2 | Code | Buttons are shown to people who cannot use them |
| AG-22 | P3 | Code | A card owner without general read access cannot open the card page |
| AG-23 | P3 | Code | Process order button depends on the role name |
| AG-24 | P3 | Code | Page and data ask for different permissions |
| AG-25 | P2 | Code | The wildcard counts in some governance steps and not in others |
| AG-26 | P2 | Code | Two remaining openings in recorded decisions |
| AG-27 | P1 | Config | The default roles cannot run the new workflow |
| AG-28 | P3 | Code | No access by department |
| AG-29 | P2 | Config | New permissions do not reach existing roles |
| AG-30 | P3 | Code | Review chain accepts unknown role names |

### 6.2 Details and sources

| ID | What happens | Source |
|---|---|---|
| AG-01 | `admin.users` can assign any role, including Admin, to anyone, including oneself. `admin.roles` can add any permission or the wildcard to any role, including one's own. *View as role* also accepts a custom role that has the wildcard. | [users.py:545](backend/app/api/v1/users.py#L545)<br>[roles.py:264](backend/app/api/v1/roles.py#L264)<br>[auth.py:707](backend/app/api/v1/auth.py#L707) |
| AG-02 | A bundle replaces the permissions of existing roles. It also carries the governance chain, the submitter rule and the formal effective date. Only `admin.import_workspace` is needed. | [schema.py:197](backend/app/services/workspace_io/schema.py#L197)<br>[secrets.py:77](backend/app/services/workspace_io/secrets.py#L77) |
| AG-03 | The code compares the role with the fixed name `admin`. One administrator can approve all steps in a row. No rule requires different people for different steps. | [cards.py:3581](backend/app/api/v1/cards.py#L3581)<br>[governance_service.py:119](backend/app/services/governance_service.py#L119) |
| AG-04 | An administrator can add `arb.decide` and similar permissions to a role, even to the Admin role through the API. The change is audited, but nobody else must agree. | [roles.py:282](backend/app/api/v1/roles.py#L282)<br>[RolesAdmin.tsx:208](frontend/src/features/admin/RolesAdmin.tsx#L208) |
| AG-05 | Member, BPM Admin and EA Working Team hold `arb.manage`, `tech_standards.approve_exception`, `adm.approve_gate`, `scenarios.merge`, `adr.sign` and `soaw.sign`. Member is the default role. | [permissions.py:914](backend/app/core/permissions.py#L914) |
| AG-06 | Only connected project reviews need `arb.decide`. All other reviews, and all reviews while the workflow is inactive, are decided with `arb.manage`. So a secretary who may raise reviews may also decide those raised by others. | [project_governance.py:233](backend/app/services/project_governance.py#L233) |
| AG-07 | The review chain is off by default. Any holder of `inventory.approval_status` can approve a card they created. | [governance_service.py:8](backend/app/services/governance_service.py#L8)<br>[cards.py:3624](backend/app/api/v1/cards.py#L3624) |
| AG-08 | The EA Working Team prepares content but cannot submit it. A Member can reset an approved card, which deletes the recorded steps. | [cards.py:3610](backend/app/api/v1/cards.py#L3610)<br>[program_content.py:76](backend/app/services/program_content.py#L76) |
| AG-09 | Archiving a role does not remove its rights from the people who hold it, and an archived role can still be assigned. | [permission_service.py:66](backend/app/services/permission_service.py#L66)<br>[users.py:545](backend/app/api/v1/users.py#L545) |
| AG-10 | Changing the default to a wildcard role is refused. Creating a wildcard role as default, or adding the wildcard to the current default, is not. The default role is used when a directory group matches nothing. | [roles.py:216](backend/app/api/v1/roles.py#L216)<br>[auth.py:384](backend/app/api/v1/auth.py#L384) |
| AG-11 | Reference models, maturity, NORA deliverables and EA requirements can be approved only by someone who may also edit them. The committee therefore cannot approve any of them, although its description promises final approval of deliverables. | [reference_models.py:1171](backend/app/api/v1/reference_models.py#L1171)<br>[ea_requirements.py:245](backend/app/api/v1/ea_requirements.py#L245) |
| AG-12 | See the list in section 7.3. | [adm.py:722](backend/app/api/v1/adm.py#L722)<br>[scenarios.py:644](backend/app/api/v1/scenarios.py#L644) |
| AG-13 | Anyone who edits risks can accept one, including its owner. There is no limit by risk level. | [risks.py:648](backend/app/api/v1/risks.py#L648) |
| AG-14 | `stakeholders.manage` has no self-assignment rule, and Member holds it. A Member can become Process Owner and approve process revisions, or become a capability owner and confirm its maturity. | [stakeholders.py:126](backend/app/api/v1/stakeholders.py#L126) |
| AG-15 | One permission controls e-mail and logo, and also the review chain, the submitter rule, workflow activation, the effective date and how long audit records are kept (one day is allowed). | [settings.py:718](backend/app/api/v1/settings.py#L718)<br>[settings.py:1798](backend/app/api/v1/settings.py#L1798)<br>[settings.py:1984](backend/app/api/v1/settings.py#L1984) |
| AG-16 | The permission for card types also controls principles, standards, regulations, calculations and conformance policies. An architect who maintains principles must be able to change the metamodel. | [metamodel.py:2434](backend/app/api/v1/metamodel.py#L2434) |
| AG-17 | The audit log is a tab of a page that needs `admin.settings`. Role management needs `admin.users`. Tag management needs `admin.metamodel`. An auditor role with only `admin.events` has no screen. | [routePermissions.ts:226](frontend/src/lib/routePermissions.ts#L226)<br>[routePermissions.ts:225](frontend/src/lib/routePermissions.ts#L225) |
| AG-18 | Removing them from a role changes nothing: `bpm.manage_drafts`, `relations.view`, `reports.ppm_dashboard`, `users.invite`, `web_portals.view`. | [permissions.py:26](backend/app/core/permissions.py#L26)<br>[permissions.py:412](backend/app/core/permissions.py#L412) |
| AG-19 | A card owner without `relations.manage` sees relation buttons, but the server refuses. The same applies to decision links and diagram links. The two BPM card permissions are replaced by `card.edit`. | [relations.py:315](backend/app/api/v1/relations.py#L315)<br>[CardDetailContent.tsx:929](frontend/src/features/cards/CardDetailContent.tsx#L929) |
| AG-20 | The list of approval steps checks only the general reading right. Someone who knows the ID of a hidden card can read who decided it and their comments. | [cards.py:3479](backend/app/api/v1/cards.py#L3479) |
| AG-21 | Scenarios, rationalization, roadmaps and the PPM task and schedule tabs do not check write rights before drawing buttons. The server refuses the action. | [ScenarioPlanning.tsx:168](frontend/src/features/scenarios/ScenarioPlanning.tsx#L168)<br>[PpmGanttTab.tsx:540](frontend/src/features/ppm/PpmGanttTab.tsx#L540) |
| AG-22 | The server allows it, but the page guard needs `inventory.view`. This matters for a restricted "own cards only" role. | [routePermissions.ts:36](frontend/src/lib/routePermissions.ts#L36) |
| AG-23 | The button appears only for the role named `admin`. The server accepts `admin.settings`. | [ProcessNavigator.tsx:2805](frontend/src/features/bpm/ProcessNavigator.tsx#L2805) |
| AG-24 | *Project Architecture Alignment* and similar GovOrg pages open with `reports.ea_dashboard`, but their data needs `assessments.view`. No default role is affected; a custom role could be. | [routePermissions.ts:94](frontend/src/lib/routePermissions.ts#L94)<br>[govorg_reports.py:72](backend/app/api/v1/govorg_reports.py#L72) |
| AG-25 | `governance.approve_step` is needed by name for assessments, but an administrator passes for cards, maturity, NORA, requirements and reference models. `governance.verify_implementation` also accepts the wildcard. | [architecture_assessments.py:434](backend/app/api/v1/architecture_assessments.py#L434)<br>[cards.py:3572](backend/app/api/v1/cards.py#L3572) |
| AG-26 | Confirmation refuses only the recorder: a decision maker or the person who raised the review may confirm. The recorder may also be one of the named decision makers. | [arb_decisions.py:569](backend/app/services/arb_decisions.py#L569)<br>[arb_decisions.py:535](backend/app/services/arb_decisions.py#L535) |
| AG-27 | Only BPM Admin holds `assessments.review`. Nobody holds `arb.decide`, the recording permissions, `governance.assess_applicability` or `governance.verify_implementation` by role. | [permissions.py:888](backend/app/core/permissions.py#L888) |
| AG-28 | See section 2.4. Restricting a unit to its own cards is possible only by assigning people to each card. | [card_read_scope.py:91](backend/app/services/card_read_scope.py#L91) |
| AG-29 | An update adds new permissions to the code, not to existing roles. The earlier program assessment found that roles on the live site differ from the defaults. | [program_content.py:159](backend/app/services/program_content.py#L159) |
| AG-30 | A chain can name a role that does not exist or is archived. Then only an administrator can complete the review. | [settings.py:732](backend/app/api/v1/settings.py#L732) |

### 6.3 Fixed role names in the code

| Where | Rule | Assessment |
|---|---|---|
| [cards.py:3581](backend/app/api/v1/cards.py#L3581) and bulk approval | `admin` decides any chain step | **Remove** (AG-03) |
| [governance_service.py:119](backend/app/services/governance_service.py#L119) | Same rule for the screen | **Remove** (AG-03) |
| [deps.py:73](backend/app/api/deps.py#L73), `require_bpm_admin` | Old helpers | Nothing calls them; delete |
| [ProcessNavigator.tsx:2805](frontend/src/features/bpm/ProcessNavigator.tsx#L2805) | Reorder button | **Replace** (AG-23) |
| [users.py:202](backend/app/api/v1/users.py#L202) | The last administrator cannot be removed | Keep. A custom wildcard role is not counted |
| [auth.py:707](backend/app/api/v1/auth.py#L707) | Admin cannot be taken on through *View as role* | Keep. A custom wildcard role should be refused too |
| [ops.py:127](backend/app/api/v1/ops.py#L127) | Rescue account | Keep; time-limited and audited |
| [governance_service.py:34](backend/app/services/governance_service.py#L34) | Default chain names `chief_architect` and `ea_governance_committee` | Keep these role keys if the roles are renamed |
| `core/permissions.py` | Fallback role `member` | Acceptable |

### 6.4 Rules that exist only on the screen

I compared the screen checks with the server code. I found no protected change that the server leaves unchecked. These are the rules that exist only on the screen:

| Rule on the screen | What the server does | Risk |
|---|---|---|
| The Admin role cannot be edited | Accepts added permissions; refuses only removing the wildcard | **High** (AG-04) |
| Relations are described as needing `relations.view` | No check, only the card read scope | Low |
| *KPI Scorecard* page needs `inventory.view` | Any signed-in user, limited to readable cards | Low |
| Permission lists are shown only in administration | Any signed-in user can read the names and descriptions, not who holds them | Low |
| Principles, standards and regulations appear only on governed pages | Any signed-in user can read them | Low; probably acceptable |

---

## 7. Separation-of-duties assessment

### 7.1 Technical administration and approval authority

Technical administration should keep the system running. It should not decide architecture matters.

| Area | Administrator can decide today? | Target |
|---|---|---|
| Connected project reviews; recording, confirming and voiding | No, unless granted by name | Keep |
| Architecture assessments | No, unless granted by name | Keep |
| Other board reviews | **Yes** | No |
| Card review chain | **Yes, every step** | No |
| Exceptions, ADM gates, scenario merge, decisions, SoAW | **Yes** | No |
| Maturity, NORA, reference models, requirements | **Yes** | No |
| KPI verification, benefit confirmation, implementation verification | Yes, but never their own work | No |
| Switching off the submitter rule; shortening audit records | **Yes** | Needs a second person or a separate permission |

### 7.2 Conflicting permissions in the default roles

Each pair should normally be held by different people.

| Conflict | Permissions | Default roles holding both | Does the server stop the same person? |
|---|---|---|---|
| Prepare and review an assessment | `assessments.manage` + `assessments.review` | BPM Admin | Yes |
| Prepare and approve an assessment | `assessments.manage` + `governance.approve_step` | Chief Architect | Yes |
| Write a scenario and apply it | `scenarios.manage` + `scenarios.merge` | BPM Admin, Member, EA Working Team, Chief Architect | **No** |
| Request and approve an exception | `tech_standards.manage` + `tech_standards.approve_exception` | BPM Admin, Member, EA Working Team, Chief Architect | Yes |
| Do the phase and pass its gate | `adm.manage` + `adm.approve_gate` | BPM Admin, Member, EA Working Team, Chief Architect | **No** |
| Edit and approve a process | `bpm.edit` + `bpm.approve_flows` | BPM Admin | Only if the setting is on |
| Write and sign a decision | `adr.manage` + `adr.sign` | BPM Admin, Member, EA Working Team, Chief Architect | **No** |
| Write and sign a SoAW | `soaw.manage` + `soaw.sign` | BPM Admin, Member, EA Working Team, Chief Architect | **No** |

### 7.3 Approvals without an independence rule (AG-12)

| Approval | What is missing | Source |
|---|---|---|
| ADM gate: approve, skip, reopen | The person who did the phase may pass it | [adm.py:722](backend/app/api/v1/adm.py#L722) |
| Reference model publishing | The submitter may publish; a draft can be published without review | [reference_models.py:1162](backend/app/api/v1/reference_models.py#L1162) |
| EA requirement | The author may approve | [ea_requirements.py:245](backend/app/api/v1/ea_requirements.py#L245) |
| Scenario merge | The author may merge, and the status need not be *approved* | [scenarios.py:644](backend/app/api/v1/scenarios.py#L644) |
| Decision (ADR) and SoAW | The author may be the only signatory | [adr.py:832](backend/app/api/v1/adr.py#L832) |
| Past decision (ADR) | No second person confirms it, unlike board decisions | [adr.py:1321](backend/app/api/v1/adr.py#L1321) |
| Risk acceptance | The owner may accept | [risks.py:648](backend/app/api/v1/risks.py#L648) |
| KPI target | No check on who set the target | [kpi_measurement_service.py:371](backend/app/services/kpi_measurement_service.py#L371) |
| Benefit basis | The creator may validate, if they hold both permissions | [benefits.py:644](backend/app/services/benefits.py#L644) |
| Data model publishing | The editor may publish, if they hold both permissions | [data_models.py:424](backend/app/api/v1/data_models.py#L424) |
| Rationalization | No approval step exists | — |

### 7.4 Rules that already work and should be kept

- Nobody decides a board review they raised, administrators included.
- Preparers, reviewers and approvers of an assessment are different people.
- The person who records a committee decision cannot confirm it.
- A decision is voided only by someone who did not take, record or confirm it.
- The owner of a condition cannot waive it, and those who did the work cannot verify it.
- The requester of a technology exception cannot approve it.
- The creator of a maturity assessment and the owner of a NORA deliverable cannot approve them.
- KPI measurements and benefit actuals are confirmed by someone independent.

### 7.5 Reconciling the G1 to G7 permissions with the existing ones

The new permissions do not duplicate existing ones. They separate acts that `arb.manage` combined.

| Permission | Relation to existing permissions | Conclusion |
|---|---|---|
| `arb.view`, `arb.manage` | Unchanged. `arb.manage` still decides reviews outside the connected workflow | Limit to raising and preparing (AG-06) |
| `arb.decide` | Takes the decision out of `arb.manage` for connected reviews; also waives conditions | Use it for **all** board reviews |
| `arb.record_decision` | Similar to `adr.record` for decisions (ADR), which needs no confirmation | Keep both; add confirmation to `adr.record` |
| `arb.confirm_record` | No earlier equivalent | Keep; also refuse decision makers (AG-26) |
| `arb.void_decision` | Replaces deleting a decided review | Keep |
| `governance.approve_step` | Card chain, maturity, NORA, reference models, requirements and assessments outside the board | Too broad; do not use it for board decisions |
| `assessments.review` | Feeds the board decision | Keep; assign it to the Chief Architect, not BPM Admin |
| `governance.assess_applicability` | Decides whether a review is required | Keep |
| `governance.verify_implementation` | Also verifies board conditions | Keep; require it by name |

---

## 8. Proposed role model

This is a proposal for discussion. **Nothing has been assigned.**

### 8.1 Design rules

- Technical administration carries no approval rights.
- Preparing, deciding, recording and confirming are four different duties.
- The default role only reads.
- Business and technical owners get rights through stakeholder roles on their cards, not through a global edit right.
- Full administrator is an emergency account, not a daily role.
- Rules that compare people remain in force, whatever the role.

### 8.2 Alternatives

|  | A. Compact | B. Standard (recommended) | C. Combined duties |
|---|---|---|---|
| Idea | Few roles for a small team | One role for each duty | Small duties; one person may hold several |
| Roles | 8 | 14 | About 12 duties |
| Software change | None to create the roles | None to create the roles | **Yes**: several roles per person, on the server, the screens, sign-in mapping and imports |
| Strength | Simple | Clear responsibility; easy to audit | Fits real life, for example an architect who is also a committee member |
| Weakness | Recording, reviewing and verifying are shared, so more depends on person rules | A person with two duties needs a combined role | Most effort; conflicts between duties must be checked when assigned |
| Suitable when | Fewer than about 8 people work in EA | A department with a committee and a secretary | Many people hold two or more duties |

**Recommendation:** start with B. Use a combined role only for a person who really holds two compatible duties, and only after approval. Choose C later if more than two or three combined roles are needed.

**The compact alternative (A)** merges roles of B as follows:

| Compact role | Contains from B |
|---|---|
| Administrator (emergency) | Administrator |
| System administrator | Platform Administrator + Access Administrator |
| Chief Architect | Chief Architect |
| Enterprise Architect | Enterprise Architect |
| Committee Member | Governance Committee Member |
| Committee Secretary | Governance Secretary |
| Independent Verifier | Governance Assurance + Auditor + Finance Reviewer |
| Reader and Contributor | Reader + Contributor + Executive Reader + Project Office rights where approved |

### 8.3 The standard model (B)

| Role | Kind | Duty | Starting point |
|---|---|---|---|
| Administrator (emergency) | Technical | Emergency use only. Two named people | Admin |
| Platform Administrator | Technical | Runs settings, integrations and extensions. Decides nothing | New |
| Access Administrator | Technical | Creates users and assigns approved roles | New |
| Auditor | Control | Reads everything, including costs and the audit log. Changes no architecture data | New |
| Chief Architect | EA | Heads EA practice. Reviews assessments, decides whether a review is needed, takes the first review step, publishes content | `chief_architect`, reduced |
| Enterprise Architect | EA | Prepares and maintains architecture content and assessments. Approves nothing | `ea_working_team`, reduced |
| Governance Committee Member | Governance | Decides project reviews, exceptions and the last review step. Waives conditions | `ea_governance_committee`, extended |
| Governance Secretary | Governance | Raises reviews and records committee decisions. Never decides | New |
| Governance Assurance | Governance | Confirms recorded decisions, voids errors, verifies implementation and KPIs | New |
| Project Office | Business | Maintains projects, schedules and benefits | New |
| Finance Reviewer | Business | Validates and confirms benefits | New |
| Business or Technical Contributor | Business | Maintains the cards they own, through stakeholder roles. Asks the EA team for new cards | Replaces Member for most users |
| Executive Reader | Business | Reads executive dashboards and costs | New |
| Reader (default) | Business | Reads and comments. Default for new accounts | `viewer` |

Optional additions: **Process Manager** (`bpm.edit`, `bpm.assessments`; approval stays with the Chief Architect or process owners) and **Risk and Compliance Officer** (`risks.manage`, `grc.manage`, `compliance.manage`).

If the existing keys `chief_architect` and `ea_governance_committee` are kept, the default review chain continues to work.

### 8.4 Proposed permission matrix

● = proposed. ◐ = proposed with a condition explained below. Blank = not given. Columns: **Admin** = Administrator (emergency), **Plat** = Platform Administrator, **Acc** = Access Administrator, **Aud** = Auditor, **Chief** = Chief Architect, **EA** = Enterprise Architect, **Comm** = Governance Committee Member, **Sec** = Governance Secretary, **Assur** = Governance Assurance, **PMO** = Project Office, **Fin** = Finance Reviewer, **Contr** = Business or Technical Contributor, **Exec** = Executive Reader, **Read** = Reader (default).

| Permission | Admin | Plat | Acc | Aud | Chief | EA | Comm | Sec | Assur | PMO | Fin | Contr | Exec | Read |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `inventory.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `inventory.create` | ● |  |  |  | ◐ | ● |  |  |  |  |  |  |  |  |
| `inventory.edit` | ● |  |  |  | ◐ | ● |  |  |  |  |  |  |  |  |
| `inventory.archive` | ● |  |  |  | ◐ | ● |  |  |  |  |  |  |  |  |
| `inventory.delete` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `inventory.export` | ● |  |  | ● | ● | ● |  | ● |  |  | ● |  |  |  |
| `inventory.approval_status` | ● |  |  |  | ● | ◐ | ● |  |  |  |  |  |  |  |
| `inventory.bulk_edit` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `relations.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `relations.manage` | ● |  |  |  | ◐ | ● |  |  |  |  |  |  |  |  |
| `stakeholders.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `stakeholders.manage` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `comments.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `comments.create` | ● | ● | ● |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `comments.manage` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `documents.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `documents.manage` | ● |  |  |  |  | ● |  |  |  | ● |  |  |  |  |
| `diagrams.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `diagrams.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `diagrams.publish` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `data_models.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `data_models.edit` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `data_models.publish` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `data_models.export` | ● |  |  |  | ● | ● |  |  |  |  |  |  |  |  |
| `data_models.import` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `catalog.view` | ● | ● |  | ● | ● | ● |  |  |  |  |  |  |  |  |
| `catalog.manage` | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |
| `bpm.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `bpm.edit` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `bpm.manage_drafts` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `bpm.approve_flows` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `bpm.withdraw_flows` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `bpm.assessments` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `ppm.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `ppm.manage` | ● |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| `reports.ea_dashboard` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `reports.executive_dashboard` | ● |  |  | ● | ● |  | ● |  | ● | ● | ● |  | ● |  |
| `reports.bpm_dashboard` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `reports.ppm_dashboard` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `reports.portfolio` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `reports.roadmap_manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `rationalization.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `rationalization.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `tech_standards.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `tech_standards.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `tech_standards.approve_exception` | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| `tech_standards.delete_exception` | ● |  |  |  |  |  |  |  | ● |  |  |  |  |  |
| `arb.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `arb.manage` | ● |  |  |  | ◐ |  |  | ◐ |  |  |  |  |  |  |
| `arb.decide` |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| `arb.record_decision` |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |
| `arb.confirm_record` |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |
| `arb.void_decision` |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |
| `scenarios.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `scenarios.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `scenarios.merge` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `surveys.respond` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `surveys.manage` | ● |  |  |  | ● |  |  | ● |  |  |  |  |  |  |
| `soaw.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `soaw.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `soaw.sign` | ● |  |  |  | ● |  | ● |  |  |  |  |  |  |  |
| `soaw.comment` | ● | ● | ● |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `adr.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `adr.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `adr.sign` | ● |  |  |  | ● |  | ● |  |  |  |  |  |  |  |
| `adr.delete` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `adr.record` | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  |
| `adr.comment` | ● | ● | ● |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `adm.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `adm.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `adm.approve_gate` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `tags.manage` | ● | ● |  |  |  | ● |  |  |  |  |  |  |  |  |
| `bookmarks.manage` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `bookmarks.share` | ● |  |  |  | ● | ● |  |  |  |  |  |  |  |  |
| `bookmarks.odata` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `saved_reports.create` | ● |  |  |  | ● | ● |  | ● |  | ● |  | ● |  |  |
| `eol.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `eol.manage` | ● | ● |  |  |  | ● |  |  |  |  |  |  |  |  |
| `web_portals.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `web_portals.manage` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `notifications.manage` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `servicenow.view` | ● | ● |  | ● |  |  |  |  |  |  |  |  |  |  |
| `servicenow.manage` | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |
| `turbolens.view` | ● | ● |  | ● | ● | ● |  |  |  |  |  |  |  |  |
| `turbolens.manage` | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |
| `compliance.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `compliance.manage` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `risks.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `risks.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `grc.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `grc.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `governance.approve_step` | ● |  |  |  | ● |  | ● |  |  |  |  |  |  |  |
| `governance.assess_applicability` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `governance.verify_implementation` | ● |  |  |  |  |  |  |  | ● |  |  |  |  |  |
| `nora.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `nora.manage` | ● |  |  |  | ◐ | ● |  |  |  |  |  |  |  |  |
| `kpis.measure` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `kpis.verify` | ● |  |  |  |  |  |  |  | ● |  |  |  |  |  |
| `kpis.ratify_targets` | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| `maturity.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `maturity.manage` | ● |  |  |  | ◐ | ● |  |  |  |  |  |  |  |  |
| `assessments.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `assessments.manage` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `assessments.review` | ● |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| `reference_models.view` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `reference_models.manage` | ● |  |  |  | ◐ | ● |  |  |  |  |  |  |  |  |
| `reference_models.map` | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| `ai.suggest` | ● |  |  |  |  | ● |  |  |  |  |  | ● |  |  |
| `ai.portfolio_insights` | ● |  |  |  | ● | ● |  |  |  |  |  |  |  |  |
| `costs.view` | ● |  |  | ● | ● | ● | ● |  |  | ● | ● |  | ● |  |
| `benefits.view` | ● |  |  | ● | ● |  | ● |  | ● | ● | ● |  | ● |  |
| `benefits.manage` | ● |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| `benefits.validate` | ● |  |  |  |  |  |  |  |  |  | ● |  |  |  |
| `benefits.confirm` | ● |  |  |  |  |  |  |  |  |  | ● |  |  |  |
| `users.invite` | ● |  | ● |  |  |  |  |  |  |  |  |  |  |  |
| `admin.users` | ● |  | ● |  |  |  |  |  |  |  |  |  |  |  |
| `admin.roles` | ● |  | ● |  |  |  |  |  |  |  |  |  |  |  |
| `admin.metamodel` | ● | ◐ |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.settings` | ● | ◐ |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.business_calendar` | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.mcp` | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.events` | ● |  |  | ● |  |  |  |  |  |  |  |  |  |  |
| `admin.todos` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.migrate` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.impersonate` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.export_workspace` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.import_workspace` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.manage_extensions` | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.trust_extension_publishers` | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| `admin.dashboards` | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |

**Conditions**

| Role | Permission | Condition |
|---|---|---|
| Chief | `inventory.create`, `.edit`, `.archive`, `relations.manage` | Merging a scenario needs the right to make each change it contains. If another role merges scenarios, remove these. |
| Chief, Sec | `arb.manage` | It also decides reviews outside the connected workflow. Until AG-06 is closed, only the committee should decide, by written rule. |
| EA | `inventory.approval_status` | Needed only to submit cards. Safe only while the review chain is on. Alternatively the Chief Architect submits. |
| Chief | `reference_models.manage`, `maturity.manage`, `nora.manage` | Needed only because approval asks for the edit right (AG-11). By rule, the Chief Architect does not edit what they approve. |
| Plat | `admin.settings` | Also controls governance settings (AG-15). Changes to these need written approval by the EA owner. |
| Plat | `admin.metamodel` | Also controls principles and standards (AG-16). Changes are requested by the Chief Architect. |

**Kept for the emergency administrator only:** `inventory.delete`, `adr.delete`, `bookmarks.odata`, `compliance.manage`, `admin.todos`, `admin.migrate`, `admin.impersonate`, `admin.export_workspace`, `admin.import_workspace`, `admin.trust_extension_publishers`. `compliance.manage` moves to the Risk and Compliance Officer if you choose that role.

**Access Administrator is still a high-trust role.** Until AG-01 is closed, this person can give themself any role. Every role change should be reviewed by the Auditor.

**Check of this proposal:** I compared the matrix with the 23 conflicting pairs used in this assessment. No proposed role except the emergency administrator holds both sides of a pair. The emergency administrator does not hold the four by-name board permissions.

**Contributors and relations.** Until AG-19 is closed, contributors can edit their cards but not the relations. The EA team maintains those relations until then.

### 8.5 People and minimum numbers

| Duty | Minimum | Why |
|---|---|---|
| Administrator (emergency) | 2 | One must always remain |
| Committee members with decision rights | 2 or more | A member who raised or prepared a matter cannot decide it |
| Governance Secretary | 1, plus a deputy | Recording must not stop when one person is absent |
| Governance Assurance | 2 | Whoever confirmed a record cannot void it |
| Chief Architect | 1, plus a deputy | A review needs someone who did not prepare the assessment |

**Duties that may be combined:** Chief Architect with Executive Reader; Project Office with Contributor; Assurance with Auditor.

**Duties that must not be combined:** Secretary with Assurance; Committee Member with Secretary; Committee Member with Assurance; Enterprise Architect with Committee Member; any technical role with a governance role.

### 8.6 The connected workflow with these roles

| Step | Role |
|---|---|
| 1. Decide whether a review is needed | Chief Architect |
| 2. Prepare the assessment | Enterprise Architect |
| 3. Review the assessment | Chief Architect or deputy |
| 4. Raise the board review | Governance Secretary |
| 5a. Decide in Turbo EA | Governance Committee Member |
| 5b. Or record a decision taken in a meeting | Governance Secretary; committee members are named as decision makers |
| 6. Confirm the record (5b only) | Governance Assurance |
| 7. Close the conditions | Condition owner: Project Office or Contributor |
| 8. Verify the closure | Governance Assurance |
| 9. Waive a condition, if justified | Governance Committee Member who is not its owner |

---

## 9. Business decisions requiring your approval

| ID | Decision | Options | My recommendation |
|---|---|---|---|
| D-01 | Which roles exist today? | Allow a read-only export of the roles and user counts from the site you use, without names | Yes, before the roles session |
| D-02 | Role model | A Compact, B Standard, C Combined duties | B |
| D-03 | Several roles for one person | No; combined roles by exception; build support now | By exception first |
| D-04 | Default role for new accounts | Member, Contributor, Reader | Reader |
| D-05 | Who decides project reviews? | Each committee member alone; the chair only; the secretary records the committee decision | The secretary records the committee decision; the chair may decide directly |
| D-06 | Who confirms recorded decisions? | Governance Assurance; the committee chair; Internal Audit | Governance Assurance, not a decision maker |
| D-07 | Who may waive conditions? | Any committee member; the chair only | The chair or a named deputy |
| D-08 | Who voids decisions? | Governance Assurance; the emergency administrator | Governance Assurance |
| D-09 | Who approves technology exceptions? | Committee; Chief Architect; by impact | Committee now; by impact later |
| D-10 | Who passes ADM gates and merges scenarios? | Chief Architect; Committee | Chief Architect |
| D-11 | Administrators and approvals | Keep the exception; remove it everywhere | Remove it everywhere |
| D-12 | Card review chain | Keep off; turn on for all types; turn on for selected types | Selected types, after the roles are set |
| D-13 | Who may accept risks? | Anyone who edits risks; the risk owner's manager; by risk level | By level; high and critical by the committee |
| D-14 | May people assign themselves as card owners? | Yes; no; yes, with confirmation | No, except as Observer |
| D-15 | Access to costs | All architects; named roles only | Named roles. The proposal includes Enterprise Architect; please confirm |
| D-16 | Access by department | Not needed; card owners only; full department access | Card owners only for now |
| D-17 | Who changes governance settings? | Platform Administrator on written approval; a separate permission | A separate permission |
| D-18 | Separate Auditor role | Yes; no | Yes |
| D-19 | Who publishes portals and diagrams to people without an account? | Chief Architect; Platform Administrator | Chief Architect |
| D-20 | Transition of existing Member users | Change all at once; change by group after review | By group, after review |

D-01 to D-08 are needed before the workflow can be activated. The effective date and the formal ratification of the gate remain deferred, as you decided earlier.

---

## 10. Prioritized implementation recommendations

Nothing below has started. Each package needs your approval, and testing takes place only in a session you authorize. Size: S = small, M = medium, L = large.

| Order | Package | Closes | Type | Size |
|---|---|---|---|---|
| 1 | **Compare** the live roles with section 4 (read only) | AG-29 | Read only | S |
| 2 | **Agree** decisions D-02 to D-20 | — | Session | — |
| 3 | **Set up the roles** and move people by group. Start with ordinary roles that hold approval rights | AG-05, 07, 27 | Configuration | M |
| 4 | **Protect role administration.** Nobody changes their own role; only an administrator gives administrator rights; changes to by-name permissions need a second person; imports do not change roles without role administration rights; the default role never becomes an administrator role; archived roles give no access | AG-01, 02, 04, 09, 10 | Code | M |
| 5 | **One rule for approvals.** Remove the administrator exception; `arb.decide` for all board reviews; different people for different chain steps; close the two openings in recorded decisions | AG-03, 06, 25, 26, 30 | Code | M |
| 6 | **Independence rules** on the approvals in section 7.3 | AG-12, 13, 14 | Code | M |
| 7 | **Separate editing and approving**: submit, approve and reset for cards; approval without edit rights in four modules | AG-08, 11 | Code | M |
| 8 | **Split broad administration**: governance settings, architecture policy, audit retention; give each delegated administrator a page | AG-15, 16, 17 | Code | M |
| 9 | **Correct the remaining details**: permissions without effect, card grants, hidden card comments, buttons and pages | AG-18 to 24 | Code | M |
| 10 | **Several roles per person**, if you choose alternative C | D-03 | Code | L |
| 11 | **Access by department**, if you decide it is needed | AG-28 | Code | L |

Move two items of package 9 forward. **AG-19** (card grants) is needed before Members become Contributors, because a card owner otherwise cannot maintain the relations of their own card. **AG-20** (comments of hidden cards) is small and corrects access.

**Activation condition.** I recommend activating the connected workflow only after packages 1 to 5. Packages 6 to 9 can follow.

**Safe order for changing roles.** Create the new roles, test them with *View as role* and a test person for the by-name steps, move people in groups, and remove approval rights from Member last. *View as role* cannot test by-name permissions, because these do not count in that mode.

**Existing functions are kept.** No package removes a module or changes NORA. WP-4 to WP-8 remain deferred.

### Limits of this assessment

- It is based on code. No screen was opened and no request was sent.
- Roles on running sites were not read.
- The operation total was compared with the published API specification and matches. The counts for each permission and Appendix B come from an automated reading. An operation that chooses its permission at run time may show several, of which one applies.
- Extensions can add their own pages and operations. None was assessed.

---

## Appendix A. Pages and their permission

| Permission needed | Number | Pages |
|---|---|---|
| `adm.view` | 2 | `/ea-delivery/adm`, `/ea-delivery/adm/:workspaceId` |
| `admin.manage_extensions` | 1 | `/admin/extensions` |
| `admin.metamodel` | 3 | `/principles-catalogue`, `/admin/metamodel`, `/admin/conceptual-roles` |
| `admin.settings` | 1 | `/admin/settings` |
| `admin.users` | 1 | `/admin/users` |
| `adr.manage` | 1 | `/ea-delivery/adr/new` |
| `adr.view` | 2 | `/ea-delivery/adr/:id/preview`, `/ea-delivery/adr/:id` |
| `arb.view` | 1 | `/arb` |
| `assessments.view` | 2 | `/reports/capability-gaps`, `/reports/dga-evidence` |
| `benefits.view` | 1 | `/benefits` |
| `bpm.view` | 2 | `/bpm`, `/bpm/processes/:id/flow` |
| `catalog.view and data_models.view` | 1 | `/data-models/explore` |
| `costs.view` | 1 | `/reports/cost` |
| `data_models.view` | 3 | `/data-models`, `/data-models/:id`, `/data-models/:id/revisions/:number` |
| `diagrams.manage` | 1 | `/diagrams/:id/edit` |
| `diagrams.view` | 2 | `/diagrams`, `/diagrams/:id` |
| `eol.manage` | 1 | `/admin/eol` |
| `grc.view` | 1 | `/grc` |
| `inventory.view` | 65 | `/inventory`, `/cards/:id`, `/layers/overview`, `/layers/traceability`, `/layers/business`, `/layers/beneficiary`, `/layers/application`, `/layers/data`, `/layers/technology`, `/layers/business-summary`, `/layers/beneficiary-summary`, `/layers/application-summary`, `/layers/data-summary`, `/layers/technology-summary`, `/layers/security-summary`, `/layers/strategy`, `/layers/ai`, `/layers/ai-summary`, `/layers/technical`, `/layers/strategy-summary`, `/layers/technical-summary`, `/reports/application-layer`, `/reports/strategy-layer`, `/reports/business-layer`, `/reports/technology-layer`, `/reports/application-summary`, `/reports/strategy-summary`, `/reports/business-summary`, `/reports/technology-summary`, `/reports/mandate-positions`, `/reports/org-chart`, `/reports/kpi-scorecard`, `/reports/service-catalogue`, `/reports/value-chain`, `/reports/application-modules`, `/reports/data-ownership`, `/reports/data-domain`, `/reports/data-classification`, `/reports/app-data-crud`, `/reports/data-relationships`, `/reports/current-vs-target`, `/reports/gap-summary`, `/reports/target-landscape`, `/reports/transition-roadmap`, `/reports/tech-portfolio`, `/reports/cloud-adoption`, `/reports/tech-stack`, `/reports/security-controls`, `/reports/standards-matrix`, `/reports/principles-traceability`, `/reports/personas`, `/reports/journey-map`, `/reports/touchpoint-matrix`, `/reports/experience-heatmap`, `/reports/beneficiary-landscape`, `/reports/service-touchpoints`, `/reports/persona-beneficiary-mapping`, `/reports/strategic-house-nora`, `/reports/journey-map-nora`, `/reports/datacenter-distribution`, `/reports/network-topology`, `/reports/security-deployment`, `/capability-catalogue`, `/process-catalogue`, `/value-stream-catalogue` |
| `maturity.view` | 1 | `/maturity` |
| `nora.view` | 2 | `/nora-program`, `/reports/reference-models` |
| `ppm.view` | 3 | `/ppm`, `/ppm/:id`, `/ppm/:id/report` |
| `rationalization.view` | 1 | `/rationalization` |
| `reference_models.manage` | 1 | `/reference-models/manage` |
| `reference_models.view` | 2 | `/reference-models`, `/reference-models/:domain` |
| `reports.bpm_dashboard` | 1 | `/reports/process-map` |
| `reports.ea_dashboard` | 34 | `/reports/capability-map`, `/reports/lifecycle`, `/reports/dependencies`, `/reports/matrix`, `/reports/data-quality`, `/reports/eol`, `/reports/saved`, `/reports/catalog`, `/reports/transformation-roadmap`, `/reports/gap-analysis`, `/reports/project-alignment`, `/reports/mandate-coverage`, `/reports/digitization`, `/reports/application-overlap`, `/reports/open-source`, `/reports/infrastructure-concentration`, `/reports/security-alignment`, `/reports/ai-readiness`, `/reports/capability-coverage`, `/reports/time-rationalization`, `/reports/data-model-trace`, `/reports/inventory-readiness`, `/reports/service-traceability`, `/reports/interoperability`, `/reports/technology-landscape`, `/reports/strategic-house`, `/reports/strategy-cascade`, `/reports/impact`, `/reports/strategy-map`, `/reports/freshness`, `/reports/resilience`, `/reports/data-flow`, `/reports/initiative-gap-traceability`, `/reports/integration-status` |
| `reports.executive_dashboard` | 1 | `/reports/executive-value` |
| `reports.portfolio` | 2 | `/reports/portfolio`, `/reports/flexible-portfolio` |
| `risks.view` | 3 | `/layers/security`, `/reports/security-layer`, `/grc/risks/:id` |
| `scenarios.view` | 1 | `/scenarios` |
| `servicenow.manage` | 1 | `/admin/servicenow` |
| `soaw.manage` | 1 | `/ea-delivery/soaw/new` |
| `soaw.view` | 2 | `/ea-delivery/soaw/:id/preview`, `/ea-delivery/soaw/:id` |
| `soaw.view or adr.view` | 2 | `/ea-delivery`, `/reports/ea-delivery` |
| `surveys.manage` | 4 | `/admin/surveys`, `/admin/surveys/new`, `/admin/surveys/:id/results`, `/admin/surveys/:id` |
| `surveys.respond` | 1 | `/surveys/:surveyId/respond/:cardId` |
| `tech_standards.view` | 2 | `/reports/exceptions-waivers`, `/tech-standards` |
| `turbolens.manage` | 1 | `/admin/turbolens` |
| `turbolens.view` | 2 | `/turbolens`, `/turbolens/assessments/:id` |
| `web_portals.manage` | 1 | `/admin/web-portals` |

Open to every signed-in user: home, *View Library*, *My To-dos*, *Surveys* and extension pages (which check their own permission). Menus read the same table.

## Appendix B. API write operations by permission

An operation appears under every permission its code names. Shared checks are included.

**`inventory.view`** (2)  
POST/DELETE `/cards/{card_id}/me/observe`

**`inventory.create`** (5)  
POST `/capability-catalogue/import`; POST `/cards`; POST `/cards/bulk-create`; POST `/process-catalogue/import`; POST `/value-stream-catalogue/import`

**`inventory.edit`** (9)  
PATCH `/cards/bulk`; PATCH `/cards/{card_id}`; POST `/cards/{card_id}/promote-target`; POST `/cards/{card_id}/confirm`; POST/DELETE `/cards/{card_id}/logo`; POST `/cards/tags/bulk`; POST `/cards/{card_id}/tags`; DELETE `/cards/{card_id}/tags/{tag_id}`

**`inventory.archive`** (4)  
POST `/cards/bulk-archive`; POST `/cards/bulk-restore`; POST `/cards/{card_id}/archive`; POST `/cards/{card_id}/restore`

**`inventory.delete`** (3)  
POST `/cards/bulk-delete`; DELETE `/cards/{card_id}`; DELETE `/metamodel/types/{key}`

**`inventory.approval_status`** (3)  
POST `/cards/bulk-create`; POST `/cards/{card_id}/approval-status`; POST `/cards/bulk-approval-action`

**`inventory.bulk_edit`** (1)  
PATCH `/cards/bulk`

**`relations.manage`** (4)  
POST `/relations`; PATCH/DELETE `/relations/{rel_id}`; POST `/relations/bulk`

**`stakeholders.manage`** (5)  
POST `/cards/{card_id}/stakeholders`; PATCH/DELETE `/stakeholders/{stakeholder_id}`; POST `/stakeholders/bulk`; POST `/surveys/{survey_id}/apply`

**`comments.create`** (1)  
POST `/cards/{card_id}/comments`

**`comments.manage`** (2)  
PATCH/DELETE `/comments/{comment_id}`

**`documents.view`** (1)  
POST `/resources/bulk-delete`

**`documents.manage`** (8)  
POST `/cards/{card_id}/documents`; PATCH/DELETE `/documents/{doc_id}`; POST `/cards/{card_id}/file-attachments`; PUT `/file-attachments/{attachment_id}/content`; PATCH/DELETE `/file-attachments/{attachment_id}`; POST `/resources/bulk-delete`

**`diagrams.view`** (4)  
POST `/adr/{adr_id}/request-changes`; POST `/adr/{adr_id}/reject`; POST/DELETE `/diagrams/{diagram_id}/favorite`

**`diagrams.manage`** (10)  
POST `/diagrams`; PATCH/DELETE `/diagrams/{diagram_id}`; POST `/diagrams/{diagram_id}/versions/{version_id}/restore`; POST `/diagrams/{diagram_id}/cards`; DELETE `/diagrams/{diagram_id}/cards/{card_id}`; PUT `/diagrams/{diagram_id}/groups`; POST `/diagram-groups`; PATCH/DELETE `/diagram-groups/{group_id}`

**`diagrams.publish`** (2)  
POST/DELETE `/diagrams/{diagram_id}/publish`

**`data_models.view`** (3)  
POST `/data-models/reverse-engineering/preview`; POST `/data-models/{data_model_id}/validate`; PUT `/data-models/{data_model_id}/access`

**`data_models.edit`** (11)  
POST `/data-models`; PATCH `/data-models/{data_model_id}`; PUT/DELETE `/data-models/{data_model_id}/card`; POST `/data-models/reverse-engineering/apply`; POST `/data-models/{data_model_id}/inventory-proposal`; POST `/data-models/{data_model_id}/inventory-discovery`; POST `/data-models/{data_model_id}/commands`; POST `/data-models/{data_model_id}/views`; PATCH `/data-models/{data_model_id}/views/{view_id}`; POST `/data-models/{data_model_id}/copy-plan`

**`data_models.publish`** (2)  
PATCH `/data-models/{data_model_id}`; POST `/data-models/{data_model_id}/publish`

**`data_models.import`** (1)  
POST `/data-models/import`

**`catalog.manage`** (4)  
POST `/admin/catalog-connections`; PATCH/DELETE `/admin/catalog-connections/{conn_id}`; POST `/admin/catalog-connections/{conn_id}/test`

**`bpm.edit`** (10)  
PUT/DELETE `/bpm/processes/{process_id}/diagram`; POST `/bpm/processes/{process_id}/diagram/import`; PUT `/bpm/processes/{process_id}/elements/{element_id}`; PATCH `/bpm/processes/{process_id}/message-flows/{flow_id}`; POST `/bpm/processes/{process_id}/flow/drafts`; PATCH/DELETE `/bpm/processes/{process_id}/flow/versions/{version_id}`; POST `/bpm/processes/{process_id}/flow/versions/{version_id}/submit`; PUT `/bpm/processes/{process_id}/flow/versions/{version_id}/draft-elements/{bpmn_element_id}`

**`bpm.approve_flows`** (2)  
POST `/bpm/processes/{process_id}/flow/versions/{version_id}/approve`; POST `/bpm/processes/{process_id}/flow/versions/{version_id}/reject`

**`bpm.withdraw_flows`** (1)  
POST `/bpm/processes/{process_id}/flow/versions/{version_id}/withdraw`

**`bpm.assessments`** (3)  
POST `/bpm/processes/{process_id}/assessments`; PUT/DELETE `/bpm/processes/{process_id}/assessments/{assessment_id}`

**`ppm.manage`** (24)  
POST `/ppm/initiatives/{initiative_id}/reports`; PATCH/DELETE `/ppm/reports/{report_id}`; POST `/ppm/initiatives/{initiative_id}/costs`; PATCH/DELETE `/ppm/costs/{cost_id}`; POST `/ppm/initiatives/{initiative_id}/budgets`; PATCH/DELETE `/ppm/budgets/{budget_id}`; POST `/ppm/initiatives/{initiative_id}/risks`; PATCH/DELETE `/ppm/risks/{risk_id}`; POST `/ppm/initiatives/{initiative_id}/tasks`; PATCH/DELETE `/ppm/tasks/{task_id}`; POST `/ppm/tasks/{task_id}/comments`; PATCH/DELETE `/ppm/task-comments/{comment_id}`; POST `/ppm/initiatives/{initiative_id}/wbs`; PATCH/DELETE `/ppm/wbs/{wbs_id}`; POST `/ppm/initiatives/{initiative_id}/gantt/move`; POST `/ppm/initiatives/{initiative_id}/dependencies`; DELETE `/ppm/dependencies/{dep_id}`

**`reports.ea_dashboard`** (1)  
POST `/risks/promote/resilience/{card_id}`

**`reports.roadmap_manage`** (6)  
POST `/roadmaps`; PATCH/DELETE `/roadmaps/{roadmap_id}`; POST `/roadmaps/{roadmap_id}/milestones`; PATCH/DELETE `/roadmaps/milestones/{milestone_id}`

**`rationalization.manage`** (6)  
POST `/rationalization/assessments`; PATCH/DELETE `/rationalization/assessments/{assessment_id}`; POST `/rationalization/assessments/{assessment_id}/decisions`; PATCH/DELETE `/rationalization/decisions/{decision_id}`

**`tech_standards.view`** (2)  
POST `/architecture-assessments/from-standards-check`; POST `/tech-standards/exceptions/{exception_id}/withdraw`

**`tech_standards.manage`** (8)  
POST `/tech-standards`; PUT `/tech-standards/{standard_id}/scopes`; PATCH/DELETE `/tech-standards/{standard_id}`; POST `/tech-standards/{standard_id}/exceptions`; PATCH `/tech-standards/exceptions/{exception_id}`; POST `/tech-standards/exceptions/{exception_id}/remediation`; POST `/tech-standards/exceptions/{exception_id}/withdraw`

**`tech_standards.approve_exception`** (2)  
POST `/tech-standards/exceptions/{exception_id}/decision`; POST `/tech-standards/exceptions/{exception_id}/remediation/verify`

**`tech_standards.delete_exception`** (1)  
DELETE `/tech-standards/exceptions/{exception_id}`

**`arb.view`** (6)  
POST `/arb/{review_id}/decide`; POST `/arb/{review_id}/record`; POST `/arb/{review_id}/confirm`; POST `/arb/{review_id}/defer`; POST `/arb/{review_id}/void`; POST `/arb/{review_id}/conditions/{condition_id}/waive`

**`arb.manage`** (23)  
POST `/arb`; POST `/arb/{review_id}/decide`; POST `/arb/{review_id}/defer`; PUT `/arb/{review_id}/assessment`; PATCH/DELETE `/arb/{review_id}`; POST `/ea-requirements/{requirement_id}/raise-review`; POST `/arb/{decision_id}/actions`; PATCH/DELETE `/arb/{decision_id}/actions/{action_id}`; POST `/arb/{decision_id}/actions/{action_id}/complete`; POST `/arb/{decision_id}/actions/{action_id}/reopen`; POST `/arb/{decision_id}/implementation/submit`; PUT `/arb/{decision_id}/implementation/due-date`; PUT `/arb/{decision_id}/implementation/disposition`; POST `/arb_cond/{decision_id}/actions`; PATCH/DELETE `/arb_cond/{decision_id}/actions/{action_id}`; POST `/arb_cond/{decision_id}/actions/{action_id}/complete`; POST `/arb_cond/{decision_id}/actions/{action_id}/reopen`; POST `/arb_cond/{decision_id}/implementation/submit`; PUT `/arb_cond/{decision_id}/implementation/due-date`; PUT `/arb_cond/{decision_id}/implementation/disposition`

**`arb.decide`** (4)  
POST `/arb/{review_id}/decide`; POST `/arb/{review_id}/defer`; POST `/arb/{review_id}/conditions/{condition_id}/waive`; PATCH `/arb/{review_id}`

**`arb.record_decision`** (1)  
POST `/arb/{review_id}/record`

**`arb.confirm_record`** (1)  
POST `/arb/{review_id}/confirm`

**`arb.void_decision`** (1)  
POST `/arb/{review_id}/void`

**`scenarios.manage`** (5)  
POST `/scenarios`; PATCH/DELETE `/scenarios/{scenario_id}`; POST `/scenarios/{scenario_id}/changes`; DELETE `/scenarios/changes/{change_id}`

**`scenarios.merge`** (1)  
POST `/scenarios/{scenario_id}/merge`

**`surveys.respond`** (1)  
POST `/surveys/{survey_id}/respond/{card_id}`

**`surveys.manage`** (7)  
POST `/surveys`; PATCH/DELETE `/surveys/{survey_id}`; POST `/surveys/{survey_id}/preview`; POST `/surveys/{survey_id}/send`; POST `/surveys/{survey_id}/close`; POST `/surveys/{survey_id}/apply`

**`soaw.view`** (5)  
POST `/soaw/{soaw_id}/comments`; PATCH/DELETE `/soaw/{soaw_id}/comments/{comment_id}`; POST `/soaw/{soaw_id}/comments/{comment_id}/resolve`; POST `/soaw/{soaw_id}/comments/{comment_id}/reopen`

**`soaw.manage`** (22)  
POST `/soaw/{soaw_id}/comments`; PATCH/DELETE `/soaw/{soaw_id}/comments/{comment_id}`; POST `/soaw/{soaw_id}/comments/{comment_id}/resolve`; POST `/soaw/{soaw_id}/comments/{comment_id}/reopen`; POST `/soaw/{soaw_id}/history/{entry_id}/restore`; POST `/document-images/{kind}`; POST `/soaw`; PATCH/DELETE `/soaw/{soaw_id}`; POST `/soaw/{soaw_id}/request-signatures`; POST `/soaw/{soaw_id}/sign`; POST `/soaw/{soaw_id}/recall-signatures`; POST `/soaw/{soaw_id}/request-changes`; POST `/soaw/{soaw_id}/reject`; POST `/soaw/{soaw_id}/withdraw`; POST `/soaw/{soaw_id}/reopen`; POST `/soaw/{soaw_id}/revise`; POST `/soaw/{soaw_id}/duplicate`; POST `/soaw/{soaw_id}/swot`; DELETE `/soaw/swot/{entry_id}`; POST `/soaw/swot/{entry_id}/promote`

**`soaw.sign`** (3)  
POST `/soaw/{soaw_id}/sign`; POST `/soaw/{soaw_id}/request-changes`; POST `/soaw/{soaw_id}/reject`

**`soaw.comment`** (5)  
POST `/soaw/{soaw_id}/comments`; PATCH/DELETE `/soaw/{soaw_id}/comments/{comment_id}`; POST `/soaw/{soaw_id}/comments/{comment_id}/resolve`; POST `/soaw/{soaw_id}/comments/{comment_id}/reopen`

**`adr.view`** (10)  
POST `/adr/{adr_id}/request-changes`; POST `/adr/{adr_id}/reject`; POST `/adr/{adr_id}/comments`; PATCH/DELETE `/adr/{adr_id}/comments/{comment_id}`; POST `/adr/{adr_id}/comments/{comment_id}/resolve`; POST `/adr/{adr_id}/comments/{comment_id}/reopen`; POST `/soaw/{soaw_id}/sign`; POST `/soaw/{soaw_id}/request-changes`; POST `/soaw/{soaw_id}/reject`

**`adr.manage`** (31)  
POST `/adr`; POST `/adr/bulk-import`; PATCH/DELETE `/adr/{adr_id}`; POST `/adr/{adr_id}/duplicate`; POST `/adr/{adr_id}/request-signatures`; POST `/adr/{adr_id}/recall-signatures`; POST `/adr/{adr_id}/withdraw`; POST `/adr/{adr_id}/reopen`; POST `/adr/{adr_id}/revise`; POST `/adr/{adr_id}/files`; DELETE `/adr/{adr_id}/files/{attachment_id}`; POST `/adr/{adr_id}/cards`; DELETE `/adr/{adr_id}/cards/{card_id}`; POST `/adr/{adr_id}/diagrams`; DELETE `/adr/{adr_id}/diagrams/{diagram_id}`; POST `/adr/{adr_id}/comments`; PATCH/DELETE `/adr/{adr_id}/comments/{comment_id}`; POST `/adr/{adr_id}/comments/{comment_id}/resolve`; POST `/adr/{adr_id}/comments/{comment_id}/reopen`; POST `/adr/{adr_id}/history/{entry_id}/restore`; POST `/document-images/{kind}`; POST `/adr/{decision_id}/actions`; PATCH/DELETE `/adr/{decision_id}/actions/{action_id}`; POST `/adr/{decision_id}/actions/{action_id}/complete`; POST `/adr/{decision_id}/actions/{action_id}/reopen`; POST `/adr/{decision_id}/implementation/submit`; PUT `/adr/{decision_id}/implementation/due-date`; PUT `/adr/{decision_id}/implementation/disposition`

**`adr.sign`** (3)  
POST `/adr/{adr_id}/sign`; POST `/adr/{adr_id}/request-changes`; POST `/adr/{adr_id}/reject`

**`adr.delete`** (1)  
DELETE `/adr/{adr_id}`

**`adr.record`** (1)  
POST `/adr/{adr_id}/record`

**`adr.comment`** (5)  
POST `/adr/{adr_id}/comments`; PATCH/DELETE `/adr/{adr_id}/comments/{comment_id}`; POST `/adr/{adr_id}/comments/{comment_id}/resolve`; POST `/adr/{adr_id}/comments/{comment_id}/reopen`

**`adm.manage`** (9)  
POST `/adm/workspaces`; PATCH/DELETE `/adm/workspaces/{workspace_id}`; PATCH `/adm/phases/{phase_id}`; POST `/adm/phases/{phase_id}/mark-ready`; POST `/adm/phases/{phase_id}/artefacts`; PATCH/DELETE `/adm/artefacts/{artefact_id}`; POST `/adm/artefacts/{artefact_id}/waive`

**`adm.approve_gate`** (3)  
POST `/adm/phases/{phase_id}/approve`; POST `/adm/phases/{phase_id}/reopen`; POST `/adm/phases/{phase_id}/skip`

**`tags.manage`** (9)  
POST `/tag-groups`; PATCH/DELETE `/tag-groups/{group_id}`; POST `/tag-groups/{group_id}/tags`; PATCH/DELETE `/tag-groups/{group_id}/tags/{tag_id}`; POST `/cards/tags/bulk`; POST `/cards/{card_id}/tags`; DELETE `/cards/{card_id}/tags/{tag_id}`

**`bookmarks.manage`** (3)  
POST `/bookmarks`; PATCH/DELETE `/bookmarks/{bm_id}`

**`bookmarks.share`** (2)  
POST `/bookmarks`; PATCH `/bookmarks/{bm_id}`

**`bookmarks.odata`** (2)  
POST `/bookmarks`; PATCH `/bookmarks/{bm_id}`

**`saved_reports.create`** (1)  
POST `/saved-reports`

**`eol.view`** (1)  
POST `/cards/query/matches`

**`eol.manage`** (9)  
POST `/eol/mass-search`; POST `/eol/mass-link`; POST `/eol/custom-products`; PATCH/DELETE `/eol/custom-products/{key}`; POST `/eol/custom-products/{key}/cycles`; PATCH/DELETE `/eol/custom-products/{key}/cycles/{cycle_id}`; POST `/eol/custom-products/{key}/switch`

**`web_portals.manage`** (3)  
POST `/web-portals`; PATCH/DELETE `/web-portals/{portal_id}`

**`notifications.manage`** (2)  
PATCH `/notifications/{notification_id}/read`; POST `/notifications/mark-all-read`

**`servicenow.manage`** (11)  
POST `/servicenow/connections`; PATCH/DELETE `/servicenow/connections/{conn_id}`; POST `/servicenow/connections/{conn_id}/test`; POST `/servicenow/mappings`; PATCH/DELETE `/servicenow/mappings/{mapping_id}`; POST `/servicenow/mappings/{mapping_id}/preview`; POST `/servicenow/sync/pull/{mapping_id}`; POST `/servicenow/sync/push/{mapping_id}`; POST `/servicenow/sync/runs/{run_id}/apply`

**`turbolens.manage`** (16)  
POST `/turbolens/vendors/analyse`; POST `/turbolens/vendors/resolve`; POST `/turbolens/duplicates/analyse`; PATCH `/turbolens/duplicates/{cluster_id}/status`; POST `/turbolens/duplicates/{cluster_id}/promote-opportunity`; POST `/turbolens/duplicates/modernize`; POST `/turbolens/duplicates/modernizations/{assessment_id}/promote-opportunity`; POST `/turbolens/architect/phase1`; POST `/turbolens/architect/phase2`; POST `/turbolens/architect/phase3/options`; POST `/turbolens/architect/phase3/gaps`; POST `/turbolens/architect/phase3/deps`; POST `/turbolens/architect/phase3`; POST `/turbolens/assessments`; PATCH `/turbolens/assessments/{assessment_id}`; POST `/turbolens/architect/commit`

**`compliance.view`** (1)  
POST `/risks/promote/compliance/{finding_id}`

**`compliance.manage`** (8)  
POST `/compliance/compliance-scan`; POST `/compliance/compliance-findings`; PATCH/DELETE `/compliance/compliance-findings/bulk`; PATCH/DELETE `/compliance/compliance-findings/{finding_id}`; PATCH `/compliance/compliance-findings/{finding_id}/details`; POST `/compliance/compliance-findings/{finding_id}/ai-verdict`

**`risks.view`** (2)  
POST `/mitigation-tasks/{task_id}/occurrences/{occurrence_id}/complete`; POST `/mitigation-tasks/{task_id}/occurrences/{occurrence_id}/skip`

**`risks.manage`** (16)  
POST `/risks`; POST `/risks/bulk-import`; PATCH/DELETE `/risks/{risk_id}`; POST `/risks/{risk_id}/cards`; DELETE `/risks/{risk_id}/cards/{card_id}`; POST `/risks/promote/compliance/{finding_id}`; POST `/risks/promote/resilience/{card_id}`; POST `/risks/{risk_id}/governance-links`; DELETE `/risks/{risk_id}/governance-links/{instrument}/{record_id}`; POST `/risks/{risk_id}/mitigation-tasks`; PATCH/DELETE `/mitigation-tasks/{task_id}`; POST `/mitigation-tasks/{task_id}/occurrences/{occurrence_id}/complete`; POST `/mitigation-tasks/{task_id}/occurrences/{occurrence_id}/promote`; POST `/mitigation-tasks/{task_id}/occurrences/{occurrence_id}/skip`

**`grc.manage`** (8)  
POST `/improvement-opportunities`; POST `/improvement-opportunities/ai-suggest`; PATCH/DELETE `/improvement-opportunities/{opportunity_id}`; POST `/maturity/assessments/{assessment_id}/scores/{score_id}/promote-opportunity`; POST `/soaw/swot/{entry_id}/promote`; POST `/turbolens/duplicates/{cluster_id}/promote-opportunity`; POST `/turbolens/duplicates/modernizations/{assessment_id}/promote-opportunity`

**`governance.approve_step`** (24)  
POST `/cards/{card_id}/capability-assessments`; PATCH `/capability-assessments/{assessment_id}`; POST `/capability-assessments/{assessment_id}/submit`; POST `/capability-assessments/{assessment_id}/review`; POST `/cards/{card_id}/assessment-delegations`; POST `/assessment-delegations/{delegation_id}/revoke`; POST `/capability-assessments/{assessment_id}/confirm`; POST `/capability-assessments/{assessment_id}/approve-target`; POST `/architecture-gaps`; PUT `/architecture-gaps/{gap_id}/projects`; DELETE `/architecture-gaps/{gap_id}/projects/{project_id}`; POST `/architecture-gaps/{gap_id}/target-revisions`; POST `/architecture-gaps/{gap_id}/target-revisions/decide`; POST `/architecture-gaps/{gap_id}/submit-closure`; POST `/architecture-gaps/{gap_id}/decide-closure`; POST `/architecture-gaps/{gap_id}/withdraw`; POST `/architecture-assessments/{assessment_id}/decide`; POST `/cards/{card_id}/approval-status`; POST `/cards/bulk-approval-action`; PATCH `/ea-requirements/{requirement_id}`; PATCH `/maturity/assessments/{assessment_id}`; PATCH `/nora-program/deliverables/{deliverable_id}`; POST `/reference-models/{model_id}/reject`; POST `/reference-models/{model_id}/publish`

**`governance.assess_applicability`** (1)  
POST `/cards/{card_id}/ea-applicability`

**`governance.verify_implementation`** (3)  
POST `/adr/{decision_id}/implementation/verify`; POST `/arb/{decision_id}/implementation/verify`; POST `/arb_cond/{decision_id}/implementation/verify`

**`nora.manage`** (17)  
POST `/ea-requirements`; PATCH/DELETE `/ea-requirements/{requirement_id}`; POST `/ea-requirements/{requirement_id}/decisions`; DELETE `/ea-requirements/{requirement_id}/decisions/{link_id}`; POST `/ea-requirements/{requirement_id}/raise-review`; POST `/nea-evidence-packs`; DELETE `/nea-evidence-packs/{pack_id}`; POST `/nora-plateaus`; PATCH/DELETE `/nora-plateaus/{plateau_id}`; POST `/nora-segments`; PATCH/DELETE `/nora-segments/{segment_id}`; POST `/nora-program/deliverables`; PATCH/DELETE `/nora-program/deliverables/{deliverable_id}`

**`kpis.measure`** (2)  
POST `/kpis/{card_id}/measurements`; POST `/kpis/measurements/{measurement_id}/corrections`

**`kpis.verify`** (1)  
POST `/kpis/measurements/{measurement_id}/verify`

**`kpis.ratify_targets`** (1)  
POST `/kpis/{card_id}/target-ratifications`

**`maturity.manage`** (9)  
POST `/maturity/dimensions`; PATCH/DELETE `/maturity/dimensions/{dimension_id}`; POST `/maturity/assessments`; PATCH/DELETE `/maturity/assessments/{assessment_id}`; POST `/maturity/assessments/{assessment_id}/refresh-suggestions`; PATCH `/maturity/assessments/{assessment_id}/scores/{score_id}`; POST `/maturity/assessments/{assessment_id}/scores/{score_id}/promote-opportunity`

**`assessments.view`** (15)  
POST `/capability-assessments/{assessment_id}/review`; POST `/capability-assessments/{assessment_id}/approve-target`; POST `/architecture-gaps/{gap_id}/target-revisions/decide`; POST `/architecture-gaps/{gap_id}/decide-closure`; POST `/architecture-gaps/{gap_id}/withdraw`; POST `/architecture-assessments`; PATCH `/architecture-assessments/{assessment_id}`; POST `/architecture-assessments/{assessment_id}/items`; PATCH/DELETE `/architecture-assessments/{assessment_id}/items/{item_id}`; PUT `/architecture-assessments/{assessment_id}/requirements`; POST `/architecture-assessments/{assessment_id}/submit`; POST `/architecture-assessments/{assessment_id}/review`; POST `/architecture-assessments/{assessment_id}/decide`; POST `/architecture-assessments/{assessment_id}/new-version`

**`assessments.manage`** (25)  
POST `/cards/{card_id}/capability-assessments`; PATCH/DELETE `/capability-assessments/{assessment_id}`; POST `/capability-assessments/{assessment_id}/submit`; POST `/capability-assessments/{assessment_id}/review`; POST `/cards/{card_id}/assessment-delegations`; POST `/assessment-delegations/{delegation_id}/revoke`; POST `/capability-assessments/{assessment_id}/confirm`; POST `/capability-assessments/{assessment_id}/approve-target`; POST `/architecture-gaps`; PUT `/architecture-gaps/{gap_id}/projects`; DELETE `/architecture-gaps/{gap_id}/projects/{project_id}`; POST `/architecture-gaps/{gap_id}/target-revisions`; POST `/architecture-gaps/{gap_id}/target-revisions/decide`; POST `/architecture-gaps/{gap_id}/submit-closure`; POST `/architecture-gaps/{gap_id}/decide-closure`; POST `/architecture-gaps/{gap_id}/withdraw`; POST `/architecture-assessments`; PATCH `/architecture-assessments/{assessment_id}`; POST `/architecture-assessments/{assessment_id}/items`; PATCH/DELETE `/architecture-assessments/{assessment_id}/items/{item_id}`; PUT `/architecture-assessments/{assessment_id}/requirements`; POST `/architecture-assessments/{assessment_id}/submit`; POST `/architecture-assessments/{assessment_id}/new-version`

**`assessments.review`** (9)  
POST `/cards/{card_id}/capability-assessments`; PATCH `/capability-assessments/{assessment_id}`; POST `/capability-assessments/{assessment_id}/submit`; POST `/capability-assessments/{assessment_id}/review`; POST `/cards/{card_id}/assessment-delegations`; POST `/assessment-delegations/{delegation_id}/revoke`; POST `/capability-assessments/{assessment_id}/confirm`; POST `/capability-assessments/{assessment_id}/approve-target`; POST `/architecture-assessments/{assessment_id}/review`

**`reference_models.manage`** (13)  
POST `/reference-models/import`; POST `/reference-models`; PATCH/DELETE `/reference-models/{model_id}`; PATCH `/reference-models/{model_id}/narrative`; POST `/reference-models/{model_id}/submit`; POST `/reference-models/{model_id}/reject`; POST `/reference-models/{model_id}/publish`; POST `/reference-models/{model_id}/archive`; POST `/reference-models/{model_id}/items`; PATCH/DELETE `/reference-models/items/{item_id}`; POST `/reference-models/{model_id}/import`

**`reference_models.map`** (5)  
POST `/reference-models/items/{item_id}/mappings`; PATCH/DELETE `/reference-models/mappings/{mapping_id}`; POST `/reference-models/items/{item_id}/relationships`; DELETE `/reference-models/relationships/{relationship_id}`

**`ai.suggest`** (3)  
POST `/ai/suggest`; POST `/ai/suggest-eol-product`; POST `/improvement-opportunities/ai-suggest`

**`ai.portfolio_insights`** (1)  
POST `/ai/portfolio-insights`

**`costs.view`** (2)  
POST `/rationalization/assessments`; PATCH `/rationalization/assessments/{assessment_id}`

**`benefits.manage`** (5)  
POST `/benefits`; PATCH `/benefits/{benefit_id}`; POST `/benefits/{benefit_id}/close`; POST `/benefits/{benefit_id}/actuals`; POST `/benefits/{benefit_id}/assessments`

**`benefits.validate`** (2)  
POST `/benefits/{benefit_id}/validate`; POST `/benefits/{benefit_id}/reopen`

**`benefits.confirm`** (4)  
POST `/benefits/{benefit_id}/close`; POST `/benefits/{benefit_id}/actuals/{actual_id}/confirm`; POST `/benefits/{benefit_id}/actuals/{actual_id}/reject`; POST `/benefits/{benefit_id}/actuals/{actual_id}/reverse`

**`admin.users`** (10)  
POST `/dashboards/{dashboard_id}/reset`; PATCH `/settings/sso`; POST `/users/invitations/{invitation_id}/resend`; DELETE `/users/invitations/{invitation_id}`; PATCH `/users/bulk`; POST `/users/bulk-delete`; POST `/users`; PATCH/DELETE `/users/{user_id}`; POST `/users/{user_id}/unlock`

**`admin.roles`** (4)  
POST `/roles`; PATCH `/roles/{key}`; POST `/roles/{key}/archive`; POST `/roles/{key}/restore`

**`admin.metamodel`** (50)  
POST `/capability-assessments/{assessment_id}/confirm`; POST `/calculations`; PATCH/DELETE `/calculations/{calc_id}`; POST `/calculations/{calc_id}/activate`; POST `/calculations/{calc_id}/deactivate`; POST `/calculations/{calc_id}/test`; POST `/calculations/validate`; POST `/calculations/recalculate/{type_key}`; POST `/capability-catalogue/update-fetch`; POST `/cards/fix-hierarchy-names`; POST `/conformance/policies`; POST `/conformance/policies/{policy_id}/activate`; PUT `/data-models/roles`; POST `/metamodel/types/{key}/generate-references`; POST `/metamodel/types`; PATCH/DELETE `/metamodel/types/{key}`; POST `/metamodel/relation-types`; PATCH/DELETE `/metamodel/relation-types/{key}`; POST `/metamodel/relation-types/{key}/restore`; POST `/metamodel/principles`; POST `/metamodel/principles/bulk-import`; PATCH/DELETE `/metamodel/principles/{principle_id}`; POST `/metamodel/standards`; PATCH/DELETE `/metamodel/standards/{standard_id}`; POST `/metamodel/compliance-regulations`; PATCH/DELETE `/metamodel/compliance-regulations/{regulation_id}`; POST `/metamodel/resource-types`; PATCH/DELETE `/metamodel/resource-types/{resource_type_id}`; POST `/metamodel/categories`; PUT `/metamodel/categories/order`; PATCH/DELETE `/metamodel/categories/{key:path}`; POST `/metamodel/release/apply`; POST `/principles-catalogue/import`; POST `/process-catalogue/update-fetch`; PATCH `/settings/lifecycle-phase-help`; POST `/metamodel/types/{type_key}/stakeholder-roles`; PATCH/DELETE `/metamodel/types/{type_key}/stakeholder-roles/{role_key}`; POST `/metamodel/types/{type_key}/stakeholder-roles/{role_key}/archive`; POST `/metamodel/types/{type_key}/stakeholder-roles/{role_key}/restore`; PUT `/metamodel/types/{type_key}/stakeholder-roles/order`; POST `/value-stream-catalogue/update-fetch`

**`admin.settings`** (48)  
POST `/custom-locales`; POST `/custom-locales/catalogue/{code}/install`; PATCH/DELETE `/custom-locales/{code}`; POST `/custom-locales/{code}/strings`; POST `/custom-locales/{code}/translate`; POST `/custom-locales/{code}/translate/cancel`; POST `/nora-program/methodology`; PATCH `/settings/email`; POST `/settings/email/test`; PATCH `/settings/strategy-house`; PATCH `/settings/governance`; PATCH `/settings/currency`; PATCH `/settings/date-format`; PATCH `/settings/app-title`; PATCH `/settings/organization`; PATCH `/settings/navbar-style`; PATCH `/settings/login-branding`; PATCH `/settings/bpm-enabled`; PATCH `/settings/ppm-enabled`; PATCH `/settings/file-uploads-enabled`; PATCH `/settings/grc-enabled`; PATCH `/settings/sponsor-button-enabled`; PATCH `/settings/gamification-enabled`; POST `/settings/extension-store-check`; PATCH `/settings/announce-upgrades-enabled`; PATCH `/settings/update-check-enabled`; PATCH `/settings/extension-notices-enabled`; PATCH `/settings/bpm-separate-approver`; PATCH `/settings/turbolens-enabled`; PATCH `/settings/bpm-row-order`; PATCH `/settings/fiscal-year-start`; PATCH `/settings/initiative-report-staleness`; PATCH `/settings/govorg-reporting-rules`; PATCH `/settings/project-governance/activation`; PATCH `/settings/project-governance/effective-date`; PATCH `/settings/archive-retention-days`; PATCH `/settings/audit-log-retention-days`; POST/DELETE `/settings/logo`; POST/DELETE `/settings/favicon`; PATCH `/settings/sso`; PATCH `/settings/registration`; PATCH `/settings/ai`; POST `/settings/ai/test`; PATCH `/settings/enabled-locales`; PATCH `/settings/principles-display`

**`admin.business_calendar`** (3)  
PUT `/business-calendar/{fiscal_year}`; POST `/business-calendar/{fiscal_year}/confirm`; POST `/business-calendar/{fiscal_year}/unconfirm`

**`admin.mcp`** (2)  
DELETE `/auth/mcp/sessions/{session_id}`; PATCH `/settings/mcp`

**`admin.events`** (1)  
POST `/mutation-batches/{batch_id}/rollback`

**`admin.todos`** (3)  
PATCH/DELETE `/todos/{todo_id}`; POST `/todos/{todo_id}/promote`

**`admin.migrate`** (4)  
POST `/migration/upload`; PUT `/migration/{migration_id}/field-mappings`; POST `/migration/{migration_id}/apply`; DELETE `/migration/{migration_id}`

**`admin.impersonate`** (1)  
POST `/auth/impersonate`

**`admin.import_workspace`** (3)  
POST `/admin/workspace/import`; POST `/admin/workspace/import/{transfer_id}/apply`; DELETE `/admin/workspace/import/{transfer_id}`

**`admin.manage_extensions`** (12)  
PUT/DELETE `/admin/extensions/license`; POST `/admin/extensions/install`; POST `/admin/extensions/install/{install_id}/apply`; DELETE `/admin/extensions/install/{install_id}`; POST `/admin/extensions/store/claim`; POST `/admin/extensions/store/billing-portal`; POST `/admin/extensions/store/refresh-license`; POST `/admin/extensions/store/install`; POST `/admin/extensions/community/install`; PUT `/admin/extensions/{key}/enabled`; DELETE `/admin/extensions/{key}`

**`admin.trust_extension_publishers`** (2)  
POST `/admin/extensions/community/publishers`; DELETE `/admin/extensions/community/publishers/{publisher}`

**`admin.dashboards`** (5)  
POST `/dashboards`; PATCH/DELETE `/dashboards/{dashboard_id}`; POST `/dashboards/{dashboard_id}/duplicate`; POST `/dashboards/{dashboard_id}/reset`

**`card.view`** (2)  
POST/DELETE `/cards/{card_id}/me/observe`

**`card.edit`** (13)  
POST `/bpm/processes/{process_id}/flow/drafts`; PATCH/DELETE `/bpm/processes/{process_id}/flow/versions/{version_id}`; POST `/bpm/processes/{process_id}/flow/versions/{version_id}/submit`; PUT `/bpm/processes/{process_id}/flow/versions/{version_id}/draft-elements/{bpmn_element_id}`; PATCH `/cards/{card_id}`; POST `/cards/{card_id}/promote-target`; POST `/cards/{card_id}/confirm`; POST/DELETE `/cards/{card_id}/logo`; POST `/cards/tags/bulk`; POST `/cards/{card_id}/tags`; DELETE `/cards/{card_id}/tags/{tag_id}`

**`card.archive`** (4)  
POST `/cards/bulk-archive`; POST `/cards/bulk-restore`; POST `/cards/{card_id}/archive`; POST `/cards/{card_id}/restore`

**`card.delete`** (2)  
POST `/cards/bulk-delete`; DELETE `/cards/{card_id}`

**`card.approval_status`** (2)  
POST `/cards/{card_id}/approval-status`; POST `/cards/bulk-approval-action`

**`card.manage_stakeholders`** (5)  
POST `/cards/{card_id}/stakeholders`; PATCH/DELETE `/stakeholders/{stakeholder_id}`; POST `/stakeholders/bulk`; POST `/surveys/{survey_id}/apply`

**`card.manage_documents`** (8)  
POST `/cards/{card_id}/documents`; PATCH/DELETE `/documents/{doc_id}`; POST `/cards/{card_id}/file-attachments`; PUT `/file-attachments/{attachment_id}/content`; PATCH/DELETE `/file-attachments/{attachment_id}`; POST `/resources/bulk-delete`

**`card.manage_comments`** (2)  
PATCH/DELETE `/comments/{comment_id}`

**`card.create_comments`** (1)  
POST `/cards/{card_id}/comments`

**`card.bpm_approve`** (2)  
POST `/bpm/processes/{process_id}/flow/versions/{version_id}/approve`; POST `/bpm/processes/{process_id}/flow/versions/{version_id}/reject`

**`card.bpm_withdraw`** (1)  
POST `/bpm/processes/{process_id}/flow/versions/{version_id}/withdraw`

**`card.ratify_kpi_target`** (1)  
POST `/kpis/{card_id}/target-ratifications`

## Appendix C. Operations without a permission

### Open to every signed-in user

These were checked by type. Card data in them passes the card read scope or a card check; personal items belong to the user. The user list is not in this table, but note that every signed-in user can read names and e-mail addresses, because the people pickers need them.

| Module | Operations |
|---|---|
| `auth` | GET `/auth/me`, POST `/auth/stop-impersonating`, POST `/auth/refresh` |
| `bpm` | GET `/bpm/templates`, GET `/bpm/templates/{template_key}` |
| `calculations` | GET `/calculations/calculated-fields` |
| `cards` | POST `/cards/resolve-refs`, GET `/cards/counts`, GET `/cards/{card_id}/hierarchy`, GET `/cards/{card_id}/data-quality`, GET `/cards/{card_id}/approval-readiness`, GET `/cards/{card_id}/relation-summary`, GET `/cards/{card_id}/descendant-relations/summary`, GET `/cards/{card_id}/descendant-relations`, GET `/cards/{card_id}/archive-impact`, GET `/cards/{card_id}/restore-impact`, GET `/cards/{card_id}/my-permissions` |
| `card_logos` | GET `/card-logos/brand-icons`, GET `/card-logos/brand-icons/resolve` |
| `events` | PUT `/events/stream/{stream_id}/watch` |
| `extensions` | GET `/extensions/status`, GET `/extensions/ui-manifest`, GET `/extensions/agent-tools` |
| `favorites` | GET `/favorites`, POST `/favorites/{card_id}`, DELETE `/favorites/{card_id}` |
| `govorg_workbook` | POST `/govorg-workbook/preview`, POST `/govorg-workbook/import` |
| `mcp_sessions` | POST `/auth/mcp/sessions` |
| `metamodel` | GET `/metamodel/relation-types`, GET `/metamodel/relation-types/{key}`, GET `/metamodel/principles`, GET `/metamodel/standards`, GET `/metamodel/authoritative-sources`, GET `/metamodel/compliance-regulations`, GET `/metamodel/resource-types`, GET `/metamodel/categories` |
| `mutation_batches` | POST `/mutation-batches`, POST `/mutation-batches/{batch_id}/commit` |
| `relations` | GET `/relations` |
| `reports` | GET `/reports/my-workspace`, GET `/reports/kpi-scorecard` |
| `roles` | GET `/roles/permissions-schema` |
| `saved_reports` | GET `/saved-reports`, GET `/saved-reports/{report_id}`, PATCH `/saved-reports/{report_id}`, DELETE `/saved-reports/{report_id}` |
| `settings` | GET `/settings/framework-profile`, GET `/settings/strategy-house`, GET `/settings/governance`, GET `/settings/gamification-enabled`, GET `/settings/whats-new`, GET `/settings/lifecycle-phase-help`, GET `/settings/audit-log-retention-days` |
| `stakeholders` | GET `/stakeholder-roles` |
| `stakeholder_roles` | GET `/metamodel/types/{type_key}/stakeholder-roles`, GET `/metamodel/types/{type_key}/stakeholder-roles/{role_key}`, GET `/stakeholder-roles/permissions-schema`, GET `/metamodel/stakeholder-roles` |
| `tags` | GET `/tag-groups` |
| `todos` | GET `/cards/{card_id}/todos`, POST `/cards/{card_id}/todos`, POST `/todos` |
| `turbolens` | GET `/turbolens/status` |
| `users` | GET `/users/me/notification-preferences`, PATCH `/users/me/notification-preferences`, GET `/users/me/ui-preferences`, PATCH `/users/me/ui-preferences` |
| `viewpoints` | GET `/viewpoints`, GET `/viewpoints/coverage`, GET `/viewpoints/{code}` |

### Without a signed-in user

Sign-in, password reset, public settings, published portals and diagrams, logos, extension files, and hosted-site operations with a signature.

| Module | Operations |
|---|---|
| `auth` | POST `/auth/register`, POST `/auth/login`, GET `/auth/sso/config`, POST `/auth/sso/callback`, POST `/auth/proxy/session`, GET `/auth/validate-setup-token`, POST `/auth/set-password`, POST `/auth/logout`, POST `/auth/forgot-password`, GET `/auth/validate-reset-token`, POST `/auth/reset-password` |
| `card_logos` | GET `/cards/{card_id}/logo`, GET `/card-logos/brand-icons/{slug}.png` |
| `diagrams` | GET `/diagrams/public/{slug}/gate`, POST `/diagrams/public/{slug}/sso/callback`, GET `/diagrams/public/{slug}` |
| `extensions` | GET `/ext-assets/{key}/{version}/{asset_path:path}` |
| `mcp_sessions` | POST `/auth/mcp/sessions/refresh` |
| `ops` | GET `/ops/info`, POST `/ops/rescue-access`, DELETE `/ops/rescue-access`, GET `/ops/export` |
| `settings` | GET `/settings/bootstrap`, GET `/settings/currency`, GET `/settings/date-format`, GET `/settings/app-title`, GET `/settings/navbar-style`, GET `/settings/bpm-enabled`, GET `/settings/ppm-enabled`, GET `/settings/file-uploads-enabled`, GET `/settings/grc-enabled`, GET `/settings/sponsor-button-enabled`, GET `/settings/bpm-separate-approver`, GET `/settings/turbolens-enabled`, GET `/settings/bpm-row-order`, GET `/settings/fiscal-year-start`, GET `/settings/archive-retention-days`, GET `/settings/logo`, GET `/settings/favicon`, GET `/settings/sso/status`, GET `/settings/registration`, GET `/settings/enabled-locales`, GET `/settings/principles-display`, GET `/settings/mcp/status` |
| `web_portals` | GET `/web-portals/public/{slug}/gate`, POST `/web-portals/public/{slug}/sso/callback`, GET `/web-portals/public/{slug}`, GET `/web-portals/public/{slug}/relation-options`, GET `/web-portals/public/{slug}/cards`, GET `/web-portals/public/{slug}/ppm/portfolio`, GET `/web-portals/public/{slug}/bpm/process-map`, GET `/web-portals/public/{slug}/bpm/processes/{process_id}/flow` |
