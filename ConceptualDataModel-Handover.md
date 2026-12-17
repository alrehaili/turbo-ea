# Handover prompt — Level 1 Conceptual Data Model (continue on another PC)

## Latest stop — 2026-12-17 (overrides older progress notes below)

The user requested **“no tests”**, then **“i need to stop, so update what is there
and commit and push.”** Work is being saved on `feature/conceptual-data-model`.
Do not resume tests without the user lifting that instruction.

- Gate 2 is committed as `f4a6d7eaf`.
- WP-E and WP-F implementation has been added: create description/state/scope,
  read-only conceptual revision route with captured labels and drift notes,
  inspector cross-model links and legacy structure, role-registry admin page,
  EN/AR strings and guides, screenshots and `pages.ts`, CHANGELOG/VERSION 2.74.0.
- **Gate 3 remains pending.** See
  `dev/conceptual-data-model/Gate-3-status.md` for the exact results obtained before
  the stop instruction, final edits not retested, deviations and remaining work.
- Strict docs build failed on eight code-file links in the untouched
  `docs/ADMImplementationPlan.md`. No final test rerun, fresh copied-demo migration,
  stored-hash audit or full accessibility acceptance was completed.
- The nine further relation types remain OFF pending the user's decision.
- The Docker app at `localhost:8920` was not deployed or changed. Verification
  used isolated PostgreSQL port 5433 and the separate app at port 18922.
- No PR, merge or release. On resumption, read the status report and live git
  status first; finish outstanding work only within the user's latest scope.

Paste everything below the line into a new Claude Code session opened at the repository root on the other PC.

---

You are continuing approved work on the Turbo EA fork: the **Level 1 — Conceptual Data Model** designer. Planning (Gate 0) was done on another PC and approved by the user. Your job is to execute the approved work packages, gate by gate, on the existing branch.

## 1. Set up

1. Check `git status` first, and keep any local work you find. Then:
   ```powershell
   git fetch origin
   git switch feature/conceptual-data-model
   git pull
   ```
   The branch was cut from `main` @ `5612584b0` (v2.73.2). If `main` has moved on, **do not merge or rebase it in without asking the user.**
2. Read these files on the branch, in order:
   - `ConceptualDataModel-Prompt.md`: the user's original brief (requirements and acceptance criteria, §4–§8).
   - `ConceptualDataModel-ImplementationPlan.md`: the approved plan. **§11 (approved decisions D-0…D-9, role registry §11.2, cross-model links §11.3) is binding.** §9 has the work packages, §10 the test plan and §12 the checklist and gates.
   - `CLAUDE.md`, plus each `.claude/rules/*.md` file named in plan §12 before you touch its area. Grep and Glob do not load those rules, so read them yourself.
   - `ExploreCatalogUX-Summary.md`: the approved responsive workspace you reuse. Do not redesign it.
3. The app is expected to run at `http://localhost:8920` (Docker). Ask before running tests that need the database.

## 2. Standing rules from the user (non-negotiable)

- **WP-A comes before any implementation.** It covers live metamodel verification and screenshots of the current UI.
- If WP-A shows a **material difference** between the live NORA metamodel and plan §3 (type keys, relation keys, directions, hidden or renamed types), **stop and report it to the user before making incompatible changes.**
- Keep Explore Catalog and the Logical and Physical Model Designers working. Their existing tests must stay green and unchanged.
- **Do not merge into `main` or publish a release without the user's approval.** Commit and push to `feature/conceptual-data-model` only. Open a PR only when the user asks. Never write GitHub comments.
- Target version **2.74.0**: one bump for the whole branch, with a `## [2.74.0] - <date>` CHANGELOG heading.
- Write English strings only. Run `/translate` before the PR; this fork ships EN and AR only.
- Never run mutation testing locally; CI runs it.
- Run `cd backend && ruff format . && ruff check .` before every commit. Run `python scripts/dump_openapi.py` after route or schema changes.
- Record anything not tested as **not verified**. Never claim a test or screenshot you did not take.

## 3. Approved decisions, summarised (full text in plan §11)

- **D-1:** Concept, domain and context roles come from an explicit, metamodel-driven role registry (`general_settings` key, plan §11.2). Never infer them from the `Data` category. Defaults: concept `DataObject`, domain `DataDomain`, context `BusinessCapability, BusinessProcess, BusinessContext, GovService, Organization, OrganizationalUnit, Application`, each filtered against the live metamodel.
- **D-2:** `BusinessContext` and `GovService` are distinct context types.
- **D-3:** Never create inventory relations. Discovery returns only relation types the admin has marked eligible.
- **D-4:** No promotion of concepts to inventory. Model-local draft concepts are allowed, and they can be linked to existing cards.
- **D-5:** Legacy attributes and keys in conceptual models stay, read-only. Conceptual rules are **op-based** (`DM_CONCEPTUAL_KEYS`), so existing rows never block edits, and nothing is deleted or converted.
- **D-5b:** Use typed columns and tables (`data_model_context_refs`, `data_model_entity_links`, typed relationship and entity columns), in migration `1194_*`.
- **D-6:** Reuse `WorkspaceSidePanel`, `SideResizer`, `catalogLayout` and `useElementWidth` from `features/data-models/catalog/` as they are, with additive props only.
- **D-7:** The Service Sustainability and HR examples are **test fixtures only**. No seed change.
- **D-8:** Explicit cross-model entity links. A link can pin a target revision, is snapshotted into the from-model's revisions, and is visible only when the caller can view both models.
- **D-9:** Target version 2.74.0.

## 3a. Gate A amendments (approved by the user 2026-12-16; full text in plan §11.5)

- **GA-1 (F-1, "Option A+"):** D-1 and the NORA profile stay unchanged. Under NORA `DataDomain` is hidden, so Level 1 organises concepts into **persistent model-local conceptual groups** — not inventory cards, not enterprise data domains. Create / rename / move / delete groups; assign and remove entities; ungrouped entities and cross-group relationships allowed; identity, membership and layout persisted; in exports, reports and revisions; deleting a group never deletes a card; optional **explicit** association with a visible domain card; never match or convert by name; never bypass hidden-type filtering; never change the NORA metamodel.
- **GA-1b:** a dedicated `data_model_groups` table + `data_model_entities.group_id` is proposed instead of the Gate A single column (`dev/conceptual-data-model/WP-B2-group-schema-proposal.md`). Approved by the user 2026-12-16 and implemented in migration `1194`.
- **GA-2 (F-2):** `relGovServiceToDO` joins the default eligible relation list. The nine further types in plan §11.6 stay **off** until the user approves them.
- **GA-3/4/5:** terminology fix; NDMO fields (`dataClassification`, `piiFlag`, `authoritativeSource`, …) shown **read-only** in the concept inspector; keep the metamodel validation tests.
- **GA-6:** never start the backend against the local `turboea` database without authorisation. Use an isolated PostgreSQL instance (this PC: initdb'd cluster on port 5433, databases `turboea_cdm` for the app and `turboea_test` for pytest) built with the product's migrations and seed.
- **GA-7:** WP-B1 approved; WP-B2 approved subject to GA-1a/GA-1b; stop at Gate 1. Version stays 2.74.0.
- **Gate 1 review (2026-12-16, plan §11.7):** conditionally accepted. New binding decision **G1-1 — discover, then persist**: relationships in a saved conceptual model are persisted model content; the inventory is only a discovery source; differences (new / changed / missing / manual) are reported, never applied silently; published revisions keep their topology, direction and labels. Follow-ups G1-F1…F8 (conceptual hash, "not stated" cardinality, audit items, hidden-card behaviour, nine relation types stay off, Arabic, TOGAF + Physical browser regression, integrated preview). **Schema proposal** `dev/conceptual-data-model/WP-B3-context-relationship-schema-proposal.md` recommends Option C (dedicated `data_model_concept_relationships`, shared relationship table back to its `main` shape, amend unreleased 1194). **Approved 2026-12-16 with conditions (plan §11.8, Q1–Q9): Option C, amend 1194 (confirmed unreleased), no new conceptual rows in the legacy table, cardinality only entity↔entity and unknown kept unknown, hide whole relationships naming hidden cards, versioned conceptual hash, typed manual relationships, on-demand comparison, card-deletion dependency warning + audit. WP-B3 and WP-D authorised; stop at Gate 2.**
- **Progress 2026-12-16:** WP-A done; Gate A amendments recorded; isolated environment built; baseline screenshots taken; WP-B1 done (`dev/conceptual-data-model/WP-B1-evidence.md`). GA-1b approved ("Approve, start WP-B2"). WP-B2 backend and WP-C done; stopped at Gate 1. **Next:** the user's Gate 1 review — including the open question of how relations reaching a context or domain card are drawn — then WP-B3. The nine relation types in plan §11.6 still wait for the user.

## 4. Work order and gates (plan §9 and §12)

1. **WP-A, evidence.**
   - Dump the live metamodel (card types, fields, relation types with direction) from the running app and compare it with plan §3.
   - Capture the "before" screenshots listed in plan §12 into `dev/conceptual-data-model/`: the models list, the create dialog, a conceptual model open with its ERD tools, the import dialog with "Add key" checked, and the key section of the relationship dialog.
   - Build the Service and HR test-fixture helper.
   - Write `dev/conceptual-data-model/WP-A-findings.md` and correct plan §3.
   - **Gate A:** commit, push, and report to the user. Stop here if there is a material metamodel difference.
2. **WP-B1:** extract the ERD body from `DataModelWorkspace.tsx` with no behaviour change. Existing tests must pass unchanged.
3. **WP-B2** (can run in parallel with B1, since they touch different files):
   - the migration and typed tables;
   - semantic schema v3, emitted only when new fields are used, so existing hashes stay identical (prove this with a test);
   - op-based conceptual rules, the role registry and entity links;
   - capturing card labels at publish;
   - workspace-transfer remap (follow the `.claude/rules/workspace-transfer.md` checklist), export and import.
4. **WP-C:** the relation discovery endpoint and its preview dialog. Keep one row per relation type, preserve direction, use `CardReadScope` with `mode="module"`, and include only relations in effect today.
5. **Gate 1:** backend tests are green, hash stability is proven, the transfer round-trip works. Commit, push and report.
6. **WP-B3:** the conceptual workspace: purpose header, inventory panel, concept, context and domain nodes, toolbar, empty state, responsive layout and RTL.
7. **WP-D:** the semantic relationship dialog (no key or FK fields), the inspectors, new concepts, the context filter, domain grouping and auto-layout.
8. **Gate 2:** browser screenshots of the Service example at desktop and compact sizes, and in Arabic RTL with dark mode. Report.
9. **WP-E:** the create dialog (level, description, scope, architecture state), the read-only revision viewer with drift markers, the concept inspector's links list, the role-registry admin panel and the legacy-structure section.
10. **WP-F:** the docs (`docs/guide/data-models.md` plus `pages.ts` screenshots, `mkdocs build --strict`), `/translate`, the CHANGELOG and VERSION bump to 2.74.0, the Service and HR browser walkthroughs, and the accessibility and keyboard pass.
11. **Gate 3:**
    - every acceptance criterion in prompt §8 has evidence;
    - the Explore Catalog, Logical and Physical regression tests pass;
    - all work is pushed.
    Report to the user and **wait for approval** before any PR, merge or release.

Use the task list to track progress, commit at each gate with clear messages, and keep the plan file current: tick plan §12 and note deviations in it.
