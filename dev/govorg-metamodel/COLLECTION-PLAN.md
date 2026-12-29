# Tracked data collection: plan

Approved on 24 December 2026 with all four proposals (GD-51). DC1 to DC4 are built as 2.90.0 on `feature/data-collection-rounds`, on 29 December 2026. **The tests of DC2 to DC4 run for the first time in CI, and the pages have not been opened in a browser.** GovOrg workspaces only. Sections 1 to 9 are the plan; section 10 says what was built and where it differs.

## 1. Goal

A coordinator asks each department for its data, sees who has answered, and gets the answers into the inventory without losing or duplicating anything.

It is done when a coordinator can run a round with several departments from request to finished import, without keeping a list outside the application.

## 2. What exists and what is missing

| Today | Gap |
|---|---|
| A collector is a workbook limited to chosen building blocks (`exporter.collect`, `types`) | It cannot be limited to one department. With current data it holds every department's cards of those blocks |
| Preview and import are all or nothing, and nothing is overwritten silently | One missing name stops the whole file |
| A relationship can only name a card that is in the application or in the same file | Two departments that name each other's new cards block each other. No import order solves this |
| A new row that matches an existing card is refused (`card_exists`) | The coordinator must edit the Excel file by hand |
| The download is recorded in the audit log | Nobody can see who was asked, when it is due or whether it came back |
| Inventory readiness counts cards per owning unit | It is not connected to a request, and it leaves drafts out. Imported cards start as drafts |
| Surveys ask people about cards that already exist | They cannot collect new cards, so they are not extended for this |
| To-dos have an assignee and a due date | There is no reminder before or after the due date |

## 3. How it will work

1. **Create a round**: name, due date, message.
2. **Add assignments**: one per department, with its building blocks, a contact person, and blank or current data. A round can be copied for the next year.
3. **Send**: a contact with an account gets a notification and a to-do with the file. For a contact without an account the coordinator downloads the file and sends it.
4. **Return**: the contact uploads the file on their own page, or the coordinator uploads it. The file carries a hidden assignment code, so a file uploaded to the wrong assignment is refused.
5. **Check**: the usual preview shows changes and errors. The coordinator imports the file, or sends it back with a comment.
6. **Close**: the coordinator closes the assignment. Card approval stays the existing, separate step.

### Status of an assignment

*Draft → Sent → Returned → Imported → Closed*. **Sent back** leads from Returned to Sent, and **Cancelled** is possible until the import. *Overdue* is calculated from the due date, not stored.

### Importing several files together

Instead of suggesting an import order, the coordinator selects several returned files and imports them as one: all cards first, then all relationships. This also works when departments name each other's cards. One preview, still all or nothing, with the file named beside each error.

### Resolving duplicates

For each row that matches an existing card, or a card in another selected file, the coordinator chooses:

- **Same card**: fill only its empty fields. Differing values are listed and the stored value is kept.
- **Leave out**: skip the row.

Nothing is overwritten. If it is a different card, it needs a different name, as today.

### Only this department's cards

With current data, the file holds the cards owned by the chosen unit and the units below it. 40 of the 55 building blocks can be told apart by department: 39 have an ownership relationship from an organizational unit, and the units themselves count as their own. For the other 15, such as Interface, Role or Technology Product, the coordinator chooses blank or all cards.

### Progress page

| Shown per department | Source |
|---|---|
| Status, due date, days late | Assignment |
| Cards added and updated by its files | Import result |
| Owned cards: drafts, put forward, ready | Existing readiness rules |

The numbers count the owned cards of the department, so the preview warns when a new card is not linked to the unit it was collected from.

## 4. Permissions and protection

- New permission `collections.manage` for coordinators. Contacts see only their own assignments.
- Importing still needs the existing rights to create and edit cards and relationships.
- A contact's download shows only what that contact may see.
- A file the coordinator downloads for somebody else leaves cost columns out unless they choose otherwise, because it is built with the coordinator's rights.
- Returned files can be read only by coordinators and the contact, are checked as real Excel files, and are limited to 20 MB.

## 5. Technical outline

- Migration 1213 with three tables: rounds, assignments and returned files.
- `api/v1/data_collection.py` and `services/unit_ownership.py`. The workbook importer is extended, not copied: several files in one run, and a decision per duplicate row. Without them it behaves as today.
- Reminders run in the existing daily job: 3 days before, on the due date, then weekly. No new loop.
- Pages: a rounds list, a round with its progress, and the contact's own assignments. English and Arabic, dark theme, phone width for the contact's page.
- Workspace transfer carries rounds and assignments, not the returned files. Built with DC1, because every new table needs it.

## 6. Work packages

Each ends with its tests and a stop for your acceptance.

| No. | Content | Accepted when |
|---|---|---|
| DC1 | Rounds, assignments, files for one department, permissions | A department's file holds only its own cards, and no costs its reader may not see |
| DC2 | Send, upload, send back, notifications, to-dos, reminders | A contact completes an assignment without help, and a late one is reminded once per date |
| DC3 | Import several files together, resolve duplicates | Two files that name each other's new cards import in one step, and no stored value changes unasked |
| DC4 | Progress page, copy a round, the rest of the manual | The page matches the readiness report for the same unit |

After DC2 it is usable, with files imported one at a time.

Tests cover each route (success, refused, hidden cards), costs in files, every status change, reminders sent twice, files that name each other, each duplicate choice, a changed inventory between preview and import, the migration up and down, and the transfer.

**State:** section 10. The packages were built in one go at the owner's request of 29 December 2026, so the stops for acceptance move to the end.

## 7. Not included

Forms that replace Excel, collection by e-mail or public link without an account, automatic card approval, importing only the correct rows of a file, and new metamodel fields.

## 8. Decisions for you

| No. | Question | Proposal |
|---|---|---|
| 1 | May contacts import their own file? | No. They upload, a coordinator imports. The data stays under one control |
| 2 | How long are returned files kept? | Until 90 days after closing, then deleted. The import result stays |
| 3 | Who gets `collections.manage`? | Administrators only at first. You add named roles |
| 4 | Can one department have several contacts? | One responsible contact per assignment. Split the building blocks into two assignments when two people answer |

All four were approved and are recorded as GD-51.

## 9. Risks

| Risk | Answer |
|---|---|
| The importer is central and was only recently validated | DC3 changes it alone, and its existing tests must pass unchanged |
| Large combined imports are slow; speed on 5,500 cards is unknown (V-13) | Measure in DC3 before setting a limit on files per import |
| A department and one of its lower units are both asked for the same building block, so its cards are in two files | Stated in the manual. The import refuses the second file where a card changed since the export; DC2 can warn when the assignment is added |
| Departments do not link cards to their unit, so progress looks too low | Warning in the preview and a line in the file's guide |

## 10. Result, 29 December 2026

| No. | Built | Where |
|---|---|---|
| DC1 | Rounds, assignments, one department's file | Moved from the older branch `feature/govorg-data-collection` onto 2.89.0; second-language names removed (GD-50) |
| DC2 | Send, return, send back, cancel, close; to-do, messages, reminders, deletion after 90 days; page of the contact | `services/data_collection.py`, `MyCollectionsPage.tsx` |
| DC3 | Joint import, decisions on duplicates, warning for a card not linked to its department | `importer.combine`, `Collection`, `apply.py`, `JointImportDialog.tsx` |
| DC4 | Progress, copy a round, manual in English and Arabic | `CollectionRoundPage.tsx` |

Choices made while building, for the owner to confirm:

- A contact must be able to see the unit and the building blocks and to export; otherwise the assignment is refused.
- Whoever handed in a file opens it again. Anybody else, the contact of a file a coordinator handed in included, needs access to every card and every cost, because it was built with somebody else's rights. Importing it does not need that.
- Files that change nothing can be imported, so that a department can confirm its data.
- Two files that change the same card differently are an error. One row is left out, or one file is sent back.
- Joint imports are limited to 60 MB and 50,000 rows together. The speed is not measured (V-13).
- The permission stays with administrators until the roles session.

Checked by hand through the API of a running server: one round from request to closing, with a joint import. Not verified: the automated tests before CI, migration 1213 as an upgrade, the messages by e-mail, all pages in a browser (Arabic, dark, phone width), and the speed of a large joint import.
