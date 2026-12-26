# Business architecture corrections: results

Version 2.83.0, 24 December 2026. Checked in a browser on a new GovOrg installation with fictional data, and on the standard profile with its demo data.

| Finding ID | Root Cause | Correction | Automated Tests | Browser Verification | Status |
|---|---|---|---|---|---|
| FIX-01 Orphans | "Orphan" meant "no relationship"; the parent and children of a unit were not looked at | A unit with an active parent or child is connected. The one shared definition changed, so reports, filters and dashboards agree. Reports show how many units only the hierarchy connects (GD-43) | Passed | The data quality report shows the count; through the API, only the unplaced unit is an orphan | Browser Verified |
| FIX-02 Process diagrams | A diagram shape could name applications, data and units, but no Activity or Role | A task names an existing Activity, a pool or lane an existing Role. It is a reference of the diagram and creates no card or relationship. An Activity of another process is refused (GD-42). Migration 1207 adds two empty columns | Passed | Cleared, chosen again, closed and reopened; kept in the published version; opens the card; the relationship count did not change | Browser Verified |
| FIX-03 Mandate coverage | One percentage for the structure read as if mandates had been assessed | Structural coverage, assessment coverage and effectiveness are separate, with definitions and denominators. States: unknown, not assessed, partially assessed, assessed (GD-41) | Passed | Unknown and not assessed seen in English and Arabic. Assessed and partially assessed are covered by automated tests only | Browser Verified, in part |
| FIX-04 Inline creation | The short form sent only a name and did not say what was missing | It shows the required fields, a required description included, and names what is missing. The draft can still be saved incomplete; approval rules are unchanged | Passed | Created an incomplete unit from a relationship | Browser Verified |
| FIX-05 Organization chart | The report was only an indented list | Chart with zoom, pan, expand, collapse, levels and links to the cards; the list stays | Passed | Four levels, 17 units, eight departments under one administration; light, dark, Arabic. Larger structures were not tried | Browser Verified |
| FIX-06 Process map terms | Fixed labels and a fixed set of related types | Names come from the active metamodel; Activity and Role can be shown. The standard profile keeps its terms | Passed | Both profiles | Browser Verified |
| FIX-07 Capability maturity | The heatmap had no maturity metric | A metric on the existing five levels, with a legend; Not assessed has a look of its own | Passed | Both profiles | Browser Verified |

## Additional validation

| Area | Result |
|---|---|
| Roles other than administrator | Not Reproduced: a viewer was refused 11 actions; a member cannot change the metamodel, create users or approve a flow |
| Rules for relationships on the server | One defect, corrected: the API accepted a parent of another card type (GD-44). Wrong types, duplicates, a second owner and a relationship to itself are refused |
| Life of a process diagram | Not Reproduced: draft, submit, reject, submit again, approve, history. Approval before submission is refused |
| Circular rules | A circular hierarchy is refused. Circular dependencies are accepted and reported, as `cycle-policy.md` says |
| Other domains and profiles | No regression found in the tests that finished; see "Not verified" |

## Not verified

The owner ended testing before these finished:

- The wider frontend run over reports, inventory, cards and components, and the wider API run over process, relationship, portal and dashboard endpoints. The tests written for each correction had passed before.
- `test_levels_are_resynced_only_when_needed`: it used a parent of another type and failed on the new rule. It now uses a parent of the same type; it was not run again.
- Two frontend tests failed and were not examined, in files these corrections do not touch: `archimate.test.ts` (element ids) and `dateColumnFilter.test.ts` (date before the filter date).
- On Windows only: one workspace transfer test needs `time.tzset`, and `test_language_catalogue.py` has an identifier too long for an environment variable.

## Open points

- How the effectiveness of a mandate is measured is the organization's decision. Until then it reads "Not assessed".
- Links of a submitted diagram can still be changed by people who may edit drafts; the drawing itself cannot. This is the earlier behaviour.
- Not corrected, outside the seven findings: the maturity, risk and automation colours of the process map read attribute names of the standard profile, so they stay empty in GovOrg.
- Mutation tests run in CI only.
