# Next to do

## 0. Handover — assessment corrections (v2.78.0), 2026-12-19

State: the code fixes are on `main` (PR #29, squash-merged). Follow-up PR #30 on
`fix/assessment-corrections` adds only the reports, evidence and this handover. Not yet redeployed. Details: `TurboEA-Assessment-Correction-Results.md` (plan:
`TurboEA-Assessment-Correction-Plan.md`; assessment: `TurboEA-End-to-End-Assessment.md`,
`TurboEA-Assessment-Findings.md`, `TurboEA-Assessment-Summary.md`; raw evidence:
`TurboEA-Assessment-Evidence/` and its `.zip`; browser evidence for the fixes:
`TurboEA-Assessment-Correction-Evidence/`; metamodel snapshot: `Metamodel-Export/`).
These files were removed for release 2.84.1; they are in the Git history at `a3ba99b9c`.

To pick up on another PC:

1. `git fetch && git switch fix/assessment-corrections && git pull`
2. Check PR #29's mutation jobs and note any surviving mutants (mutation is CI-only, never local).
3. Run `mkdocs build --strict` once where MkDocs is installed (never run for these changes).
4. Merge PR #30 (docs/evidence only) with the owner's go-ahead; redeploy the `:main` images via Coolify.

Open decisions / known gaps:

- [ ] F04: a link pinned to a published revision shows the target entity's **draft** name
      (`_shape_links` in `backend/app/services/data_model/conceptual.py`). Backend change, needs a decision.
- [ ] F06: Arabic review dialog keeps the "WARNING · CODE" line in English (existing behaviour, all findings).
- [ ] F01, F02, F09, F10: configuration / content / process items, no code — see the correction plan.
- [ ] Full backend and frontend suites not run; only change-scoped tests (160 backend, 235 frontend passed).

---

Updated 2026-12-04, after v2.57.0 (audit fixes FR-01 to FR-05 and executive ROI, Batch 4.4).

Sources: `docs/audits/final-readiness/09-MINIMUM-REMEDIATION-PLAN.md`,
`docs/executive-dashboard-implementation/PROGRESS_REPORT.md`, `DECISION_LOG.md`.

## 1. Fix the tests the new approval rules break

The self-approval checks (FR-03) refuse what some existing tests do: create a record and approve it
as the same user. Have a second user approve in each.

- [ ] `backend/tests/api/test_arb.py::test_create_get_decide`
- [ ] Exception approval tests in `backend/tests/api/test_tech_standards.py` (approval flow, expired exception)
- [ ] Check `test_governance_transitions_api.py`, `test_decision_actions_api.py`, `test_nora_program.py`, `test_risk_governance_api.py`, `test_disclosure_regression.py`

These need a database: run them only with the owner's go-ahead (no Docker).

## 2. Demo seeding on Windows

- [x] The NORA seeders print `✓`; on a Windows console that is not UTF-8 the print raised and the
      seeder logged itself as **FAILED**. Fixed in v2.70.1: the glyphs are gone and
      `configure_logging` makes stdout/stderr escape what the console cannot encode.

## 3. Pilot gates (operations, not code) — report 09

- [ ] Gate 1: native staging service (supervised backend, PostgreSQL, built SPA, DrawIO, HTTPS); reset and demo flags off
- [ ] Gate 2: identities and least privilege (close self-registration, roles, governance mode / SoD where needed)
- [ ] Gate 3: internal isolation (deny unapproved egress; AI web search stays off)
- [ ] Gate 4: recovery (scheduled PostgreSQL backups, one restore rehearsal; workspace ZIP is not the recovery plan)
- [ ] Gate 5: small functional and Arabic acceptance with two EA staff

## 4. Turn ROI on for real data

- [ ] Create a tag named `roiScope` and put it on every initiative to measure
- [ ] Switch the instance currency to SAR in Admin → Settings (D-05 attestation given)
- [ ] Optional: tag a few demo initiatives in `seed_demo_executive` so a demo shows ROI

## 5. Automated tests still owed

- [ ] Benefits register (Batches 4.1–4.3) — written none, on the owner's instruction of 2026-10-27
- [ ] ROI (`services/executive/roi.py`, `ExecutiveRoiSection`)
- [ ] FR-01 to FR-05 regressions; run the Phase 3 tests that were written but never executed
- [ ] FR-05 two-instance round-trip: successor link and approval steps survive import; re-import is a no-op

## 6. Later

- [ ] D-16 (IMP-03) — still deferred
- [ ] FR-06 wording (plateau views are projections), FR-08 (department isolation — only if the authority requires it), FR-09 (production operations)
- [ ] Optional: backport upstream `f1b951c8` (#1324, MCP host allowlist) if MCP runs behind a proxy
- [ ] Next upstream fetch — fetch only; merge only with an explicit go-ahead
- [ ] Confirm whether GitHub Actions now runs on the fork (recent commits fix "main's red CI")

---

## 7. UX/UI improvement release (recorded 2026-12-30)

Sources: the product owner's review and the independent UX/UI review of v2.92.0.

**Status: in progress.** The owner accepted this list on 2026-12-30 and approved it in four phases the same day. Each phase has its own pull request and starts only after the owner approves the one before.

| Phase | Items | State |
|---|---|---|
| 1 | QA-01, UX-02 | Verified 2026-12-30; corrections in 2.92.1, accepted and merged (PR 50) |
| 1b | CI baseline: repair the automated tests that already failed before Phase 1 | Accepted and merged in 2.92.2 (PR 51) |
| 2 | UX-01, UX-07, INF-01 | Conditionally accepted 2026-12-30; merged in 2.93.0 (PR 52), all checks of that PR passed. One defect found afterwards, corrected in 2.94.0. Open: see *Outstanding verification* |
| 3 | UX-03, UX-06 and the Phase 2 defect | Implemented in 2.94.0 and manually verified (PR 55, open); CI verification pending |
| 4 | UX-04, UX-05 | UX-04 implemented in 2.95.0 and manually verified; CI verification pending. Its pull request is based on the branch of PR 55 (Phase 3), which was still open: merge PR 55 first. UX-05: implemented in 2.96.0 in a pull request of its own, based on the branch of PR 56. **Merge order: PR 55, PR 56, then UX-05** |

Out of scope: metamodel configuration, database records and infrastructure scoring.
Consolidating the metamodel profiles is Phase 5, a separate initiative: see section 8.

**CI baseline before Phase 2.** Every job that ran passed, on the last commit of PR 51 (`746abdc03`, run 52740894910) and on main after the merge (`5f79d0636`, run 52742223428). Not run, because nothing they cover had changed: Docs Build, Helm, Terraform, MCP and Devcontainer. Before PR 51, 354 tests failed (172 backend, 182 frontend).

*Seen in code* notes come from reading v2.92.0. Nothing was run to confirm them.

| No. | Finding | Priority | State |
|---|---|---|---|
| UX-01 | Consistent Saudi Riyal formatting | P1 | Implemented in 2.93.0, the two maps in 2.94.0; manually verified in Chromium, other browsers pending |
| UX-02 | Reference model mapping experience | P1 | Verified; guidance implemented in 2.92.1 |
| UX-03 | Meaningful empty states | P2 | Implemented in 2.94.0; manually verified; CI verification pending |
| UX-04 | Reduce empty field clutter | P2 | Implemented in 2.95.0; manually verified; CI verification pending |
| UX-05 | Assessment terminology | P2 | Implemented in 2.96.0; manually verified; CI verification pending |
| UX-06 | Relation heading spacing | P2 | Implemented in 2.94.0; manually verified; CI verification pending |
| UX-07 | Accessible financial indicator labels | P2 | Implemented in 2.93.0; a check with a real screen reader is pending |
| QA-01 | Outstanding release verification | – | Verified 2026-12-30; two defects corrected in 2.92.1, image reproducibility open |

### UX-01 — Consistent Saudi Riyal formatting (P1)

**Finding.** Amounts read `2 MSAR` or `830 kSAR`: no space before the currency, mixed `k` / `K`, and text instead of the Riyal symbol.

**Seen in code.** Money is formatted in at least six places, each with its own rules:

| Where | Today |
|---|---|
| `features/ppm/ppmPortfolioFormat.ts` (`costPair`, `compactAmount`) | Source of `MSAR` / `kSAR`: joins the magnitude to the raw currency code and never uses the symbol |
| `hooks/useCurrency.ts` (`fmtShort`) | Symbol first, no space, `k` and `M`, no `B`, not locale-aware |
| `features/dashboard/executive/executiveFormat.ts` | Locale-aware, right-to-left safe, uses the symbol |
| `features/benefits/benefitFormat.ts` | Exact amount, never uses the symbol |
| `features/turbolens/utils.ts` (`formatCost`) | No currency at all |
| `features/govorg-reports/ExecutiveValueReport.tsx` | Number and code joined by hand |

`lib/currency.ts` already holds the symbol (U+20C1) and falls back to `SAR` when the font cannot draw it.

**Implemented in 2.93.0.** `lib/money.ts` is the only place that turns an amount into text; `MoneyText` shows it. The table above describes 2.92.0. Found while checking exports, and corrected: in Arabic, the Excel export read name columns as numbers (*Microsoft 365* became 365) and wrote amounts as text. The fault was older than Phase 2.

**Decisions of the owner (2026-12-30)**

| No. | Subject | Decision |
|---|---|---|
| 1 | Riyal symbol | The official symbol (U+20C1), following the Saudi Central Bank document *Saudi Riyal Symbol Guidelines*, pages 16 and 17. It stands to the left of the amount in Arabic and English, with a space between them, and to the left of the minus sign. Its proportions are kept and its height matches the text |
| 2 | Magnitudes | English `K`, `M`, `B`; Arabic ألف, مليون, مليار. Locale-aware numbers that respect the application's numeral preferences. Compact amounts have up to two decimals and no unnecessary trailing zeros. The exact amount stays available in a tooltip or detail view |
| 3 | Other currencies | The same formatter for every currency, each with its own official or locale-specific position and spacing. The Riyal rules are never applied to another currency |

These replace the examples in the original finding, which put the symbol after the amount.

Correct in English: `⃁ 2 M` · `⃁ 1.2 M` · `⃁ 830 K` · `⃁ -830 K` · `⃁ 2,000,000`

**What the guideline shows for Arabic** (page 16). The symbol is at the far left, but the rest reads from right to left:

| Amount | On screen, from left to right | Marked wrong in the guideline |
|---|---|---|
| 123 million | symbol, مليون, 123 | The symbol between the number and the word |
| Minus 123 | symbol, 123, minus sign | The minus sign to the left of the symbol |

So the Arabic form is not the English string with the letter replaced by a word. The guideline also asks for enough contrast with the background and, inside a shape, clear space of one third of the symbol's height.

**Recommended solution**

- One shared formatter with three forms: compact, exact, and machine-readable. Every place above uses it.
- Keep the existing fallback: where the symbol cannot be drawn, `SAR` takes its place with the same position and space, for example `SAR 2 M`.
- Ship a font that carries the symbol with the application. Today `index.html` loads its fonts from Google Fonts, so nothing guarantees the symbol offline. Coordinate with INF-01 (section 8).
- Keep one shared scale for the two figures of a budget bar (`costPair`).
- *Seen in code:* the application has no numeral setting today; only the date placeholder fixes Western digits. Until one exists, the numerals follow the locale. Adding a setting is not part of UX-01.

**Acceptance criteria**

Format

- [x] No screen or printed report joins a magnitude to a currency (`MSAR`, `kSAR`)
- [x] The five English examples read exactly as above; the Arabic order matches page 16
- [x] Thousands, millions, billions and negative amounts each have a test in English and Arabic
- [x] Correct in right-to-left and left-to-right pages, also inside a sentence of the other direction
- [x] Up to two decimals and no unnecessary zeros: `⃁ 2 M`, not `⃁ 2.00 M`
- [x] Rounding near a magnitude boundary does not mislead: 999,999 never reads `⃁ 1,000 K`. The expected results around each boundary are a table in the tests
- [x] Other currencies keep their own position and spacing; at least USD, EUR and one more are tested

Meaning

- [x] Zero and missing are different: zero shows as an amount, missing as not recorded
- [x] Negative values and the sign of a variance are kept
- [x] Every shortened amount offers the exact amount in a tooltip or detail view, by keyboard too. *Correction:* this was ticked for 2.93.0 but was not true on the capability map and the process map, where only a click opened the exact amount. Corrected in 2.94.0
- [x] Accessibility labels hold the full monetary value, not the shortened one
- [x] Calculations and stored amounts do not change
- [x] Costs hidden by permission stay hidden, also in tooltips, accessibility labels and exports

Rendering and exports

- [x] The symbol is drawn without an internet connection or an external font service
- [ ] *(Chromium done; Firefox, Safari and Edge pending)* Checked in the supported browsers, PDF or print, Excel and image exports, in the light and dark theme; where it cannot be drawn, `SAR` with a space and never an empty box
- [x] The symbol is not stretched, mirrored or smaller than the text beside it
- [x] Machine-readable exports keep plain numbers and the code `SAR`

Coverage

- [x] Reviewed: dashboards, project management, initiative reports, application costs, charts, tables, tooltips, printed reports
- [x] A guard test fails when a component formats money on its own

### UX-02 — Reference model mapping experience (P1, verify first)

**Finding.** Codes were typed by hand. This was seen while no reference model was published.

**Seen in code.** 2.92.0 already has most of this: with a published model the code field searches by code and name and shows the name (`RmCodeFieldEditor`), and mapped elements link to the model (`ReferenceModelSection.tsx`). Without one, the field is a plain text box with no explanation (`RmCodeFieldEditor`), and for a card without mappings the *no published model* text shows only to people who may manage models, and not where the code field is. Related: L-17 and L-46 in the [issues register](dev/govorg-metamodel/ISSUES-REGISTER.md).

**Recommended solution.** Publish a model in a test workspace and check the criteria. Build only what fails. The likely remainder is the guidance when no model is published.

**Acceptance criteria**

- [x] With a published model: an element is found by name and by code, in English and Arabic
- [x] The name shows beside the code when viewing, editing and choosing
- [x] A mapped element opens in its reference model
- [x] Without a published model: the card says so, and says who can publish one
- [x] A code that is not in the published model is kept and marked
- [x] Publishing, `reference_models.manage` and `reference_models.map` work as before
- [x] The result is recorded here before any code changes

**Result (2026-12-30).** Checked on isolated GovOrg and NORA workspaces, as administrator, member and viewer.

- *Existing functionality, passed on 2.92.0:* search by name and code, names beside codes, already mapped elements left out, the link to the element, unknown codes kept and marked, draft mappings counted as unpublished, and permissions (a viewer may not map; a member may map, not publish).
- *Confirmed gap:* without a published model, NORA cards showed nothing to anyone and GovOrg cards only to people who manage models. An administrator read *Not mapped*.
- *Implemented in 2.92.1:* every reader is told that no model is published and who can publish one. Checked in English and Arabic, light and dark. Permissions and publishing are unchanged.

### UX-03 — Meaningful empty states (P2)

**Finding.** "3 empty fields" reads like a defect, also when the information is optional.

**Seen in code.** `attributes.emptySection` in `cards.json`, shown by `AttributeSection.tsx`.

**Recommended solution.** Say what the section is for and offer to add it, for example *No assessment recorded yet*. Keep the warning style for required fields only.

**Acceptance criteria**

- [x] No message counts empty optional fields
- [x] An empty optional section is neutral: no warning colour or icon
- [x] Missing required fields are still named clearly
- [x] People who may edit get an action; others get the text only
- [x] English and Arabic. *(The text was read from the page; a real screen reader is pending)*

**Implemented in 2.94.0.** The line says that nothing is recorded under the section, names the missing required fields, and gives an editor up to three examples. The empty states of the description, relations, tags, risks and compliance follow the same rule. The completeness score and the warning above the card are unchanged. Which fields and sections are shown is unchanged too: that is UX-04.

### UX-04 — Reduce empty field clutter (P2)

**Finding.** Optional empty fields lengthen the card while reading it.

**Seen in code.** A section with nothing filled in is already one line. The question is about partly filled sections.

**Recommended solution.** Compare two options on real cards: today's view, and populated plus required fields with a *Show empty fields* control. Decide with the owner. Combine with the user trial still open in the [card plan](CARD-UX-INFORMATION-ARCHITECTURE-PLAN.md) (criterion A11).

**Acceptance criteria**

- [x] The decision and its reason are recorded, with the scrolling compared on at least three card types
- [x] Populated and required fields always show, and the number of hidden fields is stated without sounding like a defect
- [x] Hidden fields open with one action, by keyboard too
- [x] Editing still offers every field
- [x] Completeness scores do not change

**Decision of the owner (2026-12-30): Option C.** Populated and required fields always show, empty optional ones fold away behind *Show optional fields (n)*. An explicit *No* and a 0 are values. No user preference, no metamodel setting, no migration.

**Implemented in 2.95.0.** One rule (`features/cards/fieldVisibility.ts`) and one control, used by the field sections and by the fields under Description. A section with nothing recorded and nothing required keeps its line from UX-03. A section with a required field shows that field, so the line that named missing required fields is gone. A cost the reader may not see keeps its lock and is never counted. A reader who follows a completeness link sees the folded field; an editor gets the form, as before.

Page height at 1440 pixels, every section open, sample cards with some fields filled:

| Card type | GovOrg before | GovOrg after | NORA before | NORA after |
|---|---|---|---|---|
| Application | 2051 | 1807 | 2045 | 1889 |
| Business Capability | 1395 | 1395 | 1327 | 1343 |
| Business Process | 1391 | 1359 | 1481 | 1421 |
| Technology Product / Server | 1545 | 1473 | 1550 | 1395 |
| Data Object | 1309 | 1305 | 1550 | 1419 |
| Project | 1114 | 1142 | 1159 | 1123 |

The gain is up to 12% and depends on how much is empty. Two cards grew by 16 and 28 pixels: the control takes a line of its own, and a missing required field now has a row.

### UX-05 — Assessment terminology (P2, evaluate first)

**Finding.** *Assessment* does not say what is assessed.

**Seen in code.** GovOrg uses *Assessment* on three building blocks (one each in application, business and technology), NORA on Application; NORA already has *Capability Assessment*. Section names are part of the metamodel, so a rename needs a new metamodel version that existing workspaces review and apply. The current names were approved for 2.92.0 (GD-52).

**Recommended solution.** List each *Assessment* section with its fields and propose a name, or keep it with a reason. The owner decides on the list.

**Acceptance criteria**

- [x] One list for both profiles: card type, fields, current name, proposed name in English and Arabic ([proposal](dev/card-ux/UX-05-section-names-proposal.md): 13 renames, 1 regrouping, 9 of the 14 recommended)
- [x] The owner's decision is recorded: GD-53 in the decision register for GovOrg, the proposal document for both profiles. Rows 1, 2, 3, 4, 6, 8, 9, 11 and 14 are approved, 5, 7, 10, 12 and 13 deferred
- [x] No new section or tab, and no field moves only because of a name. *One approved exception: recovery targets of the NORA application in a section of their own*
- [x] Field keys, values, scores and relationships are unchanged. The Excel workbook was not exported again; it finds its columns by key

**Implemented in 2.96.0; CI verification pending.** GovOrg metamodel 1.9.0 and the NORA update *Clearer section names*. An administrator previews and applies either one; a new GovOrg installation starts with 1.9.0. There is no new installation of NORA. Display settings and local fields follow a renamed section (`services/section_layout.py`, `continues`). NORA sections with a name of their own are kept and listed.

Deferred:

- [ ] Rows 5, 7, 10, 12 and 13 of the proposal
- [x] *(Corrected in 2.96.1)* GovOrg: the column count and *Hidden from filters* of an approved section are not stored, because saving a type restores the section from the definition. Confirmed in a test workspace while building UX-05; the cause is older

### UX-06 — Relation heading spacing (P2)

**Finding.** `supportsBusiness Capability`, `is affected byInitiative`, `CRUDData Object`.

**Seen in code.** `RelationsSection.tsx` (group heading) separates the verb and the card type with a margin only. There is no space character, so the words join when the text is copied, searched or read aloud. `CardPreviewPanel.tsx` builds its label with a space.

**Recommended solution.** Put a real space between the two parts, and isolate each part (`bdi`) for mixed directions. Check other headings that rely on a margin.

**Acceptance criteria**

- [x] The text itself reads `supports Business Capability`, `is affected by Initiative`, `CRUD Data Object`; a test checks the text, not the layout
- [x] Both directions of a relation are correct
- [x] Correct in Arabic, and with an English name inside an Arabic heading
- [x] The visible gap is not doubled

**Implemented in 2.94.0.** One shared component, `RelationPhrase`, draws the verb and the card type with a real space. The relations of a card, the relation dialog of the inventory and the card type settings use it. The phrase is isolated as a whole and takes the direction of the page; isolating each word was not needed. Relation types, keys, cardinalities and stored data are unchanged.

### UX-07 — Accessible financial indicator labels (P2)

**Finding.** A screen reader gets `Total Budget: [object Object]`.

**Seen in code.** `MetricCard.tsx` builds the label from `value`, but `value` may be an element. `PpmProjectReport.tsx` passes one (`DerivedValue`) for five figures: Total Budget, Total Actual, Variance, CapEx and OpEx. `MetricCard` is used in more than 20 files.

**Implemented in 2.93.0**, as recommended below. A dash or an empty value is announced as *Not available*, and the five project figures as *Not recorded*.

**Recommended solution.** `MetricCard` requires a text label when `value` is not text or a number, enforced by its type. The five figures pass their full amount. Best done together with UX-01.

**Acceptance criteria**

- [x] The accessibility label holds the name of the figure and the full monetary value, not the shortened one (UX-01)
- [x] A missing amount is announced as not recorded, not as a dash
- [x] The note of a calculated figure can still be reached
- [x] Every use of `MetricCard` and the other financial indicators are checked; none contains `[object Object]`
- [x] A test covers a figure passed as an element

### QA-01 — Outstanding release verification

Verified on 2026-12-30 against 2.92.0, on empty or copied databases. No operational data was used or changed.

| Item | Result | Evidence |
|---|---|---|
| [x] Fresh GovOrg installation | Verified (native) | An empty database started with GovOrg 1.8.0, 55 card types, one administrator, no cards and no errors. The container installation runs in CI (*Docker install check*) |
| [x] Published reference model integration | Verified; gap corrected | See UX-02 |
| [x] Saving new and edited cards | Verified, no defect | Every field created, edited and reloaded for 55 of 55 GovOrg and 47 of 48 NORA types. The 48th, a KPI card, was refused by the rule of one active card per metric. Neither profile has conditional fields |
| [x] Completeness of Boolean *false* and numeric zero | Verified, no defect | 123 fields stored exactly. Weighted ones count in the score, and the section message uses the same rule. GovOrg has no Boolean fields |
| [x] NORA evidence workbook under GovOrg | **Two defects**, corrected in 2.92.1 | *Approval History* was empty although cards had been approved: it looked for an event the application never records. Programme progress counted the ten practice items and the other methodology, unlike the page. Both affected NORA too |
| [ ] Reproducible release build | Partly | Two frontend builds from a clean checkout were identical in all 1,098 files. Backend images are not reproducible, see below |

**Open, for the owner to decide**

- [ ] **Backend dependency and base image reproducibility** (deferred, a separate infrastructure item; not part of any phase above). Python packages have version ranges but no lock file, and base images use moving tags, so the same commit can build a different image later. `scripts/lock-deps.sh` exists; its output is not in the repository.
- [ ] **Release tagging and version traceability** (deferred, a separate infrastructure item). The latest tag of this fork is v2.84.1, so 2.92.0 can only be named by its commit.

### Outstanding verification of Phases 2 to 4

None of these blocks the next phase.

| Item | State |
|---|---|
| Firefox, Safari and Edge | Pending. An attempt with Firefox on 2026-12-30 did not start: the installed test browser does not match the test tool |
| A real screen reader | Pending. Labels were read from the page only |
| Guidance where a feature needs the internet (INF-01) | Pending; not reviewed feature by feature |
| CI on main after PR 52 (`7063aa5be`, run 52797262877) | Pending; still queued when this was written |
| CI of the Phase 3, Phase 4 and UX-05 pull requests | Pending. The new tests were written but not run on a developer machine. GitHub Actions had queue problems on 2026-12-30 |

### Mutation results of Phase 2 (PR 52)

| Suite | Killed | Score | Rule |
|---|---|---|---|
| Frontend | 360 of 510 | 70.6% | Passed; the floor is 60% |
| Backend | 5 of 9 | 55.6% | The floor does not apply below 10 mutants |

**Backend, 4 survivors**, all in `core/api_docs.py` line 22: they change or remove the internal name of the mounted folder of the API documentation. Nothing looks that name up. Accepted.

**Frontend, 150 survivors**, by cause:

| Cause | Where | Judgement |
|---|---|---|
| Constants read once when a file loads | `money.ts` (words, marks), `MetricCard` (list of dashes), `currency.ts`, `metricValueAttr.ts` | The tool switches the mutant on after the file has loaded, so no test can see it. The tests do check the resulting text. Accepted |
| Fallbacks that cannot differ | `?.`, `\|\| "en"`, translation namespaces, the cache of number formats, the lists a hook watches | Tests always run with a language, a currency and data. Accepted |
| Styles | `MoneyText`, `MetricCard` | Layout is checked by eye. Accepted |
| Lines no test in the run reached | `BenefitDrawer`, `BenefitsRegisterPage`, `ExecutiveStrategyMap`, `AssessmentBoard`, `ExecutiveOverview`, `ExecutiveBenefits`, `ExecutiveRoiSection`, `ApplicationSummaryReport`, `ExperienceHeatmap`, `JourneyMap` | **A real gap.** Mostly one line per screen that passes an amount to the shared formatter, which is itself tested |
| Conditions a test runs but does not check | Cost columns of `InventoryPage`, savings and budget in `ExecutiveDetailsPage`, notes in `PpmProjectReport`, `AssessmentList`, `TurboLensVendors`, single conditions in `money.ts` and `reportExport.ts` | **A real gap**, small |

- [ ] Close the two gaps above, starting with the hidden-cost branches of `AssessmentBoard`, `AssessmentList` and `ExecutiveStrategyMap` (deferred; Phase 3 did not change these screens)

### Suggested order

1. QA-01 and the check of UX-02, because they decide what must be built.
2. UX-01 with UX-07, since both change the same figures.
3. UX-06 and UX-03.
4. UX-04 and UX-05, after the owner's decision.

---

## 8. INF-01 — Offline frontend assets (recorded 2026-12-30)

**Status: implemented in 2.93.0**, together with UX-01, which needs the same font. Checked with every other host blocked and the security policy of the `Dockerfile` in force.

| Asset | Decision |
|---|---|
| Inter, Material Symbols, Saudi Riyal sign | Shipped with the application. The icon font is 1.07 MB; the one Google served was about 4 MB |
| Cairo | Already shipped, unchanged |
| Swagger UI of `/api/docs` and of the manual | Shipped once, in `backend/app/static/swagger-ui`; jsDelivr is no longer used |
| Fonts of the manual | The reader's own system fonts |
| DrawIO | Already shipped in the frontend image, unchanged |
| Google Fonts and jsDelivr in the content security policy | Removed, in the `Dockerfile` and in both native nginx templates |
| Pictures from other hosts (`img-src https:`) | Kept: administrators can use a logo or a picture by address |
| AI providers, sign-in, mail, extension store, end-of-life data | Kept: chosen by the administrator, and they need the internet by nature |

**Goal.** Turbo EA renders correctly without internet access.

**Before 2.93.0:**

| Asset | Today |
|---|---|
| Inter (text) | Google Fonts, `frontend/index.html` |
| Material Symbols Outlined (icons) | Google Fonts, `frontend/index.html`. Icons are drawn by this font, so without it their names may appear as text |
| Cairo (Arabic text) | Already shipped with the application (`@fontsource/cairo`) |
| Swagger UI in the user manual (`docs/admin/api.md`) | jsDelivr |
| Content security policy in the `Dockerfile` | Allows Google Fonts and, for some pages, jsDelivr |

**Recommended solution**

- List every asset the browser loads from another host: fonts, icons, styles, scripts and pictures. Include DrawIO, the API documentation, published portals and exports.
- Ship the required ones with the application. Check each licence first and add it to `THIRD-PARTY-NOTICES.md`.
- Afterwards remove the hosts that are no longer needed from the content security policy.
- Cover the native installation without Docker as well.

**Acceptance criteria**

- [x] The list of external assets is complete, each with a decision: ship, remove, or keep as optional with a reason
- [x] With the internet blocked, no page of the application requests another host for a font, icon, style or script
- [x] Icons, Arabic and English text render correctly offline, in the light and dark theme
- [x] The Saudi Riyal symbol renders offline (shared with UX-01, which needs the same font)
- [x] Printed reports and image exports use the shipped fonts
- [x] Licences are met and recorded
- [ ] *(Not reviewed feature by feature)* Features that need the internet by nature say so instead of failing silently
- [x] *(Size measured: the icon font fell from about 4 MB to 1.07 MB. The time of the first load was not measured)* The effect on download size and first load is measured

---

## 8. Phase 5: one government metamodel (recorded 2026-12-30)

**Status: decided on 2026-12-30. Stage 5.1 is accepted, stage 5.2 is built and waits for approval; no later stage starts before that.** [Plan, decisions and analysis](dev/metamodel-consolidation/ASSESSMENT-AND-PLAN.md).

Direction: a fresh installation with one government metamodel, GovOrg as the foundation. **No legacy NORA or TOGAF data is migrated**, and no migration check, converter or conversion is built. Existing databases stay until the owner authorizes their removal.

- [ ] Merge PR 55, PR 56 and PR 57, in this order, then the pull requests of stages 5.1 (PR 58) and 5.2
- [x] Decisions D-1 to D-11
- [x] Stage 5.1 (2.96.1): GovOrg criticality in *Resilience*, *Change Impact* and risk proposals; AI building blocks in the compliance scan; column count and *Hidden from filters* are kept
- [x] Stage 5.2 (2.97.0, GovOrg 1.10.0): seven optional fields, used by *Resilience*, risk proposals, rationalization, data ownership and the executive dashboard; activation and deactivation of unused building blocks
- [ ] Stage 5.3: one production installation without a profile; TOGAF for internal tests only
- [ ] Stage 5.4: retirement of the legacy NORA parts, with a clear message for a legacy database
- [ ] Stage 5.5: acceptance on an isolated fresh installation
- [ ] *(Found in 5.1)* Subheadings an administrator adds inside an approved section are not stored, for the same reason as the column count was not

### NORA EA Program: redesign deferred

The owner deferred this on 2026-12-30; its future is studied separately. During Phase 5 its functions, data, routes, permissions and integrations stay as they are. It is not redesigned, extended, removed or turned into an extension.

- [ ] Study the future of the NORA EA Program (deferred, no date)
