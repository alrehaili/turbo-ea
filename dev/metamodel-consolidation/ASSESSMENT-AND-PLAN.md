# Phase 5: one government metamodel — assessment and plan

**Status:** approved by the product owner on 2026-12-30, with one change of direction: **Turbo EA is installed fresh, and no legacy NORA or TOGAF workspace is migrated.** Turbo EA becomes a government-ready platform based on NORA with one production metamodel. Priorities: adoption, usefulness in daily work, simplicity, maintainability.

Stage 5.1 (2.96.1) is accepted. Stage 5.2 is built (2.97.0, GovOrg metamodel 1.10.0) and waits for approval. No later stage starts before that. The decisions are in chapter 10.

## Summary

1. **GovOrg is the right foundation.** It already has a place for all 45 building blocks, 375 attributes and 314 relationships of the official DGA content metamodel (`backend/app/metamodel/govorg/trace.json`). What the NORA profile has beyond it are mostly earlier names for the same facts, and a few local additions.
2. **Seven NORA fields are worth taking over**: RTO, RPO, recovery tier and number of users of an application; personal data and retention period of a data entity; the link of a KPI to an executive indicator. Everything else is supported, a duplicate, or optional.
3. **Two shared features do not work on GovOrg today** (chapter 3): the *Resilience* report finds no critical service, and the compliance scan ignores the AI building blocks. They matter more to users than any missing field.
4. **Existing data would have been the hard part.** The two profiles share 47 card types but only 148 field keys and 69 relationship types. With a fresh installation this falls away: there is no migration check, no converter and no conversion.
5. **No new installation offers NORA any more**, since 2.80.0. What is left is a third, internal choice (`togaf`) that sample data and browser tests need.
6. **Order:** correct the defects (5.1), unify the metamodel (5.2), one production installation (5.3), retire the legacy NORA parts (5.4), accept a fresh installation (5.5).

## How this was assessed

| | |
|---|---|
| Baseline | Commit `2b9ca6e27`, version 2.96.0, GovOrg metamodel 1.9.0: Phases 1 to 4 complete, UX-05 included |
| Pull requests | #55, #56 and #57 are open and not merged. #56 is based on #55, #57 on #56. #53 and #54 are open and untouched |
| GovOrg | The shipped definition, read from its files |
| NORA | The stored metamodel of the local NORA test workspace (491 cards, 992 relationships, migration 193), read with a read-only connection. *Clearer section names* is not applied there; it changes no field |
| Not done | No test was run, no conversion was tried, and the trace was not compared again with the official document. GovOrg findings come from the code, not from a running workspace, unless noted |

Counts of cards and values describe that one workspace. They show where the difficulties are; another workspace has other numbers.

The full lists are beside this document:

| File | Content |
|---|---|
| [type-matrix.csv](type-matrix.csv) | All 72 card types |
| [field-matrix.csv](field-matrix.csv) | All 409 fields of the visible NORA card types, each with a recommendation and the way its values move |
| [govorg-only-fields.csv](govorg-only-fields.csv) | The 293 GovOrg fields without a NORA field of the same key |
| [relationship-matrix.csv](relationship-matrix.csv) | All 280 NORA relationship types and their GovOrg match |

The place given for a field is a proposal by meaning. It is kept as a reference; nothing is converted.

---

## 1. Current architecture and profile dependencies

There are **three** metamodels, not two.

| Profile | Where it comes from | New installation | Existing workspace |
|---|---|---|---|
| `govorg` | Generated definition, versioned releases, locked structure | Default | Updated by an administrator from a preview |
| `nora` | Only in databases created before 2.80.0 | Not possible | Frozen (GD-37). Changes only through `nora_updates.py` |
| `togaf` | `seed.py`, shared with the upstream project | Only with `SEED_PROFILE=togaf` | Kept up to date at each start while that setting stays |

**How the application knows the profile.** The value `frameworkProfile` is stored in the settings when the database is created. At start the backend fixes it for the whole process (`semantics.use_profile`), and the browser receives it once after sign-in. It can never be switched.

**The code asks one question: GovOrg or not.** It is asked in 94 places in 55 files (51 in the backend, 43 in the frontend), outside the module that owns the definition. NORA and `togaf` share the "not GovOrg" side. This has two consequences:

- **NORA is served by the wrong half.** The shared registry (`services/semantics.py`) tells a NORA workspace that its organization is *Organization*, its provider *Provider* and its technology product *IT Component*. The NORA profile hides exactly these card types. A report that asks for one of these roles can therefore read hidden cards and miss the visible *Organizational Unit* and *Service Provider* cards.
- **Retiring NORA alone removes little code.** The "not GovOrg" side has to stay as long as `togaf` exists for sample data, browser tests and upstream compatibility.

| Area | GovOrg | NORA (and `togaf`) |
|---|---|---|
| Start-up | `ensure_installed`: installs, repairs, waits for approval of a new release | Types are left alone |
| Editing | Definition locked; own fields, types and relationships allowed | Everything editable |
| Reports | 15 routes switch in `App.tsx`, further pages switch inside; 17 pages exist only here | Standard pages; 3 menu entries exist only here |
| Architecture layers | Eight, with AI | Seven |
| Relationship rules | Type, both ends, limits, circles and attribute values are checked | Circles and basic rules only |
| Governance | Connected project workflow, effective date, independent assessments, gaps, project alignment | Review board, decisions and exceptions, without the connected workflow |
| Excel | Workbook of the whole repository, data collection by department | Standard inventory export and import |
| Import from another platform | Refused | Offered |
| Workspace bundle | Only between GovOrg workspaces of the same release | Only between workspaces that are not GovOrg |

## 2. GovOrg and NORA compared

### 2.1 In numbers

| | NORA | GovOrg | In both |
|---|---|---|---|
| Card types | 48 visible, 16 hidden | 55 | 45 visible in both; 2 more (*Mandate*, *Data Domain*) are hidden in NORA |
| Fields | 409 (visible types) | 441 | 148 with the same key |
| Relationship types | 280 | 472 | 69 with the same key |
| Required fields | 3 | 30, plus 29 conditional rules | |
| Fields that count for completeness | 206 | 114 | |
| Mandatory relationships | 0 | 45 | |
| Relationship types with a limit | 0 (83 have a cardinality other than many to many) | 60 | |
| Types with a hierarchy | 14 (visible) | 6 | |
| Types with subtypes | 17 | None | |

### 2.2 Matrix

Classes: **S** already supported by GovOrg · **R** retain from GovOrg · **I** integrate from NORA · **C** consolidate a duplicate · **O** preserve as optional · **X** retire after approval · **D** owner decides.

| Area | Difference | Class | Benefit to users | Relevance to the framework | Effect on migration |
|---|---|---|---|---|---|
| **Card types** | 45 types are the same in both | S | One vocabulary | All 45 DGA blocks | Cards keep their ID |
| | Technology Product, Infrastructure Cluster, Cloud Environment, Data Model and four AI types only in GovOrg | R | Product and installed asset are kept apart; AI is visible | Extends the framework | None |
| | Organization, Provider, IT Component, Journey and others: hidden doubles in NORA | C | One place for each fact | The DGA block is the visible one | **96 of 491 cards** in the examined workspace, and possible doubles |
| | Business Context, Platform, Security Control, Data Product | D | Value streams and platforms are still used | Not DGA blocks | 22 cards have no single target |
| | Initiative carries delivery in NORA, Project in GovOrg | R | Strategy and delivery are separate | Both are DGA blocks | **Every initiative must be classified**, chapter 6 |
| **Fields** | 341 of 409 NORA fields have a place | S | – | – | Unchanged, renamed, converted, or text that becomes a link |
| | 31 duplicates, such as reference model codes and technical facts of a column | C | Less to fill in | Mapping is kept in the reference model | Codes need a published model first |
| | RTO, RPO, recovery tier, users, personal data, retention, indicator link | I | Continuity, privacy and executive targets work | National rules on continuity and personal data; the owner confirms which | Values are copied |
| | 13 fields such as process risk, regulatory relevance, persona pain points | O | Kept where used, not shown to all | Not needed for the DGA trace. Five are deferred attributes of the specification | Kept as fields of the workspace |
| | Order number of a pillar | X | One field less | None | Kept as a field of the workspace if filled |
| **List values** | Automation 3 steps against 0 to 4; maturity as words against 1 to 5; suitability 4 steps against 5; data classification on different scales | R | Comparable, with *Not assessed* | GovOrg scales are approved (GD-12, GD-20) | Needs an approved table. No value is guessed |
| **Relationships** | GovOrg says who owns, uses, supports, automates or changes | R | Clear impact and ownership | All 314 DGA relationships | 27% of stored links match one relationship, 44% several, 14% the same type, 14% none |
| **Cardinality** | Limits per side, enforced in GovOrg | R | One owner, one location | GovOrg decision GD-05 | One case in the examined workspace: an objective with two owners |
| **Section layouts** | GD-52 and GD-53 against the NORA updates | R | Approved names stay | None | Order and settings of approved sections restart; own sections stay |
| **Completeness** | Different weights and required facts | R | Fewer fields count | – | Scores change on conversion. Old and new scores cannot be compared |
| **Reference models** | Same module. NORA also stores codes on cards | C | One mapping | Six reference models | Codes become mappings |
| **Domains** | Seven layers against eight | R | AI gets its place | Extends the framework | None |
| **Reports and dashboards** | 17 GovOrg pages; 15 routes with two versions | R | Reports use precise relationships | 67 viewpoints on both | Saved reports, portals and bookmarks name old keys |
| | Persona catalog, journey satisfaction, touchpoint matrix | O | Useful to service designers | Partly in Beneficiary Experience | GovOrg records no satisfaction score |
| | *Resilience*, compliance scan | I | See chapter 3 | – | None |
| **Governance** | Board, decisions and exceptions are shared | S | – | – | History stays |
| | Connected workflow, assessments, gaps | R | One outcome per project | Governance practice | Inactive until the owner activates it |
| **Evidence** | *DGA evidence* (metamodel items) and the *NEA evidence workbook* (programme) | R / kept | They answer different questions | Both | Issued packs are files and stay as issued |
| **Import and export** | GovOrg workbook and data collection | R | Departments fill in one file | – | Old Excel templates stop fitting |
| | Import from another platform | D | Onboarding from another tool | None | Refused on GovOrg today |
| **Permissions** | Same registry and roles. GovOrg adds accountable owner, steward and technical manager on cards | S | – | – | Four NORA stakeholder roles need a match |
| **Extensions** | Same platform. GovOrg refuses changes to locked fields and the return of retired types | S | – | – | Fields of extensions move with their card type; each extension is checked |
| **Installation** | GovOrg by default | S | No choice to make | – | None |
| **NORA EA Program** | Shared by both, hidden only on `togaf` | Kept | Unchanged | Methodology | See 5.3 |

### 2.3 Where equal names mislead

- **Information classification and data sensitivity are not the same fact.** The code keeps them apart on purpose. A sensitivity must never become an official classification.
- **Initiative status** in NORA is health (*on track*, *at risk*). **Project status** in GovOrg is a stage (*approved*, *active*).
- **Total annual cost** and **annual operating cost** may cover different things. The owner of the figures has to say so.
- **Supports and Automates** are two facts (GD-31). NORA records *reads*, *creates*, *updates* or *orchestrates*; none of these tells which one applies.
- **Maturity** in GovOrg needs a date and a reason before the card can be approved (GD-07). NORA has neither.

## 3. What GovOrg is missing

| No. | Missing | Evidence | Why it matters | Recommendation |
|---|---|---|---|---|
| M-1 | **Resilience report finds no critical service** | It reads the field `businessCriticality`; GovOrg stores `criticality`. Checked with the function itself: a GovOrg application marked *Critical* is not counted | The report looks clean when nothing was examined. The change impact report and the risk proposal read the same function | Corrected in 5.1 |
| M-2 | **Recovery targets** (RTO, RPO, recovery tier) | No such field. The Resilience report and its risk proposal expect them | Continuity planning | Integrate, optional |
| M-3 | **Personal data and retention** | GovOrg has classification, storage and free-text storage rules, but no fact for either | Privacy questions are asked in everyday work | Integrate two optional fields |
| M-4 | **The link between a KPI and an executive indicator** | The executive page finds target and owner through `metricKey`; GovOrg has no field for it | Targets read *No approved target yet* although a KPI card exists | Integrate, for administrators |
| M-5 | **AI cards are not in the compliance scan** | It reads applications and infrastructure, and the old field *Has AI features* | GovOrg has the better AI model and does not use it | Corrected in 5.1 |
| M-6 | **Number of users** | No field | Helps to decide what to keep or retire | Integrate, optional |
| M-7 | **A building block that is not used cannot be hidden** | `check_type_edit` refuses it | 55 types for everybody works against *reduce complexity* and against customization | Allow it, chapter 4 |
| M-8 | **Column count and *Hidden from filters* do not stick on approved sections** | Confirmed in UX-05, already in `nextToDo.md` | Customization | Corrected in 5.1 |

Not missing, although it seems so: the **government service bus** (*Routed Through*, REL-170 and REL-802), **shared services** (*Ownership Scope*), **AI use** (*AI Adoption*), **reference model codes** (mappings) and **contract facts** (attributes of the contract relationship).

## 4. Recommended unified metamodel

**GovOrg continues under its own version number.** The next release, for example 1.10.0, only adds. No field, option or relationship is taken away.

1. **Core:** the 55 building blocks with their 441 fields as they are.
2. **Seven optional fields** (M-2, M-3, M-4, M-6). They are not required, have no weight, and stand in existing sections or one new section, *Resilience & Recovery*, the name approved for UX-05. Empty ones stay folded by Smart Field Visibility, so nobody sees more than today.
3. **Building blocks can be switched off**, under the existing Admin > Metamodel. An administrator may deactivate a type that has no cards, after a check of mandatory relationships, extensions and other dependencies that says what stands in the way. It leaves navigation, creation menus, filters and data collection templates, and can return at any time. Deactivation is not deletion, exempts no framework requirement and must not improve a compliance result: the framework check keeps counting the requirement as not met.
4. **Local content stays local.** Own fields, types, options, sections and relationships work as now and survive each release.
5. **Compliance stays in the background.** The mapping to the framework is kept in the trace and shown in the evidence report, never on a card.

**Not taken over:** the 31 duplicates, the hidden NORA types, and the codes on cards.

**Names.** The profile names *GovOrg* and *NORA* should disappear from what users read; the metamodel is simply *the metamodel*. The internal key `govorg` stays, since renaming it would touch every database, bundle and relationship key without any benefit.

## 5. Retirement of profile-specific functionality

### 5.1 Retired in stage 5.4

| Item | Place |
|---|---|
| NORA updates and their panel | `services/nora_updates.py`, `metamodel/nora/`, `NoraUpdatesPanel.tsx`, two API routes |
| The value `nora` and its special cases | `bootstrap.ts`, `MetamodelAdmin.tsx` |
| Vision and mission as settings | `/settings/strategy-house` |
| Organization lists that read both types | `type_groups.py` |
| Preview of hidden types | `legacy_reconciliation.py` |

Each item is removed only after a check that the unified metamodel, shared functions, the TOGAF tests and extensions do not need it. A legacy database that is still found is never converted, reset or deleted: the application explains clearly that it is not supported.

### 5.2 Depends on the standard metamodel (`togaf`)

Sample data, the browser tests, the security scan and most backend tests use it, and upstream releases change it. **Decided (D-4):** keep it as an internal test metamodel, take `SEED_PROFILE` out of the installation guides and example files, and refuse it in the installation check of a production system. New installations then have no choice to make. Removing it would mean new sample data, new browser tests and harder upstream merges, with no benefit to users.

### 5.3 Kept: NORA EA Program

Deferred by the owner. These parts are not changed in Phase 5, and each stage checks them:

- The page `/nora-program`, its API and the permissions `nora.view` and `nora.manage`.
- Stages, deliverables, requirements, opportunities, segments, target dates, SWOT, maturity and the NEA evidence workbook, with their data and files.
- The setting `noraMethodologyVersion`.

**Two dependencies to protect.** The evidence workbook measures business reference model coverage from the field `brmCode` or from a published model: codes must become mappings before the field goes. The page must also stay visible without the profile value.

## 6. Migration strategy

**None (D-2, D-3).** The product is installed fresh. No migration check, converter or conversion is built.

| Workspace | What happens |
|---|---|
| New installation | Gets the unified metamodel without a choice |
| Existing GovOrg workspace | The usual release: preview, backup, apply. Only additions |
| Legacy NORA or TOGAF database | Not migrated and not touched. Kept until the owner authorizes its removal (D-11) |

The examined NORA workspace (491 cards, 1,951 filled values, 992 relationships) showed that about a quarter of the values have no field in GovOrg and that 14% of the relationships match nothing. This confirms the decision. The full analysis is in the matrices beside this document.

## 7. Risks and compatibility

| No. | Risk | Severity | Protection |
|---|---|---|---|
| R-1 | A legacy database is started with a version that no longer supports it | High | The application explains it and changes nothing (5.4). Databases stay until the owner authorizes removal |
| R-2 | A production system starts with the TOGAF metamodel by mistake | High | Refused at initialization (5.3) |
| R-3 | A wrong meaning looks correct, such as sensitivity shown as classification | High | Classification and personal data stay separate facts. *Not assessed* where unclear |
| R-4 | Removing NORA code breaks the NORA EA Program | High | Chapter 5.3 is checked in every stage |
| R-5 | A deactivated building block hides a gap in the framework | High | Deactivation exempts nothing |
| R-6 | An own field has the key of one of the seven new fields | Medium | Reported in the preview before anything is applied |
| R-7 | Restricted amounts become visible in a report | High | Amounts only for users who may see costs |
| R-8 | Upstream merges get harder | Medium | Keep the standard metamodel and its side of the registry |
| R-9 | New fields discourage users | Medium | Optional, without weight, folded while empty |

The traceability mapping covers all 734 framework items. It is an internal mapping, **not an independent NORA certification**, and no text of the product may suggest otherwise.

## 8. Implementation stages

Each stage is its own pull request with its own approval. Pull requests #55, #56 and #57 are merged first, in this order.

| Stage | Content | Status |
|---|---|---|
| **5.1 Correct defects** | M-1, M-5, M-8 | Accepted (2.96.1) |
| **5.2 Unified metamodel** | Seven optional fields, activation of building blocks (M-2, M-3, M-4, M-6, M-7) | Built (2.97.0), waits for approval |
| **5.3 One production installation** | No profile in installation, examples, guides and screens; no accidental TOGAF production workspace | Not started |
| **5.4 Legacy NORA retirement** | Chapter 5.1 | Not started |
| **5.5 Fresh installation acceptance** | An isolated Docker installation, chapter 9 | Not started |

**What 5.1 changed**

- **Criticality** has one role in the registry (`semantics.field_key("criticality")`). *Resilience*, *Change Impact*, the risk proposal and the compliance scan read it. *Not assessed* counts as nothing recorded.
- **Resilience on GovOrg** follows only relationships that carry a change, towards what a service depends on. Without this, a unit that owns two critical applications would be a single point of failure. A critical service is an application; critical infrastructure and AI components appear as what it depends on.
- **Recovery targets** read *not available* while applications have no field for them. Stage 5.2 adds the fields, and the gaps and risk proposals of the page then appear by themselves.
- **AI building blocks** (use case, model, agent, knowledge base) are part of every compliance scan. Their type says that they are AI, so the detector does not ask for them. A person's recorded *no* still wins.
- **Section settings:** the column count, the column of a field and *Hidden from filters* are the workspace's, and survive a restart and a release. Subheadings inside an approved section are still not stored (section 8 of `nextToDo.md`).

**What 5.2 changed**

- **Seven optional fields** (GovOrg 1.10.0, GD-56). They have no weight and are never required, so no score moves. 0 is a recorded value, empty is not recorded, and *Not Assessed* is an answer of its own.

| Building block | Field | Kind and limits | Section |
|---|---|---|---|
| Application | Recovery Time Objective (RTO, hours) | Number, 0 or more | Resilience & Recovery |
| Application | Recovery Point Objective (RPO, hours) | Number, 0 or more | Resilience & Recovery |
| Application | Recovery Tier | Tier 1 to 4, Not Assessed | Resilience & Recovery |
| Application | Number of Users | Whole number, 0 or more | Access & Channels |
| Data Entity | Personal Data | Yes, No, Not Assessed | Classification & Handling |
| Data Entity | Retention Period (years) | Number, 0 or more | Classification & Handling |
| KPI | Executive Indicator | A list of six calculated figures; one KPI per figure, set by a metamodel administrator | Indicator Definition |

- **Where they are used:** *Resilience*, the risk proposed from a gap, *Application Rationalization*, *Data Ownership & Sources* and the executive dashboard. Nothing fills them in or suggests a value.
- **Activation** (GD-55) is `services/type_activation.py`. A building block stays active while it has cards, archived ones included, while an active one needs a relationship to it, or while a module, extension, open survey, published portal, open data collection or ServiceNow mapping works with it. Its relationship types follow it. Every writer that creates a card refuses an inactive one.
- **No exemption:** the evidence pack, the viewpoint coverage and the conformance rules go on counting an inactive building block.
- **A field a workspace added itself** under one of the new keys is taken over, with its values, when it has the same type and known options. Otherwise the update waits and names the field.

## 9. Acceptance criteria

**Fresh installation (5.5), on an isolated Docker installation**

- [ ] It asks for no profile, mentions none, and creates the unified metamodel and the administrator
- [ ] It holds no demonstration data unless that is asked for
- [ ] A production system cannot start with the TOGAF metamodel by accident
- [ ] Cards, relationships, metamodel customization, Excel import and export, reference models and governance work
- [ ] *Resilience* and *Change Impact* show critical applications, and AI cards appear in the compliance scan
- [ ] Right-to-left and left-to-right, light and dark, and pages without the internet are checked by eye
- [ ] Restricted cards and amounts appear to nobody without the right

**Unified metamodel (5.2)**

- [x] All 734 framework items still have a place; the evidence report agrees
- [x] An existing GovOrg workspace takes the release with no change to a field key, option, weight, requirement, value or score
- [x] The new fields are optional, weightless and folded while empty, in English and Arabic
- [x] An unused building block can be deactivated and reactivated; one with cards or dependencies cannot, and the reason is shown
- [x] Deactivation improves no compliance result
- [x] Own fields, types, options, sections, names and settings are unchanged

**Legacy (5.4)**

- [ ] A legacy database is left unchanged and the application explains why it does not support it

**NORA EA Program**

- [ ] Routes, permissions, data, files and the evidence workbook give the same result before and after each stage

**Delivery**

- [ ] Every stage has regression tests for CI, documentation in both languages, a version and a changelog entry
- [ ] No upstream change and no change to PRs #53 and #54

## 10. Decision register

Decided by the product owner on 2026-12-30.

| No. | Question | Decision |
|---|---|---|
| **D-1** | Foundation | GovOrg is the foundation of the unified metamodel |
| **D-2** | Legacy data | No migration is required |
| **D-3** | Way of migration | No migration engine is developed |
| **D-4** | Standard metamodel | TOGAF is kept strictly for internal testing and necessary upstream compatibility |
| **D-5** | Seven optional fields | Approved: RTO, RPO, recovery tier and number of users of an application; personal data (yes, no, not assessed) and retention period of a data entity; executive indicator mapping of a KPI |
| **D-6** | Unused building blocks | Administrators may deactivate and reactivate them |
| **D-7 to D-10** | Initiatives, business context, option tables, approvals after conversion | Not applicable |
| **D-11** | Existing databases | Kept until the owner explicitly authorizes their removal |

In the GovOrg decision register these are GD-54, GD-55 and GD-56 (`dev/govorg-metamodel/decision-register.md`).

**Already decided and respected here:** the NORA EA Program is studied separately; administrators keep customizing; content has one value in any language (GD-50); no upstream update.
