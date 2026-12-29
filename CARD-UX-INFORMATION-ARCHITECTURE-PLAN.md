# Card UX and Information Architecture Plan

**Status:** approved on 2026-12-29 and implemented on branch `feature/card-information-architecture` (version 2.92.0, GovOrg metamodel 1.8.0). Waiting for CI and for the product owner to merge.
**Audit baseline:** sections 1 to 15 and the annexes describe the state **before** the change. The result is in section 0.

## 0. Implementation record

### Decisions as approved

| # | Decision | Implemented as |
|---|---|---|
| D1 | Improve both profiles; GovOrg stays the strategic metamodel | GovOrg release 1.8.0, and a NORA update an administrator previews and applies |
| D2 | Approve the sections, as guidelines | Annexes A and B. A card may have more than five sections, or a section with one field, where that helps |
| D3 | Remove the ratios | A closed section says "No information yet" or how many required fields are missing |
| D4 | Hide `piiFlag`; no classification conversion | Hidden with its values kept, and only if no card holds a value only there. **The official classification scale is deferred.** Both values stay |
| D5 | Correct the weights as a separate step | A second NORA update with its own preview and its own Apply |
| D6 | Clearer labels, Arabic and English | 38 NORA labels; 24 GovOrg help texts |
| D7 | Existing mappings on cards, reports and evidence | A section on the card that reads and manages the existing mappings; no second store |

"Data quality" is now **Data completeness / اكتمال البيانات** in the application and the English and Arabic manual. Internal names, API fields and settings keep `data_quality`.

### What changed, by profile

| | NORA profile | GovOrg profile |
|---|---|---|
| Card types with a new layout | 42 | 49 of 55 |
| Fields moved | 274 | 259 of 441 |
| Fields added, removed or retyped | 0 | 0 |
| Labels or help texts | 38 labels | 24 help texts |
| Weights | 12 infrastructure types, separate update | none |

The fields of every type are in Annex A and Annex B. All cards also get section icons, no ratios, reference codes with names, and columns grouped by section in the inventory.

### Findings

| Finding | Result |
|---|---|
| F1 | Fixed. An explicit *No* counts as recorded in the section and in the key facts. The score already did |
| F2 | Fixed. Sensitivity is reported beside the classification, never as one, in the Reference Models, Data Classification, Data Domain and Data Ownership reports |
| F3 | Fixed. GovOrg uses reference mappings and *Ownership Scope: Shared*. No source reads "Not available" |
| F4 | Fixed as the separate weight update |
| F5, F6, F7, F8 | Fixed by the two layouts |
| F9, F10, F11, F12, F14 | Fixed |
| F13 | Partly. 24 help texts were added where the audit found unclear fields. Most fields still have none |

### Results that were verified

Checked by hand on 2026-12-29 on two throwaway databases with fictional sample cards: a GovOrg installation with 100 cards, and a copy of an older NORA workspace with 504 cards.

**Card data.** After both layouts were applied, values, scores, approval status and modified dates were identical on all 504 NORA cards, apart from one card edited on purpose. On GovOrg they were identical on all 100 cards, again apart from one card edited for the shared service test. That edit also set its approval to *Broken*, as any edit of an approved card does; it is the application in the pictures below. Fields added by an administrator were kept and named in the preview. The older *PII* flag stayed visible while a card held a value only there, and was hidden, with its value kept, once none did.

**Refusals.** A viewer gets 403, a GovOrg workspace 404 for the NORA updates, an outdated preview 409, and a second apply 409.

**Weights, before and after** (sample cards, preview and real result were the same):

| Card | Before | After | Why |
|---|---|---|---|
| Server, fully described | 78.7% | 70.6% | Costs no longer outweigh missing technical facts |
| Server, costs only | 33.6% | 11.8% | Two costs were worth a third of the score |
| Server, technical facts only | 18.9% | 23.5% | Technical facts count more |
| Server, empty | 0% | 0% | – |
| Network device | 64.6% | 66.7% | – |

Average of the four servers: 32.8% to 26.5%. A type with a minimum score for approval can therefore refuse a card it accepted before. The other ten types had no cards in the copy, so their effect was not measured.

**Reports and evidence workbook.** Workbooks were generated and opened in both profiles.

| Case | Business reference coverage | Shared services |
|---|---|---|
| GovOrg, no published model | Not available (was 0%) | 0, from *Ownership Scope* |
| GovOrg, one of five capabilities mapped | 20%, with code and element name | 1 |
| NORA, one of 91 capabilities with a code | 1.1%, marked "Code not in the published model" where it applies | 1 |

In the NORA copy, 15 of 16 data objects have a sensitivity and no classification. The reports now say so.

**Practical tasks.** Clicks from the opened card until the value is visible, on sample cards at 1440 × 900:

| Task | NORA before | NORA after | GovOrg before | GovOrg after |
|---|---|---|---|---|
| Process duration | 0 | 0 | 0; its calendar was in another section | 0, with its calendar |
| Application cost | 1 | 1 | 1 | 1 |
| Server cost | 0, in a section of 14 fields | 1, in *Cost* | 1 | 1 |
| Data classification | 0 | 0 | 0 | 0 |
| Capability maturity | 0 | 0 | 0 | 0 |
| Reference model mapping | 1, code only | 1, with names | Not on the card | 0, in the section header |

"Before" is read from the earlier layout and screenshots; "after" was measured in the browser. **Clicks changed little: the key facts at the top already did most of that work.** The gain is that a field stands where its subject is, and that a mapping no longer means leaving the card. NORA cards pay for it in length. Most have one more section and are 10 to 150 pixels taller; Government Service has three more (1048 to 1409 pixels) and Data Attribute two more (966 to 1174). On GovOrg, eight of the eleven cards compared got shorter; Application and the two infrastructure cards grew by 50 to 100 pixels.

Friction found and fixed during the check: the mappings first stood below 33 relations; they appeared twice on cards with a code field; the first letters typed in a code field did not filter the list; and the GovOrg Application no longer showed its business fit and *TIME* decision at a glance, so its assessment now opens with the card, as do the fees and service level of a government service.

**Screens.** English and Arabic, light and dark, 1440 and 390 pixels wide: no sideways scrolling on the cards checked. A viewer sees no edit controls and can follow a mapping to its element. A closed section opens from the keyboard. Card overview, inline values, *Edit all*, completeness breakdown, inventory columns, card creation, the three reports and both update previews were opened. Not every type was opened in every combination.

The two sample data objects differ in *Contains Personal Data* because that card was edited between the pictures to test the older flag.

![NORA application](dev/card-ux/nora-Application.jpg)
![NORA business process](dev/card-ux/nora-BusinessProcess.jpg)
![NORA data object](dev/card-ux/nora-DataObject.jpg)
![GovOrg business process](dev/card-ux/govorg-BusinessProcess.jpg)
![GovOrg application](dev/card-ux/govorg-Application.jpg)
![GovOrg network device](dev/card-ux/govorg-NetworkDevice.jpg)
![GovOrg application, Arabic and dark](dev/card-ux/govorg-Application-ar-dark.jpg)
![Preview of the weight update](dev/card-ux/nora-updates-preview.jpg)
![Data classification report](dev/card-ux/nora-classification-report.jpg)

### Not verified

- **No automated test was run locally.** New and changed tests wait for GitHub CI.
- **No user acceptance test.** Criterion A11, the short trial with three to five people, is open.
- Criterion A10: the Excel workbook finds fields by key and no key changed, but a 1.7.0 workbook was not imported into 1.8.0.
- Screen readers, print, tablets and browsers other than Chrome.

### GovOrg 1.8.0 release notes

- Fields are grouped by subject. *Additional Details*, *Sources and References* and *Key Dates* are gone.
- Every building block with fields opens with its first section visible. Application also opens *Assessment*, and Government Service *Fees & Service Level*.
- 24 fields have a clearer help text in English and Arabic.
- No field, option, relationship, rule, weight or required setting changes. No card is written.
- Decision GD-52 in the decision register.

### Updating

**New installation.** Nothing to do. It starts with GovOrg 1.8.0.

**Existing GovOrg workspace**

1. Take a backup and update the application to 2.92.0.
2. Open **Admin > Metamodel**, choose **Review changes**, then **Apply version**.
3. Do this before editing a card type. Until then the editor compares the type with 1.8.0 and refuses a change to its fields.

**Existing NORA workspace**

1. Take a backup and update the application to 2.92.0.
2. Open **Admin > Metamodel**. Under **Clearer card sections** choose **Review**, check the fields listed as your own, then **Apply**.
3. Decide about **Fairer completeness of infrastructure cards** separately. Read the average scores in its preview, and check any minimum score for approval first.

Neither update is applied on its own, and neither has an undo button: restore the backup, or move the fields back in the layout editor. The standard metamodel is not touched.

### Deferred

- The official data classification scale, and what happens to the older sensitivity values. This needs a decision by the data owner.
- Help texts for the remaining fields.
- *Not applicable* as an answer. Today an optional field that does not apply still lowers the score when it has a weight. Changing that would change scores, so it is only recorded here.
- The trial with real users.

---

**How this was audited.** The live metamodel of an existing NORA workspace with sample data, the shipped GovOrg definition 1.7.0, the code that reads sections and fields, and three card pages in the browser (Application, Business Process, Data Object; English, light theme). Arabic, dark theme, narrow screens, the edit forms and a running GovOrg installation were **not** looked at. No tests were run.

---

## 1. Executive summary

There are two metamodels in play, and they have two versions of the same problem.

| | NORA profile | GovOrg profile |
|---|---|---|
| Where it exists | Existing databases only, such as the one audited. The code no longer installs it (GD-37). | The default for every new installation. |
| Problem | 186 of 463 visible fields (40%), on 41 of 64 card types, sit under **NORA Alignment**. | No NORA section, but 178 of 441 fields (40%) sit under **Additional Details** or **Sources and References**. |
| Cause | A framework overlay was added beside the original sections. | A script sorts fields by how the specification classifies them, not by what users do. |
| Who can change it | An administrator, in Card Layout. | Only a new metamodel release; field positions are locked. |

**Changing only NORA Alignment would improve the old database and leave every new installation with the same difficulty.** This plan covers both.

The recommendation:

1. **Dissolve the three catch-all sections** and place each field where its subject belongs, with one shared set of section names. This is configuration: no field key, value, weight, required flag or relationship changes.
2. **Keep "Reference Model Mapping" for real reference model fields only.** It is a section of its own where a card has two or more such fields (Application, Business Capability). A single code sits at the end of the main section, under a sub-heading of that name.
3. **Replace the `2/4` counters** with a message only when something required is missing. The counter is also wrong today: an explicit *No* is counted as empty.
4. **Fix duplicates by decision, not by moving them.** Several NORA fields repeat an older field. In the local data the older one is filled and the NORA one is empty.

**The risk of moving fields is low.** Reports, imports, exports, scoring and approval rules find fields by key. In the local data, only 2 of the 186 NORA fields hold any value at all: `metricKey` on 5 KPIs and `capabilityType` on 1 capability.

## 2. Current UX/UI findings

| # | Finding | Evidence | Class |
|---|---|---|---|
| F1 | **The section counter counts an explicit "No" as empty.** The data-quality score counts it as filled, so the two disagree on the same card. | *Bill of Materials* shows "Data Information 2/4" with three values visible. `AttributeSection.tsx` tests `v !== false`; `data_quality.py` does not. | **P0** |
| F2 | **The Reference Models report misses classified data.** It reads only `dataClassification`; the value users filled is `dataSensitivity`. | All 15 sample data objects have a sensitivity, none a classification. The Data Classification report does fall back to the older field. | **P0** |
| F3 | **The evidence workbook does not fit GovOrg.** Its BRM Coverage sheet reads `brmCode` and Shared Services reads `sharedService`; neither field exists there, so they would show 0% and nothing. | `nea_evidence.py` against the GovOrg definition. Read in code, not run. | **P0** |
| F4 | **Costs dominate the quality score of 11 infrastructure types** in the NORA profile. Field weights were given the field's position (1, 2, 3 … 20, 21). | Costs are 89% of field weight on Datacenter, 85% on Network Circuit, 34% on Server. GovOrg uses 0 or 1 and is not affected. | **P0**, needs approval |
| F5 | NORA Alignment mixes unrelated subjects. | Section 1; 41 types. | P1 |
| F6 | GovOrg places fields by document class. | Under *Sources and References*: project manager, job grade, data steward, application URL, process execution steps. Process *Duration* and *Duration Calendar* are in different sections. | P1 |
| F7 | **Seven GovOrg types open with every field section closed**, because they have no Core Information: Service Provider, Position, Role, Physical Host, Network Device, Containerization Engine, Infrastructure Management Tool. | Section settings in the definition. | P1 |
| F8 | GovOrg is fragmented: 64 sections hold a single field. | Example: Service Provider has 3 fields in 2 closed sections. | P1 |
| F9 | Ratios such as `0/7` beside "NORA Alignment" read as a compliance result. | Seen on all three cards. | P1 |
| F10 | The inventory column chooser is one flat list of fields, with no sections. Many labels are only understood in context ("Code", "Function", "Role"). | `InventoryFilterSidebar.tsx` flattens the sections. | P1 |
| F11 | Reference codes are plain text until a model is published. Then the field becomes a searchable list, but it searches and shows the code, not the name. | `RmCodeFieldEditor`. Both local models are drafts, so all codes are plain text today. | P1 |
| F12 | A GovOrg card shows nothing about its reference model mappings. They exist only on the reference model pages. | No card component reads them; the GovOrg types have no code fields. | P2, decision D7 |
| F13 | There is almost no help text: none in the NORA profile, 18 of 441 fields in GovOrg. | Metamodel. | P1 |
| F14 | Every custom section has the same icon. | Seen on all three cards. | P2 |

**What already works and should be kept:** key facts at the top, only the first section open by default, "Edit all fields", "Fill in" on an empty section, two columns on wide screens, required fields marked, sub-headings inside a section, and field help. No new screen is needed.

## 3. Complete card-type inventory

| Architecture | NORA profile (64) | GovOrg profile (55) |
|---|---|---|
| **Strategy** | Vision, Mission, Pillar, Objective, KPI, *Platform*, Initiative, Project | Vision, Mission, Objective, Pillar, Initiative, Project, KPI |
| **Business** | *Organization*, *Business Context*, *Beneficiary Persona*, *Journey*, *Mandate*, *Journey Improvement*, Business Capability, Processes Group, Business Process, Activity, Organizational Unit, Position, Role, Policy, Service Provider, Government Service, Product, Model/Template | Organizational Unit, Mandate, Business Capability, Business Process, Service, Policy, Service Provider, Processes Group, Activity, Product, Position, Role, Model/Template |
| **Beneficiary Experience** | Beneficiary, Persona, Beneficiary Journey, Phase, Step, Channel | Beneficiary, Beneficiary Journey, Persona, Journey Phase, Journey Step |
| **Application** | Application, Application Module, Application Function, Interface | Application, Application Module, Application Function, Technical Integration Interface |
| **Data** | *Data Domain*, *Data Product*, *Data Term*, *Data Dictionary*, Data Object, Data Attribute, Data Exchange, Data Vault | Data Entity, Data Vault, Data Attribute, Data Model, Data Domain |
| **Technology** | *IT Component*, *Tech Category*, *Provider*, *Location*, Datacenter, Physical Host, Server, Storage, Network Device, Network Circuit, Containerization Engine, Infrastructure Service, Infrastructure Management Tool, Peripheral Device, License | Data Center, Physical Host, Server, Network Device, Network Link, Storage, Containerization Engine, Infrastructure Management Tool, License, Infrastructure Service, Peripheral Device, Technology Product, Infrastructure Cluster, Cloud Environment |
| **Security** | *Security Function*, Security Service, Security Control, Security Software, Security Hardware | Security Hardware, Security Software, Security Service |
| **AI** | – | AI Use Case, AI Model, AI Agent, AI Knowledge Base |

*Italic = hidden in the local installation (16).* The standard upstream metamodel (`SEED_PROFILE=togaf`) has no NORA section and is not changed.

## 4. Current and proposed section structure

The structure of **every** card type is in **Annex A** (NORA profile) and **Annex B** (GovOrg). These rules produced it:

1. **Name the subject, not the framework** and not the importance of the field.
2. **The first section answers "what is this?"** and is the only one open.
3. **No section for a single field.** It joins the closest subject.
4. **At most five field sections.** GovOrg Application has six, down from seven, because it has 36 fields.
5. **The same subject has the same name on every type**: Cost, Operation & Support, Technical Information.
6. **Related facts sit together**: a value beside its date, a duration beside its calendar.

| | Types changed | Unchanged | Fields moved | Field sections before → after |
|---|---|---|---|---|
| NORA profile | 42 | 22 | 274 (186 from NORA Alignment) | 96 → 107 |
| GovOrg | 49 | 6 | 259 | 172 → 105 |

The NORA profile gains 11 sections. This comes mainly from infrastructure types, where one section of up to 14 fields is split so that costs and support stand apart, as they already do in GovOrg.

### Application (NORA profile)

Your proposed mapping is adopted. Five sections before, five after.

| Section | Fields |
|---|---|
| **Application Information** (open) | Layer, Hosting, Development Type, Source Type, Commercial, Automation Level, Access Channel, National Shared Service, AI Features, URL, Launch Date |
| **Assessment** | Business Criticality, Functional and Technical Suitability, TIME, RTO, RPO, Recovery Tier |
| **Cost & Ownership** | Total Annual Cost, Capital Cost, Users, Product Name, Contractor |
| **Technical Information** | Architecture Pattern, Development Technology, Authentication Method |
| **Reference Model Mapping** | ARM Code, ARM Category |

*Application Profile* disappears: it described the same subject as Application Information.

### Business Process (NORA profile)

| Section | Fields |
|---|---|
| **Process Classification** (open) | Process Type, Process Classification, Maturity, Automation Level, Risk Level |
| **Operational Details** | Frequency, Trigger, Inputs, Outputs, Duration, Documentation URL |
| **Beneficiaries & Participants** | Beneficiary Type, Participating Entities |
| **Business Rules** | Business Rules, Regulatory Relevance |

One change to your mapping: *Regulatory Relevance* moves beside *Business Rules*, so that section does not hold a single field.

## 5. Field-by-field mapping

Annexes A and B list every field in its proposed section, and every moved field with its key, old section and new section. Annex A also shows how many local cards have a value. A script checked that each visible field appears exactly once.

The system field *Hierarchy Level* is never shown on a card. It stays in the first section and is left out of the tables and counts.

## 6. Duplicate and overlapping attributes

Nothing here is merged or deleted by this plan. The proposed action applies only after approval (D4).

| Card type | Overlap | Local data | Proposed action | Class |
|---|---|---|---|---|
| Data Object | `dataSensitivity` and `dataClassification` | 15 filled, 0 filled | Place side by side. The scales differ (*internal, confidential* against *secret, top secret*), so values must **not** be converted automatically. Choose one as the official answer. | P0 |
| Data Object | `isPersonalData` and `piiFlag` | 15 filled, 0 filled | Same question twice. Keep `isPersonalData`, hide `piiFlag`. | P0 |
| Business Capability | `capabilityLevel` (calculated) and `brmLevel` | 90 filled, 0 filled | Keep both: one is the position in the tree, the other the level in the reference model. Explain it in help text. | P1 |
| Business Capability | `isCoreCapability` and `capabilityType` | 24 and 1 | Different scales. Keep both, side by side. | P2 |
| Business Process | `processClassification` (main, sub) and the subtype / hierarchy | 0 filled | Keep; propose the label **Process Level**, since its section is also called Process Classification. | P1 |
| Business Process | `participatingEntities` and the ownership and role relationships | 0 filled | Relationships are the source of truth. Use the text only for outside parties with no card. | P1 |
| Business Process | Inputs / Outputs and the Data Object relationship / BPMN | 0 filled | Keep as a short summary. Data that has a card belongs in the relationship. | P1 |
| Business Process | `businessRules` and the Policy relationship | 0 filled | Keep: a rule in words is not a policy card. | P2 |
| Application | `sourceType`, `developmentType`, `commercialApplication` | 0, 0, 58 | Three related questions. Side by side with help; review later. | P2 |
| Application | `launchDate` and lifecycle *Active* | 0 filled | Lifecycle drives the reports. Say in help that this is the original launch date. | P1 |
| Application | `contractor` / `developmentTechnology` and the provider / technology relationships | 0 filled | Prefer the relationship when a card exists. | P2 |
| Initiative, Project, Policy, Product, Data types | Sponsor, manager, owner and steward as text, and the Stakeholders tab | 0 on Initiative; Data Owner 15 of 15 | Text gives no permissions or notifications. Group them now; a move to stakeholders is a separate decision. | P1 |
| GovOrg Project, Data Entity | `manager` and `dataSteward` text, and stakeholder roles | not measured | Same, in GovOrg terms. | P1 |
| 20 NORA types | `code`, and the automatic card ID | 0 filled | Keep: this is the organization's own code. Propose the label **Official Code**, as in GovOrg. | P2 |
| Infrastructure types | `supportEndDate` and the End of Life section | not measured | Keep: contract support and vendor end of life are different facts. | P2 |
| Data Object | `securityControls` and the Security Control relationship | 0 filled | The Security Controls report reads the field by key; check it before hiding the field. | P1 |

## 7. Proposed section names

Existing names that stay are included. The first section keeps its present name on each NORA type.

| English | العربية |
|---|---|
| Access & Channels | الوصول والقنوات |
| Activity Details | تفاصيل النشاط |
| Application Information | معلومات التطبيق |
| Assessment | التقييم |
| Attribute Details | تفاصيل السمة |
| Autonomy & Control | الاستقلالية والتحكم |
| Beneficiaries & Channels | المستفيدون والقنوات |
| Beneficiaries & Participants | المستفيدون والمشاركون |
| Beneficiaries & Rules | المستفيدون وقواعد العمل |
| Business Context Information | معلومات سياق الأعمال |
| Business Rules | قواعد العمل |
| Business Value | القيمة للأعمال |
| Capability Assessment | تقييم القدرة |
| Capability Information | معلومات القدرة |
| Circuit Details | تفاصيل الدائرة |
| Classification & Handling | التصنيف والتعامل مع البيانات |
| Component Information | معلومات المكوّن |
| Containerization Engine Details | التفاصيل التقنية |
| Contract | العقد |
| Control Information | معلومات الضابط |
| Core Information | المعلومات الأساسية |
| Cost | التكلفة |
| Cost & Licensing | التكلفة والترخيص |
| Cost & Ownership | التكلفة والملكية |
| Cost & Timeline | التكلفة والجدول الزمني |
| Data Information | معلومات البيانات |
| Datacenter Information | معلومات مركز البيانات |
| Fees & Service Level | الرسوم ومستوى الخدمة |
| Improvement Opportunities | فرص التحسين |
| Indicator Definition | تعريف المؤشر |
| Infrastructure Service Details | التفاصيل التقنية |
| Initiative Information | معلومات المبادرة |
| Interface Information | معلومات الواجهة |
| Journey Details | تفاصيل الرحلة |
| License Details | التفاصيل التقنية |
| Lifecycle & Support | دورة الحياة والدعم |
| Management Tool Details | التفاصيل التقنية |
| Measurement | القياس |
| Model Information | معلومات النموذج |
| Network Device Details | التفاصيل التقنية |
| Objective Information | معلومات الهدف |
| Operation & Support | التشغيل والدعم |
| Operational Details | التفاصيل التشغيلية |
| Organization Information | معلومات المؤسسة |
| Ownership & Quality | الملكية والجودة |
| Peripheral Device Details | التفاصيل التقنية |
| Persona Information | معلومات الشخصية |
| Phase Details | تفاصيل المرحلة |
| Physical Host Details | التفاصيل التقنية |
| Pillar Information | معلومات الركيزة |
| Policy Information | معلومات السياسة |
| Position Information | معلومات المنصب |
| Process Classification | تصنيف العملية |
| Processes Group Details | تفاصيل مجموعة العمليات |
| Product Details | تفاصيل المنتج |
| Project Details | تفاصيل المشروع |
| Provider Information | معلومات المزوّد |
| Reference Model Mapping | الربط بالنماذج المرجعية |
| Scope & Deliverables | النطاق والمخرجات |
| Security Hardware Details | تفاصيل أجهزة الأمن |
| Security Software Details | تفاصيل برمجيات الأمن |
| Server Details | التفاصيل التقنية |
| Service Delivery | تقديم الخدمة |
| Service Information | معلومات الخدمة |
| Source & Storage | المصدر والتخزين |
| Step Details | تفاصيل الخطوة |
| Storage Details | التفاصيل التقنية |
| Support and Licensing | الدعم والترخيص |
| Team & Execution | الفريق والتنفيذ |
| Technical Information | المعلومات التقنية |
| Technical Specification | المواصفات الفنية |
| Usage & Rules | الاستخدام والقواعد |
| Validity & Delegation | السريان والتفويض |
| Vault Information | معلومات الخزنة |

**Label changes to approve** (keys stay the same):

| Field | Now | Proposed | العربية |
|---|---|---|---|
| `processClassification` | Process Classification | Process Level | مستوى العملية |
| `code` (20 types) | Code | Official Code | الرمز الرسمي |
| `armCode`, `brmCode`, … | ARM Code | Application Reference Code (ARM) | الرمز المرجعي للتطبيقات (ARM) |
| `trmCode`, `srmCode`, `drmCode`, `bxrmCode` | TRM Code, … | Technology / Security / Data / Beneficiary Experience Reference Code (…) | same pattern |

## 8. Default expanded and collapsed sections

| Section | Default |
|---|---|
| Description, first field section, Relations | Expanded |
| Every other field section | Collapsed |
| Lifecycle, Hierarchy, Lineage, Tags | Collapsed, as now, with a summary in the header |
| A closed section missing a required value | Collapsed, showing "1 required" (exists today) |

This is already the behaviour when nothing is configured. The work is to make sure every GovOrg type has a first section that opens (F7).

## 9. Impact assessment

### Existing functionality

| Area | How it finds fields | Effect of moving a field |
|---|---|---|
| Card overview, Edit all, inline editing | The type's sections | Follows automatically |
| Create Card, "More details" | The same sections | Follows automatically |
| Preview, key facts | Required, then weight, then order | Order changes; which fields appear can change only between fields of equal weight |
| Inventory grid, filters, saved views | Field key | None. The column chooser order changes |
| Inventory Excel | `attr_<key>` columns | Column order may change; import unaffected |
| GovOrg workbook, data collection | Keys in row 1 | Column order changes. Files already sent out are read by key; to be checked in practice before release |
| Reports, dashboards, evidence pack | Field key | None |
| Data quality score | Field key and weight | None. The breakdown shows the new section name |
| Approval requirements | Field key | None. "Go to field" uses the current section |
| Surveys | Key, with the section name stored in the survey | Works; an existing survey keeps the old heading |
| Web portals | Key, grouped by section | New headings in the display settings |
| Workspace transfer | Whole type definition | A bundle exported earlier would bring the old layout back |
| API, MCP | Field key | None. `fields_schema` returns the new grouping |
| Card history, permissions | Independent of sections | None. Cost visibility follows the field type, not the section |
| Links to a card section | Built from the section name | An old link opens the card, not the section |

### Metamodel profiles

| Profile | Effect |
|---|---|
| NORA (existing databases) | Changes only when an administrator previews and applies the layout. Start-up never touches it, in line with GD-37. |
| GovOrg | Metamodel release **1.8.0**. An installed database reports it as available and changes when an administrator applies it. New installations start with it. |
| Standard (togaf) | None |
| Custom types and fields | Left where they are. A custom field in a section that disappears must be shown in the preview and kept. |

### Five concepts kept apart

| Concept | Shown today | Proposed |
|---|---|---|
| Completeness | Section ratios and the Quality pill | Ratios removed; the pill's breakdown remains the one place |
| Data quality | "Quality 78%" | Formula unchanged. Help states that it measures how complete the weighted information is, not whether it is correct |
| Approval | Approved badge | Unchanged |
| Lifecycle | *Current* and *Plan* badges | Unchanged; help text for the difference between the two |
| Framework alignment | Implied by "NORA Alignment 0/7" | Not on the card. It belongs in the NORA reports and the evidence pack |

**Scoring and approval stay exactly as they are.** F4 is listed because it is probably a mistake, but correcting it changes scores: with weight 1 per field, a server without costs would go up and one with little besides costs would go down. There are no active cards of those types in the local database. GovOrg is not affected.

## 10. Implementation approach

**No new mechanism is needed.** The section list stored on each card type already drives the card, Create Card, Edit all, portals and surveys. The plan changes that list.

| Kind | What | Where |
|---|---|---|
| **Presentation** | Counter, help on Quality, columns grouped by section, reference search by name | `AttributeSection.tsx`, `InventoryFilterSidebar.tsx`, `cardDetailUtils.tsx`, `locales/{en,ar}` |
| **Configuration, GovOrg** | Section and order of each field; release 1.8.0 | `scripts/govorg/` (a layout file read by `build.py`), generated definition, `releases.json`, decision register |
| **Configuration, NORA profile** | A layout file, with preview and apply for administrators | A layout file under `backend/app/metamodel/`, one service, one admin action in Metamodel |
| **Report corrections** | F2, F3 | `reports.py`, `nea_evidence.py` |
| **Metamodel correction** | Weights (F4), hiding a duplicate (D4), label changes | Only with your approval |

Details that matter:

- **NORA layout, preview and apply.** The action moves fields that exist, by key. It never adds, deletes or edits one, and keeps unknown fields in place. It uses the existing card type update, so permission and audit log apply. Applying twice changes nothing.
- **GovOrg section settings.** Applying a release keeps the installation's own section settings and does not add defaults for new section names. A new first section then opens by the general rule, but this must be checked on an installed database.
- **A stored section order** refers to sections by position. Where an administrator saved one, the change must rebuild it. The local installation has none.
- **No database migration** is expected.

## 11. Risks and mitigation

| Risk | Mitigation |
|---|---|
| Users look for "NORA Alignment" and do not find it | Release note with an old → new table; global search and column names are unchanged |
| A field is lost while moving | The script checks that each field appears exactly once; the same check becomes an automated test |
| An administrator's own layout is overwritten | Preview shows every difference; nothing is applied automatically |
| A workspace import restores the old layout | Export again after applying; note in the manual |
| NORA reports change | They read by key. Compare report output before and after on the same data |
| Column order surprises people working in Excel | Import reads keys; note in the changelog |
| Removing the counters hides missing work | Required fields stay marked, and the Quality breakdown lists the rest |
| GovOrg 1.8.0 is applied during a data collection | Apply between rounds, or prove first that a 1.7.0 file still imports cleanly |

## 12. Acceptance criteria

| # | Criterion | Check |
|---|---|---|
| A1 | No card type has a section named NORA Alignment, Additional Details or Sources and References | Automated, both profiles |
| A2 | Every field before exists after, with the same key, type, options, weight and required flag | Automated |
| A3 | Stored card values are identical before and after | Comparison on a copy |
| A4 | Quality scores and approval status are identical before and after the layout change | Comparison on a copy |
| A5 | Reference Models, Data Classification and Evidence give the same result, apart from the approved F2 and F3 corrections | Comparison |
| A6 | Every type with fields opens with one field section expanded | Automated |
| A7 | No section holds a single field, unless the type has only one | Automated |
| A8 | View, create, inline edit and Edit all show the same sections in the same order | Manual |
| A9 | Arabic and English, light and dark, and a narrow screen are correct | Manual, with screenshots |
| A10 | A GovOrg workbook exported from 1.7.0 imports into 1.8.0 without unintended changes | Automated |
| A11 | People who do not know NORA find *duration*, *capital cost* and *beneficiary type* without help | Short trial with 3–5 users |
| A12 | All actions are reachable by keyboard; permissions are unchanged | Manual and automated |

## 13. Prioritized implementation plan

One feature branch, one pull request, in this order:

| Step | Content | Class | Depends on |
|---|---|---|---|
| 1 | Correct the counter (F1), then replace it (F9) | P0, P1 | D3 |
| 2 | Report corrections (F2, F3) | P0 | D4, D7 |
| 3 | GovOrg layout, release 1.8.0 (F6, F7, F8) | P1 | D1, D2 |
| 4 | NORA layout with preview and apply (F5) | P1 | D1, D2 |
| 5 | Labels and help texts, English and Arabic (F13) | P1 | D6 |
| 6 | Column chooser grouped by section (F10); reference search by code or name (F11) | P1 | – |
| 7 | Weights (F4), only if approved | P0 | D5 |
| 8 | Reference mappings on GovOrg cards (F12); section icons (F14) | P2 | D7 |
| 9 | Manual, changelog, before-and-after screenshots, manual check, pull request | – | all |

Steps 1, 3 and 4 give users most of the benefit.

## 14. Before-and-after examples

### Application, NORA profile

```text
BEFORE                                    AFTER
▾ Description                             ▾ Description
▾ Application Information      3/3        ▾ Application Information
▸ Assessment                   4/7            Hosting      SaaS   Commercial  Yes
▸ Cost & Ownership             2/3            AI Features  Yes    Layer       —
▸ Application Profile          0/8        ▸ Assessment
▸ NORA Alignment               0/7        ▸ Cost & Ownership
▸ End of Life                             ▸ Technical Information
▸ Lifecycle                               ▸ Reference Model Mapping
▾ Relations                    6          ▸ End of Life
                                          ▸ Lifecycle
                                          ▾ Relations                    6
```

### Business Process, NORA profile

```text
BEFORE                                    AFTER
▾ Process Classification                  ▾ Process Classification
    Type, Maturity, Automation, Risk          Type, Level, Maturity, Automation, Risk
▸ Operational Details          1/3        ▸ Operational Details
▸ NORA Alignment               0/8            Frequency, Trigger, Inputs, Outputs,
    Classification, Trigger, Rules,           Duration, Documentation
    Duration, Inputs, Outputs,            ▸ Beneficiaries & Participants
    Beneficiary, Participants             ▸ Business Rules
```

### Business Process, GovOrg

```text
BEFORE (1.7.0)                            AFTER (1.8.0)
▾ Core Information                        ▾ Process Classification
    Code, Type, Duration Calendar             Code, Type, Automation, Maturity, Date
▸ Assessment                              ▸ Operational Details
▸ Additional Details                          Trigger, Inputs, Outputs, Steps,
    … Automation, Duration                    Duration, Duration Calendar, Documentation
▸ Sources and References                  ▸ Beneficiaries & Rules
    Execution Steps, Documentation URL
```

### Service Provider, GovOrg

```text
BEFORE: nothing open                      AFTER
▸ Additional Details                      ▾ Core Information
▸ Sources and References                      Field of Activity, Location, Certifications
```

### Arabic, right to left

```text
قبل                                       بعد
▾ معلومات التطبيق                         ▾ معلومات التطبيق
◂ تقييم                                   ◂ تقييم
◂ التكلفة والملكية                        ◂ التكلفة والملكية
◂ ملف التطبيق                             ◂ المعلومات التقنية
◂ مواءمة نورا (NORA)                      ◂ الربط بالنماذج المرجعية
```

These are sketches. Real screenshots come with the pull request.

## 15. Decisions requiring product owner approval

| # | Decision | Recommendation | If not |
|---|---|---|---|
| **D1** | Which profiles to improve | **Both.** GovOrg is what new installations get | NORA only: new installations keep *Additional Details* |
| **D2** | The section structure and names (Annexes A and B, section 7) | **Approve**, listing any type you want changed | – |
| **D3** | Remove the `n/m` counters | **Yes**; show only missing required fields | Keep them, with the count corrected |
| **D4** | Duplicates on Data Object | Hide `piiFlag`. For classification, **you** choose which scale is official; no automatic conversion | Both stay, side by side |
| **D5** | Correct the infrastructure weights (NORA profile). **Changes quality scores** | **Yes, as a separate step**, with a before-and-after list | Costs keep dominating the score |
| **D6** | The label changes in section 7 | **Yes** | Fields move, names stay |
| **D7** | How GovOrg cards relate to reference models | Show existing mappings read-only on the card, and use them in the evidence workbook | F3 stays: those sheets show nothing for GovOrg |

Approving D1, D2 and D3 is enough to start.

---

# Annex A – NORA profile, every card type

Source: the metamodel stored in the local installation. \* required · † placed at the end of the section under the sub-heading *Reference Model Mapping*. "Filled" counts active local cards with a value.

### Strategy Architecture

#### Vision (`Vision`)

Sections now: Vision Details (2). **No change.**

#### Mission (`Mission`)

Sections now: Mission Details (2). **No change.**

#### Pillar (`Pillar`)

Sections now: Pillar Information (0); NORA Alignment (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Pillar Information** · معلومات الركيزة | Expanded | Code, Display Order |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `pillarCode` | NORA Alignment | Pillar Information | no cards |
| Display Order | `pillarOrder` | NORA Alignment | Pillar Information | no cards |

#### Objective (`Objective`)

Sections now: Objective Information (4); NORA Alignment (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Objective Information** · معلومات الهدف | Expanded | Code, Objective Type, Target Date, Progress (%), Key Result / KPI, National Strategy Alignment |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Objective Information | 0/9 |
| National Strategy Alignment | `nationalAlignment` | NORA Alignment | Objective Information | 0/9 |

#### KPI (`KPI`)

Sections now: Measurement (6); NORA Alignment (8).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Measurement** · القياس | Expanded | Current Value, Last Measurement Date, Target Value, Target Value Date, Baseline Value, Baseline Date, Unit, Direction |
| **Indicator Definition** · تعريف المؤشر | Collapsed | Code, Indicator Level, Measurement Frequency, Calculation Formula, Data Source, Executive Metric |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Last Measurement Date | `lastMeasuredDate` | NORA Alignment | Measurement | 0/11 |
| Target Value Date | `targetValueDate` | NORA Alignment | Measurement | 0/11 |
| Baseline Date | `baselineDate` | NORA Alignment | Measurement | 0/11 |
| Code | `code` | NORA Alignment | Indicator Definition | 0/11 |
| Indicator Level | `indicatorLevel` | NORA Alignment | Indicator Definition | 0/11 |
| Measurement Frequency | `measurementFrequency` | Measurement | Indicator Definition | 0/11 |
| Calculation Formula | `calculationFormula` | NORA Alignment | Indicator Definition | 0/11 |
| Data Source | `dataSource` | NORA Alignment | Indicator Definition | 0/11 |
| Executive Metric | `metricKey` | NORA Alignment | Indicator Definition | 5/11 |

#### Platform (`Platform`) — hidden type

Sections now: Platform Information (1). **No change.**

#### Initiative (`Initiative`)

Sections now: Initiative Information (3); Cost & Timeline (4); NORA Alignment (9).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Initiative Information** · معلومات المبادرة | Expanded | Code, Initiative Type, Status, Priority, Business Value, Effort |
| **Cost & Timeline** · التكلفة والجدول الزمني | Collapsed | Budget, Actual Cost, Start Date, End Date |
| **Team & Execution** · الفريق والتنفيذ | Collapsed | Sponsor, Initiative Owner, Project Manager, Execution Entity |
| **Scope & Deliverables** · النطاق والمخرجات | Collapsed | Scope of Work, Deliverables |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Initiative Information | 0/24 |
| Initiative Type | `initiativeType` | NORA Alignment | Initiative Information | 0/24 |
| Priority | `priorityLevel` | NORA Alignment | Initiative Information | 0/24 |
| Sponsor | `projectSponsor` | NORA Alignment | Team & Execution | 0/24 |
| Initiative Owner | `initiativeOwner` | NORA Alignment | Team & Execution | 0/24 |
| Project Manager | `projectManager` | NORA Alignment | Team & Execution | 0/24 |
| Execution Entity | `executionEntity` | NORA Alignment | Team & Execution | 0/24 |
| Scope of Work | `scopeOfWork` | NORA Alignment | Scope & Deliverables | 0/24 |
| Deliverables | `projectDeliverables` | NORA Alignment | Scope & Deliverables | 0/24 |

#### Project (`Project`)

Sections now: Project Details (12); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Project Details** · تفاصيل المشروع | Expanded | Code, Status of the Project, Priority, Project Scope of Work, Project Deliverables |
| **Cost & Timeline** · التكلفة والجدول الزمني | Collapsed | Start Date, Completion Date, Budget, Currency |
| **Team & Execution** · الفريق والتنفيذ | Collapsed | Project Sponsor, Project Owner, Project Manager, Entity in Charge of Execution |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Project Details | no cards |
| Start Date | `startDate` | Project Details | Cost & Timeline | no cards |
| Completion Date | `completionDate` | Project Details | Cost & Timeline | no cards |
| Budget | `budget` | Project Details | Cost & Timeline | no cards |
| Currency | `currency` | Project Details | Cost & Timeline | no cards |
| Project Sponsor | `sponsor` | Project Details | Team & Execution | no cards |
| Project Owner | `owner` | Project Details | Team & Execution | no cards |
| Project Manager | `manager` | Project Details | Team & Execution | no cards |
| Entity in Charge of Execution | `executionEntity` | Project Details | Team & Execution | no cards |


### Business Architecture

#### Organization (`Organization`) — hidden type

Sections now: Organization Information (2); NORA Alignment (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Organization Information** · معلومات المؤسسة | Expanded | Administrative Type, Head Count, Location, Mandates |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Administrative Type | `orgUnitType` | NORA Alignment | Organization Information | 0/28 |
| Mandates | `mandates` | NORA Alignment | Organization Information | 0/28 |

#### Business Context (`BusinessContext`) — hidden type

Sections now: Business Context Information (1); NORA Alignment (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Business Context Information** · معلومات سياق الأعمال | Expanded | Maturity, Product Type, Product Owner, Targeted Beneficiary |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Product Type | `productType` | NORA Alignment | Business Context Information | 0/18 |
| Product Owner | `productOwner` | NORA Alignment | Business Context Information | 0/18 |
| Targeted Beneficiary | `productBeneficiary` | NORA Alignment | Business Context Information | 0/18 |

#### Beneficiary Persona (`BeneficiaryPersona`) — hidden type

Sections now: Persona Details (1). **No change.**

#### Journey (`Journey`) — hidden type

Sections now: Journey Information (4). **No change.**

#### Mandate (`Mandate`) — hidden type

Sections now: Mandate Details (0). **No change.**

#### Journey Improvement (`JourneyImprovement`) — hidden type

Sections now: Improvement Details (0). **No change.**

#### Business Capability (`BusinessCapability`)

Sections now: Capability Information (2); BPM Assessment (2); NORA Alignment (4).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Capability Information** · معلومات القدرة | Expanded | Capability Level, Capability Type, Core Capability |
| **Capability Assessment** · تقييم القدرة | Collapsed | Strategic Importance, Capability Maturity |
| **Reference Model Mapping** · الربط بالنماذج المرجعية | Collapsed | BRM Code, BRM Level, NEA Alignment |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Capability Type | `capabilityType` | NORA Alignment | Capability Information | 1/90 |
| Strategic Importance | `strategicImportance` | BPM Assessment | Capability Assessment | 9/90 |
| Capability Maturity | `maturity` | BPM Assessment | Capability Assessment | 10/90 |
| BRM Code | `brmCode` | NORA Alignment | Reference Model Mapping | 0/90 |
| BRM Level | `brmLevel` | NORA Alignment | Reference Model Mapping | 0/90 |
| NEA Alignment | `neaAlignment` | NORA Alignment | Reference Model Mapping | 0/90 |

#### Processes Group (`ProcessesGroup`)

Sections now: Processes Group Details (1); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Processes Group Details** · تفاصيل مجموعة العمليات | Expanded | Code, Type |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Processes Group Details | no cards |

#### Business Process (`BusinessProcess`)

Sections now: Process Classification (4); Operational Details (3); NORA Alignment (8).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Process Classification** · تصنيف العملية | Expanded | Process Type \*, Process Classification, Maturity (CMMI), Automation Level, Risk Level |
| **Operational Details** · التفاصيل التشغيلية | Collapsed | Execution Frequency, Trigger Event, Process Inputs, Process Outputs, Duration (days), Process Documentation URL |
| **Beneficiaries & Participants** · المستفيدون والمشاركون | Collapsed | Beneficiary Type, Participating Entities |
| **Business Rules** · قواعد العمل | Collapsed | Business Rules, Regulatory Relevance |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Process Classification | `processClassification` | NORA Alignment | Process Classification | 0/43 |
| Trigger Event | `triggerEvent` | NORA Alignment | Operational Details | 0/43 |
| Process Inputs | `processInputs` | NORA Alignment | Operational Details | 0/43 |
| Process Outputs | `processOutputs` | NORA Alignment | Operational Details | 0/43 |
| Duration (days) | `durationDays` | NORA Alignment | Operational Details | 0/43 |
| Beneficiary Type | `beneficiaryType` | NORA Alignment | Beneficiaries & Participants | 0/43 |
| Participating Entities | `participatingEntities` | NORA Alignment | Beneficiaries & Participants | 0/43 |
| Business Rules | `businessRules` | NORA Alignment | Business Rules | 0/43 |
| Regulatory Relevance | `regulatoryRelevance` | Operational Details | Business Rules | 38/43 |

#### Activity (`Activity`)

Sections now: Activity Details (4); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Activity Details** · تفاصيل النشاط | Expanded | Code, Agreed Timeline, Activity Inputs, Activity Deliverables, Automation Level |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Activity Details | no cards |

#### Organizational Unit (`OrganizationalUnit`)

Sections now: Organizational Unit Details (4). **No change.**

#### Position (`Position`)

Sections now: Position Information (0); NORA Alignment (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Position Information** · معلومات المنصب | Expanded | Job Grade, Tasks, Qualifications |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Job Grade | `jobGrade` | NORA Alignment | Position Information | no cards |
| Tasks | `positionTasks` | NORA Alignment | Position Information | no cards |
| Qualifications | `positionQualifications` | NORA Alignment | Position Information | no cards |

#### Role (`Role`)

Sections now: Role Details (1). **No change.**

#### Policy (`Policy`)

Sections now: Policy Information (0); NORA Alignment (8).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Policy Information** · معلومات السياسة | Expanded | Code, Policy Type, Status, Effective Date, Owner, Policy Scope, Policy Clauses, Policy Link |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `policyCode` | NORA Alignment | Policy Information | no cards |
| Policy Type | `policyType` | NORA Alignment | Policy Information | no cards |
| Status | `policyStatus` | NORA Alignment | Policy Information | no cards |
| Effective Date | `activationDate` | NORA Alignment | Policy Information | no cards |
| Owner | `policyOwner` | NORA Alignment | Policy Information | no cards |
| Policy Scope | `policyScope` | NORA Alignment | Policy Information | no cards |
| Policy Clauses | `policyClauses` | NORA Alignment | Policy Information | no cards |
| Policy Link | `policyLink` | NORA Alignment | Policy Information | no cards |

#### Service Provider (`ServiceProvider`)

Sections now: Service Provider Details (7). **No change.**

#### Government Service (`GovService`)

Sections now: Service Information (2); NORA Alignment (19).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Service Information** · معلومات الخدمة | Expanded | Service Code, Service Status, Service Type, Service Classification, Uses National Shared Services, Notes, BXRM Code † |
| **Beneficiaries & Channels** · المستفيدون والقنوات | Collapsed | Beneficiary Type, Delivery Channels, Geographic Coverage, Participating Entities |
| **Service Delivery** · تقديم الخدمة | Collapsed | Service Requirements, Service Inputs, Service Outputs, Execution Steps, Automation Level, Service Maturity |
| **Fees & Service Level** · الرسوم ومستوى الخدمة | Collapsed | Fee Model, Service Fee, SLA (days), Monthly Transactions |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Service Type | `serviceType` | NORA Alignment | Service Information | no cards |
| Service Classification | `serviceClassification` | NORA Alignment | Service Information | no cards |
| Uses National Shared Services | `sharedServiceConsumer` | NORA Alignment | Service Information | no cards |
| Notes | `serviceNotes` | NORA Alignment | Service Information | no cards |
| BXRM Code | `bxrmCode` | NORA Alignment | Service Information † | no cards |
| Beneficiary Type | `beneficiaryType` | NORA Alignment | Beneficiaries & Channels | no cards |
| Delivery Channels | `deliveryChannel` | NORA Alignment | Beneficiaries & Channels | no cards |
| Geographic Coverage | `geoCoverage` | NORA Alignment | Beneficiaries & Channels | no cards |
| Participating Entities | `participatingEntities` | NORA Alignment | Beneficiaries & Channels | no cards |
| Service Requirements | `serviceRequirements` | NORA Alignment | Service Delivery | no cards |
| Service Inputs | `serviceInputs` | NORA Alignment | Service Delivery | no cards |
| Service Outputs | `serviceOutputs` | NORA Alignment | Service Delivery | no cards |
| Execution Steps | `executionSteps` | NORA Alignment | Service Delivery | no cards |
| Automation Level | `automationLevel` | NORA Alignment | Service Delivery | no cards |
| Service Maturity | `serviceMaturity` | NORA Alignment | Service Delivery | no cards |
| Fee Model | `feeModel` | NORA Alignment | Fees & Service Level | no cards |
| Service Fee | `serviceFee` | NORA Alignment | Fees & Service Level | no cards |
| SLA (days) | `slaDays` | NORA Alignment | Fees & Service Level | no cards |
| Monthly Transactions | `monthlyTransactions` | NORA Alignment | Fees & Service Level | no cards |

#### Product (`Product`)

Sections now: Product Details (3); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Product Details** · تفاصيل المنتج | Expanded | Code, Product Type, Product Owner, Beneficiary |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Product Details | no cards |

#### Model/Template (`ModelTemplate`)

Sections now: Model Information (0); NORA Alignment (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Model Information** · معلومات النموذج | Expanded | Code, Model / Template Type, Link |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Model Information | no cards |
| Model / Template Type | `modelType` | NORA Alignment | Model Information | no cards |
| Link | `modelLink` | NORA Alignment | Model Information | no cards |


### Beneficiary Experience Architecture

#### Beneficiary (`Beneficiary`)

Sections now: Beneficiary Information (0). **No change.**

#### Persona (`Persona`)

Sections now: Persona Information (4); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Persona Information** · معلومات الشخصية | Expanded | Code, Demographics, Primary Goals, Pain Points, Preferred Channels |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `personaCode` | NORA Alignment | Persona Information | 0/5 |

#### Beneficiary Journey (`BeneficiaryJourney`)

Sections now: Journey Details (0); Journey Mapping (6).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Journey Details** · تفاصيل الرحلة | Expanded | Code, Objective |
| **Improvement Opportunities** · فرص التحسين | Collapsed | Associated Gaps, Improvement Opportunity, Expected Impact, Improvement Priority |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `journeyCode` | Journey Mapping | Journey Details | no cards |
| Objective | `journeyObjective` | Journey Mapping | Journey Details | no cards |
| Associated Gaps | `associatedGaps` | Journey Mapping | Improvement Opportunities | no cards |
| Improvement Opportunity | `improvementOpportunity` | Journey Mapping | Improvement Opportunities | no cards |
| Expected Impact | `expectedImpact` | Journey Mapping | Improvement Opportunities | no cards |
| Improvement Priority | `improvementPriority` | Journey Mapping | Improvement Opportunities | no cards |

#### Phase (`Phase`)

Sections now: NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Phase Details** · تفاصيل المرحلة | Expanded | Code |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Phase Details | no cards |

#### Step (`Step`)

Sections now: Step Details (5); NORA Alignment (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Step Details** · تفاصيل الخطوة | Expanded | Code, Communication Channel |
| **Improvement Opportunities** · فرص التحسين | Collapsed | Associated Gaps, Opportunities for Improvement, Expected Impact, Priority, Implementation Feasibility |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Step Details | no cards |
| Associated Gaps | `associatedGaps` | Step Details | Improvement Opportunities | no cards |
| Opportunities for Improvement | `opportunitiesForImprovement` | Step Details | Improvement Opportunities | no cards |
| Expected Impact | `expectedImpact` | Step Details | Improvement Opportunities | no cards |
| Priority | `priority` | Step Details | Improvement Opportunities | no cards |
| Implementation Feasibility | `implementationFeasibility` | NORA Alignment | Improvement Opportunities | no cards |

#### Channel (`Channel`)

Sections now: Channel Information (2). **No change.**


### Application Architecture

#### Application (`Application`)

Sections now: Application Information (3); Assessment (7); Cost & Ownership (3); Application Profile (8); NORA Alignment (7).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Application Information** · معلومات التطبيق | Expanded | Application Layer, Hosting Type, Development Type, Source Type, Commercial Application, Automation Level, Access Channel, National Shared Service, Has AI Features, Application URL, Launch Date |
| **Assessment** · التقييم | Collapsed | Business Criticality \*, Functional Suitability, Technical Suitability, TIME Model \*, Recovery Time Objective (RTO), Recovery Point Objective (RPO), Recovery Tier |
| **Cost & Ownership** · التكلفة والملكية | Collapsed | Total Annual Cost, Capital Cost, Number of Users, Product Name, Contractor |
| **Technical Information** · المعلومات التقنية | Collapsed | Architecture Pattern, Development Technology, Authentication Method |
| **Reference Model Mapping** · الربط بالنماذج المرجعية | Collapsed | ARM Code, ARM Category |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Application Layer | `appLayer` | Application Profile | Application Information | 0/59 |
| Development Type | `developmentType` | Application Profile | Application Information | 0/59 |
| Source Type | `sourceType` | Application Profile | Application Information | 0/59 |
| Automation Level | `automationLevel` | NORA Alignment | Application Information | 0/59 |
| Access Channel | `accessChannel` | NORA Alignment | Application Information | 0/59 |
| National Shared Service | `sharedService` | NORA Alignment | Application Information | 0/59 |
| Application URL | `appUrl` | Application Profile | Application Information | 0/59 |
| Launch Date | `launchDate` | Application Profile | Application Information | 0/59 |
| Capital Cost | `costCapex` | NORA Alignment | Cost & Ownership | 0/59 |
| Contractor | `contractor` | Application Profile | Cost & Ownership | 0/59 |
| Architecture Pattern | `architecturePattern` | Application Profile | Technical Information | 0/59 |
| Development Technology | `developmentTechnology` | NORA Alignment | Technical Information | 0/59 |
| Authentication Method | `authenticationMethod` | Application Profile | Technical Information | 0/59 |
| ARM Code | `armCode` | NORA Alignment | Reference Model Mapping | 0/59 |
| ARM Category | `armCategory` | NORA Alignment | Reference Model Mapping | 0/59 |

#### Application Module (`ApplicationModule`)

Sections now: none. **No change.**

#### Application Function (`ApplicationFunction`)

Sections now: none. **No change.**

#### Interface (`Interface`)

Sections now: Interface Information (3); NORA Alignment (9).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Interface Information** · معلومات الواجهة | Expanded | Integration Type, Integration Scope, Link Type, Frequency, Interface Inputs, Interface Outputs |
| **Technical Information** · المعلومات التقنية | Collapsed | Protocol, Data Format, Authentication Method, Integration Platform, Via Government Service Bus (GSB), Integration Point Number |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Integration Type | `integrationType` | NORA Alignment | Interface Information | 0/33 |
| Integration Scope | `integrationScope` | NORA Alignment | Interface Information | 0/33 |
| Link Type | `linkType` | NORA Alignment | Interface Information | 0/33 |
| Interface Inputs | `interfaceInputs` | NORA Alignment | Interface Information | 0/33 |
| Interface Outputs | `interfaceOutputs` | NORA Alignment | Interface Information | 0/33 |
| Protocol | `protocol` | Interface Information | Technical Information | 33/33 |
| Data Format | `dataFormat` | Interface Information | Technical Information | 33/33 |
| Authentication Method | `authenticationMethod` | NORA Alignment | Technical Information | 0/33 |
| Integration Platform | `integrationPlatform` | NORA Alignment | Technical Information | 0/33 |
| Via Government Service Bus (GSB) | `viaGsb` | NORA Alignment | Technical Information | 0/33 |
| Integration Point Number | `integrationPointCode` | NORA Alignment | Technical Information | 0/33 |


### Data Architecture

#### Data Domain (`DataDomain`) — hidden type

Sections now: Domain Information (4). **No change.**

#### Data Product (`DataProduct`) — hidden type

Sections now: Product Information (4). **No change.**

#### Data Term (`DataTerm`) — hidden type

Sections now: Term Definition (1). **No change.**

#### Data Dictionary (`DataDictionary`) — hidden type

Sections now: Dictionary Entry (0). **No change.**

#### Data Object (`DataObject`)

Sections now: Data Information (4); NORA Alignment (12).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Data Information** · معلومات البيانات | Expanded | Data Owner, Data Domain, Data Type, Authoritative Source, DRM Code † |
| **Classification & Handling** · التصنيف والتعامل مع البيانات | Collapsed | Data Sensitivity, Data Classification, Contains Personal Data, Contains Personal Data (PII), Structure Classification, Storage Classification, Retention Period |
| **Usage & Rules** · الاستخدام والقواعد | Collapsed | Main Internal Consumers, Main External Consumers, Data Business Rules, Security Controls |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Data Type | `dataType` | NORA Alignment | Data Information | 0/15 |
| Authoritative Source | `authoritativeSource` | NORA Alignment | Data Information | 0/15 |
| DRM Code | `drmCode` | NORA Alignment | Data Information † | 0/15 |
| Data Sensitivity | `dataSensitivity` | Data Information | Classification & Handling | 15/15 |
| Data Classification | `dataClassification` | NORA Alignment | Classification & Handling | 0/15 |
| Contains Personal Data | `isPersonalData` | Data Information | Classification & Handling | 15/15 |
| Contains Personal Data (PII) | `piiFlag` | NORA Alignment | Classification & Handling | 0/15 |
| Structure Classification | `structureClassification` | NORA Alignment | Classification & Handling | 0/15 |
| Storage Classification | `storageClassification` | NORA Alignment | Classification & Handling | 0/15 |
| Retention Period | `retentionPeriod` | NORA Alignment | Classification & Handling | 0/15 |
| Main Internal Consumers | `internalConsumers` | NORA Alignment | Usage & Rules | 0/15 |
| Main External Consumers | `externalConsumers` | NORA Alignment | Usage & Rules | 0/15 |
| Data Business Rules | `dataBusinessRules` | NORA Alignment | Usage & Rules | 0/15 |
| Security Controls | `securityControls` | NORA Alignment | Usage & Rules | 0/15 |

#### Data Attribute (`DataAttribute`)

Sections now: Attribute Details (0); NORA Alignment (16).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Attribute Details** · تفاصيل السمة | Expanded | Attribute ID, Data Type, Data Length, Data Format, Primary Key, Accepts Empty Values, Sample Values, Approved Value List |
| **Ownership & Quality** · الملكية والجودة | Collapsed | Data Owner, Data Steward, Data Classification, Business Scope, Quality / Business Rules |
| **Source & Storage** · المصدر والتخزين | Collapsed | Data Source, Database Schema, Database Table |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Attribute ID | `code` | NORA Alignment | Attribute Details | 0/76 |
| Data Type | `dataType` | NORA Alignment | Attribute Details | 0/76 |
| Data Length | `dataLength` | NORA Alignment | Attribute Details | 0/76 |
| Data Format | `dataFormat` | NORA Alignment | Attribute Details | 0/76 |
| Primary Key | `primaryKey` | NORA Alignment | Attribute Details | 0/76 |
| Accepts Empty Values | `nullable` | NORA Alignment | Attribute Details | 0/76 |
| Sample Values | `sampleValues` | NORA Alignment | Attribute Details | 0/76 |
| Approved Value List | `lookupSource` | NORA Alignment | Attribute Details | 0/76 |
| Data Owner | `dataOwner` | NORA Alignment | Ownership & Quality | 0/76 |
| Data Steward | `dataSteward` | NORA Alignment | Ownership & Quality | 0/76 |
| Data Classification | `dataClassification` | NORA Alignment | Ownership & Quality | 0/76 |
| Business Scope | `businessScope` | NORA Alignment | Ownership & Quality | 0/76 |
| Quality / Business Rules | `qualityRules` | NORA Alignment | Ownership & Quality | 0/76 |
| Data Source | `dataSource` | NORA Alignment | Source & Storage | 0/76 |
| Database Schema | `schemaName` | NORA Alignment | Source & Storage | 0/76 |
| Database Table | `tableName` | NORA Alignment | Source & Storage | 0/76 |

#### Data Exchange (`DataExchange`)

Sections now: Exchange Information (5). **No change.**

#### Data Vault (`DataVault`)

Sections now: Vault Information (0); NORA Alignment (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Vault Information** · معلومات الخزنة | Expanded | Code, Structure |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Vault Information | no cards |
| Structure | `dataStructure` | NORA Alignment | Vault Information | no cards |


### Technology Architecture

#### IT Component (`ITComponent`) — hidden type

Sections now: Component Information (4); Cost (2); NORA Alignment (15); Technical Specification (15).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Component Information** · معلومات المكوّن | Expanded | Resource Classification, Version, Environment, Hosting Model, Function, Technical Suitability, Has AI Features, TRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Operation Type, Support End Date, Support Contract Status, Security Zone, In Backup Policy, In Disaster Recovery Policy |
| **Cost & Licensing** · التكلفة والترخيص | Collapsed | Total Annual Cost, Initial Cost, License Type, License Quantity, License Obtained, License Expiry |
| **Technical Specification** · المواصفات الفنية | Collapsed | Manufacturer, Model, Firmware Version, Network Segment, Server Role, Cluster ID, CPU Specification, CPU Cores, RAM (GB), Storage Capacity (GB), Operating System, OS Version, Hypervisor, Hypervisor Version, Data Center Role, Data Center Tier |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Environment | `environment` | NORA Alignment | Component Information | 0/32 |
| Hosting Model | `hostingModel` | NORA Alignment | Component Information | 0/32 |
| Function | `deviceFunction` | NORA Alignment | Component Information | 0/32 |
| TRM Code | `trmCode` | NORA Alignment | Component Information † | 0/32 |
| Operation Type | `operationType` | NORA Alignment | Operation & Support | 0/32 |
| Support End Date | `supportEndDate` | NORA Alignment | Operation & Support | 0/32 |
| Support Contract Status | `supportContractStatus` | NORA Alignment | Operation & Support | 0/32 |
| Security Zone | `securityZone` | NORA Alignment | Operation & Support | 0/32 |
| In Backup Policy | `inBackupPolicy` | NORA Alignment | Operation & Support | 0/32 |
| In Disaster Recovery Policy | `inDrPolicy` | NORA Alignment | Operation & Support | 0/32 |
| Total Annual Cost | `costTotalAnnual` | Cost | Cost & Licensing | 32/32 |
| Initial Cost | `initialCost` | NORA Alignment | Cost & Licensing | 0/32 |
| License Type | `licenseType` | Cost | Cost & Licensing | 26/32 |
| License Quantity | `licenseQuantity` | Technical Specification | Cost & Licensing | 0/32 |
| License Obtained | `licenseObtainedDate` | Technical Specification | Cost & Licensing | 0/32 |
| License Expiry | `licenseExpiryDate` | Technical Specification | Cost & Licensing | 0/32 |
| Manufacturer | `manufacturer` | NORA Alignment | Technical Specification | 0/32 |
| Model | `modelNumber` | NORA Alignment | Technical Specification | 0/32 |
| Firmware Version | `firmwareVersion` | NORA Alignment | Technical Specification | 0/32 |
| Cluster ID | `clusterId` | NORA Alignment | Technical Specification | 0/32 |

#### Tech Category (`TechCategory`) — hidden type

Sections now: General (0). **No change.**

#### Provider (`Provider`) — hidden type

Sections now: Provider Information (3); NORA Alignment (4).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Provider Information** · معلومات المزوّد | Expanded | Provider Type, Provider Status, Field of Activity, Services Provided, Contract End Date, Website, Geographic Location |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Provider Status | `providerStatus` | NORA Alignment | Provider Information | 0/15 |
| Field of Activity | `fieldOfActivity` | NORA Alignment | Provider Information | 0/15 |
| Services Provided | `servicesProvided` | NORA Alignment | Provider Information | 0/15 |
| Geographic Location | `geoLocation` | NORA Alignment | Provider Information | 0/15 |

#### Location (`Location`) — hidden type

Sections now: Location Details (0). **No change.**

#### Datacenter (`Datacenter`)

Sections now: Datacenter Information (7); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Datacenter Information** · معلومات مركز البيانات | Expanded | Code, Role, Environment, Classification Level, Location, Type of Operation |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Datacenter Information | no cards |
| Capital Cost | `capitalCost` | Datacenter Information | Cost | no cards |
| Operating Cost | `operatingCost` | Datacenter Information | Cost | no cards |

#### Physical Host (`PhysicalHost`)

Sections now: Physical Host Details (14); NORA Alignment (4).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Physical Host Details** · التفاصيل التقنية | Expanded | Manufacturer, Model, Technology, Hypervisor Type, Hypervisor Version, Cluster ID, Rack, Network Segment, Central Processing Unit, Total Physical CPU Cores, Physical RAM (GB), Local Storage Capacity (GB), TRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Hypervisor Type | `hypervisorType` | NORA Alignment | Physical Host Details | no cards |
| Hypervisor Version | `hypervisorVersion` | NORA Alignment | Physical Host Details | no cards |
| Rack | `rack` | NORA Alignment | Physical Host Details | no cards |
| TRM Code | `trmCode` | NORA Alignment | Physical Host Details † | no cards |
| Type of Operation | `typeOfOperation` | Physical Host Details | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Physical Host Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | Physical Host Details | Operation & Support | no cards |
| Capital Cost | `capitalCost` | Physical Host Details | Cost | no cards |
| Operating Cost | `operatingCost` | Physical Host Details | Cost | no cards |

#### Server (`Server`)

Sections now: Server Details (14); NORA Alignment (4).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Server Details** · التفاصيل التقنية | Expanded | Role, Environment, Operating Status, Operating System Type, Operating System Version, Cluster ID, Network Segment, Central Processing Units, Random Access Memory (GB), Disk Capacity (GB), TRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status, In Backup Policy, In Disaster Recovery Policy |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Operating Status | `serverStatus` | NORA Alignment | Server Details | no cards |
| TRM Code | `trmCode` | NORA Alignment | Server Details † | no cards |
| Type of Operation | `typeOfOperation` | Server Details | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Server Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | Server Details | Operation & Support | no cards |
| In Backup Policy | `inBackupPolicy` | NORA Alignment | Operation & Support | no cards |
| In Disaster Recovery Policy | `inDrPolicy` | NORA Alignment | Operation & Support | no cards |
| Capital Cost | `capitalCost` | Server Details | Cost | no cards |
| Operating Cost | `operatingCost` | Server Details | Cost | no cards |

#### Storage (`Storage`)

Sections now: Storage Details (10); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Storage Details** · التفاصيل التقنية | Expanded | Manufacturer, Model, Firmware Version, Network Segment, Storage Capacity (GB), TRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| TRM Code | `trmCode` | NORA Alignment | Storage Details † | no cards |
| Type of Operation | `typeOfOperation` | Storage Details | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Storage Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | Storage Details | Operation & Support | no cards |
| Capital Cost | `capitalCost` | Storage Details | Cost | no cards |
| Operating Cost | `operatingCost` | Storage Details | Cost | no cards |

#### Network Device (`NetworkDevice`)

Sections now: Network Device Details (12); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Network Device Details** · التفاصيل التقنية | Expanded | Type, Function, Manufacturer, Model, Firmware Version, Location, Network Segment, TRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| TRM Code | `trmCode` | NORA Alignment | Network Device Details † | no cards |
| Type of Operation | `typeOfOperation` | Network Device Details | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Network Device Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | Network Device Details | Operation & Support | no cards |
| Capital Cost | `capitalCost` | Network Device Details | Cost | no cards |
| Operating Cost | `operatingCost` | Network Device Details | Cost | no cards |

#### Network Circuit (`NetworkCircuit`)

Sections now: Circuit Details (9); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Circuit Details** · تفاصيل الدائرة | Expanded | Code, Role, Service, Technology, Bandwidth, Location, Type of Operation |
| **Cost** · التكلفة | Collapsed | Subscription Fees, Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Circuit Details | no cards |
| Subscription Fees | `subscriptionFees` | Circuit Details | Cost | no cards |
| Capital Cost | `capitalCost` | Circuit Details | Cost | no cards |
| Operating Cost | `operatingCost` | Circuit Details | Cost | no cards |

#### Containerization Engine (`ContainerizationEngine`)

Sections now: Containerization Engine Details (9); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Containerization Engine Details** · التفاصيل التقنية | Expanded | Manufacturer, Model, Environment, Network Segment, TRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| TRM Code | `trmCode` | NORA Alignment | Containerization Engine Details † | no cards |
| Type of Operation | `typeOfOperation` | Containerization Engine Details | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Containerization Engine Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | Containerization Engine Details | Operation & Support | no cards |
| Capital Cost | `capitalCost` | Containerization Engine Details | Cost | no cards |
| Operating Cost | `operatingCost` | Containerization Engine Details | Cost | no cards |

#### Infrastructure Service (`InfrastructureService`)

Sections now: Infrastructure Service Details (8); NORA Alignment (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Infrastructure Service Details** · التفاصيل التقنية | Expanded | Code, Function, Manufacturer, Version, TRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Infrastructure Service Details | no cards |
| TRM Code | `trmCode` | NORA Alignment | Infrastructure Service Details † | no cards |
| Type of Operation | `typeOfOperation` | Infrastructure Service Details | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Infrastructure Service Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | Infrastructure Service Details | Operation & Support | no cards |
| Capital Cost | `capitalCost` | Infrastructure Service Details | Cost | no cards |
| Operating Cost | `operatingCost` | Infrastructure Service Details | Cost | no cards |

#### Infrastructure Management Tool (`InfrastructureManagementTool`)

Sections now: Management Tool Details (8); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Management Tool Details** · التفاصيل التقنية | Expanded | Function, Manufacturer, Version, TRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| TRM Code | `trmCode` | NORA Alignment | Management Tool Details † | no cards |
| Type of Operation | `typeOfOperation` | Management Tool Details | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Management Tool Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | Management Tool Details | Operation & Support | no cards |
| Capital Cost | `capitalCost` | Management Tool Details | Cost | no cards |
| Operating Cost | `operatingCost` | Management Tool Details | Cost | no cards |

#### Peripheral Device (`PeripheralDevice`)

Sections now: Peripheral Device Details (10); NORA Alignment (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Peripheral Device Details** · التفاصيل التقنية | Expanded | Code, Function, Manufacturer, Model, Operating System or Firmware, Location, TRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Peripheral Device Details | no cards |
| TRM Code | `trmCode` | NORA Alignment | Peripheral Device Details † | no cards |
| Type of Operation | `typeOfOperation` | Peripheral Device Details | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Peripheral Device Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | Peripheral Device Details | Operation & Support | no cards |
| Capital Cost | `capitalCost` | Peripheral Device Details | Cost | no cards |
| Operating Cost | `operatingCost` | Peripheral Device Details | Cost | no cards |

#### License (`License`)

Sections now: License Details (7); NORA Alignment (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **License Details** · التفاصيل التقنية | Expanded | Code, Type, Quantity, Manufacturer, Date of Obtaining, Expiry Date, TRM Code † |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | License Details | no cards |
| TRM Code | `trmCode` | NORA Alignment | License Details † | no cards |
| Capital Cost | `capitalCost` | License Details | Cost | no cards |
| Operating Cost | `operatingCost` | License Details | Cost | no cards |


### Security Architecture

#### Security Function (`SecurityFunction`) — hidden type

Sections now: Function Details (0). **No change.**

#### Security Service (`SecurityService`)

Sections now: Service Information (0); NORA Alignment (7).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Service Information** · معلومات الخدمة | Expanded | Code, Function, Type of Operation, Support Contract Status, SRM Code † |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Service Information | no cards |
| Function | `function` | NORA Alignment | Service Information | no cards |
| Type of Operation | `typeOfOperation` | NORA Alignment | Service Information | no cards |
| Support Contract Status | `supportContractStatus` | NORA Alignment | Service Information | no cards |
| SRM Code | `srmCode` | NORA Alignment | Service Information † | no cards |
| Capital Cost | `capitalCost` | NORA Alignment | Cost | no cards |
| Operating Cost | `operatingCost` | NORA Alignment | Cost | no cards |

#### Security Control (`SecurityControl`)

Sections now: Control Information (3); NORA Alignment (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Control Information** · معلومات الضابط | Expanded | Control Domain, Implementation Status, Framework Reference, SRM Code † |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| SRM Code | `srmCode` | NORA Alignment | Control Information † | no cards |

#### Security Software (`SecuritySoftware`)

Sections now: Security Software Details (3); NORA Alignment (7).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Security Software Details** · تفاصيل برمجيات الأمن | Expanded | Code, Manufacturer, Version, Function, SRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Security Software Details | no cards |
| Version | `version` | NORA Alignment | Security Software Details | no cards |
| SRM Code | `srmCode` | NORA Alignment | Security Software Details † | no cards |
| Type of Operation | `typeOfOperation` | NORA Alignment | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Security Software Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | NORA Alignment | Operation & Support | no cards |
| Capital Cost | `capitalCost` | NORA Alignment | Cost | no cards |
| Operating Cost | `operatingCost` | NORA Alignment | Cost | no cards |

#### Security Hardware (`SecurityHardware`)

Sections now: Security Hardware Details (5); NORA Alignment (7).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Security Hardware Details** · تفاصيل أجهزة الأمن | Expanded | Code, Manufacturer, Model, Firmware Version, Function, Network Segment, SRM Code † |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Operating Cost |

| Field moved | Key | From | To | Filled |
|---|---|---|---|---|
| Code | `code` | NORA Alignment | Security Hardware Details | no cards |
| Firmware Version | `firmwareVersion` | NORA Alignment | Security Hardware Details | no cards |
| SRM Code | `srmCode` | NORA Alignment | Security Hardware Details † | no cards |
| Type of Operation | `typeOfOperation` | NORA Alignment | Operation & Support | no cards |
| Support End Date | `supportEndDate` | Security Hardware Details | Operation & Support | no cards |
| Support Contract Status | `supportContractStatus` | NORA Alignment | Operation & Support | no cards |
| Capital Cost | `capitalCost` | NORA Alignment | Cost | no cards |
| Operating Cost | `operatingCost` | NORA Alignment | Cost | no cards |


---

# Annex B – GovOrg profile, every card type

Source: the shipped definition, release 1.7.0. \* required. Stored values were not measured, as no GovOrg database was running.

### Strategy Architecture

#### Vision (`Vision`)

Sections now: Core Information (2); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Vision Statement \*, Vision Scope \*, Official Source Reference |

| Field moved | Key | From | To |
|---|---|---|---|
| Official Source Reference | `officialSourceReference` | Sources and References | Core Information |

#### Mission (`Mission`)

Sections now: Core Information (2); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Mission Statement \*, Mission Scope \*, Official Source Reference |

| Field moved | Key | From | To |
|---|---|---|---|
| Official Source Reference | `officialSourceReference` | Sources and References | Core Information |

#### Objective (`Objective`)

Sections now: Core Information (2); Key Dates (1); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Objective Type \*, Target Achievement Date, Official Source Reference |

| Field moved | Key | From | To |
|---|---|---|---|
| Target Achievement Date | `targetAchievementDate` | Key Dates | Core Information |
| Official Source Reference | `officialSourceReference` | Sources and References | Core Information |

#### Pillar (`Pillar`)

Sections now: Core Information (1); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Official Source Reference |

| Field moved | Key | From | To |
|---|---|---|---|
| Official Source Reference | `officialSourceReference` | Sources and References | Core Information |

#### Initiative (`Initiative`)

Sections now: Core Information (3); Key Dates (2); Cost (1); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Initiative Type \*, Initiative Lifecycle \*, Official Source Reference |
| **Cost & Timeline** · التكلفة والجدول الزمني | Collapsed | Start Date, Completion / End Date, Budget |

| Field moved | Key | From | To |
|---|---|---|---|
| Official Source Reference | `officialSourceReference` | Sources and References | Core Information |
| Start Date | `startDate` | Key Dates | Cost & Timeline |
| Completion / End Date | `completionEndDate` | Key Dates | Cost & Timeline |
| Budget | `costBudget` | Cost | Cost & Timeline |

#### Project (`Project`)

Sections now: Core Information (4); Key Dates (2); Additional Details (2); Cost (1); Sources and References (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Project Status \*, Project Category, Priority, Execution Type, Project Manager, Project Scope of Work, Official Source Reference |
| **Cost & Timeline** · التكلفة والجدول الزمني | Collapsed | Start Date, Completion / End Date, Budget |

| Field moved | Key | From | To |
|---|---|---|---|
| Priority | `priority` | Additional Details | Core Information |
| Execution Type | `executionType` | Additional Details | Core Information |
| Project Manager | `manager` | Sources and References | Core Information |
| Official Source Reference | `officialSourceReference` | Sources and References | Core Information |
| Start Date | `startDate` | Key Dates | Cost & Timeline |
| Completion / End Date | `completionEndDate` | Key Dates | Cost & Timeline |
| Budget | `budget` | Cost | Cost & Timeline |

#### KPI (`KPI`)

Sections now: Core Information (5); Key Dates (3); Additional Details (4); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Measurement** · القياس | Expanded | Actual Value, Last Measurement Date, Target Value, Target Value Date, Baseline Value, Baseline Date, Measurement Unit \*, Polarity |
| **Indicator Definition** · تعريف المؤشر | Collapsed | Official Code, Indicator Level \*, Measurement Frequency, Calculation Formula, Official Source Reference |

| Field moved | Key | From | To |
|---|---|---|---|
| Actual Value | `actualValue` | Additional Details | Measurement |
| Last Measurement Date | `lastMeasuredDate` | Key Dates | Measurement |
| Target Value | `targetValue` | Additional Details | Measurement |
| Target Value Date | `targetValueDate` | Key Dates | Measurement |
| Baseline Value | `baselineValue` | Additional Details | Measurement |
| Baseline Date | `baselineDate` | Key Dates | Measurement |
| Measurement Unit | `measurementUnit` | Core Information | Measurement |
| Polarity | `polarity` | Core Information | Measurement |
| Official Code | `officialCode` | Core Information | Indicator Definition |
| Indicator Level | `indicatorLevel` | Core Information | Indicator Definition |
| Measurement Frequency | `measurementFrequency` | Core Information | Indicator Definition |
| Calculation Formula | `calculationFormula` | Additional Details | Indicator Definition |
| Official Source Reference | `officialSourceReference` | Sources and References | Indicator Definition |


### Business Architecture

#### Organizational Unit (`OrganizationalUnit`)

Sections now: Core Information (1); Key Dates (1); Additional Details (1); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Unit Type \*, Effective Date, Geographic Location, Official Source Reference |

| Field moved | Key | From | To |
|---|---|---|---|
| Effective Date | `effectiveDate` | Key Dates | Core Information |
| Geographic Location | `geographicLocation` | Additional Details | Core Information |
| Official Source Reference | `officialSourceReference` | Sources and References | Core Information |

#### Mandate (`Mandate`)

Sections now: Core Information (3); Key Dates (2); Additional Details (2); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Mandate Kind, Authority Reference \*, Authority URL, Exceptional Status |
| **Validity & Delegation** · السريان والتفويض | Collapsed | Effective From, Effective To, Delegation Limits |

| Field moved | Key | From | To |
|---|---|---|---|
| Authority URL | `authorityURL` | Sources and References | Core Information |
| Exceptional Status | `exceptionalStatus` | Additional Details | Core Information |
| Effective From | `effectiveFrom` | Key Dates | Validity & Delegation |
| Effective To | `effectiveTo` | Key Dates | Validity & Delegation |
| Delegation Limits | `delegationLimits` | Additional Details | Validity & Delegation |

#### Business Capability (`BusinessCapability`)

Sections now: Core Information (1); Assessment (3); Additional Details (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Capability Type \*, Strategic Importance |
| **Assessment** · التقييم | Collapsed | Capability Maturity, Maturity Assessment Date, Maturity Justification |

| Field moved | Key | From | To |
|---|---|---|---|
| Strategic Importance | `strategicImportance` | Additional Details | Core Information |

#### Business Process (`BusinessProcess`)

Sections now: Core Information (3); Assessment (2); Additional Details (7); Sources and References (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Process Classification** · تصنيف العملية | Expanded | Official Code, Process Type \*, Automation Level, Process Maturity, Maturity Assessment Date |
| **Operational Details** · التفاصيل التشغيلية | Collapsed | Trigger Event, Process Inputs, Process Outputs, Process Execution Steps, Duration Days, Duration Calendar, Documentation URL |
| **Beneficiaries & Rules** · المستفيدون وقواعد العمل | Collapsed | Beneficiary Type, Business Rules |

| Field moved | Key | From | To |
|---|---|---|---|
| Official Code | `officialCode` | Core Information | Process Classification |
| Process Type | `processType` | Core Information | Process Classification |
| Automation Level | `automationLevel` | Additional Details | Process Classification |
| Process Maturity | `processMaturity` | Assessment | Process Classification |
| Maturity Assessment Date | `maturityAssessmentDate` | Assessment | Process Classification |
| Trigger Event | `triggerEvent` | Additional Details | Operational Details |
| Process Inputs | `processInputs` | Additional Details | Operational Details |
| Process Outputs | `processOutputs` | Additional Details | Operational Details |
| Process Execution Steps | `processExecutionSteps` | Sources and References | Operational Details |
| Duration Days | `durationDays` | Additional Details | Operational Details |
| Duration Calendar | `durationCalendar` | Core Information | Operational Details |
| Documentation URL | `documentationURL` | Sources and References | Operational Details |
| Beneficiary Type | `beneficiaryType` | Additional Details | Beneficiaries & Rules |
| Business Rules | `businessRules` | Additional Details | Beneficiaries & Rules |

#### Service (`GovService`)

Sections now: Core Information (5); Assessment (1); Additional Details (9); Cost (1); Sources and References (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Service Type \*, Service Status \*, Service Audience \* |
| **Beneficiaries & Channels** · المستفيدون والقنوات | Collapsed | Beneficiary Type, Delivery Channel, Geographic Coverage, Application Rate, Feedback |
| **Service Delivery** · تقديم الخدمة | Collapsed | Service Requirements, Service Inputs, Service Outputs, Service Execution Steps, Automation Level, Service Maturity |
| **Fees & Service Level** · الرسوم ومستوى الخدمة | Collapsed | Service Fees, SLA Days, SLA Calendar |

| Field moved | Key | From | To |
|---|---|---|---|
| Beneficiary Type | `beneficiaryType` | Additional Details | Beneficiaries & Channels |
| Delivery Channel | `deliveryChannel` | Additional Details | Beneficiaries & Channels |
| Geographic Coverage | `geoCoverage` | Additional Details | Beneficiaries & Channels |
| Application Rate | `applicationRate` | Sources and References | Beneficiaries & Channels |
| Feedback | `feedback` | Sources and References | Beneficiaries & Channels |
| Service Requirements | `serviceRequirements` | Additional Details | Service Delivery |
| Service Inputs | `serviceInputs` | Additional Details | Service Delivery |
| Service Outputs | `serviceOutputs` | Additional Details | Service Delivery |
| Service Execution Steps | `serviceExecutionSteps` | Additional Details | Service Delivery |
| Automation Level | `automationLevel` | Additional Details | Service Delivery |
| Service Maturity | `serviceMaturity` | Assessment | Service Delivery |
| Service Fees | `serviceFees` | Cost | Fees & Service Level |
| SLA Days | `slaDays` | Additional Details | Fees & Service Level |
| SLA Calendar | `slaCalendar` | Core Information | Fees & Service Level |

#### Policy (`Policy`)

Sections now: Core Information (3); Key Dates (1); Additional Details (2); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Policy Type \*, Policy Status \*, Policy Activation Date, Policy Scope, Document Version, Policy Link \* |

| Field moved | Key | From | To |
|---|---|---|---|
| Policy Activation Date | `policyActivationDate` | Key Dates | Core Information |
| Policy Scope | `policyScope` | Additional Details | Core Information |
| Document Version | `documentVersion` | Additional Details | Core Information |
| Policy Link | `policyLink` | Sources and References | Core Information |

#### Service Provider (`ServiceProvider`)

Sections now: Additional Details (2); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Field of Activity, Geographic Location, Compliance and Certifications |

| Field moved | Key | From | To |
|---|---|---|---|
| Field of Activity | `fieldOfActivity` | Additional Details | Core Information |
| Geographic Location | `geographicLocation` | Additional Details | Core Information |
| Compliance and Certifications | `complianceCertifications` | Sources and References | Core Information |

#### Processes Group (`ProcessesGroup`)

Sections now: Core Information (1); Additional Details (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Group Type |

| Field moved | Key | From | To |
|---|---|---|---|
| Group Type | `groupType` | Additional Details | Core Information |

#### Activity (`Activity`)

Sections now: Core Information (1); Additional Details (3); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Agreed Timeline, Activity Inputs, Activity Deliverables, Automation Level |

| Field moved | Key | From | To |
|---|---|---|---|
| Agreed Timeline | `timeline` | Sources and References | Core Information |
| Activity Inputs | `activityInputs` | Additional Details | Core Information |
| Activity Deliverables | `activityDeliverables` | Additional Details | Core Information |
| Automation Level | `automationLevel` | Additional Details | Core Information |

#### Product (`Product`)

Sections now: Core Information (1); Additional Details (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Product Type |

| Field moved | Key | From | To |
|---|---|---|---|
| Product Type | `productType` | Additional Details | Core Information |

#### Position (`Position`)

Sections now: Sources and References (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Grade, Position Mandates, Position Qualifications |

| Field moved | Key | From | To |
|---|---|---|---|
| Grade | `grade` | Sources and References | Core Information |
| Position Mandates | `positionMandates` | Sources and References | Core Information |
| Position Qualifications | `positionQualifications` | Sources and References | Core Information |

#### Role (`Role`)

Sections now: Additional Details (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Role Type |

| Field moved | Key | From | To |
|---|---|---|---|
| Role Type | `roleType` | Additional Details | Core Information |

#### Model/Template (`ModelTemplate`)

Sections now: Core Information (1); Key Dates (1); Additional Details (2); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Template Type, Document Version, Effective Date, Template Link \* |

| Field moved | Key | From | To |
|---|---|---|---|
| Template Type | `templateType` | Additional Details | Core Information |
| Document Version | `documentVersion` | Additional Details | Core Information |
| Effective Date | `effectiveDate` | Key Dates | Core Information |
| Template Link | `templateLink` | Sources and References | Core Information |


### Beneficiary Experience Architecture

#### Beneficiary (`Beneficiary`)

Sections now: Core Information (1). **No change.**

#### Beneficiary Journey (`BeneficiaryJourney`)

Sections now: Core Information (2). **No change.**

#### Persona (`Persona`)

Sections now: Core Information (1); Additional Details (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Persona Objectives, Demographic Information |

| Field moved | Key | From | To |
|---|---|---|---|
| Persona Objectives | `personaObjectives` | Additional Details | Core Information |
| Demographic Information | `demographicInformation` | Additional Details | Core Information |

#### Journey Phase (`Phase`)

Sections now: Core Information (2). **No change.**

#### Journey Step (`Step`)

Sections now: Core Information (3); Additional Details (4).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Sequence, Priority, Communication Channel |
| **Improvement Opportunities** · فرص التحسين | Collapsed | Associated Gaps, Improvement Opportunities, Expected Impact |

| Field moved | Key | From | To |
|---|---|---|---|
| Communication Channel | `communicationChannel` | Additional Details | Core Information |
| Associated Gaps | `associatedGaps` | Additional Details | Improvement Opportunities |
| Improvement Opportunities | `improvementOpportunities` | Additional Details | Improvement Opportunities |
| Expected Impact | `expectedImpact` | Additional Details | Improvement Opportunities |


### Application Architecture

#### Application (`Application`)

Sections now: Core Information (12); Assessment (7); Key Dates (2); Additional Details (5); Support and Licensing (6); Cost (3); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Application Layer \*, Criticality, Target Audience, Ownership Scope, Current Major Version, Application URL, Exceptional Status |
| **Assessment** · التقييم | Collapsed | Business Fit, Technical Fit, TIME Decision, Cloud Readiness, Cloud Migration Strategy, Assessment Date, Assessment Justification |
| **Access & Channels** · الوصول والقنوات | Collapsed | Channel Scope, Access Method, Authentication Method, MFA |
| **Technical Information** · المعلومات التقنية | Collapsed | Deployment Model, Development Type, Development Source, Architecture Pattern, Source Repository URL, AI Adoption, AI Integration |
| **Lifecycle & Support** · دورة الحياة والدعم | Collapsed | Planned Launch Date, Planned Retirement Date, Support End Date, Extended Support End Date, Software Licensing Model, License Identifier / Expression, License Reference |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Current Major Version | `currentMajorVersion` | Additional Details | Core Information |
| Application URL | `appUrl` | Sources and References | Core Information |
| Exceptional Status | `exceptionalStatus` | Additional Details | Core Information |
| Channel Scope | `channelScope` | Core Information | Access & Channels |
| Access Method | `accessMethod` | Core Information | Access & Channels |
| Authentication Method | `authenticationMethod` | Core Information | Access & Channels |
| MFA | `mfa` | Core Information | Access & Channels |
| Deployment Model | `deploymentModel` | Core Information | Technical Information |
| Development Type | `developmentType` | Core Information | Technical Information |
| Development Source | `developmentSource` | Additional Details | Technical Information |
| Architecture Pattern | `architecturePattern` | Additional Details | Technical Information |
| Source Repository URL | `sourceRepositoryURL` | Support and Licensing | Technical Information |
| AI Adoption | `aiAdoption` | Core Information | Technical Information |
| AI Integration | `aiIntegration` | Additional Details | Technical Information |
| Planned Launch Date | `plannedLaunchDate` | Key Dates | Lifecycle & Support |
| Planned Retirement Date | `plannedRetirementDate` | Key Dates | Lifecycle & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Lifecycle & Support |
| Extended Support End Date | `extendedSupportEndDate` | Support and Licensing | Lifecycle & Support |
| Software Licensing Model | `softwareLicensingModel` | Support and Licensing | Lifecycle & Support |
| License Identifier / Expression | `licenseIdentifierExpression` | Support and Licensing | Lifecycle & Support |
| License Reference | `licenseReference` | Support and Licensing | Lifecycle & Support |

#### Application Module (`ApplicationModule`)

Sections now: Core Information (1). **No change.**

#### Application Function (`ApplicationFunction`)

Sections now: Core Information (1). **No change.**

#### Technical Integration Interface (`Interface`)

Sections now: Core Information (5); Additional Details (3); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Connection Scope \*, Connection Pattern, Integration Type, Documentation URL |
| **Technical Information** · المعلومات التقنية | Collapsed | Exchange Mode, Frequency, Data Format, Authentication |

| Field moved | Key | From | To |
|---|---|---|---|
| Documentation URL | `documentationURL` | Sources and References | Core Information |
| Exchange Mode | `exchangeMode` | Additional Details | Technical Information |
| Frequency | `frequency` | Additional Details | Technical Information |
| Data Format | `dataFormat` | Core Information | Technical Information |
| Authentication | `authentication` | Additional Details | Technical Information |


### Data Architecture

#### Data Entity (`DataObject`)

Sections now: Core Information (3); Additional Details (2); Sources and References (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Data Steward, Glossary Reference |
| **Classification & Handling** · التصنيف والتعامل مع البيانات | Collapsed | Information Classification, Storage Classification, Structure Classification, Data Storage Rules, Data Business Rules |

| Field moved | Key | From | To |
|---|---|---|---|
| Data Steward | `dataSteward` | Sources and References | Core Information |
| Glossary Reference | `glossaryReference` | Sources and References | Core Information |
| Information Classification | `informationClassification` | Core Information | Classification & Handling |
| Storage Classification | `storageClassification` | Core Information | Classification & Handling |
| Structure Classification | `structureClassification` | Additional Details | Classification & Handling |
| Data Storage Rules | `dataStorageRules` | Sources and References | Classification & Handling |
| Data Business Rules | `dataBusinessRules` | Additional Details | Classification & Handling |

#### Data Vault (`DataVault`)

Sections now: Core Information (1); Additional Details (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Vault Type, Structure |

| Field moved | Key | From | To |
|---|---|---|---|
| Vault Type | `vaultType` | Additional Details | Core Information |
| Structure | `dataStructure` | Additional Details | Core Information |

#### Data Attribute (`DataAttribute`)

Sections now: Core Information (2); Additional Details (1); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Attribute Type, Information Classification, Quality Rules, Glossary Term Reference |

| Field moved | Key | From | To |
|---|---|---|---|
| Quality Rules | `qualityRules` | Additional Details | Core Information |
| Glossary Term Reference | `glossaryTermReference` | Sources and References | Core Information |

#### Data Model (`DataModel`)

Sections now: Core Information (1); Key Dates (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Last Reviewed Date |

| Field moved | Key | From | To |
|---|---|---|---|
| Last Reviewed Date | `lastReviewedDate` | Key Dates | Core Information |

#### Data Domain (`DataDomain`)

Sections now: Core Information (1). **No change.**


### Technology Architecture

#### Data Center (`Datacenter`)

Sections now: Core Information (4); Additional Details (4); Cost (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Data Center Role, Environment, Country, Facility Location, Tier, Hosting Type, Type of Operation |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Facility Location | `facilityLocation` | Additional Details | Core Information |
| Tier | `tier` | Additional Details | Core Information |
| Hosting Type | `hostingType` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Core Information |

#### Physical Host (`PhysicalHost`)

Sections now: Additional Details (9); Support and Licensing (2); Cost (3); Sources and References (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Asset ID, Host Technology, Hypervisor Type, Hypervisor Version, Rack/Cabinet ID, Network Segment, CPU Specification, Physical CPU Cores, Physical RAM (GB), Local Storage (GB) |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Asset ID | `assetID` | Sources and References | Core Information |
| Host Technology | `hostTechnology` | Additional Details | Core Information |
| Hypervisor Type | `hypervisorType` | Additional Details | Core Information |
| Hypervisor Version | `hypervisorVersion` | Additional Details | Core Information |
| Rack/Cabinet ID | `rackCabinetID` | Sources and References | Core Information |
| Network Segment | `networkSegment` | Additional Details | Core Information |
| CPU Specification | `cpuSpecification` | Additional Details | Core Information |
| Physical CPU Cores | `physicalCPUCores` | Additional Details | Core Information |
| Physical RAM (GB) | `physicalRam` | Additional Details | Core Information |
| Local Storage (GB) | `localStorageGB` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Operation & Support |
| Support Contract Status | `supportContractStatus` | Support and Licensing | Operation & Support |

#### Server (`Server`)

Sections now: Core Information (5); Additional Details (8); Cost (3); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Asset ID, Server Type, Server Role, Environment, Operating System Type, Operating System Version, Network Segment, CPU Count, RAM (GB), Disk Capacity (GB) |
| **Operation & Support** · التشغيل والدعم | Collapsed | Last Known Operating Status, Type of Operation, Backup, Disaster Recovery |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Asset ID | `assetID` | Sources and References | Core Information |
| Server Type | `serverType` | Additional Details | Core Information |
| Operating System Type | `operatingSystemType` | Additional Details | Core Information |
| Network Segment | `networkSegment` | Additional Details | Core Information |
| CPU Count | `cpuCount` | Additional Details | Core Information |
| RAM (GB) | `ramGB` | Additional Details | Core Information |
| Disk Capacity (GB) | `disk` | Additional Details | Core Information |
| Last Known Operating Status | `lastKnownOperatingStatus` | Additional Details | Operation & Support |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Backup | `backup` | Core Information | Operation & Support |
| Disaster Recovery | `disasterRecovery` | Core Information | Operation & Support |

#### Network Device (`NetworkDevice`)

Sections now: Additional Details (5); Support and Licensing (2); Cost (3); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Asset ID, Device Type, Network Function, Network Segment, Firmware Version |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Asset ID | `assetID` | Sources and References | Core Information |
| Device Type | `deviceType` | Additional Details | Core Information |
| Network Function | `networkFunction` | Additional Details | Core Information |
| Network Segment | `networkSegment` | Additional Details | Core Information |
| Firmware Version | `firmwareVersion` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Operation & Support |
| Support Contract Status | `supportContractStatus` | Support and Licensing | Operation & Support |

#### Network Link (`NetworkCircuit`)

Sections now: Core Information (1); Additional Details (6); Cost (4).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Link Role, Link Scope, Link Technology, Network Service Type, Bandwidth (Mbps), Type of Operation |
| **Cost** · التكلفة | Collapsed | Subscription Fees, Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Link Role | `linkRole` | Additional Details | Core Information |
| Link Scope | `linkScope` | Additional Details | Core Information |
| Link Technology | `linkTechnology` | Additional Details | Core Information |
| Network Service Type | `networkServiceType` | Additional Details | Core Information |
| Bandwidth (Mbps) | `bandwidthMbps` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Core Information |

#### Storage (`Storage`)

Sections now: Core Information (1); Assessment (1); Additional Details (5); Support and Licensing (2); Cost (3); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Asset ID, Storage Type, Usable Capacity (GB), Allocated Capacity (GB), Capacity Assessment Date, Network Segment, Firmware Version |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Asset ID | `assetID` | Sources and References | Core Information |
| Storage Type | `storageType` | Additional Details | Core Information |
| Allocated Capacity (GB) | `allocatedCapacityGB` | Additional Details | Core Information |
| Capacity Assessment Date | `capacityAssessmentDate` | Assessment | Core Information |
| Network Segment | `networkSegment` | Additional Details | Core Information |
| Firmware Version | `firmwareVersion` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Operation & Support |
| Support Contract Status | `supportContractStatus` | Support and Licensing | Operation & Support |

#### Containerization Engine (`ContainerizationEngine`)

Sections now: Additional Details (5); Support and Licensing (2); Cost (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Container Engine Type, Version, Environment, Network Segment |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Container Engine Type | `containerEngineType` | Additional Details | Core Information |
| Version | `version` | Additional Details | Core Information |
| Environment | `environment` | Additional Details | Core Information |
| Network Segment | `networkSegment` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Operation & Support |
| Support Contract Status | `supportContractStatus` | Support and Licensing | Operation & Support |

#### Infrastructure Management Tool (`InfrastructureManagementTool`)

Sections now: Additional Details (5); Support and Licensing (2); Cost (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Management Function, Version, Deployment Model, Environment |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Management Function | `managementFunction` | Additional Details | Core Information |
| Version | `version` | Additional Details | Core Information |
| Deployment Model | `deploymentModel` | Additional Details | Core Information |
| Environment | `environment` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Operation & Support |
| Support Contract Status | `supportContractStatus` | Support and Licensing | Operation & Support |

#### License (`License`)

Sections now: Core Information (1); Key Dates (2); Additional Details (1); Support and Licensing (2); Cost (3); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, License Type, Licensing Metric, Quantity, Obtained Date, Expiry Date, Contract Reference |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| License Type | `licenseType` | Support and Licensing | Core Information |
| Licensing Metric | `licensingMetric` | Support and Licensing | Core Information |
| Quantity | `quantity` | Additional Details | Core Information |
| Obtained Date | `obtainedDate` | Key Dates | Core Information |
| Expiry Date | `expiryDate` | Key Dates | Core Information |
| Contract Reference | `contractReference` | Sources and References | Core Information |

#### Infrastructure Service (`InfrastructureService`)

Sections now: Core Information (1); Additional Details (6); Support and Licensing (2); Cost (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Service Function, Version, Criticality, Deployment Model, Environment |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Service Function | `serviceFunction` | Additional Details | Core Information |
| Version | `version` | Additional Details | Core Information |
| Criticality | `criticality` | Additional Details | Core Information |
| Deployment Model | `deploymentModel` | Additional Details | Core Information |
| Environment | `environment` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Operation & Support |
| Support Contract Status | `supportContractStatus` | Support and Licensing | Operation & Support |

#### Peripheral Device (`PeripheralDevice`)

Sections now: Core Information (1); Additional Details (4); Support and Licensing (2); Cost (3); Sources and References (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Asset ID, Inventory Reference, Peripheral Function, Operating System / Firmware, OS / Firmware Version |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Asset ID | `assetID` | Sources and References | Core Information |
| Inventory Reference | `inventoryReference` | Sources and References | Core Information |
| Peripheral Function | `peripheralFunction` | Additional Details | Core Information |
| Operating System / Firmware | `operatingSystemFirmware` | Additional Details | Core Information |
| OS / Firmware Version | `osFirmwareVersion` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Operation & Support |
| Support Contract Status | `supportContractStatus` | Support and Licensing | Operation & Support |

#### Technology Product (`TechnologyProduct`)

Sections now: Core Information (3); Assessment (2); Additional Details (2); Support and Licensing (7).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Product Category \*, Manufacturer / Publisher, Product Family Identifier, Product Version / Model |
| **Support and Licensing** · الدعم والترخيص | Collapsed | Support End Date, Extended Support End Date, Support Information Reference, Software Licensing Model, License Identifier / Expression, License Reference, Source Repository URL |
| **Assessment** · التقييم | Collapsed | Last Assessment Date, Assessment Justification |

| Field moved | Key | From | To |
|---|---|---|---|
| Manufacturer / Publisher | `manufacturerPublisher` | Additional Details | Core Information |
| Product Family Identifier | `productFamilyIdentifier` | Additional Details | Core Information |

#### Infrastructure Cluster (`InfrastructureCluster`)

Sections now: Core Information (5); Additional Details (1); Cost (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Cluster Type, Environment, Deployment Model, Criticality, Type of Operation |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Type of Operation | `typeOfOperation` | Additional Details | Core Information |

#### Cloud Environment (`CloudEnvironment`)

Sections now: Core Information (7); Additional Details (1); Cost (3); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Cloud Deployment Model, Cloud Service Model, Country, Cloud Region, Environment, Criticality, Account / Subscription Reference, Type of Operation |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Account / Subscription Reference | `accountSubscriptionReference` | Sources and References | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Core Information |


### Security Architecture

#### Security Hardware (`SecurityHardware`)

Sections now: Core Information (2); Additional Details (4); Support and Licensing (2); Cost (3); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Asset ID, Security Function, Criticality, Network Segment, Firmware Version |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Asset ID | `assetID` | Sources and References | Core Information |
| Criticality | `criticality` | Additional Details | Core Information |
| Network Segment | `networkSegment` | Additional Details | Core Information |
| Firmware Version | `firmwareVersion` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Operation & Support |
| Support Contract Status | `supportContractStatus` | Support and Licensing | Operation & Support |

#### Security Software (`SecuritySoftware`)

Sections now: Core Information (2); Additional Details (5); Support and Licensing (2); Cost (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Security Function, Version, Criticality, Deployment Model, Environment |
| **Operation & Support** · التشغيل والدعم | Collapsed | Type of Operation, Support End Date, Support Contract Status |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Version | `version` | Additional Details | Core Information |
| Criticality | `criticality` | Additional Details | Core Information |
| Deployment Model | `deploymentModel` | Additional Details | Core Information |
| Environment | `environment` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Operation & Support |
| Support End Date | `supportEndDate` | Support and Licensing | Operation & Support |
| Support Contract Status | `supportContractStatus` | Support and Licensing | Operation & Support |

#### Security Service (`SecurityService`)

Sections now: Core Information (2); Key Dates (2); Additional Details (3); Cost (3); Sources and References (2).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Security Service Function, Criticality, Type of Operation |
| **Contract** · العقد | Collapsed | Contract Status, Contract Reference, SLA Reference, Start Date, Completion / End Date |
| **Cost** · التكلفة | Collapsed | Capital Cost, Annual Operating Cost, Cost Basis |

| Field moved | Key | From | To |
|---|---|---|---|
| Criticality | `criticality` | Additional Details | Core Information |
| Type of Operation | `typeOfOperation` | Additional Details | Core Information |
| Contract Status | `contractStatus` | Additional Details | Contract |
| Contract Reference | `contractReference` | Sources and References | Contract |
| SLA Reference | `slaReference` | Sources and References | Contract |
| Start Date | `startDate` | Key Dates | Contract |
| Completion / End Date | `completionEndDate` | Key Dates | Contract |


### AI Architecture

#### AI Use Case (`AIUseCase`)

Sections now: Core Information (7); Additional Details (1); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, AI Use Case Lifecycle \*, Priority, AI Capability, Human Oversight, Official Source Reference |
| **Business Value** · القيمة للأعمال | Collapsed | Business Problem \*, Expected Business Outcome, Expected Business Value |

| Field moved | Key | From | To |
|---|---|---|---|
| Priority | `priority` | Additional Details | Core Information |
| Official Source Reference | `officialSourceReference` | Sources and References | Core Information |
| Business Problem | `businessProblem` | Core Information | Business Value |
| Expected Business Outcome | `expectedBusinessOutcome` | Core Information | Business Value |
| Expected Business Value | `expectedBusinessValue` | Core Information | Business Value |

#### AI Model (`AIModel`)

Sections now: Core Information (6); Additional Details (3); Support and Licensing (3).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, AI Model Type \*, Model Family, Model Version, AI Deployment, Criticality, Acquisition Type, Input Modalities, Output Modalities |
| **Support and Licensing** · الدعم والترخيص | Collapsed | Software Licensing Model, License Identifier / Expression, Support End Date |

| Field moved | Key | From | To |
|---|---|---|---|
| Acquisition Type | `acquisitionType` | Additional Details | Core Information |
| Input Modalities | `inputModalities` | Additional Details | Core Information |
| Output Modalities | `outputModalities` | Additional Details | Core Information |

#### AI Agent (`AIAgent`)

Sections now: Core Information (8); Additional Details (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Agent Type, Agent Purpose \*, Criticality, Interaction Mode |
| **Autonomy & Control** · الاستقلالية والتحكم | Collapsed | Autonomy Level, Human Oversight, Permitted Action Scope, Execution Boundaries |

| Field moved | Key | From | To |
|---|---|---|---|
| Agent Type | `agentType` | Additional Details | Core Information |
| Autonomy Level | `autonomyLevel` | Core Information | Autonomy & Control |
| Human Oversight | `humanOversight` | Core Information | Autonomy & Control |
| Permitted Action Scope | `permittedActionScope` | Core Information | Autonomy & Control |
| Execution Boundaries | `executionBoundaries` | Core Information | Autonomy & Control |

#### AI Knowledge Base (`AIKnowledgeBase`)

Sections now: Core Information (5); Additional Details (1); Sources and References (1).

| Proposed section | Opens | Fields, in order |
|---|---|---|
| **Core Information** · المعلومات الأساسية | Expanded | Official Code, Knowledge Scope \*, Knowledge Source Type, Retrieval Approach, Refresh Approach, Information Classification, Official Source Reference |

| Field moved | Key | From | To |
|---|---|---|---|
| Refresh Approach | `refreshApproach` | Additional Details | Core Information |
| Official Source Reference | `officialSourceReference` | Sources and References | Core Information |

