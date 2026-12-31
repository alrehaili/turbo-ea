# UX-05 — Section names: proposed changes

**Status:** decided by the product owner on 2026-12-30 and built in 2.96.0 (GovOrg metamodel 1.9.0, NORA update *Clearer section names*).

- **Approved:** 1, 2, 3, 4, 6, 8, 9, 11 and 14, with two names changed by the owner:
  - No. 4: **Lifecycle, Support & Licensing** / **دورة الحياة والدعم والترخيص**
  - No. 9: **Costs, Usage & Supplier** / **التكاليف والاستخدام والمورّد**
- **Deferred:** 5, 7, 10, 12 and 13.

Both changed names were checked against the fields and describe them. The word *Lifecycle* in No. 4 also names the built-in section with the phase dates; the owner's name accepts that. The table below is the proposal as it was made.

**Reviewed:** every section of both profiles, with its real fields: GovOrg 1.8.0 (55 card types) and NORA with the 2.92.0 section update (48 card types). No section is called *Additional Details* any more.

**Result:** 14 proposals: 13 renames and 1 regrouping. Everything else stays. Each row can be approved on its own.

**R** = recommended. **O** = optional: the present name is acceptable, the new one is a little clearer.

## Proposed changes

| No. | Profile | Card type | Now (English / Arabic) | Fields | Proposed English | Proposed Arabic | Kind | Why, and what it helps |
|---|---|---|---|---|---|---|---|---|
| 1 **R** | GovOrg | Application | Assessment / التقييم | Business Fit, Technical Fit, TIME Decision, Cloud Readiness, Cloud Migration Strategy, Assessment Date, Assessment Justification | **Portfolio Assessment** | **تقييم محفظة التطبيقات** | Rename | The section says whether to keep, move or retire the application. *Assessment* could also mean risk or security |
| 2 **R** | GovOrg | Business Capability | Assessment / التقييم | Capability Maturity, Maturity Assessment Date, Maturity Justification | **Maturity Assessment** | **تقييم النضج** | Rename | All three fields are about maturity |
| 3 **R** | GovOrg | Technology Product | Assessment / التقييم | Last Assessment Date, Assessment Justification | **Product Assessment** | **تقييم المنتج** | Rename | Says what was assessed. The fields hold no result, so a narrower name would promise too much |
| 4 **R** | GovOrg | Application | Lifecycle & Support / دورة الحياة والدعم | Planned Launch Date, Planned Retirement Date, Support End Date, Extended Support End Date, Software Licensing Model, License Identifier / Expression, License Reference | **Planned Dates, Support & Licensing** | **التواريخ المخططة والدعم والترخيص** | Rename | The card also has a built-in *Lifecycle* section, so two sections seem to hold the same thing. The present name also hides the licence fields |
| 5 O | GovOrg | Application | Technical Information / المعلومات التقنية | Deployment Model, Development Type, Development Source, Architecture Pattern, Source Repository URL, AI Adoption, AI Integration | **Development & Deployment** | **التطوير والنشر** | Rename | Says how the application is built and hosted. Weak point: the two AI fields are not obvious under it |
| 6 **R** | GovOrg | Interface | Technical Information / المعلومات التقنية | Exchange Mode, Frequency, Data Format, Authentication | **Connection & Exchange** | **الاتصال والتبادل** | Rename | Says how the two systems exchange data |
| 7 O | GovOrg | Business Process | Process Classification / تصنيف الإجراء | Official Code, Process Type, Automation Level, Process Maturity, Maturity Assessment Date | **Classification & Maturity** | **التصنيف والنضج** | Rename | Three of the five fields are about maturity and automation |
| 8 **R** | NORA | Application | Assessment / تقييم | Business Criticality, Functional Suitability, Technical Suitability, TIME Model | **Portfolio Assessment** | **تقييم محفظة التطبيقات** | Regrouping, with the next line | Same name as in GovOrg for the same subject |
| | | | | Recovery Time Objective (RTO), Recovery Point Objective (RPO), Recovery Tier | **Resilience & Recovery** (new section) | **الاستمرارية والتعافي** | | Continuity staff look for recovery targets and would not open *Assessment*. The only split proposed: 4 and 3 fields |
| 9 **R** | NORA | Application | Cost & Ownership / التكلفة والملكية | Total Annual Cost, Capital Cost, Number of Users, Product Name, Contractor | **Cost, Usage & Supplier** | **التكلفة والاستخدام والمورّد** | Rename | The section names no owner. People looking for the owner find nothing |
| 10 O | NORA | Application | Technical Information / المعلومات التقنية | Architecture Pattern, Development Technology, Authentication Method | **Architecture & Technology** | **المعمارية والتقنية** | Rename | A little more precise |
| 11 **R** | NORA | Interface | Technical Information / المعلومات التقنية | Protocol, Data Format, Authentication Method, Integration Platform, Via Government Service Bus (GSB), Integration Point Number | **Connection & Exchange** | **الاتصال والتبادل** | Rename | As No. 6, so both profiles use one term |
| 12 O | NORA | Business Process | Process Classification / تصنيف العملية | Process Type, Process Level, Maturity (CMMI), Automation Level, Risk Level | **Classification, Maturity & Risk** | **التصنيف والنضج والمخاطر** | Rename | Maturity and risk are easy to miss under *Classification* |
| 13 O | NORA | Data Object | Data Information / معلومات البيانات | Data Owner, Data Domain, Data Type, Authoritative Source, Data Reference Code (DRM) | **Ownership & Source** | **الملكية والمصدر** | Rename | *Data Information* repeats the card type. The reference code stays where it is: alone it would be a section of one field |
| 14 **R** | NORA | License | License Details / التفاصيل التقنية | Official Code, Type, Quantity, Manufacturer, Date of Obtaining, Expiry Date, Technology Reference Code (TRM) | License Details (unchanged) | **تفاصيل الترخيص** | Arabic only | The Arabic says *Technical details*, and the English does not. The fields are about the licence |

## Reviewed and kept

| Section | Where | Why it stays |
|---|---|---|
| Core Information / المعلومات الأساسية | GovOrg, 53 of 55 types | The first section wherever it is used, right under the card's name and type, and familiar. 53 renames would add little |
| *… Information* and *… Details* named after the card type | NORA, first sections | They say what they describe. See No. 13 for the one that does not |
| *Server Details* and similar / التفاصيل التقنية | NORA infrastructure types | English and Arabic differ, but the Arabic is right: the fields are technical. Only License is wrong (No. 14) |
| Capability Assessment / تقييم القدرة | NORA Business Capability | Already specific. It also holds *Strategic Importance*, so *Maturity Assessment* would be too narrow |
| Classification & Handling | Both, Data Object | Specific, and matches its fields |
| Operational Details | Both, Business Process | Familiar, and matches trigger, inputs, outputs and duration |
| Operation & Support, Support and Licensing, Service Delivery, Fees & Service Level | Both | Specific |
| Cost, Cost & Timeline, Measurement, Indicator Definition | Both | Specific |
| Reference Model Mapping / الربط بالنماذج المرجعية | NORA | Keeps framework mappings apart from ordinary information |

No proposal adds a general *NORA Alignment* section or mixes reference mappings into another section.

## Migration and compatibility

**The same for every row**

- Unchanged: field keys, stored values, options, weights, required settings, completeness scores, approval status, relationships, reference mappings and history. No card is written.
- The API and imports address fields by key, so a section name does not affect them. The GovOrg workbook finds its columns by key too.
- The groups of the inventory columns and the section names in the card layout editor show the new names.
- Past entries of the audit log keep the old names.

**Needed before any rename: tell the update which old name became which new one.** Today a renamed section counts as one removed and one new, with two effects:

- Its display settings (hidden, open, position) are lost, because they are carried over by name (`backend/app/services/section_layout.py`).
- A field an administrator added to it stays behind in a leftover section with the old name (`merge_fields` in `govorg_metamodel.py`, `arrange` in `nora_updates.py`).

Both need a small change with tests, as part of UX-05.

| | GovOrg (1 to 7) | NORA (8 to 14) |
|---|---|---|
| How it ships | Metamodel release 1.9.0, built from `scripts/govorg/layout.txt` and `arabic_blocks.txt`, with a decision in the register | A new reviewed update beside the two of 2.92.0. Those are already applied, so changing them would not be enough |
| Who applies it | An administrator reviews and applies it. A new installation gets it at once | An administrator previews and applies it. Nothing happens on its own |
| Names an administrator changed | Does not occur: these section names are locked. Sections an administrator added are kept | To be kept: rename only a section that still has its original name, and list the skipped ones in the preview |
| Fields an administrator added | To stay in the renamed section | To stay in the renamed section. For No. 8, in *Portfolio Assessment* |
| Database migration | None | None |
| Undo | Restore the backup, or rename again | Restore the backup, or rename in the layout editor |

Section icons follow words in the English name (`frontend/src/features/cards/sectionIcon.ts`). Rows 5, 6, 8 (second part) and 10 need a rule there, or they get the general icon.

## Decision asked for at the time

Approve all recommended rows (1, 2, 3, 4, 6, 8, 9, 11, 14), all 14, or a list of row numbers.
