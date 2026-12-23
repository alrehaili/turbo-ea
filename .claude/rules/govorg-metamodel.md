---
paths:
  - "scripts/govorg/**"
  - "backend/app/metamodel/**"
  - "backend/app/services/govorg_metamodel.py"
  - "backend/app/services/approval_rules.py"
  - "dev/govorg-metamodel/**"
  - "backend/app/services/data_model/card_link.py"
  - "backend/app/services/data_model/lineage.py"
  - "backend/app/services/govorg_workbook/**"
  - "backend/app/api/v1/govorg_workbook.py"
  - "frontend/src/features/data-models/modelCard.ts"
  - "frontend/src/features/admin/metamodel/metamodelLock.ts"
  - "frontend/src/features/admin/metamodel/MetamodelReleasePanel.tsx"
---

# The GovOrg metamodel

- **The definition is generated; never edit `backend/app/metamodel/govorg/*.json` by hand.** The source is the FC06 baseline (`docs/GovOrg-EA-Metamodel-FC06-Implementation-Specification.json`, never changed) plus the approved decisions as data in `scripts/govorg/` (`amendments.py`, `decisions.txt`, `semantics.json`, the Arabic vocabularies). Run `python scripts/govorg/build.py`; it also writes the mapping files, counts and decision register in `dev/govorg-metamodel/`. `test_govorg_definition.py` rebuilds and compares.
- **A change to a shipped version needs a new `VERSION` in `build.py`.** `releases.json` pins each version to its content hash; `--rehash` is only for a version that was never deployed.
- **One writer**: `services/govorg_metamodel.py`. `SEED_PROFILE=govorg` installs only on a database with no metamodel. The same release is repaired at start-up; another one waits for `POST /metamodel/release/apply`. Nothing there deletes a type, card or value.
- **Structure is the definition's, display is the workspace's.** `source_profile` marks a locked row, a field's `ref` a locked field, `open_options` a list the workspace may extend. A new write path to `card_types` / `relation_types` must go through `check_type_edit` / `check_relation_type_edit`, or end with `protect_import`.
- `max_sources_per_target`, `max_targets_per_source`, `exclusive_group`, `cycle_policy` and `cycle_family` are enforced by `services/relation_rules.py`, for every writer (`.claude/rules/relations.md`). On a GovOrg database it also checks the type, both ends, self-links and attribute values.
- The circle policy of every relationship comes from its verb in `scripts/govorg/cycle_rules.txt` (GD-27); the result for all 502 is `dev/govorg-metamodel/cycle-policy.md`. The build stops when a relationship that can close a circle has no rule.
- `relation_types.purpose` (registry: `core/relation_purposes.py`, mirrored by `frontend/src/lib/relationPurpose.ts`) comes from the verb through `scripts/govorg/purposes.txt`. It alone switches the grouped card screens on; with no purpose on any type the screens stay as upstream. In the inventory a purposed relation column is on by default only when mandatory.
- `native.json` lists the 14 relationships a built-in feature holds (hierarchy, lineage, data model). Do not create relation types for the 11 without one.
- **A Data Model card and its designer model are linked only by `data_models.card_id`** (unique, migration 1199; `services/data_model/card_link.py`). Type, state, revision, name and the REL-120 / 121 / 122 / 123 / 731 relationships are read live: never copy them onto the card, an attribute or a `relations` row. `effective_state` is the card's architecture state in SQL; `cards.architecture_state` means nothing on this type and `refuse_model_state` guards its writers. A graph reader adds `projected_links`. A model the reader may not open is `restricted`, without name or state. `standing` decides observed / proposed / approved; nothing else may call a model approved.
- A physical table implements a logical entity **or a concept directly** (GD-28, `semantic.LINK_KINDS`); never require a logical model in between.
- **The Excel workbook is `services/govorg_workbook/`** (`layout`, `landscape`, `exporter`, `importer`; routes `api/v1/govorg_workbook.py`). It is driven by the live metamodel: never list a type or field there. Row 1 holds the keys and is all the import reads. A preview is the real import inside a savepoint; the import repeats it and compares its `digest`. An empty cell means unchanged, a missing row means nothing, a cell without cost access is refused before it is compared (an "unchanged" would confirm a guess). A change to `to_cell` / `from_cell` must keep an untouched export a no-op.
- Conditional approval lives in `approval_rules.py`; what counts as a held link is `card_completeness.load_link_facts`, not a second definition.
- A project's change link (Changes, with Delivery Status) states a proposed or delivered change. It never edits the target card's state (GD-14).
