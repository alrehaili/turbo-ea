# WP-A findings — Level 1 Conceptual Data Model

| | |
|---|---|
| Plan | `ConceptualDataModel-ImplementationPlan.md` (§3 checked here, §11 binding) |
| Branch | `feature/conceptual-data-model` (base `main` @ `5612584b0`, v2.73.2) |
| Date | 2026-12-16 |
| Status | **Gate A — material metamodel difference found (F-1). Stopped before WP-B; decision needed.** |

## 1. Method and evidence limits

- **Where the metamodel came from.** The app was not running on this PC (no Docker; `http://localhost:8920` refused). The *live* metamodel was read straight from the local PostgreSQL database `turboea` (the one `backend/.env` points at), read-only, through the app's ORM: `dump_metamodel.py` in this folder. Output: `metamodel-live-2026-12-16.json`.
- That database is at Alembic head **`1193`** (same as the code), has `frameworkProfile = nora`, **64 card types and 280 relation types**. The 280 relation types are exactly the shipped definitions (`seed.RELATIONS` 254 + `nora_profile.NORA_RELATION_TYPES` 26), so the relation metamodel equals the defaults.
- **Not the PC the plan was written on.** The Gate 0 PC ran the app in Docker at `:8920`; that database was not inspected. Every finding below that comes from the NORA profile code (F-1, F-2, F-3) holds for *any* install with the fork's default `SEED_PROFILE=nora`; findings about card counts (F-6) are this database only.
- **Screenshots: not captured.** No running app, and capturing them needs (a) starting the backend natively against this database, whose startup hooks write to it, (b) sign-in credentials, and (c) creating a throwaway conceptual model (none exists here). The handover asks to check before running anything against the database, so this is left for the user's go-ahead. The plan §12 "before" list is **not done**.
- **Not verified:** the UI behaviour of the current designer (no browser run); `build_example` against a database (only its pure plan is tested, §5).

## 2. Material difference

### F-1 — Under the NORA profile, three of the approved role types are hidden, and hidden means unreachable

`apply_nora_profile` (`backend/app/services/nora_profile.py`, pass 8) hides every type in `NORA_HIDDEN_TYPE_KEYS`. Three are approved Level 1 roles:

| Type | Approved role (§11.1 D-1/D-2) | Live | Active cards here | NORA replacement |
|---|---|---|---|---|
| `DataDomain` | **domain** (the only one) | hidden | 0 | **none** — NORA has no data-domain building block (`NORA_NON_DOC_TYPE_KEYS`: "fork extensions beyond the doc") |
| `BusinessContext` | context (D-2: distinct chip) | hidden | 18 | none 1:1; services are `GovService` (subtypes `publicService`, `businessService`) |
| `Organization` | context | hidden | 28 | `OrganizationalUnit` (superseded 1:1) |

"Hidden" is not cosmetic here: `GET /cards` and the other card lists exclude hidden types (`api/v1/cards.py` `hidden_types_sq`, L393 and five more), and dashboards drop them (`visible_type_clause`, "hidden (soft-deleted) card types"). So `CardPicker` / `useCardSearch` cannot find these cards at all.

Consequences for the approved plan, applied as written:

1. **D-1's rule "hidden types are dropped" leaves the domain role empty on every NORA install.** §5.1 (scope picker on `DataDomain`), §5.8 (domain groups, `relDataObjToDataDomain`) and the domain inspector have nothing to bind to. `relDataObjToDataDomain` itself is *not* hidden, but its target type is.
2. **D-2's distinct `BusinessContext` chip never appears under NORA**; it only exists on a TOGAF install. `GovService` is the NORA service type (and it is visible).
3. The organisation context becomes `OrganizationalUnit` only. On this database the demo's 28 organisations and their 53 relations (`relProcessToOrg` 13, `relOrgToApp` 40) sit on the hidden `Organization` type and would not be discoverable.
4. The approved behaviour is still *safe*: nothing breaks, the roles just shrink. That is why this is a decision, not a bug.

**Why it is material:** domain grouping is one of the Level 1 primary elements in the agreed architecture ("grouped by domain", prompt §2). Implementing B2 as approved would ship a domain feature that cannot be used on the fork's default profile. Per the standing rule, I stopped here.

**Options (for the user; my recommendation is A):**

| | Option | Effect | Cost / risk |
|---|---|---|---|
| **A** | **Domain from the registry, falling back to a model-local domain group.** Keep D-1 as approved (hidden types dropped). When the domain role is empty, a domain is a named, model-local grouping (a `context_refs`-like row with no card) that the person creates in the designer; when an admin un-hides `DataDomain` (or registers another visible type as domain), domain cards and `relDataObjToDataDomain` light up with no code change. | Works on NORA today; stays metamodel-driven; no change to the NORA profile. | Small addition to B2: a model-local domain row (`card_id` NULL, `name`), in the same `data_model_context_refs` table. Adds one row kind to the transfer remap (nothing to remap: no card id). |
| B | Un-hide `DataDomain` under NORA (profile change). | Domain role works as planned. | Changes the "exact NORA model" picker the NORA work deliberately produced; affects every NORA install, Inventory and reports — out of this package's scope. Not recommended. |
| C | Let the role registry accept hidden types and read their cards through a new path that bypasses the hidden-type filter. | Uses existing hidden data (e.g. the 28 organisations). | Contradicts "hidden = soft-deleted" (D-01 in `card_read_scope.py`) and every list endpoint; a second read rule. Not recommended. |
| D | Use the `DataObject` hierarchy (a parent DataObject = domain / subject area). | NORA-native data. | Conflicts with §11.2 "a type may hold one role only" (DataObject would be concept *and* domain); the demo DataObjects are all flat level 1. Not recommended without more NDMO input. |

## 3. Non-material differences (plan §3 corrected; no approved decision changes)

- **F-2 — Relation types the default eligible set misses.** §11.2 says the default eligible relations are §3.2's "Use in L1" rows plus the context list under it. The live metamodel has more relation types between two role types, several of them NORA-native and used by the NORA demo (`seed_demo_nora.py`):
  - touching `DataObject`: **`relGovServiceToDO`** (GovService → DataObject, "uses") — the NORA demo's service↔data link;
  - context ↔ context: `relGovServiceToApp`, `relGovServiceToBC`, `relOrgToGovService`, `relNora2GovServiceOrganizationalUnit`, `relNora2ApplicationBusinessProcess`, `relNora2ApplicationOrganizationalUnit`, `relNora2BusinessCapabilityOrganizationalUnit`, `relAppToBizCtx`, `relOrgToBizCtx`.
  - same-type (`relAppSuccessor`, `relProcessDependency`, `relProcessCalls`, `relProcessSuccessor`, `relOrgUnitToOrgUnit`) — not context-to-concept facts; leave out by default.

  **Proposal:** add `relGovServiceToDO` and the nine context↔context types above to the default eligible set. This only widens a default list inside §11.2 (D-3 itself is unchanged: admin-configurable, discovery only). Without `relGovServiceToDO`, a NORA install's service→data facts are never discovered. *Needs your OK because §11.2 fixes the list.*
- **F-3 — "Hidden by default" in §3.2 means "not eligible by default".** None of the relation types listed there is hidden (`is_hidden = false` for all). Wording corrected in §3.2.
- **F-4 — `DataObject` carries NORA/NDMO fields the inspector should read**, beyond the four in §3.1: `dataClassification` (single select, NDMO), `piiFlag` (beside `isPersonalData`), **`authoritativeSource` (boolean)**, `retentionPeriod`, `drmCode`, `storageClassification`, `structureClassification`, `dataBusinessRules`, `securityControls`, `internalConsumers`, `externalConsumers`. §5.9's "authoritative app via `relAppToDataObj` with CRUD create" should show the card's own `authoritativeSource` flag too; show both, each labelled with its origin.
- **F-5 — Directions and labels match.** Every relation key in §3.2 exists with the direction and label the plan states; `relProcessToDataObj` and `relAppToDataObj` carry `crudCreate/Read/Update/Delete`; `relProcessToBC` / `relAppToBC` carry `supportType`; `relProcessToApp` / `relOrgToApp` carry `usageType`. No relation type is lifecycle-enabled, so "in effect today" reduces to card status for these types (the discovery code must still apply `lifecycle_in_effect_sql`, since an admin can switch lifecycle on).
- **F-6 — Demo data on this database** (NexaTech demo, `SEED_DEMO=true`; the NORA demo `SEED_NORA` was not loaded): 15 `DataObject` cards, all flat (level 1, no parent), none with `dataDomain` set; `Employee Data` exists (HR example material); nothing for Service Sustainability. `GovService`, `OrganizationalUnit`, `DataDomain` have 0 cards. DataObject relations present: `relProcessToDataObj` 19, `relAppToDataObj` 31, `relInterfaceToDataObj` 24, `relInitiativeToDataObj` 4, `relDataObjectToAttribute` 76. **Data models: 3, all `logical`; no conceptual model exists**, so the D-5 legacy-structure case has no instance here (unknown on the Gate 0 PC).
- **F-7 — `general_settings` has no `data_model_roles` key** (keys listed in the JSON). The approved registry key is free.
- **A-2 confirmed:** `CardPicker` takes `types?: string | string[]` (`components/CardPicker.tsx` L74). **G-1/G-2/G-3 re-confirmed** on this checkout: the only `kind` render in `DataModelWorkspace.tsx` is the chip at L719; `IMPORT_CARD_TYPE = "DataObject"` (L24) and `addKey` defaults to `true` (L46); `buildImportOps` emits `attribute.create` + `key.set` when `addKey`.

## 4. Impact on Explore Catalog and the Logical / Physical designers

- **WP-A changes no product code.** It adds a test-only module, a test file, this folder and plan text. Explore Catalog and the Logical/Physical designers are untouched.
- **Option A (recommended)** adds a nullable `card_id` + `name` on the new `data_model_context_refs` table (not yet created). Logical/physical never write context refs, so their ops, canonical form and hashes stay as they are (the v3-only-when-used rule in §7.2 still applies).
- Options B and C would affect Inventory, reports and every card list on NORA installs — outside this package and the reason they are not recommended. Neither touches Explore Catalog directly.
- The existing logical import (`ImportFromInventoryDialog`, `DataObject` only) is unaffected by F-1: `DataObject` is visible under both profiles.

## 5. Fixture helper (D-7: test fixtures only, no seed change)

- `backend/tests/conceptual_examples.py`: the Service Sustainability and HR examples written by **role**, with role → type maps for NORA (`OrganizationalUnit`, `GovService`, no domain) and TOGAF (`Organization`, `BusinessContext`, `DataDomain`). Inventory relations take their type definitions from the shipped seed + NORA definitions, so keys and directions cannot drift. The brief's concept↔concept links (*is party to*, *covers*, *governs*) are kept as `model_relationships`, never inventory relations. HR includes two relation types on one pair in opposite directions (`relAppToDataObj`, `relNora2DataObjectApplication`) for the discovery tests. `build_example(db, example, profile)` inserts an example with the `conftest` factories.
- `backend/tests/services/test_conceptual_examples.py` (no database): 12 tests — every planned relation is a shipped type in its own direction with defined attribute keys, under both profiles; NORA roles avoid hidden types; NORA drops the domain; HR keeps both relation types on one pair; no inventory relation type exists for the drawn business relationships. **12 passed locally.**
- **Not verified:** `build_example` has not run against a database (first used by the WP-B2/WP-C API tests; the handover asks before database runs).

## 6. Readiness

- **WP-B1** (extract the ERD body, no behaviour change): independent of F-1. Ready.
- **WP-B2**: ready once F-1 is decided (it changes the `data_model_context_refs` shape and the role-registry validation) and F-2's default list is confirmed.
- **Screenshots** (§12 "before" list): outstanding; need the app running here (native start against the local database) and credentials, or a run on the Gate 0 PC.
