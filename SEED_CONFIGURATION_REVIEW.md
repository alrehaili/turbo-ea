# Turbo EA — Seed Configuration and Source Code Review

**Scope:** every mechanism that writes data into a Turbo EA database before or outside normal user activity, with a focus on the configuration

```
SEED_PROFILE=nora
SEED_DEMO=false
SEED_BPM=false
SEED_PPM=false
SEED_SECURITY=false
SEED_NORA=false
```

**Repository state reviewed:** `main` at `97bc693e2` (clean working tree), 2026-12-03.
**Method:** static reading of the source plus importing the backend modules in Python to count the seed constants. **No database was started, no seeder was executed, no image was built, and no source, configuration or database was changed.** Every count below is taken from source constants; where the number of rows that actually lands in a database depends on what already exists, it is marked *unverified*. Line numbers refer to the commit above.

**Severity scale used in §8:** Critical · High · Medium · Low · Info.

---

## 1. Executive summary

1. **`SEED_PROFILE=nora` with every other flag `false` installs framework configuration and reference metadata only — no fictional cards, no users other than the bootstrap administrator, no public portals.** It creates the full 64-type metamodel (48 types visible under NORA), the NORA Alignment fields, 3 NORA governance roles, 4 Saudi compliance regulations, the 44-deliverable EA program tracker, the 10-item practice checklist, the 8 DGA maturity domains, 2 *draft* "kit preview" reference models, 67 viewpoint definitions and (from the second start onwards) 41 private saved-report presets. This is a suitable production baseline, with the caveats in findings F-07, F-12, F-15 and F-18.

2. **The Saudi EA principles / standards / sources catalog is NOT installed by that configuration.** The only automatic path to it is `SEED_NORA=true` (`backend/app/main.py:1075-1089`), and `SEED_NORA` also loads roughly 300+ fictional cards, publishes an **unauthenticated public web portal for every visible card type**, writes a fictional vision/mission, publishes illustrative reference models, enables PPM and governance mode, creates demo accounts, and **runs an approval cycle over every Draft card of 13 types — including real ones if they exist**. `SEED_NORA` must not be used on a production database that holds, or will hold, real data.

3. **The catalog itself is internally authored content, not an official publication.** It was generated from `Saudi_Government_EA_Principles_and_Standards.md` in this repository (commits `dc5055ae4`, `fb17e6ff0`, 2026-07-15). It cites real DGA / NCA / SDAIA / ISO / IETF / NIST documents with URLs, but several of its own notes say "verify" / "confirm current version", and the principle↔standard links are not symmetric (32 one-sided pairs). Treat it as a draft for the organization's EA office to review and adopt, not as compliant-by-construction content.

4. **The catalog can be installed on its own today** without any flag, by calling `seed_saudi_ea_catalog()` once inside the running backend container (the module and its JSON data ship in the image). That is an operator action outside the documented flags (§10).

5. **Your intended deployment does not match `deploy/docker/compose.yml` as shipped.** That stack assumes an outer HTTPS proxy: it binds the gateway to `127.0.0.1:18920` and hard-codes `X-Forwarded-Proto: https`, which makes the backend mark the session cookie `Secure`; a browser on another machine using plain `http://server:8080` would then not send the cookie back (derived from code, not tested). It also uses `pull_policy: build` with a build context of the repository, which conflicts with removing the source after the build. The root `docker-compose.yml` is the upstream file: it pulls `ghcr.io/vincentmakes/...` images (upstream, not this fork — unverified whether they contain the NORA code) and does not pass `SEED_NORA`, `SEED_SECURITY`, `SEED_PROFILE`, `RESET_NORA_DEMO` or the bootstrap-administrator variables.

6. **Demo seeders contain hard-coded credentials.** `SEED_DEMO=true` creates an administrator `user1@nexatech.demo` and four other accounts with the password `123456` (below the application's own password policy), and `SEED_DEMO`/`SEED_BPM`/`SEED_PPM` create `admin@turboea.demo` / `TurboEA!2025` when no administrator exists. None of these flags should ever be set on a production instance.

7. **Admin choices that the default profile silently overrides:** switching the framework to TOGAF in the UI is reverted on the next restart while `SEED_PROFILE=nora` (the default). Deleting a NORA preset saved report re-creates it on the next restart.

---

## 2. Complete inventory of seed-related variables

All seed variables are read once at import time by `Settings` in `backend/app/config.py`. Boolean flags accept `1`, `true`, `yes` (case-insensitive); anything else, including unset, is `false`.

| Variable | Default | Supported values | Source | Executed when |
|---|---|---|---|---|
| `RESET_DB` | `false` | bool | `backend/app/config.py:113` | **Every** start while true: `drop_all` + `create_all` + stamp head (`main.py:846-854`) |
| `SEED_DEMO` | `false` | bool | `config.py:114` | Every start; each demo seeder then checks its own marker (`main.py:1148-1393`) |
| `SEED_BPM` | `false` | bool | `config.py:115` | Every start (`main.py:1163`, `1182-1194`) |
| `SEED_PPM` | `false` | bool | `config.py:116` | Every start (`main.py:1163`, `1197-1225`) |
| `SEED_SECURITY` | `false` | bool | `config.py:117` | Every start (`main.py:1245-1256`) |
| `SEED_PROFILE` | **`nora`** (fork default) | `nora`, `togaf`; anything else behaves as "not nora" at startup | `config.py:123` | Every start, `ensure_framework_profile` (`main.py:947-950`, `nora_profile.py:8905-8933`) |
| `SEED_NORA` | `false` | bool | `config.py:125` | Every start (`main.py:977-1145`, `1325`, `1341`, `1361`) |
| `RESET_NORA_DEMO` | `false` | bool | `config.py:131` | Every start while true **and** `SEED_NORA=true` (`main.py:980-989`) |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | empty | email | `config.py:134` | Every start; creates an admin only while no admin exists (`main.py:954-971`, `admin_access.py`) |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | empty | ≥10 chars, an uppercase letter, a digit | `config.py:135` | Same as above |
| `ENVIRONMENT` | `development` (code); `production` in every deploy file | string | `config.py:144` | Startup refuses the default `SECRET_KEY` unless `development` (`main.py:1410-1421`) |
| `TURBO_EA_PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL` | empty | email | `config.py:224` | Only with trusted proxy authentication; grants admin at proxy sign-in |
| `AI_AUTO_CONFIGURE` | `false` | bool | `config.py` | Writes AI settings at startup (`main.py:1428-1430`); not a data seed |

**Not documented in `.env.example` (root):** `SEED_SECURITY`, `TURBO_EA_BOOTSTRAP_ADMIN_*`. **Not documented in `deploy/docker/.env.example`:** every `SEED_*` flag except `SEED_PROFILE`, and `RESET_*` (they still work because `compose.yml` maps them with `false` defaults).

**Seed state stored in the database** (`app_settings.general_settings`, JSONB):

| Key | Written by | Meaning |
|---|---|---|
| `frameworkProfile` | `apply_nora_profile` (`nora_profile.py:8868`), `set_togaf_profile` (`8900`) | `nora` / `togaf` |
| `noraProfileVersion` | `nora_profile.py:8869` | currently `19` (`nora_profile.py:102`) |
| `noraMethodologyVersion` | `nora_profile.py:8870` | `v1` / `v2` program catalogue |
| `architectureLayoutV1Applied`, `dgaMaturityDomainsApplied`, `govServiceBusinessLayerApplied` | `nora_profile.py:269-278` | one-shot migration markers |
| `currency` | `nora_profile.py:8875-8877` | set to `SAR` only if never chosen |
| `demoSeeded.{base,bpm,ppm,extras,security,logos,workspace,decision_collab,executive,benefits,nora_governance}` | `seed_markers.py:31-68` | durable "this demo seeder has run" markers |
| `ppmEnabled`, `governanceMode`, `noraVision`, `noraMission` | demo / NORA seeders | module toggles and strategy text |

**Other entry points (not environment variables):**

| Mechanism | Location | Effect |
|---|---|---|
| `PATCH /api/v1/settings/framework-profile` | `backend/app/api/v1/settings.py:563-592` | Admin (`admin.settings`) runs `apply_nora_profile` or `set_togaf_profile` at runtime |
| `python -m app.cli` | `backend/app/cli.py:183-218` | `reset-admin-password`, `check-config`, `list-admins`, `demo-data-report`, `migrate-env`. **No seed command.** |
| `python -m app.services.seed_demo` | `seed_demo.py:8660-8681` | Standalone NexaTech base seed (`create_all` + metamodel + demo) |
| `scripts/seed_extras.py` | repository only | Standalone extras seeder; **not in the Docker image** (`scripts/` is not copied) |
| Alembic data migrations | 14 of 233 files insert rows (e.g. `022_add_rbac_tables.py`, `082_compliance_regulations.py`, `156_card_type_categories.py`, `1178_seven_architecture_layers_fork.py`) | Run only on **upgrade**; a fresh database uses `create_all` + stamp (`main.py:873-880`) and the seeders supply the same defaults |

---

## 3. Detailed analysis of each seed

### 3.0 Always executed on every start (no flag)

Executed in `_migrate_and_seed` (`main.py:827-1404`) under a PostgreSQL advisory lock (`services/startup_lock.py:47-67`), in this order. Each step that is not wrapped in `try/except` aborts startup if it raises.

| # | Function | File:lines | Tables | What it does | Idempotency / overwrite |
|---|---|---|---|---|---|
| 1 | Alembic upgrade or `create_all`+stamp | `main.py:846-909` | all | schema | — |
| 2 | `seed_metamodel` | `seed.py:10354-11055` | `card_types`, `relation_types`, `roles`, `stakeholder_role_definitions`, `compliance_regulations`, `resource_types`, `card_type_categories`, `dashboards` | Inserts missing built-in types (60), relation types (254), roles `admin`/`bpm_admin`/`member`/`viewer`, stakeholder roles, 6 built-in regulations (EU AI Act, GDPR, NIS2, DORA, SOC 2, ISO 27001 — **all `is_enabled=True`**), 15 resource types, 7 layer categories, 3 dashboards (overview / workspace / admin) | Insert-if-missing by key. On existing built-in types it **adds new sections and fills missing translations only**; never changes labels, colours, field definitions or admin-added content |
| 3 | `seed_nora_viewpoints` | `seed_viewpoints.py:959-999` | `viewpoint_definitions` | Upserts 67 viewpoints (14 business, 14 applications, 12 technology, 8 beneficiary experience, 8 data, 8 security, 3 strategic alignment; all `status="available"`) | **Overwrites** 11 mutable fields every start. Acceptable: the API exposes viewpoints read-only (`api/v1/viewpoints.py`) |
| 4 | `seed_nora_presets` | `seed_nora_presets.py:496-544` | `saved_reports` | 41 saved reports ("Strategic House - NORA Default", "Service Catalog - NORA Standard", …) | Skips entirely if there is no user. Owner = `select(User).limit(1)` (**no ORDER BY**), `visibility="private"`. Dedup by **name** → a deleted or renamed preset is re-created next start. Runs regardless of profile (TOGAF installs get them too) |
| 5 | `ensure_framework_profile` | `nora_profile.py:8905-8933` | see §3.1 | Applies the NORA profile | see §3.1 |
| 6 | `ensure_bootstrap_admin` | `main.py:954-971`, `services/admin_access.py` | `users` | One `admin` from `TURBO_EA_BOOTSTRAP_ADMIN_*` | Only when no admin exists; never alters existing accounts; invalid password → `RuntimeError` → startup fails |
| 7 | `ensure_instance_id`, `initialize_extensions` | `main.py:1399-1404` | `extensions`, settings | Instance identity, loads already-installed extensions | No extension is auto-installed |
| post | KPI baseline snapshots, one-shot data-quality rescore, upgrade announcement | `main.py:1451-1477` | snapshots, notifications | Not seed content | marker-guarded |

Self-registration is closed in this fork (`api/v1/auth.py:357-373`), so the bootstrap variables (or `python -m app.cli reset-admin-password --create`) are the only ways to get a first administrator. `CLAUDE.md`'s "the first user to register gets admin" is upstream behaviour and stale for this fork.

### 3.1 `SEED_PROFILE=nora`

1. **Purpose.** Turn the framework-neutral metamodel into the NORA / DGA Content Meta Model: add NORA fields, NORA-native types, governance roles, Saudi regulations, the program tracker, DGA maturity domains, and hide non-NORA types.
2. **Functions.** `ensure_framework_profile` → `apply_nora_profile` (`nora_profile.py:8365-8881`) → `apply_architecture_layout` (`321-340`), `nora_program.seed_nora_program` / `seed_practice_checklist`, `maturity.seed_maturity_dimensions` / `retire_legacy_dimensions`, `reference_models.seed_reference_model_starters` (`reference_models.py:633-670`).
3. **Order (passes).** 0 roles → 1 card types → 2 stakeholder roles (+2b data-governance roles) → 3 relation types (+3b `transitionRole`, +3c `usageRole` attributes) → 4 NORA fields (+4h KPI metric options, +4f sectioned fields, +4b/4d subtypes, +4i/4g guarded relabels, hierarchy on GovService/Objective) → 4c Saudi regulations → 4e/4f layer moves → 5 program deliverables + practice checklist → 6 maturity dimensions → 7 RM starters → 8 hide non-NORA types → write settings → **one commit** (`8880`).
4. **Tables.** `roles`, `card_types`, `stakeholder_role_definitions`, `relation_types`, `compliance_regulations`, `ea_program_deliverables` (+ practice checklist rows), `maturity_dimensions`, `reference_models`, `reference_model_items`, `app_settings`.
5–7. **Records (from constants; actual inserts depend on what already exists — *unverified*):**

| Item | Count | Examples |
|---|---|---|
| Roles | 3 | `ea_working_team`, `chief_architect`, `ea_governance_committee` (`8268-8332`) |
| New card types | 4 (of 9 defined; 5 already exist in the base metamodel) | `DataExchange`, `KPI`, `Channel`, `SecurityControl` |
| NORA Alignment fields | up to 172 across 36 types | GovService 18, DataAttribute 16, Application 15, ITComponent 15, … |
| Sectioned fields | up to 21 | ITComponent "Technical Specification" 15, BeneficiaryJourney "Journey Mapping" 6 |
| Relation types | up to 19 (skipped where the type pair is already used) | — |
| Subtypes | e.g. Organization `sector`/`generalDepartment`/`department`/`sectionUnit`; ITComponent 14; Beneficiary `internal`; DataVault `digitalArchive`/`paperArchive` | — |
| Compliance regulations | 4, `is_enabled=True`, `built_in=False` | `nca_ecc`, `ndmo_dm`, `pdpl`, `dga_policy` |
| Program deliverables | 44 (v2 methodology on a fresh install; 42 for v1) | `p1_study_requirements`, `p2_business_scope`, … |
| Practice checklist | 10 | `practice_ea_strategy`, `practice_mandates`, … |
| Maturity dimensions | 8 DGA domains (10 legacy retired once) | `dga_strategic_alignment`, `dga_value_realization`, … |
| Reference models | 2, `status="draft"`, `version="preview"`, 5 items each | `nea_business_preview`, `nea_applications_preview` |
| Hidden types | 16 | `Organization`, `Provider`, `ITComponent`, `SecurityFunction`, `Platform`, `BusinessContext`, `TechCategory`, `Location`, `Journey`, `BeneficiaryPersona`, `Mandate`, `DataDomain`, `DataProduct`, `DataDictionary`, `DataTerm`, `JourneyImprovement` |
| Settings | `frameworkProfile=nora`, `noraProfileVersion=19`, `currency=SAR` if unset | — |

8. **Dependencies.** Needs `seed_metamodel` first (FK on stakeholder roles). Independent of every other flag.
9. **Modules.** Activates nothing. Does not change `bpmEnabled` (default `true`), `ppmEnabled` (default `false`), `grcEnabled` (default `true`), `turboLensEnabled` (default `true`), `governanceMode` (default `false`) — defaults at `api/v1/settings.py:383-416`.
10. **Users / credentials / permissions.** No users. Creates 3 roles and stakeholder-role permission sets.
11. **When.** Fresh install, every start where the stored profile is `togaf` (**promotes it**), and every start where `noraProfileVersion < 19`. Otherwise no-op.
12. **Idempotent.** Yes, by key, per pass.
13. **Overwrites.** Additive. Guarded rewrites only where the stored value still equals the old default (category moves, two labels, NCA description). The layer order is written once (marker). **But** it re-promotes a TOGAF choice the admin made in the UI (F-07), and `nora_profile.py:15-17` documents a narrower behaviour than the code implements.
14. **Production.** Suitable.

### 3.2 `SEED_PROFILE=togaf`

`ensure_framework_profile` does nothing on a fresh install (`nora_profile.py:8921` requires `nora`); `frameworkProfile` is never written, so `/settings/bootstrap` reports `togaf` (`settings.py:416` region, default `"togaf"`). **It does not undo an applied NORA profile** (documented correctly in `deploy/bare-metal/turbo-ea.env.example:73-79`; the root `.env.example:174-175` wording "set SEED_PROFILE=togaf to opt out" is misleading for existing NORA installs). Even under `togaf`, steps 2–4 of §3.0 still create all 60 base types (including the NORA-native building blocks, since the base `TYPES` list imports `seed_nora_*` type modules), the 7 layer categories, 67 NORA viewpoints and 41 NORA presets. Suitable for production; no data content.

### 3.3 `SEED_DEMO`

1. **Purpose.** NexaTech Industries fictional demo.
2–3. **Functions, in order** (`main.py`): `seed_demo_data` (1148) → demo admin block (1163-1179) → `seed_bpm_demo_data` (1182) → `seed_ppm_demo_data` + `ppmEnabled=true` (1197-1225) → `seed_extras_demo_data` (1228) → `seed_security_demo_data` (1245) → `seed_demo_extended` (1259) → `seed_logo_demo_data` (1289) → `seed_workspace_demo_data` (1305) → `seed_executive_demo_data` (1325) → `seed_benefits_demo_data` (1341) → `seed_collab_demo_data` (1381).
4–7. **Tables / records.** Cards, relations, tag groups, ADRs, SoAWs (`seed_demo.py:7780-7957`; skipped and marked done if *any* card exists); 43 BPM processes with diagrams and assessments; PPM status reports/WBS/tasks/budget/cost/risks for 6 named initiatives; 20 comments, 19 stakeholder assignments, 3 diagrams, 4 saved reports, 2 surveys, 8 todos, 6 documents, 8 attachments, 6 bookmarks; 12 compliance findings; 53 brand + 6 house logos; 3 web portals, 2 diagram groups, favourites; executive history; benefits; decision discussions (11-ADR register, SoAW). Exact card and relation totals are printed at runtime — *unverified* statically.
8. **Dependencies.** Base demo must succeed first; later seeders resolve cards by name and silently skip missing ones.
9. **Modules.** Sets `ppmEnabled=true`; executive seeder also sets it.
10. **Users.** `admin@turboea.demo` / `TurboEA!2025` (admin, only if no admin exists, `main.py:1170-1179`); `user1@nexatech.demo` (**admin**), `Sample User 5@`, `Sample User 2@` (bpm_admin), `user1@`, `Sample User 4@` (viewer) — **all with password `123456`** (`seed_demo_extended.py:38-93`); `governance.office@turboea.demo`, `pmo@turboea.demo`, `benefits.owner@turboea.demo`, `finance@turboea.demo` (members, no password); signatory emails `cto@`, `ea@`, `ciso@`, `data-arch@`, `sap-arch@nexatech.demo`.
11–12. Every start; marker-guarded except `seed_demo_extended`, whose sub-seeders guard on data (the sample users guard on the existence of `user1@nexatech.demo`) — deleting those users while `SEED_DEMO=true` re-creates them.
13. Base seed refuses to run when any card exists, so it does not overwrite real data; the later seeders attach to whatever names match.
14. **Not suitable for production.**

### 3.4 `SEED_BPM`

`seed_bpm_demo_data` (`seed_demo_bpm.py:1650+`). Also triggers the demo-admin block (`main.py:1163`). Inserts 43 `BusinessProcess` cards plus BPMN diagrams, elements and assessments, **if no `BusinessProcess` card exists**; relations to NexaTech cards are resolved by name and skipped when absent. Marker `bpm`. Does not toggle `bpmEnabled` (already `true` by default). On a real install with no processes yet it would insert 43 fictional processes. **Not for production.**

### 3.5 `SEED_PPM`

`seed_ppm_demo_data` (`seed_demo_ppm.py:1413-1572`). Also triggers the demo-admin block. Requires `Initiative` cards whose names match 6 NexaTech names; otherwise returns "No matching Initiative cards found" (no marker written, retried every start, harmless). When it runs it sets `ppmEnabled=true` (`main.py:1212-1223`). **Not for production.**

### 3.6 `SEED_SECURITY`

`seed_security_demo_data` (`seed_demo_security.py:342-417`). 12 TurboLens compliance findings plus analysis runs against Applications / IT Components looked up by NexaTech name; skipped and marked if any finding exists. No users, no module toggles. **Not for production.**

### 3.7 `SEED_NORA`

1. **Purpose.** A fictional Saudi government landscape ("Demo Ministry of Commerce") plus every NORA showcase feature.
2–3. **Functions, in order:** optional `reset_nora_demo_data` (`seed_demo_nora.py:1135-1217`) → `seed_nora_demo_data` (`990+`, **calls `apply_nora_profile` itself**, so it forces NORA even with `SEED_PROFILE=togaf`) → `seed_nora_validated` (`seed_nora_validated.py:1491`) → `seed_strategic_house_and_maturity` (`seed_strategic_house_maturity.py:501`) → `seed_reference_models` (`seed_reference_models.py:788`) → `seed_nora_grc` (`seed_nora_grc.py:902`) → **`seed_saudi_ea_catalog`** (`seed_saudi_ea_catalog.py:40`) → `seed_nora_landscape_fill` → `seed_nora_viewpoint_fill` → `seed_nora_portals` → *(after the SEED_DEMO block)* `seed_executive_demo_data` → `seed_benefits_demo_data` → `seed_nora_governance`.

| Seeder | Guard | Records (from constants; *unverified* totals) | Category |
|---|---|---|---|
| `seed_nora_demo_data` | card `GovService` named marker | 83 cards (Application 9, BusinessCapability 8, OrganizationalUnit 7, …), 84 relations, 6 program-deliverable progress updates, 1 improvement opportunity, 1 draft SoAW "EA Project Strategy 1447H" | Fictional |
| `seed_nora_validated` | card `GovService` "Issue Commercial Registration" | ~60 cards per `main.py:1003` (10 each of applications, services, channels, journeys, personas, capabilities, processes, exchanges, data objects, interfaces, IT components, KPIs, pillars; 5 objectives, 5 policies), 5 principles, 5 ADRs | Fictional |
| `seed_strategic_house_and_maturity` | Pillar "Digital Innovation & Technology" | 6 pillars, objectives, 5 initiatives, 5 maturity assessments × 8 = 40 scores; **writes `noraVision` / `noraMission` unconditionally** | Fictional |
| `seed_reference_models` | per RM key / card name | 6 **published** RMs (BRM 107, ARM 16, DRM 27, TRM 23, BXRM 14, SRM 21 items), **demotes any already-published RM of the same domain**, plus fictional inventory cards with RM codes | Illustrative / fictional |
| `seed_nora_grc` | first risk / first decision title | 10 risks, 18 compliance findings, 10 ADRs | Fictional |
| `seed_saudi_ea_catalog` | per `catalogue_id` / source `code` | 22 principles, 36 standards, 113 links, 55 sources (§5) | Reference |
| `seed_nora_landscape_fill` | Platform "National Digital Government Platform" | 5 each of platforms, providers, personas, channels, policies, security controls, tech categories, business contexts, journeys, processes (with BPMN flows); 83 relations | Fictional |
| `seed_nora_viewpoint_fill` | Beneficiary "Private Sector Establishments" | ~70 cards across 15 types, 118 relations, 1 ADM workspace | Fictional |
| `seed_nora_portals` | per slug | **1 published, `access_mode="public"` portal per visible card type + 1 "Strategic House" hub** | Security-sensitive |
| `seed_executive_demo_data` | marker `executive` | status reports, KPI targets/values, governance history over **any active Initiative**; sets `ppmEnabled=true`; users `governance.office@`, `pmo@turboea.demo` | Fictional |
| `seed_benefits_demo_data` | marker `benefits` | benefits, actuals, allocations, assessments on the first 4 Initiatives found; users `benefits.owner@`, `finance@turboea.demo` | Fictional |
| `seed_nora_governance` | marker `nora_governance` | sets `governanceMode=true` if unset; **submits and approves every current Draft card of 13 types**, leaves 2 Applications + 1 GovService in review, rejects 1 Policy; advances 2 program deliverables; users `chief.architect@`, `ea.committee@turboea.demo` (no password, real roles) | Fictional, acts on real data |

8. **Dependencies.** Implicitly needs a user for portal ownership; executive / benefits / governance need Initiatives or GovService cards — "whichever landscape is present" (`main.py:1321-1324`).
9. **Modules.** Enables PPM and governance mode; publishes portals.
10. **Users.** 4–6 `@turboea.demo` accounts without passwords (cannot sign in; two of them hold the `chief_architect` and `ea_governance_committee` roles).
11–12. Every start while true. Only the last three seeders use durable markers; the rest guard on **one sentinel card name** or per-item natural keys, so renaming or deleting a sentinel re-seeds the whole block, and deleting a principle, a portal, an RM or an RM demo card re-creates it next start.
13. Overwrites vision/mission; demotes published RMs; approves real Draft cards; attaches executive/benefits history to real Initiatives.
14. **Not suitable for production.**

### 3.8 `RESET_DB` and `RESET_NORA_DEMO`

* `RESET_DB` (`main.py:846-854`): `Base.metadata.drop_all` + `create_all` on **every** start while true. No confirmation. `check-config` reports it as FAIL (`install_check.py:156-158`), but only the bare-metal unit runs `check-config` (`turbo-ea-backend.service:46`); the Docker image starts `uvicorn` directly (`Dockerfile:82`).
* `RESET_NORA_DEMO` (`seed_demo_nora.py:1135-1217`): deletes `Card` rows matching any of the 83 demo `(name, type)` pairs — **including a real card that happens to share a name and type** — deletes the SoAW and opportunity by title, and **resets the six program deliverables `p1_*`/`p2_business_*` to `notStarted` with empty evidence, whatever the organization recorded there**. Repeats on every start while true; the code comment at `config.py:129` calls this "safe to leave on", the bare-metal template correctly says otherwise.

---

## 4. NORA framework detail — what `SEED_PROFILE=nora` (others false) gives you

Legend: **Available** = the feature/type exists in the UI; **Enabled** = the module toggle is on; **Populated** = records are created.

| Area | Available | Enabled | Populated by this config | Notes |
|---|---|---|---|---|
| Architecture layers | Yes | — | 7 categories | Strategy, Business, Beneficiary Experience, Application, Data, Technology, Security |
| Card types | Yes | — | 64 types, 48 visible | 16 hidden (§3.1) |
| Extended attributes | Yes | — | up to 172 + 21 fields | weight 0 for data quality (`nora_profile.py:28-30`) |
| Relationship definitions | Yes | — | 254 + up to 19 | NORA relation types are skipped where the pair is already modelled |
| Strategic house | Yes (report, Vision/Mission/Pillar/Objective types) | — | **No** | Vision/mission text empty; no portal hub |
| Organizational hierarchy | `OrganizationalUnit` (hierarchical) | — | No | Saudi hierarchy subtypes were added to the **hidden** `Organization` type, not to `OrganizationalUnit` (F-15) |
| Government services | `GovService` + 18 fields | — | No | |
| Business capabilities | Yes | — | No | Capability catalogue import available |
| Business processes / BPM & BPMN | Yes | **BPM on by default** | No processes/diagrams | |
| Beneficiary experience | Beneficiary, Persona, BeneficiaryJourney, Phase, Step, Channel | — | No | |
| Application architecture | Application, ApplicationModule, ApplicationFunction, Interface | — | No | |
| Data architecture / NDMO | DataObject, DataAttribute, DataExchange, DataVault + NDMO classification fields | — | No | `ndmo_dm` and `pdpl` regulations enabled |
| Technology architecture | 11 types (Datacenter … License) | — | No | |
| Security architecture | 4 types | — | No | `nca_ecc` regulation enabled |
| Architecture principles | Yes (`showPrinciplesTab` default true) | — | **No** | catalog needs SEED_NORA or manual load |
| Architecture standards | Yes | — | **No** | same |
| Reference sources | Yes (authoritative source register) | — | **No** | same |
| Reference models | Yes | — | 2 draft previews (5 items each) | no published RM |
| Viewpoints | Yes | — | 67 definitions | |
| Saved-report presets | Yes | — | 41, private, owned by the first user found, from the 2nd start | |
| ABB / SBB | Represented as card types; no dedicated building-block entity found (only mentioned in `seed_demo.py`) | — | — | |
| ADM workspace | Yes (`models/adm.py`) | — | No | |
| Architecture governance | Roles + approval chain | `governanceMode` **off** | 3 roles | |
| Maturity assessments | Yes | — | 8 dimensions, no assessments | |
| PPM | Yes | **off** | No | |
| Benefits management | Yes | — | No | |
| GRC | Yes | **on** | 10 regulations (6 EU/international + 4 Saudi), no risks/findings | consider disabling EU-specific regulations |
| Executive dashboards | Yes | — | No history | |
| Web portals | Yes | — | **None** | |
| Reports / templates | Yes | — | presets only | |
| Users / roles / permissions | Yes | — | 4 base + 3 NORA roles; bootstrap admin only | self-registration closed |

---

## 5. The Saudi EA reference catalog

**Files.** `backend/app/services/seed_saudi_ea_catalog.py` (190 lines), `backend/app/services/data/saudi_ea_catalog.json`, source markdown `Saudi_Government_EA_Principles_and_Standards.md` (repository root). Tables: `ea_principles`, `standards`, `standard_principles`, `authoritative_sources`.

### 5.1 Principles (22)

P-01 Public Value and Strategic Alignment · P-02 Business-Led and Capability-Oriented Architecture · P-03 Beneficiary-Centric and Journey-Led Services · P-04 Digital-First, Mobile-First, Inclusive and Accessible · P-05 Whole-of-Government Collaboration and Shared Platforms · P-06 Reuse Before Acquire, Acquire Before Build · P-07 Once-Only Data Collection and Authoritative Sources · P-08 Data Is a Governed Enterprise Asset · P-09 Data Sharing and Interoperability by Design · P-10 API-First and Contract-Based Integration · P-11 Privacy by Design and Data Minimization · P-12 Security by Design and Continuous Compliance · P-13 Identity-Centric Least Privilege and Zero Trust · P-14 Cloud-First, Workload-Fit and Sovereignty-Aware · P-15 Resilience, Continuity and Recoverability by Design · P-16 Modularity, Loose Coupling and Portability · P-17 Open Standards and Technology Neutrality · P-18 Standardization, Lifecycle and Technical-Debt Management · P-19 Quality, Performance, Observability and Service Management · P-20 DevSecOps, Automation and Software Supply-Chain Integrity · P-21 Responsible AI and Human Accountability · P-22 Governed Decisions, Traceability and Controlled Exceptions.

### 5.2 Standards (36)

S-01 NORA-Aligned Architecture Lifecycle and Stage Gates · S-02 Architecture Descriptions, Viewpoints and Modeling · S-03 Standards Lifecycle, Conformance and Waivers · S-04 Architecture Decision Records and End-to-End Traceability · S-05 Government Service and Business Capability Classification · S-06 Business Process Modeling · S-07 Beneficiary Journey and Service Design · S-08 Accessibility and Government Design System · S-09 Arabic-Primary, Bilingual and RTL-Compatible Experience · S-10 Shared-Service and Reuse Assessment · S-11 Modular Application Architecture · S-12 API-First and OpenAPI Contracts · S-13 Approved National Data-Sharing Channels · S-14 API Identity, Authentication and Authorization · S-15 API Lifecycle, Compatibility and Service Levels · S-16 Interchange Formats and Semantic Conventions · S-17 Data Ownership and Authoritative Sources · S-18 Metadata, Data Dictionary and Lineage · S-19 Data Quality Management · S-20 Data Classification, Handling, Retention and Disposal · S-21 Privacy Engineering and Impact Assessment · S-22 Master and Reference Data Management · S-23 Cloud Placement, Sovereignty and Landing-Zone Controls · S-24 Technology Standards and Product Lifecycle · S-25 Open Standards, Portability and Exit · S-26 Free and Open-Source Software Assessment · S-27 NCA Cybersecurity Baseline and Architecture Mapping · S-28 Encryption and Secure Transport · S-29 Identity, Least Privilege and Zero-Trust Access · S-30 Secure SDLC, DevSecOps and Software Supply Chain · S-31 Logging, Auditability and Observability · S-32 Service Ownership, SLOs and Operational Management · S-33 Business Continuity, Backup and Disaster Recovery · S-34 Software Quality Model and Testing · S-35 Responsible AI Lifecycle and Impact Assessment · S-36 Government Generative-AI Use and Data Handling.

Each standard carries a domain and an adoption status (e.g. "Mandatory", "Conditional mandatory", "Preferred default; mandatory for strategic platforms").

### 5.3 Authoritative sources (55)

* **28 Saudi** (SA-01 … SA-28): DGA 16 (Digital Transformation Basic Standards v4.0; NORA Guideline Issue 1.0; NEA Methodology implementation guideline; Digital Government Policies v2.0; Regulatory Framework; IT Governance Controls; Whole-of-Government Platforms Controls; Domain/Platform registration controls; API Guideline; Cloud Adoption; Government Design System; Web Accessibility; SDLC; DevOps; Quality Testing; OSS Adoption), NCA 5 (ECC 2:2024, CCC 2:2024, DCC 1:2022, CSCC 1:2019, regulatory register), SDAIA/NDMO 5 (Data Management & PDP Standards, Data Sharing Policy v0.2, AI Ethics Principles, AI Adoption Framework, GenAI Guidelines), PDPL and its Implementing Regulations.
* **27 international** (INT-01 … INT-27): ISO/IEC/IEEE 42010, ArchiMate 3.2, BPMN 2.0.2, ISO/IEC 27001/27002/27701/27031/20000-1/25010/8000/11179/42001/23894, ISO 22301/31000/8601, WCAG 2.2, OpenAPI 3.1.1, OAuth 2.0, OIDC Core, TLS 1.3, NIST SP 800-207/800-218/AI RMF, Unicode, JSON RFC 8259, RFC 9457, RFC 8725.
* Every source has a URL and a title; most titles carry a version (e.g. "Version 4.0", "ECC 2:2024"). Several do not (SA-05, SA-06, SA-07, SA-09, SA-10, SA-21, INT-21).

### 5.4 Relationships

* Standard → principle links (`linked_principles`): **113**, the only side the seeder writes (`seed_saudi_ea_catalog.py:146-156`).
* Principle → standard (`linked_standards`) exists in the JSON but is **not loaded**, and disagrees with the standards side: **21** standard→principle links with no mirror and **11** principle→standard links with no mirror (e.g. S-09→P-17 one-sided; P-05→S-12 one-sided).
* Principles and standards both carry `source_ids`; all referenced codes exist in the register. **SA-08** (domain/platform registration controls) is registered but referenced by nothing.

### 5.5 Provenance and reliability

* **Internally generated** synthesis, authored in this fork (git history above), not a copy of a DGA publication. The cited documents are real public authorities; the principle and standard wording is the fork's.
* The JSON's own notes flag uncertainty: SA-03 "confirm applicability and latest downloadable version before formal approval"; SA-06 "verify the current control text"; SA-17 "use the current official version"; SA-22 "confirm current version"; INT-22 "a replacement edition is under development as of July 2026".
* **URLs were not fetched in this review** — whether each link resolves, and whether each cited version is current, is *unverified*. Some versions are likely to age (Data Sharing Policy "Version 0.2 (2024)", DCC 1:2022, CSCC 1:2019).
* Nothing in the code checks the catalog against an official source; references to NORA / DGA / NDMO / NCA do not by themselves establish compliance.

### 5.6 Independent installation and overwrite behaviour

* The seeder needs no cards, no profile and no other seeder; it only needs the tables, which always exist. **Coupling to fictional data is only in `main.py` (it sits inside `if settings.SEED_NORA:`).**
* It never updates or deletes: rows are matched by `catalogue_id` / `code` and skipped when present. An admin's edits to a seeded principle survive; **a deleted principle or standard is re-created on the next run**; a corrected text in a later JSON release never reaches an install that already has the row.
* `seed_nora_validated` (also SEED_NORA) adds 5 more principles without `catalogue_id`; they would coexist with P-01…P-22.

---

## 6. Dependencies between seeds

### 6.1 Dependency matrix

| Seed | Invokes | Needs existing cards | Needs profile | Activates modules | Silently skips when | Runs every start | Marker |
|---|---|---|---|---|---|---|---|
| `seed_metamodel` | categories, dashboards | — | — | — | — | **always** | key-based |
| `seed_nora_viewpoints` | — | — | — (even on TOGAF) | — | — | **always** | upsert |
| `seed_nora_presets` | — | — | — (even on TOGAF) | — | no user exists | **always** | name |
| `ensure_framework_profile` | `apply_nora_profile` | — | `SEED_PROFILE=nora` | — | profile `nora` at v19 | **always** | version |
| bootstrap admin | — | — | — | — | admin exists | **always** | — |
| `SEED_NORA` core | `apply_nora_profile` | — | forces NORA | — | sentinel present | while flag | sentinel card |
| `SEED_NORA` supplementary (7) | — | some (RM demo cards, viewpoint fill) | — | publishes portals | sentinel/key present | while flag | sentinel / key |
| `seed_saudi_ea_catalog` | — | — | — | — | all keys present | while `SEED_NORA` | `catalogue_id` |
| `SEED_DEMO` base | — | refuses if any card exists | — | — | any card exists | while flag | `base` |
| demo admin block | — | — | — | — | admin exists | while DEMO/BPM/PPM | — |
| `SEED_BPM` | — | NexaTech names (optional) | — | — | any BusinessProcess exists | while DEMO/BPM | `bpm` |
| `SEED_PPM` | — | 6 NexaTech Initiatives | — | `ppmEnabled` | names missing | while DEMO/PPM | `ppm` |
| `SEED_SECURITY` | — | NexaTech names | — | — | any finding exists | while DEMO/SECURITY | `security` |
| extras, extended, logos, workspace, collab | — | NexaTech names | — | — | names missing | while DEMO | mixed (extended: data-guard) |
| executive | — | **any** active Initiative | — | `ppmEnabled` | no Initiative | while DEMO/NORA | `executive` |
| benefits | — | **any** Initiative | — | — | no Initiative | while DEMO/NORA | `benefits` |
| `seed_nora_governance` | — | **any** GovService; acts on all Draft cards of 13 types | — | `governanceMode` | no GovService | while NORA | `nora_governance` |

### 6.2 Execution flow

```mermaid
flowchart TD
    A[Container / service start] --> L[pg advisory startup lock]
    L --> R{RESET_DB?}
    R -- true --> RD[drop_all + create_all + stamp<br/>EVERY start]
    R -- false --> M{alembic_version?}
    M -- none --> CA[create_all + stamp head]
    M -- older --> UP[alembic upgrade + create_all<br/>data migrations run here only]
    M -- head --> CA2[create_all for new tables]
    RD & CA & UP & CA2 --> S1[seed_metamodel<br/>ALWAYS]
    S1 --> S2[seed_nora_viewpoints<br/>ALWAYS, upsert]
    S2 --> S3[seed_nora_presets<br/>ALWAYS, skips if no user]
    S3 --> P{SEED_PROFILE=nora and<br/>stored profile none/togaf<br/>or version lt 19?}
    P -- yes --> AP[apply_nora_profile]
    P -- no --> B
    AP --> B[bootstrap admin<br/>only if no admin]
    B --> N{SEED_NORA?}
    N -- yes --> RN{RESET_NORA_DEMO?}
    RN -- yes --> RND[delete demo cards by name/type<br/>reset 6 deliverables]
    RN -- no --> ND
    RND --> ND[seed_nora_demo_data<br/>calls apply_nora_profile]
    ND --> NV[validated] --> SH[strategic house + maturity] --> RM[reference models<br/>publish 6 RMs] --> GRC[nora GRC] --> CAT[Saudi EA catalog] --> LF[landscape fill] --> VF[viewpoint fill + ADM] --> PO[public portals]
    N -- no --> D
    PO --> D{SEED_DEMO?}
    D -- yes --> DB[NexaTech base]
    D -- no --> DA
    DB --> DA{DEMO or BPM or PPM?}
    DA -- yes --> ADM[demo admin<br/>admin@turboea.demo]
    DA -- no --> BP
    ADM --> BP{DEMO or BPM?} -- yes --> BPM[BPM demo]
    BP -- no --> PP
    BPM --> PP{DEMO or PPM?} -- yes --> PPM[PPM demo + ppmEnabled]
    PP -- no --> X
    PPM --> X{SEED_DEMO?} -- yes --> EX[extras]
    X -- no --> SC
    EX --> SC{DEMO or SECURITY?} -- yes --> SEC[security findings]
    SC -- no --> E2
    SEC --> E2{SEED_DEMO?} -- yes --> EXT[extended: 5 users pw 123456<br/>logos, workspace]
    E2 -- no --> EXE
    EXT --> EXE{DEMO or NORA?} -- yes --> EXEC[executive + benefits<br/>on ANY initiatives]
    EXE -- no --> G
    EXEC --> G{SEED_NORA?} -- yes --> GOV[governance cycle<br/>approves ALL Draft cards of 13 types]
    G -- no --> C
    GOV --> C{SEED_DEMO?} -- yes --> COL[decision collab]
    C -- no --> EXTN
    COL --> EXTN[instance id + extensions] --> SERVE[serve requests]
```

### 6.3 Unnecessary coupling

1. The **Saudi EA catalog** (reference data) is reachable only through `SEED_NORA` (fictional data + public portals).
2. **Executive, benefits and governance** seeders run on "whichever landscape is present", so they couple fictional history to real cards.
3. `seed_reference_models` mixes reusable reference-model hierarchies with fictional inventory cards and *publishes* them.
4. NORA viewpoints and presets run unconditionally, even on TOGAF installs.
5. `SEED_BPM`/`SEED_PPM` create a demo administrator as a side effect.

---

## 7. Production versus demonstration content matrix

| Content | Producer | Classification | Production? |
|---|---|---|---|
| Schema, alembic stamp | startup | Essential initialization | Yes |
| 60 types, 254 relation types, 7 layers, stakeholder roles | `seed_metamodel` | Framework / metamodel | Yes |
| `admin`/`bpm_admin`/`member`/`viewer` roles | `seed_metamodel` | Essential / security-sensitive | Yes |
| 6 EU/international regulations (enabled) | `seed_metamodel` | Reference data | Yes, review which to keep enabled |
| Resource types, dashboards | `seed_metamodel` | Templates / presets | Yes |
| 67 viewpoints | `seed_nora_viewpoints` | Reference data | Yes |
| 41 NORA saved reports | `seed_nora_presets` | Reusable templates | Yes, ownership/visibility questionable |
| NORA fields, 4 types, subtypes, 19 relation types | `apply_nora_profile` | Framework configuration | Yes |
| 3 NORA governance roles | `apply_nora_profile` | Framework / security-sensitive | Yes, review permissions |
| 4 Saudi regulations | `apply_nora_profile` | Saudi regulatory content (internally worded scanner prompts) | Yes, after review |
| 44 program deliverables, 10 practice checklist items | `apply_nora_profile` | Framework / templates | Yes |
| 8 DGA maturity domains | `apply_nora_profile` | Saudi regulatory reference | Yes |
| 2 draft kit-preview RMs | `apply_nora_profile` | Sample configuration | Yes (draft, harmless) |
| `currency=SAR` | `apply_nora_profile` | Sample configuration | Yes |
| Bootstrap admin | env | Essential / security-sensitive | Yes |
| 22 principles, 36 standards, 55 sources | `seed_saudi_ea_catalog` | Saudi regulatory / reference (internally authored) | Yes, after review — but only reachable via SEED_NORA |
| 6 published RMs (BRM/ARM/DRM/TRM/BXRM/SRM) | `seed_reference_models` | Illustrative "generic-enterprise" reference models + fictional cards | No as-is |
| NORA demo cards, validated landscape, fills, strategic house, GRC examples, ADM workspace | SEED_NORA seeders | Fictional demonstration data | No |
| Public portals per type | `seed_nora_portals` | Security-sensitive sample configuration | No |
| Executive / benefits history, governance cycle | SEED_DEMO/NORA | Fictional data acting on real data | No |
| `@turboea.demo` / `@nexatech.demo` accounts | demo seeders | Test data / security-sensitive | No |
| NexaTech landscape, BPM, PPM, security findings, extras, logos, workspace, collab | SEED_DEMO/BPM/PPM/SECURITY | Fictional demonstration data | No |
| `RESET_DB`, `RESET_NORA_DEMO` | env | Test / destructive operations | No |

---

## 8. Security and data integrity findings

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| F-01 | **High** (Critical once real data exists) | `SEED_NORA` publishes an unauthenticated (`access_mode="public"`, `is_published=True`) catalogue portal for **every visible card type** plus a hub, and re-creates any missing one on every start. Public endpoints return the cards of that type to anyone with the slug. | `seed_nora_portals.py:39-131`; `models/web_portal.py:28,38`; `api/v1/web_portals.py:819, 1001` |
| F-02 | **High** | `SEED_NORA` / `SEED_DEMO` executive, benefits and governance seeders act on **any** Initiatives / Draft cards: approve every current Draft card of 13 types through the governance chain using demo reviewer accounts, add status reports and benefits to real initiatives, enable `governanceMode` and `ppmEnabled`. | `seed_nora_governance.py:46-60,145-247`; `seed_demo_executive.py:134-174`; `seed_demo_benefits.py:82-90`; `main.py:1321-1376` |
| F-03 | **High** | `SEED_DEMO` creates an administrator and four users with password `123456`, bypassing the password policy (≥10 chars, uppercase, digit). Guarded by data, not a marker: deleting them while the flag is on re-creates them. | `seed_demo_extended.py:38-93` (password at `:85`) |
| F-04 | **High** | `SEED_DEMO`/`SEED_BPM`/`SEED_PPM` create `admin@turboea.demo` with the published password `TurboEA!2025` when no admin exists (e.g. bootstrap not configured). | `main.py:1163-1179` |
| F-05 | **High** | `RESET_NORA_DEMO` deletes real cards whose `(name, type)` matches a demo card, and resets six catalogue deliverables to `notStarted`/no evidence regardless of who recorded progress — on every start while true. Code comment calls it safe to leave on. | `seed_demo_nora.py:1135-1217`; `config.py:126-131` |
| F-06 | **High** | `RESET_DB=true` drops every table on every start. Docker deployments have no pre-start guard (the bare-metal unit runs `check-config`, the image does not). | `main.py:846-854`; `Dockerfile:82`; `install_check.py:156-158` |
| F-07 | Medium | An admin's switch to TOGAF (`PATCH /settings/framework-profile`) is undone on the next restart while `SEED_PROFILE=nora` (default). Module docstring says the env var applies only to installs with no stored choice. | `nora_profile.py:8921-8927` vs `:15-17`; `settings.py:563-592` |
| F-08 | Medium | Sentinel-based guards: most SEED_NORA seeders decide "already ran" from one card name; renaming or deleting it re-seeds the whole block (duplicates). Violates the repository's own rule in `.claude/rules/settings-and-seed.md`. | `seed_nora_validated.py:1505-1511`; `seed_strategic_house_maturity.py:519-524`; `seed_nora_landscape_fill.py:705-716`; `seed_nora_viewpoint_fill.py:470-484`; `seed_demo_nora.py:985-995` |
| F-09 | Medium | Saudi catalog only installable through `SEED_NORA`; deleted entries come back while the flag stays on; catalog corrections never update existing rows (no catalog version). | `main.py:1075-1089`; `seed_saudi_ea_catalog.py:54-114` |
| F-10 | Medium | Catalog content is internally authored; 32 asymmetric principle↔standard links; only the standards side is loaded; one unused source; self-declared unverified versions. | §5 |
| F-11 | Medium | `seed_reference_models` publishes 6 illustrative RMs and **demotes** an organization's already-published RM of the same domain; creates fictional inventory cards; docstring counts are stale (says 8 BRM items, constant has 107). | `seed_reference_models.py:1-12, 788-975` |
| F-12 | Medium | NORA presets: always seeded with no flag; owned by an arbitrary first user (no `ORDER BY`); private; absent after the first start (bootstrap admin is created later in the same start); re-created when deleted or renamed. | `seed_nora_presets.py:496-544`; `main.py:940-971` |
| F-13 | Medium | Strategic-house seeder overwrites `noraVision` / `noraMission` unconditionally. | `seed_strategic_house_maturity.py:526-537` |
| F-14 | Low | Seed failures: always-on seeders and every `SEED_DEMO`/`BPM`/`PPM`/`SECURITY` seeder and `seed_nora_demo_data` are not wrapped — an exception aborts startup and the container restart-loops while the flag is set. The SEED_NORA supplementary seeders are wrapped and only log, so a partial NORA seed passes silently. Each seeder commits its own transaction (rolled back by session close on error). | `main.py:940-950, 991-1001, 1148-1393` vs `1008-1145` |
| F-15 | Low | Saudi organizational-hierarchy subtypes (sector / general department / department / section) are added to `Organization`, which the NORA profile hides; the visible `OrganizationalUnit` has no subtypes. ITComponent's 14 subtypes and 15 technical fields likewise land on a hidden type. | `nora_profile.py:114-119, 3831+, 8667-8683` |
| F-16 | Low | `SEED_BPM` alone inserts 43 fictional processes into any install without processes; `SEED_SECURITY` inserts findings against cards found by name. | `seed_demo_bpm.py:1650-1700`; `seed_demo_security.py:345-360` |
| F-17 | Low | All 10 compliance regulations (6 EU/international + 4 Saudi) start enabled. | `seed.py:10737-10748`; `nora_profile.py:8755-8759` |
| F-18 | Info | Profile version (19) is the only seed versioning; catalog, viewpoints, presets, demo data carry none. Fresh databases use `create_all` while upgrades use data migrations — two paths for the same defaults. | `main.py:873-909` |
| F-19 | Info | `CLAUDE.md` still states the first registered user becomes admin; this fork closes registration. | `api/v1/auth.py:357-373` |

**Positive controls observed:** startup advisory lock prevents concurrent seeding; bootstrap admin never modifies existing accounts and validates the password; demo base seeder refuses to run on a non-empty card table; `apply_nora_profile` is additive and guards its rewrites; demo seeders since 2.38.2 use durable markers; `check-config` and `demo-data-report` CLI commands exist.

---

## 9. Deployment configuration findings

| File | `RESET_DB` | `RESET_NORA_DEMO` | `SEED_DEMO`/`BPM`/`PPM` | `SEED_SECURITY` | `SEED_NORA` | `SEED_PROFILE` | Bootstrap admin | Notes |
|---|---|---|---|---|---|---|---|---|
| `docker-compose.yml` (root, upstream) | ✓ (`:48`) | ✗ | ✓ (`:49-51`) | ✗ | ✗ | ✗ (backend default `nora`) | ✗ | Pulls `ghcr.io/vincentmakes/turbo-ea/*` (upstream images — whether they contain this fork's NORA code is *unverified*); port `8920`; with registration closed and no bootstrap variables, the first admin needs `python -m app.cli reset-admin-password --create` |
| `deploy/docker/compose.yml` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ `nora` | ✓ | Builds from source (`pull_policy: build`, context `../..`); gateway `127.0.0.1:${TURBO_EA_HOST_PORT:-18920}`; forces `X-Forwarded-Proto: https`; requires `TURBO_EA_PUBLIC_URL` |
| `deploy/docker/compose.database.yml` | — | — | — | — | — | — | — | Adds `db` (Postgres 18 image built from `Dockerfile` target `db`), sets `POSTGRES_HOST=db` |
| `deploy/docker/compose.external-db.yml` | — | — | — | — | — | — | — | Attaches backend to an external network |
| `deploy/docker/compose.coolify.yml` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ `nora` | ✓ | Same as `compose.yml` for seeds |
| `deploy/docker/.env.example` | — | — | — | — | — | `nora` | ✓ | Demo flags omitted (compose defaults them to `false`) |
| `.env.example` (root) | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ | ✗ | Documents `SEED_NORA` but root compose does not pass it; "togaf to opt out" wording misleading |
| `deploy/bare-metal/turbo-ea.env.example` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | All variables reach the process via `EnvironmentFile=` (`turbo-ea-backend.service:40`); `check-config` runs before start (`:46`) |

**Against your intended deployment** (Ubuntu, Docker Compose, dedicated PostgreSQL container, NORA, real data, HTTP on 8080, source removed after build):

1. **Use `deploy/docker/compose.yml` + `compose.database.yml`**, not the root file: only it builds this fork and passes every seed and bootstrap variable.
2. **HTTP on 8080 needs a deviation.** The shipped gateway listens on `127.0.0.1:18920` and sends `X-Forwarded-Proto: https`; `_is_secure_request` (`api/v1/auth.py:50-59`) then sets the auth cookie `Secure`, which browsers do not return over plain HTTP from a non-localhost address. Expected result: sign-in appears to succeed and the next request is unauthenticated (*derived from code; not run*). Options are an HTTPS proxy in front (what the stack is designed for) or a local override of the port binding and `NGINX_FORWARDED_PROTO`. Plain HTTP for real government data also exposes credentials and session cookies on the network.
3. **Removing the source.** Compose files live in the repository and use `pull_policy: build` with `context: ../..`. Keep the three compose files and the env file outside the checkout, and expect `docker compose up` to attempt a rebuild; how `pull_policy: build` behaves when the context is missing but the tagged image exists is *unverified* — test before deleting the source, or change the policy in a kept copy.
4. **Running a reference seeder after the source is gone: possible.** The backend image contains `/app/app` (all seed modules), `/app/app/services/data/saudi_ea_catalog.json`, `alembic/` and the CLI (`Dockerfile:21, 38-41`); `.dockerignore`'s `data/` and `backend/data/` patterns are anchored to their paths and do not exclude `backend/app/services/data/` (*static reading; image not built*). `scripts/seed_extras.py` is **not** in the image. There is no CLI command for seeding; it would be a `docker compose exec backend python -c …` call (§10).

---

## 10. Recommended production configuration (currently supported variables only)

`deploy/docker/.env.production` (kept outside the checkout, `chmod 600`):

```
DEPLOY_TAG=<git rev-parse --short HEAD>
TURBO_EA_PUBLIC_URL=https://<your-host>          # see §9.2 for plain HTTP
TURBO_EA_HOST_PORT=8080                          # binds 127.0.0.1 only
POSTGRES_HOST=db
POSTGRES_PORT=5432
POSTGRES_DB=turboea
POSTGRES_USER=turboea
POSTGRES_PASSWORD=<strong random>
SECRET_KEY=<python3 -c "import secrets; print(secrets.token_urlsafe(64))">
TURBO_EA_BOOTSTRAP_ADMIN_EMAIL=<real admin email>
TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD=<10+ chars, upper, digit>   # blank it after first sign-in

SEED_PROFILE=nora
RESET_DB=false
RESET_NORA_DEMO=false
SEED_DEMO=false
SEED_BPM=false
SEED_PPM=false
SEED_SECURITY=false
SEED_NORA=false
```

(The last seven lines are already the compose defaults; writing them out documents intent.)

After the first sign-in: restart once so the 41 NORA presets are created (they need an existing user); remove the bootstrap password; in Admin → GRC review which of the 10 regulations should stay enabled; decide on `governanceMode` and PPM.

**Loading only the Saudi catalog without `SEED_NORA`** (not run in this review; it writes to the database, so it needs your approval and a backup first):

```
docker compose -f deploy/docker/compose.yml -f deploy/docker/compose.database.yml --env-file <env> exec backend \
  python -c "import asyncio; from app.database import async_session; from app.services.seed_saudi_ea_catalog import seed_saudi_ea_catalog; exec('async def m():\n async with async_session() as db:\n  print(await seed_saudi_ea_catalog(db))'); asyncio.run(m())"
```

It inserts 22 principles, 36 standards, 113 links and 55 sources once, and touches nothing else.

---

## 11. Proposed future improvements (not existing functionality)

Checked first for existing equivalents: there is **no** flag, CLI command or admin endpoint today for the catalog, reference models, portals, presets, ADM or strategic-house templates. Module activation already exists as admin settings (`bpmEnabled`, `ppmEnabled`, `grcEnabled`, `turboLensEnabled`, `governanceMode` — `settings.py:383-416`), so **no new activation flags are recommended for PPM, BPM or GRC**.

Proposed layering:

| Layer | Contents | Trigger |
|---|---|---|
| 1. Essential initialization | schema, roles, base metamodel, categories, dashboards, bootstrap admin | always (as today) |
| 2. Framework configuration | `SEED_PROFILE` (`nora`/`togaf`), NORA fields/types/roles/regulations/program/maturity, viewpoints | `SEED_PROFILE`; respect an admin's stored choice |
| 3. Production reference catalogs | Saudi principles/standards/sources; reference-model hierarchies (as **draft**, never published automatically, no cards) | one new opt-in, e.g. `SEED_NORA_REFERENCE=true`, plus a CLI command `python -m app.cli seed-reference [--catalog] [--reference-models]`; versioned, marker-guarded, never re-creates deleted rows |
| 4. Module activation | existing admin settings | none new |
| 5. Reusable templates | NORA presets (shared, admin-owned, marker-guarded) | part of layer 2 |
| 6. Fictional demonstration | everything else in `SEED_NORA`, `SEED_DEMO`, `SEED_BPM`, `SEED_PPM`, `SEED_SECURITY`; portals created unpublished or SSO-only | existing flags |
| 7. Test / reset | `RESET_DB`, `RESET_NORA_DEMO` | existing flags with stronger guards |

Candidate flags evaluated: a **single** reference flag (or CLI) covers principles, standards, sources and reference models; separate flags for viewpoints and presets are unnecessary (they are profile metadata); separate flags for ADM, strategic-house and governance templates are unnecessary unless real template content (not fictional records) is written for them; portals should never be auto-published.

---

## 12. Prioritized source-code changes (for approval; none made)

1. **Decouple the Saudi catalog** from `SEED_NORA`: an opt-in reference flag and/or a `seed-reference` CLI subcommand; marker-guarded so deleted rows stay deleted. (F-09)
2. **Stop `SEED_NORA` publishing public portals**: create them unpublished, or `access_mode="sso"`, and marker-guard them. (F-01)
3. **Scope executive / benefits / governance seeders to demo-owned cards** (by the demo seeders' own ids or a demo tag) instead of "any Initiative / any Draft card". (F-02)
4. **Remove hard-coded passwords**: no password for demo users, or a random one printed once; never create an admin from `SEED_BPM`/`SEED_PPM`. (F-03, F-04)
5. **Make `RESET_NORA_DEMO` one-shot** (marker) and delete only rows the seeder recorded it created; never reset deliverables an operator advanced. (F-05)
6. **Guard `RESET_DB` in Docker**: run `check-config` in the image entrypoint, or require a second confirmation value. (F-06)
7. **Respect the stored profile**: only apply `SEED_PROFILE=nora` when no profile is stored (or record an explicit admin opt-out); align the docstring and `.env.example`. (F-07)
8. **Replace sentinel guards with `seed_markers`** across the SEED_NORA seeders. (F-08)
9. **Reference models**: seed as draft, never demote an existing published model, no inventory cards in the reference path. (F-11)
10. **Presets**: owner = bootstrap/first admin ordered by `created_at`, visibility shared, marker-guarded; run after bootstrap admin. (F-12)
11. **Strategic house**: write vision/mission only when empty. (F-13)
12. **Organizational hierarchy subtypes** on `OrganizationalUnit` (with a guarded migration). (F-15)
13. **Catalog data hygiene**: reconcile the 32 asymmetric links, add a catalog version, review the flagged sources with the EA office. (F-10)
14. Root compose / `.env.example`: pass or document every variable consistently; update `CLAUDE.md`'s registration sentence. (§9, F-19)

Each would need tests (per `CLAUDE.md`), a changelog entry and, where it touches a model, the workspace-transfer checklist.

---

## 13. Open questions and decisions for you

1. **HTTP or HTTPS?** Will a TLS-terminating proxy sit in front of port 8080, or must the application itself be reachable over plain HTTP? (Plain HTTP needs a compose override and carries credential-exposure risk.)
2. **Saudi catalog:** load it now with the one-off command in §10, wait for a source-code change (§12 item 1), or have the EA office review the content first?
3. **Catalog authority:** who in the organization approves the principles/standards wording and the cited versions before they are presented as the organization's own?
4. **Reference models:** do you want the six RM hierarchies (as draft, without fictional cards), or only the two kit previews?
5. **Regulations:** keep the six EU/international regulations enabled alongside the four Saudi ones?
6. **Governance mode and PPM:** enable at go-live, or later?
7. **Source removal:** should I verify (in a scratch environment) how `pull_policy: build` behaves once the build context is gone, and propose a deployment-only compose copy?
8. **Which of the §12 changes**, if any, should be implemented, and in what order?
9. **Root `docker-compose.yml`:** keep it as the upstream file, or align it with this fork?

---

### Items not verified in this review

* Exact row counts in a live database (all counts are from source constants).
* Whether any catalog URL resolves or cites the current version.
* Runtime behaviour of the `Secure` cookie over plain HTTP, `pull_policy: build` without a context, and `.dockerignore` matching — inferred from code and documentation, not executed.
* Whether the upstream `ghcr.io/vincentmakes` images contain this fork's NORA code.
* Deployment targets not in scope (Helm chart, Cloud Run, ECS, Azure Container Apps, Terraform) were not reviewed beyond noting that they mention seed variables.
