# Conceptual Data Model Designer — Gate 0 Assessment & Implementation Plan

| | |
|---|---|
| Brief | `ConceptualDataModel-Prompt.md` (repository root) |
| Branch | `feature/conceptual-data-model` (from `main` @ `5612584b0`) |
| Version at assessment | `2.73.2` (`/VERSION`; running app `http://localhost:8920/api/health` → `2.73.2`) |
| Date | 2026-12-15 |
| Status | **Gate 0 approved 2026-12-15 (decisions in §11). WP-A done 2026-12-16; Gate A reviewed 2026-12-16 — amendments GA-1…GA-7 in §11.5. WP-B1 done 2026-12-16 (no behaviour change; `dev/conceptual-data-model/WP-B1-evidence.md`). GA-1b group schema approved 2026-12-16; WP-B2 backend and WP-C done 2026-12-16 (C's preview dialog built and tested, mounted in B3). Gate 1 reviewed 2026-12-16 and conditionally accepted: decision G1-1 (discover, then persist context relationships) and follow-ups in §11.7. WP-B3 relationship schema proposed in `dev/conceptual-data-model/WP-B3-context-relationship-schema-proposal.md`; WP-B3 schema approved 2026-12-16 with conditions (Q1–Q9, §11.8); **WP-B3 and WP-D authorised, stop at Gate 2.** WP-B3 backend (`229a8c2e3`) and canvas (`7915242a3`) done 2026-12-16; WP-D implemented; comparison, deletion-impact and audit test gaps closed. Gate 2 evidence committed (`f4a6d7eaf`). User authorised continuation on 2026-12-17. WP-E/F implemented; Gate 3 remains pending. User then instructed “no tests”; no further tests are authorised. See `dev/conceptual-data-model/Gate-3-status.md`. |

> **Handover note.** This plan was written on one PC and is meant to be executed on another. Start by reading §11 (decisions, now approved) and §12 (checklist). Everything under "Confirmed" was checked against source on `main` @ `5612584b0`; everything under "Assumption" was not.
>
> **Standing instructions from the approval:** complete WP-A (live metamodel verification + current UI screenshots) before any implementation; if WP-A shows a material difference in the actual NORA metamodel, **report it to the user before making incompatible changes**; preserve Explore Catalog and the Logical / Physical designers; complete the testing gates; **do not merge into `main` or publish a release without the user's approval.**

---

## 1. Executive summary, scope and non-goals

**Finding in one line:** the backend already treats a conceptual model leniently (no PK/FK is demanded at publish), but the frontend presents one ERD workspace for all three kinds, import is hard-wired to `DataObject` with key/column creation, and the model has no way to place an inventory card on the canvas *as context* without turning it into an entity.

**Recommendation:** keep the one modeling engine (semantic command store, revisions, views, access) and add a *conceptual projection* on top of it:

1. A **kind-aware workspace shell** — `DataModelWorkspace` picks a toolset/inspector/canvas-node set per kind; conceptual gets concept nodes, semantic edges and context cards; logical/physical keep today's ERD unchanged.
2. **Concepts stay `entities`** (with a `realizes_concept` trace to the canonical `DataObject` card), so revisions, undo, validation and transfer keep working. No attributes/keys are created in a conceptual model.
3. **Context cards are a new, small semantic collection `context_refs`** (card id + role), not entities — they are never data entities and never copied.
4. **Relationship provenance** — a conceptual relationship may record which inventory relation it reflects (`source_relation`: relation type key + source/target card ids + direction), so discovered relations keep type/direction and several types between one pair stay distinct.
5. **Relationship discovery** is a new read endpoint that returns existing, in-effect, readable relations among the picked cards (concepts ↔ concepts, concepts ↔ context) for the person to include or exclude; nothing is inferred.
6. **Revision snapshots capture card labels** at publish, so an approved revision no longer changes when an inventory card is renamed; live data is shown beside it with a drift marker.

**In scope (Level 1 package):** conceptual workspace, inventory browser + multi-select + drag, context cards, relation discovery & review, semantic relationships with optional cardinality, domain grouping, concept/relationship/context/model inspectors, model creation form, read-only revision viewer, label capture in revisions, concept → logical-entity trace interface, EN/AR + RTL, responsive, tests, docs.

**Non-goals:** Logical and Physical designer redesign; cross-model (L1→L2→L3) mapping UI beyond the trace interface; As-Is/To-Be transition planning UI; promoting a draft concept to a canonical inventory card *unless* decision D-4 says so; any write to the inventory from the designer; any change to Explore Catalog; any OpenMetadata write.

---

## 2. As-is findings

### 2.1 Method and evidence limits

- Source read on `main` @ `5612584b0`. Seed metamodel read by importing `app.services.seed.TYPES / RELATIONS` (built-in defaults; see assumption A-1).
- Running app reachable (`/api/health` = 2.73.2). **No screenshots were captured and the UI was not exercised in a browser in this gate.** Capture them in WP-A on the implementation PC (list in §12).

### 2.2 Confirmed implementation (what already works and is reused)

| Area | Evidence | Relevance to Level 1 |
|---|---|---|
| `kind` column with `conceptual/logical/physical` | `backend/app/models/data_model.py` `DataModel.kind`, `ck_dm_kind` | Level identity already persisted |
| `architecture_state` `none/observed/current/target/transition` | same file, `ck_dm_architecture_state` | As-Is / To-Be already representable; only `observed` is set by code today |
| Semantic command engine, revision token, idempotency, undo inverse | `services/data_model/semantic.py` `apply_ops`, `inverse_ops`; `service.py`; `DataModelCommand` | Reuse unchanged for conceptual edits |
| Conceptual publish is not blocked by keys | `semantic.validate`: `DM_PK_MISSING` and `DM_FK_MISSING`/`DM_MANY_TO_MANY` only when `state.kind == "logical"` | Backend already allows key-less concepts and m:n business relationships |
| Immutable revisions (semantic + views + SHA-256) | `DataModelRevision` + ORM `before_update/delete` listeners; `service.publish` | Governance baseline exists |
| Typed traces entity ↔ card, never by name | `DataModelTrace`, `TRACE_KINDS = {realizes_concept, described_by, stored_in}` | A concept's link to its canonical `DataObject` |
| Card read scope on every card-naming read | `api/v1/data_models.py` content / inventory-proposal / commands / revisions / export / import take `get_card_read_scope`; `service.visible_traces` hides unreadable cards | Pattern to copy for context refs and discovery |
| Inventory proposal honours lifecycle + scope, dedups by card id | `services/data_model/inventory.py` | Template for the discovery endpoint |
| Per-model access (open/restricted, shares) | `services/data_model/access.py`, `DataModelShare` | Unchanged |
| Permissions `data_models.view/edit/publish/export/import` | `core/permissions.py` L63-67 | Sufficient; no new key needed (see D-4 for promote) |
| Workspace transfer of all data-model tables | `services/workspace_io/sections.py` L718+, `remap.py` L1242 (revision snapshot card-id remap) | Any new semantic field naming a card must be added to the remap |
| Responsive three-panel shell | `catalog/catalogLayout.ts`, `catalog/WorkspaceSidePanel.tsx`, `catalog/SideResizer.tsx`, `useElementWidth.ts` | Reuse for the conceptual workspace (summary in `ExploreCatalogUX-Summary.md`) |
| `CardPicker` / `CardMultiPicker` | `frontend/src/components/` | Mandatory per CLAUDE.md for picking cards |

### 2.3 Confirmed gaps (the brief's suspicions, verified)

| # | Gap | Evidence |
|---|---|---|
| G-1 | Kind only shown as a chip; same ERD tools for every kind | `DataModelWorkspace.tsx` L719 (`Chip … dataModels.kind.${kind}`) is the only `kind` use in the 1143-line file |
| G-2 | Import limited to one type | `ImportFromInventoryDialog.tsx` L24 `IMPORT_CARD_TYPE = "DataObject"` passed to the picker (L88) |
| G-3 | Import creates identifier column + PK for every kind, default **on** | `ImportFromInventoryDialog.tsx` L46 `useState(true)`; `inventoryImport.ts` `buildImportOps` (`attribute.create` + `key.set` when `addKey`) |
| G-4 | Import turns `DataAttribute` cards into columns for every kind | `inventoryImport.ts` attribute loop; `inventory.py` `ATTRIBUTE_TYPE = "DataAttribute"` |
| G-5 | No context concept: any card placed on the canvas must be an entity | `DataModelView.elements` keyed by entity id only; no non-entity collection in `ModelState` |
| G-6 | Existing inventory relations are never read; every relationship is drawn by hand | `inventory.py` only fetches `DataAttribute` neighbours; no discovery endpoint |
| G-7 | Relationship requires PK/FK UI and integer min/max on both ends | `RelationshipDialog.tsx` key/FK section (L95-223); `Relationship.parent_min/child_min` are non-null ints (`data_model.py`) |
| G-8 | Relationship has no provenance to an inventory relation (type/direction) | `Relationship` fields: name, ends, min/max, identifying, key, fk, `source_ref` (catalog only, per `EXTENSION_DEFAULTS` comment: "never a card, relation or tag id") |
| G-9 | Entity editor is attribute/key centred | `EntityEditor.tsx` (PK at L106-146, attribute grid) |
| G-10 | Creation form asks only name + kind (default `logical`) | `DataModelsPage.tsx` L70-75, L284 |
| G-11 | No UI to view a published revision | `GET /data-models/{id}/revisions/{n}` exists; no frontend caller (`grep revisions/` in `features/data-models` → none) |
| G-12 | Published revision shows **live** card labels | `service.revision_payload` → `visible_traces` → `_card_labels` (current names); snapshot stores card ids only |
| G-13 | No domain grouping | No domain field on entities; `DataObject` carries domain both as text field `dataDomain` and as relation `relDataObjToDataDomain` |
| G-14 | No concept → logical model link | Traces target cards only; nothing points to another model's entity |
| G-15 | `architecture_state` cannot be chosen by a person | Only reverse engineering sets `observed` |

### 2.4 Assumptions (not verified)

- **A-1** The live database metamodel equals the seed defaults plus NORA migrations. **Confirmed in WP-A for relation types (280 = 254 + 26); card types confirmed with the NORA hidden flags (F-1).** Admins may have hidden/renamed types or added relation types; the implementation must read `/metamodel` at runtime, never these keys.
- **A-2** `CardPicker` accepts a list of type keys (it is used with one key today). **Confirmed in WP-A** (`types?: string | string[]`).
- **A-3** Demo/NORA seeds contain enough `DataObject`/`DataDomain`/process/capability cards for the Service-Sustainability and HR walkthroughs; if not, they are created as **test fixtures**, not seed changes (D-7).

### 2.5 Gap matrix (agreed target vs as-is)

| Target (prompt §4) | As-is | Status |
|---|---|---|
| Level purpose header | Kind chip | Gap (G-1) |
| Inventory browser, type/domain filter, multi-select, drag | Single-type picker dialog | Gap (G-2) |
| Concept nodes ≠ context cards ≠ domains | Everything is an entity | Gap (G-5, G-13) |
| Discover existing relations, include/exclude | None | Gap (G-6) |
| Named relationships, optional cardinality, no keys | Backend lenient; UI demands keys; ints required | Partial (G-7) |
| Preserve relation type/direction/provenance | None | Gap (G-8) |
| Stable card ids, no name matching, no duplicates | Traces by id; name clash check | **Done** |
| Card-level permissions | `CardReadScope` everywhere | **Done** (extend to new reads) |
| Inspector per selection | Entity editor only | Gap (G-9) |
| Creation: level, description, domain, state | Name + kind | Gap (G-10, G-15) |
| Governed revisions | Immutable revisions | **Done** backend; UI viewer gap (G-11); label drift (G-12) |
| L1 → L2 → L3 traceability | None | Gap (G-14) |
| Responsive / RTL / dark | Shell exists in Explore Catalog | Reuse |

---

## 3. Model / inventory / metamodel mapping

> **WP-A correction (2026-12-16, `dev/conceptual-data-model/WP-A-findings.md`).** Checked against a live database at Alembic head `1193` with the NORA profile (64 card types; 280 relation types = the shipped seed + NORA definitions). Keys, directions, labels and cardinalities below are **confirmed**. Corrections: (1) under the NORA profile — the fork's default — `DataDomain`, `BusinessContext` and `Organization` are **hidden** (`NORA_HIDDEN_TYPE_KEYS`), and hidden-type cards are excluded from every card list, so the domain role is empty and the context roles shrink to `BusinessCapability`, `BusinessProcess`, `GovService`, `OrganizationalUnit`, `Application` (finding F-1, **decision pending**); (2) relation types listed as "hidden by default" are not hidden — read "not eligible by default" (F-3); (3) more role-to-role relation types exist than listed, notably `relGovServiceToDO` (F-2, proposed for the default eligible set); (4) `DataObject` also carries NDMO fields incl. `dataClassification`, `piiFlag` and a boolean `authoritativeSource` (F-4).

### 3.1 Card types relevant to Level 1 (seed defaults; A-1)

| Role (prompt §4.2) | Type key | Fields of interest | Hierarchy |
|---|---|---|---|
| Information concept (primary node) | `DataObject` | `dataSensitivity` (public/internal/confidential/restricted), `dataOwner` (text), `dataDomain` (text), `isPersonalData` | yes |
| Data domain | `DataDomain` — **hidden under NORA; no NORA equivalent (F-1)** | `steward`, `classification`, `retentionPolicy`, `systemOfRecord` | yes |
| Business capability | `BusinessCapability` | `capabilityLevel`, `isCoreCapability`, `strategicImportance` | yes |
| Business process | `BusinessProcess` (subtypes category/group/process/variant) | `processType`, … | yes |
| Business context / service | `BusinessContext` (subtypes process, valueStream, customerJourney, businessProduct, esgCapability) — **hidden under NORA**; `GovService` (NORA; subtypes `publicService`, `businessService`) | | yes |
| Organization | `Organization` (businessUnit/region/legalEntity/team/customer + NORA subtypes) — **hidden under NORA, superseded by** `OrganizationalUnit` (NORA) | | yes |
| Application / source | `Application` | `businessCriticality` … | yes |
| Out of Level 1 by default | `DataAttribute`, `DataTerm`, `DataDictionary`, `DataProduct`, `DataVault` | — | — |

There is **no `BusinessService` type**; the service role maps to `BusinessContext` and/or NORA `GovService` (D-2).

### 3.2 Relation types touching `DataObject` (seed; A-1)

| Key | Direction | Label / reverse | Card. | Use in L1 |
|---|---|---|---|---|
| `relDataObjToDataDomain` | DataObject → DataDomain | belongs to domain / contains | n:1 | **Domain grouping** |
| `relDataObjectToCapability` | DataObject → BusinessCapability | supports / supported by data | n:m | Context |
| `relProcessToDataObj` | BusinessProcess → DataObject | uses (+CRUD attrs) | n:m | Context (CRUD shown in inspector) |
| `relAppToDataObj` | Application → DataObject | CRUD (+CRUD attrs) | n:m | Context / source |
| `relNora2DataObjectApplication` | DataObject → Application | is used in | n:m | Context |
| `relNora2DataObjectOrganizationalUnit` | DataObject → OrganizationalUnit | is owned by | n:1 | **Ownership** |
| `relNora2RoleDataObject` | Role → DataObject | is responsible for | n:m | Ownership (optional) |
| `relNora2PolicyDataObject` | Policy → DataObject | applies to | n:m | Classification context (optional) |
| `relDataObjectSuccessor` | DataObject → DataObject | succeeds | n:m | Only DataObject↔DataObject relation — **not** a business relationship like "is party to" |
| `relGovServiceToDO` | GovService → DataObject | uses / is used by | n:m | Context (NORA service ↔ data; **missing from Gate 0 list**, proposed eligible — F-2) |
| `relDataProductToDataObj`, `relInterfaceToDataObj`, `relInitiativeToDataObj`, `relSecCtrlToData`, `relDataVaultToDomain`, `relNora2DataObjectDataVault`, `relNora2ModelTemplateDataObject`, `relDataExchangeToDO`, `relDataObjectToITC`, `relDataObjectToAttribute` | various | | | Not eligible by default (none of these types is hidden) |

**Key consequence:** the inventory has **no** generic DataObject↔DataObject business-relationship type. Supplier *is party to* Contract is therefore a **model-local semantic relationship**, authored in the designer (prompt 4.2-5: do not invent). Discovery will mostly surface concept↔context and concept↔domain relations. Whether to add an admin-configured DataObject↔DataObject relation type is D-3.

Context-to-context relations worth discovering (for the context overlay): `relProcessToBC`, `relProcessToOrg`, `relProcessToApp`, `relAppToBC`, `relOrgToApp`, `relBizCtxToBC`, `relProcessToBizCtx`, `relGovServiceToProcess`. WP-A found these too (F-2, proposed for the default eligible set, pending approval): `relGovServiceToApp`, `relGovServiceToBC`, `relOrgToGovService`, `relNora2GovServiceOrganizationalUnit`, `relNora2ApplicationBusinessProcess`, `relNora2ApplicationOrganizationalUnit`, `relNora2BusinessCapabilityOrganizationalUnit`, `relAppToBizCtx`, `relOrgToBizCtx`.

### 3.3 Permissions & read rules that apply

- Endpoints: `data_models.view` (reads), `data_models.edit` (commands, proposal, discovery), `data_models.publish`; model access via `access.py`.
- Every card id returned goes through `CardReadScope` with `mode="module"`; a single hidden picked card → 404; hidden neighbours omitted silently (`inventory.py` docstring rules).
- Relations: only in effect today (`lifecycle_in_effect_sql`); key by relation **type**, never by card pair (`.claude/rules/relations.md`).
- Labels resolved with `useTypeLabel` / `useRelationLabel` (verb) — never `.key`.

### 3.4 Existing trace semantics

`realizes_concept` (entity realises a card concept — use for concept → `DataObject`), `described_by`, `stored_in`. Traces cascade-delete with the entity and with the card (`ondelete=CASCADE` on `card_id`) in the **draft**; a revision snapshot keeps the card id.

---

## 4. Architectural options and recommendation

### 4.1 Engine

| Option | Pros | Cons |
|---|---|---|
| **A. Reuse engine, kind-aware projection (recommended)** | One command store, revisions, undo, access, transfer; small diff | Need care so logical/physical stay byte-identical |
| B. Separate conceptual tables/app | Clean semantics | Duplicates revisions, access, transfer, tests — prompt forbids three apps |
| C. Store concepts as cards only (no model rows) | No duplication at all | A model is then just a view; can't hold draft concepts, can't publish an immutable baseline |

### 4.2 Concept ↔ inventory reference

| Option | Description | Verdict |
|---|---|---|
| **Projection + trace (recommended)** | Entity row (name, definition) + `realizes_concept` trace to `DataObject`. Name/definition are the model's captured semantics; live card shown alongside with drift marker. | Uses what exists; captured meaning is what governance needs |
| Reference only | Entity has no name; always read live | Breaks immutability of approved revisions (G-12 worsens) |
| Full snapshot of card fields | Copy owner, sensitivity, domain… into the model | Silent copying forbidden by prompt 4.2-10 |

Fields such as owner, sensitivity, domain, authoritative source are **read live** (scope-shaped) and labelled "From inventory"; only name + definition + captured card label are stored.

### 4.3 Context cards

| Option | Verdict |
|---|---|
| Entities with a "context" flag | Rejected — makes context a data entity (prompt §4.2) |
| View-only (layout JSON) | Rejected — would not be versioned semantics; hidden cards would leak ids in `elements` |
| **New semantic collection `context_refs` (recommended)** | `{id, card_id, role}`; versioned, scope-filtered like traces, remapped in transfer |

### 4.4 Separate views by kind

One route `/data-models/:id`; the workspace selects `ConceptualWorkspace` vs existing `ErdWorkspace` body by `kind`. Shared: header, revision/publish bar, side-panel shell, canvas wrapper, undo. Avoid a plugin/registry abstraction — a `switch (kind)` is enough for three kinds.

### 4.5 Risks

- R-1 Splitting the 1143-line `DataModelWorkspace.tsx` risks regressions in logical/physical — mitigate by extracting without behaviour change first (WP-B1) with existing 1493-line test file unchanged and green.
- R-2 Schema version 3 changes the canonical form → semantic hash. Mitigate as v2 did: emit v3 only when a new field is set (`EXTENSION_DEFAULTS` pattern), so old hashes stay identical.
- R-3 Workspace transfer: new card ids inside semantic JSON must be remapped (`remap.py`), or imports point to wrong cards.
- R-4 Relation discovery cost on large inventories — cap picked cards (50, as proposal) and neighbour results (e.g. 500) with a truncated flag.

---

## 5. Level 1 feature specification

### 5.1 Model creation (G-10, G-15)
Dialog fields: **Level** (three cards with icon + one-line purpose; conceptual pre-selected when opened from "New conceptual model"), name, description, **business scope / data domain** (optional `CardPicker` on `DataDomain` → stored as a `context_refs` entry with role `scope`), **architecture state** (`current` = As-Is, `target` = To-Be, `transition`, or none). `observed` stays reserved for reverse engineering. Backend `POST /data-models` accepts `description` and `architecture_state` (validated subset).

### 5.2 Workspace layout
Header: breadcrumb `Data Models / Level 1 — Conceptual Data Model`, model name, subtitle "Business perspective — what data exists and how it relates.", state chip, revision chip, undo/redo, publish, revision menu.
Left panel **Inventory** (reuse `WorkspaceSidePanel`): search (debounced, server), type chips built from the role registry (§11.2) intersected with the live metamodel — concept, domain and context groups shown separately; `BusinessContext` and `GovService` are distinct chips (D-2), domain filter (`DataDomain` picker), result list with checkboxes, "Add selected" (opens preview §5.4), drag to canvas, "+ New concept".
Center: React Flow canvas with `ConceptNode`, `ContextNode`, `DomainGroup` (parent node), `SemanticEdge`; toolbar View group (auto-layout, zoom, fit, full screen) and Display group (show context toggle, per-context-type filter, labels, legend), export PNG/SVG.
Right panel **Inspector**: model / concept / relationship / context card / domain.

### 5.3 Inventory selection
- Multi-select across types; already-present cards are shown ticked-disabled ("in model").
- Drop of a concept-type card → preview with that card; drop of a context-type card → added as context directly (no preview needed; undoable).

### 5.4 Import preview & relation discovery
`POST /data-models/{id}/inventory-discovery` with `{card_ids, include_context: bool}` returns:
```json
{
  "cards": [{"id","type","name","description","role":"concept|context|domain","in_model":false}],
  "relations": [{"relation_id","type","source_id","target_id","label","reverse_label","kind":"concept-concept|concept-context|context-context|concept-domain","already_in_model":false}],
  "truncated": false
}
```
Rules: picked cards readable/active else 404; relations among picked cards **and** between picked cards and cards already in the model; in effect today; readable both ends; **relation type listed in `eligible_relation_types` (§11.2, D-3)**; one row per relation (several types per pair stay separate). Domain: `relDataObjToDataDomain` targets returned as `role: domain` suggestions.
Preview UI: three sections (Concepts to add, Context to add, Relationships found) each row with include checkbox; default **included** for concepts/context, **included** for found relations (they are facts), never any invented edge. Apply builds **one** command (`entity.create` + `trace.create` per concept, `context.create` per context card, `relationship.create` with `source_relation` per included relation). No attribute or key ops in a conceptual model.

### 5.5 New concept
"+ New concept" creates a model-local entity (no trace) marked "Draft concept — not in inventory". Inspector offers "Link to inventory card" (existing `LinkCardDialog`, filtered to concept types). Promotion to a canonical card: see D-4 (recommended: deferred; if approved, a preview + `cards.create` permission check + explicit confirm, implemented through the ordinary cards API so events/audit apply).

### 5.6 Semantic relationships
`ConceptRelationshipDialog` (new, replaces `RelationshipDialog` for conceptual): name (verb phrase, required), reverse name (optional), direction (directed / undirected), cardinality per end optional (`unspecified | 0..1 | 1 | 0..* | 1..*`), definition. No key/FK/identifying. If `source_relation` is set, the type/direction are shown read-only with an "From inventory relation" badge; the name defaults to the relation-type verb via `useRelationLabel`.
Backend: `relationship.create` in a conceptual model rejects `fk`, `referenced_key_id`, `identifying=true` (new structural error `DM_CONCEPTUAL_KEYS`; op-based per D-5, so legacy rows already in a conceptual model never block other edits); `parent_min/child_min` remain ints but a new optional `cardinality_known` (default true) — when false the ends are stored as `0..*` and rendered "unspecified" (same pattern as `parent_min_known`). `directed` (default true) and `reverse_name` are new extension fields.

### 5.7 Context filtering
Context nodes are visually distinct (outlined chip-style node, type colour from metamodel, type icon, no attribute body); edges to context are dashed. Toolbar toggle "Business context" on/off and per-type filter; stored per user (`panelPrefs`), not in the model. Auto-layout places concepts in domain groups at the centre and context in an outer ring/band.

### 5.8 Domain grouping

> **Amended by GA-1 / GA-1a (2026-12-16).** Domains are model-local **conceptual groups** (§11.5); the text below is the Gate 0 design, kept for the record. Where it conflicts with GA-1a, GA-1a wins: membership is stored on the model (never read live from `relDataObjToDataDomain`), a domain card is only ever an explicit association of a group, and nothing is matched by name.

Domain = `context_refs` with role `domain`; concept membership read live from `relDataObjToDataDomain` (and shown as "From inventory"), plus a model-level override `entity.domain_ref` (context ref id) when the person groups a draft concept. Domain groups are React Flow parent nodes, collapsible.

### 5.9 Inspectors

> **Amended by GA-4 (2026-12-16):** the concept inspector's "From inventory" block also shows the NDMO fields of the linked `DataObject` — `dataClassification`, `piiFlag` / `isPersonalData`, `authoritativeSource` and the other WP-A F-4 fields — read-only. No inventory value is editable from the designer.

- **Model:** purpose, state, scope, counts, findings, revisions list (open read-only).
- **Concept:** Overview (name, definition — editable), Inventory (live, labelled source: type, owner `dataOwner`, sensitivity, personal data, domain, owning org unit via `relNora2DataObjectOrganizationalUnit`, authoritative app via `relAppToDataObj` with CRUD create flag) — "Not recorded" when absent, never invented; Relationships; Traces (inventory card, logical entities — §8); drift banner if card renamed/archived/missing/hidden.
- **Relationship:** §5.6 fields + provenance.
- **Context card:** type, name, why it is here (role), relations to concepts, "Open card" link.
- **Domain:** steward, classification, concepts in it.

### 5.10 Saving / publishing
Unchanged mechanics (commands + optimistic revision + view PATCH; publish → immutable revision). Publish advisories for conceptual: concept without definition (info), concept without inventory trace (info), unnamed relationship (blocking — already exists).

### 5.11 Read-only revision viewer (G-11, G-12)
Route `/data-models/:id/revisions/:n` renders the same conceptual canvas from the snapshot, read-only, banner "Approved revision n — published by … on …". Labels come from the **captured** labels; a side note "Inventory now: <live name>" when different, "Card archived/removed" when missing, nothing when hidden.

---

## 6. Wireframes (text; no images were produced in this gate)

### 6.1 Create model — desktop
```
┌ New data model ─────────────────────────────────────────────┐
│ Level                                                        │
│ ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐│
│ │◉ 1 Conceptual    │ │○ 2 Logical       │ │○ 3 Physical      ││
│ │Business view:    │ │Entities, attrs,  │ │Tables, columns,  ││
│ │what data exists  │ │identifiers       │ │keys, types       ││
│ └──────────────────┘ └──────────────────┘ └──────────────────┘│
│ Name [Service Sustainability information          ]             │
│ Description [                                  ]             │
│ Business scope (Data Domain) [Supply Chain ▾]   optional     │
│ Architecture state ( ) As-Is  (•) To-Be  ( ) Transition ( ) — │
│                                     [Cancel] [Create model]  │
└──────────────────────────────────────────────────────────────┘
```
Compact (<600 px): level cards stack vertically as radio rows; other fields unchanged.

### 6.2 Empty conceptual workspace — desktop
```
Data Models / Level 1 — Conceptual Data Model            [To-Be] [rev 0] ↶ ↷ [Publish]
Service Sustainability information
Business perspective — what data exists and how it relates.
┌Inventory──────────┐┌──────────────────────────────────────┐┌Inspector──────┐
│[Search cards…   ] ││   ① Choose scope                     ││ Model         │
│Types: [Data Obj✓] ││   ② Bring in information concepts    ││ Purpose …     │
│ [Capab][Process]  ││   ③ Review discovered relationships  ││ State: To-Be  │
│ [Org][App]        ││   ④ Edit, then publish               ││ Scope: Supply │
│Domain [All ▾]     ││   [Browse inventory] [+ New concept] ││ 0 concepts    │
│ (results)         ││                                      ││               │
│[+ New concept]    │└──────────────────────────────────────┘└───────────────┘
```
Compact: inventory and inspector become rails; empty-state buttons open the inventory overlay.

### 6.3 Populated workspace — desktop
```
┌Inventory┐┌──────────────── canvas ───────────────────────────┐┌Inspector─────────┐
│…        ││ ╭ Supply Chain (domain) ──────────────────────╮   ││ Contract         │
│         ││ │ [Supplier]──is party to──▶[Contract]        │   ││ Concept · Draft? │
│         ││ │                  covers──▶[Product]         │   ││ Definition …     │
│         ││ │                  governs─▶[Delivery]        │   ││ From inventory:  │
│         ││ ╰─────────────────────────────────────────────╯   ││  Owner: Procure. │
│         ││  ┆uses               ┆supports                    ││  Sensitivity: Int│
│         ││ ⟨Supplier Mgmt⟩   ⟨Service Sustainability⟩  context   ││ Relationships 3  │
│         ││ [⤢ auto] [− +] [fit] | [Context ✓] [Legend] [⇩]    ││ Traces …         │
└─────────┘└────────────────────────────────────────────────────┘└──────────────────┘
```
`[ ]` concept node (solid, filled), `⟨ ⟩` context node (outlined, type icon), `┆` dashed context edge, rounded box = domain group.

### 6.4 Import preview
```
┌ Add from inventory ───────────────────────────────────────────┐
│ Concepts (4)                          Context (2)             │
│ ☑ Supplier   Data Object              ☑ Supplier Management  P│
│ ☑ Contract   Data Object              ☑ Service Sustainability  C│
│ ☑ Product    Data Object  ⚠ in model                          │
│ ☑ Delivery   Data Object                                      │
│ Relationships found in the inventory (3)                      │
│ ☑ Supplier Management —uses (C R)→ Supplier   relProcessToData│
│ ☑ Contract —supports→ Service Sustainability                     │
│ ☑ Supplier —belongs to domain→ Supply Chain (domain group)     │
│ Nothing else is inferred. Draw business relationships after.  │
│                                         [Cancel] [Add 6 items]│
└───────────────────────────────────────────────────────────────┘
```
Compact: full-screen dialog, sections as accordions.

### 6.5 Concept inspector — see 6.3 right panel; tabs: Overview · Inventory · Relationships · Traces.

### 6.6 Semantic relationship editor
```
┌ Relationship ─────────────────────────────────────┐
│ From [Supplier]  ⇄ swap   To [Contract]           │
│ Name  [is party to        ]  Reverse [has party ] │
│ (•) Directed  ( ) Undirected                      │
│ Cardinality  Supplier [unspecified ▾] Contract [1..* ▾] │
│ Definition [                                   ]  │
│ Source: drawn in this model  (or: From inventory relation, read-only type) │
│                               [Delete] [Cancel] [Save] │
└───────────────────────────────────────────────────┘
```
No key, FK, identifying or column fields.

### 6.7 Business-context view
Same canvas with "Context" on and type filter open: context nodes in an outer band grouped by type (Capabilities top, Processes left, Organizations right, Applications bottom); turning context off hides nodes and dashed edges, concepts don't move.

### 6.8 Read-only approved revision
```
⛉ Approved revision 3 · published by A. Reviewer · 2026-12-20   [Back to draft]
(canvas, no palette, no inventory panel; inspector read-only)
Contract   captured: "Contract"   inventory now: "Supply Contract" ⚠ changed
```
Compact: inspector as bottom sheet/rail.

---

## 7. Component, module and API boundaries

### 7.1 Frontend (`frontend/src/features/data-models/`)
- `DataModelWorkspace.tsx` → keep as shell (load, commands, undo, publish); extract ERD body to `erd/ErdWorkspaceBody.tsx` (no behaviour change).
- New `conceptual/`: `ConceptualWorkspaceBody.tsx`, `InventoryBrowserPanel.tsx`, `ConceptNode.tsx`, `ContextNode.tsx`, `DomainGroupNode.tsx`, `SemanticEdge.tsx`, `conceptualProjection.ts` (pure: content+view → nodes/edges), `conceptualLayout.ts` (pure: elk/dagre band layout), `DiscoveryPreviewDialog.tsx`, `discoveryOps.ts` (pure: choices → ops), `ConceptRelationshipDialog.tsx`, `ConceptInspector.tsx`, `ContextInspector.tsx`, `ModelInspector.tsx`, `conceptualPrefs.ts`.
- Move `WorkspaceSidePanel`, `SideResizer`, `catalogLayout` to a shared `workspace/` folder (pure move, imports updated) or import from `catalog/` (D-6).
- `DataModelsPage.tsx` create dialog per §5.1.
- `RevisionViewerPage.tsx` + route in `App.tsx` and `ROUTE_PERMISSIONS`.
- Types in `src/types/index.ts`: `DmContextRef`, `DmDiscovery*`, relationship extension fields.
- i18n: `diagrams` namespace EN (AR via `/translate`, EN/AR only per fork rule).

### 7.2 Backend
- `semantic.py`: `SCHEMA_VERSION = 3` emitted only when new fields/collection used; `ModelState.context_refs`; ops `context.create|delete|update`; relationship extensions `directed`, `reverse_name`, `cardinality_known`, `source_relation` (`{type, source_id, target_id}` — card ids + relation type key); entity extension `domain_ref`; conceptual checks (`DM_CONCEPTUAL_KEYS` rejects **ops** that create or change attributes, keys or FK/key fields in `kind == "conceptual"`; existing legacy rows are kept and pass validation — D-5); entity links `link.create|delete` (§11.3); role registry service `services/data_model/roles.py` (§11.2).
- `service.py`: scope-filter `context_refs` and `source_relation` card ids like `visible_traces`; `_check_trace_writes` equivalent for context refs (cannot add a card you can't read; cannot remove one you can't see — CLAUDE.md "a write that replaces a link set keeps the links the caller never saw"); publish captures `card_labels: {card_id: {name, type}}` into the snapshot.
- New `services/data_model/discovery.py` + `POST /data-models/{id}/inventory-discovery` (`data_models.edit`, model edit access, `CardReadScope` module mode).
- `POST /data-models` accepts `description`, `architecture_state ∈ {none,current,target,transition}`; new `PATCH /data-models/{id}` for name/description/state (confirmed absent today: `api/v1/data_models.py` has no model-level PATCH; audit via `_record`).
- `workspace_io/remap.py`: remap card ids in `context_refs`, `source_relation`, `card_labels` in drafts and revision snapshots.
- Export/import JSON: new fields round-trip; import scope check covers context refs.
- `scripts/dump_openapi.py` after route changes.

### 7.3 Schema
**No new tables are required** if context refs and extensions live in the semantic state. But the draft is stored in typed rows (not JSON), so the draft needs: new table `data_model_context_refs (model_id, id, card_id FK cards ON DELETE CASCADE, role, ordinal)` and new nullable columns on `data_model_relationships` (`directed bool default true`, `reverse_name`, `cardinality_known bool default true`, `source_relation_type varchar`, `source_card_id`, `target_card_id`) and `data_model_entities.domain_ref`. Alternative (D-5b): hold them in one JSONB `semantic_ext` column — fewer columns but no FK/cascade; **recommend typed columns** for consistency with the existing design. Migration `1194_conceptual_data_model.py`, `server_default`s so existing rows are unchanged; revisions untouched (immutable; old snapshots lack the new keys = defaults). Workspace transfer checklist (`.claude/rules/workspace-transfer.md`) is mandatory.

### 7.3a Group schema (WP-B2, GA-1b — approved 2026-12-16)

See `dev/conceptual-data-model/WP-B2-group-schema-proposal.md` for the full evaluation and DDL. Summary: the Gate A "single nullable column" (a `data_model_context_refs` row with `card_id NULL` + `name`, referenced from `data_model_entities.domain_ref`) could hold a group's identity and name, but not its group-only data (description, ordering, and an explicit domain association that is different from the row's own card) without overloading the context-ref invariant "a context ref is an inventory card", which the read-scope filtering and the keep-hidden-links rule depend on. Proposed instead: a dedicated draft table `data_model_groups` and `data_model_entities.group_id`, replacing the approved `entities.domain_ref` column and the `domain` role in `context_refs`.

### 7.4 Compatibility
Logical/physical: ops and validation unchanged; canonical form unchanged when new fields hold defaults → hashes of every existing model/revision identical (test). Existing conceptual models made with the ERD: still open; attributes/keys shown read-only in an "Legacy structure" inspector section with a "Convert to logical model" hint (D-5).

---

## 8. Level 1 → Level 2 → Level 3 traceability (interface only)

- New trace kind `refines_concept` on a **logical** entity pointing to a **conceptual entity in another model**: target `(model_id, entity_id)` rather than a card. Requires `data_model_traces.card_id` nullable + `target_model_id/target_entity_id` (or a separate `data_model_links` table). **Recommended: separate table `data_model_entity_links (from_model, from_entity, to_model, to_entity, kind)`** with kinds `refines` (L2→L1) and `implements` (L3→L2); pinned optionally to a target revision number so a link to an approved concept never silently moves.
- **Approved (D-8): binding design in §11.3** — explicit links, optional pin to an immutable target revision, snapshotted in the from-model's revisions, visible only to callers who can view both models.
- Level 1 package delivers: the table + ops + API and the concept inspector "Represented in logical models" list (read-only). The logical-side picker UI is in the L2 package.
- The cheaper path via a shared `DataObject` card was rejected at Gate 0.

---

## 9. Work packages

| WP | Content | Prereq | Est.* | Acceptance |
|---|---|---|---|---|
| **A** Evidence & fixtures | Screenshots of current designer (list §12), runtime metamodel dump from `/metamodel` compared with §3 (types, fields, relation keys/directions, hidden/renamed), Service & HR fixture builder for tests (not seeds), `dev/conceptual-data-model/WP-A-findings.md` | Gate 0 approval | 0.5 d | Screenshots in `dev/conceptual-data-model/`; §3 corrected; **any material NORA difference reported to the user before B2** |
| **B1** Refactor shell | Extract ERD body; move side-panel shell to shared | A | 1 d | No behaviour change; all existing data-model + catalog tests green unchanged |
| **B2** Backend semantics | Migration 1194 (`data_model_context_refs`, relationship/entity typed columns, `data_model_entity_links`), op-based conceptual rules, schema v3, label capture at publish, role registry + defaults, entity links (§11.3), transfer remap, export/import | A | 4 d | Hash-stability test; API tests success/403/404/422; transfer round-trip |
| **C** Discovery | `discovery.py` + endpoint; preview dialog + `discoveryOps` | B2 | 2 d | Multiple relation types per pair preserved; hidden cards absent; not-in-effect relations excluded |
| **B3** Conceptual workspace | Header/purpose, inventory panel, canvas nodes/edges/groups, toolbar, empty state, prefs, responsive/RTL | B1, B2 | 4 d | Opening a conceptual model shows no PK/FK tools; layout bands as Explore Catalog |
| **D** Semantic modelling | Relationship dialog, inspectors (concept/relationship/context/domain/model), new concept, context filter, domain grouping, auto-layout | B3, C | 3 d | Create/edit relationship with no keys; context toggle leaves concepts in place |
| **E** Governance & traceability | Create dialog (level, description, scope, state), revision viewer with drift, concept inspector links list, role-registry admin panel, legacy-structure read-only section (D-5) | B2, D | 3 d | Rename card after publish → revision shows captured name + drift note |
| **F** Acceptance | Docs (`docs/guide/data-models.md` + screenshots in `pages.ts`), `/translate` (AR), CHANGELOG + VERSION minor bump (2.74.0), browser walkthrough Service + HR, RTL/dark/compact, a11y keyboard pass | all | 2 d | §10 complete; `mkdocs build --strict` |

*Estimates are agent-working-days, indicative.

Order: A → B1 ∥ B2 → C → B3 → D → E → F. B1 and B2 touch disjoint files and can run in parallel sessions.

---

## 10. Test plan

- **Backend unit** (`tests/services/test_data_model_semantic.py`): context ops; conceptual rejects attribute/key/fk ops; relationship extensions defaults; canonical v2 hash unchanged for models without new fields; v3 emitted only when used; inverse ops for new ops (undo).
- **Backend discovery** (`tests/services/test_data_model_discovery.py` / `tests/api/`): picked hidden → 404; hidden neighbour omitted; archived excluded; relation not in effect excluded; two relation types same pair → two rows; direction preserved; cap/truncation.
- **API** (`tests/api/test_data_models.py`): create with state/description; discovery 403 without `data_models.edit`; restricted model 404 for non-shared; command adding unreadable context card → 404; removing a context ref the caller cannot see is kept; publish captures labels; revision payload shows captured label + live drift.
- **Transfer** (`test_workspace_io_data_models.py`): context refs, source relation ids and captured labels remapped in drafts and revisions.
- **Frontend Vitest**: `conceptualProjection`, `conceptualLayout`, `discoveryOps` (pure); `ConceptualWorkspaceBody` renders purpose header and no key tools; preview include/exclude; relationship dialog has no key fields; context toggle; revision viewer read-only; existing `DataModelWorkspace.test.tsx` and catalog tests unchanged.
- **Regression**: logical/physical workspace, reverse engineering, Explore Catalog. **Gate 1 follow-up 7:** live browser checks of the Physical designer (a physical model created by reverse engineering or import in the isolated database) and of a TOGAF-profile isolated database, in addition to NORA.
- **Persisted relationships (G-1):** manual and accepted inventory relationships survive save, reload, publish, export/import and workspace transfer; inventory change never alters a draft or revision; drift classes new / changed / missing / manual; hidden-card omission on read and 404 on write.
- **Browser** (Chrome, real app): Service & HR walkthroughs at 1440, 1366×768, 950, 768, <600; Arabic RTL + dark; keyboard-only add concept / draw relationship / open inspector.
- **Performance**: 50 concepts + 100 context cards render and auto-layout < 1 s; discovery on 50 cards < 500 ms on demo data.
- **Mutation gate**: in CI only (no local mutmut/stryker).
- Per memory: the user may defer tests to a later pass — anything not run is recorded as **not verified** in the PR.

---

## 11. Decisions (approved 2026-12-15)

### 11.1 Approved outcome — binding for implementation

| ID | Approved decision | What it changes in this plan |
|---|---|---|
| D-0 | Gate 0 approved. Complete WP-A — live metamodel verification and current UI screenshots — before implementation. | WP-A is a hard gate; report material NORA metamodel differences before incompatible changes. |
| D-1 | **Explicit, metamodel-driven concept, domain and context roles.** Do not treat every `Data`-category type as a conceptual node. | Roles come from an explicit role registry (§11.2), not from category. Default: `DataObject` → concept; `DataDomain` → domain; context types per D-2 + capability, process, organisation, org unit, application. Types absent or hidden in the live metamodel are skipped, never hardcoded into rendering. |
| D-2 | Support `BusinessContext` and `GovService` as **distinct** context types. | Separate type chips, filters, legend entries and icons; neither is merged into a generic "service". |
| D-3 | Defer creating inventory relationships; **support discovery of administrator-configured eligible semantic relationships.** | Discovery only returns relation types marked eligible in the role registry (§11.2), with a default eligible set from §3.2. Designer never writes relations to the inventory. |
| D-4 | Defer promotion to inventory. Support model-local draft concepts and linking to existing cards. | §5.5 as written; no promote action. |
| D-5 | Preserve legacy attributes and keys in a **read-only section**, without freezing the draft or deleting existing content. | Backend conceptual rule is **op-based**, not state-based: in a conceptual model, `attribute.create/update/move`, `key.set` and FK/key/identifying fields on relationships are rejected (`DM_CONCEPTUAL_KEYS`); existing legacy rows are left untouched and never fail validation, so every other edit keeps working. No migration deletes or converts them. Deleting a concept that still carries legacy structure asks for explicit confirmation listing what goes with it. Legacy rows appear in a read-only "Legacy structure" inspector section. |
| D-5b | Typed database columns and tables. | §7.3 typed design: `data_model_context_refs` table + typed columns on relationships/entities. |
| D-6 | Reuse existing workspace components; do not redesign Explore Catalog. | Import `WorkspaceSidePanel`, `SideResizer`, `catalogLayout`, `useElementWidth` from where they are; no change to their behaviour. Any needed prop must be additive and default to today's behaviour; Explore Catalog tests stay unchanged and green. |
| D-7 | Service Sustainability and HR examples as **test fixtures only**. | No seed change. |
| D-8 | Explicit cross-model entity links with **revision-aware traceability, immutable approved baselines and appropriate access control.** | §8 recommended design, made binding — see §11.3. |
| D-9 | Target version 2.74.0. | One bump for the branch; `## [2.74.0]` in CHANGELOG. |

### 11.2 Role registry (D-1, D-3)

- Stored in `app_settings.general_settings` under its own key (e.g. `data_model_roles`), written key-scoped (`.claude/rules/settings-and-seed.md`); it is a small settings object, not a cache.
- Shape: `{ "concept_types": [...], "domain_types": [...], "context_types": [...], "eligible_relation_types": [...] }` — card-type keys and relation-type keys only.
- Defaults when unset: concept `["DataObject"]`; domain `["DataDomain"]`; context `["BusinessCapability","BusinessProcess","BusinessContext","GovService","Organization","OrganizationalUnit","Application"]`; eligible relations = the "Use in L1" rows of §3.2 plus the context-to-context list under it, **plus `relGovServiceToDO` (amendment GA-2, 2026-12-16)**; the nine further types in §11.6 are not in the default until approved. Defaults are filtered at read time against the live metamodel (missing/hidden types dropped).
- Validation: every key must exist in the metamodel; a type may hold one role only; relation types must connect two role-bearing types.
- Read: included in `/settings/bootstrap` (small, public to authenticated users) or a dedicated `GET /data-models/roles` — decide in B2 by size; write: admin endpoint gated by `admin.metamodel` (or the existing metamodel-admin permission — verify key in `core/permissions.py`), audit-logged via `audit_log.record`.
- UI: a "Conceptual modelling roles" panel in the data-model admin area (or metamodel admin) — WP-E. Until then, defaults apply.
- Workspace transfer: the setting travels with the workspace bundle like other preferences.

### 11.3 Cross-model entity links (D-8)

- Table `data_model_entity_links (id, from_model_id, from_entity_id, to_model_id, to_entity_id, kind, to_revision_number NULL, created_by, created_at)`; kinds `refines` (logical → conceptual) and `implements` (physical → logical). Composite FK on the *from* side (`(from_model_id, from_entity_id)` → entities, cascade); the *to* side references `data_models.id` (cascade) and is validated in the service (target entity may later be removed → link shows "target removed", never silently retargeted).
- **Revision-aware:** a link may pin `to_revision_number`; the target is then read from that immutable revision snapshot, so later edits to the target draft don't change what the link means. Unpinned links follow the target draft and are marked "draft".
- **Immutable baselines:** links are part of the *from* model's semantic state, so publishing the from-model snapshots them (with captured target model name, entity name, and pinned revision). A published revision's links never change.
- **Access:** creating a link needs edit access on the from-model and view access on the to-model (`access.py`); reading returns a link only if the caller can view both models — otherwise it is omitted (no id, no name), as for hidden cards.
- Writes go through the from-model's command batch (`link.create`/`link.delete`) for revision, undo and audit; a write that replaces links keeps the ones the caller cannot see.
- Workspace transfer: both model ids remapped; links whose target model is outside the bundle are dropped with a report line.
- L1 package delivers table, ops, API read (`GET /data-models/{id}/entities/{eid}/links` both directions) and the concept inspector's read-only "Represented in logical models" list; the logical-side picker belongs to the L2 package.

### 11.5 Gate A amendments (approved by the user 2026-12-16)

Recorded after the Gate A review of `dev/conceptual-data-model/WP-A-findings.md`. They amend §5, §7.3, §11.1 and §11.2; nothing else in §11 changes.

| ID | Amendment | Changes | Status |
|---|---|---|---|
| GA-1 | **F-1 → modified Option A ("A+"): persistent model-local conceptual groups.** D-1 and the NORA profile stay unchanged. When no visible domain type is available, Level 1 organises concepts into **groups that belong to the model**: not inventory cards, not governed enterprise data domains. | §5.8 replaced by GA-1 requirements below; §7.3 schema — see GA-1b. | Approved |
| GA-1a | Group requirements: create, rename, move and delete groups; assign and remove existing entities (inventory-backed or draft); ungrouped entities and cross-group relationships allowed; group identity, membership and layout persisted; groups in exports and reports; deleting a group never deletes an inventory card (members become ungrouped); groups kept across saves and in revisions; when a `DataDomain` (any registered, visible domain type) is available, a group may be **explicitly** associated with one existing domain card; **never** convert or match groups by name; one-role-per-type rule kept; NORA metamodel not modified; hidden-type filtering never bypassed. | Binding for WP-B2, WP-B3, WP-D, WP-E. | Approved |
| GA-1b | **Schema for groups.** The Gate A proposal (one nullable column on `data_model_context_refs`) was evaluated against GA-1a and found inadequate (see WP-B2 evaluation in §7.3a). A dedicated `data_model_groups` table + `data_model_entities.group_id` is proposed instead. Per the user's instruction this is a material change to the approved database design, so it is **presented for approval before implementation**. | §7.3a. | **Approved by the user 2026-12-16** ("Approve, start WP-B2") |
| GA-2 | **F-2:** add `relGovServiceToDO` (GovService → DataObject, "uses") to the default eligible relation list. The other nine proposed types are **not** enabled until the user approves them from the analysis table in §11.6. | §11.2 default list. | Approved (1 of 10) |
| GA-3 | **F-3:** terminology correction ("not eligible by default", never "hidden by default", for relation types that are not hidden). | §3.2. | Approved |
| GA-4 | **F-4:** the concept inspector shows the NDMO attributes of the linked `DataObject` — classification (`dataClassification`), PII (`piiFlag`, beside `isPersonalData`), authoritative source (`authoritativeSource`) and the other §WP-A F-4 fields — **read-only**, labelled "From inventory". Inventory-backed values are never edited from the conceptual designer unless inventory editing is separately approved. | §5.9. | Approved |
| GA-5 | **F-5:** keep the metamodel validation and regression tests (`backend/tests/services/test_conceptual_examples.py`). | §10. | Approved |
| GA-6 | **Environment:** never start the backend against the existing local `turboea` database without authorisation. Use an isolated database built with the product's own migrations and seed configuration to validate the fixtures, capture baseline screenshots and run regression tests; report a blocker if that is impossible. | §10, §12. | Approved |
| GA-7 | **Authorisation:** WP-B1 approved to start. WP-B2 approved subject to GA-1a; if groups need a material change to the approved database design, stop and present the schema first (→ GA-1b). Gate sequence unchanged; stop at Gate 1. No merge, release, PR or newer `main` without approval. Target version stays 2.74.0. | §9, §12. | Approved |

### 11.6 F-2 — the nine further relation types (analysis for approval; **not enabled**)

Counts: "NexaTech" = rows in the local NexaTech demo database (WP-A dump); "NORA demo" = rows in `seed_demo_nora.DEMO_RELATIONS`. Profile: "NORA" = both endpoint types visible under the NORA profile; "TOGAF" = an endpoint type is hidden under NORA (`Organization`, `BusinessContext`), so the type only matters on a TOGAF install.

| Relation key | Source → target | Direction (label / reverse) | Business meaning | Profile | Example usage | Reason for default inclusion | Diagram clutter |
|---|---|---|---|---|---|---|---|
| `relGovServiceToApp` | GovService → Application | supported by / supports; n:m | The application that delivers a government service | NORA | *Issue Commercial Registration* supported by *CR Core System* (NORA demo, 4 rows); NexaTech 0 | Links two context cards a conceptual model commonly shows (service and source application) | Medium: one edge per service–app pair; services often use several apps |
| `relGovServiceToBC` | GovService → BusinessCapability | supports / is supported by; n:m | The capability a service realises | NORA | *Issue Commercial Registration* supports *Licensing & Permits* (NORA demo, 3 rows); NexaTech 0 | Places services under the capability context the model already shows | Low–medium |
| `relOrgToGovService` | Organization → GovService | provides / is provided by; n:m | Which organisation provides a service | TOGAF only (`Organization` hidden under NORA) | No demo rows (NORA demo 0, NexaTech 0); illustrative: an organisation provides a service | Ownership context on TOGAF installs; NORA uses `relNora2GovServiceOrganizationalUnit` | Low |
| `relNora2GovServiceOrganizationalUnit` | GovService → OrganizationalUnit | is owned by / owns; n:1 | The unit that owns a service | NORA | *Issue Commercial Registration* is owned by *Business Services Sector* (NORA demo, 2 rows) | NORA ownership of a context service; at most one per service | Low (n:1) |
| `relNora2ApplicationBusinessProcess` | Application → BusinessProcess | automates / is automated by; n:m | The application that automates a process | NORA | No demo rows; illustrative (HR fixture): *Workforce Records System* automates *Employee Onboarding* | Joins the source application and the process that uses the data | Medium; overlaps `relProcessToApp` (same pair, opposite direction) — both would be shown as separate edges by the one-row-per-type rule |
| `relNora2ApplicationOrganizationalUnit` | Application → OrganizationalUnit | is owned by / owns; n:1 | The unit that owns an application | NORA | No demo rows; illustrative (HR fixture): *Workforce Records System* is owned by *Human Resources Department* | Ownership of a source application | Low (n:1) |
| `relNora2BusinessCapabilityOrganizationalUnit` | BusinessCapability → OrganizationalUnit | is achieved through / achieves; n:m | The unit that delivers a capability | NORA | No demo rows; illustrative (HR fixture): *Human Resources Management* is achieved through *Human Resources Department* | Capability ownership context | Medium on large capability maps |
| `relAppToBizCtx` | Application → BusinessContext | supports / is supported by; n:m | The application that supports a value stream, journey or product | TOGAF only (`BusinessContext` hidden under NORA) | *Siemens Teamcenter* supports *New Product Introduction* (NexaTech, 9 rows) | Context for TOGAF installs that model value streams | Medium |
| `relOrgToBizCtx` | Organization → BusinessContext | owns / is owned by; n:m | The organisation that owns a value stream, journey or product | TOGAF only | *Engineering Division* owns *New Product Introduction* (NexaTech, 8 rows) | Ownership context on TOGAF installs | Low–medium |

All nine are context↔context: none touches a concept, so they only ever add edges inside the optional context overlay, which the person can switch off (§5.7). Recommendation, for the user's decision: enable the four NORA ownership/delivery types (`relGovServiceToApp`, `relGovServiceToBC`, `relNora2GovServiceOrganizationalUnit`, `relNora2ApplicationOrganizationalUnit`); leave `relNora2ApplicationBusinessProcess` (duplicates `relProcessToApp` in the opposite direction) and `relNora2BusinessCapabilityOrganizationalUnit` (clutter) for an admin to add; the three TOGAF-only types are harmless on NORA (filtered out) and useful on TOGAF.

### 11.7 Gate 1 review (2026-12-16) — decision register

Gate 1 was reviewed and **conditionally accepted**: the WP-B2 and WP-C results stand; G1-1 must be built into WP-B3 before its implementation.

| ID | Decision / follow-up | Status |
|---|---|---|
| G1-1 | **Context relationship persistence — discover, then persist.** Inventory relationships are never drawn live as the authoritative structure of a saved model. Discover → preview → architect selects → persist accepted relationships in the model → render saved models from persisted relationships → detect and report differences with the live inventory → never silently add, remove or replace persisted relationships when the inventory changes. Preserves As-Is / Transition / To-Be models and published revisions. Answers the Gate 1 open question (§12). | **Approved by the user.** Schema: proposal `dev/conceptual-data-model/WP-B3-context-relationship-schema-proposal.md` (recommends Option C, a dedicated `data_model_concept_relationships` table, amending unreleased migration 1194; questions Q1–Q9) — **awaiting approval; no schema change until then** |
| G1-2 | Published revisions keep accepted topology, direction and labels; inventory changes never alter approved structure; current access restrictions apply when reading historical revisions. | Approved; design in proposal §6–§7 |
| G1-3 | Identify new, changed, missing-from-inventory and manual relationships; minimum capability for 2.74.0, no full synchronisation UI if it expands scope. | Approved; proposed minimum in proposal §9.2 (Q8) |
| G1-F1 | Conceptual revision hashes detect meaningful conceptual changes without changing Logical / Physical hashes. | Proposal §6 (v3 hash form, Q6) |
| G1-F2 | Never display unstated cardinality as 0..*. | Proposal §5.1 (NULL = not stated); WP-B3 rendering |
| G1-F3 | Audit logging for group, context reference, model link and relationship changes. | Proposal §11; WP-B3 |
| G1-F4 | Preserve the approved hidden-card security behaviour. | Proposal §7 (Q5) |
| G1-F5 | The nine unapproved relation types (§11.6) stay disabled. | Unchanged |
| G1-F6 | Complete Arabic translation before final release validation. | WP-F `/translate` |
| G1-F7 | Live TOGAF and Physical designer browser regression in the remaining test plan. | §10 |
| G1-F8 | Validate the integrated discovery preview once the WP-B3 canvas is available. | Gate 2 |
| G1-UX | Distinct visuals for concepts, model-local groups, organisational context, business/government service context, application context and other approved roles; independent relationships between the same endpoints incl. opposite directions; manual and accepted relationships survive save, reload, publish, export and workspace transfer; reuse existing inventory and discovery components. | WP-B3 / WP-D (proposal §13) |
| G1-GOV | NORA metamodel unchanged; Logical / Physical behaviour unchanged; isolated test database only; no merge, release, PR or newer `main`; target 2.74.0. | Standing |

### 11.8 WP-B3 relationship schema — approved decisions (2026-12-16)

Approval of `dev/conceptual-data-model/WP-B3-context-relationship-schema-proposal.md`. Binding for WP-B3 and WP-D.

| Q | Decision | Conditions |
|---|---|---|
| Q1 | **Option C.** Dedicated `data_model_concept_relationships` for every Level 1 relationship; `data_model_relationships` restored to its `main` structure. | Reuse common engine infrastructure (command store, revisions, undo, access, transfer); no duplicate engine. Endpoint integrity, same-model ownership (composite FKs) and conceptual-only restriction enforced; each end references exactly one entity or one context ref. |
| Q2 | **Amend 1194 in place.** | Only after confirming 1194 was never released or applied to a persistent shared or production environment (else stop, propose 1195). Confirmed 2026-12-16: 1194 is only on `feature/conceptual-data-model` (no tag, no release); the user's local `turboea` database is at `1193`; only the isolated `turboea_cdm` (`localhost:5433`) ran 1194. Rebuild the isolated database and fixtures; never modify `turboea`; validate upgrade, downgrade, re-upgrade and ORM consistency. |
| Q3 | **New conceptual relationships never go into the legacy table.** | `relationship.create` refused in conceptual models; legacy relationships may be renamed, deleted and restored by undo. Existing conceptual models and published revisions stay compatible; historical revisions are never migrated or rewritten. Coexistence (export, publishing, versioning) documented. |
| Q4 | **Cardinality only between two conceptual entities.** | Unknown is stored and shown as unknown, never 0..* or any assumed value. Context relationships use labels and direction, no ERD notation. |
| Q5 | **Hide the whole relationship** when an endpoint or any referenced inventory card is unreadable. | Canvas, API, revisions, discovery and comparison, inspectors, reports and exports; counts, validation messages and metadata disclose nothing; filtering never mutates the saved model. |
| Q6 | **Versioned conceptual hash form.** | Logical, Physical and legacy conceptual hashes unchanged. Covers groups, membership, context refs, relationship semantics, accepted provenance; excludes visual and transient state; deterministic and transfer-stable. Tests: semantic changes alter it, id remapping does not. Service and HR rebuilt in the new format. |
| Q7 | **Typed manual relationships allowed** (Transition / To-Be). | Eligibility, endpoint compatibility and direction validated against the metamodel; no live inventory relation required; manual clearly distinct from inventory-backed; provenance never fabricated; a missing inventory relation never silently becomes manual; nothing is written to the inventory. |
| Q8 | **On-demand comparison** is enough for 2.74.0. | States matched / new / changed / missing / manual; explicit undoable actions; the saved architecture stays until the architect accepts a change; no automatic, background or bulk sync; never modifies a published revision. |
| Q9 | **Conditional.** A permanent card deletion may remove dependent draft references and relationships. | Dependency warning before deletion naming affected models (only those the admin may view); deletion and its impact audited; revisions keep their topology and captured metadata subject to access and deletion policies; hidden, soft-deleted (archived) and permanently deleted cards tested separately. If the deletion infrastructure cannot carry the warning without material out-of-scope change, report before implementing destructive behaviour. Assessment 2026-12-16: `GET /cards/{id}/archive-impact` already feeds the archive/delete dialog and can carry an additive `data_model_references` list. |

Also required: all eight Gate 1 follow-ups; the nine relation types stay off; NORA and TOGAF profiles unchanged; Explore Catalog, Logical and Physical behaviour preserved. Testing list and Gate 2 evidence (screenshots, schema evidence, test results, known limitations, changed files, commit hashes) per the approval; anything not tested is recorded as not verified. No merge, release, PR or newer `main`; version 2.74.0.

### 11.4 Original options (kept for the record)

| ID | Decision | Recommendation |
|---|---|---|
| D-1 | Which card types are offered as **concept** vs **context** in the inventory panel: fixed defaults (`DataObject` concept; `DataDomain` domain; `BusinessCapability`, `BusinessProcess`, `BusinessContext`, `GovService`, `Organization`, `OrganizationalUnit`, `Application` context) or an admin setting | Defaults by category (`Data` category → concept candidates; selected Business/Application types → context) plus an admin setting in `general_settings` later; start with defaults read from metamodel |
| D-2 | Service role: `BusinessContext` (subtype businessProduct), NORA `GovService`, or both | Both, as context |
| D-3 | Add an admin-configured DataObject↔DataObject business relation type to the inventory (so approved relationships can become enterprise facts)? | **No in L1** — keep business relationships model-local; revisit with a "publish relationship to inventory" feature later |
| D-4 | Promote a draft concept to a canonical `DataObject` card from the designer | **Defer**; L1 only links to existing cards |
| D-5 | Existing conceptual models that already hold attributes/keys: (a) keep read-only legacy section, (b) block, (c) migrate kind to logical | (a) |
| D-5b | Draft storage of new fields: typed columns/table vs one JSONB column | Typed columns + `data_model_context_refs` table |
| D-6 | Move Explore Catalog's side-panel shell to a shared folder (touches catalog imports only) or import from `catalog/` | Import from `catalog/` now; move later — honours "do not redesign Explore Catalog" |
| D-7 | Service Sustainability / HR examples: test fixtures only, or also a demo seed | Fixtures only |
| D-8 | L1↔L2 link: new `data_model_entity_links` table vs indirect via shared card | New table, pinned to revision optionally |
| D-9 | Version bump | Minor → 2.74.0, one bump for the whole branch |

---

## 12. Implementation checklist, gates, branch strategy, release

**Branch:** work continues on `feature/conceptual-data-model` (this branch, which holds the plan). Optional parallel sessions for B1 and B2 on sub-branches merged back into it. One PR to `main` at the end of F, using `.github/pull_request_template.md`, opened only when the user asks. **No merge into `main` and no release without the user's approval.**

**Gate 0 — approved 2026-12-15** (§11.1).
**Gate A** after WP-A: findings + screenshots; stop and report if the live NORA metamodel differs materially from §3. **Reached 2026-12-16: material difference F-1 reported; screenshots outstanding (app not running on this PC).**
**Gate 1** after B2+C: backend green, hash-stability proven, transfer round-trip.
**Gate 2** after B3+D: browser screenshots of Service example desktop + compact + RTL.
**Gate 3** after E+F: full acceptance list (prompt §8) evidenced; Explore Catalog, Logical and Physical regression green; report to the user — merge/release only on their approval.

Checklist:
- [x] WP-A screenshots (current state, before): models list, create dialog, conceptual model open (ERD tools visible), import dialog with "Add key" checked, relationship dialog key section → `dev/conceptual-data-model/before-*.png` (2026-12-16, isolated environment, from `4209d78cb`)
- [x] Runtime metamodel confirmed (A-1) and §3 tables corrected if different (WP-A, 2026-12-16)
- [x] Service & HR fixture helper (`backend/tests/conceptual_examples.py`, D-7) — pure plan tested; DB builder not yet run
- [x] Gate A amendments GA-1…GA-7 recorded (§11.5) and F-2 analysis table (§11.6)
- [x] Isolated database (own PostgreSQL instance, product migrations + seed) for fixtures, screenshots and regression (GA-6) — `localhost:5433`, `turboea_cdm` / `turboea_test`
- [x] Service & HR fixtures validated in the isolated NORA database (3/3 and 7/7 relations)
- [x] WP-B1: ERD body extracted (`erd/ErdWorkspaceBody.tsx`, `workspace/useModelSession.ts`, `workspace/WorkspaceFrame.tsx`); `DataModelWorkspace.test.tsx` unchanged 73/73; screenshot parity with baseline
- [x] GA-1b group schema approved by the user before WP-B2 schema work (2026-12-16)
- [x] WP-B2 backend: semantic engine (context cards, groups, semantic relationship fields, cross-model links, level rules), store, role registry + routes, PATCH details, read shaping under `CardReadScope`, publish label capture, export/import (2026-12-16)
- [x] WP-C: `discovery.py` + `POST /{id}/inventory-discovery`; `conceptual/discoveryOps.ts` + `DiscoveryPreviewDialog.tsx` with tests; not mounted until WP-B3 (2026-12-16)
- [x] Gate 1 open question answered by G1-1 (discover, then persist) — §11.7
- [x] WP-B3 relationship schema proposal written (`dev/conceptual-data-model/WP-B3-context-relationship-schema-proposal.md`, 2026-12-16)
- [x] WP-B3 relationship schema approved (Q1–Q9, §11.8, 2026-12-16); 1194 confirmed unreleased and not deployed
- [x] Card-deletion dependency warning + audit of its impact on data models (Q9) — **backend done in `229a8c2e3`** (`card_dependents.py`; `archive-impact` returns `data_model_references`; delete paths audit it). **Gate 2:** backend archive-impact visibility/count tests and the UI warning/type/test added.
- [x] WP-B3 conceptual canvas + integrated discovery preview (`7915242a3`: concepts, context cards, group frames, one curve per relationship, picker → preview → one command; side panel read-only)
- [x] WP-D: relationship dialog + form tests (unknown cardinality stays “Not stated”), editable inspectors, draft concepts, context-type filter, group editing/membership/movement, grouped auto-layout, on-demand comparison with explicit accept/detach. Shared responsive inspector shell reused.
- [x] Gate 2 evidence collected: screenshots, schema evidence, tests, limitations and changed files in `dev/conceptual-data-model/Gate-2-evidence.md`. **Awaiting user review; WP-E/F not started.**
- [x] Persisted relationships + drift check (G1-1…G1-3) — **persistence done and tested** (`data_model_concept_relationships`, provenance stamped by the server, `test_data_model_conceptual.py`); **drift check backend done** (`comparison.py`, `GET /data-models/{id}/inventory-comparison`) **tested at Gate 2**, including read-only published-revision comparison; comparison panel and explicit accept/detach implemented.
- [x] Conceptual v3 hash form (G1-F1): `conceptual-1`, tested (`test_every_semantic_change_moves_the_conceptual_hash`, `test_the_conceptual_hash_form_is_versioned_and_existing_hashes_stay`, `test_accepted_provenance_is_in_the_hash_but_its_card_ids_are_not`)
- [x] Unstated cardinality shown as "not stated" (G1-F2) — canvas draws cardinality only where stated and the side panel shows "Not stated" (`7915242a3`); the WP-D dialog and inspector preserve it (browser + regression test).
- [x] Live browser regression: Physical FK editor and a separately seeded TOGAF-profile database (G1-F7); see Gate 2 report.
- [x] Integrated discovery preview validated in the WP-B3 canvas (G1-F8): concept + process + recorded directed relation; cancelled without applying.
- [x] Audit log items for group, context-card, link and concept-relationship changes (G1-F3; three-place item-kind change; proposal §11) — **implemented in `229a8c2e3`** (`data_model/audit.py`, `audit_changes.py`, EN labels in `admin.json`). **Gate 2:** tests cover the new item families, accepted/detached/redesigned relationships and contract validation; group-order changes now emit an audit item too.
- [ ] Nine further relation types (§11.6): user decision
- [ ] Read `.claude/rules/workspace-transfer.md`, `relations.md`, `card-read-scope.md`, `db-sessions-events-audit.md`, `frontend-patterns.md`, `diagrams.md`, `testing-ci.md`, `docs.md` before the matching WP
- [x] Migration `1194_*` with server defaults; models import in `models/__init__.py` (upgrade, downgrade and re-upgrade checked on a copy of the isolated 1193 database; autogenerate compare: 0 differences)
- [x] Workspace-transfer checklist done (four sections in `sections.py`, revision rewriter extended, round trip with a wiped inventory in `test_workspace_io_conceptual.py`; `dataModelRoles` travels as a workspace preference)
- [x] `ruff format . && ruff check .` before each commit
- [x] `python scripts/dump_openapi.py` after API changes (WP-B2/C routes)
- [x] EN/AR translation workflow applied with locale scripts; Sonnet unavailable, translated directly. UI locale report has no missing/empty/placeholder gaps.
- [x] EN/AR docs, screenshots and `pages.ts` entries updated. Strict build attempted, blocked by eight existing code-file links in `docs/ADMImplementationPlan.md`; Gate 3 remains pending.
- [x] CHANGELOG `## [2.74.0] - 2026-12-17` + VERSION 2.74.0
- [ ] No GitHub comments; PR title/body once, when the user asks

**Release validation:** build images, run migrations on a copy of the demo DB, open every existing data model (all three kinds) and published revision, verify hashes unchanged (script comparing `semantic_hash` recompute vs stored), Service + HR walkthrough, Explore Catalog smoke.

### Continuation status — 2026-12-17

WP-E and WP-F implementation is recorded in `dev/conceptual-data-model/Gate-3-status.md`. The user stopped further testing with “no tests”. Gate 3 is **pending**, with final checks and strict documentation build outstanding. No PR, merge or release. The nine optional relation types remain off.
