---
paths:
  - "scripts/govorg/**"
  - "backend/app/metamodel/**"
  - "backend/app/services/govorg_metamodel.py"
  - "backend/app/services/approval_rules.py"
  - "dev/govorg-metamodel/**"
  - "frontend/src/features/admin/metamodel/metamodelLock.ts"
  - "frontend/src/features/admin/metamodel/MetamodelReleasePanel.tsx"
---

# The GovOrg metamodel

- **The definition is generated; never edit `backend/app/metamodel/govorg/*.json` by hand.** The source is the FC06 baseline (`docs/GovOrg-EA-Metamodel-FC06-Implementation-Specification.json`, never changed) plus the approved decisions as data in `scripts/govorg/` (`amendments.py`, `decisions.txt`, `semantics.json`, the Arabic vocabularies). Run `python scripts/govorg/build.py`; it also writes the mapping files, counts and decision register in `dev/govorg-metamodel/`. `test_govorg_definition.py` rebuilds and compares.
- **A change to a shipped version needs a new `VERSION` in `build.py`.** `releases.json` pins each version to its content hash; `--rehash` is only for a version that was never deployed.
- **One writer**: `services/govorg_metamodel.py`. `SEED_PROFILE=govorg` installs only on a database with no metamodel. The same release is repaired at start-up; another one waits for `POST /metamodel/release/apply`. Nothing there deletes a type, card or value.
- **Structure is the definition's, display is the workspace's.** `source_profile` marks a locked row, a field's `ref` a locked field, `open_options` a list the workspace may extend. A new write path to `card_types` / `relation_types` must go through `check_type_edit` / `check_relation_type_edit`, or end with `protect_import`.
- `max_sources_per_target`, `max_targets_per_source`, `exclusive_group` and `forbid_cycles` are enforced by `services/relation_rules.py`, for every writer (`.claude/rules/relations.md`). On a GovOrg database it also checks the type, both ends, self-links and attribute values.
- Conditional approval lives in `approval_rules.py`; what counts as a held link is `card_completeness.load_link_facts`, not a second definition.
- A project's change link (Changes, with Delivery Status) states a proposed or delivered change. It never edits the target card's state (GD-14).
