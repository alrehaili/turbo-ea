# WP-B2 — Conceptual groups: schema evaluation and proposal (GA-1b)

| | |
|---|---|
| Decision it serves | GA-1 / GA-1a, plan §11.5 (approved 2026-12-16) |
| Status | **Proposed — not implemented. Needs the user's approval before any migration or model code (GA-7).** |
| Date | 2026-12-16 |

## 1. The question

At Gate A, Option A proposed holding a model-local domain as a row of the planned `data_model_context_refs` table with `card_id` nullable and a `name` column, referenced from the planned `data_model_entities.domain_ref`. The user asked whether that single-column change meets GA-1a, and not to force it if a dedicated structure fits better.

## 2. Requirements against the two designs

| GA-1a requirement | Single column on `context_refs` (Gate A Option A) | Dedicated `data_model_groups` (proposed) |
|---|---|---|
| Group identity | Row id — works | Row id — works |
| Create, rename, delete | Works, but a context-ref op must branch on "card or group" | Own ops `group.create / update / delete` |
| Move (layout) | View `elements` would need to accept a context-ref id as a frame | Same need (see §4); the key is a group id, nothing else |
| Assign / remove entities, ungrouped allowed | `entities.domain_ref` → a context-ref id; must be validated to point at a *group* row, not a context card | `entities.group_id` with a composite FK to groups; NULL = ungrouped |
| Cross-group relationships | No constraint either way | No constraint either way |
| Description, display order | Extra columns that mean nothing for a context card | Natural columns |
| **Explicit association with an existing DataDomain card** | **Conflict:** the row's own `card_id` already means "this row *is* that card on the canvas". Associating a group with a domain card either turns the group into a context card (blurs GA-1a "groups are not inventory cards") or needs a second card column on context refs | `domain_card_id` column, NULL by default, set only by an explicit op |
| Deleting a group never deletes cards | Holds | Holds; the op ungroups members first |
| Read-scope rules | **Weakened:** every reader of context refs (`visible_*` filtering, keep-hidden-links on write, transfer remap) relies on "a context ref names a card"; NULL-card rows need special cases in each | Context refs keep `card_id NOT NULL`; only `domain_card_id` needs the hidden-card handling |
| Revisions, export, transfer | Works with special cases | Works; one more collection |
| Never match by name | Holds | Holds; uniqueness is only a name-clash check inside one model |

**Conclusion:** the single column could store a group's identity and name, but not the rest cleanly. The explicit domain association conflicts with the context ref's own meaning, and NULL-card rows weaken the invariant that the read-scope and transfer code relies on. A dedicated table fits better. It is a **material change** to the approved design (§7.3 and §11.1 D-5b listed `data_model_context_refs` + `entities.domain_ref`), so it is presented here and not implemented.

## 3. Proposed schema (part of migration `1194_*`, with the other approved B2 changes)

```text
data_model_groups                                   -- draft rows, like entities
  model_id        uuid         NOT NULL  FK data_models(id) ON DELETE CASCADE
  id              uuid         NOT NULL
  name            varchar(200) NOT NULL
  description     text         NULL
  ordinal         integer      NOT NULL  DEFAULT 0          -- legend / list order
  domain_card_id  uuid         NULL      FK cards(id) ON DELETE SET NULL
  PRIMARY KEY (model_id, id)
  UNIQUE (id)                                           -- uq_dm_group_id, as entities

data_model_entities
  + group_id      uuid         NULL                         -- NULL = ungrouped
  + FOREIGN KEY (model_id, group_id) REFERENCES data_model_groups (model_id, id)
```

- **No `ON DELETE` action on the membership FK.** A group is only removed by `group.delete`, which first sets its members' `group_id` to NULL in the same command; the inverse op restores the group and its members. Nothing cascades into entities, and no inventory card is touched. (A composite `ON DELETE SET NULL (group_id)` needs PostgreSQL 15+; avoided so the minimum database version does not move.)
- **`domain_card_id ON DELETE SET NULL`**: if the card is deleted, the group stays and loses its association. A published revision keeps the card id and the captured label.
- **Not created:** the approved `data_model_entities.domain_ref` column and the `domain` role in `data_model_context_refs` are dropped from the B2 design and replaced by the above. `data_model_context_refs` keeps `card_id NOT NULL` with roles `context` and `scope`.
- **All columns nullable or defaulted**, so existing rows need no backfill and logical/physical models are untouched.

## 4. Behaviour around the schema

- **Ops** (semantic command engine; undo through server inverses): `group.create {id, name, description?}`, `group.update {id, name?, description?, ordinal?, domain_card_id?}` (an explicit `null` clears the association), `group.delete {id}` (members become ungrouped), and `group_id` on `entity.update` to assign or remove one entity. Several entities move in one command as several `entity.update` ops.
- **Kinds:** group ops are accepted in **conceptual** models only (`DM_GROUPS_CONCEPTUAL_ONLY` otherwise). That keeps Logical and Physical behaviour and hashes exactly as today. Opening groups to Level 2 later would be a deliberate, separate change.
- **Domain association:** the card must exist, be active, be readable by the caller (`CardReadScope`, `mode="module"`; otherwise 404), and its type must be in the role registry's *visible* domain types. Hidden types are never offered, and hidden-type filtering is never bypassed. Under NORA that list is empty, so the association control is not shown. It is only ever set by `group.update`, never inferred, and never matched by name.
- **Hidden cards on read and write:** a reader who cannot see the associated card gets the group without `domain_card_id` (no id, no name). A `group.update` from that reader that does not name the field leaves it as stored: the keep-hidden-links rule from `card-read-scope.md`.
- **Layout:** a view's `elements` may also hold a group id with `{x, y, width, height, collapsed}`. `patch_view` accepts an id that is an entity **or** a group of the model, and a deleted group's element is dropped, as for a deleted entity. Entity positions stay absolute in storage; the canvas makes them relative to their group frame when it draws. This changes the view validator and the element shape for group keys only; entity elements are unchanged.
- **Canonical form and hash:** `groups` and `group_id` are emitted only when the model has at least one group (the v3-only-when-used rule, R-2), so every existing model and revision keeps its hash. A test will prove it.
- **Revisions:** the snapshot carries the groups, membership, layout and the domain card's captured label. Publishing is unchanged otherwise.
- **Exports and "reports":** there is no separate data-model report module today. Groups appear wherever the model is reported: the export bundle (`GET /data-models/{id}/export`, export and import round-trip), the content API, the revision payload and (WP-E) the read-only revision viewer. If a printable report is wanted, it is a new item.
- **Workspace transfer:** a new section for `data_model_groups`; `domain_card_id` remapped in drafts and revision snapshots, and dropped with a report line when the card is outside the bundle. Follow the `.claude/rules/workspace-transfer.md` checklist.
- **Validation advisories** (info, never blocking): an empty group; a group whose associated card is archived.

## 5. What this changes in the approved plan

- §7.3 typed design: `+ data_model_groups`, `+ data_model_entities.group_id`; `− data_model_entities.domain_ref`; `− the domain role in context_refs`.
- §5.8 domain grouping: replaced by GA-1a as specified above.
- §11.2 role registry: `domain_types` is now used only to offer the explicit association, never to create or populate groups.
- No change to D-1, D-3, D-4, D-5, D-6, D-7, D-8 or D-9, or to the NORA profile.

## 6. Tests this commits WP-B2 to

- Semantic: create, rename, reorder and delete with undo; deleting a group keeps its entities and every card; membership survives other edits; cross-group relationship; ops refused outside conceptual models.
- Hash: a model with no groups hashes as before (existing fixtures).
- API: association with a readable visible domain card succeeds; hidden card → 404; hidden-type card → 422; a reader who cannot see the associated card gets no id and keeps it on update; 403 without `data_models.edit`.
- View: group frame layout saved; unknown id → 422; deleted group's element dropped.
- Revision and export: groups present, captured domain label, round-trip import.
- Transfer: `domain_card_id` remapped in draft and snapshot.
