# WP-B3 — Context relationship persistence: schema evaluation and proposal

| | |
|---|---|
| Decision it serves | Gate 1 architectural decision G1-1, "discover, then persist" (plan §11.7) |
| Status | **Approved by the user 2026-12-16 with conditions — see plan §11.8 (Q1–Q9).** |
| Date | 2026-12-16 |
| Branch / base | `feature/conceptual-data-model` @ `2de69062a` (Gate 1); migration head `1194` (unreleased) |
| Target version | 2.74.0 (unchanged) |

## 1. The decision this implements

Relationships shown in a saved conceptual model are **persisted model content**. They are not drawn from the live inventory each time the model is opened. The inventory is a source the architect *discovers* relationships from:

1. Discover relationships from the live inventory.
2. Show them in the discovery preview.
3. Let the architect pick which ones to include.
4. Persist the accepted ones in the conceptual model.
5. Draw saved models from their persisted relationships.
6. Detect and report differences between the persisted relationships and the live inventory.
7. Never add, remove or replace a persisted relationship silently because the inventory changed.

This is what keeps As-Is, Transition and To-Be models, and published revisions, stable while the inventory moves.

## 2. What exists today (Gate 1, `2de69062a`), confirmed in source

| Piece | Where | What it does now |
|---|---|---|
| Relationship rows | `data_model_relationships` (`models/data_model.py`) | Shared by all three levels. **Both ends are entities**: `parent_entity_id` and `child_entity_id` are `NOT NULL`, with composite FKs to `data_model_entities`. It also has the integer `parent_min`/`child_min` columns (`NOT NULL`), keys, FK members and `identifying`. |
| Conceptual fields | Migration `1194` added 6 columns to that shared table: `directed`, `reverse_name`, `cardinality_known`, `source_relation_type`, `source_card_id`, `target_card_id` | These are guarded by `DM_CONCEPTUAL_ONLY` (`semantic._check_kind_rules`) and left out of the canonical form while they hold their defaults (`CONCEPTUAL_DEFAULTS`). |
| Unstated cardinality | `semantic._unknown_ends` | Stored as `0..*` at both ends, with `cardinality_known = false`. The interim ERD body shows that placeholder as `0..*` (Gate 1 follow-up 2). |
| Context cards | `data_model_context_refs` (`card_id NOT NULL`, FK to cards `ON DELETE CASCADE`, unique per model) | The card behind a context ref cannot change: `context.update` touches only `role` and `ordinal`. |
| Discovery | `services/data_model/discovery.py`, `POST /{id}/inventory-discovery` | Returns eligible relations that are in effect, one row per relation type, in the type's own direction, scope-checked. `kind` ∈ `concept-concept`, `concept-context`, `context-context`. |
| Preview → ops | `frontend/.../conceptual/discoveryOps.ts` | **Stores only `concept-concept` relations.** Relations that reach a context card are listed but not stored. That is the open Gate 1 question, and every Service and HR inventory relation falls into it. |
| Provenance | `Relationship.source_relation = {type, source_id, target_id}` | Natural key of the inventory relation (`Relation` rows are idempotent on `(type, source_id, target_id)`, `.claude/rules/relations.md`). **The client supplies it and the server does not check it against the inventory.** A card that does not travel in a transfer turns it into "no provenance" without any trace (`store._source_relation` needs all three values). |
| Hash | `semantic.semantic_hash` → `canonical(include_traces=False, include_card_refs=False)` | Leaves out context refs, traces, provenance and links. **Adding or removing a context card, or linking a draft concept to a card, does not change the hash** (Gate 1 follow-up 1). |
| Read shaping | `conceptual.shape_semantic`, `service.visible_traces` | Hidden context refs are omitted. A relationship with a hidden provenance card **keeps the row but loses `source_relation`**, so to that reader it looks hand-drawn. |
| Write checks | `conceptual.check_card_writes`, `service._check_trace_writes` | A batch that adds, changes or removes a reference to a card the caller cannot read fails as 404. This also covers deleting an entity whose trace names a hidden card. |
| Undo | `semantic.inverse_ops` | Server inverses computed from a before/after diff. The orders are fixed: dependants first on delete, owners first on restore. |
| Transfer | `workspace_io/sections.py` (`DataModelRelationships` with `card_fk_columns=("source_card_id","target_card_id")`), `remap.rewrite_data_model_revision_row` | Cards and relations land under **new ids** on the target (`exporter.py` L165). Module PKs (entities, context refs, groups) keep theirs. |
| Audit | `services/data_model/audit.py`, `AUDIT_ITEM_KINDS` (`audit_changes.py` L84–100) | Covers entity, attribute, key, relationship and trace items. **No items for groups, context cards or links** (Gate 1 follow-up 3). |
| Inventory relation | `models/relation.py` | `type`, `source_id`, `target_id`, `attributes` (JSONB), `description`, `lifecycle`. "In effect" means `lifecycle_in_effect(_sql)`. |

**What follows:** the shared table cannot hold a relationship that has a context end unless it becomes polymorphic. Context cards must stay separate from entities (no fake entities). So the choice is between changing the shared table and adding a dedicated structure.

## 3. Requirements

| # | Requirement | Source |
|---|---|---|
| R1 | Entity → entity, entity → context, context → entity, and context → context (eligible relation types only) | Gate 1 decision |
| R2 | Several distinct relationships between the same two endpoints, including opposite directions | Gate 1 decision; `relations.md` "key by relation type" |
| R3 | Inventory-backed **and** manually designed relationships | Gate 1 decision |
| R4 | Direction, label and reverse label | Gate 1 decision |
| R5 | Cardinality may be left unstated, and is **never shown as `0..*`** | Gate 1 decision; follow-up 2 |
| R6 | Provenance of the source inventory relation | Gate 1 decision |
| R7 | Detect deleted or changed inventory relations | Gate 1 decision |
| R8 | Context cards are never entities | Gate 1 decision; GA-1 |
| R9 | Published revisions keep the accepted topology, direction and labels; inventory changes never alter them | Lifecycle requirements |
| R10 | Current access restrictions apply to historical revisions | Lifecycle requirements; follow-up 4 |
| R11 | No change to Logical or Physical behaviour, or to their hashes | Governance |
| R12 | No change to the NORA metamodel; the nine unapproved relation types stay off | Governance; follow-up 5 |

## 4. Options

### Option A — Extend `data_model_relationships` with polymorphic ends

Make `parent_entity_id` and `child_entity_id` nullable. Add `parent_context_id` and `child_context_id` (composite FKs to `data_model_context_refs`) and a CHECK that each end has exactly one of the two. Keep the six 1194 columns.

### Option B — Keep entity→entity where it is; add a table for relationships that have a context end

Concept→concept relationships stay in `data_model_relationships`, with the 1194 columns as built. A new `data_model_context_relationships` table holds every relationship that has at least one context end.

### Option C — One dedicated table for every Level 1 relationship; give the shared table back its pre-branch shape

A new `data_model_concept_relationships` table holds **every** relationship drawn in a conceptual model, for all four end combinations. Its ends reference either an entity or a context ref. The six columns 1194 added to `data_model_relationships` are removed. That migration is unreleased, so no installed database has them. The shared table, its ops and its validator then match `main` again. A conceptual model's legacy ERD relationships (models built with the ERD before this branch) stay in the shared table and appear read-only under "Legacy structure" (D-5).

### 4.1 Assessment

| Criterion | A — extend shared table | B — context-only table beside it | C — one conceptual table (**recommended**) |
|---|---|---|---|
| **Database integrity** | Weak. A CHECK cannot see the model's `kind`, so nothing in the database stops a context end in a logical or physical relationship. Integer min/max, `identifying` and FK members are meaningless on a context end but stay `NOT NULL` or present. | Good for the new table. The shared table keeps conceptual-only columns that only application code guards. | Best. Every column means something for every row. CHECKs enforce one end per side, cardinality only between entities, and provenance consistency (§5.1). The shared table regains its original invariants. |
| **Foreign keys** | Four composite FKs on one table, two of them nullable. Context ends need `ON DELETE CASCADE` (context refs cascade from card hard-delete), entity ends must not cascade. Mixed rules on one row. | Clean on the new table. Same rules split by table. | Clean: entity ends get no action (ops own the deletion, as today), context ends `CASCADE`, provenance cards `SET NULL`. |
| **Endpoint validation** | Every reader of `parent_entity_id` (validator, `describe_relationship`, audit, `plan_copy`, reverse engineering, ERD frontend) must handle `None`. | Two validators, two op families, two provenance checks for one concept ("a Level 1 relationship"). | One validator and one op family (`concept_relationship.*`). Endpoint, type and provenance checks are written once. |
| **Logical / Physical impact (R11)** | **High risk.** The core relationship type of the ERD becomes optional in Python and TypeScript, and every path above changes. | None beyond what 1194 already did (six guarded columns). | **None. The shared table and its code paths go back to `main`.** The ERD body never sees a conceptual relationship. |
| **Undo / redo** | Existing `relationship.*` inverses, plus context deletes must cascade into relationships. | Two collections to order in `inverse_ops`. | One new collection in `inverse_ops`: deleted before entities and context refs, restored after them. |
| **Publishing / revisions** | One collection, but each row's shape varies by kind. | Two collections; the revision viewer merges them. | One collection, `concept_relationships`, in the snapshot. |
| **Hash / schema version** | Changing the relationship form risks the canonical form of existing rows unless every new field is compacted. | v3 grows one collection. | v3 is redefined while still unreleased: the relationship extensions come out, the collection goes in. v1 and v2 forms are unchanged byte for byte (§6). |
| **Transfer / ID remap** | One section; the rewriter handles nested provenance. | Two sections and two rewriters for provenance. | One new section and one rewriter branch. The shared section goes back to `main`. |
| **Import / export** | One shape with conditional fields. | Two collections. | One collection. Legacy `relationships` round-trip as today. |
| **Access control / hidden cards** | Context-end hiding is mixed into ERD shaping. | Two shaping paths. | One rule: a relationship is visible only if every card it names is readable (§7). |
| **Audit** | Existing relationship items need context-aware end names. | Two item builders. | One builder. Ends are named by entity name or card label. |
| **Migration / rollback** | Alter constraints on a populated shared table in every installation. Rollback must refuse when context ends exist. | Additive. | 1194 is unreleased, so 1194 itself is amended: no released database ever had the six columns, and rollback is 1194's own downgrade (§8). |
| **Complexity** | ~4 d, highest regression risk | ~3 d; permanent duplication | ~3.5 d (includes reworking the Gate 1 relationship extensions and their tests); smallest long-term surface |

**Why not A:** it puts conceptual-only semantics into the table the Logical and Physical designers stand on, and the database cannot confine them to conceptual models. That breaks R11 in spirit and adds regression risk for no gain.

**Why C over B:** B leaves two homes for one concept. Concept→concept relationships would live in a table built for keys, carrying placeholder integers for unstated cardinality (the source of follow-up 2), while context relationships live elsewhere. Drift detection, read shaping, audit, transfer and the canvas would each handle both. C costs about half a day more now, because the Gate 1 relationship extensions move. In exchange it removes the conceptual columns from the shared table, represents unstated cardinality as `NULL` rather than a placeholder, and gives every Level 1 relationship one definition.

## 5. Recommended design (Option C)

### 5.1 Table

```text
data_model_concept_relationships                       -- draft rows, conceptual models only
  model_id                  uuid         NOT NULL  FK data_models(id) ON DELETE CASCADE
  id                        uuid         NOT NULL
  name                      varchar(200) NOT NULL       -- verb phrase, read source → target
  reverse_name              varchar(200) NULL           -- read target → source
  definition                text         NULL
  directed                  boolean      NOT NULL DEFAULT true

  -- ends: exactly one of entity / context per side
  source_entity_id          uuid         NULL   FK (model_id, source_entity_id)  → data_model_entities(model_id, id)
  source_context_id         uuid         NULL   FK (model_id, source_context_id) → data_model_context_refs(model_id, id) ON DELETE CASCADE
  target_entity_id          uuid         NULL   FK (model_id, target_entity_id)  → data_model_entities(model_id, id)
  target_context_id         uuid         NULL   FK (model_id, target_context_id) → data_model_context_refs(model_id, id) ON DELETE CASCADE

  -- cardinality: NULL = not stated (never shown as 0..*)
  source_cardinality        varchar(4)   NULL   -- how many sources per target
  target_cardinality        varchar(4)   NULL   -- how many targets per source

  -- type and provenance
  relation_type             varchar(100) NULL   -- metamodel relation-type key, when typed
  origin                    varchar(10)  NOT NULL DEFAULT 'manual'
  inventory_source_card_id  uuid         NULL   FK cards(id) ON DELETE SET NULL
  inventory_target_card_id  uuid         NULL   FK cards(id) ON DELETE SET NULL
  inventory_fingerprint     varchar(64)  NULL   -- SHA-256 of the relation as accepted

  PRIMARY KEY (model_id, id)
  UNIQUE (id)                                                         uq_dm_crel_id
  CHECK num_nonnulls(source_entity_id, source_context_id) = 1        ck_dm_crel_source_end
  CHECK num_nonnulls(target_entity_id, target_context_id) = 1        ck_dm_crel_target_end
  CHECK source_cardinality IN ('0..1','1','0..*','1..*')  (or NULL)  ck_dm_crel_cardinality_values
  CHECK target_cardinality IN (same)                                  (same constraint)
  CHECK (source_cardinality IS NULL AND target_cardinality IS NULL)
        OR (source_entity_id IS NOT NULL AND target_entity_id IS NOT NULL)   ck_dm_crel_cardinality_ends
  CHECK origin IN ('manual','inventory')                              ck_dm_crel_origin
  CHECK origin = 'inventory' OR (inventory_source_card_id IS NULL
        AND inventory_target_card_id IS NULL AND inventory_fingerprint IS NULL)  ck_dm_crel_manual
  CHECK origin = 'manual' OR relation_type IS NOT NULL                ck_dm_crel_inventory_typed
  CHECK relation_type IS NULL OR directed                             ck_dm_crel_typed_directed
  CHECK source_context_id IS NULL OR target_context_id IS NULL
        OR relation_type IS NOT NULL                                  ck_dm_crel_context_pair_typed
  UNIQUE (model_id, relation_type, inventory_source_card_id, inventory_target_card_id)
        WHERE origin = 'inventory' AND inventory_source_card_id IS NOT NULL
          AND inventory_target_card_id IS NOT NULL                    uq_dm_crel_inventory (partial)
  INDEX (model_id, source_entity_id), (model_id, target_entity_id),
        (model_id, source_context_id), (model_id, target_context_id)
```

What each requirement maps to:

| Requirement | How the schema meets it |
|---|---|
| R1 four end combinations | One nullable entity column and one nullable context column per side, exactly one set (CHECK). Context→context requires a relation type (CHECK). Whether that type is eligible is checked by the service (§5.3), because the registry is a setting, not schema. |
| R2 same endpoints, several relationships, opposite directions | Rows are keyed by their own id. There is no uniqueness on endpoints. Two relation types between one pair, or `relProcessToApp` beside `relNora2ApplicationBusinessProcess` in the opposite direction, are separate rows. The only uniqueness is that **one inventory relation is accepted at most once per model** (partial unique index). |
| R3 inventory-backed vs manual | An explicit `origin` column, never inferred from nullable card ids, so provenance lost to a card purge or a partial transfer reads as "inventory, provenance unavailable", not as "manual". A manual relationship may still be **typed** (`relation_type` set, `origin = manual`), for example a To-Be relation that does not exist in the inventory yet. |
| R4 direction and labels | Ends are named `source`/`target`. A typed or inventory-backed relationship is stored in its relation type's direction and is always `directed` (CHECK). `name` and `reverse_name` default to the type's `label` / `reverse_label` and stay editable. The model keeps its own wording, which is what a revision preserves. |
| R5 unstated cardinality | `NULL` means not stated. The UI renders "not stated" and never `0..*`. Cardinality applies **only between two entities** (CHECK). Between a concept and a context card the inventory relation type's metamodel cardinality is shown read-only, labelled "From the metamodel". |
| R6 provenance | `relation_type` + `inventory_source_card_id` + `inventory_target_card_id` is the inventory relation's natural key (`Relation` is idempotent on it). It is never the relation's row id, which changes in a transfer. |
| R7 changed / deleted detection | `inventory_fingerprint` is SHA-256 over `{attributes, description, label, reverse_label}` of the inventory relation and its type when accepted. It contains no ids, so it survives transfer. A deleted relation is detected by its natural key (§9). |
| R8 context ≠ entity | Context ends reference `data_model_context_refs`. No entity row is ever created for a context card. |

### 5.2 Operations (semantic command engine)

- `concept_relationship.create | update | delete | put`, accepted in **conceptual** models only (`DM_CONCEPTUAL_ONLY` otherwise).
- Ends in ops: `source: {entity_id} | {context_id}` and `target: {…}`.
- **Provenance is set by the server, never trusted from the client** (this fixes the Gate 1 gap):
  - `create` with `inventory: {type, source_id, target_id}` makes the service look up the live relation. It must exist, be in effect, have both ends active and readable (`CardReadScope`, `mode="module"`) and be of an eligible type. The provenance cards must be the endpoint cards: a context end's card, or a `realizes_concept` trace card of the entity end. The source end must be the relation's source. The service then fills `origin = inventory`, `relation_type`, both card ids and `inventory_fingerprint`. Any check that fails → 404 for a hidden or missing card or relation, 422 otherwise (`DM_INVENTORY_RELATION`).
  - `update` with `accept_inventory: true` re-stamps the fingerprint from the live relation. This is the explicit "accept the current inventory state" action for a changed relation.
  - `update` with `detach_inventory: true` sets `origin = manual` and clears the provenance. This is the explicit "keep it as a designed relationship" action for a relation that went missing.
  - `put` (undo, import) restores a row exactly as given. It still passes `check_card_writes` for every card it names.
- Typed manual relationships (`relation_type` set, `origin = manual`): the type must be eligible and its source and target card types must match the ends. An entity end matches through its traced card's type, or, for an untraced draft concept, when the type's end is a concept-role type.
- `entity.delete` (`cascade`) and `context.delete` remove the concept relationships that reach them in the same batch. Without `cascade`, they refuse with `DM_ENTITY_IN_RELATIONSHIP` / `DM_CONTEXT_IN_RELATIONSHIP`, as entity deletion does today.
- `relationship.create` in a conceptual model is refused (`DM_CONCEPTUAL_RELATIONSHIP`: use `concept_relationship.create`). `relationship.update`, `relationship.delete` and `relationship.put` stay allowed, so legacy ERD relationships can still be renamed, deleted or undone and never block an edit (D-5, extended — **needs approval**, Q3).
- **Undo:** `concept_relationships` is added to `inverse_ops`. Created rows are deleted before `context_refs` and `entities`; deleted or changed rows are restored after them.

### 5.3 Validation

Structural (blocking) checks: ends exist in the model; name 1–200 characters; reverse name ≤ 200; cardinality values. Service-level checks at write time: type eligibility, end-type match and provenance (§5.2).

A registry change later (a type no longer eligible, a card type losing its role) **never removes a persisted relationship**. Rule 7 applies, and the drift check reports it instead (§9).

Advisories (info only): an unnamed manual relationship cannot occur, because `name` is required. Inventory-backed relationships whose provenance is unavailable are listed.

### 5.4 Removed from 1194 (unreleased)

- `data_model_relationships`: `directed`, `reverse_name`, `cardinality_known`, `source_relation_type`, `source_card_id`, `target_card_id`.
- `semantic.CONCEPTUAL_DEFAULTS["relationships"]`, `_unknown_ends`, the conceptual branch of `relationship.*`, `source_relation` handling in `conceptual.py` / `service.py` / `remap.py` / `store.py`, the `DataModelRelationships` `card_fk_columns`. They move to the new collection.
- The relationship-extension tests in `test_data_model_conceptual.py` (services + API) and `test_workspace_io_conceptual.py` are rewritten against the new collection. The logical/physical suites stay unchanged and must stay green.

## 6. Revisions, schema version and hashes (follow-up 1)

- **Snapshot:** `canonical` gains `concept_relationships` (sorted by id; every field, provenance included). It is emitted only when the collection is non-empty. `capture_labels` adds the provenance cards to `card_labels`, plus `relation_type_labels: {key: {label, reverse_label}}` for the types the revision uses, so a published revision keeps reading the same after a metamodel rename (R9). Its labels are the stored `name` / `reverse_name`. Nothing is read live to draw a revision.
- **Schema version:** v3 is unreleased, so its content is redefined rather than adding a v4. The relationship extension fields come out, `concept_relationships` goes in. Versions 1 and 2 are untouched.
- **Hash problem today:** the hash form leaves out every card reference so it survives a transfer. For a conceptual model that means most of its meaning (context cards, traces, provenance) is invisible to the hash.
- **Proposal: a v3 hash form, used only when a model emits schema v3.** It adds a *transfer-stable skeleton* of the conceptual references:
  - `context_refs` as `{id, role, ordinal}`: the card id is left out. A ref's card cannot change (`context.update` has no `card_id`), so the ref id stands for it.
  - `traces` as `{id, entity_id, mapping_kind}`, **only in the v3 form**. Legacy conceptual models with traces but no v3 content keep the v1/v2 form, so their hash does not move.
  - `groups` with `domain_associated: bool` instead of `domain_card_id`.
  - `concept_relationships` with every field except the two inventory card ids. Ends are module ids; `relation_type`, `origin` and `inventory_fingerprint` are included, so accepting an inventory change is a detected change.
  - `links` stay out: they may be dropped in a transfer whose bundle lacks the target model.
  - Guard: `trace.put` and `context.put` refuse to re-point an **existing** record id to a different card (`DM_REFERENCE_IMMUTABLE`). A different card is a new record, so the skeleton cannot miss a swap.
- **Effect:** logical, physical and every legacy conceptual model or revision hash exactly as before (existing hash-stability tests, plus a new test over a legacy conceptual fixture with traces). Only v3 models change. Today those exist only in the isolated database (the Gate 1 Service and HR models), and they are rebuilt.
- **Alternative considered:** a separate `conceptual_hash` column on `data_model_revisions`. Rejected: two hashes with overlapping meaning, and nothing it detects that the v3 form does not.

## 7. Access control and hidden cards (follow-up 4, R10)

One rule for the new collection: **a concept relationship is visible to a reader only if every card it names is readable**: the context card at each context end and both inventory provenance cards.

- **Read** (draft content, revision payload, export): a relationship naming any hidden card is omitted. There is no row, id, count or flag. This is stricter than the Gate 1 handling of `source_relation`, which kept the row and stripped provenance, so the relationship looked hand-drawn to that reader. Omitting it follows the CLAUDE.md rule ("no row, relation, node, count or id"). A card that was **deleted** after a revision was published is not hidden: the revision keeps the relationship under its captured label, as today.
- **Write:** a batch that creates, changes or removes a relationship naming a card the caller cannot read fails as 404. That includes deleting an entity or context card that would cascade into such a relationship. This matches how a hidden trace already blocks an entity delete. Fields a command does not name keep their stored values (keep-hidden).
- **Historical revisions** are shaped with the reader's **current** scope, as `revision_payload` does today.
- **Discovery and drift** list only relations whose two ends the reader can read (§9).

## 8. Migration and rollback

**Recommended: amend `1194_conceptual_data_model.py` in place.**

1194 is in no release, and only this branch's isolated database (`localhost:5433`, `turboea_cdm`) has run it. Amending it means no released database ever gets the six shared-table columns, so there is never an add-then-drop pair in one version.

- Upgrade: create `data_model_concept_relationships` with the constraints in §5.1. All other 1194 objects are unchanged.
- Downgrade: drop the new table first, then the rest of 1194 as now.
- Isolated database: rebuild it from migrations and the NORA seed. It is already a scripted rebuild (GA-6). Then rebuild the Service and HR fixtures through the API. Alternatively, run `alembic downgrade 1193` with the current 1194 code before switching. Never touch the local `turboea` database.
- Checks, as at Gate 1: upgrade, downgrade, re-upgrade on a copy; `alembic check` / autogenerate compare showing 0 differences.

**Alternative, if pushed migrations must not be edited:** a new `1195` that drops the six columns and creates the table. It is functionally the same, but it ships an add-and-drop inside 2.74.0. → **Q2.**

No data migration is needed in either case. Legacy ERD relationships stay in `data_model_relationships`.

## 9. Lifecycle: detecting differences without syncing (minimum for 2.74.0)

### 9.1 Classification

For a draft, or for published revision *n*, each relationship is placed in one category:

| Class | Meaning | How it is detected |
|---|---|---|
| **New in inventory** | An eligible, in-effect inventory relation between two cards the model already holds (concept traces + context refs) that is not persisted | The discovery query with picked = model cards, minus persisted natural keys. If a typed *manual* relationship matches it, the row carries `matches: <relationship id>` |
| **Changed in inventory** | Persisted, inventory-backed; the live relation exists but differs | Fingerprint mismatch (attributes, description, type label or reverse label). Also: type no longer eligible; endpoint card's type no longer matches; entity end no longer traced to the provenance card |
| **Missing from inventory** | Persisted, inventory-backed; the relation is gone | No relation with that natural key; or not in effect today; or an endpoint card archived; or provenance unavailable (card purged, or did not travel in a transfer) |
| **Manual** | Persisted, `origin = manual` (typed or not) | From the model alone |

### 9.2 Minimum capability (in scope for 2.74.0)

- **API:** `GET /data-models/{id}/inventory-drift?revision=<n>`. Permission `data_models.view` plus model view access; `CardReadScope` `mode="module"`. It returns the four lists, each row naming its relationship id or relation natural key, plus a `reason`, `checked_at` and `truncated`. Caps are 500 relations, as in discovery. It is read-only and computed on demand: no stored drift state, no background job.
- **UI (WP-D/E):** a **Compare with inventory** action in the model inspector and the revision viewer opens a panel with the four lists and their counts. After a check, edges on the canvas get a small marker (changed / missing). Explicit per-row actions, each one ordinary undoable command, are offered only on a draft:
  - New → **Add**: opens the existing `DiscoveryPreviewDialog` pre-filled with that relation.
  - Changed → **Accept current inventory** (`accept_inventory`).
  - Missing → **Remove from model** (`concept_relationship.delete`) or **Keep as designed** (`detach_inventory`).
- **Never:** automatic or bulk sync, scheduled checks, notifications, writes to the inventory (D-3), or any change to a published revision.

### 9.3 Deferred (not in 2.74.0)

A synchronisation-management screen, bulk accept/remove, drift history, drift notifications and a publish-time drift advisory (validation is pure today and would need an inventory read).

## 10. Workspace transfer, import and export

- New `EntitySection("DataModelConceptRelationships", …, card_fk_columns=("inventory_source_card_id", "inventory_target_card_id"))`, placed after `DataModelContextRefs`. The `DataModelRelationships` section goes back to `main` (no card FK columns).
- If a context ref is refused because its card is not in the bundle, the relationships that depend on it are skipped with a report line, never inserted dangling. A provenance card that does not travel → `NULL` with `origin = inventory`, reported as "provenance unavailable", **not** turned into "manual".
- `rewrite_data_model_revision_row`: remap `concept_relationships[*].inventory_source_card_id` / `inventory_target_card_id`. The `source_relation` branch is removed. `test_workspace_io_id_bearing_columns.py` is updated.
- Versioned JSON export/import: `concept_relationships` round-trips. Import runs the same card checks as commands (`put` semantics). Provenance is kept as exported and re-checked by the drift view, not at import.
- Workspace-transfer checklist (`.claude/rules/workspace-transfer.md`) is done in full in WP-B3.

## 11. Audit (follow-up 3)

`audit.command_items` gains builders for groups, context cards, links and concept relationships. Items name things by name or card label, never by id. New `AUDIT_ITEM_KINDS`:

- `data_group.added | removed | renamed | changed` (membership and domain association are listed under `changed`)
- `data_context.added | removed | changed` (role)
- `data_link.added | removed | changed` (pin)
- `data_concept_relationship.added | removed | changed`, plus `accepted` (inventory change accepted) and `detached` (kept as designed)

Each kind is the three-place change: `AUDIT_ITEM_KINDS`, the `securityLog.changes.*` templates (EN now, AR via `/translate`; the fork ships EN/AR) and the vocabulary. The guard tests are `test_audit_log_guard.py` and `securityLogChanges.test.ts`. The legacy `data_relationship.*` items stay for ERD relationships.

## 12. Gate 1 follow-ups: where each is handled

| # | Follow-up | Handled by |
|---|---|---|
| 1 | Conceptual revision hashes | §6, v3 hash form; logical, physical and legacy conceptual hashes unchanged |
| 2 | Unstated cardinality never `0..*` | §5.1, `NULL` = not stated, applicable only entity↔entity; WP-B3 canvas and inspector render "not stated"; audit uses "not stated" |
| 3 | Audit for groups, context refs, links, relationships | §11 |
| 4 | Hidden-card behaviour | §7 (kept for traces, context refs and groups; one rule for the new collection) |
| 5 | Nine relation types stay disabled | Unchanged: the registry default list is not touched. Typed manual relationships accept eligible types only. |
| 6 | Arabic translation before release validation | WP-F `/translate` (EN/AR) |
| 7 | Live TOGAF and Physical designer browser regression | Added to plan §10 / §12: a TOGAF-profile isolated database and a physical model created by reverse engineering or import, exercised in the browser |
| 8 | Integrated discovery preview | Gate 2 evidence, once mounted in the WP-B3 canvas |

## 13. WP-B3 UX consequences (for the canvas, not the schema)

- Distinct visual classes: concept (solid filled node); model-local group (frame); organisational context (`OrganizationalUnit`, `Organization`); business and government service context (`BusinessContext`, `GovService`, distinct per D-2); application context; other approved roles (capability, process). Types, icons and colours come from the metamodel. Context edges are dashed.
- Several edges between one pair are drawn as separate, offset curves, each with its own label and direction (`relations.md`: one line per relation type).
- Inventory-backed edges carry a small provenance badge. Manual ones carry none. Drift markers appear only after a check.
- Discovery preview: relations that reach context cards are now addable. The default is **included**, as they are facts; the architect unticks.

## 14. Decisions requested

| Q | Question | Recommendation |
|---|---|---|
| Q1 | Option A, B or C | **C**: one dedicated `data_model_concept_relationships` table; the shared relationship table back to its `main` shape |
| Q2 | Amend unreleased migration 1194, or add 1195 | **Amend 1194**; rebuild the isolated database and the Gate 1 fixtures |
| Q3 | In a conceptual model, refuse `relationship.create` (legacy ERD relationships can still be updated, deleted and undone) | **Yes**: one home for new Level 1 relationships |
| Q4 | Cardinality only between two entities; context relationships show the type's metamodel cardinality read-only | **Yes** |
| Q5 | Omit a relationship that names any hidden card (stricter than Gate 1's provenance stripping) | **Yes** |
| Q6 | v3 hash form with the transfer-stable reference skeleton; Gate 1 v3 revisions in the isolated database rebuilt | **Yes** |
| Q7 | Typed manual relationships (an eligible type, no inventory provenance), for example To-Be designs | **Yes**, API and an optional "Relation type" field in the relationship dialog |
| Q8 | Drift scope for 2.74.0 = §9.2 (on-demand API + panel + explicit per-row actions); §9.3 deferred | **Yes** |
| Q9 | A card hard-deleted by an admin still cascades out of drafts (existing context-ref behaviour) and takes its draft relationships with it; revisions keep both. Archiving, the normal path, never touches a model. | **Keep**, and report it in the drift view of earlier revisions as "missing" |

Nothing will be implemented until these are answered.
