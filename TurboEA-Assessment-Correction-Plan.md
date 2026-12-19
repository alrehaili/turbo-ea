# Turbo EA assessment correction plan

19 December 2026. Based on the assessment register (`TurboEA-Assessment-Findings.md`), its evidence, and a read of the code at `be2a999b8` (v2.77.0). Branch: `fix/assessment-corrections` (created from `main`, nothing committed). **No code has been changed.** Implementation waits for your approval.

Scope: F03, F04, F06, F07 and F11 are to be corrected. F05 and F08 are investigated only. F01, F02, F09 and F10 are treated as configuration, data-quality or governance matters.

## Summary

| ID | Verified root cause (one line) | Change proposed | Size |
|---|---|---|---|
| F03 | Gap analysis treats every card in target/transition state as a change, including the Initiative that delivers it | Exclude the delivery type (Initiative) from the changed set in the three places that copy the rule | Small, backend |
| F04 | Backend fully supports `refines` / `implements` links; the UI never sends `link.create`, and no logical or physical inspector shows links | Add a "Cross-model links" block with add/remove to the existing entity editor; add a hint to the conceptual inspector | Medium, frontend |
| F06 | `_physical_advisories` covers only reverse-engineering gaps; nothing checks for a missing native type | Add one non-blocking `warning` finding | Small, backend |
| F07 | The overview has no rendering branch for the `governance` slot, so its value and previous value are never passed to the tile | Add the branch, using the formatting the Governance page already uses | Small, frontend |
| F11 | `/tech-standards/compliance-scan` returns bare zeros when nothing is assessed, and the tab colours zero green | Return the existing GOV-03 assessment status beside the scan, and show "not assessed" with its reason | Small–medium, full stack |
| F05 | Investigated: "Succeeds" (`successor_id`) and Lineage (predecessor relation) are two separate mechanisms; the roadmap reads only card lifecycle dates; scenarios have no phases | Options only, nothing implemented | — |
| F08 | Investigated: the pack counts every non-archived card including hidden card types; the NORA page excludes them | Options only, nothing implemented | — |

---

## 1. Verified root causes

### F03: delivery trace does not terminate

**Evidence:** `gap-trace-resolved.txt`. After "HR Replacement Delivery" (type Initiative, architecture state *transition*) was linked to the target with *introduces*, the target showed as traced, and the Initiative itself appeared as a new **Untraceable** row.

**Cause:** `GET /reports/gap-analysis` (`backend/app/api/v1/reports.py:3302-3307`) selects every non-archived card with `architecture_state in ("target", "transition")`, whatever its type. An Initiative with an architecture state is therefore a "change". The trace test (`reports.py:3318-3343`) looks for a relation to *another* card of type Initiative, so an Initiative can only be traced by a second Initiative. That second Initiative would be a change too, so the chain never terminates. The Initiative is the delivery container and should never be a change that needs delivering.

The same selection is copied in two more places, which carry the same defect:

- `backend/app/api/v1/nora_program.py:243-283` (`_gaps`, the NORA dashboard's "Gaps & Changes" tile and untraceable count, documented as "same classification as /reports/gap-analysis")
- `backend/app/services/nora_authoring.py:84-104` (`_untraceable`, the AI-authoring prompt signal "Target/transition cards not linked to any initiative")

Consumers of the endpoint that inherit the fix with no change of their own: `GapAnalysisReport.tsx`, `GapSummaryReport.tsx`, `InitiativeGapTraceability.tsx` (which currently counts the Initiative as a gap delivered by nothing).

### F04: cross-model refinement authoring

**Evidence:** `cross-model-reference-test.txt`, `employee-logical-import.txt`. The conceptual inspector says "No cross-model links recorded"; no authoring control was found.

**What exists (complete):**

- Model: `EntityLink` (`backend/app/services/data_model/semantic.py:226-235`), table `DataModelEntityLink`, kinds `refines` (logical → conceptual) and `implements` (physical → logical) (`semantic.py:63`).
- Commands: `link.create`, `link.put`, `link.delete` (`semantic.py:901-918`); a conceptual model is refused as a link source (`semantic.py:472-475`).
- Validation: wrong kind for the model level, missing entity, invalid pin (`semantic.py:1109-1119`).
- Write rules: the target model must be viewable, of the right level, and the entity must exist in the draft or in the pinned revision; a link to a model the caller cannot see cannot be changed (`backend/app/services/data_model/conceptual.py:352-394`, `check_link_writes`).
- Read: `GET /data-models/{id}/entities/{entity_id}/links` returns outgoing and incoming links, shaped by view rights (`backend/app/api/v1/data_models.py:551-561`, `conceptual.py:456-506`). Model content carries shaped `links` (`conceptual.py:185-186`, `_shape_links`).
- Publish captures link labels; export, import and revision comparison carry links (`service.py:741`, `827-907`; `revisionDiff.ts`).
- Tests: `backend/tests/services/test_data_model_conceptual.py:429-455`, `backend/tests/api/test_data_model_conceptual.py:557-590`.
- Display: `ConceptualInspector.tsx:48-49, 220-239` lists links on a concept (read-only, which is correct because a conceptual model is a link target only).

**Cause:** the authoring half is missing from the frontend. Nothing under `frontend/src` sends `link.create` or `link.delete` (checked by search), and `EntityEditor.tsx`, the inspector for logical and physical entities, has no links block at all. The links can only be written through the API, MCP or a JSON import. The user guide (`docs/guide/data-models.md:35`) describes links as if they could be authored. The capability is **incomplete in the UI, not in the backend**.

### F06: physical completeness

**Evidence:** `employee-physical-import.txt`, `physical-publish-validation.txt` ("Blocking errors: 0 · Warnings: 0 · No findings").

**Cause:** `validate(..., for_publish=True)` runs `_physical_advisories` for a physical model (`semantic.py:1043-1044`, `1229-1258`). It reports unknown nullability, unmapped types, unverified key order and unknown FK optionality, which are the gaps a *reverse-engineered* draft leaves. Nothing checks for a column with no `native_type`, which is exactly what an inventory-derived physical model has (`native_type` defaults to `None`, `semantic.py:71, 105`). The existing advisories are also `info` severity, and the review dialog counts only `error` and `warning` (`WorkspaceFrame.tsx:150-151`), so even present advisories read as "Warnings: 0".

### F07: overview governance headline

**Evidence:** `executive-overview.txt` shows the GOV-05 card (KPI card `790c6633…`) with target, owner and confidence but no figure, and "Previous: Not available for Q3". `executive-governance.txt` shows the same KPI card: 42.9%, previous 50% in Q3.

**Cause:** the backend sends the same tile to both pages (`executive_overview.py:244-253` and `governance.py:1013-1017` both call `kpis.governance_effectiveness`). The defect is in the overview's renderer. `ExecutiveOverview.tsx:183-353` has branches for `strategy`, `delivery`, `decisions` and `value`. `governance` falls through to `<ExecutiveKpiTile {...common} />` (line 353) with no `value` and no `previousValue`. The tile then shows an empty headline (status is `ok`, so the "Not available" text is not shown either), and because `previousValue` is missing it prints "Not available for Q3" although the previous value is present (`ExecutiveKpiTile.tsx:86-98`). The Governance page passes both (`ExecutiveGovernance.tsx:340-347`). The `services` slot also falls through, but it is always *not available* by design (`kpis.py:466-475`), so it renders correctly.

### F11: zero violations versus no assessment

**Evidence:** `standards-compliance.txt` shows a green "Violations: 0" and "No standards violations detected."; the Executive Governance page shows GOV-03 "Not available — no technology standard references a category".

**Cause:** `GET /tech-standards/compliance-scan` (`tech_standards.py:397-408` → `tech_standards_scan.scan_standard_compliance`, `tech_standards_scan.py:49-194`) returns `{summary: {violations: 0, …}, violations: []}` whenever no sunset or prohibited standard governs a category (`tech_standards_scan.py:68-77`). It has no notion of an assessed population. The tab (`TechnologyStandardsRadar.tsx:476-515`) colours a zero green (`success`) and prints `techStandards.scanClean`. The executive page uses a different function, `assess_standard_compliance` (`tech_standards_scan.py:197-330`), which returns `status: "unavailable"` with a reason code (`no_governed_category`, `type_hidden`, `no_assessed_population`) and the assessed population and coverage when it is available.

---

## 2. Existing functionality to reuse

| Finding | Reused as is |
|---|---|
| F03 | The existing gap classification and its `Initiative` delivery rule; the existing test `test_governance_approval.py` (gap-analysis case near line 270) |
| F04 | Backend link commands, validation, write rules and read endpoint (all of §1 F04); the `onRun(ops)` command path `EntityEditor` already uses for traces; `GET /data-models` (lists viewable models with `kind`); `GET /data-models/{id}/content` or `/search` for target entities; the `DmEntityLink` / `DmEntityLinkList` types (`frontend/src/types/index.ts:5822-5884`); the read-only links list pattern in `ConceptualInspector` |
| F06 | `_advisory` / `Finding` and the review dialog's existing warning count |
| F07 | `pct()` (`executiveFormat.ts:56`) and the `ExecutiveKpiTile` props, exactly as `ExecutiveGovernance.tsx:346-347` passes them |
| F11 | `assess_standard_compliance` (the GOV-03 definition of the assessed population); the existing English **and Arabic** reason strings `dashboard.executive.reason.{no_governed_category,type_hidden,no_assessed_population}` (`common.json`) |

---

## 3. Proposed changes

### F03: terminate the delivery trace at the delivery container

- Add one small leaf helper, for example `backend/app/services/gap_scope.py`, holding `DELIVERY_TYPES = ("Initiative",)` and `changed_card_clause(Card)` (target/transition, or current + retire, **and** type not in `DELIVERY_TYPES`). Use it in the three copies so they cannot drift again. This is not a broad refactor: three `where` clauses change, and classification and trace logic stay where they are.
- Rule, stated in the gap report's help text and the guide: *An Initiative delivers changes; it is never itself a change that needs delivering.* Its own architecture state stays as recorded (no data change) and keeps its meaning on the roadmap and in the inventory.
- Gap Analysis UI: no change needed. The Initiative row disappears, and "Untraceable" counts only real changes.
- `nora_authoring._untraceable` gains the same exclusion. It is a prompt signal, not a user read, so no read-scope change. (It has no read scope today: a pre-existing gap, out of scope, recorded in §8.)

### F04: complete the authoring UI without redesigning the designer

- In `EntityEditor.tsx`, for **logical** and **physical** models only, add a "Cross-model links" block under the existing "Traces to EA cards" block, in the same style:
  - list this entity's outgoing links from the model content (target model, entity, kind, pinned revision if any), each with a remove button (`link.delete`);
  - one button, "Refines a concept…" (logical) or "Implements a logical entity…" (physical), disabled while read-only or dirty, like the trace button.
- A small new `CrossModelLinkDialog.tsx` in `features/data-models/`: choose a target model (the `GET /data-models` list filtered to the required kind, excluding this model), then a target entity (from that model's content), with an optional "pin to published revision" choice. Apply sends one `{op: "link.create", entity_id, to_model_id, to_entity_id, kind, to_revision_number?}` through the existing `onRun`. Server errors (`DM_LINK_KIND`, `DM_MODEL_NOT_FOUND`, `DM_ENTITY_NOT_FOUND`) are shown in the dialog.
- Discoverability: candidates that trace to the **same inventory card** as the source entity are listed first, marked "Shares inventory card X". This is a sort hint only; nothing is created automatically, consistent with the assessment's expectation.
- `ConceptualInspector.tsx`: when there are no links, the empty text becomes "No logical entity refines this concept yet. Add the link from the logical entity's inspector." (Conceptual stays a link target only.)
- No backend change. No change to the canvas, layout or toolbars.
- *Decision for you:* whether to include the revision pin in this round, since it is the riskier part of the dialog. My default is yes, because the backend and docs already support it.

### F06: non-blocking physical completeness warning

- In `_physical_advisories`, add `DM_NATIVE_TYPE_MISSING`: "N column(s) have no native database type; the model describes the data but is not an implementable design." Severity `warning`, phase `advisory`, object ids = the attributes. `blocking()` filters `error` only, so publication is never blocked.
- It fires only for physical models and only at validate/publish time. Reverse-engineered models with native types are unaffected; the observed OpenMetadata model in the evidence would not change.
- Existing `info` advisories keep their severity. Promoting them would change other workflows' counts.
- Arabic: data-model finding messages are English server text today (pre-existing). For the new code only, the dialog shows a translated message when `dataModels.findingMessage.<code>` exists and falls back to the server text otherwise. The scope is one key, in English and Arabic.

### F07: show the governance headline on the overview

- In `ExecutiveOverview.tsx`, add a `governance` branch that passes `value={pct(kpi.value)}` and `previousValue={pct(kpi.previous.value ?? null)}`, which is the same formatting as `ExecutiveGovernance.tsx:346-347`. A tile whose status is not `ok` already renders "Not available" with its reason (`ExecutiveKpiTile.tsx:126-138`), so the unavailable case needs nothing new.
- No backend change, and no new translation keys.

### F11: distinguish assessed zero from not assessed

- Backend: `GET /tech-standards/compliance-scan` adds an `assessment` block from `assess_standard_compliance` (same read scope): `{status, reason?, assessed?, population?, coverage_pct?}`. The block holds counts only and never the drill-down rows, so it adds no card names. The change is additive, so existing callers are unaffected. Regenerate `docs/api/openapi.json` if the response model is declared. (It is currently untyped, so the spec likely does not move; to be checked.)
- Frontend `TechnologyStandardsRadar.tsx`:
  - when `assessment.status !== "ok"`: a neutral "Not assessed" chip replaces the green violations chip; an info `Alert` gives the reason using the existing `dashboard.executive.reason.*` strings; the empty table row says "Nothing was assessed, so no violations can be reported." instead of "No standards violations detected."; the tab badge shows no number;
  - when `ok`: an "Assessed: X of Y (Z%)" chip is added beside the existing chips; a true zero stays green.
- New keys (English and Arabic only, per the fork's EN/AR rule): roughly four in `reports.json`.

### Version and documentation

- One version bump for the PR: **2.78.0** (minor, because F04 adds a UI capability), with one CHANGELOG heading and one line per finding under Fixed/Added.
- Guide updates: `docs/guide/data-models.md` (link authoring and the native-type warning), the guide pages covering Gap Analysis and Technology Standards (to be located: search found `card-details.md` and `compliance.md` as candidates), and the executive overview page if it describes the GOV-05 tile. No new screenshots planned, which avoids the `pages.ts` contract.

---

## 4. Affected files and modules

| Finding | Backend | Frontend | Tests | Docs/i18n |
|---|---|---|---|---|
| F03 | `api/v1/reports.py`, `api/v1/nora_program.py`, `services/nora_authoring.py`, new `services/gap_scope.py` | none | `tests/services/test_gap_scope.py` (new), `tests/api/test_governance_approval.py` (extend), `tests/api/test_nora_program.py` (extend) | gap guide text; EN/AR help string if the report gains a note |
| F04 | none | `data-models/EntityEditor.tsx`, new `data-models/CrossModelLinkDialog.tsx`, `conceptual/ConceptualInspector.tsx` | `EntityEditor.test.tsx`, new `CrossModelLinkDialog.test.tsx`, `ConceptualInspector.test.tsx` | `docs/guide/data-models.md`; `en`/`ar` `diagrams.json` (the namespace the data-model keys live in, to be confirmed) |
| F06 | `services/data_model/semantic.py` | `workspace/WorkspaceFrame.tsx` (translated message fallback) | `tests/services/test_data_model_physical.py`, `tests/api/test_data_models.py` (publish still succeeds) | guide; one EN/AR key |
| F07 | none | `dashboard/executive/ExecutiveOverview.tsx` | `ExecutiveOverview.test.tsx` | none |
| F11 | `api/v1/tech_standards.py` (or `services/tech_standards_scan.py`) | `tech-standards/TechnologyStandardsRadar.tsx` | `tests/api/test_tech_standards.py`, new `TechnologyStandardsRadar.test.tsx` | guide; EN/AR `reports.json` |
| All | — | — | — | `VERSION`, `CHANGELOG.md` |

No model, migration, permission key, metamodel, seed or workspace-transfer change.

---

## 5. Risks and regression implications

- **F03.** Every figure fed by the gap classification drops by the number of Initiatives in target/transition state: Gap Analysis, Gap Summary, the NORA dashboard's Gaps tile and untraceable count, Initiative-Gap Traceability, and the AI-authoring signal. This is the intended correction, but a dashboard someone has noted down will move. The demo seeds should be checked for Initiatives with an architecture state (`seed_demo_nora.py`, `seed_demo_ppm.py`) so the figures quoted in docs are not contradicted. The Transition Roadmap is **not** changed by this (see F05), so it will still list Initiatives, and the two pages will then disagree on whether an Initiative is a "transition". `test_relation_lifecycle_guard.py` keeps `gap_analysis_report` in its allowlist: the function name is unchanged, and no new reader of `Relation` is added.
- **F04.** The risk is UI only; the backend rules already refuse wrong-level, unviewable or missing targets. The command path uses `expected_revision`, so a stale draft conflicts as it does for traces today. Restricted models: the target list comes from `GET /data-models`, which already applies visibility, so a hidden model is never offered. Removing a link to a model the caller cannot see is already refused by the backend, and the list never shows such a link. The mutation gate needs `CrossModelLinkDialog` logic (filtering and candidate sort) in testable pure helpers.
- **F06.** Every existing designed physical model without native types now shows warnings at validate/publish time. Publication itself is unchanged. Comparison, hashes and exports are unaffected because findings are not part of the canonical form.
- **F07.** Display only. The overview test must assert the figure, not just the tile.
- **F11.** One extra set of queries per Compliance-tab load (the assessment walk repeats the scan's relation reads). That is acceptable at this scale; folding it into one pass would be a refactor, so it is out of scope. The two figures use different units, standard-uses versus cards, and the UI must keep them apart rather than reconciling them. A `type_hidden` reader sees "Not assessed" where today they see a reassuring zero, which is the intended change.
- **Cross-cutting.** Arabic RTL: new chips, alerts and the dialog use MUI components that inherit `dir`. Translations are written for `ar` only (fork override), through `/translate` or inline for these few keys.

---

## 6. Targeted acceptance tests

Backend (`pytest`, database-backed ones run only after you approve a DB-backed run):

1. **F03**: target Application + transition-state Initiative linked *introduces* → gap report has one change (the Application), `untraceable == []`, no Initiative row in any bucket; the same fixture through `/nora-program` dashboard gives `untraceable == 0`. A regression test fails on today's code.
2. **F03**: an unlinked target Application is still untraceable (no over-correction); a current Application with `change_type=retire` is still a retirement.
3. **F03**: unit test of `changed_card_clause` excluding `Initiative` while keeping other types.
4. **F06**: physical state with a column lacking `native_type` → `validate(for_publish=True)` contains `DM_NATIVE_TYPE_MISSING` with severity `warning` and the attribute id; `blocking()` is empty; publish via the API returns 201.
5. **F06**: the same column with a native type gives no finding; a logical model never gets it.
6. **F11**: no standard references a category → `assessment.status == "unavailable"`, `reason.code == "no_governed_category"`; one governing, non-violating standard with a linked component → `status == "ok"`, `assessed >= 1`, `violations == 0`; a reader with Application hidden → `type_hidden`; a user without `tech_standards.view` → 403 (unchanged).

Frontend (Vitest, next to the source):

7. **F07**: `ExecutiveOverview` with a GOV-05 tile value 42.857 and previous 50 renders "42.9%" and "50% in Q3"; an unavailable GOV-05 renders "Not available" and its reason.
8. **F11**: Compliance tab with `assessment.status: "unavailable"` shows "Not assessed", the reason text, and no "No standards violations detected."; with `ok` and zero violations shows the green zero and "Assessed: X of Y".
9. **F04**: logical entity editor shows the links block and "Refines a concept…"; the dialog lists only conceptual models, puts the shared-inventory candidate first, and sends exactly one `link.create` op with the chosen ids; remove sends `link.delete`; read-only mode disables both; a conceptual model shows no authoring control and shows the new hint.
10. **F06**: review dialog counts the new warning in "Warnings: 1" and keeps Publish enabled.

Manual (local Docker, synthetic records only, after implementation):

11. Repeat the assessor's steps for F03, F04, F06, F07 and F11 on the retained synthetic fixtures and confirm the expected results in English and Arabic.

---

## 7. Findings that require no software change

| ID | Disposition | Evidence that the software already supports it |
|---|---|---|
| F01 | Configuration. Set **Initiative report staleness** (`initiativeReportStalenessDays`) in Settings. | `executive_dashboard.py:84-97`, admin control `InitiativeReportStalenessSetting.tsx`; the overview already warns when it is unset |
| F02 | Data reconciliation. The card's annual cost and the portfolio decision's figure are separate records; agree on scope and effective date, then correct the record that is wrong. | Assessment: "historical decision scope may be legitimate; root cause unresolved". No calculation defect was shown |
| F09 | Workspace readiness. Activate a conformance policy, populate and approve the reference models and deliverables, and run a maturity assessment. | Conformance policies exist (`api/v1/conformance.py`); the View Library already states "renderer availability is not conformance" |
| F10 | Evidence governance. Record a durable source reference, owner and period on KPI measurements before verifying them. | No falsity alleged; the field exists as narrative. A structured evidence field would be a new feature, and nothing shows it is needed yet |

### F05 (investigated, not implemented)

Root causes:

1. **Two ways to say "replaces".** The card-header field **Succeeds** (`cards.successor_id`, `SuccessorFieldSection.tsx`), together with `change_type`, drives Gap Analysis classification (`reports.py:3362`). The **Lineage** section (predecessor/successor *relation*, `SuccessorsSection.tsx`) is a separate relation type. The assessor set a Lineage predecessor, and the header still read "Succeeds: Not set" (`hr-target-predecessor.txt`), so the gap report showed New with "Replaces —". Both work as designed; nothing on screen connects them.
2. **Roadmap waves come only from the card's own lifecycle** (`plan` / `phaseIn` / `active`, `TransitionRoadmap.tsx:61-69`). The target had no lifecycle dates, so it is Unscheduled. The delivering Initiative's dates and the scenario are not read.
3. **Scenarios have no phase or date structure** (`models/scenario.py`: name, description, status, changes). The phases lived in prose.
4. The roadmap also lists Initiatives as "create" transitions, which overlaps F03.

Options for your decision (none started):

- **a. Guidance only (smallest):** in Gap Analysis, when a New row's card has a Lineage predecessor but no Succeeds value, show a hint ("Has a predecessor in Lineage. Set Succeeds to classify it as a replacement."). Plus a guide section on the three concepts.
- **b. Roadmap consistency:** apply the F03 rule to the roadmap (Initiatives are not transitions) and fall back to the delivering Initiative's dates when a change has none of its own, labelled as such.
- **c. Not recommended now:** structured scenario phases or waves, or auto-deriving Succeeds from Lineage. Either would change the metamodel's semantics or add a feature.

### F08 (investigated, not implemented)

Root cause: `build_evidence_pack` counts every non-archived card (`nea_evidence.py:101-114`, `327-333`) with no `visible_type_clause`. The NORA dashboard applies the reader's scope **and** `visible_type_clause` (`nora_program.py:204-238`). Pack generation already requires a whole-landscape reader (`api/v1/nea_evidence.py:107-108`), so read scope is not the difference; **hidden card types** are. The pack is the institution-wide record and the page is the visible landscape, so both are internally correct. 480 − 362 = 118 non-archived cards, and the claim that these all belong to hidden types still has to be confirmed (§8). The pack also sums every `architecture_state` bucket, so a pack generated before the synthetic target (16:51) shows 0 target cards.

Options for your decision (none started):

- **a. Label (smallest):** add a row "Population: all non-archived cards, including hidden card types (N)" to the pack's Overview sheet, and a matching caption on the NORA landscape tile ("visible card types").
- **b. Align:** make the pack use `visible_type_clause` too. This changes what an evidence pack has always counted, so it is a policy decision for you, not a fix.

---

## 8. Outstanding verification requirements

1. **F08 arithmetic.** A read-only count of non-archived cards by hidden card type in the local Docker database, to confirm that 118 accounts for the whole 480/362 difference (and 478/360 for approvals). Not run: you asked to be asked before DB-backed work.
2. **F03 demo data.** Check whether the seeds create Initiatives with an architecture state, and whether any docs quote gap counts that will move.
3. **F04 namespace and pin source.** Confirm the i18n namespace of the data-model keys and which endpoint lists a model's published revision numbers for the pin selector.
4. **F11 OpenAPI.** Confirm whether `/tech-standards/compliance-scan` declares a response model; if it does, regenerate `docs/api/openapi.json`.
5. **Guide pages.** Locate the exact pages describing Gap Analysis, the Technology Standards Compliance tab and the executive overview tile.
6. **Not covered by this plan, found in passing:** `nora_authoring._untraceable` and `_counts` read cards without a read scope or `visible_type_clause` (an AI-prompt signal, pre-existing). `gap_analysis_report` and `nora_program.get_dashboard` are still on the relation-lifecycle allowlist as "in-effect filter pending", so an ended Initiative link still counts as a trace. Both are left alone unless you want them in scope.
7. **Still blocked from the assessment:** cross-user RBAC on data-model sharing, independent ARB approval and verification, and positive lineage traversal. These need a second account or source data and are unchanged by this package.
8. **CI.** The mutation and coverage gates are judged on the PR, not locally (repo rule).

---

## Delivery

One branch (`fix/assessment-corrections`) and one PR after your approval, version 2.78.0. Order: F07 → F03 → F06 → F11 → F04 (smallest first). Tests are written with each fix, then `ruff`, the targeted tests, the EN/AR parity check and `mkdocs build --strict`. Nothing is merged or released without your approval.
