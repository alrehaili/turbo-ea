# NORA Readiness Tracker

Readiness of Turbo EA for a Saudi government entity that follows the Digital Government Authority (DGA) and implements the National Enterprise Architecture (NORA).

- **Assessed:** 15 Nov 2026, on the live instance (v2.48.2, NORA demo data) and the `main` branch.
- **How to use:** each row is one piece of work. Update **% Done** and **Status** as you go. The section and overall scores are the average of their rows' % Done.
- **Status values:** `Open` · `In progress` · `Done` · `Verify` (needs a manual check before it can be scored) · `Won't fix` · `Deferred` (set aside for now).
- **Scoring:** rows marked `Won't fix` or `Deferred` are left out of the in-scope score.

## Official baselines

Every alignment finding is measured against these documents.

| Ref | Document | Issue / date | Where it is |
|---|---|---|---|
| B1 | الدليل الاسترشادي لتطوير النموذج العام لمكونات البنية المؤسسية (EA Content Meta Model guideline), **current baseline** for building blocks, attributes and relationships | Issue 1.0, June 2025 (Arabic) | `C:\Users\user\Downloads\Documents\` (not yet in the repo; see D1) |
| B2 | The EA Viewpoints Document | v2.0, Dec 2024 | `الحقيبة التوعوية - البنية المؤسسية الوطنية/الدليل الإسترشادي لتطبيق مناظير البنية المؤسسية/` |
| B3 | Training kit for the updated National EA methodology (7 phases, 6 domains) | Nov 2024 | `الحقيبة التوعوية - البنية المؤسسية الوطنية/الحقيبة التدريبية - المنهجية المحدثة/` |
| B4 | Guideline for National Overall Reference Architecture (NORA), DGA-1-2-1-212 (10 stages, PRM/BRM/ARM/DRM/TRM) | Issue 1.0, 2 Jan 2024 | [dga.gov.sa PDF](https://dga.gov.sa/sites/default/files/2024-03/Guideline%20for%20National%20Overall%20Reference%20Architecture%20(NORA)%20-%20V1.0.pdf) |
| B5 | Enterprise Architecture Establishment for Government Entities, DGA-1-2-1-211 (EA Office, **8-domain maturity model**, levels 0–5, accreditation at level 3+) | Issue 1.0, 28 Feb 2022 | [dga.gov.sa PDF](https://dga.gov.sa/sites/default/files/2022-11/Enterprise%20Architecture%20Establishment%20for%20Government%20Entities%20-%20V1.0.pdf) |
| B6 | Data collection templates (حصر البيانات), one per domain | — | `الحقيبة التوعوية - البنية المؤسسية الوطنية/قوالب استرشادية/` |

## Scorecard

| Section | In scope | Readiness |
|---|---:|---:|
| A. Methodology & viewpoints | 5 of 5 | 94% |
| B. Metamodel alignment (B1) | 10 of 10 | 90% |
| C. Maturity model (B5) | 3 of 3 | 87% |
| D. Live instance defects | 8 of 8 | 68% |
| E. Localisation (Saudi context) | 3 of 4 | 95% |
| F. Security & compliance | 0 of 7 | Deferred |
| G. Operations & scale | 0 of 3 | Deferred |
| H. Procurement & source documents | 1 of 5 | 100% |
| **Overall (in scope)** | **30 of 45** | **85%** |
| Overall (all 45 rows) | 45 | 64% |

> Update the section figures whenever a row's % Done changes. In-scope overall = average of the rows not marked `Won't fix` or `Deferred`.

---

## A. Methodology & viewpoints

| ID | Finding | Evidence | Fix | Priority | Effort | % Done | Status |
|---|---|---|---|---|---|---:|---|
| A1 | The 10-stage NORA method (B4) is implemented: the stages, continuous governance and their deliverables | `backend/app/services/nora_program.py` (v1 catalogue) | None. Keep it for entities still on the 2024 method | — | — | 100% | Done |
| A2 | The updated 7-phase / 6-domain method (B3) is implemented: 44 deliverables, with phases 2 and 4 run per domain | `nora_program.py` (v2 catalogue); live `/nora-program` | Check the phase and deliverable names against B3 line by line. If DGA publishes the newer methodology guideline (reported as DGA-1-2-5-230, Mar 2026), reconcile with it | Medium | S | 90% | Verify |
| A3 | View Library has all 67 core viewpoints of B2 | live `/view-library` shows 67/67 | None | — | — | 100% | Done |
| A4 | The NEA Viewpoints Dashboard contradicts B2. Its text says "47", a tile says "92" and the library says 67. It shows "0 methodology phases", domain chips use raw keys (`beneficiaryExperience`), and the page stays on "Loading viewpoints…" | live `/reports/nea-viewpoints`; `frontend/src/i18n/locales/en/reports.json:1463,1851,1870` | **v2.49.0:** the old address now redirects to the View Library (`/view-library`, 67 core viewpoints); the broken page and its strings were removed | **High** | S | 100% | Done |
| A5 | DGA data collection templates (B6) can be imported per domain | live: "Import DGA templates" on Phase 2 deliverables | Import each of the six B6 templates into a test workspace and confirm every column lands on a field | Medium | S | 80% | Verify |

## B. Metamodel alignment with the June 2025 guideline (B1)

B1 defines **45 building blocks in 7 domains**: Strategic Alignment 7, Business 12, Beneficiary Experience 5, Data 3, Applications 4, Technology 11, Security 3. Each block is defined **once, in exactly one domain**, and fixed values are predefined lists.

| ID | Finding | Evidence | Fix | Priority | Effort | % Done | Status |
|---|---|---|---|---|---|---:|---|
| B-1 | All 45 B1 building blocks exist as card types, including the new **Activity (نشاط)** | `backend/app/services/seed.py` `TYPES`; NORA profile v16 | None | — | — | 100% | Done |
| B-2 | **Service sits in the wrong domain.** B1 puts Service (خدمة) in Business, and its Beneficiary Experience relationship table says "Beneficiary benefits from Service (Business)". The app files Government Service under Beneficiary Experience | `nora_profile.py` (`GovService` category); live layers overview | **v2.49.0:** NORA profile v17 moves Government Service to Business (once, only while it is still in Beneficiary Experience); fresh installs start there. Verify on the live instance after upgrade | **High** | M | 90% | Verify |
| B-3 | **Policy** has no attributes. B1 requires code, name, description, owner, type (internal / external-government), status (active / suspended / cancelled), effective date and document link | `seed.py` Policy has `fields_schema: []`; B1 §5.3.3.2.11 | **v2.49.0:** profile v17 adds policyCode, policyType, policyStatus, policyEffectiveDate, policyLink (EN + AR). The owner is the Responsible stakeholder role. Verify on the live instance | **High** | S | 90% | Verify |
| B-4 | **Beneficiary** type list differs. B1 lists internal, government entity, business sector and individuals. The app's subtypes are citizen / business / government, so **internal** is missing | `seed.py` Beneficiary subtypes; B1 §5.3.4.2.1 | **v2.50.0:** the NORA profile adds the `internal` subtype and renames the built-in ones to B1's words (Individuals, Business Sector, Government Entity) while they still carry the seed's labels. Verify after the reset | Medium | S | 90% | Verify |
| B-5 | **Data Vault** type list differs. B1 lists electronic database, digital archive and **paper archive**, plus a *structure* attribute. The app offers database / data lake / warehouse and has no fields | `seed.py` DataVault; B1 §5.3.6.2.2 | **v2.50.0:** Digital Archive and Paper Archive subtypes added, Database renamed Electronic Database (guarded), Data Lake and Data Warehouse kept as extensions; code and structure fields added. Verify after the reset | Medium | S | 90% | Verify |
| B-6 | The other blocks have few or no attributes compared with B1: Vision, Mission, Pillar, Model/Template, Application Module, Application Function, Phase, Position, Data Attribute, Security Service (at least) | `seed.py` field counts; B1 §5.3.x.2 tables | **v2.49.0–v2.51.0:** every B1 block compared (Appendix B-6). Added the missing attributes on the security, technology, data, business, strategy and journey types (codes, types, Position tasks and qualifications, Data Attribute fields, …); the template importer writes to the NORA types and reads every DGA sheet except the stakeholders one (no e-mails to match users). **Open:** a TRM code on the native technology types, and the attributes B1 wants as lists that are still text (B-9) | **High** | L | 95% | Verify |
| B-7 | Relationships have not been compared with B1's relationship table for each domain | B1 §5.3.x.3 (one table per domain); app has 206 relation types | **v2.50.0:** crosswalk done (Appendix B-7) — 126 of B1's 179 relation pairs had a relation type (70%); 48 relation types added, so 174 are covered (97%). Guarded by `test_nora_b1_relations.py`. KPI → KPI added (operational contributes to strategic). **Open:** 4 same-type links (Vision, Mission, Objective, Organizational Unit) | **High** | L | 95% | Open |
| B-8 | **"Defined once" is broken in the live data.** "Commission Enterprise" exists as both an Organizational Unit and an Organization. Hidden legacy types (`Organization`, `BeneficiaryPersona`) still hold cards and show under "Uncategorized" | live card relations panel; `NORA_HIDDEN_TYPE_KEYS` | **v2.49.0:** the CST kit and the `SEED_NORA` demo use Organizational Units and Personas (the demo's 6 organizations, the fill seeders' 5 personas; their relations moved to native types). The Org Chart, strategy-cascade owner and portfolio org filter read Organizational Units; the NORA presets were retargeted (existing untouched ones too). Guard: `tests/services/test_nora_seed_building_blocks.py`. **Left:** reset the live database (the NORA demo reseeds with Units/Personas); import the CSTD kit again only if wanted. The demo's IT Component cards stay until the native tech types carry TRM fields (see B-6) | **High** | M | 90% | Verify |
| B-9 | B1 asks for fixed values (currency, date/time format, priorities) as predefined lists | B1 §5.2 | The three B1 names are covered: currency is a setting (SAR, E2) and a list on projects, date format is a setting, and project and initiative priorities are lists. **Open:** B1 marks about 100 attributes as predefined lists; the ones the app keeps as text (e.g. data attribute type, server OS, journey step priority) are not yet audited | Low | M | 80% | Open |
| B-10 | Extra types beyond B1 (Channel, Data Exchange, Security Control) | `nora_profile.py` | B1 allows entity-specific blocks. Label them "extension" in the metamodel admin and docs so reviewers can tell them from B1 blocks | Low | S | 80% | Open |

## C. EA maturity model (B5)

| ID | Finding | Evidence | Fix | Priority | Effort | % Done | Status |
|---|---|---|---|---|---|---:|---|
| C1 | The app's seeded maturity dimensions are its own 10 "Qiyas-style" ones, **not DGA's 8 domains**. B5's domains: Strategic Alignment · Corporate Management Support · EA Framework & Deliverables · EA Governance & Management · EA Capability · Architecture Content · EA Role in Digital Transformation · Value Realization (each with its own criteria) | `backend/app/services/maturity.py:27`; B5 §4.5 Table 4 | **v2.49.0:** the 8 DGA domains are the built-in dimensions, with criteria as descriptions and evidence-based suggestions; the 10 legacy dimensions are switched off once (history kept). Verify on the live instance | **High** | M | 90% | Verify |
| C2 | Level labels and accreditation threshold. B5 uses levels 0–5: Initial, Under Development, Functioning, Managed, Optimized. **Level 3 or above earns DGA accreditation** | B5 Figure 8; `backend/app/models/maturity.py` (1–5, 0 = not assessed) | **v2.49.0:** DGA level names (EN + AR) and an accreditation reading (average level, reached at ≥ 3) on the Overall score tile. Have an Arabic speaker confirm the official Arabic level and domain names | Medium | S | 90% | Verify |
| C3 | The live maturity page shows **0** on the Dimensions tile. That tile counts the dimensions in the latest assessment, and there is none yet — so the catalogue itself may not be empty | live `/maturity` | **v2.49.0:** profile v17 seeds the DGA domains on upgrade. After deploying, open Manage dimensions to confirm the 8 domains, then run a first assessment | **High** | S | 80% | Verify |

## D. Live instance defects

| ID | Finding | Evidence | Fix | Priority | Effort | % Done | Status |
|---|---|---|---|---|---|---:|---|
| D1 | Viewpoint dashboard counts are wrong | live `/reports/nea-viewpoints` | Same as A4 (done in v2.49.0) | **High** | — | 100% | Done |
| D2 | Maturity page is empty | live `/maturity` | Same as C3 | **High** | — | 80% | Verify |
| D3 | Costs display in USD ("Service Fee $0") | live card; `settings.py` `DEFAULT_CURRENCY = "USD"` | **v2.49.0:** a NORA install with no currency chosen switches to SAR on upgrade. Verify on the live instance (or set it in Admin → Settings) | **High** | XS | 90% | Verify |
| D4 | Hidden types show under "Uncategorized" | live card relations panel | Same as B-8: reset the live database | **High** | — | 90% | Verify |
| D5 | The governance workflow isn't exercised in the demo data: every card is Draft, approvals are at 0%, and KPIs and initiatives have no targets, owners or status reports. Executive and NORA dashboards are almost empty | live Executive dashboard and `/nora-program` | **v2.52.0:** `seed_nora_governance` (last NORA seeder) turns governance mode on and runs the approval chain over the landscape: strategy and current core cards approved (per-step reviewers, approval events), 3 in review, 1 rejected; Phase 2 business scope approved and data collection in review. Ratified KPI targets with verified values, initiative status reports, signed ADRs and decided ARB reviews already come from `seed_demo_executive` (it runs for SEED_NORA too; the live site was probably seeded before it existed). Verify after the reset | Medium | M | 80% | Verify |
| D6 | After switching the UI to Arabic, the browser tab stopped responding to navigation, and a new tab kept redirecting off-domain | Chrome session, 15 Nov 2026 | Reproduce by hand (could be the browser extension rather than the app). If it reproduces, check the locale-switch reload and the auth redirect | Medium | S | 0% | Verify |
| D7 | Clicking an item in the Governance menu once failed to navigate | Chrome session | Reproduce by hand. If it reproduces, fix and add a test | Low | XS | 0% | Verify |
| D8 | Arabic RTL works, including translated card content | live card in Arabic | None | — | — | 100% | Done |

## E. Localisation (Saudi context)

| ID | Finding | Evidence | Fix | Priority | Effort | % Done | Status |
|---|---|---|---|---|---|---:|---|
| E1 | UI and card content are in Arabic and English, with RTL | live; `frontend/src/i18n/index.ts` | Keep `check_locales.py` clean on every change | — | — | 100% | Done |
| E2 | Currency defaults to USD | `settings.py:103` | Same as D3 (done in v2.49.0) | **High** | XS | 90% | Verify |
| E3 | No Hijri date display | no Hijri / Umm al-Qura code in frontend | Not needed: the entity does not use Hijri dates (owner decision, 15 Nov 2026) | Medium | M | 0% | Won't fix |
| E4 | Some NORA screens still show raw keys (e.g. viewpoint domain chips) | live `/reports/nea-viewpoints` | **v2.50.0:** the NEA viewpoints page is gone (folded into the View Library); the View Library's building-block chips showed raw type keys and now show translated type names (`blockLabel`). The page's own en/ar strings are inline, not i18n keys. Verify the NORA pages in Arabic after the reset | Medium | S | 95% | Verify |

## F. Security & compliance (NCA ECC, PDPL, NDMO)

| ID | Finding | Evidence | Fix | Priority | Effort | % Done | Status |
|---|---|---|---|---|---|---:|---|
| F1 | Local login has no MFA. NCA ECC requires MFA for privileged and remote access | no MFA/TOTP code in `backend/app/api/v1/auth.py` | Option 1: enforce SSO-only (Entra ID / ADFS over OIDC) with MFA at the identity provider, and disable local login. Option 2: add TOTP for local admins | **High** | M | 30% | Deferred |
| F2 | SSO supports Microsoft, Google, Okta and generic OIDC, but not SAML | `settings.py:2033` | ADFS 2016+ supports OIDC, so document an ADFS/OIDC setup. Add SAML only if a customer requires it | Low | M | 80% | Deferred |
| F3 | The EA repository is effectively a map of the entity's attack surface | — | Classify the instance at NDMO "Restricted" or higher. Restrict who can export. Document this in a deployment guide | **High** | S | 20% | Deferred |
| F4 | No security evidence pack for procurement: no penetration test report, SBOM or SDLC evidence | — | Commission a third-party pen test. Generate an SBOM (CycloneDX) per release. Write an SDLC/secure-coding summary | **High** | L | 0% | Deferred |
| F5 | GitHub Actions is disabled on the fork, so there are no automated test or mutation results | project memory; `.github/workflows/` | Re-enable CI (or a self-hosted runner) so every release has test evidence | **High** | M | 0% | Deferred |
| F6 | PDPL: user personal data handling and the retention policy aren't documented | — | Write a short data-protection statement: what PII is held, retention, and where data is hosted | Medium | S | 10% | Deferred |
| F7 | Audit log, field encryption, RBAC and per-card read scope are in place | `audit_log`, `encryption.py`, `CardReadScope` | Map these controls to NCA ECC clauses in the evidence pack | Medium | S | 70% | Deferred |

## G. Operations & scale

| ID | Finding | Evidence | Fix | Priority | Effort | % Done | Status |
|---|---|---|---|---|---|---:|---|
| G1 | Hosting must be on a CST-licensed cloud or a government data centre (DGA cloud-first policy, NCA CCC) | — | Write a reference deployment for a government cloud / on-prem (Helm or compose) with network diagram | **High** | M | 20% | Deferred |
| G2 | No documented backup, restore or disaster-recovery procedure, RPO or RTO | — | Write the backup/restore runbook (Postgres dumps, attachments), set RPO/RTO, and test one restore | **High** | M | 10% | Deferred |
| G3 | Backend runs as a single process with a 30-connection pool; capacity is unverified | `CLAUDE.md` (DB sessions rule) | Load-test with realistic concurrency (e.g. 100 users). Document sizing guidance | Medium | M | 30% | Deferred |

## H. Procurement & source documents

| ID | Finding | Evidence | Fix | Priority | Effort | % Done | Status |
|---|---|---|---|---|---|---:|---|
| H1 | The June 2025 meta model guideline (B1) isn't stored in the repo | file in `Downloads\Documents` | Copy it into `الحقيبة التوعوية - البنية المؤسسية الوطنية/الدليل الإسترشادي لبناء النموذج العام/` | Medium | XS | 0% | Deferred |
| H2 | B1, B2 and the Practice guideline carry "مسودة / Draft" in their filenames | filenames | Confirm with DGA (or the Raqmi platform) that these are the final issues, and record the confirmation here | Medium | S | 50% | Deferred |
| H3 | Licence is the Functional Source License 1.1 (converts to MIT later) | `LICENSE` | Owner decision (15 Nov 2026): FSL 1.1 permits use that does not compete commercially with the licensor, so an entity using it internally, not selling it, is covered; it converts to MIT after two years | **High** | S | 100% | Done |
| H4 | It's a fork of an open-source product: who supports it and who is accountable? | — | Define a support model (SLA, owner, upgrade path from upstream) for the Etimad procurement file | **High** | M | 0% | Deferred |
| H5 | Local-content (LCGPA) requirements may apply to the supplier | — | Check whether LCGPA local-content rules apply to the contract, and prepare the evidence | Medium | S | 0% | Deferred |

---

## Change log

| Date | Change |
|---|---|
| 15 Nov 2026 | First assessment: live walk-through, code review, and comparison with B1–B6 |
| 15 Nov 2026 | v2.49.0 (not yet deployed): A4/D1 done; B-2, B-3, C1, C2, C3/D2, D3/E2 implemented, awaiting a check on the live instance |
| 15 Nov 2026 | B-8/D4: CST sample re-typed to NORA building blocks; live re-import and the SEED_NORA demo remain |
| 15 Nov 2026 | B-8: org views read Organizational Units; SEED_NORA demo, fill seeders and presets use the NORA types; guard test added |
| 15 Nov 2026 | Owner decisions: no Hijri dates (E3 won't fix); F, G, H deferred; licence settled (H3); the live database will be reset instead of re-importing |
| 15 Nov 2026 | B-6: attribute review (appendix), missing fields added, lost fields landed, template importer moved to the NORA types |
| 15 Nov 2026 | B-6: Data Attribute fields; policy, model/template and data-attribute sheets imported |
| 16 Nov 2026 | A5: filled sample of the business and data templates in `examp/dga-templates-sample/` (not kept in the repository); both parse with no errors and every link resolves (import into a live install still to verify) |
| 16 Nov 2026 | v2.50.0 quick wins: B-4 internal beneficiary, B-5 archive data vaults, E4 View Library block names, line breaks kept on import; B-9 narrowed to the attribute audit |
| 16 Nov 2026 | B-7: relationship crosswalk against B1 (Appendix B-7); 48 relation types added, then KPI → KPI; 175 of 179 pairs covered |
| 16 Nov 2026 | v2.51.0 B-6: the remaining blocks compared with B1; codes, Initiative type and Position fields added; journey-improvement sheet imported onto Step |
| 16 Nov 2026 | v2.52.0 D5: NORA demo governance cycle (approvals, Phase 2 deliverable) |

## Appendix B-6 — building-block attributes vs B1 and the DGA templates

Reviewed 15 Nov 2026 against B1 (June 2025 Content Meta Model guideline) and the six data-collection templates (not kept in the repository). "Template sheet" names the sheet that collects the block. Status is after v2.49.0.

| Block (app type) | Template sheet | Status | Notes |
|---|---|---|---|
| Service (`GovService`) | دليل الخدمات | ✅ Match | 7 fields that never reached installs now land (beneficiary type, channels, maturity, fee model, SLA, monthly volume, shared services). Owning department and related KPIs are relations, not imported yet |
| Business Process (`BusinessProcess`) | دليل الإجراءات | ✅ Match | Owning department and related processes are relations, not imported yet |
| Model/Template (`ModelTemplate`) | دليل النماذج | ✅ Match | Code, type, link; the sheet is imported with its service and procedure links |
| Policy (`Policy`) | دليل السياسات | ✅ Match | Code, type, status, effective date, link, scope, clauses; the sheet is imported with its service and procedure links. Owning department and related capability are not linked |
| Stakeholders | دليل أصحاب المصلحة | ⚪ Not imported | No emails in the template, so no user can be matched (documented descope) |
| Application (`Application`) | سجل التطبيقات | ✅ Match | |
| Technical Integration Interface (`Interface`) | نقاط الربط التقني | ✅ Match | Integration point number added |
| Data Entity (`DataObject`) | دليل قاموس البيانات | ✅ Match | |
| Data Attribute (`DataAttribute`) | سمات البيانات / فهرس الأعمال | ✅ Match | 16 fields added (B1 type, quality rules and classification + both sheets); both sheets are imported and merged per attribute, linked to their data entity. CRUD owners and owner e-mails are not kept |
| Data Vault (`DataVault`) | — | ✅ Match | B1 types (electronic database, digital and paper archive) and the code and structure fields added in v2.50.0 (B-5) |
| Physical Host (`PhysicalHost`) | أجهزة المضيف المادي | ✅ Match | Hypervisor type and version added |
| Server (`Server`, subtype virtual) | دليل الخوادم الافتراضية | ✅ Match | Backup and DR cover added; the power-state column is not kept |
| Network Device (`NetworkDevice`) | دليل الأجهزة الشبكية | ✅ Match | |
| Storage (`Storage`) | دليل التخزين | ✅ Match | |
| Infrastructure Management Tool | أدوات التقنية التحتية | ✅ Match | |
| Infrastructure Service | خدمات التقنية التحتية | ✅ Match | Service code added |
| Security Hardware | أجهزة الأمن | ✅ Fields added | Code, firmware, contract status, type of operation, costs |
| Security Software | برمجيات الأمن | ✅ Fields added | Code, version, contract status, type of operation, costs |
| Security Service | خدمات الأمن | ✅ Fields added | Code, function, contract status, type of operation, costs |
| Beneficiary Journey | — | ✅ Match | Code and objective were already present (v4) |
| Journey improvement | التحسينات على رحلات المستفيدين | ✅ Imported | B1 puts gaps, improvement opportunities, expected impact and priority on the journey **Step**, so each row becomes a Step named after its opportunity, linked to its phase (named "<phase> — <journey>") and the phase to its journey; feasibility added to Step. The hidden `JourneyImprovement` type stays unused |
| Persona | — | ✅ Match | Code landed |
| Beneficiary | — | ✅ Match | B1 type list (internal, government entity, business sector, individuals) since v2.50.0 (B-4) |
| Pillar | — | ✅ Match | Code and order landed |
| Vision, Mission, Pillar, Objective, Initiative, Project, KPI | — | ✅ Match | Compared with B1 §5.3.1.2 (16 Nov 2026). Vision, Mission and Pillar matched; v2.51.0 adds the code on Objective, Initiative, Project and KPI and the Initiative type (strategic / technical / operational). KPI unit and Initiative owner are free text where B1 has a list or a relation (B-9; owner is now also the *owned by* relation) |
| Capability, Org Unit, Service Provider, Activity, Product, Position, Role | — | ✅ Match | Compared with B1 §5.3.2.2. Capability, Organizational Unit (B1 *tasks* sit in the *mandates* field), Service Provider and Role matched; v2.51.0 adds the code on Activity and Product and the Position's tasks and qualifications (it had no fields). Service provider field of activity and location are text where B1 has lists (B-9) |
| Application Module, Application Function | — | ✅ Match | B1 §5.3.5.2 gives them only a name and a description |
| Data Center, Network Link, Containerization Engine, License, Peripheral Device | — | ✅ Match | Compared with B1 §5.3.6.2. Every attribute was present except the code on Datacenter, Network Circuit, License and Peripheral Device, added in v2.51.0. Datacenter type (on premises / co-located / cloud) is the subtype; manufacturer, location and licence type are text where B1 has lists (B-9) |

Guard: `test_every_template_field_exists_on_its_target_type` fails when a template column writes a field its NORA type does not have.

## Appendix B-7 — relationships vs B1

Compared 16 Nov 2026 against the seven relationship tables of B1 (§5.3.x.3, pages 16–89). The tables were read automatically from the PDF: each row's two building blocks were matched to NORA types, and a pair counts as covered when the app has a relation type between the two types in either direction (B1 lists most relations from both ends; the app keeps one type per pair and names the other end with its reverse label). The Technology and Security tables repeat each other's pairs, so the total counts each pair once. Two Data rows (1 and 11) could not be read from the PDF and are not counted; rows where a wrapped description line looked like a block name were dropped.

| B1 domain | Pairs | Covered before | Covered after v2.50.0 | Still open |
|---|---|---|---|---|
| Strategic alignment | 21 | 15 | 18 | 3 same-type |
| Business | 39 | 36 | 38 | 1 same-type |
| Beneficiary experience | 7 | 7 | 7 | — |
| Data | 13 | 13 | 13 | — |
| Applications | 22 | 17 | 22 | — |
| Technology | 87 | 55 | 87 | — |
| Security | 54 | 12 | 54 | — |
| **All (distinct pairs)** | **179** | **126 (70%)** | **175 (98%)** | **4** |

### Added in v2.50.0 (48 relation types)

| Group | Count | Pairs | Verb |
|---|---|---|---|
| Secured by | 30 | Physical Host, Network Device, Network Circuit, Storage, Containerization Engine, Infrastructure Management Tool, Infrastructure Service, Peripheral Device, Application Module and Application Function × Security Hardware / Software / Service | is secured through |
| Provided by | 5 | Datacenter, Network Circuit, Security Hardware, Security Software, Security Service → Service Provider | is provided by |
| Owned by | 5 | Objective, Initiative, Security Hardware, Security Software, Security Service → Organizational Unit | is owned by |
| Hosted in | 3 | Datacenter → Security Hardware / Software / Service | hosts |
| Licences | 3 | Security Hardware / Software / Service → License | uses |
| Supports | 2 | Infrastructure Management Tool → Application, Interface | supports (new verb) |

The base metamodel already linked Datacenter and Security Service to the generic Provider type, and Objective and Initiative to the generic Organization type. NORA hides both, so those links were invisible; the new types use Service Provider and Organizational Unit. The relation types are part of the seed, so an existing install gets them on its next start.

### Same-type links

**KPI → KPI** is added in v2.50.0 through the NORA profile (`relKPIToKPI`: an operational KPI *contributes to* a strategic KPI, which *is supported by* it), for B1's rule that every strategic KPI links to one or more operational KPIs.

**Still open (4):** Vision contributes to Vision, Mission contributes to Mission, Objective contributes to Objective, and Organizational Unit interacts with Organizational Unit. Objective and Organizational Unit have a parent / child hierarchy, which covers containment but not "contributes to" / "interacts with".

Guard: `tests/services/test_nora_b1_relations.py` lists the 174 B1 pairs between different types and fails when one has no relation type.
