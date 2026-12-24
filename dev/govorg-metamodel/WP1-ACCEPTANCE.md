# WP1 acceptance: GovOrg metamodel

Scope: the approved structure as data. Relationship rules (WP2) and reports and viewpoints (WP3) are not part of it.

## 1. Counts, 494 to 502

| | Relationships |
|---|---|
| FC06 | 494 |
| Removed | 0 |
| Added: REL-801, private cloud hosted in a data center (decision GD-06) | 1 |
| Added: REL-802 to REL-808, missing endpoints (decision GD-26) | 7 |
| **Approved baseline** | **502** |

The seven GD-26 additions: interface through a technology product (802), interface through an infrastructure service (803), AI use case serves an organizational unit (804), position sponsors a project (805), data attribute owner (806), service provider takes part in a business process (807), service provider supplies a technology product (808).

Of the 502: 469 are relation types, 19 are deferred, and 14 use a built-in feature (hierarchy or lineage). The workspace shows 472 relation types because three of those 14 ("Replaces": REL-173, 246, 369) also exist as relation types. `test_govorg_definition.py` checks these numbers.

## 2. Test workspace

- Own database, own copy of the code, own port. Nothing is shared with another workspace.
- 96 fictional cards of all 55 types in eight domains, with 268 links. 93 are approved. Three are left incomplete on purpose; search for "incomplete".
- The data is loaded through the normal API by `scripts/govorg/sample_data.py`, which refuses a remote or non-empty workspace.

## 3. Checked

| Area | Result |
|---|---|
| Domain navigation | Eight domains, all types, filter works, English and Arabic |
| Field grouping | Card sections show in the approved order |
| Mandatory fields | Asked for at creation; missing ones listed on the card |
| Conditional rules and mandatory links | Listed when approval is attempted, and approval is refused |
| Option lists | 1,129 options. 63 have no Arabic text because they are names or numbers, such as REST or 1 to 5 |
| Arabic | Right-to-left pages; every type, section, field and relation has an Arabic label |
| Administration | Lock marks shown; renaming or deleting an approved type is refused (409) |
| Permissions | A normal member can create cards, but cannot change types or apply a release (403) |
| Dark theme | Card, edit form, inventory and dashboard |

## 4. Your checklist

- [ ] The eight domains and their 55 types match what you approved.
- [ ] Open *Licensing Platform*: sections, fields and options make sense for an application.
- [ ] Open one card in each other domain and check the same.
- [ ] Create a card: the mandatory fields are the ones you expect.
- [ ] Open *Field Inspection App (incomplete)* and try to approve it: the list of missing items is right.
- [ ] Switch to Arabic: the wording is acceptable, or note the changes needed.
- [ ] Admin > Metamodel: the release panel, lock marks and relation list are clear.
- [ ] The 19 deferred relationships and the limitations below are accepted.

## 5. Remaining limitations

| Limitation | Planned for |
|---|---|
| Limits such as "one owner", exclusive groups and cycles are defined but not enforced. The relation list shows n:m for all of them | Done in WP2.1 (metamodel version 1.2.0) |
| The card banner lists only the always-mandatory fields. Conditional ones appear in the approval menu | WP2 |
| In Arabic, linked cards on a card page, in lineage and in the dependency diagram keep their English names. The diagram also keeps English type and relation names. This is older platform behaviour | Not planned yet; suggested for WP3 |
| Reports, viewpoints and dashboards are not adapted to the GovOrg types | WP3 |
| Long Arabic type names are cut off in the dashboard chart | WP3 |
| Arabic wording and the service maturity text need GovOrg review | Before release |
| New installations still use the previous metamodel unless `SEED_PROFILE=govorg` is set. An existing database is never converted | Separate approval |
| The test workspace has no diagram editor (DrawIO) | Test workspace only |
| Not checked: phones, screen readers, large data volumes | Before release |
