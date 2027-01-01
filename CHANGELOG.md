# Changelog

All notable changes to Turbo EA are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [2.101.0] - 2026-12-31

### Added
- **Add Inventory cards** in the diagram editor's toolbar places existing cards on the canvas. Cards already on the page are marked and cannot be added twice, and the relationships they already have can be drawn with them.
- **Show relationships** draws the relationships the Inventory already holds between the selected cards, or between all cards on the page.
- Shapes that stand for an Inventory card carry a small badge in the diagram editor.
- A sync shows a preview of every change to the Inventory first, and sends nothing until you confirm. Changes the metamodel or your permissions do not allow are listed with the reason and left out.
- A line between two cards can be kept as a drawing line, or registered as a relationship later from its right-click menu.

### Changed
- Removing a relationship line or moving a card between containers changes only the diagram, unless you choose to change the Inventory too.
- The sync panel explains what a sync changes, what it reads and what stays on the diagram.
- The *Diagrams* page shows a picture for diagrams without a thumbnail, wraps long names to two lines, and tells the cards on the canvas apart from the related cards. The actions that change diagrams are hidden from readers.
- When you create a diagram, **Drawing style** replaces *Notation*, and **Related Inventory cards** explains that these cards are not placed on the canvas.
- With the GovOrg metamodel, menus, reports and data models say *Data Entity* where they said *Data Object*, as the card type does.

### Fixed
- Lines between cards were missing from the viewer and the editor in some diagrams, among them the demo diagrams.

## [2.100.0] - 2026-12-31

### Added
- **Register in the inventory** shows a preview first: the proposed card's name, type and definition, the cards that may already be the same thing, and the link that will be recorded. You then link an existing card, register a new one, or cancel. A second card with the same name needs an explicit confirmation.
- **Suggested links** separates links that are missing from other possible ones, and names what each element is linked to now.

### Changed
- When you add inventory cards to a conceptual model, all card types are listed at first. Clicking a type shows that type, several can be combined, and **All types** or **Reset filters** brings everything back. Picked cards stay picked. The same applies wherever cards of several given types are picked.
- On the conceptual canvas, relationship names keep clear of cards, arrowheads and each other, and lines bend around a card in their way.
- **Auto-arrange** in a conceptual model places related concepts side by side with room for their relationship names, and context cards above the concepts they relate to.
- The conceptual designer's toolbar groups **New conceptual group** and **Conceptual modelling roles** under **More**.
- On the *Data Models* page, long names wrap to two lines, and every model shows its owner first.
- Creating a suggested link from an element's **Traceability** tab asks for confirmation.

### Fixed
- Relationship lines and context cards on the conceptual canvas are readable in the dark theme, and a selected relationship stands out.
- In Arabic, several counts in *Data Models* were shown in English.
- Recording the same link between two elements, or the same link to a card, twice is refused with a clear message instead of a server error.

## [2.99.0] - 2026-12-31

### Added
- A data model can be deleted from its **⋮** menu on *Data Models*, by its owner or an administrator. A published model also needs the permission to publish. Its inventory cards and the models linked to it stay.

## [2.98.0] - 2026-12-31

### Added
- *Data Models* can be filtered by architecture state, source, application and data domain, and models linked to one another can be shown together. Each card shows the owner, and an observed model names the database and schema it was read from.
- **New data model** starts with four paths: conceptual, logical, physical, or discovery from OpenMetadata. Each can start from the inventory or empty.
- Every designer has a model explorer that lists all elements with search and filters, the same canvas controls, and a focus mode over the whole window.
- In a physical model you design, you can record the database engine and name, the schema of a table, and the native type, length, precision and scale of a column.
- The *Traceability* tab shows an element from its inventory card to its tables and opens each one directly. Matches between models that share an inventory card are suggested, and linked only when you confirm them.
- A concept that exists only in a conceptual model can be registered in the inventory. Similar cards are offered first, to avoid duplicates.
- *Compare with inventory* also lists concepts that are not in the inventory or have another name there, and compares the attributes of an entity by name.
- *Explore catalog* lists the models already saved from the open schema.

### Changed
- The inspector of an entity or table has tabs, and its attribute table no longer scrolls sideways.
- A new concept or group is named while it is created.
- Validation findings say what was found, why it matters and how to resolve it, and open the element concerned.
- A model saved from the catalog is named after its database and schema by default.
- What a catalog reported about an observed table is read-only, also through the API. Descriptions, logical types and links stay editable.

### Fixed
- A concept that had not been placed on the canvas was missing from a conceptual model, together with its inventory link.
- The minimap and canvas controls follow the dark theme.

## [2.97.0] - 2026-12-30

### Added
- GovOrg metamodel 1.10.0, applied by an administrator under **Admin > Metamodel**, adds seven optional fields. Applications record recovery time (RTO), recovery point (RPO), recovery tier and number of users. Data entities record personal data and retention period. KPIs name the executive indicator they set the target for. No score or requirement changes.
- *Resilience* and the risks proposed from it use the recorded recovery targets. A target of 0 hours counts as recorded, and a proposed risk repeats what is on the card without suggesting a target.
- *Application Rationalization* shows the number of users, and *Data Ownership & Sources* shows personal data and retention, separate from the classification.
- Administrators can deactivate a building block nobody uses and activate it again with the same settings. An inactive one leaves the menus, forms, filters, lists and templates. If it has cards or something still needs it, the page says why it must stay active.
- A number field can set a lowest value or ask for whole numbers. Forms, the API and the Excel imports check it.

### Changed
- The DGA Evidence Pack always counts all 734 requirements and marks the ones of inactive building blocks. Deactivating a building block never improves a compliance or coverage result.
- Turning BPM off on GovOrg no longer hides the *Business Process* building block.
- A metamodel update waits when a field you added uses the key of a new field for something else, and names that field.

### Fixed
- On a narrow screen, the tables of *Resilience* scroll inside their frame.

## [2.96.1] - 2026-12-30

### Fixed
- On the GovOrg metamodel, *Resilience*, *Change Impact* and the risks proposed from recovery gaps recognize the criticality of an application. Before, no application counted as critical.
- *Resilience* on GovOrg lists only what critical applications depend on, so an owning unit is no single point of failure. It says that recovery targets are not available while applications have no field for them.
- The compliance scan includes AI use cases, models, agents and knowledge bases on GovOrg, and the findings can be filtered by them.
- The column count and *Hidden from filters* of an approved GovOrg section are kept when you save, after a restart and after a metamodel update.

## [2.96.0] - 2026-12-30

### Changed
- Card sections have names that say what they hold, in English and Arabic, such as *Portfolio Assessment* instead of *Assessment*. An existing workspace shows the change under **Admin > Metamodel** as GovOrg metamodel 1.9.0, or as the NORA update *Clearer section names*. Nothing is renamed before an administrator applies it.
- On the NORA metamodel, the recovery targets of an application get a section of their own, *Resilience & Recovery*.
- A renamed section keeps its display settings, its place and the fields you added. The preview names each section before and after and, on NORA, the ones that keep a name you chose.

### Fixed
- A survey that was sent before a section was renamed shows the section under its present name, translated.

## [2.95.0] - 2026-12-30

### Changed
- A card shows the fields that are filled in and the required ones. Empty optional fields fold away behind **Show optional fields**, which says how many there are. Forms still offer every field.
- A section where something required is missing shows that field, instead of one line that names it.

### Fixed
- A cost you may not see is no longer described as missing or not recorded, on a card with no other information in that section.

## [2.94.0] - 2026-12-30

### Changed
- An empty section of a card says that nothing is recorded yet and gives examples of what you can add. It no longer counts empty fields. Required fields that are missing are named.
- Empty descriptions, relations, compliance findings and required tag groups say what is missing. Only people who may add the information are told how.
- **Create new risk** on a card shows only to people who may create risks.

### Fixed
- The capability map and the process map show the exact cost behind a shortened one when you point at it or reach it with the keyboard.
- Relation headings read as separate words when you copy, search or listen to them, for example *supports Business Capability*. They read *supportsBusiness Capability* before.

## [2.93.0] - 2026-12-30

### Added
- The application, its icons and its API documentation work without an internet connection. All fonts now come with the application, including one for the Saudi Riyal symbol.

### Changed
- Amounts are written the same way on every screen, chart and report: `⃁ 2 M`, `⃁ 830 K`, `⃁ -830 K`, and in Arabic with ألف, مليون and مليار and the symbol at the far left. Other currencies follow their own rules.
- Every shortened amount shows the exact amount when you point at it or reach it with the keyboard.
- An amount that was never recorded shows a dash, and zero shows as an amount.
- Cost columns in the inventory show the currency, and they filter and sort as numbers.
- Exported tables contain the exact amount, not the shortened one.

### Fixed
- Screen readers announce the financial figures of a project report. They read *[object Object]* before.
- **Arabic**: a table exported to Excel keeps names such as *Microsoft 365* and writes amounts as numbers. Names with a number in them were reduced to that number.
- Some icons in the experience heatmap, the journey map and the inventory showed their name instead of a picture.

## [2.92.2] - 2026-12-30

### Fixed
- The matrix report opens again. Since 2.91.0 it failed for any two card types with a relationship between them.
- **NORA metamodel**: the card section update can be previewed and applied when an administrator has renamed or removed one of the standard sections.
- When you pick an element of a reference model, the best match comes first again.
- The column list of the inventory shows **Description** for a card's description section, not a technical key.
- Counts such as 2, 5 or 12 on the NORA update, data classification and reference model pages are written in Arabic, not English.
- A bubble chart shows the full name **Data completeness (%)** on its vertical axis.

## [2.92.1] - 2026-12-30

### Changed
- Before a reference model is published, a card says so to everybody and says who can publish one. Beside a reference code field it adds that the code is saved as typed.

### Fixed
- The evidence workbook lists card approvals, rejections and resets in **Approval History**, with the name of the card. They were missing.
- Programme progress in the evidence workbook is the figure of the programme page. The practice checklist is listed apart and no longer counted in it.

## [2.92.0] - 2026-12-29

### Added
- **Reference models on cards**: a card names the elements of the published reference model it is mapped to and links to them. With the permission to map cards, you can add, change or remove a mapping there.
- Reference codes show the name of their element and can be searched by code or by name.
- **NORA metamodel**: two updates for administrators under **Admin → Metamodel**, clearer card sections and fairer infrastructure weights. Each is previewed and changes nothing until it is applied.

### Changed
- **Card fields are grouped by subject** instead of under NORA Alignment, Additional Details or Sources and References. New GovOrg installations start with metamodel 1.8.0; existing ones review and apply it.
- **Data quality is now called Data completeness**, since it says how much is filled in, not whether it is correct. Scores are unchanged.
- Card sections have their own icons and no longer show a count such as 2/4. A closed section says when it is empty or something required is missing.
- The inventory lists the columns of one card type under the sections of its card.

### Fixed
- An explicit **No** counts as recorded information on a card.
- Data sensitivity is no longer reported as an official data classification. The reports show both, and how many data objects have no classification.
- The Reference Models report counts mappings of the GovOrg metamodel. The evidence workbook does too, and says *not available* instead of 0% where a metamodel has no such fact.

## [2.91.0] - 2026-12-29

Merged upstream Turbo EA v2.249.0 → v2.250.1. The entries below are what matters most; see the upstream changelog for the details.

### After upgrading
- Check the MCP switch in **Settings > AI**: it now takes effect. Where it was saved as off, AI tools stop; where it was never set, the upgrade switches it on only if an AI tool connection is active.
- Check your `.env`: Docker Compose now passes on every documented setting, so values that did nothing until now (`MCP_WRITES_ENABLED`, `EMAIL_METHOD`, `EMAIL_OAUTH_*` and others) start to apply.
- Check that **App Base URL** (Settings > Email) or `TURBO_EA_PUBLIC_URL` holds the address people open: with neither, links in emails point to `http://localhost:8920`.
- Open each PPM portfolio portal and check **Show budget and actual spend**: it is off for new portals, and existing ones keep their setting.

### Added
- **Require a verified email address**, a switch under **Admin > Settings > Authentication** for single sign-on and proxy sign-in, off by default.
- `SESSION_MAX_AGE_DAYS` sets how long a session may be renewed (30 days by default), `TURBO_EA_SSO_ALLOW_RELINK` lets accounts be linked again during a change of identity provider.

### Changed
- **New review** on the Architecture Review Board lists the subject cards by architecture, then by card type.
- People sign in again at least every 30 days, and invitation links expire after 7 days.
- Switching MCP off pauses the AI tool connections; switching it on resumes them.
- A card's status changes only by archiving or restoring it: `PATCH /cards/{id}` and the bulk update answer 422 to a different `status`.
- PPM budget and cost lines answer 403 in the API to a person who may not see the initiative's costs, and the initiative page then hides the **Budget & Costs** tab.
- A cost filter on the Matrix report from a person who may not see costs is ignored; before, the report was refused.
- Moving the AI provider, SSO provider, mail server or a ServiceNow connection to another host asks for its key or password again.
- A logo or favicon must be a PNG, JPEG, WebP or GIF picture.

### Fixed
- Recurring to-dos, risk mitigation tasks and export file names use the UTC date like the rest of the application.
- The field rows of a ServiceNow mapping are applied in the order they were saved.
- The hint under **Provider URL** in **Settings > AI** names the address to use when Turbo EA runs in Docker and Ollama on the same computer (`http://host.docker.internal:11434`).
- `SEED_DATA_MODELS`, `SEED_SAUDI_EA_CATALOG`, `CATALOG_GRAPH_DEFAULT_TABLES` and `CATALOG_GRAPH_MAX_TABLES` set in `.env` now reach the application under Docker Compose.

### Security
- Resetting an administrator's password from the server's command line now ends that account's open sessions, like every other password change.
- The link in a password email no longer follows the address a request was sent to.
- Proxy sign-in chooses the account by email address only, and an SSO account opens only for the identity it is linked to.
- Changing or resetting a password, changing the sign-in method or deactivating an account ends its sessions and its AI tool connections.
- Costs stay hidden in every report, matrix, map, export and AI analysis wherever the card's own cost fields are hidden, and TurboLens and Compliance keep cards of a hidden type hidden.
- To-dos no longer name a card the reader may not see, and listing everyone's to-dos needs the permission to manage them.
- A workspace import no longer changes roles, permissions, stakeholders or portals beyond the importer's own rights.
- A stored key or password no longer follows a changed address, and changing mail delivery or the identity provider needs the permission to manage users.
- The diagram editor and viewer accept messages only from their own drawing frame, and CSV exports write formulas as plain text.

## [2.90.0] - 2026-12-29

### Added
- **Data collection** (GovOrg metamodel): ask departments for their data in rounds. Each gets an Excel file with its own cards only, without costs unless you include them.
- A contact person gets a to-do, a message and reminders around the due date, and downloads and hands in the file on a page of their own. A coordinator can send it back with a comment.
- Returned files can be imported together, so departments can name each other's new cards. For a row that is already recorded, the coordinator fills only the empty fields or leaves it out; a stored value is never overwritten.
- A round shows who is late, what each import added, and how many of a department's cards are ready. It can be copied for the next year.
- New permission **Manage data collection**, for administrators at first.

## [2.89.0] - 2026-12-28

### Added
- **Application Rationalization**: a history of who changed what, a description, search, a decision filter, sorting and Excel export. An application can be added to an assessment straight from the portfolio.
- Each decision shows the fit scores and the proposal from the application's card (GovOrg metamodel).

### Changed
- **One page for rationalization**: the TIME Rationalization report is now the Portfolio tab of **Governance → App Rationalization**, and its old address leads there. It needs the permission to view application rationalization.
- The annual cost of an application is read from its card and no longer typed into an assessment. A closed assessment keeps the cost of the day it was closed.
- Completing an assessment writes each decision to the application's card and locks the assessment. It can be reopened.
- An assessment with decisions is archived rather than deleted. Only its creator or an administrator can delete a draft or an empty one.
- The key fields of a card come from its folded sections, so they no longer repeat the section that is open below.
- The summary above the relations of a card names the eight largest groups. **Show all** lists the rest.

### Fixed
- An application can no longer be listed twice in an assessment or be its own successor, and negative amounts, blank names and cards of the wrong type are refused.
- Saving a decision no longer clears amounts the person may not see, and hidden savings show as "Not visible to you" instead of 0.
- A decision that a benefit is based on can no longer be deleted.
- People who can only view an assessment no longer see buttons that fail, and a refused save says why.
- A link to an assessment opens it, and refresh and Back keep the place. The page fits a phone.
- The key fields under the title of a card no longer run into each other when a field with several choices has a wide value.
- **Architecture Review Board**: a review no longer shows a label with nothing after it, and "Critical" is red only when there is something critical.
- In Arabic, Back arrows and the arrows of the review, scenario and rationalization lists point the right way, and an English title on the review board keeps its word order.
- The Inventory and the diagram pages no longer run off both edges of a phone screen.

## [2.88.0] - 2026-12-28

### Added
- A card shows its key fields under the title: the filled fields that matter most for its type, required ones first.
- **All tabs** lists every tab of a card with its count when the tabs do not fit the width.
- The Relations section starts with a summary of its groups and their counts, and **Open dependency map** leads to the diagram.
- Create Card has a **Go to field** button that takes you to the first required field that is still empty.

### Changed
- The main tab of a card is now called **Overview**. Field sections follow the description, and Lifecycle, Hierarchy, Lineage, Tags, Dependencies and every field section after the first start folded, unless the Card Layout of the type says otherwise.
- The preview in the Inventory is a short, read-only summary with **Open full card**. Going back from the card returns to the same row.
- Grid Edit marks the cells you can edit and has a **Done editing** button. The Name column starts wider, and grouping shows the level it is expanded to.
- Section editing starts in the first field, and Save and Cancel stay in view.

### Fixed
- A section without fields for a card says so instead of showing an empty count, and the layer preview no longer shows fields that are hidden for the subtype.

## [2.87.1] - 2026-12-28

### Fixed
- A workspace bundle can be imported into a new GovOrg workspace. The programme deliverables and maturity dimensions that the new workspace already has are matched by key and take the progress from the bundle. Those that someone has already worked on keep their own values.
- Importing a workspace bundle no longer stops with a database error when a context card of a conceptual data model did not come along. The relationships that end on it are listed and skipped, and the rest is imported.

## [2.87.0] - 2026-12-28

### Changed
- A card has one name, one description and one alias, in Arabic, English or both. They read the same in every screen language, and each text sets its own direction.
- The name of a reference model, the names of its items and the texts of its poster are entered once, in any language.
- With the GovOrg metamodel, release 1.7.0 records this rule. An existing workspace gets it when an administrator applies it under **Admin → Metamodel**.

### Removed
- **The separate Arabic name, description and alias of a card, and the Arabic texts of reference models, are deleted by this upgrade and are not moved to another field.** Back up the database first if you need them. Published versions of reference models and the history of a card keep what they recorded.
- The Arabic columns of the Excel files. A file, transfer bundle or API request that still carries such a text is refused with a message that names the field.

### Fixed
- Changing the Arabic text of an approved card, or of one in review, now breaks its approval or restarts its review, like any other change of its name, description or alias.
- Card names in the relation, hierarchy and lineage lists, in the portfolio report and on newly drawn diagram cards read in their own direction, so an Arabic name with an English word looks the same everywhere.
- Importing a workspace bundle no longer stops with a database error when a card in it is refused or missing. The rows that depend on it are listed and skipped, and the rest is imported.

## [2.86.0] - 2026-12-27

### Added
- **Architecture Review Board**: a review shows who decided, when and why, its history, and the decision before and after it. The board can decide again, correct a wrong record or void one, each with a reason.
- **Architecture Review Board**: a decision that the committee has already taken can be entered with its date, decision makers and evidence. It counts after another person has confirmed it. No role holds the permissions for this yet.
- **Connected project workflow** (GovOrg, off by default): the board decides the architecture assessment of a project together with its review, so a project has one outcome.
- **Approval with conditions** (GovOrg, part of the connected workflow): each condition has an owner, a due date and expected evidence, and is closed only after independent verification or waived with a reason.
- **EA Value** (GovOrg) shows whether an approval is in force today, how many due conditions are closed, and what to look at for each project.
- **Settings → Governance of projects** (GovOrg): activate the connected workflow, and set the date from which EA governance applies. Projects that started earlier are shown apart and never count as a bypass.

### Changed
- A decided architecture review can no longer be edited, decided again or deleted, and every new decision needs a reason.
- Reports use the date on which a review was decided. Where only the date of entry is known, the review says so.
- A rejected project assessment (GovOrg) is kept as it was decided; the work continues in a new version.

## [2.85.0] - 2026-12-27

### Added
- **EA Value** (GovOrg) shows where every project stands at the mandatory architecture review, how many complied and how many are confirmed bypasses. Select a state to list its projects. Recorded conditions are shown too.
- **Strategy Contribution** (GovOrg) can be read by capability: which capabilities serve an objective directly, through a project or not at all, by type and by organizational unit.
- **Service & Process Digitization** (GovOrg) lists the digitalization candidates with the projects that change them.
- **Architecture Changes & Roadmap** (GovOrg) totals the changes by architecture domain, and says **No target recorded** where nothing is planned.
- The **Executive** tab (GovOrg) shows five figures of these reports, each with a link to its report.
- **Settings → Reporting rules** (GovOrg): administrators record which reporting rules the organization has approved. Until then, a figure says that its rule is proposed or reads *Not available*.

### Fixed
- **Gap Analysis**, **Gap Summary**, **Project Gaps**, **Current vs Target** and **Architecture Changes & Roadmap** list the same changes and classify them alike. A card that a project retires is no longer shown as new in one report and retired in another.
- **Gap Summary** no longer shows a priority that nobody recorded. When the kind of a change is not recorded, it says so.
- **Project Gaps** (**Initiative Gaps**) shows the status of the project apart from what it changes, and every changed card with its full name and a link.
- **Current vs Target** no longer counts projects and initiatives, and keeps the successor instead of the card it replaces.
- **Exceptions & Waivers** lists every exception with its real status: expired, withdrawn and remediated ones no longer read as approved or vanish. The risk comes from the linked risks instead of being estimated.
- **Process Map** shows the maturity and automation levels of the GovOrg metamodel, and the automation levels of the standard one.
- Executive governance leaves cancelled projects out of the review coverage and governed delivery, as **EA Value** does, and shows their number apart.
- An update notice about a release of the original project, kept from before 2.84.1, is no longer offered.
- **Executive Strategy Map** names the report that lists the projects without an objective in the standard metamodel.

## [2.84.1] - 2026-12-27

### Fixed
- The update notice compares with the releases of this edition only. Administrators are no longer told to install a release of the original project, which does not fit this database.
- With Docker, the `EMAIL_*` settings of `.env` (OAuth and Microsoft Graph e-mail) reach the application; before, they were ignored.

- `/api/health` answers 503 when the database cannot be reached, so Docker, Kubernetes and monitoring notice an outage. The new `/api/health/live` only says that the application runs.
- A malformed user or invitation id is answered with "not found" instead of a server error.

### Changed
- A new installation no longer contains the two illustrative *kit preview* reference models. Existing installations keep theirs.
- The installation guide covers this release. The Docker guide has the complete commands to install, configure, back up, upgrade and roll back, and explains every setting.

## [2.84.0] - 2026-12-26

### Added
- **Reports → All Reports** lists every report you may open by the part of the architecture it describes, with what it answers and whether it is executive, analytical, governance or operational. You can search and filter it.
- The Excel workbook of the GovOrg metamodel has two new sheets. *Columns* says for every column whether it is required, what to write and which values are allowed. *Relationship types* says which building block belongs in From and in To, and which columns each relationship has. Each cell shows a short hint when you select it.
- The errors of a workbook import can be downloaded as an Excel list.
- **In review** can be chosen as an approval status in the inventory, the dashboards and the Excel import.
- A card that was returned shows the reviewer's reason below the review steps.
- **DGA Evidence Pack** names the owner of each approved card and can be filtered by result.

### Changed
- The Reports menu is grouped by architecture domain, and its search also finds what a report answers. Addresses and bookmarks stay the same.
- Four reports have clearer names: *Flexible Portfolio* is now **Portfolio by Card Type**, *Technology Portfolio* **Technology Product List**, *Technology Stack* **Technology by Category**, and *Technology Landscape* **Data Center Landscape**.
- Reports open faster: the server compresses what it sends, the layer pages ask for far less, and Inventory Readiness needs fewer database queries.
- Reports show their title and one loading sign at once, and say so when their data could not be loaded.
- A workbook import lists a problem found on several rows once, names the allowed values, says which row to correct when a relationship depends on a refused card, and recognizes swapped From and To cards.
- The review steps name the role as your administrator called it. **Approve step** and **Return for correction** are offered only to the person who may decide the waiting step.
- The executive overview says that no planned savings are recorded instead of showing 0, and says how many projects the on-track share is based on. On GovOrg, *Services and automation* leads to the report with the recorded levels.
- Service Traceability asks you to choose a service when none is chosen.

### Fixed
- Architecture layers no longer show "no cards" while their cards are still loading.
- Target Architecture Landscape, Transition Roadmap, Gap Summary, Reference Models and Service Catalogue show names instead of internal keys, and Service Traceability names the layers in Arabic.
- In Arabic, texts with a number no longer turn English for 0, 2 and 3 to 99.
- Project Alignment shows the project in its field when it is opened by a link.
- Validating, changing or closing a benefit no longer ends in an error.
- The executive and BPM dashboards show the maturity of GovOrg processes, which always read as unknown.
- Pages no longer stall after several have been opened one after the other: a page that is left gives up its live connection.
- In Arabic, the GovOrg reports call cards by their Arabic name.
- Long labels of report figures are no longer cut off.

### Security
- Where cards are approved in review steps, an Excel import or a target promotion can no longer store a card as approved without its reviewers.

## [2.83.1] - 2026-12-26

### Added
- With the GovOrg metamodel the relationship *Application Uses Data Entity* records whether the application creates, reads, updates or deletes the data, each as Yes, No or Unknown. This is metamodel version 1.6.0: an existing workspace gets it when an administrator applies it under **Admin → Metamodel**. Recorded relationships stay as they are, with every operation unknown.

### Changed
- The **App-Data CRUD Matrix** is a matrix of applications and data. Each operation is Yes, No or Unknown, and a relationship without details says "?". Before, a relationship without details counted as *Read*.
- **Service Traceability** tells dependencies from owners, projects and other context, and shows the recorded path to each card.
- **Capability Coverage** lists modules and functions apart from applications.
- **Repository Freshness** counts cards never confirmed apart from overdue ones. **Data Quality** says "Not edited in 90+ days" instead of "Stale".

### Fixed
- The **KPI Scorecard** shows the actual value, unit and progress of a KPI with the GovOrg metamodel, no longer shows a missing value as zero, and says whether the value was verified.
- With the GovOrg metamodel a KPI with a verified measurement and a ratified target can count as achieved on the executive dashboard. A target ratified before has to be ratified again, because its unit and direction were not recorded.
- The **Executive Strategy Map** and the **Strategy Cascade** no longer count cancelled projects, count a project and its budget once, and include projects linked through an initiative.
- The delivery list of the executive dashboard leaves out cancelled projects, as its total does.
- The **Data Domain & Flow Map** groups data by its recorded domains.
- The **Technology Landscape** lists an asset once per data center, and no longer calls assets in a cluster or cloud, products and licences unassigned.
- **Project Alignment** no longer counts a changed card as *Only used*.
- **Current vs Target** no longer counts cards without an architecture state, or a card together with its successor.
- **Inventory Readiness** no longer counts a data model card as current, because its state is in the data model.
- The **Business Value Chain** says that no capability is classified as core, instead of that there is none.
- The KPI panel of a project reads the GovOrg fields and shows no progress without a baseline.

## [2.83.0] - 2026-12-24

### Added
- With the GovOrg metamodel a task of a process flow can name an existing **Activity** and a pool or lane an existing **Role**. It is a reference in the diagram and records no relationship.
- **Organization Chart** draws the units as a chart you can zoom, move, open and close; the list stays available.
- The **Capability Map** can be coloured by the capability's maturity, with capabilities not assessed shown apart from the lowest level.
- The **Process Map** shows related activities and roles with the GovOrg metamodel.

### Changed
- **Mandate Coverage** separates structural coverage, assessment and effectiveness, and says which mandates are assessed, partially assessed or not assessed.
- Creating a card inside another dialog (**Create & Add**) asks for the mandatory fields. Without them the card is still saved, as an incomplete draft with a link to finish it.

### Fixed
- An organizational unit with a parent or a child unit is no longer reported as orphaned.
- The server refuses a parent card of another type; before, only the screens prevented it.
- The **Process Map** uses the names of the GovOrg metamodel for data, applications and organizational units.

## [2.82.0] - 2026-12-24

### Added
- Merged upstream Turbo EA v2.248.0 → v2.249.0: **Trust publisher…** on **Admin → Extensions** trusts a community publisher and installs the extension from the page, **Trusted publishers** lists and removes them, the permission **Trust extension publishers** decides who may do so, and the `EXTENSION_IN_APP_PUBLISHER_TRUST` setting switches it off.

### Changed
- The **Metamodel Graph** routes its relation lines so they no longer overlap or run off the top, and every label sits on its own line (from upstream).

### Security
- A PPM portfolio or process navigator portal answers only its own board's requests; before, its card-list address also returned card details the board does not publish (from upstream).
- The search box of a card-list portal searches only what the portal shows: the card name, and the description while it is switched on. It no longer matches the alias (from upstream) or the Arabic name, description and alias, which a portal does not show.

## [2.81.0] - 2026-12-24

### Added
- **Data collectors** in the GovOrg workbook: choose domains or building blocks and download a smaller Excel file, blank or with current data, to send to the people who know them. It holds their cards and every relationship that touches them, and is imported with the same preview and checks.

## [2.80.0] - 2026-12-24

### Added
- **Settings > Organization** sets the name of the organization in English and Arabic. Screen texts and exported documents show it; the default is GovOrg.
- GovOrg reports: project architecture alignment (with Word export), strategy contribution, mandate coverage, capability coverage and maturity, capability gaps, TIME rationalization, and architecture changes with a roadmap.
- GovOrg reports for service digitization, application overlap, open source, infrastructure concentration, security alignment and AI readiness, with reviewed assessments for overlap, open source, security and AI.
- More GovOrg reports: technology lifecycle exposure, cloud reuse and demand, data ownership and sources, data model trace, integration landscape, inventory readiness, EA value, and a DGA evidence pack that is prepared, reviewed and approved in the app and exports to Word and Excel.
- The View Library works on a GovOrg workspace: all 67 viewpoints open on GovOrg building blocks, with new views of journeys, mandates and positions, data centers, security functions, application modules and network circuits. An **AI** layer has its own page and summary.
- Business capability cards on a GovOrg workspace show their maturity assessments and gaps, with the review, confirmation and approval steps.
- **Change Impact** on a GovOrg workspace filters by reach, state, environment and approved evidence, and lists replacements with their open points.
- On a GovOrg workspace, portfolio and delivery screens say *project*, and an actual cost nobody recorded is shown as a dash instead of 0.
- The GovOrg metamodel: 55 building blocks, 714 attributes and 502 relationships in English and Arabic, traced to the DGA requirements. `SEED_PROFILE=govorg` installs it on a new, empty database; an existing workspace is never converted.
- **Administration > Metamodel** on a GovOrg workspace shows the installed version, what differs from it and what the workspace added. A new version is applied only after an administrator has reviewed its changes.
- The structure of the GovOrg metamodel is locked in the editors and the API. Administrators can still add their own fields, types and values to open lists, and change icons and colours.
- Conditional approval requirements: a card type can ask for a field or a link only when another value calls for it. A draft saves with gaps; approval lists what is missing.
- On a GovOrg workspace every new relationship is checked, whichever way it is added: card, diagram, import, survey, scenario, integration or API. Wrong card types, a second owner or parent at the same time, links to itself, links that lead back to their start and invalid values are refused with the reason in English or Arabic.
- Relationship limits are shown as a **Max 1** label on the card and in the metamodel editor.
- Each relation type can refuse circular links, report them or allow them. The Data Quality report lists the circles worth a review, such as applications that depend on each other.
- On a GovOrg workspace a card lists its relationships by purpose. **Add Relation** asks for the card first and then offers only the relationships that are possible, each with its meaning.
- A project shows everything it changes in one **Architecture changes** table with action, state, evidence and delivery status.
- Text, number, date and multiple-choice details of a relationship can be entered on the card.
- The relation types list in **Administration > Metamodel** has a search box and, on a GovOrg workspace, a purpose filter.
- On a GovOrg workspace a **Data Model** card belongs to one model in the Data Model Designer. Each opens the other, and the card shows the model's type, architecture state and published revision without copying them.
- A model's state says whether it is observed, declared or approved. Declaring an observed model a design, or changing the state of a published one, needs the permission to publish data models.
- **Trace** in the designer and on the card follows each entity from concept to logical entity to physical table and its catalog reference.
- What a data model describes, refines or implements appears on the cards, in the dependency diagrams and in the impact analysis.
- A table in a physical data model can implement a concept directly when there is no logical model. The trace points out a table linked to the same concept both ways.
- On a GovOrg workspace project portfolio management, the strategy map, process flows, TurboLens, compliance and the other built-in features work with the GovOrg card types: Project, Organizational Unit, Service Provider and Technology Product.
- On a GovOrg workspace a process step says whether its linked application **supports** or **performs** the step. The relationship with the process is recorded only after that choice.
- On a GovOrg workspace the API keeps capability assessments, architecture gaps and architecture assessments. Practitioners prepare, an authorised reviewer checks, and the capability owner or their delegate confirms. A gap keeps its original size, shows what remains after each confirmed assessment, and closes only when the approved target is met with evidence and independent approval; a finished project never closes it.
- On a GovOrg workspace a technology standard says which products or product categories, versions, usage roles and environments it applies to. The compliance check judges every actual use as compliant, not compliant, approved exception, not assessed or not applicable, with the reason, and can be recorded as an assessment. An exception needs an end date, and extending it takes a new approval.
- On a GovOrg workspace a technology product shows its GovOrg classification, read from the technology standards, and the standards compliance report shows each product and version with the applications and infrastructure that use it.
- **GovOrg workbook**: one Excel file with a sheet for each building block and one for all relationships, in English or Arabic, for download and import. An import shows every change and error first, and never deletes, duplicates or overwrites newer work.

### Changed
- A new, empty database gets the GovOrg metamodel by default. The sample data now needs `SEED_PROFILE=togaf`. A database that already holds another metamodel keeps it unchanged.
- In the views of the View Library a card that is only reached through others is dashed, and shows the recorded relationships that lead to it, on screen and in the Excel export.
- On a GovOrg workspace **Administration > Migration** offers the workspace transfer only.
- A project or initiative with no recorded budget or actual cost shows a dash instead of zero, on its pages, its report and the strategy map.
- A scenario merge applies removed links before added ones, so an owner can be replaced, and its preview says why a link is refused.
- A workspace bundle records which metamodel it was made with. A GovOrg workspace and any other workspace refuse each other's bundles.
- Exporting a workspace bundle, a LeanIX snapshot or a NORA template needs the permission to view all costs, because the file contains them.

### Fixed
- A new installation from the published Docker images can create its first administrator: `docker-compose.yml` now passes `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` and `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` on.
- The two ServiceNow sync directions point the right way in the Arabic interface.
- A catalogue import, a platform migration or a rollback can no longer place a card under one of its own descendants.
- An application whose ownership scope is empty can no longer be approved without a business and a technical owner. Only one recorded as external needs none.
- The technology landscape report opens when a component is in several network segments, and names segments and types in the reader's language.
- The gap summary and the exceptions report say that nothing is recorded instead of claiming that the architecture is aligned.
- The architecture layer pages fit a phone screen.

### Security
- The cloud reuse and demand report no longer sends the annual cost of a project's demand to people without the permission to view costs.
- Reports, process maps, the dependency graph and TurboLens no longer send cost values, or totals of them, to people without the permission to view costs. An amount on a relationship, such as *Incremental Annual Cost*, follows the same permission.
- Entering, changing or clearing a cost also needs the permission to view costs, everywhere: new cards and relationships, bulk changes, imports, surveys, scenarios, ServiceNow synchronisation, rollback and workspace transfer. All other fields can still be edited, and the stored costs stay as they are.

### Removed
- The NORA profile with its switch, sample data (`SEED_NORA`, `RESET_NORA_DEMO`), saved report presets, Excel template import and export, and the Data Exchange Map. The Integration Landscape report covers data exchange on GovOrg.

## [2.79.1] - 2026-12-22

### Fixed
- Extensions are checked against the upstream Turbo EA release this fork contains (2.248.0) instead of the fork's own version number, so Store, community and self-built extensions that need a recent Turbo EA install and keep loading.

## [2.79.0] - 2026-12-22

### Changed
- Merged upstream Turbo EA v2.241.2 → v2.248.0: diagram version history with preview and restore, required built-in attributes (Description, Lifecycle, Subtype) and required stakeholder roles per card type, external links on PPM work packages and tasks, column widths that stay and full text on hover in every table, readable dark mode across the app, self-built and community extensions, **Update all** on the Extensions page, extension UI SDK 1.47 and 1.48, and upstream's fixes. See the upstream changelog for the details.
- A planned relation now satisfies a mandatory relation; an ended one does so only on a card that has reached its End of Life. Data quality scores are recalculated once on upgrade.

### Fixed
- **Last Login** and the active and idle user counts follow a person who stays signed in, not only a new sign-in (from upstream).
- A deactivated administrator can be deleted or given another role while another administrator is active (from upstream).

### Security
- Connecting an AI tool through the MCP service now asks for the user's approval before the sign-in reaches the identity provider (from upstream, GHSA-wmfg-mcm9-w52p).
- The frontend and edge nginx images run nginx 1.30.9, which fixes six medium-severity vulnerabilities (from upstream).

## [2.78.0] - 2026-12-19

### Added
- Cross-model links can now be authored from a logical or physical entity's panel: refine a concept or implement a logical entity, optionally pinned to a published revision.
- A non-blocking validation warning for physical columns without a native database type.

### Changed
- The technology standards compliance scan says "Not assessed" with the reason when nothing is in scope, instead of zero violations, and shows assessment coverage otherwise.
- Gap Analysis, the Succeeds field and the Lineage section explain which of the two classifies a replacement.
- The NORA dashboard and the NEA evidence pack name the card population each counts (hidden card types included in the pack).

### Fixed
- Initiatives and Projects are no longer counted as architecture changes, or as untraceable, in Gap Analysis, the NORA gap tile and the NORA authoring signals.
- The executive overview's governance headline shows its value and the previous period's value.
- The Technology Standards radar draws its rings and sector lines again, and no longer cuts off category names (in Arabic too).

## [2.77.0] - 2026-12-19

### Added
- Search, kind filter, sorting and a model count on the Data Models list, with last-updated dates on each model.
- Swap endpoints in the conceptual relationship form, swapping their cardinalities too.

### Changed
- Conceptual relationship forms mark required fields, explain how to enable Add relationship, and say why no inventory relation type is offered.

## [2.76.0] - 2026-12-18

### Added
- Conceptual relationship browsing, endpoint navigation, and searchable model overview counts.
- Two-card relationship creation with From/To badges, endpoint replacement, swapping, clearing, and focus controls.
- An affected-test runner and persistent execution/reuse log keyed by test dependencies and runtime.

### Changed
- Tagged new test-log checksums to avoid secret-scan false positives and removed the unused canvas palette component.
- Compacted the conceptual toolbar with readable initial framing, explicit zoom controls, and context-aware filter feedback.
- Simplified concept cards with larger definition previews and moved inventory provenance to the inspector.
- Kept overview navigation and connection controls accessible while protecting unapplied inspector edits.
- Simplified relationship details with Back preserving endpoints and draft wording, compatible inventory relation types, inline validation, and optional-detail summaries.
- Updated English and Arabic interface text and user guidance.

## [2.75.0] - 2026-12-17

### Added
- Revision history and read-only snapshots for all model kinds, with saved-view selection.
- Draft/publication comparison with grouped changes, compact column grids, property-level before/after details, filters and readable layout summaries.

### Changed
- Clarified working draft versus published revision status and added a validation review before confirming publication.
- Made logical and physical workspaces responsive, with expandable attribute editors, save feedback, retry and protection for unsaved edits.
- Improved relationship editing and distinguished physical tables, columns, native database types and logical mappings.
- Added conceptual relationship source prefilling and sentence previews, definition previews on concept cards, and separate business and technical inspector sections.
- Kept comparison controls, table names and column headings visible during scrolling, with compact revision controls and clear filtered counts.
- Updated English and Arabic interface text and user guidance.

## [2.74.0] - 2026-12-17

### Added
- A dedicated Level 1 conceptual data model workspace with inventory discovery, business relationships, model-local draft concepts and groups, context filtering, inspectors and auto-layout.
- Explicit inventory comparison and accept/detach actions. Saved relationships and published revisions retain their wording, direction, topology and unspecified cardinalities.
- Conceptual modelling role settings driven by the visible metamodel, optional model scope and architecture state, read-only revision viewing with inventory drift notes, and cross-model traceability links.
- Conceptual content in audit history and workspace transfer, plus a dependency warning before permanently deleting referenced inventory cards.
- English and Arabic interface and user guidance for conceptual modelling; legacy conceptual attributes and keys remain read-only.

## [2.73.2] - 2026-12-15

### Changed
- Explore catalog adapts to the window: the side panels are compact on laptop screens, the inspector floats over the diagram below 1024 pixels wide, and the catalog does too below 768; the diagram refits when panels open, close or are resized, and a panel width you chose is kept where it fits.
- Explore catalog: the Open / Update diagram button in the catalog footer is the one place that shows whether the diagram is up to date; the toolbar offers Update only while the catalog panel is hidden.
- Explore catalog tree: full table names on hover, names that wrap between words instead of being cut, less indentation, and column and foreign-key counts shown as icons.
- Explore catalog: the selection reads "3 selected · Limit: 50" on one line.
- Explore catalog diagram: the minimap shows by itself only for diagrams of eight or more tables, is smaller, and keeps your show or hide choice; unrelated tables fade less when one is selected; column names are never cut for their type; stacked labels for parallel foreign keys; toolbar buttons grouped.

### Fixed
- Explore catalog counts read "1 relationship" and "1 foreign key" instead of "1 relationships" and "1 foreign keys", in English and Arabic.

## [2.73.1] - 2026-12-15

### Fixed
- Explore catalog is fully translated into Arabic, including every plural form of its counts.
- Explore catalog: screen readers announce the source link as "Open in the catalog" again, with the catalog address it opens as its description.

## [2.73.0] - 2026-12-14

### Added
- Explore catalog is now a three-panel workspace that fits the window: a catalog tree (service, database, schema, tables and views), the diagram, and an inspector, with resizable and collapsible side panels.
- Explore catalog: select every matching table at once, add the tables your selection references, show only selected tables, and see which tables are already in the diagram; ticks survive a new search.
- Explore catalog diagram toolbar: auto layout, zoom, fit, full screen, minimap toggle, Tables only / Keys only / All columns display, foreign-key labels, a legend and PNG export.
- Explore catalog inspector: Overview, Columns, Relationships, Lineage, Governance and Metadata quality tabs for a table, foreign-key details, and a diagram summary when nothing is selected.

### Changed
- Explore catalog: search shows "N matching tables out of M" instead of a count that looked like the schema size; columns show PK, FK, UQ and composite-UQ badges and nullability marks; clicking a table highlights its related tables; metadata findings stay reachable while a table is selected; what the catalog does not carry is listed in plain words.
- OpenMetadata: administrators now type the catalog server address in Settings > Integrations > OpenMetadata, with no server environment variable needed. http and private or local addresses are accepted; the form shows “Must use HTTPS” in red for an http address, and both the form and a failed check explain that `localhost` inside Docker is Turbo EA's own container. Setting `CATALOG_ALLOWED_ORIGINS` still pins the servers to a fixed list.
- OpenMetadata: the Choose schemas dialog is wider and lists each database's schemas in columns.

### Security
- OpenMetadata connections never reach link-local (cloud metadata), multicast, reserved or unspecified addresses.

## [2.72.0] - 2026-12-13

### Added
- Data Model Designer: a model's owner can restrict it so only they, the people they share it with (View or Edit) and administrators can see it; Share sits in the designer toolbar and in the model's menu on the list, and restricted models carry a Restricted badge.
- Data Model Designer: a model shared with you to view only opens read-only, whatever your role allows.
- Administrators can hand a data model to a new owner; every sharing change is recorded in the Security & admin log.

### Changed
- Data models now have an owner, starting as the person who created them; existing models stay open to everyone whose role can use data models.

## [2.71.0] - 2026-12-13

### Added
- Security & admin log: creating, editing, publishing and importing a data model in the Data Model Designer is now recorded, and each saved edit lists what changed by name — entities, attributes, keys, relationships and card links.

## [2.70.1] - 2026-12-13

### Fixed
- On a Windows server whose console is not UTF-8, the NORA demo seeders no longer log themselves as FAILED after seeding successfully, and a character the console cannot show (a check mark, an Arabic name) is written as an escape instead of stopping a startup message.

## [2.70.0] - 2026-12-12

### Added
- Workspace transfer now carries Data Model Designer models: entities, attributes, ordered keys and foreign-key mappings, card links, views and published revisions.
- Data Model Designer: an existing relationship can be edited (name, referenced key, ordered column mapping, cardinalities, identifying) from the relationship list or by double-clicking its line.
- Data Model Designer: entities get named alternate keys, created, edited and deleted from the entity panel with their members in order; a key a relationship uses keeps its members and cannot be deleted.

### Changed
- Data models list: models are shown as a grid of cards that fills the page, each with an icon for its kind (conceptual, logical, physical), its kind, status, revision and up to two lines of description, and an options menu (open, open in a new tab, export as JSON).
- Data Model Designer: the entity list and the properties panel fit the window, so the canvas keeps a usable width; on a narrow window they float over the canvas, and the diagram is refitted when the panel opens or closes.

### Fixed
- Data Model Designer: a failed undo or redo no longer loses its step; it can be retried, and only a conflicting edit by someone else clears the history.
- Data Model Designer: a second edit made right after the first no longer reports a conflict and clears the history; edits wait until the first change has loaded.
- Data Model Designer: quick successive layout changes no longer conflict with each other.
- Data Model Designer: a model whose content cannot be loaded shows the error and a Retry button instead of loading forever; a failed refresh keeps the last content visible and pauses editing until it reloads.
- Data Model Designer: Publish sends one request however often it is clicked, shows that it is publishing, waits for layout saves already on their way, and pauses edits and layout changes until it answers.
- Data Model Designer: on a narrow window, picking an entity from the floating list or the canvas closes the list and opens its properties; the two floating columns no longer cover each other.

## [2.69.0] - 2026-12-12

### Added
- Data Model Designer: a palette on the canvas's left edge creates entities: click Add entity, or drag it onto the canvas to place the entity where you drop it; Import from inventory sits beside it.
- Data Model Designer: keyboard shortcuts: Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z) undo and redo, Delete removes the selected relationship, and F fits the model to the screen.
- Data Model Designer: connecting is easier to find: an entity's dots appear when you point at it and say what dragging them does, every other entity is outlined as a drop target while you drag, and a one-time hint explains it when a model has entities but no relationship yet.

### Changed
- Docker images build faster: the frontend image runs the Vite build without the type check (CI still runs it) and no longer ships source maps, and npm and pip downloads are reused between builds on the same host.
- Data Model Designer: the toolbar now matches the BPM process editor: a back arrow to the list, then icon groups for undo and redo, zoom, fit and Auto-arrange, and Validate.
- Data Model Designer: the "Proof of concept" badge is gone from the list and the designer.
- Data Model Designer: entity boxes have a new look: a header in the data layer's colour, a key icon for primary keys and a link icon for foreign keys, rounded corners, and a clear ring around the selected box, in light and dark mode.

## [2.68.0] - 2026-12-12

### Added
- Data Model Designer: an Auto-arrange button lays out every entity on the view so none overlaps, parents to the left of their children and unrelated entities in a grid below.
- Data Model Designer: the side panel can be hidden from the toolbar and resized by dragging its edge (or with the arrow keys); both choices are remembered in this browser.

### Fixed
- Data Model Designer: entities imported from the inventory or added now show on the canvas straight away; the content was read before they were placed, so they only appeared after refreshing the page.
- Data Model Designer: entities imported from the inventory no longer land on top of each other; they are placed beside the entities already on the view, each by its real height.
- Data Model Designer: attribute names in the side panel are no longer cut off; the name column takes the room the row buttons used (now in a ⋮ menu), and hovering a name shows it in full.
- Data Model Designer: a newly added entity no longer lands on top of a tall entity where you are looking; it goes just below it.

## [2.67.2] - 2026-12-12

### Fixed
- Data Model Designer: a new relationship now shows on the canvas straight away when it adds a foreign-key column; before, its line only appeared after reloading the page.
- Data Model Designer: entities just imported from the inventory or added no longer leave the canvas empty; a slow model reload could undo their placement until the model was opened again.

## [2.67.1] - 2026-12-12

### Fixed
- Data Model Designer: relationships can be drawn by dragging from any dot on an entity to any dot on another; before, the drag never started.
- Data Model Designer: a new relationship no longer maps the foreign key onto the child entity's own `id`; it uses a column named for the parent (e.g. `employee_data_id`), creating it when missing.

## [2.67.0] - 2026-12-12

### Added
- Data Model Designer: an empty model now offers Import from inventory (and Add entity) in the middle of the canvas, so a new model can start from the inventory's data objects straight away.

## [2.66.2] - 2026-12-12

### Fixed
- Demo data: the Data Attribute cards are now added on a fresh install too. They were seeded before the demo Data Objects existed, so a new database got none and Import from inventory found no columns.

## [2.66.1] - 2026-12-12

### Fixed
- Data Model Designer: opening a data model that no longer exists (deleted, or a link from before the database was reset) now says so and offers a way back to the list, instead of a bare "Data model not found" error.

## [2.66.0] - 2026-12-12

### Added
- Demo data: the NexaTech Data Objects now have Data Attribute cards (with `SEED_DEMO` or `SEED_DATA_MODELS`, added once), so the Data Model Designer's Import from inventory brings in real columns.

## [2.65.1] - 2026-12-12

### Fixed
- Data Model Designer: Import from inventory now opens its preview after you pick data objects, instead of closing the dialog and showing that stale preview the next time it opens.

## [2.65.0] - 2026-12-12

### Added
- `SEED_DATA_MODELS=true` (and any `SEED_DEMO=true` install) adds three sample data models on the next start: **Customer orders**, **Human resources** and an Arabic **الخدمات الحكومية** model. They are installed once; a deleted sample is not brought back.
- **Architecture → Data Models** opens the Data Model Designer from the menu, for users who may view data models.
- **Import from inventory** in the Data Model Designer: pick data objects, review the entity and the columns each would become (rename, drop, choose types, add an identifier key), then create them all in one step that a single Undo reverses. Each new entity stays linked to its card.
- **Link to card** on an entity links it to any inventory card you can see (realizes, described by, stored in), and the entity's links open the card.

## [2.64.0] - 2026-12-12

### Added
- **Data models (proof of concept)** at `/data-models`: design logical data models on a canvas with entities, ordered attributes, primary and alternate keys, and relationships drawn in Crow's Foot notation, with composite foreign keys, undo and redo, validation, published baselines, and JSON export and import. A relationship can create its foreign-key column for you. New permissions `data_models.view`, `edit`, `publish`, `export` and `import` control it. It is marked *Proof of concept*: there is no auto-layout yet, and data models are not included in workspace transfer.

## [2.63.0] - 2026-12-11

### Added
- The card types added for NORA (Vision, Mission, Government Service, Organizational Unit, Server, Datacenter, Security Control and the rest) are mapped to ArchiMate elements, so they are drawn as ArchiMate shapes in ArchiMate-notation diagrams and the dependency view. Existing installs get the mapping on upgrade; a mapping an administrator already chose is kept.

## [2.62.0] - 2026-12-11

### Changed
- Merged upstream Turbo EA v2.231.0 → v2.241.2: approval requirements per card type (required fields and a minimum data quality score, set on the card type's Data quality tab), a dashboard **Map** chart for organizations by location, radar, stacked bar, area, bubble and calendar dashboard charts, ArchiMate notation for the dependency view and diagram shapes, previews of uploaded pictures, PDFs, text files and spreadsheets, AI tools reading uploaded files through the MCP server, Duplicate on SoAWs, extension UI SDK 1.45 and 1.46, and upstream's fixes. See the upstream changelog for the details.

### Security
- A workspace bundle no longer carries the instance's single sign-on, AI provider and e-mail settings, and an import no longer overwrites them on the target.

## [2.61.0] - 2026-12-08

### Added
- `SEED_SAUDI_EA_CATALOG=true` installs the Saudi Government EA principles, standards and authoritative sources on their own, without the NORA sample data, so the catalogue can be used on a production database; it is installed once and deleted entries are not restored.

## [2.60.0] - 2026-12-07

### Added
- The Change Impact Workbench has a **Dependency impact** mode that follows only relations whose type carries a change, in that direction; context-only and unassessed relations are counted, not followed.
- Relation types have an **Impact propagation** setting; built-in types ship with defaults and custom types start as *Not assessed*.
- The View Library shows **Conformance** per rule of a versioned conformance policy (baseline v1 included), each with its own denominator and no combined score.
- EA requirements capture an expected outcome, a sponsor and a decision route, link to the ADRs and ARB reviews that decide them, can raise an ARB review directly, and show a **Request journey** from request to decision, initiative, milestones and benefits with the next action.
- Administrators get a read-only **Legacy assets** preview of cards of hidden card types and their mapping candidates.
- Metamodel administrators manage conformance policy versions (draft, activate; versions are never edited).
- A ServiceNow connection can set its own expected sync interval, which decides when it reads stale.
- The request journey lists benefits linked to the delivering initiative as well as to the decision, and a requirement records its sponsor.

### Fixed
- Conformance rules name a field by its label (for example *Cost centre is filled*) instead of its internal key.
- Change Impact Workbench layer headings appear in the reader's language.
- The Integration status hint explains that each source is stale after its own expected sync interval.
- The edit button on an EA requirement has an accessible name.
- On a phone-width screen the Change Impact Workbench, Conformance and Maturity tables scroll within their own panels, and the Maturity actions wrap, instead of pushing the page sideways.

## [2.59.0] - 2026-12-06

### Added
- Approving an architecture review records whether the decision needs implementing; **No implementation needed** takes a reason, and a decision manager can set it later on a signed decision record or an approved review.
- The Architecture Review Board page lists approved decisions still waiting for an implementation plan, including those approved before this release (*Not yet assessed*).
- Maturity assessments keep a history of every submit, approval, rejection and re-opening; an assessor cannot approve their own assessment, approval needs every dimension scored, and re-opening an approved one needs a reason.
- The Change Impact Workbench takes an analysis date, says what its result means and what it does not model, and counts the relations it did not follow.
- The View Library shows how many views have data for every building block, next to how many can be drawn, with each view's data state.
- The Integration status page shows a source's last attempt and last successful sync separately, with a health state (disabled, never synced, running, failed, stale, synced with errors, healthy).
- NORA-native technology and security card types carry the TRM / SRM code fields, so reference-model coverage counts them (NORA profile v22); sample reference models are marked *Illustrative sample*.

### Changed
- Business-critical and mission-critical applications are recognised by the keys the metamodel actually uses, so impact, resilience and risk reports count them again.
- The Change Impact Workbench, service traceability and resilience follow only relations in effect on the analysis date; impact headings say "connected to" rather than "affected by"; risks are left out for readers without risk access instead of showing 0.
- The dependency graph leaves out cards of hidden card types by default, says how many it left out, and shows them on request — matching the card's Relations section.
- Reference-model coverage counts every card type of a domain (for example Server and Network Device for the TRM), not only the generic IT Component.
- The Transformation Roadmap lists a card under every lane it belongs to (through relations in effect today), marks it *Also in …*, and says how many cards sit in several lanes.
- A plateau time-slice counts a card whose dates are all after the plateau as **Not started** instead of under its first phase, flags out-of-order dates and says it is projected from today's dates.
- In the Dependencies report, choosing a plateau now moves the report's date to the plateau's target date.
- Layer health labels say they come from lifecycle and data quality (*End of life or poor data*, *Phasing out or data gaps*) rather than reading like an assessed business risk.
- ARB risk headings say whose risks they count: *Risks on connected cards* and *Risks on the subject card*.

### Fixed
- The Traceability view reports a failed relation load as an error with Retry instead of "no connections", says when a card's details cannot load, and shows the full count of extended impacts with **Show all**.
- An integration source whose last attempt failed is no longer shown as fresh.
- The Integration status and plateau time-slice pages say when they cannot load.

## [2.58.0] - 2026-12-05

### Changed
- Merged upstream Turbo EA v2.205.0 → v2.231.0: relations with their own lifecycle dates (shown on the card, in reports and in time travel), open cards that update live when someone else changes them, custom UI languages (added by file, AI, MCP or from the community library), date functions in formulas with an optional nightly recalculation, review outcomes on decisions and SoAWs (reject, withdraw, reopen), Organization cards linked to BPMN pools and lanes, a Stakeholders filter in reports, PPM, web portals and inventory, PPM through the MCP server, roles taken from the identity provider at SSO sign-in, stakeholder cost access as a per-role permission, and upstream's fixes. See the upstream changelog for the details.
- Decisions keep their status history and delay reasons when they are rejected, sent back, withdrawn or sent for review again; the fork's committee and stage filters sit beside upstream's new Outcome filter.
- The inventory's Architecture state and Change type columns filter and sort on the label they show.
- Built-in languages stay English and Arabic and still load on demand; custom languages load the same way upstream's do.

### Security
- Holding a stakeholder role no longer shows a card's costs on its own: the role must grant `card.view_costs`. Existing roles keep cost access (Observer does not), and a workspace bundle exported before 2.58.0 is imported the same way.

## [2.57.0] - 2026-12-04

### Added
- The Executive dashboard's **Benefits** page shows return on investment for initiatives tagged `roiScope`, for the fiscal year and a rolling three fiscal years: Finance-confirmed benefit allocated to those initiatives against their actual project cost, in the instance currency only.
- Workspace transfer carries each card's successor link and its review-chain steps, so a target/current pair stays linked and a review in progress resumes on the receiving instance.
- AI settings have a **Search the public web** switch for description suggestions.

### Changed
- An approved NORA deliverable whose title, description or evidence is changed goes back to **In review** and needs a new approval; changing only its owner or due date keeps the approval.

### Security
- Description suggestions no longer send card names to DuckDuckGo unless an administrator switches public web search on; it is off by default, existing instances included.
- The Architecture Review Board detail shows linked risks, decisions and standard exceptions only to readers allowed to see the risk register, decisions or technology standards.
- The person who raised an ARB review can no longer approve or reject it, the requester of a standard exception can no longer approve it, and the owner of a NORA deliverable can no longer approve it, administrators included.

## [2.56.2] - 2026-12-04

### Fixed
- A freshly built backend no longer fails every request with a `get_logger()` TypeError: the OpenTelemetry API is held below 1.46, whose logger call no longer matches FastAPI's built-in telemetry.

## [2.56.1] - 2026-12-04

### Security
- DOMPurify, which cleans rich text before it is shown, is updated to 3.5.1 to close two newly disclosed template-sanitizing bypasses ([GHSA-qm7q-q8h9-jg8q](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q), [GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j)).

## [2.56.0] - 2026-12-04

### Added
- With the NORA profile, physical hosts record their rack, positions their job grade, processes groups a code, data objects their main internal and external consumers and whether they may be stored outside the Kingdom, policies and initiatives their owner, government services notes, and servers whether they are running; a datacenter can be Co-Located.
- With the NORA profile, a vision, mission or objective can contribute to another of its kind, organizational units can interact with each other, a unit can execute a project, a model or template can be the input or output of an activity, and a security appliance can be linked through a network circuit.

## [2.55.0] - 2026-12-04

### Added
- The Create Card dialog groups card types by architecture layer, lets you search them and lists your recently used types first.
- The Create Card dialog lists cards of the same type with a similar name under the Name field, so an existing card can be opened instead of a duplicate created.
- The Create Card dialog has a **More details** step that opens the type's remaining fields before the card is created.
- Card pages have **Edit all fields**, which opens every field section at once and saves them together.
- Removing a relation on a card can be undone from the confirmation message.
- The Comments, Todos, Stakeholders, ADRs, Risks and Compliance tabs show how many items they hold.
- On NORA installs, an Application's layer, development and sourcing, URL, authentication, launch date and architecture pattern have their own **Application Profile** section, apart from NORA Alignment.

### Changed
- The Create Card dialog puts Name right after Type and the required fields under their own heading, and keeps **Create** disabled until every required field has a value.
- The Vendor field searches Service Provider cards on NORA installs, and is not offered where no provider type is in use.
- The Relations section opens by default near the top of the card, lists only relation types that have links or are required, and has one **Add Relation** button for all of them. Relation types carry their description as help, and the cardinality chip shows only for a relation limited to one card.
- Field sections use two columns on wide screens, fold into one line when nothing is filled in yet, and hide platform-kept fields such as Hierarchy Level. Number and cost fields show thousands separators while you type.
- Lifecycle phases a card passed without a date are shown as skipped.
- The card header labels the data quality score and groups the architecture state, lifecycle and approval status together.
- The End-of-Life Tracking field in the Create Card dialog explains what it does.

### Fixed
- Saving one field section no longer writes back the values another section had when you opened it, so two sections edited side by side keep both changes.

## [2.54.1] - 2026-12-03

### Fixed
- The source-built Docker deployment (`deploy/docker`) starts on a plain Docker host again: it no longer needs a Coolify network and builds from the repository root. Coolify uses its own `compose.coolify.yml`.

### Changed
- The Docker deployment guide walks through a plain Docker install step by step (settings, first administrator, reverse proxy, upgrade and backup), with Coolify in its own section; the installation guide points to it for building this fork.

## [2.54.0] - 2026-12-03

### Added
- Administrators can set a password, restore the administrator role and clear a sign-in lock from the server with `python -m app.cli reset-admin-password`; the change is recorded in the Security & admin log.
- Linux installs without Docker get scripts that check the server before installing, build the backend and frontend as the service account, install the nginx site for HTTP or HTTPS on any port, verify the install end to end and recover administrator access.
- Linux installs without Docker check the configuration before every start (`validate-config.sh`, `python -m app.cli check-config --database`): placeholder secret keys and database passwords, wrong database credentials, a missing database, an unreachable server, destructive flags and a database newer than the code are each named without printing any secret.
- Linux installs without Docker can carry the settings of an earlier installation into the new settings file (`migrate-config.sh`), back up the database, files and settings (`backup.sh`), list the administrator accounts and report which sample data is present.

### Changed
- The backend log now says when the bootstrap administrator settings are ignored because an administrator already exists, and how to set a password instead.
- The Linux backend service sets its own home folder and stops retrying after five failed starts in ten minutes, and an upgrade backs up the database before it migrates the schema.
- The Linux guide tells fresh installs, upgrades, moves from an earlier layout and recoveries apart, separates the NORA framework from the sample data, and explains first sign-in, leaving a demonstration and stopping a restart loop.
- The Linux guide covers shared servers (other web servers and busy ports), plain HTTP on a custom port, running behind another reverse proxy, resuming an interrupted install and switching from HTTP to HTTPS.

### Fixed
- The Linux backend no longer fails to connect to PostgreSQL with a permission error on the service account's home folder.
- The Linux guide no longer blames `ALLOWED_ORIGINS` for a sign-in loop; it only governs cross-site requests.

## [2.53.3] - 2026-12-02

### Security
- Updated the web app's routing (react-router 8.5.3) and translation (i18next 26.7.2) libraries, and a build dependency (minimatch), to fix known vulnerabilities, four of them rated high.
- The framework profile, strategy house, governance settings and EA viewpoints can no longer be read without signing in.
- Changes to the framework profile, strategy house, governance workflow and architecture standards, downloads of NORA templates, evidence packs and reference models, and refused self-registration attempts are now recorded in the Security & admin log.

### Fixed
- Relations added through a scenario merge or the NORA demo and seed data are stored in their relation type's direction, so they show on both cards.
- Asking for a review no longer sends you a "Review requested" notification or email when you also hold the approving role.
- The card detail's successor field no longer crashes when a card moves into or out of the target state.
- The NORA demo data links beneficiary personas to their journeys through the NORA persona–journey relation.
- AI suggestions for improvement opportunities work again instead of failing every time.
- When governance requires a comment to reject a card, the Reject dialogs on the card page and in the inventory now ask for one before sending.
- The End of Life page names infrastructure types such as Server or Storage correctly in its type picker, instead of calling them all "Application".
- Risks promoted from a resilience gap are shown with their source, Resilience gap, instead of Manual, and can be filtered by it.
- The home page opens on your first or pinned dashboard again, instead of the Classic overview.
- The web portal form's catalogue/hub choice is now labelled "Portal layout", so it is no longer confused with the portal type.
- The diagram editor's own right-click entries, such as Insert Existing Card, work again.
- Labels that showed as raw text keys or in English only — bulk approval and rejection dialogs, governance chain settings, report segment and plateau filters, migration field mapping, loading messages and the reference-model dialogs — now show in English and Arabic.

## [2.53.2] - 2026-11-19

### Security
- Merged upstream Turbo EA v2.205.0 → v2.205.3: the frontend and edge nginx images now run **nginx 1.30.7**, fixing the "nginx2root" vulnerabilities, including the critical HTTP/2 remote code execution that affects installs using the built-in TLS. Run `docker compose pull && docker compose up -d` (or redeploy) to pick it up; reloading nginx is not enough.

### Fixed
- Dragging a row in the project Gantt's task list now saves it (from upstream).
- A relation type's key is now shown in its edit dialog, and Excel imports name the right sheet or key when a relation column or value is misplaced (from upstream).

## [2.53.1] - 2026-11-16

### Changed
- Arabic: the inventory is called المستودع instead of المخزون, and "Business" in terms such as business process, capability, value, service and context is translated الأعمال instead of تجارية / تجاري (brand and "commercial" keep their wording).

## [2.53.0] - 2026-11-16

### Changed
- Merged upstream Turbo EA v2.193.0 → v2.205.0: the decision register (standing, revisions that keep their reference, typed links between decisions, decision makers and participants, files and diagrams on decisions), discussions, mentions and edit history on decisions and SoAWs, pictures, links, code and tables in the document editor, multi-hop inventory query views and one relation column per relation type, a PPM Initiative Report and a full risk grid with Excel round trip, and upstream's fixes. See the upstream changelog for the details.
- Decisions keep the NORA committee, meeting date and stage, and their status history and delay reasons, through upstream's new revisions and duplicates; a decision's related decisions are now typed links.
- SoAW revisions keep their NORA document template; restricted cost figures stay hidden in upstream's new PPM cost tables.

## [2.52.0] - 2026-11-16

### Added
- The NORA demo data now runs one completed governance cycle: governance mode is on, the strategy and current core cards are approved through the approval chain, a few cards are in review or rejected, and the first Phase 2 deliverable of the EA program is approved, so the approval coverage and program pages show figures.

## [2.51.0] - 2026-11-16

### Added
- With the NORA profile, objectives, initiatives, projects, KPIs, activities, products journey phases and steps, datacenters, network circuits, licences and peripheral devices carry a code, initiatives a type (strategic, technical, operational), and positions their tasks and qualifications, as in DGA's Content Meta Model guideline.
- Importing the DGA data-collection templates now reads the journey-improvement sheet: each improvement opportunity becomes a journey step with its gap, expected impact, feasibility and priority, in its phase of its beneficiary journey.

## [2.50.0] - 2026-11-16

### Added
- NORA relation types for the relations DGA's Content Meta Model guideline defines that the metamodel lacked: security hardware, software and services securing each technology component and application module or function; the service provider, owning organizational unit, datacenter and licence of each security component; the service provider of datacenters and network circuits; the organizational unit that owns an objective or an initiative; and infrastructure management tools supporting applications and interfaces.
- With the NORA profile, a KPI can contribute to another KPI, so each strategic KPI can be linked to the operational KPIs that support it.
- With the NORA profile, a Beneficiary can be an Internal Beneficiary, and a Data Vault can be a Digital Archive or a Paper Archive, as in DGA's Content Meta Model guideline. A Data Vault also records its code and structure.

### Changed
- With the NORA profile, the existing Beneficiary and Data Vault subtypes take the guideline's names (Individuals, Business Sector, Government Entity, Electronic Database), unless an administrator has already renamed them.
- The View Library names each viewpoint's building blocks by their card type names, in the current language, instead of internal keys.

### Fixed
- Importing the DGA data-collection templates keeps the line breaks in multi-line cells, so policy clauses and service steps stay one item per line.

## [2.49.0] - 2026-11-15

### Added
- EA Maturity scores the eight domains of DGA's EA maturity model (Strategic Alignment, Corporate Management Support, EA Framework and Deliverables, EA Governance and Management, EA Capability, Architecture Content, EA Role in the Digital Transformation, Value Realization), each with suggested levels from repository evidence; the ten earlier dimensions are switched off on upgrade and past assessments keep their scores.
- The maturity page shows the average level behind the overall score and whether it reaches DGA's accreditation level (3), and names the levels as DGA does: Initial, Under development, Functioning, Managed, Optimized.
- Policy cards carry a code, a type (internal / external), a status (active / suspended / cancelled), an effective date, a scope, the policy's clauses and a link to the policy document, as the DGA Content Meta Model guideline and data-collection template define them.
- Government services show their beneficiary types, delivery channels, maturity, fee model, SLA, monthly volume and use of national shared services; strategic pillars their code and order; personas their code. These fields were defined but never reached an installed workspace.
- Security hardware, software and services carry a code, version or firmware, support contract status, type of operation and capital and operating cost; physical hosts their hypervisor; virtual servers their backup and disaster-recovery cover; models/templates a code, type and link; infrastructure services and integration points their code, as the DGA templates collect them.

### Changed
- Government Service now sits in the Business layer, where the DGA Content Meta Model guideline (June 2025) defines Service; installs where it is still in Beneficiary Experience are moved once on upgrade.
- A NORA install with no display currency chosen shows costs in Saudi riyals (SAR); a currency already chosen is kept.
- The Organization Chart, the strategy cascade's owning unit and the application portfolio's organization filter read Organizational Units, so they show the organization under NORA; without NORA they read Organization cards as before.
- Data attributes carry the attributes DGA collects for them: an ID, data type, length and format, primary key, whether empty values are accepted, quality / business rules, business scope, data source, database table and schema, sample values, the approved value list, data owner and steward, and the data classification.
- Importing the DGA data-collection templates now also reads the policies, models/templates and data-attribute sheets (the attributes sheet and the business catalogue are merged into one card per attribute), with their links to services, procedures and data entities.
- Importing the DGA data-collection templates puts technology and security rows on their NORA card types (Physical Host, Server, Network Device, Storage, Infrastructure Management Tool and Service, Security Hardware, Software and Service) with each column on that type's own field, and now also reads the hypervisor, CPU, memory, storage, location, device type, operating system and code columns; they used to land on the hidden IT Component type.
- The NORA demo data models its organization as Organizational Units and its beneficiary personas as Personas, and the NORA report presets for organization and persona views read those types; presets you have not changed are updated on upgrade.
- The CST-inspired example uses the NORA building blocks for its organization and beneficiary personas: its Organization and Beneficiary Persona cards are now Organizational Units and Personas, "Commission Enterprise" is a single card, and their links use the native NORA relation types (455 cards, 2,742 relations).

### Fixed
- The old NEA Viewpoints Dashboard address, which never finished loading and showed conflicting viewpoint counts, now opens the View Library with DGA's 67 core viewpoints.

## [2.48.2] - 2026-11-12

### Changed
- The CST-inspired example now includes Arabic content for all 456 cards, clearer English descriptions and KPI definitions, and plain-text descriptions in its import bundle.

### Fixed
- In the Arabic interface, editing a card's name, description or alias in the inventory grid now saves what you typed; it had been saving the previous value back.
- A card's page shows its Arabic alias in the Arabic interface, including when the card has no English alias.

## [2.48.1] - 2026-11-12

### Fixed
- In the Arabic interface, editing a card's name in the inventory grid now edits its Arabic name instead of overwriting the English one.
- The inventory's Description and Alias columns now show the Arabic text in the Arabic interface, and edit it there too.
- A card's title editor (the pencil next to its name) now takes the Arabic name and alias alongside the English ones.
- Admin → Metamodel now shows card type names in the interface language on the type list, the metamodel graph and the relation-type pickers, as the type drawer already did.

## [2.48.0] - 2026-11-12

### Added
- Cards can carry Arabic content: an Arabic name and description, edited in the card's Description section, shown when the interface is in Arabic (falling back to English), found by search in either language, and carried through Excel import/export (`name_ar`, `description_ar`, `alias_ar`) and workspace transfer.

## [2.47.4] - 2026-11-12

### Fixed
- The backend starts again after upgrading to 2.47.2 or later; it had stopped at startup with an Alembic "multiple heads" error, so the session-revocation migrations never ran.

## [2.47.3] - 2026-11-12

### Security
- An open live-update connection now stops the moment its session is signed out, the password is changed or reset, the account is deactivated or deleted, or its role or role permissions change, instead of up to five seconds later — including a sign-out that lands while the connection is still opening.
- Two password changes to the same account made at the same moment now both end the account's earlier sessions; before, a session signed in between them could survive the second change.

## [2.47.2] - 2026-11-11

### Security
- Hardened cloud deployment templates with private Azure database access, restricted storage and outbound networks, customer-managed AWS encryption, and database TLS and audit logging. Existing Azure installations must review private-network prerequisites and storage migration before applying.
- Hardened the disposable CI PostgreSQL container and made filesystem security checks run automatically and fail on findings, with scoped, expiring exceptions for intentional behavior and scanner mismatches.
- Added explicit database TLS settings shared by the application and migration CLI, and independent production dependency audits for the backend and MCP server.
- A password reset or change now ends every earlier session of the account, including one signed in during the same second. **Everyone is signed out once by this upgrade**: sessions started before 2.47.1 could not be ended by signing out, so they are no longer accepted.
- An open live-update connection is re-checked while it runs and closes once its session is signed out, the password changes, the account is deactivated or its access expires; losing the audit permission stops audit events on it.

## [2.47.1] - 2026-11-11

### Security
- The diagram editor and viewer only act on messages from their own embedded DrawIO frame, so another site can no longer make a signed-in user's editor save a diagram.
- Password-reset and set-password emails are built only from the application URL set in the email settings, never from the address a request arrived on. **If that URL is not set, these emails are no longer sent** — set it under the admin email settings.
- Resetting, setting or changing a password signs out every other session of that account and cancels any reset link mailed earlier; signing out now ends the session on the server, so a copied session token stops working and cannot be renewed.
- Passwords set from the user administration screen or from a user's own profile must meet the same strength rule as registration (10 characters, one uppercase letter, one digit).
- NEA evidence packs can only be listed, downloaded, generated or deleted by a role allowed to see every card type, since a pack is a snapshot of the whole landscape.
- Text beginning with `=` in an NEA evidence pack is written as plain text, not as a spreadsheet formula.

## [2.47.0] - 2026-11-09

### Added
- A **Strategy Architecture** layer above Business, holding Vision, Mission, Pillar, Objective, KPI, Platform, Initiative and Project, with its own page and summary under **Architecture → Layers**.

### Changed
- The architecture layers are now named Strategy, Business, Beneficiary Experience, Application, Data, Technology and Security **Architecture**, in that order, in the Inventory's type filter and the metamodel.
- Government Service, Beneficiary, Persona, Beneficiary Journey, Phase and Step move to the Beneficiary Experience layer, and Data Vault moves to the Data layer.
- Card types inside each layer follow a set order, from the broadest type to the most detailed. An order you change afterwards is kept.

## [2.46.0] - 2026-11-08

### Changed
- The top menu is regrouped into seven entries: Dashboard, Inventory, Architecture, Reports, Governance, Projects and Todos. Layers, View Library, Diagrams, Business Processes and Reference Models now sit under **Architecture**; ADM, Risk & Compliance (GRC) and the NORA Program sit under **Governance**.
- Each architecture layer is one menu row, with its summary opened from the icon at the end of the row.
- The Reports menu lists Saved Reports first, has a filter box that narrows the list as you type, and gives every report its own icon.
- BPM, PPM and GRC are labelled Business Processes, Projects and Risk & Compliance in the menu.
- The labelled menu bar now shows on screens from 1280 px wide instead of 1536 px; narrower screens keep the side drawer.

### Removed
- Duplicate Reference Models entries: the browse pages stay under Architecture, the management console is now **Manage Reference Models** under Governance, and the coverage report is **Reference Model Coverage** under Reports.

## [2.45.0] - 2026-11-08

### Added
- Merged upstream Turbo EA **v2.186.6 → v2.193.0** into the fork.
- Upstream custom EOL products: define a product endoflife.date does not track, with its release cycles, from a card's End of Life section or Settings → EOL → Custom products, and link cards to it (migrations 164, 165).
- Upstream End of Life on any card type through the type's End of Life section toggle; in the fork it stays on by default for Applications, IT Components and the NORA infrastructure types.
- Upstream spreadsheet export and import for EA principles and architecture decisions; every principle gets a reference number (P-001, …) (migration 163).
- Upstream help text: info icons beside fields, stakeholder roles and lifecycle phases, with a new Admin → Metamodel → Lifecycle phases tab for per-language phase explanations.
- Upstream Cost Report and Capability Map **Attribution** choice (Full or Split equally) for related cards shared by several cards.
- Upstream Inventory **Group by → Parent** tree with a level stepper, and click-to-sort columns in the PPM Gantt task list.

### Fixed
- Upstream fixes: the Cost Report total no longer counts a shared related card more than once, and AI suggestions work again with Anthropic models that refuse a custom temperature.
- Admin → Metamodel: the Resource Types tab shows its content again instead of opening empty while the Regulations tab showed both.

## [2.44.1] - 2026-11-05

### Fixed
- The Inventory grid shows a description or text attribute stored as HTML as readable text instead of raw tags.

### Security
- The archive, delete, restore and link-diagrams dialogs build their bold card or initiative name as React elements instead of injected HTML, and show a name containing markup exactly as typed.

## [2.44.0] - 2026-11-04

### Added
- Merged upstream Turbo EA **v2.180.2 → v2.186.6** into the fork.
- Upstream editable homepage dashboards: administrators can customize the Overview, My Workspace and Admin dashboards, add their own with KPI tiles, ECharts charts and module tiles, and limit each dashboard to chosen roles (migrations 160, 161).
- The Executive dashboard and the original Overview page (now **Classic overview**) stay on the homepage as fixed tabs beside the configurable dashboards.
- Upstream data quality guidance: hovering a card's score lists what would raise it most, clicking it opens the full breakdown, and an optional TurboRPG mode animates score gains; a Data quality leaderboard dashboard widget ranks stakeholders by their cards' data quality.

### Changed
- Upstream charts on the Cost, Data Quality, BPM and PPM reports are drawn with ECharts; colours across the app come from one shared palette.
- Upstream UI SDK 1.33: extensions draw charts through `loadECharts`; the deprecated `loadRecharts` and `useChartTheme` entries are removed.
- Upgraded the bundled DrawIO editor to v32.6.9.

### Fixed
- Upstream fixes: diagram relation groups remember removed and rearranged cards on re-expand, and nested buttons on card section headers are gone.

### Security
- Upstream hardening: extension licence files are stored encrypted at rest (migration 162; rotating `SECRET_KEY` requires re-entering licences), confirmation dialogs escape the names they quote, and the stakeholder-roles list requires a signed-in user.

## [2.43.2] - 2026-10-31

### Fixed
- Show unavailable compliance scores for empty assessments, wrap Risk Register toolbar controls on narrow screens, and use translated metamodel labels in compliance filters.

## [2.43.1] - 2026-10-31

### Fixed
- Render imported card descriptions safely, keep long card titles readable, correct NORA landscape totals and filtering, and distinguish unavailable trend percentages from zero change.

## [2.180.2] - 2026-10-28

### Changed
- Maintenance of extension license handling.

## [2.180.1] - 2026-10-28

### Fixed
- **Manage relation values** on Business Process → Application saves again: hiding a built-in Usage value or adding a value was always refused with "cannot be edited" ([#1327](https://github.com/vincentmakes/turbo-ea/issues/1327)).
- When **Manage relation values** refuses a change to a built-in type or value, the message is now in the user's language and names the value by its label.
- Relation attributes are translated in every language: the Usage values of Business Process → Application (Creates, Reads, Updates, Deletes, Orchestrates), Usage Type, Support Type, the Create / Read / Update / Delete flags and Annual Cost. Existing installations receive them on the next restart.
- Arabic: four relation verbs showed the name of an attribute (“usage type”, “support type”, “usage”) instead of the verb; they now read *uses*, *supports* and *is supported by*.

## [2.180.0] - 2026-10-28

### Added
- Every record an AI tool creates through the MCP server now says so: cards, diagrams, risks, decisions (ADRs), statements of architecture work, comments and process-flow versions carry the channel that made them (**web**, **MCP**, API, extension or system) next to the person who made them. The card header, the inventory (two optional columns and an **Origin** filter), a card's History tab, the diagrams gallery and each module's created-by column show a **via MCP** marker; nothing is shown for records made in the web UI.
- Creating or editing a diagram from an AI tool now has a real dry run: the backend checks the permission, the card links and what the user may read, then rolls everything back and returns the verified preview, including which card links an edit would add or remove.

### Changed
- Every call an AI tool makes through the MCP server, previews included, is now one mutation batch in **Admin → Audit log → Changes**. A preview shows as a *Dry run* batch, so an administrator can see what an agent proposed as well as what it committed. Previously the diagram, BPMN import, comment, ADR signing and lifecycle tools recorded nothing on preview, and three of them recorded nothing on commit either.
- Diagram creation, edits and deletion are now recorded in the Changes audit log — from the web UI as well as from an AI tool. Rolling back a batch deletes a diagram it created, unless the diagram has been published since; a diagram edit is reported as not reversible, because the previous canvas is not kept.

### Fixed
- The MCP `create_diagram` tool's preview no longer skips the backend: card links are verified before anything is committed, instead of being rejected only on commit.

## [2.179.0] - 2026-10-26

### Added
- MCP: `MCP_ALLOWED_HOSTS` lists extra host names the MCP endpoint accepts, for a proxy that forwards a host name other than the public one, such as Azure Front Door in front of an Azure Container Apps route. Without it, those connections fail with *421 Misdirected Request* ([#1323](https://github.com/vincentmakes/turbo-ea/discussions/1323)).

### Fixed
- MCP: with Docker Compose, `MCP_ALLOWED_ORIGINS` and `MCP_OAUTH_ALLOWED_REDIRECT_URIS` set in `.env` now reach the MCP server; they were previously ignored.

## [2.43.0] - 2026-10-27

### Added
- Source-built modular production deployment with independent frontend/backend builds, retained gateway security, and private external or dedicated PostgreSQL support; see `deploy/docker/README.md`.
- **Benefits register** (Governance → Benefits Register): record the cost savings, cost avoidance, revenue, productivity and other outcomes expected from initiatives and architecture decisions, each with its own currency, and track them from planned, through Finance validation, to actuals reported per fiscal year and confirmed by Finance with a Finance reference and evidence. Every change is kept in the benefit's history. New permissions *View*, *Manage*, *Validate* and *Confirm benefits*, held by no default role; amounts also need cost access.
- **Independent Finance confirmation**: an actual can be confirmed, rejected or reversed only by someone who did not create, own, estimate or report the benefit, administrators included.
- **Attribution to initiatives**: each linked initiative is classified as direct, contributing or not attributable, and only Finance allocates amounts, with a rationale, never more than the confirmed value; each benefit is counted once.
- **Non-financial outcomes**: productivity and other outcomes are measured by a KPI card's verified values against its ratified target, or assessed by the business owner and labelled as assessed; they never carry an amount.
- **Executive Benefits page**: planned, reported and Finance-confirmed value for the fiscal year shown apart and per currency, cost savings and revenue (FIN-01), cost avoidance (FIN-02), realisation rate (FIN-04), Finance's attribution, and non-financial outcomes. Return on investment is shown as not available until its cost scope and currency rules are approved.
- **Benefits demo data**: with the demo or NORA demo dataset, the register is seeded once with twelve benefits covering every type, status and Finance step, owned by a demo benefit owner and confirmed by a separate demo Finance officer (neither can sign in).
- **Executive dashboard demo data**: with the demo or NORA demo dataset, the history the Executive pages measure is seeded once — initiative status reports, budgets and costs, strategic objectives with approved KPI cards, ratified targets and verified values, KPI history for the previous quarter, signed decisions and architecture reviews with their history, implementation deadlines and verification, standard exceptions through their lifecycle, a confirmed business calendar, EA review applicability, risks linked to governance records and escalated risks — so every page shows figures.

### Changed
- Faster start-up on every page: the app now loads only the active language's text (Arabic is fetched when chosen) and loads the extension toolkit only when extensions are loaded, cutting the start-up script by about 40%.
- The inventory opens faster: the Excel import and export and the card preview panel load the first time they are used instead of with the page, about halving what the page loads.
- The Overview's business value indicator now shows the Finance-confirmed cost savings and revenue of the period's fiscal year instead of *not available*.
- Rationalization planned savings are labelled an annual run-rate forecast not tied to a fiscal year, and a decision named by a benefit is no longer counted in the forecast.

## [2.42.1] - 2026-10-27

### Fixed
- Upgrading an existing NORA installation now saves the executive metric options (technology standards compliance, decision implementation, open architecture-related risks, EA review coverage) on the KPI card's *Executive Metric* field; before, the upgrade reported them as added without saving them.
- On the Executive Governance page, recording an EA review applicability assessment now updates the EA review coverage and governed-delivery figures straight away, not only after a page reload.

## [2.42.0] - 2026-10-27

### Added
- **EA review applicability**: holders of the new *Assess EA review applicability* permission (no default role) record whether an initiative requires EA governance review, with the criteria applied and a justification. Assessments are kept as a history; an initiative not yet assessed stays undetermined.
- **EA review coverage (GOV-01)** on the Executive Governance page: initiatives requiring review whose approved architecture review exists, with completed, awaiting, exempt and undetermined initiatives and the assessment coverage shown apart, and a drill-down for readers with the architecture review or decisions permission. It can be linked to a KPI card and is recorded in the KPI measurement history.
- **Governed and ungoverned delivery (GOV-09)**: initiative delivery health for governed, ungoverned, exempt and undetermined initiatives, comparing only governed with ungoverned, hiding rates for groups with fewer than five reporting initiatives, and labelled as an association, not causation.

## [2.41.0] - 2026-10-27

### Added
- **Governance records on risks**: a risk can be linked to decision records, architecture reviews and standard exceptions from its detail page by holders of the risk management permission who can see the record; each link and removal is recorded. Only a linked risk counts as architecture-related.
- **Linked risks** on decision record previews and architecture reviews, for readers who may see risks.
- **Open architecture-related risks (RSK-01)** on the Executive Governance page: a current-state count of risks with an explicit governance link, with open, escalated and mitigated figures, an overlapping breakdown by kind of governance record, and a drill-down for readers with the risks permission. It can be linked to a KPI card and is recorded in the KPI measurement history. Verified risk reduction stays Not available.

## [2.40.0] - 2026-10-27

### Added
- **Decision implementation** on signed architecture decisions and approved architecture reviews: an implementation deadline approved with the decision, actions with an accountable owner and due date, completion with a note and evidence (a document or file on a linked card, or a system reference such as a change ticket), and submission for verification.
- **Independent implementation verification**: holders of the new *Verify decision implementation* permission (no default role) verify a submitted implementation with a written attestation, or return it with a note; nobody who owned, completed or submitted the work can verify it.
- **Decision implementation rate (GOV-05)** on the Executive Governance page and the overview: decisions verified by their original approved deadline, with late, awaiting-verification, in-progress and no-plan decisions listed apart, performance against revised deadlines shown separately, and decisions without a deadline and the planning coverage disclosed beside the rate.
- GOV-05 can be linked to a KPI card (*Executive Metric* = Decision implementation) for its target and owner, is recorded daily in the KPI measurement history, and shows the previous period's verified value; nothing is recorded for periods before the capture started.

### Changed
- Revising an approved implementation deadline needs a reason and is recorded in the decision's implementation history; the original approved deadline is kept.
- Decision actions are managed from their decision; the task list shows them but no longer lets them be edited, completed or deleted there.
- Rewording a decision action no longer affects its implementation's submission or verification; changing an action's owner or due date after submission returns the implementation to in progress.

## [2.39.0] - 2026-10-27

### Added
- **Business calendar** in Settings → General: the working week and official holidays for each fiscal year, with a confirmation step, maintained by holders of the new *Maintain the business calendar* permission (no default role). Changes and confirmations are recorded in the security log.
- **Governance turnaround in working days (GOV-07)** on the Executive Governance page, per instrument, for periods whose fiscal years all have a confirmed calendar; otherwise it shows Not available and names the years to confirm.

## [2.38.1] - 2026-10-26

### Changed
- Changing the expiry date of an approved standard exception now needs a reason and is recorded in its history with the previous and new date.

### Fixed
- Creating an architecture decision record failed with a server error; new records now save, including their committee, meeting date and stage.
- Verifying a standard exception's remediation now requires the violation itself to be gone: it is refused while the standards check still finds the card using the standard, and where the check cannot assess the card the submission must cite evidence from the card including at least one file, the cited evidence must be unchanged since submission, and the verifier must attest what was examined and why it shows the violation is resolved. Submitting evidence alone never resolves an exception.
- Exception resolution (GOV-04) is measured against the expiry date in force for the approval that fell due in the period — each approval of an exception keeps its own, and recorded extensions apply from when they were made — and a past period is judged only by what had happened by its end, so later events no longer change it. Each exception is counted once, with approval cycles reported separately.
- A standard exception can be withdrawn at any point before it is rejected, remediated or withdrawn, including after its expiry date and while its remediation awaits verification.

### Security
- Delay reasons on decision records and architecture reviews are visible only to their managers, creator and signatories or reviewer; other viewers see the delay's attribution and timing.
- A standard exception's remediation evidence, notes and withdrawal reason are shown only to the requester and to people who manage or approve exceptions; other viewers see its status history without them. Permanent deletion never rewrites that history, and its reason is kept in the security log only.

## [2.38.0] - 2026-10-26

### Added
- **Governance decision history.** Every status change of an architecture decision record, an architecture review and a technology-standard exception is now recorded with who made it and when, and can be read back for each record by anyone allowed to view it. Recording starts with this version; nothing earlier is reconstructed.
- **Executive Governance page: governance turnaround (GOV-07, elapsed).** Median and slowest calendar days from request to decision, shown separately for decision records, architecture reviews and standard exceptions. A deferral is never treated as a decision, and decisions taken before the history existed are counted as *lifecycle not recorded* instead of being timed. Working-day figures stay *Not available* until the business calendar is configured.
- Standard exceptions show the date of their latest approval or rejection (blank for decisions taken before this version).
- **Standard exception lifecycle.** An approved exception can have remediation submitted with evidence; it becomes *remediated* only after verification by someone other than the requester and the submitter, or is returned with a note. The requester or a standards manager can withdraw a requested or approved exception with a reason. An expired waiver is never treated as resolved.
- **Exception resolution (GOV-04)** on the Governance page: the share of exceptions due in the period whose remediation was verified by expiry, with late remediation, awaiting verification, expired-unresolved, withdrawn and rejected-after-approval outcomes listed separately.
- **Time under governance control (GOV-07)** beside elapsed time: a deferred review or a decision record back in draft can record whether the wait is due to governance, the requester or an external dependency; only requester or external waits with a reason are left out, and records with an unrecorded wait are shown as untimed.
- New permission **Permanently delete a standard exception** (no default role holds it).

### Changed
- Permanently deleting a standard exception now requires the new permission and a reason, is recorded in the security log, and keeps the exception's history; standards managers withdraw exceptions instead.
- A technology standard whose exceptions have been decided can no longer be deleted.
- A submitted but unverified remediation keeps its waiver until expiry in compliance results and reports; remediated and withdrawn exceptions no longer waive.

## [2.37.0] - 2026-10-26

### Added
- **Executive tab: EA Governance page.** A new Governance page shows governance **activity**, **effectiveness** and **impact** as three separate sections that are never mixed. Activity counts decisions signed, architecture reviews decided (by their latest decision date, with deferred reviews kept apart) and standard exceptions by their current state. Effectiveness carries rule-based technology standards compliance (GOV-03) and assessment coverage as two distinct figures, with the non-compliant records behind the gap available to holders of the standards permission. Indicators that depend on a later update show **Not available** with the reason they need, never a zero.
- **GOV-03 on the KPI executive-metric list.** A KPI card can be linked to the new *Technology standards compliance (GOV-03)* metric so its tile shows that card's ratified target and owner. GOV-03 is captured daily into the KPI measurement history (landscape-wide, nothing backfilled).

### Changed
- The Overview governance tile links to the new Governance page.

### Fixed
- Restore missing database timestamp defaults on upgraded viewpoint and reference-model tables without changing existing records.
- Apply explicit permission policies to fork pages while keeping executive reporting opt-in for non-admin roles.
- Preserve scenario references, roadmap scopes, ADM card artefacts and local portal links when transferring a workspace.
- Complete two Arabic governance labels and align locale validation with the fork's English/Arabic policy.

## [2.36.0] - 2026-10-25

### Added
- **KPI measurement history.** KPI cards gain a **Performance and target** section: record a value per fiscal year or quarter with evidence, correct it with a reason (the old value is kept), and have someone else verify it. Verified values of finished periods are frozen and can only be corrected as a new, audited entry. The dashboard's daily trend data moves into the same history unchanged.
- **KPI target ratification.** An authorized target approver can ratify a KPI's target; any later change to the target, its date, the baseline, the unit or the direction makes it unratified again. New permissions `kpis.measure`, `kpis.verify` and `kpis.ratify_targets` (plus the card permission `card.ratify_kpi_target` for a stakeholder role) — no default role holds them.
- **Executive tab: Strategy page.** Strategy achievement shows how many strategic KPIs are on their ratified target among those with a verified value this period, with reporting coverage, per-objective and per-pillar breakdowns, and the delivery of supporting initiatives shown separately. Self-reported objective progress is not used.
- **Executive metric link on KPI cards.** The *Executive Metric* field links a KPI card to an Overview indicator, so the tile shows that card's target, ratification state and owner. One active KPI card per indicator; changing the link needs metamodel administration.

### Changed
- Executive Overview: initiative delivery for a finished period and the previous-period comparison now come from verified period values in the KPI history, instead of always reading *Historical data unavailable*.
- Executive Overview: unavailable indicators explain in plain words what is missing, and escalation and decision panels show counts with the reason when you may not open the records.
- ServiceNow sync and platform migration apply the KPI executive-metric rules: an unknown, already-used or unauthorised link is left out of that record (and reported on it) instead of failing the whole run.
- Executive tab: an unratified target reads **Not ratified** (ratification is by the authorized target approver, not the owner); KPI targets without a date no longer show "by —"; the Strategy and KPI tables stay readable on phones.

## [2.35.0] - 2026-10-25

### Added
- **Executive tab: CEO overview.** The Executive tab now opens on an Overview page with six indicators (strategy achievement, EA governance effectiveness, initiative delivery, services and automation, business value, decisions and escalations). Each tile shows its value, target, previous period, reporting period, data freshness, owner, confidence and a link to the records behind it, and says **Not available** with the reason instead of showing a zero when an indicator's source has not been decided yet.
- **Executive tab: reporting periods.** The overview can be shown for a fiscal year or one of its quarters, measured as of the period's last day; initiative delivery is compared with the previous period from the status reports dated before it.
- **Executive tab: Decisions page.** Executive-escalated risks (open risks rated critical, or high and past their target date), decision records awaiting signatures, architecture reviews pending and standard exceptions requested, with open, mitigated and escalated risks counted separately. Counts are visible to everyone with the Executive tab; the records themselves need each module's own view permission.

### Changed
- The previous Executive tab content moved to a **Details** page next to the new Overview and Decisions pages.

## [2.34.0] - 2026-10-24

### Added
- **Executive tab: reporting period.** Budget and actual are now shown for one fiscal year at a time, chosen with a period selector; years are never added together, and cost lines with no date are counted separately instead of being summed.
- **Executive tab: reporting coverage.** How many in-flight initiatives have a current status report is shown as its own figure, beside initiative health.
- **Initiative report staleness setting** (Admin → Settings). Reports older than the number of days set there count as not reported on the Executive tab. There is no default; while it is empty, every report counts.

### Changed
- **Executive tab: initiative health has four states** — On track, At risk, Off track and Unknown / not reported. An initiative without a status report is never counted as healthy or as at risk, and completed or on-hold initiatives are shown separately. The headline is the share on track among the initiatives that reported.
- **Executive tab: planned savings are counted once per application.** Assessments that agree count once; applications with conflicting estimates are left out of the total and listed for reconciliation. Planned savings are labelled Forecast, and realised savings are shown separately as not available.
- Executive tab money is shown in the currency it was recorded in, with the locale's own symbol placement; nothing is converted.
- Executive tab terminology: **Data completeness** replaces "data quality" (also on the Overview and Admin tabs), the approval share became **Repository review status** (it is not architecture compliance), end-of-life reads **Past planned end-of-life**, and process diagrams are shown as **process documentation coverage** rather than as a headline figure. Repository metrics moved into a collapsed specialist section.
- Every Executive headline figure now explains itself, says where it comes from (recorded, self-reported, forecast, restricted or not available) and links to the page behind it.

### Security
- The list of applications with conflicting savings estimates names applications and assessments, so it requires `rationalization.view` in addition to `costs.view`; without it only the number of conflicts is shown.

## [2.33.0] - 2026-10-24

### Added
- Merged upstream Turbo EA **v2.165.0 → v2.178.0** into the fork.
- Upstream PPM improvements: the portfolio shows the Initiative hierarchy and subtype sub-groups, a parent initiative's costs and dates are derived from the initiatives beneath it, and budget and cost tables are grouped by fiscal year with subtotals; planned budget lines take an optional description (migration 155).
- Upstream metamodel editor improvements: admins can create card type categories and move any type between them (migration 156), permanently delete a custom card type, rename subtypes, reorder options and author field help text.
- Upstream report and portal improvements: Flexible Portfolio filters, sorting and sub-card picks on the Lifecycle report, Portfolio-style filters for card-list portals, relation attributes in mass edit, and inventory search kept on Back.

### Fixed
- Upstream fixes: import references with an unescaped slash, MCP dry runs above 20 rows and Copilot Studio connections across restarts, and OpenAI GPT-6 support.

### Security
- Upstream dependency patches for nginx, DOMPurify, Vitest, Vite and certifi.

## [2.32.0] - 2026-10-22

### Added
- **Executive dashboard** — a new Executive tab on the Dashboard with headline figures, portfolio health, delivery (initiative health, budget vs actual), process automation and maturity, open risks, and application-rationalization decisions with planned savings clearly marked as estimates. Shown to roles holding the new `reports.executive_dashboard` permission; aggregates only, and cost figures still require `costs.view`.

### Fixed
- The backend no longer fails to start on Windows when seeding demo card logos.
- Scenarios can record relation changes again (they were rejected as too long to save; migration 1162).

### Security
- Reports, dashboards and governance records (ARB reviews, standard exceptions, rationalization decisions, ADM artefacts, roadmaps, scenarios, NORA segments, reference-model mappings, improvement opportunities, EA requirements) no longer reveal cards of types a role may not view, and hidden card types are left out of dashboard totals.
- Cost figures on the strategy map, Gantt chart, rationalization, scenarios and PPM (portfolio totals, budget and cost lines) now require the Costs permission or a stakeholder role on the initiative, and show as "Restricted" rather than zero.
- Merging a scenario no longer changes cards the person merging cannot see or edit; those changes stay pending and the scenario stays open for someone who can.

## [2.31.0] - 2026-10-17

### Added
- Merged upstream Turbo EA **v2.158.1 → v2.165.0** into the fork.
- **Security & admin audit log** (from upstream) — sign-ins, failed attempts, lockouts, administrative actions and data exports are recorded and browsable under Admin → Settings → Audit log (migration 154).
- Upstream report and survey improvements: colour and filter reports by yes/no and multi-select fields, a Yes / No pill for boolean fields, lifecycle and stakeholder fields in surveys, and hierarchy children grouped by subtype.

### Fixed
- Upstream fixes: diagrams and other card references relink on workspace import, catalogue name collisions, extension jobs that never fired, and hardened sign-in and public-access paths.

## [2.30.0] - 2026-10-09

### Added
- Merged upstream Turbo EA **v2.157.0 → v2.158.1** into the fork.
- **Card alias on diagrams** — "Show on card" can show each card's alias on DrawIO card shapes and Layered Dependency View nodes.

### Fixed
- Upstream's mutation-testing sweep: card detail, reports, PPM, GRC, EA Delivery, Todos, TurboLens, admin pages and portals now show load/save errors instead of empty states or endless spinners, and guard against double submits and stale out-of-order responses.
- Saved Matrix, Lifecycle, Cost and Capability Map reports reopen with their filters; a cost stored as text no longer breaks the cost reports.
- Descriptions typed when creating a card on a diagram are kept on sync.
- Portals send visitors only the data the portal shows.

### Security
- A very long number-like value in a cost or number field can no longer stall the server.

## [2.29.0] - 2026-10-03

### Added
- Merged upstream Turbo EA **v2.72.0 → v2.157.0** into the fork.
- **Card logos** — per-card logo images (Application and IT Component by default) with bundled brand-icon packs.
- **Per-user read scope on reports** — every report, the dashboard and the dependency graph only show cards the reader may see; routes are gated by one central permission table.
- **Web portal views** — portfolio (PPM) and process-navigator portals alongside the card catalogue; NORA hub portals keep working.
- **BPMN upgrades** — message flows, event definitions, call activities linked to the Business Process they invoke.
- **Dependency report time travel** — lifecycle slider with transition marks, retiring/arriving badges and connection changes.
- **LeanIX export** — download the workspace back in LeanIX's own format from the Migration admin.
- **Fiscal-year cost reporting**, collapsible report filter sections, and an EOL "not covered" bucket.

### Changed
- Notification types come from one backend registry; the fork's approval-step notification is registered there.
- Successor relation types read "succeeds / is succeeded by"; Danish metamodel labels corrected (migrations 147, 152).
- The NORA six-layer order is applied to the new shared layer-order helpers (Layered Dependency View, inventory type filter).
- The PPM portfolio board is a shared view; the fork's "Transition only" filter is preserved on it.

## [2.28.0] - 2026-08-21

### Added
- Merged upstream Turbo EA **v2.51.0 → v2.72.0** into the fork.
- **Inventory group-by** with collapsible, sticky group headers, plus report-to-inventory deep links.
- **Cell context menu** on the inventory grid (Show matching / Filter out / Copy value) and a card preview panel.
- **Drag-fill handle** and shared column-reorder machinery for AG Grid.
- **Orphaned / Stale filters** in the inventory sidebar, mirroring the Data Quality report tiles, evaluated server-side.
- **Data Quality drill-down** — card panel behind every metric tile; quality bands replace the old minimum-score threshold.
- **Update check and release notes** — in-app upgrade announcement and what's-new dialog sourced from the bundled changelog.
- **Settings → Integrations** tab consolidating ServiceNow and extension integrations.
- **Extension store**: trials, update detection, downgrade confirmation, category filter pills, admin notifications for new/updated extensions.
- **Extension SDK 1.5** — inventory data bridge, cron jobs, and card events.

### Changed
- Card create/update logic extracted into `card_write_service`; the fork's architecture-state, change-type, successor and stage-gate rules were ported into it.
- Upgraded bundled DrawIO v26.0.9 → v31.1.8, AG Grid 32.3 → 35.3 (Theming API), bpmn-js 18.12 → 18.25.
- Capability Map can be scoped to selected capabilities; stakeholders now score once toward data quality rather than once per role.

### Fixed
- Card subtype labels render instead of internal keys.
- Multi-select fields use real editors in mass edit and grid edit, and mandatory fields are enforced on edit.
- Over-indented Data Quality completeness chart.

## [2.27.0] - 2026-08-13

### Added
- Merged upstream Turbo EA **v2.37.0 → v2.51.0** into the fork.
- **Diagram publishing and sharing** — diagrams can be published to a public link, with a stale-inventory check and sync badge when the underlying cards have changed since the diagram was last synced.
- **Process flow withdrawal** — a published BPMN flow can now be withdrawn with a reason, and the approval gate no longer lets an unapproved flow slip through.
- **Relation add flow** — batch add of several relations at once, alphabetical sorting, and search ranking in the picker.
- **Unified search ranking** across every search box, answering from the first letter typed.
- **BPMN element colouring** in the process flow editor.
- **Relation translation dialog** in the metamodel admin, so relation verbs are translated without drifting from the label column.
- **Extension SDK 1.2 → 1.4** — todos bridge, users bridge, event hooks, encrypted extension secrets, batch settings, external refs on system todos, auto-renew status and subscription management on the Extensions page.

### Fixed
- Duplicate-name warnings now link straight to the existing card.
- Demo data no longer returns after being removed; duplicate relations are de-duplicated; diagram data loss on save is fixed.
- Backend no longer holds DB connections across slow work, the event stream no longer holds a connection per open browser tab, and settings reads no longer fetch the branding blobs.
- Stakeholder role keys accept manual entry again, and unused roles can be deleted.

### Security
- Removed the vulnerable `image-size` package from the frontend dependency tree via a local stub.
- Backend and MCP dependencies bounded to tested major versions.

## [2.25.0] - 2026-07-22

### Added
- **Exact NORA Content Meta Model.** The National Enterprise Architecture "EA Content Meta Model" (National EA Framework, Dec 2024) is now realised faithfully: every one of the **45 building blocks** across the 7 architecture domains is its own independent card type — the technology layer is split out of the generic *IT Component* into dedicated **Server, Physical Host, Network Device, Storage, Containerization Engine, Infrastructure Service, Infrastructure Management Tool, Peripheral Device, License** types (plus Data Center and Network Circuit); **Organizational Unit** and **Service Provider** are split from the generic Organization/Provider; **Vision, Mission, Project, KPI, Processes Group, Role, Activity, Product, Application Module, Application Function, Phase, Step, Security Hardware** and **Security Software** all become first-class types. Each carries the document's attributes with full translations in all 9 non-English locales (including Arabic).
- **120 NORA cross-domain relations** wire the building blocks together following the document's §5.3.x.3 connection tables (hosts / manages / owned-by / provided-by / measured-by / …), respecting the one-relation-type-per-pair rule.
- **Sample NORA cards** in the `SEED_NORA` demo dataset exercising the new building-block types and their relations.

### Changed
- **Activating the NORA framework profile now shows only the exact NORA model.** When the NORA profile is active, the inventory and create-card pickers hide every non-NORA card type (the generic tool types they supersede plus fork extensions with no NORA-doc equivalent). This is non-destructive and fully reversible — switching back to the TOGAF profile restores them, and any individual type can be un-hidden from the metamodel admin.
- **Technology-layer features now recognise the NORA tech types.** End-of-Life tracking, the compliance scanner, the technology-landscape report, cost reporting, TurboLens, maturity indicators, and the data-flow view all work on the split NORA technology types as well as the classic IT Component, under either profile.

### Fixed
- The top navigation bar no longer pushes the Create / notifications / user-menu controls off-screen when many nav items are present: the nav row now shrinks and scrolls, and its labels collapse to icons below 1280px, keeping the controls always reachable.

## [2.23.1] - 2026-07-17

### Security
- **Frontend build toolchain upgraded from End-of-Life Node.js 20 to Node.js 24 LTS.** The `frontend-build` Docker stage now uses `node:24-alpine` and the frontend CI jobs run on Node 24. Node.js 20 reached End of Life on April 30, 2026; Node 24 is the Active LTS line, supported until April 2028. Node is build-time only — the shipped frontend image (nginx + static assets) is unchanged. (#853)

## [2.23.0] - 2026-07-17

### Added
- **Card type colors are now fully customizable — including the built-in types** (discussion #740). The metamodel admin's color picker is no longer locked for built-in types, so you can align Turbo EA with TOGAF/ArchiMate visual conventions (business elements in yellow/orange, applications in blue, …). A **reset to default color** button appears whenever a built-in type's color differs from the standard palette, and the picker warns (without blocking) when a chosen color would be nearly invisible against light or dark backgrounds. The API now validates type colors as `#rrggbb` hex values.
- **The type color picker shows a live preview in both themes.** Beside the palette, sample renderings of the type name, chip, card icon, subtype, card ID pill, and a dependency-view node update as you pick — once on a light background and once on a dark one — so you can see exactly how a color will look before saving.
- **Text on colored chips and diagram shapes now picks black or white automatically for readability.** Card-type, tag, select-option, and related-card chips across the inventory, card detail, reports, and filter sidebars — as well as newly inserted DrawIO card shapes — compute their text color from the background instead of always using white, so pale custom colors stay legible in both light and dark mode. Dark mode no longer washes out pale type colors in the dependency views.

### Fixed
- The Compliance filter sidebar, Capability Map, and Process Map now use the metamodel colors for Application, IT Component, Data Object, and Business Capability instead of hardcoded defaults, so admin color customizations show up consistently.
- **The notification bell now inherits the custom navigation bar text color** (#852). With a light custom navbar the bell was hardcoded white and nearly invisible; it now follows the configured text color like every other top-bar icon, while the red unread badge keeps its status color.

## [2.22.4] - 2026-07-17

### Fixed
- **PPM status reports now label each health indicator.** In an Initiative's Status Reports tab, the three colored dots (Schedule, Cost, Scope) now show their dimension name next to each dot, with the RAG status (On Track / At Risk / Off Track) in the tooltip. Previously the indicators relied on color and position alone, which was ambiguous and inaccessible to users with color-vision deficiencies. (#849)

## [2.22.3] - 2026-07-17

### Fixed
- **Email sending now works with SMTP servers that require implicit TLS/SSL on port 465.** Previously the SMTP backends always opened a plain connection (upgraded via STARTTLS), which servers expecting an immediate TLS handshake dropped before authentication ("Connection unexpectedly closed"). Port 465 now connects with implicit TLS automatically — for both the password and OAuth2 SMTP methods; port 587 with STARTTLS is unchanged.

## [2.22.2] - 2026-07-17

### Fixed
- **The Matrix report no longer misaligns rows that have children.** When a card type with a parent/child hierarchy is used for the matrix rows and **Sort Rows** is set to **Hierarchy**, the data cells of the nested child rows now line up correctly under their column headers instead of drifting out of the grid.

## [2.22.1] - 2026-07-17

### Fixed
- **Exporting a dependency diagram (Layered Dependency View) to PNG or SVG no longer shows `expand_less` / `expand_more` as raw text.** The small up/down hierarchy hint chevrons (shown when a card has a hidden parent or hidden children) now render as real chevrons in the exported image instead of leaking through as their icon names.

## [2.22.0] - 2026-07-16

### Fixed
- **Editing several card sections at once no longer loses your work.** When you had the edit pencil open on more than one section of a card and typed into each, saving one section used to silently clear the unsaved text in the others. Each section now keeps its in-progress edits until you save or cancel it. (#843)

### Added
- **Turbo EA now warns you before leaving a card with unsaved edits.** If you try to reload, close the tab, click to another page, or use the browser Back button while a card section (or the card title) is still being edited, you'll be asked to confirm so you don't accidentally lose your changes.

## [2.21.0] - 2026-07-16

### Added
- **Web portals can now be protected with single sign-on.** Each portal now has an access mode: **Anyone with the link** (the previous behaviour) or **Sign in with SSO**. In SSO mode, visitors must authenticate with your organization's identity provider before they can see any portal data — but they are never provisioned as Turbo EA users, so there is no account to manage, no role to assign, and no license consumed. Sign-in is transparent: a visitor already signed in with your identity provider lands on the portal with no prompt, and the flow reuses your existing SSO login configuration, so **no identity-provider changes are needed**. You can optionally restrict an SSO-gated portal to specific email domains. Configure it per portal in Admin → Settings → Web Portals.

### Security
- **Published web portals are no longer unavoidably world-readable.** SSO-gated portals return no card data until the visitor completes sign-in; the visitor session is a short-lived, per-portal, account-less cookie, and unpublishing a portal instantly revokes access in every mode.

## [2.20.0] - 2026-07-15

### Changed
- **The GRC page now remembers your last active tab.** When you reopen GRC, it reopens on the tab you last used — including the Governance sub-tab, so leaving on Governance → Decisions brings you back to Decisions. An explicit link with a tab in its address still takes priority.

## [2.19.0] - 2026-07-15

### Added
- **Extension store listings can now show a Details view.** A store card with extra metadata gains a **Details** button that opens a dialog with a longer description, a screenshot gallery, and source/licence credits. Listings without this metadata are unchanged.

## [2.18.0] - 2026-07-15

### Added
- **Cards can now have a human-readable ID (e.g. `APP-00001`).** Toggle it on per card type — in Admin → Metamodel → the type editor — to give its cards a stable, human-readable ID. The number is always system-generated (configurable start + zero-padding); you only set the prefix (a suggested prefix is pre-filled from the type name and editable). IDs are globally unique, read-only, and never reused or changed once assigned; once a type has any ID, its format (prefix/start/min-digits) is locked so existing IDs can never drift. They appear as a copy-to-clipboard pill (tinted in the card type's color) beside the card's type on the detail page, as an optional sortable/filterable column in the inventory grid, in Excel exports, and are available in calculated-field formulas via `data.reference`. A dedicated **Generate IDs** button assigns IDs to existing cards on demand (the type Save button never backfills). (#811)

## [2.17.1] - 2026-07-15

### Changed
- **Fiscal Year Start setting moved directly below Date Format** in Admin → Settings, grouping the two date-related preferences together.

## [2.17.0] - 2026-07-15

### Added
- **Extensions can now be published as free.** A free extension installs and runs with no license — no purchase, no license file to paste. Free extensions are marked with a **Free** badge in Admin → Extensions and its Store tab, and the Buy/Renew actions are hidden for them. Signature verification is unchanged: a free extension is still vendor-signed. (Paid extensions continue to require a license exactly as before.)

## [2.16.0] - 2026-07-14

### Added
- **Related cards can now be grouped by subtype in the Relations panel.** On a card's detail page, a relation section with many related cards (e.g. an Application used by 20+ Organizations) automatically groups them into collapsible subtype buckets — Business Unit, Region, Team, … — each with a count badge, so long lists become scannable at a glance. Cards without a subtype fall into a trailing "No subtype" bucket that surfaces data-quality gaps. A per-section toggle switches between the grouped and flat views. (#792)

## [2.15.0] - 2026-07-14

### Added
- **Hierarchy Level is now a built-in attribute on every hierarchical card type.** Any card type with parent-child hierarchy enabled (built-in or admin-created) now carries a readonly `Hierarchy Level` number (1 = root), so you can filter, sort, and report by depth directly in the inventory — not just for Business Capabilities. Existing cards are backfilled automatically on upgrade. (#810)
- **Calculated fields can reference the parent card and hierarchy level.** Formulas now expose `parent` (the parent card object, or `None` for a root) and `hierarchy_level` (depth in the tree, 1 = root), alongside the existing `children` / `children_count`. Re-parenting a card recomputes these for its whole subtree. (#812)

### Added
- **Extension ADR grid columns accept width hints.** An `adrGridColumns` contribution may set optional `width` / `minWidth` (px) so a wider header/value isn't clipped; both default to the previous 150 / 120.

### Fixed
- **No empty card is left behind by a self-hiding ADR extension panel.** An `adrPanels` contribution that renders nothing (e.g. a phase-gated panel that hides once the ADR is signed) no longer leaves an empty bordered card — the wrapper collapses when its panel is empty, on both the ADR editor and preview.

### Changed
- **The `adr.header` extension slot renders in the ADR action-button row** (alongside Duplicate / New revision) instead of the title row, so a contributed button sits in line with the built-in actions.

## [2.13.0] - 2026-07-14

### Added
- **Two new generic UI extension slots on Architecture Decision Records.** `adr.header` (in the ADR title/actions row) and `adr.signature.footer` (below the signatories block) let an extension attach header-level affordances and post-decision, below-signature content to ADRs — on both the editor and the read-only preview — without core adding a bespoke extension point. Both are wired through the existing `<ExtensionSlot>` registry and pass `{adrId, status, signed, attributes}` context (the footer also `readOnly`). No behaviour change when no extension contributes.

## [2.12.0] - 2026-07-13

### Added
- **UI extension SDK 1.13 — saved-report localStorage persistence for extension reports.** The `useSavedReport` SDK hook now re-exports the core hook's `consumeConfig` / `persistConfig` / `resetAll` layer, so an extension report page keeps its filters and selection across a browser refresh exactly like a core report (URL saved report > localStorage > defaults).

## [2.11.0] - 2026-07-13

### Added
- **Matrix Report: hide unrelated cards.** A new toggle removes rows and columns for cards that have no relationships, keeping only the cards that participate in at least one relationship — useful for trimming large, sparse matrices down to what matters. The full view showing every card remains the default, and the setting is saved with the report configuration.

### Fixed
- **Matrix Report: translucent frozen first column.** The sticky row-header column (and other frozen header/total cells) were semi-transparent, so the grid showed through them while scrolling. Their backgrounds are now opaque in both light and dark themes.
- **Matrix Report: sort dropdowns showed raw keys.** The "Sort Rows" / "Sort Columns" options displayed their translation keys (e.g. `matrix.sortAlpha`) instead of the labels (A → Z, By count, Hierarchy) due to a key mismatch. They now show the translated labels in every locale.

## [2.8.1] - 2026-07-13

### Fixed
- Removed AG Grid v32 row-selection deprecation warnings from the Users admin and Decisions grids by migrating them to the object-form `rowSelection` API (no change to selection behaviour).

## [2.10.0] - 2026-07-13

### Added
- **UI extension SDK 1.12 — generic slots.** Extensions can attach UI to core-exposed locations through a single generic `slots` contribution rendered by `<ExtensionSlot>`, instead of core adding a bespoke named extension point per location. Component slots render an extension component (isolated by an error boundary, with optional permission/card-type gating); data slots contribute plain data core renders itself. Two locations ship enabled: a card-detail header slot and a risk-detail panel slot. Existing extensions that use named extension points are unaffected and need no rebuild.

## [2.9.0] - 2026-07-13

### Added
- **UI extension SDK 1.11 — `useThumbnailCapture`.** Extension report pages can capture the same PNG preview core reports save with, so their saved-report cards show a thumbnail instead of a generic icon (the capture library loads lazily on first use).

### Fixed
- Saved reports from extensions are now clickable on the Dashboard's Workspace tab and show their extension's icon — previously only the Saved Reports gallery knew how to open them.

## [2.8.0] - 2026-07-13

### Added
- **BPM Process Navigator: view a process flow inline.** The "has process flow" icon on process cards is now a button — click it (or focus it and press Enter) to open the published BPMN diagram full-screen without leaving the navigator. The dialog also links straight to the full flow editor. The icon stays a passive indicator for processes that only have extracted steps but no published flow.
- **Standalone todos.** `POST /todos` creates a todo without a card — assignable to any user, with an optional in-app deep link (relative paths only) so integrations and extensions can point a todo at an ADR, a risk, or one of their own pages. Card todos accept the same `link` field. The assignee is notified as usual.

## [2.7.0] - 2026-07-13

### Added
- **Backend extension SDK 1.1 — route dependencies.** Extension API routes can now authenticate the current user, enforce app-level permissions (including their own `ext.*` keys), and open database sessions through the SDK — the missing pieces for extensions that store and approve their own records server-side.

## [2.6.0] - 2026-07-13

### Added
- **Decisions grid: column chooser.** The filter sidebar on GRC → Governance → Decisions now has a Columns tab (like the Inventory grid) to choose which grid columns are visible — including extension-contributed columns. Reference and Title are always shown; the selection is remembered per browser.
- **Decisions grid: per-column filters.** Every column offers a header filter — text filters on text columns, date filters on Created / Last Modified / Signed — each with its own Reset button, and a "Clear column filters" toolbar button appears whenever any column filter is active (same behaviour as the Inventory grid). Active filters, column order, width, and sorting are remembered per browser.
- **Decisions grid: Status column.** Decision status is now a regular, filterable grid column (coloured chip) in addition to the status dot on the Reference column.

### Fixed
- "Signed by" pills in the decisions grid are no longer cut off at the cell edge — they now wrap onto extra lines, like the Linked Cards column.
- Demo ADR and SoAW signatories now carry distinct per-persona ids instead of a shared placeholder, so the decisions grid's Signed By filter lists each demo signatory separately (and the signer chips no longer share React keys). Demo ADRs also credit the admin user as creator when one exists at seed time, matching the SoAW behaviour.

## [2.5.0] - 2026-07-13

### Added
- **UI extension SDK 1.10 — ADR grid columns.** Extensions can contribute plain-data columns (`adrGridColumns`: label, display text, optional sort value) to the shared decisions grid on EA Delivery and GRC → Governance. Core renders them as native grid columns — same styling, sorting, and quick-filter search as the built-in ones — and a faulty extension column degrades to empty cells instead of breaking the grid.

## [2.4.1] - 2026-07-12

### Added
- **UI extension SDK 1.9 — `useChartTheme`.** Extensions get the exact theme-aware chart styling (grid, axis ticks, tooltip) core reports use, in light and dark mode, from one hook — so extension charts match core's look without reimplementing it.

### Changed
- Installing or updating an extension that carries only UI, content, or metamodel contributions no longer requires a backend restart — it is live immediately, and users see new extension pages and panels on their next page load. Only extensions with backend code still show the restart banner.

## [2.4.0] - 2026-07-12

### Added
- **Admin → Settings: navigation bar colors.** Administrators can now style the top navigation bar for the whole instance — pick one of seven curated presets or set fully custom background and text colors with a live preview and an automatic low-contrast warning. The chosen style applies to every user, on desktop and mobile (including the mobile drawer menu).

## [2.3.1] - 2026-07-12

### Security
- User invitation email failures (create user and resend invitation) no longer include the raw exception text in the API response — details that could reveal SMTP hostnames or connection internals now go only to the server logs, and the response carries a generic message pointing admins there.

## [2.3.0] - 2026-07-12

### Added
- **UI extension SDK 1.8 — dashboard-building kit.** Extensions can now reuse core's currency formatting (`useCurrency`), KPI tiles (`MetricCard`), chart legends (`ReportLegend`), a new shared multi-user picker (`UserMultiSelect`, also available to core features), and load core's charting library on demand (`loadRecharts`) instead of bundling their own — so extension dashboards look and behave exactly like core reports.

## [2.2.0] - 2026-07-10

### Added
- **Admin → Extensions: remove a license, and a smoother file install.** The Installed tab now has a **Remove license** action (soft-disables licensed extensions until a license is re-applied — no data is deleted). Installing an unlicensed extension from a file no longer dead-ends with an error pointing at the Installed tab: the license dialog opens inline and the install continues automatically once the license is applied.
- **Instance-bound extension licensing.** Every installation now mints a unique instance ID (`TEA-XXXX-XXXX-XXXX`, shown on Admin → Extensions with a copy button) that identifies it for licensing: purchases carry it automatically from the in-app Store (and the storefront checkout asks for it), so every extension bought for the instance — by any administrator, under any email — lands in one combined license. Licenses are bound to the ID: one issued for a different instance is refused with a clear message, and a restored/copied database explains itself with a banner instead of silently mis-licensing. The ID identifies only — it is never a credential — and it travels with workspace transfer so host migrations keep licenses working.
- **Admin → Extensions** gains a page title and icon, an intro covering both install models (one-click Store and offline file upload), and a note that extensions are built and signed by Turbo EA (not self-built or third-party) with a link to consulting for a tailored build. Documented in the admin guide across all languages.
- **Extensions can extend Architecture Decision Records.** Two new UI extension points (UI SDK 1.3) let a licensed extension render its own panel on the ADR editor and preview pages, and contribute extra sections to the ADR DOCX export so that data appears in the exported document. ADRs now also carry an `ext.*` attributes bag that extensions write to; it is frozen automatically once the decision is signed and carried into revisions and duplicates, so figures approved by the signatories stay accurate.

### Security
- Installed extensions are now verified byte-for-byte at every startup, not just by their manifest signature: each file is re-hashed against the signed manifest and backend code is re-derived from the verified wheels, so tampering with extension code on the data volume is detected and quarantined instead of loaded.
- The extension license-signing key can no longer be used to sign installable bundles — signing keys are now bound to their artifact type, so a compromised license key cannot forge extension code.
- Automatic license renewal now sends its credential in the request body rather than the URL (keeping it out of server logs), and an uninitialised instance identity no longer fails open when checking whether a license is bound to this instance.

### Fixed
- Removing an extension-contributed field from a card type in the metamodel editor no longer deletes the stored values on existing cards — the data is preserved so re-enabling the extension restores it, matching the disable/uninstall behaviour.
- A failure part-way through installing a content-pack extension can no longer leave card types or cards behind with no governing extension row; the extension is registered before its content is applied.
- Logging out now clears loaded extensions and their capability grants, so a second user signing in on the same browser tab no longer briefly sees the previous user's extension pages and controls.
- Newly installing, enabling, or licensing an extension now reflects its capability grants immediately instead of requiring a page reload.
- Uploading an extension bundle enforces a size limit and rejects bundles with duplicate internal entries.

## [2.1.0] - 2026-07-09

### Added
- **Surveys render extension field types and field help.** When a survey includes a field that uses an extension-contributed custom field type (e.g. a rating widget) or carries collapsible help text, the respondent now sees the same control and guidance as on the card detail instead of a plain text box. The custom type and its config/help are read from the live metamodel, and a field degrades gracefully to a text input when the extension is absent.
- **Extensions can ship ready-made draft surveys.** A content pack may include a `Surveys` sheet; each survey lands as a **draft** with its maintain fields pre-selected, so an admin can review the target and send it — an install can never send a survey or email subscribers on its own. The survey builder now flags a selected field whose custom (`ext.*`) type comes from an extension that isn't currently installed and active.
- **Extensions can add "New from template" survey shortcuts.** A UI plugin may contribute survey templates (UI SDK 1.2) that appear as a **New from template** menu on the Surveys admin page; picking one mints a fresh prefilled **draft** survey and opens it in the builder for the admin to review and send.

### Changed
- The in-product Extension Store now points at the production catalogue at `store.turbo-ea.org`.

## [2.0.0] - 2026-07-09

Turbo EA 2.0 introduces the **Extension Store** — install vendor-signed extensions to add capabilities without changing the core. A full announcement will follow in the GitHub Discussions.

### Added
- **Extension Store (Admin → Extensions).** Browse, install, license, and renew vendor-signed extensions — content packs, backend plugins, and UI plugins — delivered as signed files that also work fully offline/air-gapped. Includes an in-product store with one-click install and automatic license renewal for connected instances, plus a `teax` CLI for building and signing bundles.
- **Extensions can extend the metamodel and UI.** Licensed extensions can add custom field types, collapsible field help text, their own field sections on existing card types (merged additively — admin customisations are never overwritten, and disabling brings the fields down without losing any values), card-detail tabs, admin panels, and their own pages (optionally under the Reports menu) — with signature + license enforcement, a 30-day grace window, and no data ever deleted on lapse.

### Changed
- The backend now mounts a persistent `backend_data` volume at `/app/data` so installed extensions survive upgrades. Existing Docker installs pick this up from the updated `docker-compose.yml`.

## [1.69.5] - 2026-07-12

### Fixed
- **Statements of Architecture Work can now be created through the API/MCP** (#802). The MCP `create_soaw` tool sent a `title` field where the backend requires `name`, and sections as a list where the backend stores a keyed record — every call failed with an unexplained 422. The tool now translates its input onto the real backend payload (each `{heading, body}` entry becomes a custom section rendered alongside the TOGAF template), validates the status up-front against the real workflow states, and its dry-run preview shows the exact payload a commit would send.
- **MCP diagram updates no longer write when previewing.** `update_diagram` forwarded a `dry_run` flag the backend ignored, so the default preview call silently overwrote the diagram. The preview is now a read-only fetch plus change summary; only an explicit `dry_run=false` commit persists.
- **Card comments posted through MCP now work.** `add_card_comment` sent the comment under a field name the backend rejected, failing every call with a 422.
- **Stakeholder assignment through MCP now works.** `assign_stakeholders` passed user and role as URL parameters instead of the JSON body the backend requires, failing every call with a 422; malformed operations are now also rejected in the dry-run preview.
- **Risks created through MCP no longer silently lose their scoring.** `create_risks` documented numeric probability/impact and status fields the backend does not recognise — the values were dropped without error and every risk landed as medium/medium. The tool now maps aliases onto the real fields, validates the 4-point string scales and categories, rejects unknown fields loudly, and links cards in the same request.
- **MCP lifecycle transitions no longer wipe existing phase dates.** `transition_card_lifecycle` replaced the card's whole lifecycle record with a marker nothing reads; it now merges the target phase's date into the existing record (and `plan` is accepted as a phase target).
- **Archive reason is now recorded.** The `reason` passed to the MCP `archive_cards` tool (and `POST /cards/bulk-archive`) used to be accepted and dropped; it now lands on each `card.archived` audit event. Invalid `child_strategy` values are rejected in the preview instead of failing only on commit.
- **ADR signing comments are now stored.** The optional comment on the MCP `sign_adr` tool was posted to an endpoint that ignored it; `POST /adr/{id}/sign` now records it on the signer's signatory entry.
- **MCP tool errors now name the failing field.** Backend validation errors (422s and other 4xx responses) surface their detail through the MCP server instead of a bare status line, so payload problems are diagnosable from the calling agent.
- **Unknown fields on SoAW create/update are rejected** with a validation error instead of being silently ignored — same hardening the ADR endpoints received in 1.69.4.

## [1.69.4] - 2026-07-12

### Fixed
- **ADRs created or updated through the API/MCP now persist their section bodies and card links** (#800). The MCP `create_adr` / `update_adr` tools sent `sections` and `linked_card_ids` in a shape the backend did not recognise, and the unknown fields were silently ignored — only title and status ever persisted. The tools now map section headings (Context, Decision, Consequences, Alternatives Considered) onto the stored ADR fields, reject unknown headings with a clear error instead of dropping them, and the `POST`/`PATCH /adr` endpoints accept a `linked_card_ids` list directly (replace-set semantics on update). Dry-run previews now show the exact payload a commit would send, and unknown request fields are rejected with a validation error instead of being discarded.

## [1.69.3] - 2026-07-10

### Fixed
- **Self-registration and SSO onboarding now honour the admin-configured default role.** New accounts created via self-registration were always assigned the built-in **Member** role, ignoring whichever role an admin had marked as the workspace default; new SSO users were likewise hardcoded to **Viewer**. Both paths now assign the configured default role (falling back to Member only when none is set). The first user still bootstraps as Admin, and explicit SSO invitations still take precedence.

## [1.69.2] - 2026-07-09

### Fixed
- **Edge nginx no longer 502s under Podman.** Since 1.41.4 the reverse proxy resolved backend/frontend service names at request time through a hard-coded `resolver 127.0.0.11`, which is Docker's embedded DNS address. Podman (netavark/aardvark-dns) does not answer there, so every proxied request failed with `502 Bad Gateway` and `resolver: 127.0.0.11:53` connection-refused errors in the logs. The nginx entrypoint now detects the resolver from the container's own `/etc/resolv.conf` at startup (still `127.0.0.11` under Docker, the correct address under Podman) and disables IPv6 upstream lookups, so a single image works on both runtimes with no configuration. An optional `NGINX_RESOLVER` environment variable can override the detected address. **Requires rebuilding/repulling the `nginx` image to take effect.**

## [1.69.1] - 2026-07-08

### Fixed
- **Diagram roll-up "Roll up to parent only" no longer pulls in every sibling.** Rolling a card up with no siblings checked now creates the parent container holding just that card plus any of its siblings already on the diagram (re-parented in place), instead of inserting all of the parent's children as new cells. Checking siblings still adds those as new cells.
- **The "Expand related cards" chevron on diagram cards is easier to click.** It now sits in the upper-right of the card with a larger hit area — clear of the card's connection handle — so clicking it opens the menu instead of starting a connection or selecting the card.
- **Collapsing a diagram container no longer asks to detach its children.** Folding an expanded container and then clicking elsewhere used to pop a "detach child from parent?" prompt for every nested card; the collapse is now correctly recognised as a display action, not a hierarchy change.

## [1.69.0] - 2026-07-07

### Added
- **Nested groups in the portfolio reports.** When the Flexible Portfolio (or Application Portfolio) is grouped by a related card type that supports hierarchy — Business Capability, Organization, etc. — a new **Nested groups** toggle renders the groups as boxes within boxes following that type's parent/child hierarchy, like the Capability Map. A **Display Depth** selector (Level 1…N / All levels) controls how many levels are expanded: each card appears under its deepest visible group, deeper groups roll their cards up into the closest visible ancestor, and empty branches are hidden. All existing features — colour-by bars, relation-subtype colouring and filters, timeline, search, drawer drill-down, export/print, and saved reports — keep working in nested mode.

## [1.68.0] - 2026-07-07

### Changed
- **Compliance findings now require an explicit scope.** When creating or editing a finding you choose whether it applies to **a specific card** or to **the whole landscape** (a systemic, estate-wide gap), instead of leaving the card silently blank. Landscape findings are now shown in green in the Card column so they read as a deliberate choice rather than missing data.

## [1.67.0] - 2026-07-07

### Changed
- **Turbo EA is now licensed under the Functional Source License 1.1 (FSL-1.1-MIT).** Starting with this release, the project is source-available and free for all users — self-host it internally for any purpose (commercial or not), modify it, and provide professional services around it. The only restriction is that you may not resell Turbo EA, or a derivative, as a competing commercial product or hosted/managed service. Every release automatically converts to the MIT license two years after its release date, so the code always returns to fully permissive open source. All releases up to and including v1.66.x were published under MIT and remain MIT forever; this change applies only from v1.67.0 onward.

## [1.66.3] - 2026-07-07

### Fixed
- **Linking a card to an endoflife.date product no longer overwrites its lifecycle dates.** Previously, linking an IT Component to a product (individually, during creation, or via the bulk EOL admin tool) auto-filled the lifecycle **End of Life** date from the vendor's end-of-support date — along with Active and Phase Out. The End of Life phase represents your own decommission date, not the vendor's end of support, so lifecycle dates are now left entirely manual; EOL linking only records the product and version.

## [1.66.2] - 2026-07-07

### Fixed
- **Risk Register export now includes the risk description.** The Excel export of the Risk Register omitted each risk's description; the "Risks" sheet now carries a Description column alongside the reference and title.

## [1.66.1] - 2026-07-07

### Fixed
- **Inventory date columns now filter by date instead of text.** The Created and Updated columns — and any custom date field — offered only a text "contains" filter that compared the raw stored timestamp as a string. They now use a proper date filter with equals / before / after / in-range options. Every column's filter can be cleared with a Reset button in its filter popup or the dedicated "Clear column filters" button at the top (kept separate from the sidebar filters to avoid confusion), the item-count reflects the active column filters, and column filters now persist across reloads and are saved into — and restored from — saved views.

## [1.66.0] - 2026-07-07

### Added
- **Default and constant values in ServiceNow field mappings.** Each field mapping can now carry a default value that is written to the card during a pull. Leave the ServiceNow field blank to set a hardcoded constant on every synced card (e.g. always land CIs with subtype `hardware`), or keep the ServiceNow field to use the default only as a fallback when the source value is empty. The default-value input is type-aware — it offers the field's options as a dropdown for single/multi-select targets and validates by type (no free text for a number field) — and `subtype` is now a mappable target, so a card's subtype can be set from ServiceNow or hardcoded.
- **Link from a card to its ServiceNow record.** Cards synced with ServiceNow now show a read-only ServiceNow section on their Resources tab with a direct link that opens the matching record in your instance. The link is derived automatically from the sync identity map — no manual URL or external-ID entry needed.

## [1.65.5] - 2026-07-07

### Security
- **The user directory no longer exposes account details to non-administrators.** Any signed-in user could previously list every user with their email, role, sign-in provider, whether they had a password set, and last-login time. Non-administrators now receive only the minimal information the owner/stakeholder/assignee pickers need (name, email, active status); the full account record is reserved for administrators and for a user viewing their own profile.
- **The real-time activity stream is now filtered per user.** The live event stream previously delivered every event in the system — including administrative audit and operator break-glass activity — to any signed-in browser. Non-administrators now receive only events addressed to them (such as their own notifications); the full audit stream stays limited to users with audit-log access. Real-time notifications and badge counts are unchanged.
- **Role definitions no longer reveal the full permission matrix to non-administrators.** Listing roles still returns each role's name and colour so role labels render everywhere, but the detailed permission set and per-role user counts are now limited to users who can manage roles.
- **The tag catalogue now requires sign-in.** The tag-groups listing was reachable without authentication; it now requires a valid session like every other data endpoint.
- **Signing a Statement of Architecture Work now uses the dedicated signing permission.** Signatories granted only the SoAW signing permission can now sign, and manage-level users retain the ability.
- **Card detail, hierarchy, history and archive/restore-impact reads now enforce the same view permission as the card list**, closing an inconsistency where those reads skipped the check.

## [1.65.4] - 2026-07-07

### Fixed
- **Azure Hosted OpenAI now works for TurboLens and the GRC Compliance scanner.** Selecting *Azure Hosted OpenAI* as the AI provider previously left TurboLens analyses (vendors, duplicates, modernization, Architecture AI) and the Compliance scanner reporting "AI not configured", even though AI description suggestions worked. These features now recognise the Azure provider and call the deployment endpoint correctly.

## [1.65.3] - 2026-07-06

### Fixed
- **BPMN editor context pad is now clearly visible in dark mode.** When editing a process flow in dark mode, the contextual editing icons that appear next to a selected element (for example a Start Event) rendered white-on-white and were almost impossible to see. Those icons — and the replace/append popup menu — now use a dark, high-contrast color that matches the left-hand palette, in both light and dark mode.

## [1.65.2] - 2026-07-06

### Fixed
- **Importing new cards and linking them in the same workbook now resolves relations to hierarchical targets referenced by name.** Previously, when a relation pointed at a card being created in the same import and that card lives under a parent (e.g. an Application nested beneath a Platform), the browser could not match the bare name to the not-yet-created card and the import failed with "relation target doesn't match any card" errors — most visibly when seeding a fresh instance. The importer now matches a same-batch target by its bare name against the cards staged for creation, so the relation attaches to the correct new card once it is created. Cards are still created first and the relations applied afterwards, so relation foreign keys are always valid.
- **Relations from newly-created cards no longer fail with a foreign-key error when re-importing an export into a different instance.** An exported workbook keeps each card's original UUID in its `id` column. When that workbook was imported into a fresh instance, a card's own outgoing relations were still sourced from that stale UUID — which doesn't exist in the new instance — so every such relation failed with "source_id … is not present in table cards". A card that the import is creating now sources its relations from the card itself (resolved to the new server id), and only cards that already exist in the target are matched by their `id` column.
- **Importing a large workbook no longer fails hundreds of rows once a single row hits a database error.** When one card or relation failed at write time (for example a relation whose card was not created), the shared database transaction was left in a failed state and every following row in the batch reported "transaction has been rolled back due to a previous exception" — turning one real problem into a wall of misleading failures. Each card and each relation is now written inside its own savepoint, so a single bad row fails on its own and the rest of the import still applies.
- **Deeply nested cards created in the same import now find their parent.** Creating a hierarchy three or more levels deep in one import (e.g. `Corporate Finance / Tax Management / Transfer Pricing Management / …`) could fail the deepest rows with "Parent not found", because the child referenced its parent by the full ancestor path while the parent was indexed under its own shorter path, so the two never matched and the child could be processed before its parent existed. The importer now also matches a same-batch parent by name, restoring the correct create order regardless of row order in the sheet.

## [1.65.1] - 2026-07-06

### Fixed
- **Inventory import no longer silently drops cards when a workbook has multiple card-type sheets.** Re-importing an exported inventory (which puts each card type — Application, IT Component, Provider, … — on its own sheet) could quietly skip cards from the second and later sheets, most visibly Providers, with no error shown and any relations to the dropped cards failing as "not found". Each sheet numbered its rows independently, and that per-sheet number was reused as the identifier that ties a row together across the browser and server, so same-numbered rows from different sheets collided and one was lost while the import still reported success. Rows now get a workbook-wide unique identifier, and the server rejects a batch with duplicate identifiers instead of collapsing it. Import error messages still show the per-sheet row number and sheet name.

## [1.65.0] - 2026-07-05

### Added
- **Control-plane ops API for managed deployments.** A new opt-in `/api/v1/ops` surface lets a Turbo EA Cloud control plane manage a hosted instance: health/version info, time-boxed operator ("rescue") admin accounts, and workspace exports. It is disabled (answers 404) unless the `OPS_PUBLIC_KEY` environment variable is set, and every request must carry a valid Ed25519 signature with replay protection. Self-hosted installs are unaffected and remain free of any billing or licensing logic.
- **Transparent operator access.** Every rescue-access grant, revocation, and expiry emits an audit event and notifies all instance admins in-app and by email, including the operator's name, reason, and expiry time. Rescue accounts are automatically rejected and deactivated once `access_expires_at` passes — enforced by the instance itself.

## [1.64.7] - 2026-07-05

### Fixed
- **Self-hosted MCP servers now connect from standard OAuth MCP clients out of the box.** The bundled reverse proxy now routes the OAuth discovery requests (`/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`) that AI tools like Claude and the MCP Inspector make at the site root to the MCP server, instead of returning the web app's HTML and breaking sign-in discovery. The MCP endpoint is now also reachable at the clean `https://your-domain/mcp` URL — and the Admin → Settings → AI page now shows that clean URL instead of the doubled `…/mcp/mcp` form (which keeps working, so already-configured connectors are unaffected).

## [1.64.6] - 2026-07-05

### Fixed
- **Bulk card edits now refresh the completeness score and calculated fields.** Updating several cards at once (from the inventory grid's bulk edit, or the MCP `update_cards_bulk` tool) now recomputes each card's data-quality score and re-runs its calculated fields, matching what happens when you edit a card one at a time. Previously a bulk edit saved the new values but left the completeness score frozen at its earlier value, so a fully-populated inventory could still report near-zero completeness on the dashboard and grid.

## [1.64.5] - 2026-07-05

### Fixed
- **The BPM Process Navigator now correctly recognises a process's Automation Level.** Processes set to *Partially Automated* or *Fully Automated* were shown as grey "Not Set", were missing the Automation chip in the side summary panel, and only "Manual" appeared in the overlay legend. The classification map used the wrong internal values, so only *Manual* was matched; these processes now colour, chip, and appear in the legend correctly.
- **BPM Process Navigator cards now give the process name room to breathe.** Card headers were cramming the name, the type label, the counts, and the drill button onto one line, so the name was cut off ("New Produ…") and the count badges were clipped at the card edge. The name now spans the full card width on its own line, with the type label, counts, and drill action moved to a tidy row beneath it.

## [1.64.4] - 2026-07-05

### Security
- **Hardened the MCP OAuth sign-in against authorization-code redirection.** The MCP server now records the redirect addresses each connecting tool registers and only ever sends an authorization code to an address that tool actually registered. A sign-in request that names an unknown client or an unregistered redirect address is rejected outright instead of being redirected, and the token exchange additionally checks that the redirect address matches the one the code was issued for. This closes a flaw where a crafted sign-in link could route a signed-in user's authorization code to an attacker-controlled address (CWE-601 / CWE-346). Operators who front the MCP server with a fixed, non-registering integration can allow specific redirect addresses via the new `MCP_OAUTH_ALLOWED_REDIRECT_URIS` environment variable. Reported by [EQSTLab](https://github.com/EQSTLab) (SK Shield) via coordinated disclosure (GHSA-wx5f-576r-gpcx).

## [1.64.3] - 2026-07-04

### Changed
- **The login page hides the email/password fields when every account uses SSO.** When Single Sign-On is enabled and there are no active local accounts left, the sign-in screen shows a streamlined card — a "Sign in to {app}" heading, the SSO button, and a "you'll be redirected" hint — with the (unusable) email and password form hidden. If any active local or invited account still exists, the form stays visible so those users can sign in or set their password. Deactivated local accounts don't count, since they can't sign in anyway.

### Fixed
- **No more flash of the email/password fields on the login page.** The sign-in screen now shows a brief spinner while it checks the SSO configuration, instead of flashing the email/password form and then hiding it. The resolved configuration is cached for the session, so a page refresh renders the correct layout instantly without a repeat round-trip.
- **No more flicker of a customised application name.** The app title is remembered between loads, so screens that show it (the login heading, the browser tab) render your customised name immediately instead of briefly showing the default "Turbo EA" and swapping.
- **The sign-in card is now vertically centred.** For the compact SSO-only card the card sits at the true vertical centre of the screen with the logo above it; when the email/password form is shown, the logo and card are balanced as a group so the taller card doesn't sit too high. On mobile the login screen now centres against the visible viewport height, so the form is no longer pushed down behind the browser's address bar.

## [1.64.2] - 2026-07-04

### Fixed
- **You can now create a non-SSO user without setting a password for them.** Assigning a stakeholder role to a brand-new local user (or creating one from Admin → Users) no longer requires you to invent a password or force an invitation email. Leave the password blank and the account is created in a "Pending Setup" state; the person sets their own password on first login. The invitation email is only sent when you tick the box.
- **Forgot password now works for users who have never set one.** A local account created without a password can use the login page's "Forgot password" link to receive its set-password link, instead of getting nothing — this is how a user created without an invitation email gets in.

## [1.64.1] - 2026-07-03

### Fixed
- **The MCP Server URL shown in admin settings now actually connects.** The Admin → Settings → AI panel displayed `https://your-domain/mcp` as the URL to share with your team, but that path does not reach the MCP protocol endpoint — the correct URL is `https://your-domain/mcp/mcp` (the first `/mcp` is the reverse-proxy path, the second the protocol endpoint). The same fix was applied to the Claude setup step in the MCP admin guide, which already showed the correct URL in its VS Code example.
- **The MCP admin guide caught up with the server it documents.** The guide (all 10 languages) claimed 30 tools (25 read + 5 write), listed only 5 write tools, and stated that archive and bulk-update tools don't exist. It now documents the actual 47 tools (30 read + 17 write, split additive vs destructive), the mutation-batch audit ledger with confirm-token gating, all six guardrail environment variables, and the full set of backend permissions the write tools require.

## [1.64.0] - 2026-07-03

### Added
- **Workspace transfer now moves compliance findings.** GRC compliance findings (and the analysis runs they reference) are included in the export bundle, so the Compliance page is no longer empty after migrating to a new instance. Other TurboLens analysis results (vendors, duplicates, modernization, saved assessments) stay instance-local — re-run the analyses on the target. (discussion #667)
- **Workspace transfer now moves saved-view shares.** A saved inventory view shared with other users keeps its shares (including the can-edit flag) across an export/import.
- **The import preview explains itself.** Each section row in the workspace-import pre-check can be expanded to show *why* items were skipped (already present, identical to the target, duplicate in bundle, …) and any conflict/failure messages — previously the reasons were counted but never shown. A legend clarifies that "Skipped" means no action was needed. (discussion #667)
- **Advisory version check on import.** The pre-check now shows which Turbo EA version the bundle was exported from and warns (without blocking) when it differs from the importing instance. (discussion #667)

### Changed
- **Heads-up: your Average Completion may drop after this upgrade — that is a correction, not data loss.** Some installs carried inflated data-quality scores: the demo seed used an approximation that ignored the relations, tags, and stakeholders buckets, and older workspace imports scored cards before their relations were applied. On the first startup after upgrading, a one-shot background task rescores every card with the canonical scorer, so the Dashboard's Average Completion (and its distribution) may visibly decrease. The new values are the accurate ones — no card data is changed, only the completeness score. (discussion #667)

### Fixed
- **Demo-seeded instances no longer show an inflated Average Completion.** Seeding now finishes with a canonical rescore of every card instead of leaving the insert-time approximation in place until each card is edited. (discussion #667)
- **Data-quality scores and calculated fields now match the source instance after a workspace import.** Cards were scored — and relation-dependent calculated fields evaluated — before their tags, relations, stakeholders, and PPM data were imported, so calculated values were clobbered and the Dashboard's Average Completion drifted lower on the target. Both now run in a final pass over every active card once everything has landed, which also repairs cards mis-scored by earlier imports. (discussion #667)
- **No more stale menus after a workspace import.** Applying an import now refreshes the app's cached feature flags, metamodel, compliance regulations, and other boot-time settings — previously the PPM menu could briefly be replaced by "EA Delivery" and the compliance overview could show an outdated regulation list until a manual browser refresh. (discussion #667)
- **A missing required user no longer aborts a workspace import.** A row whose mandatory owner can't be matched by email (e.g. a saved view) is now reported as a per-row conflict instead of failing the entire import.
- **User-manual screenshots render again on several translated pages.** The Compliance guide (de/es/fr/it/pt/ru/da/ar) and the Russian Diagrams guide referenced screenshots by their English filenames; they now point at the localized captures.

## [1.63.2] - 2026-07-02

### Fixed
- **Draw.io "Remember this setting" now persists your shape libraries.** Selecting shape libraries in the Draw.io **More Shapes** dialog and enabling **Remember this setting** now saves your choice to your user profile and restores it every time you reopen the diagram editor — on any browser or device — instead of resetting to the default set each session.

## [1.63.1] - 2026-07-02

### Fixed
- **Closed surveys no longer clutter the Todos list.** A survey set to the closed state (and its badge count) now disappears from the "My Surveys" list for users who never submitted a response, instead of leaving an un-openable row behind.
- **Business Capability Map app-count chips are now readable in dark mode.** The count chip on each capability box previously rendered white text on a light background in dark mode; its text is now pinned dark so it stays legible in both themes.

## [1.63.0] - 2026-07-02

### Added
- **Modern email sending: OAuth 2.0 and Microsoft Graph.** Email now supports a **sending method** beyond SMTP username/password, so Turbo EA keeps delivering mail after Microsoft 365 and Google Workspace disable basic SMTP authentication. Choose **Microsoft Graph API** (app-only `sendMail`, no stored mailbox password — recommended for Microsoft 365) or **SMTP with OAuth 2.0 (XOAUTH2)** for Microsoft 365 (app-only credentials) and Google Workspace (service account with domain-wide delegation), all configured under **Admin → Settings → Email**. Classic **SMTP (username & password)** remains the default, so existing setups are unchanged. OAuth credentials are stored encrypted and never leave the instance in a Workspace Transfer.

### Fixed
- **OAuth email settings now survive a backend restart.** The startup loader restores the sending method and OAuth/Graph fields from the database, not just the legacy SMTP fields.
- **Partial email-settings updates no longer reset the sending method.** API clients built against the older payload shape can update a single field without blanking the stored OAuth configuration.
- **Graph sends work with the default From address.** The placeholder From is no longer forced as an explicit Graph `from` header (which required a Send-As grant and failed every send); a deliberately configured brand address still applies.
- **Rejected OAuth tokens now surface as clear authentication errors** in the SMTP OAuth method instead of a confusing downstream failure, and the sender mailbox is validated as required before sending.
- **Workspace import never writes email credentials from a bundle.** The importer now refuses all email secret fields (not just the SMTP password), preserving the target instance's own encrypted values.

## [1.62.5] - 2026-07-01

### Fixed
- **Card side-panel now shows the card type's name, not its internal key.** For admin-created custom card types (with an empty translations map) the quick-look side panel leaked the internal slug (e.g. `itAsset`) instead of the display name ("IT Asset"); it now resolves the label the same structural way as the rest of the app.

### Changed
- **ServiceNow read screens no longer require the manage permission.** Listing connections, mappings, sync runs, and staged records now only needs `servicenow.view`; `servicenow.manage` remains required for any change. This lets a read-only role review the integration without being able to modify it. Existing custom roles that hold `servicenow.manage` are automatically granted `servicenow.view` on upgrade, so nobody loses read access they had before.
- **MCP write tools `transition_card_lifecycle`, `add_card_comment`, and `sign_adr` now default to a dry-run preview**, matching every other mutating MCP tool — the agent shows the planned change first and only writes when called again with `dry_run=false`.
- **The Audit Log admin screen is now fully translated** into all supported languages (previously English-only).

### Security
- **Registered the `admin.todos` permission** in the permission catalogue so it can be granted to custom (non-admin) roles; it was enforced in code but missing from the registry, so only the wildcard admin role could ever satisfy it.

## [1.62.4] - 2026-07-01

### Security
- **Bumped the nginx base image to `1.30.3-alpine`** for the frontend and edge-nginx images, clearing the `libexpat` < 2.8.2 CVEs (CVE-2026-50219, CVE-2026-56131/56132, and the CVE-2026-56403–56412 series) surfaced by the daily Trivy image scan. The `db` (`postgres:18-alpine`) and build-stage bases track moving tags and pick up Alpine package fixes on the next no-cache rebuild.

## [1.62.3] - 2026-06-30

### Fixed
- **Custom card and relation types now show their name, not their internal key** (#731). A custom Card Type or Relation Type created in the metamodel (with a key like `itAsset` and a name like "IT Asset") was displayed by its key across the Inventory type list and grid, the Create-Card type picker, diagrams, reports, dashboards, and more. It now shows the configured name everywhere, in every language. Label resolution was made structural so the issue cannot recur.

## [1.62.2] - 2026-06-30

### Fixed
- **Enabling "Supports Lineage" on a card type now shows the lineage section** (#729). Turning on Supports Lineage in the Metamodel for any card type (e.g. Business Context, Objective) previously had no visible effect on the card detail page. The Predecessors/Successors lineage section now appears automatically, and existing installs are backfilled.

## [1.62.1] - 2026-06-30

### Fixed
- **Select-field option colors now save reliably.** The color shown in the option color picker is the default for a new or untouched option, but it was only displayed — not stored — so its color dot never appeared in the card editor or Inventory until the picker was explicitly clicked. Every option now persists the color the picker shows on Save, and upgrading backfills the color on options that were previously saved without one (only where other options in the same field already have colors, so intentionally color-less built-ins are left untouched).
- **Metamodel keys no longer lock when they match an existing key.** When adding a new select-field option (or relation-attribute dimension/value), typing a key that matched an existing one used to lock the new field so it couldn't be edited — and silently hid the collision. New keys now stay editable, and a key that duplicates another in the same list is flagged in red and blocks saving until it's made unique.

## [1.62.0] - 2026-06-30

### Added
- **Saved views now remember column layout and sorting.** A saved Inventory view restores not just which columns are shown and your filters, but also the columns' left-to-right order, widths, pinning, and the sort order — so a view shared with stakeholders reopens exactly as it was arranged. Your personal grid arrangement is also remembered between visits.
- **The Inventory remembers the active view and side-panel tab across refreshes.** After applying a saved view, reloading the page re-renders that same view (still highlighted as active) and keeps the same filter/columns/views tab open.
- **"Export current view" from the Inventory.** The Export button is now a menu with two choices: **Export all fields** (the existing full, re-importable workbook) and **Export current view** — a flat, single-sheet snapshot that mirrors what's on screen (only the visible columns, in their current order, for the filtered rows). The current-view export is meant for sharing and is not suitable for re-import.

### Fixed
- **Inventory column filter on the Tags column now works** (#728). Typing a tag name in the Tags column's header filter returned no rows because the column holds a list of tag objects; it now matches against the tag names as shown.

## [1.61.0] - 2026-06-30

### Added
- **Admins can hide the Sponsor button from the user menu.** A new toggle in **Settings → General → Modules** controls whether the Sponsor button appears in the profile (avatar) menu for all users. The Sponsor button itself is shown in that settings panel too, so sponsorship stays reachable from Settings even when it is hidden from the menu. The panel also notes how sponsoring companies can have their logo featured on turbo-ea.org (contact `sponsorship@turbo-ea.org`).
## [1.60.0] - 2026-06-30

### Added
- **Sponsor Turbo EA from the profile menu.** A purple-to-pink **Sponsor** button now sits next to the version number in the profile menu. Clicking it opens a dialog explaining why sponsorship matters, with a link to the "Why I built Turbo EA" blog post and one-time or monthly options via GitHub Sponsors. The version label is also slightly larger and easier to read.

## [1.59.1] - 2026-06-30

### Fixed
- **Select field options added later now keep their color.** When an admin added a new option to an existing single-select or multi-select field, the new option could be saved without a color even though the picker showed a default — so its color dot was missing in the card editor and Inventory filter. New options now adopt the displayed default color, matching what the picker shows.
- **Select field options now require a key.** The field editor let an option be saved with only a label and no key; on a card such an option appeared in the dropdown but could not be selected, displayed, or saved. The editor now keeps Save disabled until every option has a valid key.

### Changed
- **Empty mandatory fields are highlighted in red across the Metamodel editor.** Required inputs — card-type key/name, field key/label, select-option keys, subtype key/label, relation key/verb, relation-value dimensions and options, and stakeholder-role key/name — now show a red border when left empty, so it's clear what still needs filling in before Save is enabled. A key field turns red once you start filling in its row (i.e. type the matching label/name) while the key is still empty, so a not-yet-started row is never flagged.

## [1.59.0] - 2026-06-30

### Added
- **Edit a compliance finding.** Open any finding and use the new **Edit** button to change its compliance status (e.g. Compliant → Partial), severity, requirement, gap, evidence, remediation, article, or linked card after it was created — previously these could only be set at creation time.

### Fixed
- **Accepting a compliance finding from a card now asks for a rationale.** On a card's Compliance tab, choosing **Accepted** in the lifecycle opens the review-note dialog (the same as in the GRC Compliance module) instead of failing with "review_note is required".
- **The bulk "Update decision" dropdown shows readable labels** (e.g. "In Review") instead of raw keys like `compliance.lifecycle.in_review`.
- **Risk detail page on mobile.** The status-workflow stepper now scrolls within its card instead of stretching the page, so every section renders at the same width; the risk matrix and header also adapt to narrow screens.
- **Card subtype now shows its label, not its key.** The card side panel header displayed the raw subtype key (e.g. `aiModel`) instead of the translated label (e.g. "AI Model").
- **Compliance tab is readable on mobile.** A card's Compliance tab now renders findings as a stacked, tappable list on small screens instead of a cramped six-column table.

## [1.58.0] - 2026-06-29

### Added
- **Admin-configurable link types & file categories.** A new **Resources** tab under **Admin → Metamodel** lets admins curate the two lists shown on every card's Resources tab: the **link types** for document links and the **categories** for file attachments. Add your own entries, rename or reorder the built-ins, pick an icon for link types, translate labels per language, or disable entries you don't use. Built-in entries can be disabled but not deleted; the defaults now include a new **Contract** link type. The lists travel with **Workspace Transfer** between instances.
## [1.57.0] - 2026-06-27

### Added
- **Redesigned Diagrams gallery.** Diagram cards are now more compact, and a left **filter sidebar** narrows the gallery to *All diagrams*, *Created by me*, or your *Favorites*. A **search box** matches a diagram's name, its author, and the names of the cards drawn inside it. Diagrams can be organized into **groups** — shared, workspace-wide labels that a diagram can belong to several of at once — shown as collapsible headings with anything unassigned under *Ungrouped*. Each card has a **favorite** star (per user), and a *Sort* control orders by recently updated, recently created, or name. Diagram groups, their membership, and favorites are included in **Workspace Transfer**, so they clone between instances along with the diagrams.

### Removed
- **Removed the unused Data Flow / Free Draw diagram type.** The distinction was never used by any feature; diagrams are now a single kind.
- **Removed the Diagrams list/table view.** The gallery is now card-only, with grouping, search, and filters.

### Fixed
- **The diagram editor's "Save & Exit" button now works.** Clicking *Save & Exit* in the DrawIO toolbar saves the diagram and returns to the viewer; previously it neither saved nor exited.
- **The Diagrams filter sidebar matches the inventory sidebar and is collapsible.** Same colours and styling; it collapses to a slim rail via a chevron on desktop (width and state remembered, drag-to-resize) and opens as a slide-in panel on mobile.
- **Adding a diagram to a group now updates the gallery instantly** instead of requiring a page refresh.

## [1.56.0] - 2026-06-27

### Added
- **Reveal a card's parent or children on the dependency diagram.** The Layered Dependency View (Dependencies report and the card-detail dependency section) has two new tools in the left toolbar beside Highlight and Expand: **Reveal parent** and **Reveal children**. Turn one on, then click any card to add its hierarchy parent or its direct children to the diagram — a targeted alternative to Expand, which pulls in every neighbour at once. Revealed cards stay on the diagram so you can layer parents and children together in one view; re-centering or **Reset view** clears them.

### Changed
- **The dependency diagram's "Show parent hierarchy" toggle is now "Show hierarchy markers".** Instead of pulling every card's ancestors into the view at once, the **Card display** menu now adds a minimalistic chevron to any card that has a parent or children not currently shown — a subtle hint to use the new Reveal tools — keeping the diagram uncluttered. Bringing parents/children into view is now done deliberately with the Reveal parent / Reveal children tools.
- **The dependency diagram's left toolbar is reorganised into two groups.** View controls (**Fullscreen** at the top, then zoom, re-center, **Reset view**) are separated by a divider line from the exploration tools (Highlight, Expand, Reveal parent, Reveal children). Reset and Fullscreen moved here from the top bar. The re-center button now uses a map-pin icon so it's no longer confused with Fullscreen.
- **"Reset view" now fully resets the diagram.** Besides undoing manual node drags, it clears any parent/children/expand exploration and returns to the starting card — a true clean slate.

## [1.55.0] - 2026-06-27

### Added
- **Turn a dependency diagram into an editable diagram.** The Layered Dependency View (Dependencies report and the card-detail dependency section) has a new **Create diagram** button in its toolbar. It recreates the on-screen graph — cards, relationships, and the four architecture layer lanes — as a new diagram in the Diagram module, where you can keep editing it. Every shape stays linked to its inventory card. You're prompted for a name, then taken straight to the new diagram. The button only appears for users who can create diagrams.

## [1.54.0] - 2026-06-27

### Changed
- **Card pickers now let you browse, not just search.** Every dropdown that links a card — relations (card detail and the inventory grid), parent/child hierarchy, predecessors/successors, the Create card parent, vendor/Provider linking, ADR card links, BPM element linking, and compliance findings — now shows cards immediately when you open it, sorted alphabetically, and loads more as you scroll. The list narrows from the very first character you type. No more guessing an exact name before anything appears.

## [1.53.0] - 2026-06-27

### Added
- **Relationship values now appear in dependency diagrams.** When a relation is qualified with a value (e.g. an application *supports* a capability as *Leading*), the Layered Dependency View (Dependencies report, the card-detail dependency section) shows it in brackets next to the label — *supports [Leading]*. Relations without a value render exactly as before. A new **Show relationship values** toggle in the **Card display** menu (on by default) can hide them.

### Fixed
- **Dependency-diagram image export no longer breaks on direction arrows.** The flow-direction indicators (→ ↔ ←) are now drawn as vector graphics instead of font glyphs, and exports are downloaded as a binary blob. Previously, a diagram containing these arrows would export a blank/invalid image that the browser saved with a `.txt` extension; PNG and SVG exports now save correctly (with the arrows and relationship-value labels visible).
- **Dependency-diagram export now works on iPhone/iPad and stops logging console errors.** Image export no longer attempts to fetch remote web fonts (which the Content Security Policy blocked, spamming the console), and the rendered image is now scaled to stay within WebKit's canvas size/area limit — fixing export on iOS, where it previously failed with a "Load failed" error or produced nothing. Desktop export quality is unchanged.

## [1.52.0] - 2026-06-27

### Changed
- **Dependency view hides end-of-life cards by default.** The Layered Dependency View (Dependencies report, the card-detail dependency section, and TurboLens Architect) no longer shows related cards whose lifecycle has reached End of Life — keeping the graph focused on what still matters. A new **Show end-of-life cards** toggle in the **Card display** menu brings them back. The card you are centered on is always shown, even if it is itself end-of-life.

## [1.51.0] - 2026-06-26

### Added
- **Tags can have a description.** Admin → Metamodel → Tags: each tag now has an optional description (tag groups already had one), shown as a tooltip in the admin and carried through workspace export/import.

## [1.50.1] - 2026-06-26

### Fixed
- **Arabic right-to-left layout now extends to data grids and charts.** With Arabic selected, the Inventory grid and the other data tables (Risk Register, Compliance, ADRs, Users, Audit Log) mirror to right-to-left — column order, header and cell alignment, and horizontal scrolling all follow RTL. Charts across the Dashboard, the Data Quality and Cost reports, and the BPM dashboard/assessment views also flip: axes move to the right and read right-to-left, category labels and axis numbers sit outside the plot, and legends and tooltips are RTL-aligned and spaced.
- **Currency selector is now translated, and Saudi Riyal shows its own symbol.** The currency picker in **Admin → Settings** lists currencies by their localized name in the active language instead of fixed English text. Saudi Riyal now displays the dedicated ⃁ symbol (falling back to "SAR" on platforms whose fonts don't yet include it).

## [1.50.0] - 2026-06-26

### Added
- **Stakeholder roles count toward data quality.** Admin → Metamodel → a card type's **Data quality** panel has a new **Stakeholder roles** contributor alongside Description, Lifecycle, Relations and Tags. Each stakeholder role defined for the type is a completeness slot that's satisfied once someone is assigned to it. Like the other built-in factors it counts at *Normal* weight by default (only for types that actually define roles); set it to *Ignore* to exclude it.

## [1.49.0] - 2026-06-26

### Added
- **Layered Dependency View is now interactive.** The dependency diagram (Dependencies report, the card-detail dependency section, and TurboLens Architect) gained a toolbar: drag cards to rearrange them within their layer — and drag a whole **layer box** to move it with all its cards — with **Reset layout** to restore the automatic arrangement, plus **Fullscreen**, **Export** to PNG or SVG, and a canvas **background** that cycles between grid, dots, and none.
- **Configurable card appearance in the dependency view.** A new **Card display** menu lets you toggle the type label and a lifecycle-status dot, and pick extra attribute fields to show directly on each card — the first two render on the card and the full set appears in the hover tooltip. Choices are remembered between visits.
- **Show parent hierarchy in the dependency view.** A new toggle adds each card's parent card to the diagram and draws the *contains / part of* containment link, so hierarchical context (e.g. a parent Organization) is visible alongside the relationship graph.
- **Card-type icons in the dependency view.** Each card in the Layered Dependency View now shows its metamodel icon in the top-left corner, making card types recognisable at a glance.

## [1.48.0] - 2026-06-26

### Added
- **Surveys can now ask respondents to maintain relationships, not just attributes.** When building a survey, the Fields step has a new **Relations** section listing every relationship the target card type can have (in both directions). Pick any to have respondents review the linked cards — set each to **Maintain** (edit the linked set: add or remove cards via a search picker) or **Confirm** (acknowledge the current links are correct). Applying a response syncs the relations on the card, recorded in its history like a normal relation change.

## [1.47.3] - 2026-06-26

### Fixed
- **Metamodel: custom self-relations are no longer blocked by the built-in "succeeds" relation.** Creating a self-referential relation type (e.g. Data Object → Data Object) failed with "a relation type already exists" for card types that ship a built-in successor relation — most types, including Application, IT Component and Data Object. The hidden successor relation is no longer counted toward the one-relation-per-pair rule, so you can add your own self-relation alongside it.

## [1.47.2] - 2026-06-25

### Fixed
- **Inventory: applying a saved view keeps you on the Views tab.** Clicking a saved view in the sidebar no longer jumps back to the Filters tab, so you can switch between views in quick succession without losing your place.

## [1.47.1] - 2026-06-25

### Fixed
- **Inventory: relationship filters no longer linger after switching card type.** Setting a relationship filter for one card type and then switching to another type left the now-irrelevant filter active in the background, silently emptying the result list. Switching the selected card type now clears the type-specific relationship (and subtype/attribute) filters.

## [1.47.0] - 2026-06-25

### Added
- **Arabic (العربية) language support, with right-to-left layout.** Arabic is now selectable as an interface language in the user menu and in **Admin → Settings → Languages**. The whole UI — navigation, forms, dialogs and menus — mirrors to right-to-left when Arabic is active, and the documentation site gains an Arabic entry in its language switcher.
- **Fully translated Arabic user manual.** Every documentation page is now available in Arabic, with Arabic full-text search enabled.

## [1.46.1] - 2026-06-25

### Changed
- **Stakeholder picker: finish the "Invite" → "Add" wording.** The inline new-user form that opens from the Stakeholders picker now reads **Add new user** with an **Add user** button (previously "Invite new user" / "Invite & add"), and the success/error toasts say "added" instead of "invited" — matching the picker option renamed earlier. The optional "Send invitation email" toggle keeps its wording, since it still controls whether an invitation email is sent.

## [1.46.0] - 2026-06-25

### Added
- **Inventory filters: an "(empty)" option to find cards with no value.** The Subtype, Lifecycle, Tags, Relationships, and single/multi-select custom-attribute filters each now offer an **(empty)** entry. Selecting it lists only the cards that have no value set for that field — for example every card with no lifecycle — without having to positively select every other value. It combines with normal values (matches either) and across filters (matches all).

## [1.45.3] - 2026-06-25

### Fixed
- **Card relations: the attribute ("label") edit icon only shows when a relationship actually has subtypes.** The small edit icon on a relation row — and the inline "Add relation" details box and the diagram relation picker's details box — now appear only when the relation type defines selectable subtype options, instead of for any relation type that merely declares an (empty) attribute. This removes a confusing icon that opened an editor with nothing to choose.

## [1.45.2] - 2026-06-25

### Changed
- **Stakeholder picker: "Add a new user" instead of "Invite".** The card Stakeholders picker's option for a not-yet-existing user now reads "Add a new user" / "Add «email» as a new user" rather than "Invite…", since a user can be added without an invitation email being sent.

## [1.45.1] - 2026-06-24

### Fixed
- **GRC → Compliance: disabled regulations no longer clutter the regulation tabs.** A regulation you disable under Profile → Metamodel → Regulations is now hidden from the Compliance tab's regulation slider when it has no findings. Disabled regulations that still have findings stay visible (muted) so historical data remains auditable.

## [1.45.0] - 2026-06-24

### Added
- **Workspace transfer (Admin → Settings → Workspace Transfer).** Export an entire workspace to a single `.zip` bundle, then import it into another instance to promote a local setup to Prod. The bundle covers the metamodel, all configuration and settings, users, the full card inventory and relations, and module data — stakeholders, comments, documents, todos, file attachments, diagrams, BPM, PPM, the GRC risk register, ADRs/SoAWs, saved views, and surveys. Importing shows a dry-run preview first and then upserts idempotently (re-importing is safe). Secrets (SMTP, SSO, and AI credentials) are never exported and must be re-entered on the target.

## [1.44.6] - 2026-06-24

### Fixed
- **Compliance tab: long requirement text now wraps instead of being cut off.** On a card's Compliance tab, the Requirement column truncated to a single line and pushed the table past the panel edge; requirement text now wraps within the column and stays inside the card.

## [1.44.5] - 2026-06-24

### Fixed
- **Custom subtypes now show their label, not their key, in dropdowns.** Subtype pickers on the Create Card dialog, inventory filters and mass-edit, web portals, and the initiative tree displayed the subtype's internal key for admin-added subtypes; they now show the configured label.

## [1.44.4] - 2026-06-23

### Fixed
- **EA Delivery: the Archived initiative filter no longer traps you on an empty screen.** Selecting the **Archived** status filter when there are no archived initiatives previously replaced the whole page — including the filter controls — with a "No initiatives found" message, leaving no way to switch back to Active (even after a refresh, since the filter is remembered). The status filter now stays visible and simply shows "No initiatives match the current filters", so you can switch back at any time.

## [1.44.3] - 2026-06-22

### Security
- **Updated `pydantic-settings` to 2.14.2** to clear advisory GHSA-4xgf-cpjx-pc3j (symlink traversal outside `secrets_dir`). Turbo EA reads its configuration from environment variables and does not use the affected file-secrets source, so deployed instances were not exposed — but the dependency floor is raised so rebuilt backend images always carry the patched release.

## [1.44.2] - 2026-06-19

### Fixed
- **Data no longer fails to load as easily when several browser tabs are open.** Each tab previously opened two long-lived real-time event connections, which exhausted the browser's per-host connection limit at around three tabs and stalled all further requests until a tab was closed. Each tab now shares a single real-time event connection instead of two, doubling the number of tabs that can stay open (and halving the connection load on the server).

## [1.44.1] - 2026-06-19

### Changed
- **Relation subtypes in portfolios are now scoped to the grouping.** Colouring and filtering by a relation's "type" value (e.g. Usage Type) is offered only while you group by the matching related card type, so irrelevant subtype controls no longer appear. When grouped that way, each card is coloured by — and filtered against — its relation to the specific group it sits under. Filtering "Owner" while grouped by Organization now shows, under each organisation, only the applications it owns (and hides organisations that own none), and an application that is a *User* of one organisation shows as User there instead of being mislabelled "Multiple" because it is owned by another.

## [1.44.0] - 2026-06-19

### Added
- **Color and filter portfolios by relation subtypes.** The Application Portfolio and Flexible Portfolio reports can now use a relation's "type" value (e.g. Usage Type Owner / User / Stakeholder on Organization→Application, or Support Type on Application→Business Capability) to colour the cards and as a filter. These appear under a clearly labelled **Relation Subtypes** group in the *Color by* dropdown and as their own filter row — and only show up when the selected card type actually has relations carrying such values. A card linked through several relations with differing values is shown in a neutral **Multiple** colour.

## [1.43.0] - 2026-06-18

### Added
- **Manage relation "type" values from the metamodel admin.** Admin → Metamodel → Relation Types now has a **Manage relation values** action on every relation. Use it to add your own values to a relation's "type" picker (e.g. add a new Usage Type beyond Owner / User / Stakeholder on Organization→Application), or to add a brand-new type picker to a relation that has none — including built-in relations. Built-in values are locked (they can't be renamed, recoloured, or deleted) but can be **hidden** per install so they no longer appear in the picker, and custom values are fully editable. The relation list shows a small badge with the number of type pickers each relation has.

### Changed
- **Clearer "type" icon on card relations.** A relation that carries a "type" value now shows a consistent tag icon instead of a double-arrow placeholder that looked like a flow-direction indicator. Hidden relation values no longer appear in the picker (an already-set value stays visible).
- **Card relations show all of their type values.** When a relation carries more than one "type" value (e.g. a Business Process → Application relation with both a usage and a criticality), the card now displays a chip for each instead of only the first.

### Removed
- **Removed duplicated assessment attributes from relations.** Functional Suitability (Application → Business Capability), Technical Suitability (Application → IT Component) and Resource Classification (IT Component → Tech Category) were defined both on the card and on the relation; the relation copies have been removed so these assessments live only on the card. They no longer appear as relation "type" values.
- **Removed Criticality from the Business Process → Application relation.** Criticality is a card-level attribute, not a relation type, so it no longer appears as a relation "type" value (the relation keeps its Usage type).

## [1.42.0] - 2026-06-18

### Added
- **Configurable archived-card retention.** Admin → Settings → General now has a **Data management** section where administrators set how long archived cards are kept before they are permanently deleted (previously a fixed 30 days). Setting the value to **0 days** keeps archived cards — and their full history — indefinitely, so phased-out applications can be retained for the record while staying hidden from inventory and reports. The hourly purge job re-reads the setting each cycle (no restart needed), and the archive banners and confirmation dialogs now show the configured period instead of a hardcoded "30 days".

## [1.41.5] - 2026-06-18

### Fixed
- **Organization→Application relations can now be tagged as Owner, User, or Stakeholder.** The built-in "uses" relation between an Organization and an Application has always supported a *Usage Type* attribute, but installs created before it was added kept an empty attribute set, so no picker appeared — and the selected value was never shown even where it did. A migration now backfills the Usage Type options on existing installs (without touching admin customisations), the chosen value is shown as a coloured chip on each relation, and it can be set when adding the relation. This lets you model an application *owned by* one Organization and *used by* others without creating a second relation type.
- **Relation-type creation/editing now reports errors instead of failing silently.** In Admin → Metamodel → Relation Types, a rejected create or edit (e.g. a duplicate key, or a second relation between the same two card types) previously did nothing visible — the dialog stayed open with no feedback. The error message is now shown in the dialog.

## [1.41.4] - 2026-06-17

### Added
- **More display currencies, including the Indonesian Rupiah (IDR).** Expanded the currency picker in Admin → Settings → General with a curated batch of widely-used ISO currencies: IDR, THB, MYR, PHP, VND, NZD, TWD, AED, SAR, ILS, QAR, CZK, HUF, RON, RUB, UAH, ARS, CLP, COP, EGP, NGN, PKR, and BDT. Amounts continue to format with the correct symbol and grouping automatically.

## [1.41.3] - 2026-06-16

### Security
- **Cleared five newly-disclosed frontend dependency advisories so `npm audit` is clean again (0 vulnerabilities).** Bumped `dompurify` to `^3.4.10` (direct dependency) to fix a cluster of XSS advisories affecting `IN_PLACE` / cross-realm sanitization and Trusted Types config (e.g. [GHSA-x4vx-rjvf-j5p4](https://github.com/advisories/GHSA-x4vx-rjvf-j5p4), [GHSA-r47g-fvhr-h676](https://github.com/advisories/GHSA-r47g-fvhr-h676)), and pinned four transitive packages via `overrides`: `markdown-it` ≥ 14.2.0 (quadratic-complexity DoS in the smartquotes rule, [GHSA-6v5v-wf23-fmfq](https://github.com/advisories/GHSA-6v5v-wf23-fmfq); pulled in by TipTap via `prosemirror-markdown`), `form-data` ≥ 4.0.6 (CRLF injection via unescaped multipart field names, [CVE-2025-7783](https://github.com/advisories/GHSA-fjxv-7rqg-78g4); dev-only, via `jsdom`), `js-yaml` ≥ 4.2.0 (quadratic-complexity DoS in merge-key handling; dev-only, via `@eslint/eslintrc`), and `@babel/core` ≥ 7.29.7 (arbitrary file read via `sourceMappingURL` comment, [GHSA-4x5r-pxfx-6jf8](https://github.com/advisories/GHSA-4x5r-pxfx-6jf8); dev-only). `dompurify` and `markdown-it` are used at runtime, so the full frontend build and the 1243-test suite were re-run and pass. Backend `pip-audit` was already clean. All bumps stay within their consumers' semver ranges (no major upgrades).

### Fixed
- **Edge nginx now survives backend/frontend container restarts without a manual `nginx` restart.** The bundled edge nginx proxied `/api/` and the SPA with a literal `proxy_pass http://backend:8000` / `http://frontend:8080`, which nginx resolves to an IP **once at startup** and caches for the life of the process — the `resolver` directive only re-resolves upstreams given as variables. So after `docker compose pull && up -d` recreated `backend`/`frontend` with new Docker IPs while the long-lived `nginx` container kept running, every proxied request returned **502** until nginx was restarted. Symptoms were a forced logout on refresh, a broken login-page logo, and a missing SSO button (all three are `/api` calls). The upstreams are now declared as variables (`set $backend_upstream …` / `set $frontend_upstream …`) and forwarded with `$request_uri`, so the existing `resolver 127.0.0.11 valid=30s` picks up new container IPs within 30 s automatically — the same pattern already used for the `/mcp/` upstream. **Requires rebuilding/repulling the `nginx` image to take effect.**

## [1.41.2] - 2026-06-14

### Security
- **Bumped the bundled `esbuild` to ≥ 0.28.1** to clear two GitHub/Dependabot advisories affecting the build toolchain: missing binary-integrity verification in the Deno module enabling RCE via `NPM_CONFIG_REGISTRY` ([GHSA-gv7w-rqvm-qjhr](https://github.com/advisories/GHSA-gv7w-rqvm-qjhr)) and a dev-server arbitrary file read on Windows ([GHSA-g7r4-m6w7-qqqr](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr)). Both are build/dev-time only and do not affect the production runtime. The patched esbuild is incompatible with Vite 6, so Vite was upgraded to `^7.3.5` (with `@vitejs/plugin-react` `^4.7.0`); `npm audit` is now clean (0 vulnerabilities) and the full frontend build + test suite pass. Note: Vite 7's default build target moves to `baseline-widely-available` (modern evergreen browsers).

### Fixed
- **Custom favicon now applies on iOS.** The Apple touch icon link in the page head was hardcoded to the bundled default `/favicon.png`, so iOS Safari (tab, bookmark, and Home Screen icons) ignored an admin-uploaded custom favicon. It now resolves through the same dynamic `/api/v1/settings/favicon` endpoint as the standard browser-tab favicon. Note: iOS caches the Home Screen icon aggressively, so a site already added to the Home Screen may need to be removed and re-added once to pick up the new icon.

## [1.41.1] - 2026-06-11

### Fixed
- **Manual `workflow_dispatch` republishes of the GHCR images now retag `:latest`.** The `docker-publish.yml` workflow uses `docker/metadata-action`'s `flavor: latest=auto`, which only retags `:latest` on push-to-default-branch and semver-tag events — NOT on `workflow_dispatch`. That meant manual rebuilds triggered to pick up fresh Alpine apk patches (the common pattern for clearing transient base-image OpenSSL CVEs surfaced by the daily Trivy scan) silently published the patched layers under `:main` / `:sha-XXX` while `:latest` — which `docker-compose.yml` and the daily security-scan workflow both consume — kept pointing at the previous unpatched merge. Two `type=raw` entries now additionally tag `:latest` when the workflow fires on `workflow_dispatch` from `main` or on the weekly `schedule`. No effect on regular merges to main (those still tag `:latest` via `latest=auto`).

## [1.41.0] - 2026-06-01

### Added
- **Azure Hosted OpenAI as a first-class AI provider.** Admins can now select **Azure Hosted OpenAI** alongside Ollama, OpenAI-compatible, and Anthropic Claude in `/admin/settings?tab=ai`. Azure's distinctive shape — deployment name embedded in the URL, `api-key` header instead of `Authorization: Bearer`, mandatory `api-version` query parameter — is implemented as a dedicated dispatch branch in `call_llm()` rather than overloaded under the generic OpenAI flag. The payload matches `_call_openai_compatible` exactly (`temperature: 0.1`, `response_format: {"type": "json_object"}`) so suggestion quality stays consistent across providers. A new **API Version** field appears in the admin UI when Azure is selected, defaulting to `2025-01-01`. **Test Connection** does a 1-token probe call against the configured deployment (Azure has no `/models` endpoint) with friendly mapping for 401 (invalid key) and 404 (deployment not found). Strings translated across all 8 locales. Original work contributed by @kanika2885 in [#641](https://github.com/vincentmakes/turbo-ea/pull/641).

## [1.40.0] - 2026-06-09

### Added
- **Card-type icons on diagram shapes.** Cards placed on a DrawIO diagram now show their card-type icon as a small white glyph in the top-left corner of the shape, in addition to the type colour. Following [#638](https://github.com/vincentmakes/turbo-ea/discussions/638), this gives a second, non-colour cue for a card's type — improving accessibility for colour-blind users. The icon is baked into the shape, so dragging, copying, or exporting it moves the icon with it. The icon set matches the metamodel icon picker, so custom card-type icons appear too. The icon is added to cards inserted from now on; cards already on an older diagram can be upgraded in one click with the new **Apply card-type icons** button in the diagram editor toolbar.

## [1.39.1] - 2026-06-03

### Security
- **Updated `react-router-dom` to 7.16.0** to remediate three advisories affecting the bundled 7.13.0: a client-side XSS in the unstable RSC redirect API ([GHSA-8646-j5j9-6r62](https://github.com/advisories/GHSA-8646-j5j9-6r62), CVSS 8.0), an unauthenticated RCE via the vendored turbo-stream deserialiser ([GHSA-49rj-9fvp-4h2h](https://github.com/advisories/GHSA-49rj-9fvp-4h2h)), and a protocol-relative open redirect ([GHSA-2j2x-hqr9-3h42](https://github.com/advisories/GHSA-2j2x-hqr9-3h42)). The bump stays within the v7 line and is API-compatible.
- **Patched transitive dev dependencies** `ws` ([GHSA-58qx-3vcg-4xpx](https://github.com/advisories/GHSA-58qx-3vcg-4xpx), uninitialized memory disclosure) and `brace-expansion` ([GHSA-f886-m6hf-6m8v](https://github.com/advisories/GHSA-f886-m6hf-6m8v), ReDoS), clearing all remaining `npm audit` findings (0 vulnerabilities).

## [1.39.0] - 2026-06-03

### Added
- **Move fields between sections in the card layout editor.** Each field in a card type's layout now has a **move** action (next to edit and delete) that relocates it to any other section in one click, keeping its configuration. Previously fields could only be dragged within their own section, making it tedious to reorganise a type's layout (for example, moving fields into the new Application **Assessment** section).

### Changed
- **Application cards separate facts from assessments.** The Application card's attributes used to mix objective facts and subjective ratings in a single "Application Information" section. Following [#632](https://github.com/vincentmakes/turbo-ea/discussions/632), the four rating fields — Business Criticality, Functional Suitability, Technical Suitability, and TIME Model — now live in a dedicated **Assessment** section, leaving Hosting Type, Commercial Application, and Has AI Features in **Application Information** (Cost & Ownership is unchanged). This mirrors how Business Capability cards already split facts from their assessment. Existing installs are migrated automatically; admin-customised Application layouts are left untouched.

## [1.38.0] - 2026-06-02

### Added
- **Tunable data quality.** The card-type editor is now organised into tabs — Main, Relations, Stakeholder roles, and Data quality (translations remain on the header icon). The new **Data quality** tab puts every factor that feeds the data-quality score in one place: each field plus the four built-in contributors (Description, Lifecycle, mandatory Relations, mandatory Tags). Each one has a simple four-tier importance slider that also shows the underlying number — **Ignore (0)** drops it from the score, **Normal (1)**, **Important (2)**, and **Critical (3)** make it count progressively more — replacing the old unlabeled per-field weight box. A score-composition bar shows each factor's share of the maximum at a glance, and field rows in the layout editor carry a small tier badge. You can, for example, set Lifecycle to *Ignore* so cards that legitimately have no dates aren't penalised. Changing any importance immediately re-scores every existing card of that type — no need to re-save each one.

### Fixed
- **New custom fields no longer silently ignored by data quality.** A field added to a card type used to default to a weight of 0, which quietly excluded it from the completeness score until an admin noticed the obscure weight box and bumped it. New fields now default to "Normal" and count toward data quality as expected.

## [1.37.0] - 2026-06-02

### Added
- **Admin role impersonation.** Admins with the new `admin.impersonate` permission can now temporarily view the app as a different role (member, viewer, bpm_admin, or any custom role). Open the **View as role…** entry in the user menu, pick a role, and the entire UI + backend permission surface immediately behaves as if you had that role — no need to spin up a test account. A persistent yellow banner at the top of every page shows which role you're acting as and offers a one-click **Stop**. The impersonation lives in the JWT only — your real account is never modified — and every event emitted during the session is audit-stamped with your real user id and the impersonated role key, so reviewers can later answer "who, really, performed this action?".

### Fixed
- **Admin menu is now hidden from non-admin users.** Members and viewers were seeing the **Admin** dropdown in the top navigation even though they couldn't actually save changes — the underlying API calls were correctly rejected, but the menu chrome was confusing. The Settings entry was previously visible to anyone holding `eol.manage`, `web_portals.manage`, `servicenow.manage`, or `turbolens.manage`; it now requires `admin.settings` like the other admin entries, so the entire Admin section disappears for users without a genuine `admin.*` permission. Direct `/admin/*` URLs are also gated server-side-style at the route level — typing one into the address bar lands non-permitted users on an **Access denied** page instead of loading the admin screen.

## [1.36.0] - 2026-05-29

### Fixed
- **Filled in missing UI translations across all languages.** A large backlog of interface strings — concentrated in the Card Detail archive/delete/restore dialogs, the Admin settings / SSO / ServiceNow / compliance screens, EA Delivery, reports, and BPM/PPM — had only ever been written in English and fell back to English in German, French, Spanish, Italian, Portuguese, Chinese, Russian, and Danish. All of these are now properly translated (~530 strings), so switching the interface language no longer leaves stray English labels. Brand names, acronyms, and standard/regulation names (e.g. GDPR, ISO 27001) are intentionally left untranslated.

## [1.35.0] - 2026-05-29

### Added
- **Risk Register Excel import.** The Risk Register now has an **Import** button alongside Export. Download a starter `.xlsx` template, fill in one risk per row, and upload it to create risks in bulk. Owners are matched by email and affected cards by exact name on a best-effort basis (unmatched values are skipped with a non-blocking warning), and a server-side dry-run preview shows exactly what will be created — including any per-row errors and how many rows will be skipped — before anything is written. Rows whose reference already matches an existing risk are skipped (the importer never updates existing risks, so re-importing a previously exported register is idempotent); every other row creates a brand-new risk. Fulfills [#586](https://github.com/vincentmakes/turbo-ea/discussions/586).

## [1.34.0] - 2026-05-29

### Added
- **Recurring todos on cards.** When adding a todo to a card you can now switch on "Repeats" and choose a cadence (every N days / weeks / months / years) — ideal for regular activities like "have this card reviewed every 6 months". Completing a recurring todo automatically spawns the next occurrence on the calendar-correct due date. Far-future occurrences stay quietly "scheduled" (hidden from your open list and the nav badge, no notification) until a configurable lead-time window opens, then surface as a normal todo; you can also activate one early. The Tasks page gains an **Upcoming** filter so you can always see your scheduled recurring pipeline. Reuses the recurrence engine built for risk mitigation tasks. Fulfills [#588](https://github.com/vincentmakes/turbo-ea/discussions/588).

### Fixed
- **Todo nav badge now counts only todos assigned to you.** Previously it also counted open todos you created for other people, inflating the number above what your Tasks list actually shows. The badge now matches the dashboard's open-todos list and the "Assigned to me" tab.

## [1.33.0] - 2026-05-28

### Added
- **"New activity" dot on Card Detail tabs.** When you revisit a card, tabs whose data has changed since your first visit now carry a small dot next to the label, so you can tell at a glance whether Comments, Stakeholders, Resources, Risks, or the Card tab itself has anything new. The dot is suppressed on first-ever visits to a card (nothing is "new" if you've never looked before), suppressed for events you authored yourself (your own changes never dot themselves), and stays visible for the entire visit — including on the Card tab you land on — only clearing on the *next* visit after you've actually been there. Fully client-side — a per-card first-visit baseline and per-tab "last seen" timestamps live in `localStorage`, flushed on unmount / `beforeunload`, capped to the 200 most-recently-opened cards via LRU eviction — and re-uses the existing `GET /cards/{id}/history` endpoint without any backend or schema changes. The History tab itself is intentionally never dotted (it's the audit log of everything). Fulfills [#607](https://github.com/vincentmakes/turbo-ea/discussions/607).

## [1.32.0] - 2026-05-28

### Added
- **Admin setting to disable card file uploads.** A new **File uploads** toggle in **Admin → Settings → Modules** lets administrators turn off the binary-file upload feature on cards for tenants that prefer to keep documents in an external DMS (SharePoint, Confluence, …) and link to them by URL. When disabled, the **Upload File** button and dialog disappear from the Card Detail → Resources tab and `POST /cards/{id}/file-attachments` returns HTTP 403; existing attachments stay visible and downloadable so admins can clean up, and URL document links continue to work unchanged. The flag ships **on** for existing installs and is stored in `app_settings.general_settings.fileUploadsEnabled`; exposed via `GET/PATCH /settings/file-uploads-enabled` and `GET /settings/bootstrap`.

## [1.31.0] - 2026-05-28

### Added
- **Danish (Dansk) locale across UI, metamodel, and documentation.** Adds `da` as the ninth supported language. Frontend i18n carries Danish translations for all 14 namespaces (admin, auth, bpm, cards, common, delivery, diagrams, grc, inventory, nav, notifications, ppm, reports, validation); the built-in metamodel seed (`seed.py`) gets Danish strings on every card type, subtype, field, section, option, and relation type / reverse label; the backend's enabled-locales allow-list (`settings.py`) accepts `da`; and the MkDocs user manual builds a full `/da/` site with translated nav, glossary, getting-started, beginners-guide, guide/, admin/, and reference/ pages. Existing installs see Danish appear in the locale picker on next deploy without a backfill migration — the seed-only metamodel translations are additive and fall back to English for any drift. Screenshots remain English in this pass.

## [1.30.6] - 2026-05-28

### Fixed
- **Inventory filter sidebar now shows card types added after the page was loaded.** Importing a snapshot via the migration importer (or any flow that creates a new card / relation type via the admin) landed the new rows in the backend metamodel but the in-memory snapshot cached by `useMetamodel` was never invalidated — so the Inventory page's filter sidebar (and CreateCardDialog, report axes, every other consumer) silently kept showing the old built-in list until the user did a hard browser refresh. `MigrationAdmin` now drops the cached snapshot via a new top-level `invalidateCache()` export on `useMetamodel`, and the hook broadcasts the fresh snapshot to every mounted consumer in the same tick — no remount required. The same broadcast retroactively improves `MetamodelAdmin`'s existing `refresh()` call (manually re-categorizing an imported type to a standard EA layer now also flows live).
- **Migration importer no longer crashes when a source export contains a relation type whose native name exceeds 100 characters.** The bug surfaced as a `StringDataRightTruncationError` against `value too long for type character varying(100)` and aborted the whole import — first in the staging layer, then (once staging was fixed) in the apply layer. Three columns doubled as catch-alls for free-form source-derived type keys but were still sized for short TEA-controlled keys: `staged_records.card_type_key` (migration 097), and `relation_types.key` / `relation_types.label` / `relation_types.reverse_label` / `relations.type` (migration 098). All are now `TEXT`, mirroring the precedent set by migration 095 for `source_id`. Source-agnostic — every current and future migration adapter (LeanIX today; Ardoq, HOPEX, BiZZdesign, Avolution Abacus, …) inherits the headroom without touching adapter code. Card-type-key columns elsewhere stay at `VARCHAR(100)` because adapters always map source card types to short TEA-controlled keys via `TYPE_MAPPING`.

## [1.30.5] - 2026-05-28

### Fixed
- **GRC → Decisions: Title field in the *Add new Decision* dialog no longer clears on every keystroke.** Opening the create-ADR dialog from the GRC Governance panel made it impossible to enter a title — each keystroke was immediately wiped. The dialog's reset-on-open `useEffect` had `preLinkedCards` in its dependency array, and `DecisionsPanel` (the only caller that doesn't pass that prop) hit the default `= []`, which produced a fresh array on every parent render. Each keystroke re-rendered the parent, the new `[]` looked like a changed dep, and the effect re-fired `setTitle("")`. The dep array now reads `[open]` only, so the reset fires once per open-transition as intended. Fixes [#618](https://github.com/vincentmakes/turbo-ea/issues/618).

## [1.30.4] - 2026-05-26

### Changed
- **Migration "Map imported fields" tab now reads the auto-mapped column list from the source adapter.** The info banner at the top of the metamodel-field tab used to enumerate LeanIX-specific column names (`displayName`, `qualitySeal`, …) directly in the React tree. Future Ardoq / HOPEX / BiZZdesign adapters would have had to either ship those LeanIX names or carry a frontend patch. The list now lives on each `MigrationSource` adapter as an `auto_mapped_columns: tuple[tuple[str, str], ...]` table and is returned by `GET /migration/{id}/field-mappings`, so the frontend renders whatever the adapter declares. LeanIX continues to declare the same eight columns as before — no behavioural change for existing users.
- **User-manual migration page brought in sync with the new admin UI.** The "Platform migration" page (`docs/admin/migration.md` plus all 7 locale variants) now documents the per-tab filter pills, the resolved card-name column on the Cards tab, the conflict-reason text in the Note column, the per-field mapping selector (with the four outcomes: new custom field / map to TEA field / map to lifecycle phase / skip), the read-only "auto-mapped core columns" banner, the pre-apply conflict warning + confirmation dialog, the dedicated `conflicts` chip in the post-apply result, and the LeanIX Full Snapshot vs GraphQL CSV email-delimiter behaviour. Text-only update — screenshots stay deferred until the screenshot script is re-run as a batch.

## [1.30.3] - 2026-05-26

### Changed
- **Multi-select fields on Card Detail are now obvious to use.** The previous editor opened a plain dropdown with no indication that multiple values could be chosen, no marker on already-selected options, and chips that couldn't be removed without re-opening the dropdown. Each option in the dropdown now shows a checkbox (so multi-select is visually obvious and currently-picked options are flagged), the selected-value chips on the closed control are coloured per the option's metamodel color and carry a delete (✕) button so a value can be removed in one click without re-opening the menu, and an empty editor shows a "Select one or more…" hint instead of a blank box. New i18n key `common:labels.selectMultiple` added in all 8 supported locales.

## [1.30.2] - 2026-05-26

### Fixed
- **Picking a color in the metamodel field editor no longer locks the main Save button.** When adding a Multiple Select field, clicking **Save** inside the per-option color picker could leave the surrounding "Add field" dialog's main Save button greyed out — making it impossible to commit the new field. The shared `ColorPicker` component's internal Save / Cancel buttons now explicitly carry `type="button"` (pinned against HTML's `type="submit"` default) and the click handlers call `preventDefault()` + `stopPropagation()` before mutating state, so the click is fully scoped to "set the color and close the popover" and cannot leak to the parent dialog. The same isolation also applies to clicks on recent-color swatches and on the trigger swatch itself. Saving a color now does just that — save a color. Fixes the second issue raised on [#611](https://github.com/vincentmakes/turbo-ea/issues/611).

## [1.30.1] - 2026-05-26

### Fixed
- **Custom select-field options now show the label, not the key.** When an admin added a new `single_select` or `multiple_select` field via the metamodel admin UI, the rendered chips on cards, in the inventory grid, in the inventory filter sidebar, on the create-card dialog, on public web portals, and in survey responses all displayed the option's internal `key` instead of the user-entered `label`. The shared `useResolveLabel` helper was being called with `opt.key` as the fallback, but admin-created options carry no `translations` map — so the fallback was always returned. Every render site now uses `opt.label || opt.key` as the fallback. The inventory grid additionally gained a `cellRenderer` for `multiple_select` columns, which used to fall through to the default value-getter and render the raw array of keys. Fixes [#611](https://github.com/vincentmakes/turbo-ea/issues/611).

## [1.30.0] - 2026-05-26

### Added
- **Map imported fields to existing Turbo EA fields during platform migration.** The migration detail dialog now shows a "Map imported fields" panel after parsing a snapshot. For every source-platform custom field, the admin can pick a target Turbo EA built-in field (e.g. route LeanIX's `criticality` onto the `Application` card's `businessCriticality`) — or mark it as "do not import" — instead of always landing the value as a brand-new attribute under the synthetic "Imported from …" section. The dropdown also exposes the five standard **lifecycle phases** (`plan`, `phaseIn`, `active`, `phaseOut`, `endOfLife`) as targets, so a LeanIX custom date column like `lxVendorLifecycle:endOfLife` can be routed onto the card's standard lifecycle slot — with the value auto-coerced to `YYYY-MM-DD` (strips the `T00:00:00` suffix that LeanIX writes for datetime cells; unparseable values are dropped so they don't corrupt the lifecycle map). New `GET`/`PUT /migration/{id}/field-mappings` endpoints back the panel; the apply pipeline rewrites attribute keys per the mapping and skips materialising the metamodel field when an admin remapped it onto an existing target.

### Fixed
- **LeanIX subscriptions now split correctly on the Full Snapshot export.** LeanIX's "Administration → Export → Full Snapshot" delimits emails inside `subscriptions:<RoleType>[:<RoleName>]` cells with `;`, while the GraphQL CSV export uses `,`. The parser only handled `,`, so a cell like `john.doe@example.com;jane.doe@example.com` landed as one bogus user with that combined string as its email. The splitter now accepts either delimiter, and the staging pass refuses to create users whose email is malformed (no `@`, or an unsplit delimiter slipped through) — those rows surface as `conflict` in the preview so the admin can fix the source export instead of getting a broken account.

## [1.29.3] - 2026-05-26

### Fixed
- **Pinning the dashboard's Admin tab now persists.** Clicking the pin icon on the Admin tab used to silently fail with a `422 Unprocessable Entity` because the backend's `PATCH /users/me/ui-preferences` validator only accepted `"overview"` and `"workspace"` — `"admin"` was never added when the Admin tab shipped in [#528](https://github.com/vincentmakes/turbo-ea/pull/528). The frontend swallowed the error in an empty `catch {}`, so the user got no feedback. The validator now accepts all three tabs, and the failure path logs to the console instead of being silent. Fixes [#606](https://github.com/vincentmakes/turbo-ea/issues/606).

### Security
- **Pinned away from `fastapi 0.136.3` (MAL-2026-4750).** Upstream silently added an undocumented `fastar` dependency to fastapi's `[standard]` optional-deps group — a typosquat-shaped namespace-abuse vector that gives whoever controls `fastar` on PyPI code execution at install time on every fresh `pip install "fastapi[standard]"`. Turbo EA's backend uses `fastapi[standard]` indirectly via `uvicorn[standard]` / dev tooling, so the safest move is to cap the dep. `backend/pyproject.toml` now reads `fastapi>=0.115.0,!=0.136.3`; pip resolves to `0.136.1` (last clean release). Will be re-evaluated when a clean upstream version ships.

## [1.29.2] - 2026-05-25

### Fixed
- **LeanIX import no longer fails on large tenant exports.** Composite staging ids built from a fact sheet uuid plus a long role name, email, or document name (subscriptions, documents, tag groups) used to overflow the 255-char `source_id` column and abort the parse job with a `value too long for type character varying(255)` error. The migration staging tables now use `TEXT` columns, so any future source adapter (Ardoq, HOPEX, BiZZdesign, …) inherits the headroom without revisiting the schema. Fixes [#599](https://github.com/vincentmakes/turbo-ea/issues/599).

## [1.29.1] - 2026-05-25

### Security
- **Pinned the `frontend` and `nginx` (edge) images past CVE-2026-42945 ("NGINX Rift").** The previously-unpinned `FROM nginx:alpine` lines in `Dockerfile` resolved to whatever the moving tag pointed at, which today is still nginx 1.30.0 — vulnerable to a critical heap buffer overflow in `ngx_http_rewrite_module` disclosed and actively exploited in May 2026. Both stages now pin to `nginx:1.30.1-alpine`, the upstream stable-branch fix. Turbo EA's stock nginx configs (`nginx/default.conf`, `frontend/nginx.conf`) don't use the `rewrite` / `if` / `set` directives that trigger the bug, so a deployed stock install was not directly exposed — but the vulnerable binary was still shipped, and one config edit away from being reachable. Patch-only, no behavioural change.
- **Closed the detection gap that let "NGINX Rift" slip past CI in the first place.** Three additive changes to the security pipeline:
  - **Dependabot now tracks Docker base images** (`.github/dependabot.yml`). When upstream ships a patched nginx / python / postgres / node / alpine-git tag, Dependabot opens a security PR automatically — same security-only strategy already used for `pip` and `npm`.
  - **Trivy is now blocking on CRITICAL findings** in `.github/workflows/docker-publish.yml`. A new gate step fails the publish on any unallowlisted CRITICAL CVE; the existing HIGH + CRITICAL scan stays as observe-only and continues feeding the Security tab. HIGH will be flipped to blocking once the existing backlog is drained.
  - **New daily scan of published `:latest` manifests** (`.github/workflows/security-scan-published.yml`). Re-scans the live GHCR images every day at 06:00 UTC so CVEs disclosed *after* the last image build no longer go unnoticed during code-quiet weeks. Also surfaces unfixed advisories (`ignore-unfixed: false`) for early warning before upstream patches land.
- **Added Docker Scout as a second-opinion scanner** alongside Trivy in both the publish and daily-scan workflows. Different vuln DB, different blind spots — findings flow to the Security tab under a separate SARIF category so duplicate CVEs are clearly de-duped. Observe-only initially (`exit-code: false`); will be flipped to blocking once the overlap with Trivy is characterised.

## [1.29.0] - 2026-05-23

### Added
- **AI agents can now safely write to your EA inventory at scale, with full undo.** The MCP server gains a complete audit + safety stack so an AI assistant (Claude Desktop, custom connector) can act on the IT landscape without becoming a liability:
  - Every write opens a **mutation batch** — a stable audit handle that ties together every card, relation, comment, diagram, ADR, risk and stakeholder change a single AI call made. Admins (and the agent itself, via the new `get_change_history` tool) can reconstruct the full per-event diff of a commit from one id.
  - Large commits (>20 rows by default) require a **confirmation token** issued by the prior dry-run. The agent must show you the preview, you decide whether to commit, then the token is echoed back. The token expires after 15 minutes so a stale preview cannot be replayed silently hours later.
  - **One-click rollback.** A new `rollback_batch` tool reverses an entire batch — deleted cards come back, updated fields restore their old values, created relations are removed. Refuses if a later batch touched the same entities (with a clear conflict list); admins can `force=true` to override. The rollback is itself audited, so the timeline shows the full causal chain rather than erasing history.
  - **Stricter writes optional.** AI tools can ask the backend to reject unknown attribute keys instead of silently storing them, so an LLM that hallucinates a field name surfaces an actionable error with the valid key list instead of writing data that never renders in the UI.
- **Eleven new things AI assistants can do on your behalf** (all default to a dry-run preview):
  - **Update many cards in one call** with a clear before/after diff per row.
  - **Archive cards (soft delete)** with a per-card cascade preview so you can see the blast radius (orphaned relations, cascaded children) before committing. Hard delete is intentionally not exposed.
  - **Create / update / sign Architecture Decision Records.**
  - **Create / update Risk Register entries**, optionally linking them to the affected cards.
  - **Move a card through approval or lifecycle phase** (Draft → Approved, Active → Phasing Out, etc.).
  - **Post a comment on a card** as a non-destructive way for the agent to leave a reviewable note.
  - **"What breaks if I retire this app?"** — a new impact-analysis tool walks the relation graph up to three hops out and returns the dependent apps, interfaces, data objects and processes grouped by depth.
  - **Create Statement of Architecture Work** documents.
  - **Assign or remove stakeholders** in bulk.
  - **List, view and update DrawIO diagrams.**
- **Graceful "click to finish" workflow for restricted actions.** When an AI assistant tries to sign an ADR, approve a card, or sign a SoAW but the user it's acting as doesn't have permission, the tool no longer errors. Instead it returns a deep-link to the right Turbo EA page (`/ea-delivery/adr/{id}?action=sign`, `/cards/{id}?tab=approval`, `/ea-delivery/soaw/{id}?action=sign`) where a single click opens the matching dialog ready to sign — exactly mirroring the existing draft → submit → approve pattern used for BPMN diagrams.
- **`PATCH /cards/bulk` now supports `dry_run`** and returns a per-row before/after diff (mirrors the existing `POST /cards/bulk-create` behaviour). Used by the new `update_cards_bulk` MCP tool but also available to anyone calling the REST API directly.
- **Admin → Settings → Audit log.** New admin tab renders the mutation-batch ledger: every recent batch with its actor, tool, origin (`mcp` / `web` / `api`), status, and an expandable per-event diff. AI-driven batches are highlighted; web-UI / API batches are listed alongside for context. Each committed batch carries a **Roll back** button that opens a confirm dialog showing the inverse-op plan + any unsupported events; if a later batch touched the same entities, the dialog surfaces the conflict list and offers a `force` toggle. Replaces the previous "query the API directly" workflow for inspecting and reversing MCP-driven writes. **Auto-batches for non-MCP writes**: `event_bus.publish` lazy-creates a mutation batch on the first event of any request that didn't open one (web UI, direct API), so every mutating write — not just MCP — lands in the audit log with the same actor / origin / tool / event metadata. MCP requests are unaffected (their wrapper always opens an explicit batch).
- **Audit trail picks up two new signals.** Every event in the audit log can now be filtered by **batch id** (which call changed this?) and **origin** (`mcp` / `web` / `api`) so admins can see, at a glance, which writes came from an AI agent vs the web UI vs a direct API integration. Available via `GET /api/v1/mutation-batches`. Endpoint paginates with the standard `{items, total, page, page_size}` envelope (default page size 50, max 200).
- **Audit-log retention** keeps the most recent 15 days of mutation batches. An hourly background loop purges anything older — events under purged batches keep their rows (the per-card History tab is unaffected), the batch handle just goes away. Tune via the new `MUTATION_BATCH_RETENTION_DAYS` env var.
- **Audit-log skiplist** keeps the log signal-dense. `notification.*` publishes (which fire once per recipient per relevant write) no longer auto-create batches — the underlying card/relation/ADR write that triggered them is already captured. Reserved `kpi.*` and `event.stream.*` for future per-user UI-state events.
- **Audit-log table** now paginates on the server side with an MUI `Pagination` footer and a Per-page selector (25 / 50 / 100 / 200). Toolbar shows "showing X–Y of Z" and a 15-day retention chip; both surface the new behaviour without admins having to ask.

### Changed
- **MCP tool annotations.** All 47 MCP tools now declare whether they're read-only, destructive, or idempotent. MCP clients (Claude Desktop, Inspector, custom UIs) use these hints to surface destructive actions with appropriate UI treatment.
- **Three new env vars** (all optional, sensible defaults): `MCP_BATCH_CONFIRMATION_THRESHOLD` (default 20), `MCP_REQUIRE_DRYRUN_FIRST` (default true), and the existing `MCP_WRITES_ENABLED` kill switch now disables all 16 write tools (was 5).

## [1.28.0] - 2026-05-23

### Changed
- **Platform-migration importer is now source-pluggable.** The LeanIX-only importer was refactored into a pluggable adapter pattern so additional source platforms (Ardoq, Mega HOPEX, BiZZdesign, Avolution Abacus, …) slot in as self-contained modules without schema churn or pipeline rewrites. The upload dialog now exposes a **Source platform** picker (single option today — SAP LeanIX — populated from a new `GET /api/v1/migration/sources` endpoint). DB tables renamed to source-neutral names (`migrations`, `staged_records`, `migration_identity_map`) with a new `source_type` discriminator column; identity-map uniqueness widened to `(source_id, entity_kind, source_type)` so the same external id can legitimately exist across sources. HTTP routes moved from `/migration/leanix/*` to `/migration/*` with `source_key` carried on the upload form. The `admin.migrate` permission and end-to-end behaviour for LeanIX imports are unchanged. CLAUDE.md documents the adapter contract and the step-by-step "adding a new source platform" recipe under a new **Platform Migration Conventions** section.

## [1.27.0] - 2026-05-23

### Added
- **MCP artifact upload.** The MCP server now ships five write tools so AI agents can turn artifacts they have in context (spreadsheets, BPMN XML, DrawIO XML, freeform documents, images) into Turbo EA cards, relations and diagrams: `create_cards_bulk`, `resolve_card_refs`, `upsert_relations_bulk`, `create_diagram`, and `import_bpmn` (find-or-create the BusinessProcess card, then save the BPMN diagram). Every write tool defaults to `dry_run=True` — the backend runs every validator and resolver, then rolls back so the agent can show the user a preview before committing. Permissions are enforced server-side via the existing JWT pass-through (`inventory.create`, `relations.manage`, `diagrams.manage`, `bpm.edit`).
- **MCP write-tool guardrails.** Defense in depth on top of dry-run. Per-call size caps (`MCP_MAX_CARDS_PER_CALL=200`, `MCP_MAX_RELATIONS_PER_CALL=500` by default) reject oversized batches before they reach the backend. `upsert_relations_bulk` refuses `action: "delete"` ops by default — flip `MCP_ALLOW_RELATION_DELETE=true` to opt in. A `MCP_WRITES_ENABLED=false` kill switch disables all five write tools without a code redeploy. Every MCP-driven backend request carries an `X-Turbo-EA-Origin: mcp` header that is mirrored into the audit-log payload as `origin: "mcp"`, so admins can filter AI-agent writes out of the timeline separately from web-UI actions.

### Changed
- `POST /cards/bulk-create`, `POST /relations/bulk`, and `PUT /bpm/processes/{id}/diagram` accept an optional `dry_run: bool = false` field; when true, the handler validates and reports the would-be outcome, then rolls back. Event-bus publishes are gated on `not dry_run`.

## [1.26.2] - 2026-05-23

### Fixed
- **SSO login no longer blocked by Cloudflare-fronted OIDC providers.** The JWKS fetch used during id_token verification now sends an explicit `User-Agent` header instead of the stdlib `Python-urllib/x.y` default, which was being 403'd by Cloudflare Bot Fight Mode and similar WAFs in front of providers like Authentik. Token exchange succeeded but signature verification failed with `HTTP Error 403: Forbidden` from the JWKS endpoint; sign-in now completes against the same providers.

## [1.26.1] - 2026-05-22

### Added
- **One-click «Observe this card».** A new toggle in the card-detail More Actions (⋮) menu lets any user with view access on a card add themselves as Observer in a single click — no more tab → Add Stakeholder → search-for-yourself. The menu item only appears when the card type defines an active Observer role, and toggling off cleanly removes the stakeholder row. Carved out from the regular create-stakeholder flow so even viewers without `stakeholders.manage` can follow cards (#580).

### Changed
- **«Invite User» button renamed to «Create user».** The button and dialog on Admin → Users & Roles now reflect the primary action — sending an invitation email remains an optional checkbox on the same dialog. Affects all eight supported languages and the user-manual workflow (#585).

## [1.26.0] - 2026-05-22

### Added
- **Multi-line text custom field type.** Card-type fields configured in **Admin → Metamodel → {type} → Fields** now offer a **Multi-line Text** option alongside the existing single-line **Text**. Rendered as an auto-growing text area (3–10 rows) on card edit, preserves newlines in read-only display, and opens in AG Grid's large-text popup editor when edited from the Inventory grid. Matches the long-form input behaviour of the built-in description field for custom narrative attributes (#591).

## [1.25.1] - 2026-05-22

### Fixed
- **User import respects «send invites» checkbox.** Importing users via Admin → Users & Roles with the *send invites* box unchecked no longer flags the new accounts as **Invited** and no longer adds them to the pending invitations list — regardless of whether SSO is enabled. The role is stored on the user row, so SSO sign-in still picks up the right role on first login (#584).
- **User import honours the `auth_provider` column without trafficking in passwords.** The user-import sheet's `auth_provider` column (`local` or `sso`) is now forwarded to the backend, so a row tagged «local» lands as a local account even in SSO-enabled tenants (and a row tagged «sso» lands as SSO regardless). The `password` column is **no longer accepted** from the sheet — local users are created with a single-use setup token, the invite email carries the `/auth/set-password` link, and the user picks their own password. Local rows without an invite email are rejected (the setup link has no channel to travel through). The import dialog flags any password column in the sheet with a clear warning (#584).
- **Application Title applied on public pages.** The browser tab title now shows the admin-configured Application Title on every public route — Web Portals (`/portal/:slug`) and the public auth pages (set-password, forgot/reset-password, SSO callback) — instead of the static «Turbo EA» fallback. Title-sync was hoisted to the App root so the next public page someone adds inherits the same behaviour automatically (#590).

## [1.25.0] - 2026-05-22

### Added
- **Workspace → My roles: look up another user.** The "Cards I Have a Role In" section on the Workspace tab of the home dashboard now offers a small person-search picker (visible to anyone with `stakeholders.view`, which is most roles by default). Pick a user and the section refetches with `GET /cards/my-stakeholder?user_id={id}`, then re-renders in the same role-grouped layout but for that user. Section title flips to "Roles held by {name}"; the close icon reverts to your own roles. Answers "who owns what?" without leaving the dashboard.
- **Admin → Stakeholder directory widget.** A new full-width widget at the bottom of the Admin-dashboard tab lists every card type that has at least one stakeholder, expandable to reveal its roles and the users who hold each role with the number of cards they cover. Each user chip itself is clickable to expand its card list inline (no extra round-trip — the cards ride along in the directory payload). A top-of-widget text filter narrows the tree by stakeholder name or email and auto-expands the matching card types. Backed by a new `GET /reports/stakeholder-directory` endpoint (gated on `admin.users`) that returns the full (card type → role → user → cards) tree in one round-trip.
- **Stakeholder hover popover.** Hovering any stakeholder display in the UI opens a small popover showing that user's role-grouped stakeholder portfolio. Lit up on the Stakeholders tab of every card, on the Risk Register's Owner column, and on the Risk Detail page (owner chip). Fetches once per user per session (module-level cache), reuses the existing `/cards/my-stakeholder?user_id=X` endpoint, and links each card in the popover back to its detail page.

## [1.24.1] - 2026-05-21

### Fixed
- **BPMN templates restored in Docker builds.** Selecting a non-blank starter template (Simple Approval, Order to Cash, Procure to Pay, Hire to Retire, Incident Management) from a Business Process card's **Process Flow → New draft from template** flow now creates the full template content. The `bpmn_templates/` directory was missing from the runtime image, so the backend silently fell back to a blank stub containing only a Start event (#581).

## [1.24.0] - 2026-05-19

New **Platform Migration (LeanIX)** importer turns a complete LeanIX workspace into Turbo EA cards, relations, tags, stakeholders, documents, comments, and a full custom metamodel in one staged, reviewable operation. Accepts the LeanIX **Full Snapshot** xlsx workbook (Administration → Export → Full Snapshot in LeanIX) and lands every tenant customisation (custom card types, fields with full enum lists, relation types, hierarchy, lineage) end-to-end without a manual remap step.

### Added
- **LeanIX importer foundations.** New admin section at **Settings → Migration**, gated by a new `admin.migrate` permission (admin role only by default). Upload a LeanIX snapshot, the parser stages every entity into `leanix_staged_records` for review, and a single click runs the dependency-ordered apply pipeline. Idempotent re-runs via the new `leanix_identity_map`. Surfaces three new tables (`leanix_migrations`, `leanix_staged_records`, `leanix_identity_map`) — Alembic `091_add_leanix_migration` + `092_widen_leanix_id_columns`. Permission, model, schema, service, apply, and HTTP layers split across `app/services/leanix_*` and `app/api/v1/migration.py`.
- **Two snapshot formats, auto-detected.** The importer accepts **(a)** the LeanIX **`.xlsx` Full Export** any user can produce via *Reports → Full Export* (no admin access required) — one sheet per fact-sheet type, one sheet per relation type, plus `TagGroups`, `Tags`, `Documents`, `Comments`, `Types`, and the `ReadMe` reference; and **(b)** the gzipped **JSON Workspace Snapshot** admins produce via *Administration → Workspace → Conduct a Data Snapshot*. `parse_snapshot_path` sniffs the leading bytes (ZIP magic `PK\x03\x04` for xlsx, gzip magic `\x1f\x8b` for JSON) and routes to the right parser regardless of the file extension — a misnamed file still imports.
- **xlsx parser (`leanix_xlsx_parser.py`).** Reads the multi-sheet workbook and emits the same `LeanixSnapshot` dataclass as the JSON parser, so the staging + apply pipeline is unchanged. Relation rows that reference endpoints by `(displayName, factSheetType)` resolve via a per-type lookup built during the fact-sheet pass; `childParentRelation` rows fold into `Card.parent_id`; subscriptions split per-role into `Stakeholder` rows; tag columns formatted as `tags:<GroupName>` resolve back to `Tag` UUIDs via the workbook's `Tags` sheet.
- **ReadMe sheet read as the authoritative field reference.** `_parse_readme()` ingests the workbook's first sheet — LeanIX's per-FS-type field catalogue — and lifts the complete enum constraint (`Possible values: one of A, B, C.`), the LX data type (`String` / `Integer` / `Percent` / `Datetime` / `Boolean` / `String list`), and the mandatory flag for every column. Resolution order in `_synthesize_metamodel`: per-type ReadMe entry → "All Fact Sheet types" ReadMe entry → in-data `Types` sheet enum → text default. Result: fields like `currentMaturity` land as a single-select with all five values (`adHoc, repeatable, defined, managed, optimized`) even when the data only uses one; `lxDoraCyberSecurityMeasures` correctly types as a 12-value multi-select.
- **Relation-type map covers both LeanIX naming conventions.** `LX_TO_TEA_RELATION` carries the concise xlsx form (`applicationITComponentRelation` → `relAppToITC`, `processBusinessCapabilityRelation` → `relProcessToBC`, `projectObjectiveRelation` → `relInitiativeToObjective`, …) alongside the existing `rel*To*` GraphQL form, so both export shapes route to the same Turbo EA relation key. The LeanIX-specific provider/consumer split on interfaces folds into a single Turbo EA edge.
- **Custom card types auto-created end-to-end.** Every LX fact-sheet type not in `LX_TO_TEA_TYPE` (e.g. `ESGCapability`, `Server`, `System`, `TechPlatform`, `TechnicalStack` on the LeanIX shipped sample) is surfaced as a synthetic `metamodel_type`; `stage_cards` routes the affected cards to the about-to-be-created key, and the `metamodel_type` apply pass creates the new `card_types` row first so the card pass actually inserts those cards in the same migration instead of dropping them as `conflict`.
- **Custom relation types auto-created end-to-end.** The xlsx parser records every distinct relation type observed with its endpoint FS types and emits a synthetic `MetamodelRelationType`. `stage_metamodel` filters out names already mapped, translates endpoint LX types through `LX_TO_TEA_TYPE` (`UserGroup → Organization`), and stages a `metamodel_relation_type` row. `stage_relations` routes previously-unmapped LX relation types to the about-to-be-created TEA key, so the `metamodel_relation_type` apply pass creates the new `relation_types` row just-in-time and the relations land in the same migration — no manual remap step required.
- **Tenant card types default to hierarchical + lineage.** New non-built-in card types are created with `has_hierarchy=True` and `has_successors=True`. LeanIX models both natively for every fact sheet (`childParentRelation` and `*SuccessorRelation` edges), so the imported data carries them; without these flags the CardDetail UI hid the hierarchy and lineage sections even though the parent_id and successor relations were correctly populated in the DB.
- **Twelve-pass apply pipeline.** Cards (parent-first topological order), tag groups, tags, card-tag joins, relations, subscriptions (with users auto-created as deactivated `is_active=false`), documents (URL only — binaries aren't in the snapshot), comments (replies flattened to top-level), metamodel types, metamodel fields, and metamodel relation types, each running in its own savepoint so a single failing row doesn't poison the rest of the import. Status moves through `applying → applied` (or `failed` if the error threshold is crossed).
- **Tenant-custom fields land in an "Imported from LeanIX" section** on the target card type's `fields_schema` automatically — Application picks up 92 LeanIX fields, ITComponent 37, Provider 30, and so on. Existing built-in card types are enriched in place; net-new tenant types come with their fields pre-attached.
- **`include_archived` upload toggle** lets admins opt-in to importing LeanIX-archived fact sheets (skipped by default). Archived cards land with Turbo EA `status='ARCHIVED'`.
- **Error report CSV.** `GET /migration/leanix/{id}/errors.csv` returns a flat list of every staged row that failed apply (kind / leanix_id / type / action / error), accessible from a **Download error report** button on the migration detail dialog.
- **Applied migrations are deletable.** `DELETE /migration/leanix/{id}` now accepts `applied` status alongside the existing terminal states — required for the "I deleted the imported cards and want to redo this" workflow, which would otherwise hit the file-hash idempotency lock on re-upload.
- **Full user manual.** New `docs/admin/migration.md` (English) + all seven locale variants (`de`, `es`, `fr`, `it`, `pt`, `zh`, `ru`), wired into the mkdocs nav with translated labels. Covers both export formats, the workflow, the import/skip matrix, the ReadMe sheet's role, what does not get imported, idempotent re-runs, and limitations.

### Fixed
- **Identity-map self-heals on dangling pointers.** `_resolve_existing_card` now drops `leanix_identity_map` rows whose `target_id` no longer matches an existing card, so a manual or bulk card deletion outside the importer no longer leaves ghost mappings that block the next import.
- **Identity-map refresh on `skip` cards.** `_apply_card_pass` upserts the identity-map row even when a card is in `action=skip` (already exists with no diff). Without this, a re-import after an identity-map wipe left every downstream pass (relations, card_tag, subscription) with unresolvable endpoints because the existing card had no LX-id mapping.
- **500 on apply trigger.** `apply_migration_endpoint` now calls `await db.refresh(m)` after `await db.commit()` — previously the commit expired every attribute on the migration row and the trailing `_migration_to_out(m)` triggered a synchronous lazy-load that throws `MissingGreenlet` in the async session.
- **`leanix_id` column too narrow.** Alembic migration `092_widen_leanix_id_columns` raises `leanix_staged_records.leanix_id`, `leanix_staged_records.parent_leanix_id`, and `leanix_identity_map.leanix_id` from `VARCHAR(64)` to `VARCHAR(255)`. The synthetic composite keys the staging code generates for card-tag joins (`{fs_uuid}:{tag_uuid}`), subscriptions (`{fs_uuid}:{role_type}:{role_name}:{email}`), and comments overflowed the original limit.
- **Comment id collisions.** Synthetic xlsx comment ids now use a deterministic MD5(12-hex) hash over `(fs_id, ts, author, sheet_index, reply-flag, body)` instead of a 16-bit hash. The previous truncation gave only 65 536 buckets and Python's process-randomized `str.hash()` made the ids non-stable across runs; two distinct comments at the same `createdAt` second collided.
- **Tenant-custom fields lost after the first one per type.** `_apply_metamodel_field_pass` calls `flag_modified(ct, "fields_schema")` after appending each new field. Without it, SQLAlchemy compared the JSONB column by identity and the in-place dict mutation was invisible — only the first of 92 Application fields ever landed in the `Imported from LeanIX` section.
- **Subscriptions land per typed role + deduped bare aggregate.** Each `subscriptions:<RoleType>:<RoleName>` column produces one `Stakeholder` row; the bare `subscriptions:<RoleType>` aggregate column only emits rows for emails not already covered by typed columns, so importing both flavours doesn't double-stage.
- **Successor / predecessor direction is flipped on import.** LeanIX models `*SuccessorRelation` as "X has successor Y" (`from` = older card); Turbo EA's matching `rel*Successor` edge is the opposite — `source succeeds target` (source = newer card). Importing `from → to` straight into TEA's `source → target` put predecessors under "Successors" on the CardDetail lineage view and vice-versa. The staging service now swaps source/target whenever the LX relation type is in a small `LX_FLIP_DIRECTION` set covering every successor edge (all FS types, both xlsx and GraphQL naming). The apply pass and the frontend stay unchanged — the data lands in the right direction at staging time so the admin preview also shows it correctly.

## [1.23.1] - 2026-05-19

### Added
- **Back-to-top arrow on the Card Detail page.** Long card pages (description + lifecycle + custom sections + hierarchy + relations + stakeholders + comments + todos + history) now show a floating arrow at the bottom-right after scrolling past ~300 px; one click smoothly returns to the top. Matches the existing pattern used on the reference catalogue pages.

### Fixed
- **Custom relation labels now show on card detail.** Creating a custom relation type with a human label (e.g. "manages") used to render the relation **key** (e.g. `myCustomRelation`) on the Card Detail page when the relation had no per-locale translations. The fallback chain now uses the configured `label` / `reverse_label` before falling back to the key, so customs read correctly and built-in relations also resolve correctly in English (the seed only ships German / French / Italian / Spanish / Portuguese / Chinese / Russian translations). [#576]
- **Inventory: Tags column is now editable in grid edit mode and via Mass Edit.** Toggling grid edit mode and clicking a Tags cell opens an inline tag picker (respects per-group single / multi mode and per-type restrictions); changes persist via `POST` / `DELETE /cards/{id}/tags`. The Mass Edit dialog also gains a Tags option with Add / Remove modes for applying or stripping tags across the selection in one go. [#575]

## [1.23.0] - 2026-05-19

LeanIX-style multi-sheet spreadsheet import / export with relations: a single workbook can now round-trip a sub-landscape — cards across any number of types plus the relations between them — without ever exposing UUIDs.

### Added
- **Multi-sheet workbook format.** Inventory exports produce one sheet per card type (Application, Business Capability, IT Component, …), plus an optional `Relations` sheet for relation types that carry attributes (cost, description), plus a `_Meta` sheet with the format version. Mixed-type exports become fully editable in one file.
- **Inline relation columns.** Each card sheet carries a `rel:<relation_type_key>` column for every relation type whose source is that card type. Cell values are **semicolon-separated** target card references — by name when unique, with a `parent_path/name` prefix when needed to disambiguate. Semicolons are used (not commas) because card names commonly contain `,` (e.g. `Acme, Inc.`); the importer accepts the old comma format too for backwards compatibility. Editing a cell in Excel and re-importing creates / deletes the implied relations declaratively.
- **`Relations` sheet for attribute-bearing relations.** Source / target are referenced the same way as inline cells, plus per-attribute `attr_<key>` columns and an `action` column (`upsert` / `delete`) for explicit graph mutations.
- **Bulk endpoints.** `POST /cards/bulk-create` performs server-side topological sort and name-based parent resolution; `POST /cards/resolve-refs` resolves a batch of human-readable references in a single round-trip; `POST /relations/bulk` upserts / deletes relations with cardinality + source/target type validation. Large imports now run in ~N/200 round-trips instead of N.
- **Ambiguity surfaced before any write.** The import preview shows the candidate paths whenever a relation target's bare name matches more than one existing card. Errors block the apply until the user disambiguates by adding the full path.
- **Relation diff chips in the import preview** — "X relations to add", "Y relations to remove" — and matching status chips on the completion screen.

### Changed
- **Sibling-name uniqueness now enforced on every card write.** New cards (single create, bulk-create, rename, reparent) are rejected when they would land at a `(type, parent_id, name)` tuple already occupied by another active card. Matching is case- and whitespace-insensitive to mirror the import resolver. Returns HTTP 409 with a clear detail string; surfaced as a field-level error on the Name input in the Create Card dialog and as an inline error on the card-detail rename path. Application-level only (no DB constraint, no migration) — pre-existing duplicates remain editable on other fields and aren't auto-renamed.
- **`POST /relations/bulk` enforces cardinality.** `1:1` relation types reject a second relation from the same source or to the same target; `1:n` rejects a second relation from the same source. Each row succeeds or fails independently — the rest of the batch is unaffected.
- **Importer matches updates by `(type, parent_path, name)`** when no UUID is supplied, so exports edited in Excel without an `id` column still round-trip cleanly.
- **Exporter sees the full relation graph, not the filtered grid view.** Outgoing relations are now fetched in a single `GET /relations` call and any cross-type target whose card isn't in the export's filtered set is enriched via `GET /cards?ids=` so the `rel:<key>` cells render proper `name` (or `parent_path/name`) references. Workbooks exported under a single-type filter previously came back with every `rel:` cell empty.
- **Importer resolves relation refs server-side.** `validateMultiSheet` now batches every cross-card reference into one `POST /cards/resolve-refs` call, so cards that exist in the database but aren't in the current Inventory filter resolve correctly. Same-batch refs (rows the workbook itself creates) stay client-side as before.

### Fixed
- **`rel:<relation_type_key>` columns on exports no longer come back empty.** A `byId.get(...)` guard in `excelExport.ts` was silently dropping every relation whose target wasn't part of the filtered export set, and a `try { … } catch { return [] }` in the per-source fetch loop was swallowing transient errors. Combined with the new single-call relation fetch, exports are now deterministic and complete.
- **`Relations` sheet rows no longer drop when an endpoint sits outside the export filter.** Same fix applies — endpoints fall back to the embedded `rel.source` / `rel.target` ref when the full card isn't in scope.
- **mypy** no longer reports `Incompatible types in assignment` on `app/api/v1/relations.py` — the inner loop variable was renamed so it doesn't collide with the outer `for rt in rt_by_key.values()` binding.
- **Card names containing `/` round-trip correctly through `rel:<key>` cells.** The exporter used to write unambiguous bare-name refs verbatim, so a name like `SAP S/4HANA` (or `MATLAB/Simulink`, `CI/CD Pipelines`) was emitted as-is and the importer's path decoder split it on `/`. The bare-name path now always runs through `encodePathSegment()` so `/` and `\` survive a round-trip.
- **Importer trusts a valid UUID in the `id` column without requiring the card to be in the loaded grid slice.** Previously, when the Inventory page was filtered to one card type and the user re-imported a multi-sheet workbook, rows in every other sheet failed the `byCardId.has(idCell)` guard and either skipped silently or had their relations queued as "to add" against the wrong source key — producing hundreds of false ops on an unchanged round-trip. Source identification now uses the spreadsheet's UUID as the authoritative key; the grid filter no longer affects which rows the importer can diff.
- **Read-only-field warnings only fire when the user actually changed the value.** Calculated / read-only fields are populated on export, and re-importing them is a no-op against the existing card. The importer no longer emits one "value will be ignored" warning per `(row, calc-field)` on a clean round-trip — only when the supplied value differs from what's already on the card.
- **UUID lookups in the importer are case-insensitive.** Defensive normalisation on every Map key built from a card / relation UUID so a hand-typed or stale uppercase hex character in the spreadsheet can't silently miss the diff.
- **Relations-sheet rows with unchanged attributes are dropped from the diff.** The `Relations` sheet (used for attribute-bearing relations like `relAppToITC` with cost) was queuing every row as `upsert` regardless of whether the live graph already had an identical relation — producing N false "relations to add" on every round-trip of a demo with N such relations. The importer now compares the row's source/target/attributes/description against the existing relation and skips when they match.
- **Import preview no longer flags every existing relation as "to add".** The inline-cell diff used to queue an `upsert` for every target in a cell, including ones that already match a live relation. A no-op round-trip now produces zero ops on the preview; only genuinely new targets count toward "relations to add".
- **`rel:<relation_type_key>` columns no longer raise "unrecognised column" warnings.** The per-sheet legacy validator now skips `rel:` headers (they're handled by the multi-sheet pass) instead of flagging each as unknown — so a workbook with N relation columns no longer spams N warnings per sheet.

## [1.22.2] - 2026-05-18

### Fixed
- **Diagram Insert-Cards dialog no longer truncates the result list.** The dialog and the diagram editor's left card rail used to hard-cap at 200 cards with no way to reach the rest, and selecting two or more card-type chips silently filtered an unfiltered backend page client-side — leaving arbitrary cards inaccessible. Both now use a shared paginated search that talks to the backend with the full type filter and an `IntersectionObserver` sentinel that loads the next page when the user scrolls toward the bottom. ([#569](https://github.com/vincentmakes/turbo-ea/issues/569))

### Changed
- **`GET /cards?type=` accepts a comma-separated list.** Mirrors the existing behaviour of `?status=`. A single value still goes through `==`, multiple values use `IN`. Used by the diagram dialog when more than one card-type chip is selected.

## [1.22.1] - 2026-05-18

### Fixed
- **Custom logo no longer shifts the layout.** A `max-width` is now applied wherever the admin-uploaded logo is rendered — 200 px in the navigation bar (45 px tall) and 280 px on the login page (64 px tall). Very wide images are scaled down instead of pushing surrounding elements off-screen.

### Changed
- **Logo settings — recommended dimensions.** The description under **Admin → Settings → General → Logo** now states the rendered heights and max-width caps, and recommends a ~3:1 horizontal aspect ratio (e.g. 600 × 200 px), translated in all 8 supported languages.

## [1.22.0] - 2026-05-18

Login page customizations: the screen now picks up the uploaded brand logo, admins can override or hide the tagline, add a contact-support help block, and offer a password-reset flow for local accounts.

### Added
- **Login page uses the admin-uploaded logo.** The login screen now reads `/api/v1/settings/logo` (which transparently falls back to the default brand logo when no custom one is uploaded), so the same logo configured in **Admin → Settings → General** appears on the sign-in page.
- **Configurable login tagline.** A new "Login page" section in **Admin → Settings → General** lets admins override the "Enterprise Architecture Management" tagline shown under the logo, or hide it entirely with a toggle.
- **Login help text & contact link.** Admins can add a short plain-text message and an optional contact URL or email below the login form — useful for pointing users at IT support when they can't sign in. Bare email addresses are automatically turned into `mailto:` links.
- **Forgot-password flow for local accounts.** When SMTP is configured, the login page shows a "Forgot password?" link. Users receive an email with a one-hour reset link; the new `/auth/reset-password` page lets them set a new password. The flow is anti-enumeration (the same success screen is shown whether or not the email is registered) and is hidden when SMTP isn't set up. Backed by new `POST /auth/forgot-password`, `GET /auth/validate-reset-token`, and `POST /auth/reset-password` endpoints, all rate-limited to 5 requests/minute.

## [1.21.0] - 2026-05-17

Dashboard "Needs my attention" redesign and a scoped inventory deep-link so the user actually lands on **their** broken cards.

### Added
- **Inventory: "Only cards I'm a stakeholder on" filter** in the filter sidebar, mirrored by a new `mine=stakeholder` query parameter on `GET /cards`. The filter persists with the other inventory filters and is included in saved views.

### Changed
- **Dashboard → Needs my attention** redesigned as a row of compact action cards — severity-coloured icon badge, count, label, and a "Review" affordance per item. Replaces the prior plain Alert + text-link layout.
- **Dashboard → "broken card you're responsible for" link** now deep-links to `/inventory?approval_status=BROKEN&mine=stakeholder` so the inventory matches the dashboard counter. Previously it opened the inventory showing every broken card in the landscape, regardless of ownership.

## [1.20.1] - 2026-05-17

Bug fixes for the Flexible Portfolio report introduced in 1.19.

### Fixed
- **Flexible Portfolio — saving a custom report**: `POST /saved-reports` was rejecting `report_type=flexible-portfolio` with HTTP 400 because the new type was missing from the backend whitelist. Saving now works the same as the Application Portfolio.
- **Flexible Portfolio — losing selections on navigation**: the auto-persist effect on every Portfolio-style report (Application + Flexible) was firing once on mount with the initial defaults — overwriting the user's saved localStorage config in the brief window before the restore effect's state updates flushed. Skip the first run so the saved config is preserved on return.
- **Flexible Portfolio — Group by / Color by not refreshing after picking a new card type post-refresh**: when the user changed the card type after a page refresh, the defaults effect re-ran in the same render cycle with the *previous* card type's data still in state, picking that type's first option for `groupByRaw` / `colorBy`. Once the new fetch resolved, `defaultsApplied` was already `true` so nothing re-corrected it. Now track which card type the loaded `data` belongs to and gate both the defaults- and persist-effects on a match, so they sit out the transition window. The data-fetch effect also gets a cancellation guard so a slow fetch from the previous type can no longer clobber a fresh one.
- **Flexible Portfolio — hardcoded "applications" copy across the view**: the summary stat at the bottom of the chart ("12 applications"), the drawer stats, the drawer list header, the three empty-state messages, and the "Color apps by" toolbar dropdown all said "applications"/"apps" regardless of which card type the user had picked. They now use the resolved type label (e.g. "Business Process", "Initiative") on the Flexible Portfolio while the legacy Application Portfolio keeps its existing localised wording. The "Color apps by" label degrades to a generic "Color by" for non-Application types. The summary stat icon also follows the selected type's icon/colour. Adds `portfolio.noItemsFiltered` / `noItemsEmpty` / `noItemsInGroup` translation keys with a `{{type}}` placeholder across all 8 supported locales.

## [1.20.0] - 2026-05-17

Workspace dashboard and Todos page improvements. Surfaces saved reports inline on the Workspace tab, restructures the Todos page into symmetric "Assigned to me" / "Created by me" scopes, and aligns the workspace counters with the lists rendered under them.

### Added
- **My Saved Reports** widget on the Dashboard → My Workspace tab. Mini preview tiles (thumbnail or type-coloured fallback icon) next to My Favorites; click opens the saved view via `?saved_report_id=`.
- **Todos page**: red **Overdue** pill on past-due open todos; **Assigned to: …** chip on the Created-by-me tab; due date now formatted via the global date-format setting; sorted by due date ascending (overdue and nearest-due at the top).
- **`/todos` page restructured** into two parallel tabs — *Assigned to me* and *Created by me* — each with its own Open / Done / All status toggle that the page remembers independently.
- **`GET /todos`** gains `assigned_only` and `created_only` query flags for strict scoping. Default behaviour (`mine=true` → assigned OR created) is unchanged.

### Changed
- **Workspace grid reordered** to Favorites · Saved reports · Roles · Todos · Pending surveys · Created · Recent activity. Recent activity now sits at the end so the personal-curation widgets group together at the top.
- **Dashboard *My Open Todos*** preview now calls `/todos?status=open&assigned_only=true`, matching the workspace counter so the list and the number always agree.



Adds a **Flexible Portfolio** report alongside the Application Portfolio. Same chart, same grouping/colour/filter controls, same saved-report and AI-insights surface — but with a card-type picker at the top of the toolbar so the report can analyse a portfolio of Business Capabilities, Initiatives, IT Components, or any other visible card type rather than being hardcoded to Applications.

### Added
- **Flexible Portfolio report** at `/reports/flexible-portfolio`. New nav entry under Reports; saves independently of the Application Portfolio (own localStorage bucket, own `flexible-portfolio` saved-report type). The Application Portfolio at `/reports/portfolio` is unchanged.

### Changed
- `GET /reports/app-portfolio` now accepts an optional `?type=<card-type-key>` query parameter. Defaults to `Application` so existing callers (including the legacy Application Portfolio frontend) keep working unchanged. Unknown or hidden types return 404. The handler reuses the same `reports.portfolio` permission.
- `PortfolioReport.tsx` now accepts `initialCardType`, `showTypeSelector`, and `savedReportKey` props so the Application Portfolio and Flexible Portfolio share one component instead of duplicating ~1,800 lines. The Application Portfolio renders with defaults (`Application`, no selector, key `portfolio`); the Flexible Portfolio renders with `showTypeSelector` and key `flexible-portfolio`.

## [1.18.0] - 2026-05-16

Relocates the compliance scanner out of TurboLens AI and into its own home under GRC. The CVE half of the old "Security & Compliance" tab was removed in `1.11.1` (and finished cleaning up in `1.17.1`); what remained was the regulation gap-analysis scanner, which has nothing to do with vendor analysis, duplicate detection, or any of TurboLens's other AI-intelligence features. It's a GRC concern. This release moves it physically (frontend folder, backend service file), structurally (URL paths, permission keys, DB table, type names, i18n keys), and conceptually (the Compliance tab is now reachable without AI configured — only the *scan trigger* is gated).

Breaking changes — all customers will pick these up automatically via the bundled migration, but anyone with external scripts hitting the old paths or filtering by the old enum values will need to update:

### Changed
- **Compliance tab is reachable without AI configured.** The original design — described in `docs/guide/compliance.md` as a "dual-source register" of manual + AI findings — never actually shipped: the GRC consolidation in `0bb8cde` (1.11.0) wrapped the entire tab in an AI-required gate, hiding the overview, the register grid, and the manual-create dialog whenever no AI provider was configured. The gate is now scoped to the scan-trigger card only. Manual entry, the register grid, the overview heatmap, promote-to-risk, and the CSV export all work regardless of AI provider state; admins with no AI configured see an inline "Configure AI" CTA next to the scan-trigger area.
- **Backend routes renamed `/api/v1/turbolens/security/*` → `/api/v1/compliance/*`.** Affects `POST /compliance-scan`, `GET /active-runs`, `GET /overview`, `GET /compliance`, full CRUD on `/compliance-findings`, the bulk endpoints, and the AI-verdict endpoint. Hard cutover — the old paths return 404. Routes are mounted via a new sibling `compliance_router` (prefix `/compliance`, tag `Compliance`) that lives alongside `router` and `cards_router` inside `api/v1/turbolens.py`; handler bodies stay put because they share the analysis-runs background infrastructure with the rest of TurboLens.
- **Permission keys renamed `security_compliance.{view,manage}` → `compliance.{view,manage}`.** Migration 089 rewrites the keys inside every role's `permissions` JSONB column via `jsonb_set + -` so seeded *and* custom roles transition cleanly. Custom integrations that hard-code the old key names need to update.
- **Stored discriminator strings rewritten in-place.** Migration 089 also flips two literal values:
  - `turbolens_analysis_runs.analysis_type`: `'security_compliance'` → `'compliance'` (every compliance scan run row).
  - `risks.source_type`: `'security_compliance'` → `'compliance'` (every risk promoted from a compliance finding).
  Both literals are used as request/filter values by the API — anyone filtering `/risks?source_type=security_compliance` needs to switch to `compliance`.
- **DB table renamed.** `turbolens_compliance_findings` → `compliance_findings`; its six indexes lose the `ix_turbolens_compliance_findings_*` prefix in favour of `ix_compliance_findings_*`. The model's `__tablename__` flips accordingly. Migration 089 does the `ALTER TABLE RENAME` + index renames.
- **MCP tool `get_security_overview` renamed `get_compliance_overview`.** Updates the tool definition, its test, and the table row in `docs/admin/mcp.{md,de,es,fr,it,pt,ru,zh}.md`. The MCP cluster — already renamed from "Security & Compliance" to "Compliance" in 1.17.1 — is now consistent with the tool names inside it.
- **Frontend components relocated out of `features/turbolens/`** (preserving git blame via `git mv`):
  - `features/turbolens/TurboLensSecurity.tsx` → `features/grc/compliance/ComplianceScanner.tsx` (component renamed too)
  - `features/turbolens/SecurityScanCard.tsx` → `features/grc/compliance/ComplianceScanCard.tsx` (component renamed too)
  - `features/turbolens/ComplianceHeatmap.tsx` → `features/grc/compliance/ComplianceHeatmap.tsx`
  - matching test file moves
- **Backend service file renamed.** `services/turbolens_security.py` → `services/compliance_scanner.py` (the name never meant anything: it isn't TurboLens and doesn't do security scanning). Test files renamed in step: `test_compliance_scanner.py`, `test_compliance_scanner_dedup.py`.
- **TypeScript types renamed.** `SecurityScanRun` → `ComplianceScanRun`; `TurboLensSecurityOverview` → `ComplianceOverview`; `SecurityActiveRuns` → `ActiveComplianceRuns`. Pure rename — runtime shape unchanged.
- **i18n keys renamed across 8 locales.** 85 `turbolens_security_*` keys in `admin.json` collapse to `compliance_*` (order-sensitive rename: `turbolens_security_compliance_*` → `compliance_*` first, then `turbolens_security_*` → `compliance_*` for the rest, so e.g. `turbolens_security_compliance_scan_title` → `compliance_scan_title` not `compliance_compliance_scan_title`). Plus the dead `turbolens.security` side-nav label in `nav.json` is dropped — it was already orphaned with no code consumers.
- **AnalysisType.SECURITY_COMPLIANCE → AnalysisType.COMPLIANCE** in the backend enum (and the `SECURITY_SCAN_TYPES` constant follows to `COMPLIANCE_SCAN_TYPES`).

### Migration

Single Alembic migration `089_relocate_compliance_scanner` does all four state changes in lock-step (table rename, two literal rewrites, JSONB permission rename). The downgrade reverses them. Existing data is preserved; nothing is dropped or recreated.

## [1.17.1] - 2026-05-16

Finishes the TurboLens CVE scanner removal that started in `1.11.1`. The CVE feature itself was deleted from the runtime back then (table dropped, model gone, routes gone, frontend gone), but a handful of dead references survived in the docs, schemas, the MCP server tool surface, and one screenshot capture. None of them changed observable behaviour, but every one of them was a small lie about the product's shape.

### Removed
- **`list_cve_findings` MCP tool.** The MCP server kept exposing the tool even though its backing `/turbolens/security/findings` endpoint was removed with the CVE scanner — calling it would 404. Drops the tool definition, its test, and updates the GRC cluster name from "Security & Compliance" to "Compliance" everywhere (server, tests, `docs/admin/mcp.{md,de,es,fr,it,pt,ru,zh}.md` table + tool-count `26 → 25`). The `get_security_overview` docstring is reworded from "KPIs + risk matrix + top critical findings" to a compliance-only description that matches what the endpoint actually returns now.
- **`security_cve` from the Risk `source_type` enum.** The Pydantic `SourceLiteral` in `schemas/risk.py` still listed the dead source variant — meaning `/risks?source_type=security_cve` was still accepted by FastAPI's request validator even though migration 084 had purged every row carrying it. Drops the literal, regenerates `docs/api/openapi.json` to match. The Risk model's docstring loses its "promoted from a TurboLens CVE / compliance finding" line for the same reason.

### Fixed
- **README + CLAUDE.md feature claims.** The README's TurboLens bullet still advertised "On-demand CVE scans (NIST NVD-backed with deterministic probability scoring)" as a shipping feature, and the EA Risk Register bullet still mentioned "promote-from-finding for CVE and compliance findings". CLAUDE.md likewise listed `list_cve_findings` in the MCP cluster description with a stale tool count of 26. Both files now describe the post-removal reality.
- **Frontend comments referencing a CVE scan card and CVE gating.** `SecurityScanCard.tsx`'s file header claimed "Used twice on the Security Overview: once for the CVE scan, once for the compliance scan" — there is only one usage now. `ComplianceTab.tsx` had a paragraph explaining why CVE scanning lived behind the AI gate. Both removed.
- **`54_grc_compliance` screenshot was capturing the wrong sub-tab.** PR 558 added a `nth: 5` click into the inner Compliance sub-tab on `/grc?tab=compliance` based on the assumption that the order was `[3 outer GRC tabs, Overview, CVEs, Compliance]`. The CVEs sub-tab no longer exists, so the actual order is `[3 outer, Overview, Compliance]` (index 4). Index 5 silently no-oped via the `try/catch` in `capture.ts`, so every capture since PR 558 has been the Overview pane, not the Compliance register. Corrected to `nth: 4`.

## [1.17.0] - 2026-05-16

Admin user management gains bulk operations: an XLSX export, an Excel import with optional invite-email-on-create, and a multi-select toolbar that batch-changes role, activates / deactivates, and deletes selected users.

### Added
- **Export users to XLSX.** The `/admin/users` toolbar gains an **Export** button that downloads the currently filtered user list as `users_export_YYYY-MM-DD_HHMM.xlsx` (email, display_name, role, is_active, auth_provider, locale, last_login, created_at). Client-side via the bundled `xlsx` library — no new backend endpoint.
- **Import users from XLSX with optional invite.** A new **Import** button opens a four-step wizard (upload → validation report → progress → done) that mirrors the Inventory import dialog. Required columns: `email`, `display_name`. Optional: `role` (defaults to `viewer`), `locale`, `password`, `is_active`. Existing emails are detected as updates (with a per-field diff preview); new emails become creates. A single **Send invite emails to new users** checkbox in the report step controls whether every new row triggers the existing `POST /users` invite-email path.
- **Bulk actions toolbar on the users grid.** Checking rows in the grid reveals a sticky toolbar with **Change role**, **Activate**, **Deactivate**, **Delete** buttons. Role and active-state changes route through a new `PATCH /users/bulk` endpoint; deletes route through `POST /users/bulk-delete`. Both are gated by `admin.users`.
- **Last-admin safeguard on bulk endpoints.** `PATCH /users/bulk` refuses changes that would leave zero active admins; `POST /users/bulk-delete` refuses deletions that would remove the last admin row entirely, and skips active users in the selection with a per-row `{id, reason}` payload so the UI can show what was not deleted (active users must be deactivated first, matching the single-row constraint).

## [1.16.1] - 2026-05-15

Security hygiene pass on the published Docker images. Drops an unused C library that was the sole remaining source of open Trivy alerts on the backend image, and prunes three legacy per-service Dockerfiles that drifted from the canonical multi-stage `Dockerfile`.

### Removed
- **`libpq` from the backend Docker image.** The runtime stage of the backend image had been carrying the PostgreSQL client C library defensively since the project's first Docker setup, but the codebase only uses **`asyncpg`** — a pure-Python driver that doesn't link against libpq. A repository-wide grep confirmed zero references to `psycopg` or `libpq` under `backend/app/`, `backend/alembic/`, or `backend/pyproject.toml`, so the package was dead weight. `libpq-dev` is dropped from the corresponding `backend-build` stage for symmetry. This closes 11 open Trivy alerts on `libpq 18.3-r0` (CVE-2026-6472..6478, CVE-2026-6479, CVE-2026-6575, CVE-2026-6637, CVE-2026-6638) at the root — the surface no longer exists rather than being patched.
- **Orphaned per-service Dockerfiles `backend/Dockerfile`, `frontend/Dockerfile`, `mcp-server/Dockerfile`.** These three files predated the consolidation into a single multi-target root `Dockerfile` and had since drifted out of date (missing the `apk upgrade --no-cache` hardening pass that every target in the root file carries). A grep across the repo confirmed none of them are referenced by any compose file, GitHub Actions workflow, Makefile, script, or documentation page — both the GHCR publish workflow (`.github/workflows/docker-publish.yml`) and the dev compose override (`dev/docker-compose.dev.yml`) build exclusively against `Dockerfile` with `target:` selectors. Deleting them eliminates a confusing parallel source of truth and prevents future contributors from updating the wrong file.

## [1.16.0] - 2026-05-15

The Card Detail → Stakeholders picker is replaced with a searchable Autocomplete that scales to large user bases and lets card owners invite a brand-new user inline, LeanIX-style, without bouncing to the admin area.

### Added
- **Search-by-name-or-email stakeholder picker.** The two `Select` dropdowns on the Stakeholders tab become MUI `Autocomplete`s — typing matches both display name and email substring (case-insensitive), and every option renders the user's email as a muted secondary line so people with similar names can be told apart. Users already assigned to the chosen role are hidden from the list rather than letting the add round-trip 409 on duplicates. The same `/users` endpoint backs the picker, so no extra round-trip is paid at boot.
- **Inline "Invite new user" flow on the stakeholder picker.** When the typed text passes a basic email check, doesn't match any existing user, and the current account holds the new `users.invite` permission, an "Invite «…» as a new user" row is appended to the dropdown. Selecting it reveals a small inline form (display name, editable email, "Send invitation email" checkbox) directly under the picker — clicking **Invite & add** creates the user via `POST /users` and immediately attaches them as a stakeholder in one continuous flow, mirroring LeanIX's invite-from-context UX.
- **New `users.invite` permission.** Delegated form of `admin.users` granted by default to `admin` (via the wildcard) and `bpm_admin`. The backend's `POST /users` endpoint now accepts either `admin.users` or `users.invite`, with a privilege-escalation guard that restricts `users.invite` holders to creating `member` or `viewer` accounts only — elevated roles still require full `admin.users`. Existing seeded `bpm_admin` rows are upgraded via Alembic migration `088_grant_users_invite_to_bpm_admin.py` (drift-aware: only touches rows missing the key, so admin customisations are preserved).

## [1.15.0] - 2026-05-15

The admin user list now reuses the Inventory grid experience — same AG Grid Quartz styling, same resizable filter sidebar, and a column picker. The pending invitations table below the grid is unchanged.

### Added
- **Inventory-style user list at `/admin/users`.** The active/inactive user MUI table is replaced by an AG Grid backed by the Quartz theme so headers, row hover, and grid affordances match the Inventory page exactly. A new `UsersFilterSidebar` mounts to the left of the grid (Drawer on mobile, inline resizable on desktop, 220–500px) with two tabs: **Filters** (search by name/email, multi-select Role chips coloured from each `AppRole`, multi-select Status, multi-select Auth method, plus an "Advanced" section with a "Pending password setup only" toggle) and **Columns** (per-user toggle visibility for Name [locked], Email, Role, Auth, Status, Last login, Created, Locale, Pending setup). Inline role-edit dropdown, edit/activate/delete actions, and the invite & edit dialogs are preserved. Filter values, visible columns, sidebar width, and collapsed state persist per browser via `localStorage` under the `turboea_usersAdmin` key. The pending invitations table below the grid is unchanged.

## [1.14.0] - 2026-05-15

Admins can now toggle the GRC (Governance, Risk, Compliance) module on or off, mirroring the existing BPM, PPM and TurboLens toggles.

### Added
- **GRC module toggle in admin settings.** New switch on Settings → General → Modules enables or disables the entire Governance, Risk and Compliance workspace. When disabled, the GRC top-level navigation item is hidden, the `/grc` and `/grc/risks/:id` routes render the standard "module disabled" placeholder, **and the card-level Risks and Compliance tabs are hidden from Card Detail** so the surface stays consistent across the platform. The toggle's state is primed at boot via `/settings/bootstrap` so there is no flash. The setting is persisted in `app_settings.general_settings.grcEnabled`, defaults to `True` for existing installs, and exposes the same admin-only `GET / PATCH /settings/grc-enabled` endpoints as the other module toggles. The underlying `risks.*`, `security_compliance.*` and `grc.*` permissions are unchanged — disabling the module hides the UI surface without revoking access.

### Changed
- **Card-level Risks and Compliance tabs auto-hide when empty.** Card Detail now fetches the per-card risk list and compliance-finding list on mount and only renders the corresponding tab when the count is greater than zero. Cards with no GRC content no longer carry empty tabs that take up tab-strip space. Manage users who need to seed the first risk on a card can do so from the GRC Risk Register's **+ Create Risk** flow with the card linked.
- **Mitigation tasks panel — one-shot tasks read at a glance.** Four UX fixes to the per-task row on Risk Detail:
  1. A coloured **Done** (green) or **Skipped** (amber) chip is rendered on the task row the moment its single occurrence terminates, replacing the misleading "Inactive" chip that didn't convey what happened.
  2. The meta line now carries the completion timestamp + completer inline (`Completed: 5 Jun 2026, 17:03 · by Vincent Verdet`), so the user no longer has to expand the history to see how a one-shot task closed.
  3. The "Cycle #1" sequence label is suppressed in the expanded history when the task is one-shot — single-occurrence tasks aren't a cycle stream, and the surrounding row already tells the whole story. Recurring tasks keep the cycle labels.
  4. The "One-shot" recurrence chip is dropped from one-shot task rows — once a task is shown as Done / Skipped / Open with a due date, repeating "One-shot" is just noise. Recurring tasks keep their cadence chip ("Every 6 months", etc.).
- **All mitigation-task dates respect the user's date-format preference.** Target dates, completion timestamps, activation dates, and the "Next scheduled" chip are now formatted through the shared `useDateFormat` hook instead of mixing ISO strings (`2026-06-05`) with locale defaults (`15/05/2026, 17:03:38`) on the same row.

## [1.13.2] - 2026-05-15

Lead-time gated recurrence for mitigation tasks. Recurring control reviews stop landing in the assignee's Todo list the moment the previous cycle closes — instead, each new cycle sits in a dormant `scheduled` state until the daily promotion loop activates it close to the due date. Auditors still see the future cycle ("next review: due 2026-11-15"), but the assignee only gets the reminder when it actually matters.

### Added
- **Per-task lead time (`lead_time_days`).** New column on `risk_mitigation_tasks` with smart defaults per recurrence unit — 1 day for daily, 2 days for weekly, 7 days for monthly, 14 days for yearly (capped at half the cycle so the window never overlaps the previous occurrence). Configurable per task in the mitigation task dialog; the field auto-updates as you change unit/interval until you touch it yourself. Migration 087 backfills existing recurring tasks with the smart per-unit default; one-shot tasks stay at 0 (no roll-forward to gate).
- **`scheduled` occurrence status.** A new pre-state in the cycle lifecycle (`scheduled → open → done/skipped`). Scheduled cycles own no Todo and fire no notification — they exist for audit ("Next: due 2026-11-15 · activates 2026-11-01") and are promoted to `open` when `today >= due_date - lead_time_days`. The Risk Detail page renders them as a muted "Next scheduled" chip with a `bolt`-icon **Activate now** action for `risks.manage` holders who want to pull a cycle forward without waiting for the daily loop.
- **Daily promotion loop.** New `_promote_recurring_tasks_loop()` background task in the FastAPI lifespan runs once per UTC day at 03:00, calls `promote_scheduled_occurrences()`, and flips every eligible scheduled cycle to `open` — creating the assignee's system Todo, firing the `task_assigned` notification, and emitting a new `risk_mitigation_task.activated` event onto the per-card history timeline. Promotion is idempotent on already-open cycles, so a transient restart doubling a tick is safe.
- **Manual `Activate now` endpoint.** New `POST /api/v1/mitigation-tasks/{task_id}/occurrences/{occurrence_id}/promote` (permission `risks.manage`) short-circuits the daily wait. Idempotent.
- **`activated_at` audit timestamp.** Stamped on every scheduled→open promotion. Surfaces in the occurrence history list as "Activated on {timestamp}" so auditors can verify the daily loop actually fired on the right day. Pre-feature occurrences stay NULL on purpose — they were never gated.

### Changed
- **PATCH on a mitigation task re-evaluates the active cycle.** Shortening the lead time or pulling the due date forward now promotes a `scheduled` cycle on the spot instead of forcing the user to wait for the next daily run.
- **Demo seed showcases the gated behaviour.** The NIS2 OT tabletop (quarterly) and GDPR re-attest (annual) demo tasks carry explicit `lead_time_days` of 7 and 14 respectively. With due dates 30+ days out, they land as `scheduled` on a fresh `SEED_DEMO=true` install — no spurious Todo on the demo admin's list.
- **Completing or skipping a `scheduled` cycle now returns a clearer 409 error** ("Occurrence is still scheduled — activate it before completing or skipping.") instead of the generic "already scheduled".

### Fixed
- **Completed mitigation cycles now stay visible in the assignee's Done tab.** Previously, marking an occurrence done (or skipping it) hard-deleted the linked system Todo, which made the work vanish from `/todos` entirely. The Todo is now flipped to `status="done"` instead — falls out of the open-todos badge but remains in the user's "Done" tab, matching the lifecycle of a regular manually-completed Todo. Task deletion still wipes every linked Todo (open and done) to avoid stranded references.

### Documentation
- **Risk Register user guide rewritten** for the task-driven mitigation model and the new lead-time gating. The TOGAF alignment table now points to mitigation tasks instead of the dropped free-text plan; a new top-level **Mitigation tasks** section covers one-shot vs. recurring tasks, the `scheduled` / `open` / `done` cycle states, the lead-time window with smart defaults, the daily promotion loop, the manual **Activate now** action, the per-cycle audit history (including `owner_at_completion` and `activated_at`), the permission model, promotion-from-finding seeding, and the two-sheet `.xlsx` export. Mirrored in all 8 supported locales (`en`, `de`, `fr`, `es`, `it`, `pt`, `zh`, `ru`) with explicit `{: #mitigation-tasks }` / `{: #export }` anchors so the cross-page links stay stable regardless of non-ASCII heading slugification.
- **Demo seed showcases all three cycle states.** `seed_demo.py` now plants three recurring control-review tasks across NIS2, GDPR and Jenkins risks: a 3-month OT tabletop with two backfilled completed cycles + a third **scheduled** cycle (audit-trail showcase + the new "scheduled" UI state), an annual GDPR re-attest also **scheduled** (no Todo spam 365 days ahead), and a weekly Jenkins credential audit that lands **open** immediately (Todo on `/todos` from cycle one). The seed loop now optionally backfills `completed_cycles` for any recurring task and creates matching `is_system` Todos (`status="done"` for historical cycles, `status="open"` for the active in-window cycle) so a fresh `SEED_DEMO=true` install lights up every panel — Mitigation tasks list, per-cycle audit history, Done tab on `/todos`.

## [1.13.1] - 2026-05-15

Iteration polish on the task-driven mitigation feature: human-readable task IDs, both target and completion dates visible per cycle, bounded inline history with full-history export, and a true XLSX register export carrying mitigation tasks on a second sheet.

### Added
- **Human-readable mitigation task IDs.** Every `risk_mitigation_tasks` row now carries a `T-NNNNNN` reference paralleling the risk register's `R-NNNNNN` pattern. Migration 086 adds the column, backfills existing rows by `created_at`, and locks in a unique constraint. Rendered as a monospaced chip next to the task title on the Risk Detail page. Format auto-widens past `T-999999` (column is `String(16)`, headroom to 14 digits ≈ 10¹⁴ tasks).
- **Two-line per-cycle history.** Each occurrence in the history list now shows both `Target: {due_date}` and `Completed: {timestamp}` (or `Skipped: {timestamp}`) so auditors can compare scheduled vs. actual at a glance.
- **Bounded inline history + escape hatch.** History renders the latest 5 cycles inline with a `"Show N older cycles"` toggle for the rest. A per-task **Export history (Excel)** button writes a single-sheet workbook (`mitigation-task-T-000042-{timestamp}.xlsx`) carrying every cycle.
- **Register XLSX export with two sheets.** The Risk Register's existing Export button now writes `.xlsx` (was `.csv`). Sheet 1 keeps the existing risk columns; sheet 2 carries one row per mitigation-task occurrence, joined back to the parent risk via `risk_reference`/`task_reference`. New `GET /risks/mitigation-tasks/export` endpoint accepts the same filter shape as `GET /risks` so the workbook always matches what the user has on screen.

### Changed
- **`_load_filtered_risks` → `load_filtered_risks`** in `app/api/v1/risks.py` (public so the mitigation-task export endpoint can reuse the canonical filter pipeline).

## [1.13.0] - 2026-05-14

Mitigation on the EA Risk Register becomes task-driven. The legacy free-text `mitigation` field is replaced with owned, optionally recurring mitigation tasks that surface in the assignee's Todo list and capture per-occurrence completion history (including who owned the task at the time each cycle closed).

### Added
- **Mitigation tasks on every risk.** Each risk can carry multiple mitigation tasks attached via the new `/risks/{id}/mitigation-tasks` endpoint. Tasks are one-shot by default; toggling "Repeats" turns them into recurring control reviews (e.g. "Check access rights every 6 months") with calendar-correct date math — Jan 31 + 1 month → Feb 28. Each task accumulates one `risk_mitigation_task_occurrences` row per cycle, snapshotting both the assigned owner at occurrence open and the owner-at-completion when it closes, so the audit trail survives owner rotation across years. Tasks the user is assigned to land in `/todos` as `is_system` Todos with deep links back to the risk; on completion the Todo closes and (for recurring tasks) the next cycle's Todo opens automatically. Risk owner can complete their own occurrence without `risks.manage`; skip requires the full permission. Risk Detail page shows the new Mitigation tasks panel in place of the old text field, with per-task expandable cycle history and a "X/Y open · Z overdue" chip strip next to the residual block as context (residual stays manually set — ISO 31000-aligned, no auto-scoring). Promoting a TurboLens compliance finding now seeds a one-shot mitigation task from the finding's remediation text instead of writing it into the dropped `mitigation` column.
- **`risk_mitigation_task.*` audit events.** `created`, `updated`, `completed`, `skipped`, and `deleted` events are fanned out to every linked card so the existing card-history timeline picks them up. Each completion event captures `completed_by`, `owner_at_completion`, and any free-text completion notes.

### Removed
- **`risks.mitigation` column.** Migration 085 drops the column outright (clean cut — no data migration). All `RiskCreate` / `RiskUpdate` / `RiskPromoteRequest` / `RiskOut` schemas, `risk_to_dict`, and the corresponding frontend `Risk.mitigation` field, `CreateRiskDialog` TextField, and `RiskDetailPage` TextField are gone. i18n keys `risks.field.mitigation` and `risks.section.mitigation` are removed from all eight locales; the residual section is now keyed as `risks.section.residual`.

## [1.12.0] - 2026-05-14

The TurboLens CVE scanner has been removed. The Security tab is now Compliance-only, and the on-demand regulation gap analysis remains fully intact.

### Removed
- **TurboLens CVE scanner, NVD integration, and CVE findings registry.** The `turbolens_cve_findings` table, the NVD REST client (`services/turbolens_nvd.py`), the CVE scan orchestrator (`run_cve_scan`, AI prioritisation pass, risk-matrix aggregator), and every CVE-related API route (`POST /security/cve-scan`, `GET/PATCH /security/findings`, `GET /security/findings/{id}`, `GET /security/export.csv`) are gone. The CVE → Risk promotion path (`POST /risks/promote/cve/{id}` and the supporting `promote_cve_finding` service helper) is also removed; `RiskSourceType` no longer carries `security_cve`. Migration `084_remove_cve_scanner` drops the table, purges promoted CVE-derived risks (and their card joins + owner Todos), and clears `security_cve` analysis-run history. The `NVD_API_KEY` environment variable is no longer read.
- **CVE UI surface.** The TurboLens Security tab is rebranded to Compliance: the inner CVE sub-tab, the CVE findings table, the clickable 5×5 probability × severity risk matrix, the CVE finding drawer, the "Top critical findings" overview block, and the CSV export button are removed. The Create Risk dialog's CVE-promote branch and the CVE-flavoured i18n keys (severity / priority / probability / status / drawer / patch / matrix labels) are deleted across all 8 locales.
- **CVE demo seed data.** `seed_demo_security.py` no longer ships the 8 fictitious `CVE-2025-9XXXX` rows; only the 12 compliance findings remain. The `seed_demo.py` sample risk with `source_type: "security_cve"` is removed. The matching test suites (`test_turbolens_nvd`, `test_turbolens_security_cve_scan`) are deleted and `test_turbolens_security` / `test_seed_demo_security` keep only the compliance assertions.

### Changed
- **Permission descriptions.** `security_compliance.view` / `security_compliance.manage` keys are kept (the compliance scanner still uses them) but their descriptions now reference compliance only. The permission group label is renamed from "Security & Compliance" to "Compliance".

## [1.11.5] - 2026-05-14

First expansion of the MCP server toolset since its creation. The server now exposes 26 read-only tools (up from 8), covering the major backend modules that have shipped over the last two weeks.

### Added
- **18 new MCP tools across five clusters.** GRC: `list_risks`, `get_risk`, `get_risk_metrics`, `get_card_risks`, `list_cve_findings`, `list_compliance_findings`, `get_security_overview`. Governance & Delivery: `list_principles`, `list_adrs`, `get_adr`, `list_soaws`. Reports: `get_portfolio_report`, `get_cost_treemap`, `get_capability_heatmap`, `get_data_quality_report`. Card context: `get_card_stakeholders`, `get_card_comments`, `get_card_documents`. Every tool is a read-only `GET` shim — the user's JWT is passed straight through to the backend so RBAC is enforced server-side without any per-tool permission checks on the MCP side. The Risk Register filters match the existing UI sidebar; a `_compact()` helper drops `None` / empty filters so URLs stay clean. 20 new unit tests in `mcp-server/tests/test_server.py` (mocked `TurboEAClient.get` + path/params assertions) round out the coverage. Tool reference in `docs/admin/mcp.md` (+ 7 locales) refreshed.

### Fixed
- **MCP HTTP transport now uses Streamable HTTP, served at the right path, and trusts its public hostname.** Six coupled bugs that made the public deployment unreachable from Claude Desktop's custom connector:
  1. The server was wired to `mcp.sse_app()`, the older two-endpoint SSE transport (`GET /sse` stream + `POST /messages/?session_id=…`). Modern MCP clients speak Streamable HTTP — POST JSON-RPC directly to the protocol endpoint with an optional SSE upgrade — so the handshake silently failed. Switched to `mcp.streamable_http_app()`.
  2. The streamable app was mounted inside an outer Starlette at `/mcp`, which pushed the protocol route to `/mcp/mcp` on the upstream and triggered a 307 for clients hitting `/mcp` without a trailing slash. The streamable app is now the top-level ASGI app with the OAuth + well-known + health routes attached directly to it, so nginx's `/mcp/` strip lines up with the upstream's `/mcp`, `/.well-known/*`, and `/oauth/*` routes.
  3. FastMCP's built-in DNS-rebinding protection only accepts `localhost` / `127.0.0.1` by default, so any reverse-proxied request through a real hostname got a `421 Misdirected Request`. We now derive `allowed_hosts` and `allowed_origins` from `MCP_PUBLIC_URL` + `TURBO_EA_PUBLIC_URL` at startup and pass them to `TransportSecuritySettings`, keeping the localhost entries for stdio/local development.
  4. After the handshake worked, every tool call still returned "Not authenticated". Streamable HTTP keeps a long-lived session task that handles tool dispatch, and `contextvars` set in an ASGI middleware on the request task don't propagate into it. Reworked the auth helper to resolve the Bearer JWT on demand from `mcp.server.lowlevel.server.request_ctx` — the low-level MCP server sets that contextvar on the session task right before invoking a handler, with the HTTP `Request` attached, so the Authorization header is always reachable from inside a tool. The old `AuthMiddleware` is gone; tools now `await _get_current_token()` which does a (cached) OAuth resolution per tool call. Stdio mode still short-circuits to the `_stdio_token` global.
  5. Unauth'd MCP requests were silently accepted, so clients never realised they needed to authenticate and just kept sending unauthenticated calls. Added a `RequireBearerForMcp` ASGI middleware that returns `401 + WWW-Authenticate: Bearer resource_metadata="…/oauth-protected-resource"` for any `/mcp*` request without a Bearer header, kicking off the connector's OAuth flow per the MCP spec. The OAuth and well-known routes themselves remain public.
  6. Some MCP connectors probe `/.well-known/openid-configuration` (OIDC discovery) instead of `/.well-known/oauth-authorization-server` (RFC 8414) to find the auth endpoints after reading the protected-resource metadata. Added the OIDC path as an alias serving the same metadata payload so both discovery styles resolve.

## [1.11.4] - 2026-05-14

Small quality-of-life addition for the Card Detail page.

### Added
- **"Open in new tab" and "Copy link" shortcuts in the Card kebab menu.** Both items live above the existing Favorite / Archive / Delete actions (with a divider between the navigation actions and the destructive ones). "Open in new tab" opens `/cards/<id>` in a new browser tab; "Copy link" copies the absolute URL to the clipboard and surfaces a transient confirmation toast. If the Clipboard API is unavailable (older browsers, insecure contexts) the action falls back to a manual-copy `prompt`. Permission-free — both shortcuts are visible on every card. i18n keys added to `common.json` in all 8 locales.

## [1.11.3] - 2026-05-14

A first-time evaluator opening `SEED_DEMO=true` used to land on an empty **GRC → Compliance** tab — the only way to populate it was to configure an LLM provider and trigger a real scan. This release ships a hand-curated set of demo findings so the tab is usable out of the box.

### Added
- **Seeded demo CVE and Compliance findings.** A new `seed_demo_security.py` seeder runs on `SEED_DEMO=true` (or on demand via `SEED_SECURITY=true`) and inserts 8 example CVE findings (across critical / high / medium / low severities and the full `open → acknowledged → in_progress → mitigated → accepted` lifecycle) and 12 Compliance findings (covering all six built-in regulations — EU AI Act, GDPR, NIS2, DORA, SOC 2, ISO 27001 — with a mix of card-scoped and landscape entries spanning every compliance lifecycle state). CVE IDs are deliberately fictitious (`CVE-2025-9XXXX` block) so they cannot collide with real-world advisories; the seeded findings carry the same `(card_id, cve_id)` and `finding_key` natural keys as scanned findings, so a later real scan upserts cleanly without duplication. The seeder is idempotent (skips if any finding row already exists) and silently skips findings whose target card isn't present in the install. A new `test_seed_demo_security.py` validates that every referenced card name exists in `seed_demo.py`, every regulation key is a built-in, and every lifecycle state is valid.

## [1.11.2] - 2026-05-14

Two follow-ups on the Compliance grid: a fix for duplicate findings the LLM was minting on every re-scan, and a new bulk-action toolbar so admins can edit or delete many findings at once.

### Added
- **Multi-select + bulk delete / bulk edit on the Compliance grid.** AG Grid's filter-aware "select all" header checkbox + a sticky toolbar that surfaces when ≥1 row is selected. Two actions: **Edit decision** (bulk-transition every selected row to a single new lifecycle state, with optional review note; required when the target is "accepted") and **Delete**. Backed by new `PATCH` and `DELETE /api/v1/turbolens/security/compliance-findings/bulk` endpoints (gated by `security_compliance.manage`). Partial-success contract — rows where the lifecycle transition is illegal, where an open Risk holds the row at `risk_tracked`, or that no longer exist are reported in a result dialog instead of failing the whole batch. i18n added in all 8 locales.

### Fixed
- **Compliance re-scans no longer mint duplicate findings.** The upsert key used to hash a 200-char prefix of the LLM-emitted `requirement` text — and the LLM rephrases that body on every run, so each re-scan inserted a brand-new row for the same logical finding. The new key is `(scope, card, regulation, normalised article)` only; `requirement` and the rest of the body fields are scanner content, not identity. The article identifier is also normalised so `Art. 6` / `Article 6` / `art 6` / `§ 6` / `§6` all collapse to the same hash. Migration `083_compliance_finding_dedup` rebuilds the key for existing rows and consolidates duplicate groups by keeping the most user-touched row (priority: linked Risk > non-default decision > reviewer > most recent), merging any user state from the losers onto the keeper before deleting them.

## [1.11.1] - 2026-05-14

Follow-up fixes after the GRC module landed in 1.11.0. Addresses two correctness regressions on the security & compliance scanners (CVE re-scans were wiping triaged status and Risk back-links; AI verdict cards weren't sticky on re-scan), one stale link to the dissolved EA Delivery route, two scan-picker edge cases, and the docs the original PR deferred.

### Added
- **`/grc` user manual** (English source + 7 locale variants) covering the Governance / Risk / Compliance tabs, deep-link query params, and permissions. The mkdocs nav now lists "GRC" between "EA Delivery" and "Risk Register" in all 8 navs. The Risk Register and TurboLens Security & Compliance pages now point at the new GRC home.

### Fixed
- **CVE re-scan no longer wipes user state.** `run_cve_scan` used to delete every `TurboLensCveFinding` at the start of every run, resetting user-set status (acknowledged / mitigated / etc.) and severing `risk_id` back-links to promoted Risks. It now upserts by `(card_id, cve_id)`: scanner-side fields refresh from NVD, but `status` and `risk_id` are preserved. Vanished rows are deleted only when untouched (`status="open"` and no Risk).
- **User AI verdict is sticky in both directions across re-scans.** The verdict endpoint (`POST /security/compliance-findings/{id}/ai-verdict`) writes `attributes.hasAiFeatures = true` or `false`. `detect_ai_bearing_cards` previously only consulted the subtype, so verdicts in either direction were silently re-evaluated on the next scan. Now: `=true` cards are always in scope (even if the LLM misses them); `=false` cards are always out of scope (even if their subtype matches `AI_SUBTYPES` and even if the LLM would have flagged them). Cards with no verdict still fall through to subtype + LLM detection as before — that is the whole point of the LLM scan.
- **Card Detail → Risks tab "View Risk Register" button** now navigates to `/grc?tab=risk` instead of the dissolved `/ea-delivery?tab=risks` (which redirected to the EA Delivery report and stripped the query param, landing the user on the wrong page).
- **Compliance scan no longer silently widens to all regulations** when the caller-supplied filter resolves to an empty list (typo, or admin disabled the regulation). It returns a no-op summary tagged with `skipped_reason="no_matching_enabled_regulations"` so the run record completes cleanly without an unintended LLM fanout.
- **`ComplianceFindingOut.decision` Pydantic default** is now `"new"` (the post-migration-081 lifecycle starting state) instead of the legacy `"open"`. The accompanying `ComplianceFindingDecisionUpdate` docstring lists the actual lifecycle states with a pointer to `compliance_lifecycle_allowed`.
- **`GET /security/compliance` hides `auto_resolved=True` rows by default** (mirrors the per-card endpoint). Old rows stuck at `auto_resolved=True` from pre-PR-#536 scans no longer surface as live findings until the next scan clears them. Pass `include_auto_resolved=true` to opt into the audit-trail view.
- **Hardcoded hex literals in newly-introduced GRC and Regulations admin files** replaced with the matching theme tokens (`brand.primary`, `SEVERITY_COLORS.high`, `surface.light.paper`, `CARD_TYPE_COLORS`). Removes the duplicate `CARD_TYPE_HEX` map in `ComplianceFilterSidebar`.

## [1.11.0] - 2026-05-13

The fixed list of 6 compliance regulations is gone. Admins can now CRUD compliance frameworks from a new **Regulations** tab under Admin → Metamodel, enable/disable individual frameworks (defaults can be disabled but not deleted), and add their own (internal control policies, sector regulations like HIPAA, etc.). The Compliance register, manual finding entry, and risk promotion now work even when no AI provider is configured.

### Added
- **`/metamodel/compliance-regulations` CRUD** (GET / POST / PATCH / DELETE). Backed by a new `compliance_regulations` table (key, label, description, is_enabled, built_in, sort_order, translations JSONB). Built-in regulations can be edited and disabled but never hard-deleted; custom regulations can be deleted. Read access is open to any authenticated user; writes require `admin.metamodel`. Migration `082_compliance_regulations` creates the table and seeds the 6 historical defaults (EU AI Act, GDPR, NIS2, DORA, SOC 2, ISO 27001) with `built_in=True`. `seed_metamodel` mirrors the seed for fresh DBs that come up via `create_all`.
- **Regulations tab under Admin → Metamodel.** Card-list UI with create / edit dialog, enable / disable switch, per-locale label translations, and a "built-in" chip on the protected defaults. The description field is the assessment-scope text that the AI scanner consumes — admins never write raw prompts.
- **`useComplianceRegulations` singleton hook** (inflight-promise pattern, mirrors `useBpmEnabled` etc.) with `enabled` / `byKey` selectors and a top-level `invalidateComplianceRegulations` for bootstrap priming.
- **`/settings/bootstrap` now returns `compliance_regulations`** so the Security tab, manual finding dialog, and compliance register get the dynamic list on first paint, with zero extra round-trips.

### Changed
- **Compliance scanner reads from the DB**, not hard-coded constants. `assess_regulation()` builds its prompt from the regulation's label + description, and `run_compliance_scan()` iterates the union of enabled regulations × the optional request filter. Adding a new regulation in the admin UI is enough to include it in the next scan.
- **`GET /security/compliance` rollup is orphan-tolerant.** It now returns one bundle per (enabled regulation ∪ regulations with findings), carrying `label`, `is_enabled`, and `is_known` flags so the frontend can render disabled regulations and orphan findings under muted tabs. Historical findings are never hidden when a regulation gets disabled or deleted.
- **`POST /turbolens/security/compliance-findings` accepts any DB-known regulation** (enabled or disabled), not just the old 6-key tuple. Adding custom regulations now flows through to manual finding entry automatically.
- **TurboLens Security tab gates the scan triggers on AI being configured**, but the compliance register, manual create-finding dialog, risk promotion, and CSV export remain available without AI. The page now shows an inline notice instead of pretending scans are runnable.
- **Compliance heatmap, scan picker, register tabs, manual-create dialog, finding detail drawer, and card-detail Compliance tab** all resolve regulation labels from the singleton hook with i18n fallback for the 6 built-ins, so custom regulations show their admin-set label and any locale translation.
- **Frontend `RegulationKey` is now a free `string`** instead of a 6-key literal union, reflecting the dynamic nature of the list.

### Removed
- `SUPPORTED_REGULATIONS`, `REGULATION_LABELS`, `REGULATION_PROMPTS` constants from `app/services/turbolens_security.py` and `app/schemas/turbolens.py`. The hard-coded `REGULATIONS` array on three frontend files (`TurboLensSecurity.tsx`, `CreateComplianceFindingDialog.tsx`, and the inline tab list) is gone.

### Fixed
- **Re-scan no longer destroys hand-curated state.** `run_compliance_scan` used to (a) overwrite the body of every re-emitted finding with the new AI output and (b) force-transition every finding the new scan didn't re-emit to `decision="verified"` + `auto_resolved=True` — which silently wiped manual findings, acknowledged decisions, severity overrides, and any handwritten gap / evidence / remediation. Re-scans are now minimal-touch: a re-emitted row only updates `last_seen_run_id` / `run_id`; body and decision are never modified. Verifying / closing remains a user decision via the lifecycle workflow.
- **Re-scan no longer hides findings the LLM didn't re-emit this run.** Previously, any finding absent from the new scan got `auto_resolved=True` and disappeared from the default Compliance grid filter — combined with LLM non-determinism, the visible-finding count silently shrank every scan. The auto-resolve transition is now removed entirely. Every existing row in the scanned regulations is explicitly cleared to `auto_resolved=False` on each scan, which also un-sticks rows stuck at `auto_resolved=True` from older scans run against the previous logic.

## [1.10.0] - 2026-05-12

Full introduction of the **GRC** (Governance, Risk and Compliance) module — a new classically-named top-level home that consolidates governance concerns previously scattered across `/ea-delivery` and TurboLens. The same release dissolves the legacy `/ea-delivery` page, lifts SoAW management onto the Initiative card, relocates the Initiatives workspace under **Reports › EA Delivery**, and makes compliance findings **stateful** with a per-finding decision workflow so reviewer decisions and risk-promotion back-links survive re-scans.

### Added
- **New `/grc` top-level module with three tabs: Governance · Risk · Compliance.** Reachable from the main nav. Each tab is URL-driven (`?tab=…`) so deep links and browser back/forward work. Permission-gated on the new `grc.view` key.
- **Governance subtabs** (URL-driven `?sub=…`): **Principles** (read-only render of active EA Principles, pulled from `/metamodel/principles`), **Decisions** (full ADR grid with the «New decision» button, pulled from `/adr`). Both panels lazy-load and share the same suspense fallback.
- **Risk tab** embeds the existing TOGAF Risk Register (`RiskRegisterPage`) unchanged. New route `/grc/risks/:id` replaces `/ea-delivery/risks/:id` for risk detail; legacy URLs redirect.
- **Compliance tab** embeds the existing CVE + Compliance scanner (formerly TurboLens > Security & Compliance). EU AI Act / GDPR / NIS2 / DORA / SOC 2 / ISO 27001 coverage, semantic AI detection, risk-promotion flow — all unchanged, just relocated to the conceptually correct home. The Compliance tab is gated on an AI provider being configured.
- **SoAW tab on the Initiative card.** Visible on every `card.type === "Initiative"` card detail, slotted right after Card (matches the BPM Process Flow tab pattern). Lists this initiative's SoAWs with title, status chip, revision number and updated-at; per-row Open / Preview / Delete actions. The **New SoAW** button reuses the same `CreateSoAWDialog` as the EA Delivery report, pinned to the current initiative.
- **`CreateSoAWDialog` is now a standalone, reusable component** (`features/ea-delivery/CreateSoAWDialog.tsx`). Lifted out of the deleted EADeliveryPage so the same dialog powers the SoAW tab (pinned via `fixedInitiativeId`) and the EA Delivery report (free choice).
- **EA Delivery Report at `/reports/ea-delivery`.** The hierarchical Initiatives + Diagrams + ADRs + SoAWs workspace lives here now, surfaced from the **Reports** dropdown in the top nav. Same data, same `InitiativesTab` component, leaner shell.
- **New permission group `grc`** with two keys: `grc.view` (gate the module, granted to `viewer`, `member`, `bpm_admin`, `admin`) and `grc.manage` (granted to `member`, `bpm_admin`, `admin`). Risk and Compliance subtabs continue to honour the existing `risks.view` / `risks.manage` / `security_compliance.view` / `security_compliance.manage` permissions on top of `grc.view`. Migration `077_grant_grc_default_roles` follows the canonical `069_grant_costs_view_default_roles` pattern: existing role rows get the new keys merged in via `jsonb_build_object`; custom roles untouched.
- **Decision workflow on every compliance finding.** Each row now carries a `decision` value (`open` / `acknowledged` / `accepted` / `risk_tracked` / `auto_resolved`) plus reviewer, timestamp, and rationale fields. Users can **Acknowledge** (reviewed, no action) or **Accept** (explicit decision not to remediate, rationale required) directly from the finding card. Promoting a finding to a Risk automatically transitions it to `risk_tracked`.
- **Findings survive re-scans.** `run_compliance_scan` now upserts by a stable `finding_key` (hash of scope + card + regulation + article + first-200-chars-of-requirement) instead of deleting and re-inserting. Decisions, reviewer metadata, and `risk_id` back-links are preserved. Findings the new scan no longer reports get flagged `auto_resolved=true` (with the original `risk_id` intact) so the audit trail stays coherent.
- **`PATCH /turbolens/security/compliance-findings/{id}`** — sets the decision and optional review note. `accepted` requires a rationale. `risk_tracked` and `auto_resolved` are not user-settable. Guarded by `security_compliance.manage`.
- **`GET /cards/{id}/compliance-findings`** — list compliance findings scoped to a single card, ordered by severity. Supports `?include_auto_resolved=true` to surface historical rows.
- **Filter bar on the GRC Compliance tab** with toggle chips for compliance status, severity, decision; an *AI-detected only* checkbox; and an *Include auto-resolved* checkbox. Defaults show all active findings per regulation subtab. Heatmap drill-through still works as a transient pre-filter that can be cleared inline.
- **Side card panel** opens when you click a card name in a compliance finding — reuses the existing `CardDetailSidePanel` already used by Inventory, Dependencies, BPM, and most reports. No more leaving the Compliance view to inspect a card.
- **New Compliance tab on the Card Detail page** (gated by `security_compliance.view`). Lists every compliance finding linked to that card with regulation, article, status, severity, decision, and the same Acknowledge / Accept / Create risk / Open risk actions as the GRC tab. Mirrors the existing Risks-on-a-card pattern.
- **Migrations** — `077_grant_grc_default_roles` grants the default GRC role permissions; `078_compliance_finding_durability` adds `finding_key`, `decision`, `reviewed_by`, `reviewed_at`, `review_note`, `last_seen_run_id`, and `auto_resolved` columns to `turbolens_compliance_findings`, backfills `finding_key` for every existing row using the same recipe as the runtime upsert, and marks rows already promoted to a Risk as `decision = "risk_tracked"`.
- **i18n** — new `grc` namespace with full translations across all 8 locales (en/de/fr/es/it/pt/zh/ru). New `reports.eaDelivery` and `cards.tabs.soaw` keys added to `nav.json` and `cards.json` for the relocated surfaces. New compliance decision / filter / action labels added to `admin.json` and the new `compliance.cardTab.*` group plus `tabs.compliance` added to `cards.json`, all replicated across the 7 non-English locales.
- **Compliance findings AG Grid.** The GRC Compliance tab now renders findings in a compact AG Grid (severity, status, article, card, requirement, decision, AI flag) with a **Group by card** toggle that sorts adjacent rows by impacted card and renders a divider between clusters. Row click opens a left-anchored Finding details drawer with full body, evidence, gap, remediation, and inline acknowledge / accept / reopen actions. The drawer's «Open impacted card» button swaps the slot to the existing `CardDetailSidePanel` — only one drawer is ever shown at a time (clicking outside closes it).
- **Right-collapsing filter sidebar on the GRC Compliance tab** (`ComplianceFilterSidebar`) follows the same expandable-rail pattern as `InventoryFilterSidebar`. Hosts the status / severity / decision / card-type chip filters plus *AI-detected only* and *Include auto-resolved* toggles. The previous inline filter Paper was retired.
- **`hasAiFeatures` (Yes/No) attribute** on both **Application** and **IT Component** card types, in the *Application Information* / *Component Information* sections respectively. Translated into all 8 locales via `seed.py`. Migration `079_add_has_ai_features_field` appends the field idempotently to existing `card_types.fields_schema` rows so admin customisations are preserved.
- **`POST /turbolens/security/compliance-findings/{id}/ai-verdict`** captures the user's verdict on the scanner's AI detection: **Confirm** writes `hasAiFeatures=true` on the impacted card, **Reject** writes `false`. Both stamp the finding as `acknowledged` with `AI verdict: confirmed|rejected` as the review note. Requires `security_compliance.manage`. Surfaced in the new finding drawer as two prominent buttons that appear only when `ai_detected=true`.
- **Compliance scanner prompt now explicitly enumerates Applications *and* IT Components.** The semantic AI detector previously read App-centric; the rewritten prompt nudges the LLM to assess SaaS / PaaS / IaaS / software / AI Models / hardware equally, with examples covering LLM libraries, inference SaaS, and vector databases. The scan scope already included IT Components — this is a prompt-wording fix that improves recall on hidden AI inside components.
- **`card_type` on `ComplianceFindingOut`.** The server now returns the impacted card's type alongside `card_name`, enabling the new card-type filter and clearer drill-through. Backfilled in `_load_card_meta` (one query, used by every compliance read endpoint).
- **Compliance finding lifecycle.** Replaces the flat `decision` values with a real 5-state main path — `new → in_review → mitigated → verified` — plus side branches `risk_tracked / accepted / not_applicable`. The lifecycle is rendered inline in the Finding Detail drawer as a horizontal phase timeline (mirroring the Card Lifecycle visual in `LifecycleSection.tsx`): current phase haloed, gradient fill flows through every reached phase, side-branch state shown as an overlay badge, `auto_resolved=True` shown as a separate "Re-scan didn't see it" chip. Allowed forward transitions render as inline action buttons under the timeline.
- **`Risk → Finding` back-propagation.** New `app.services.compliance_risk_sync.propagate_risk_to_findings` is called from `PATCH /risks/{id}` (on status change) and `DELETE /risks/{id}`: when a linked Risk moves to `mitigated`/`monitoring`, the finding becomes `mitigated`; `closed` → `verified`; `accepted` → `accepted` (with the Risk's `acceptance_rationale` copied into the finding's `review_note`); deleting the Risk re-opens the finding to `in_review`. Idempotent and respects the existing 409 guard on direct-edits while a Risk is open.
- **Auto-resolved decoupled from lifecycle.** `run_compliance_scan` now treats `auto_resolved` as a pure boolean flag: when a re-scan no longer reports a finding, the row is flagged `auto_resolved=true` and the lifecycle transitions to `verified` (unless `risk_tracked`, in which case the linked Risk owns closure). A re-surfaced auto-resolved finding flips back to `in_review` so a human re-checks.
- **`COMPLIANCE_LIFECYCLE_COLORS`** added to `frontend/src/theme/tokens.ts` alongside `COMPLIANCE_LIFECYCLE_MAIN_PATH` / `_SIDE_BRANCHES` — the lifecycle visual sources colours from tokens, never hex.
- **Compliance grid: group-by-card on by default + per-user persistence** via a new `turboea_grc_compliance_prefs` localStorage key (mirroring the Inventory page's `loadPrefs/savePrefs` pattern). The Card column is pinned left and emphasised on the first row of each cluster.
- **Compliance filter sidebar: checkboxes, not coloured chips.** Status / Severity / Lifecycle / Card-type filters all render as `List + Checkbox` rows with a small coloured dot before the label — the "selected vs unselected" affordance is now obvious, and the Inventory sidebar's pattern is mirrored exactly.
- **Migration 081** rewrites old `decision` values to the new lifecycle: `open → new`, `acknowledged → in_review`, `auto_resolved → verified`. `accepted` and `risk_tracked` keep their meaning. Idempotent.
- **i18n** — new lifecycle labels + help strings + grid/filter labels across all 8 locales; old `_open` / `_acknowledged` / `_auto_resolved` keys removed.
- **AG Grid parity with Inventory (Risk + Compliance).** The two GRC grids now mirror the Inventory grid's configuration exactly: `defaultColDef = { sortable, filter, resizable }`, no pagination, no row/header height overrides, AG Grid's native `loading` overlay (no centred `CircularProgress`), no custom `overlayNoRowsTemplate`, `getRowId` + `getRowStyle` (closed/accepted risks dim, auto-resolved findings dim), per-user `sortModel` persisted to localStorage. The Risk filter sidebar gains the Filters / Columns tabbed header that the Compliance sidebar already has; locked columns (Reference / Title / Initial level for Risk; Card / Severity / Requirement for Compliance) can't be hidden. Per-grid prefs keys: `turboea_grc_risks_prefs`, `turboea_grc_compliance_prefs`.

### Changed
- **TurboLens loses its Security & Compliance tab.** The tab and its label have been removed from `TurboLensPage.tsx`; the component itself (`TurboLensSecurity.tsx`) is untouched and is now consumed by the GRC Compliance tab. Permissions, API routes (`/api/v1/turbolens/security/*`), and CVE / compliance scan history are unchanged. Bookmarks to `/turbolens?tab=security` will silently land on the default Dashboard tab — point users to `/grc?tab=compliance` instead.
- **`/ea-delivery` page dissolved.** The route now `301`-redirects to `/reports/ea-delivery`. EA Delivery is no longer a top-level nav item; it appears as a child entry under the **Reports** dropdown (`reports.eaDelivery` key in `nav.json`). When PPM is disabled, EA Delivery is promoted back to a top-level nav item to preserve discoverability.
- **Risk components physically moved** from `features/ea-delivery/risks/` to `features/grc/risk/` via `git mv` so blame is preserved. All consumer imports (App.tsx, GrcPage.tsx, GrcPage.test.tsx, RisksTab.tsx, TurboLensSecurity.tsx, security.test.ts) updated. `RiskDetailPage`'s back-navigation switches from `/ea-delivery?tab=risks` to `/grc?tab=risk`.
- **Legacy risk routes redirect** to their GRC successors: `/ea-delivery/risks` → `/grc?tab=risk`, `/ea-delivery/risks/:id` → `/grc/risks/:id` (preserving the id via a small wrapper). Existing bookmarks survive transparently.
- **SoAW and ADR editor routes** (`/ea-delivery/soaw/:id`, `/ea-delivery/adr/:id`) are unchanged. The files still live in `features/ea-delivery/` — they're SoAW / ADR editors, not EA Delivery page artefacts. Moving them was out of scope for this release.
- **`promote_compliance_finding`** now stamps `decision="risk_tracked"`, the reviewing user, and the review timestamp on the finding alongside the existing `risk_id` link. Promotion is still idempotent — a re-promote returns the existing Risk.

### Removed
- **`features/ea-delivery/EADeliveryPage.tsx`** (939 lines) and its 23 test cases have been deleted. The tab-switching shell + principles/decisions/ADR-list code paths are no longer needed (those tabs are now in `/grc`). The Initiatives workspace logic was rewritten lean (~330 lines) as `features/reports/EaDeliveryReport.tsx`.

### Notes
- **Docs and screenshots** for the relocated surface (`/reports/ea-delivery` + the SoAW tab on Initiative cards, plus the new `/grc` module) are deferred to a follow-up — the user-visible end state stabilises with this release, so the docs refresh can land in a single docs-only PR without churn.
- **CVE findings still wipe and re-insert on each scan.** They already have an independent `status` workflow, so risk-promotion loop-back is only partially affected. Applying the same `finding_key` upsert pattern is a clean follow-up; flagged for a later PR rather than expanded here to keep the change focused.

## [1.9.1] - 2026-05-12

### Fixed
- **Pending Invitations list now tracks who has actually accepted the invite** (#539). Pre-fix, the row never went away — every install accumulated stale invitations for active users. The new semantics: an invitation is *pending* until the user signs in for the first time (`users.last_login IS NULL`). Three cooperating changes close the gap:
  1. **`GET /users/invitations` filter** uses `last_login IS NULL` as the «pending» criterion. An admin who has set a password on the user's behalf (`PATCH /users/{id}`) has not *accepted* anything — the row stays on the list so admin can still resend. Once the user signs in, the row disappears.
  2. **`POST /auth/login`** marks the user's `last_login` (existing behavior) and now also drops the matching SsoInvitation row on first login.
  3. **`POST /auth/set-password`** (legacy email-link path) now sets `last_login` in addition to deleting the matching SsoInvitation — set-password effectively logs the user in by returning a token. The SSO callback was already deleting on the relevant branches.

### Changed
- **`PATCH /users/{id}` no longer drops the SsoInvitation when admin sets a password.** Admin setting credentials on the user's behalf is *not* acceptance — the user still has to sign in. The endpoint continues to clear `password_setup_token` so the legacy email setup link can no longer overwrite the admin-chosen password.
- **Password is mandatory when creating a local account** (SSO disabled). `POST /users` now returns 400 if `password` is omitted and SSO is not enabled. The old "leave password blank to send a setup link by email" flow was a footgun: it created a User in a pending-setup state with no clean acceptance path. SSO-enabled installs are unaffected — admins can still invite a user without a password and let them sign in via SSO.
- **Login error no longer points to a non-existent email setup link.** When a local account has no `password_hash`, `POST /auth/login` now returns a generic 401 (instead of *"Password not set yet. Check your email for the setup link."*, which referenced a flow that no longer exists for new accounts).
- **Invite email template simplified.** The branch that sent a "click here to set your password" link is removed — when SSO is enabled the email points users to sign in, when SSO is disabled it confirms the password has been set by the admin.
- **Frontend invite dialog requires a password when SSO is disabled** — the password field is marked required, blocks submit on empty, and the help text reflects the new flow in all 8 supported locales.
- **SSO-mode invites without a password now set `auth_provider="sso"` on the new User** (was `"local"` by default). Without this, the SSO callback's "link existing user" branch refused to attach a `sso_subject_id` with the `auth_provider == "local"` guard, so invited users could never actually accept the invitation. Local-mode invites (password supplied) still get `auth_provider="local"` as before.

### Backend
- **Migration `076_purge_stale_sso_invitations`** — one-shot cleanup that deletes `sso_invitations` rows whose email matches a User who has actually signed in at least once (`last_login IS NOT NULL`). Removes the bloat accumulated by every install that ran on the pre-fix code paths, while keeping invitations visible for users whose accounts admin pre-provisioned but who never logged in. Idempotent (re-running drops nothing the second time); downgrade is a no-op since deleted invitations can't be reconstructed.

## [1.9.0] - 2026-05-12

**Provider / Consumer roles on Application↔Interface relations.** An
Interface is a contract between two Applications — a Provider and a
Consumer (with Bidirectional as the peer case). Turbo EA now models
this explicitly without splitting the metamodel.

### Added
- **Application role attribute** on `relAppToInterface`
  (Provider / Consumer / Bidirectional). Stored in
  `relations.attributes.flowDirection` to keep the storage schema
  neutral; surfaced in the UI as canonical EA role terminology.
- **Role-bucketed relation list** on the Interface card detail:
  `relAppToInterface` relations are split into "Provider Applications"
  and "Consumer Applications" sub-sections (Bidirectional apps appear
  in both). The same split applies in reverse on the Application card
  ("Provided Interfaces" / "Consumed Interfaces"). Unspecified
  relations get their own bucket so existing data isn't hidden.
- **Inline editor** on every relation row: a directional Material
  Symbol (`arrow_forward`, `arrow_back`, `sync_alt`) appears once a
  role is set; an unset dashed placeholder invites the user to assign
  one. Click to edit in a popover.
- **Optional details section** in the Add Relation dialog and in the
  diagram-side Relation Picker — appears only when the chosen relation
  type carries a schema, never blocks creation.
- **Dependency diagram (LDV) honours direction**: each
  Application↔Interface edge renders with arrowheads matching the
  Provider / Consumer / Bidirectional role, and the edge label is
  prefixed with `→`, `←`, or `↔` so the meaning is readable on
  monochrome print.

### Changed
- `relInterfaceToDataObj` no longer carries the flow-direction
  attribute. A DataObject is the payload an Interface transfers, not
  a direction-bearing endpoint.

### Backend
- Migration `074_relation_flow_direction.py` seeds the attribute on
  `relAppToInterface` using the guarded-UPDATE pattern, so
  admin-customised relation types are not overwritten.
- Migration `075_drop_flow_direction_from_interface_dataobj.py`
  reverses the equivalent change on `relInterfaceToDataObj`, again
  guarded so admin additions are preserved.
- `/reports/dependencies` edges now include `attributes` so the LDV
  can read `flowDirection` per edge.

## [1.8.0] - 2026-05-12

Diagramming overhaul — LeanIX-inspired UX on top of the embedded DrawIO editor.

### Added
- **Insert Cards dialog** with type chips, counts, search, and multi-select (with *Insert all* confirm past 50 results).
- **Per-relation-type Expand menu** on every card with three sections: *Show Dependency* (multi-select), *Drill-Down*, *Roll-Up*. Counts come from one `GET /cards/{id}/relation-summary` round-trip.
- **Drill-Down** turns a card into a swimlane container holding its picked children.
- **Roll-Up** wraps the current card + selected siblings inside a new parent container.
- **Right-click actions**: *Change Linked Card*, *Unlink Card*, *Link to Existing Card*, *Convert to Card*, *Convert to Container*.
- **View perspective dropdown** that recolors cells by card type (default), approval status, or any single-select field on the types currently on the canvas. Persists in `diagram.data.view` with a floating legend.
- **Hierarchy on canvas**: drag-in/drag-out of a same-type container prompts to attach/detach via `parent_id`; cross-type drops snap back; confirmed moves queue in a *Hierarchy Changes* bucket in the Sync drawer.
- **Robustness**: beforeunload warning when work is unsynced, local autosave every 5 s with restore prompt on reopen, louder "N unsynced" toolbar pill.
- **Edge-delete confirmation dialog** for edges carrying a real `relationId`. *No* re-inserts the edge in place.

### Changed
- **Card removal is visual-only.** Deleting a card from the canvas no longer prompts to archive; the card stays in inventory and its connected relation-edges silently disappear with it. Hand-drawn arrows are never auto-removed.

### Fixed
- Copy/paste of a synced card now deduplicates reliably.
- Edge deletions between expanded cards now open the confirm dialog.
- Restoring an autosaved draft no longer grey-stubs cards or strips chevron overlays.
- Drill-Down / Roll-Up / Show Dependency skip neighbours already on the canvas instead of duplicating them.
- Roll-up / drill-down are blocked when they would create a duplicate parent container.
- Collapse, restore, and container-delete no longer trigger stray "delete this relation?" dialogs.
- *Link to Existing Card* now works on plain DrawIO shapes drawn from the toolbar.
- *View Card Details* is hidden on unsynced cells.

### Backend
- `GET /cards/{id}/relation-summary` — per-relation-type counts + hierarchy block for the Expand menu.
- `GET /cards/counts` — per-card-type ACTIVE counts for the Insert dialog's type chips.
- `GET /cards?ids=…` — batch fetch by UUID list (used by the view-perspective recolor pass).
- Synced relation edges persist `relationId` so canvas-side deletes can issue the right `DELETE /relations/{id}`.

## [1.7.0] - 2026-05-11

### Added
- **Macro Capabilities — a new executive-level tier above L1.** The Capability Catalogue now consumes the `_macro-capabilities` artefact introduced in [`turbo-ea-capabilities` PR #85](https://github.com/vincentmakes/turbo-ea-capabilities/pull/85) (wheel `2026.5.11.505`). Cross-Industry ships 9 macros (MC-10 … MC-90) that partition its 41 L1s; any industry that adds macros later is picked up automatically. Macros render as a top tier above L1 in the catalogue browser, can be imported into the inventory as parent BusinessCapability cards, and their `capability_ids` rewrite the `parent_id` of the L1s they group so the import lands an instant Macro → L1 → L2 → L3 hierarchy. Existing standalone L1 imports are auto-relinked under the new macro on a subsequent macro import — surfaced in the existing `relinked` bucket of the import response.
- **`Macro` option on the BusinessCapability `capabilityLevel` enum**, with translations for all 8 locales. New imports get `capabilityLevel="Macro"`; pre-existing L1s keep `"L1"` even after relink. Migration `073` adds the option to existing installs.

### Changed
- **`BusinessCapability` hierarchy depth limit is now 6 for macro-rooted chains** (Macro → L1 → L2 → L3 → L4 → L5). Non-macro chains keep the prior 5-level cap unchanged. The macro-aware depth math in `cards._sync_capability_level` and `cards._check_hierarchy_depth` subtracts 1 from the chain depth when the root carries `capabilityLevel="Macro"`, so an L1 reparented under a macro stays `"L1"` and a 5-level descendant subtree under a macro still passes the depth gate.
- **Capability catalogue sort is now prefix-family-aware.** `MC-` ids always sort before `BC-` ids inside the catalogue browser; numeric ordering inside each family is unchanged (`BC-1.10` after `BC-1.9`, `MC-90` before `MC-100`). Without this the old comparator NaN-sorted any non-`BC-` id.
- **`CapabilityMapReport` recognises macros as level-0 roots,** so the "Level 1" / "Level 2" dropdown labels each tier correctly when macros are present (without this, every label would silently shift one slot).
- **Pinned `turbo-ea-capabilities>=2026.5.11.505`** in `backend/pyproject.toml` so installs pick up the macro artefact.

## [1.6.3] - 2026-05-10

### Performance
- **Inventory boot is materially faster — second pass.** Real-world HAR capture revealed that even after the 1.6.1 bootstrap work, navigating to `/inventory` still fanned out to ~13 boot-time GETs. Two follow-up fixes close that:
  - **`/ai/status` is now a singleton hook.** Four components (`CardDetailSidePanel`, `CreateCardDialog`, `CardDetail`, `PortfolioReport`) used to each fire their own `api.get("/ai/status")` from a bare `useEffect`; on Inventory all three concurrent mounts produced three duplicate requests per page load. They now share `useAiStatus()` with the same `_cache` + `_inflight` + `_listeners` pattern as the sibling singleton hooks, so all consumers attach to one fetch. Top-level `invalidateAiStatus(value?)` export mirrors the sibling hooks for cache invalidation after admin edits.
  - **`primeBootstrap()` is now awaited** in `useAuth.loadUser` before the authenticated UI mounts. Previously it was fire-and-forget, so every per-hook fallback fetch (`/settings/date-format`, `/settings/app-title`, `/settings/bpm-enabled`, `/settings/ppm-enabled`, `/settings/enabled-locales`, `/settings/currency`) raced bootstrap and fired its own `GET` because the singleton cache was still empty when the component mounted. Awaiting bootstrap adds one round-trip to first paint after login but eliminates seven redundant boot fetches that race on every page navigation. On a slow-DB instance this is a large net win; on a healthy backend it's invisible.

## [1.6.2] - 2026-05-10

This release is a stress-test pass: shaking out a real-world large-dataset workflow (the bundled 9329-entry capability catalogue plus thousands of demo cards on a real Unraid install) surfaced two unrelated UI regressions where bulk frontend operations fanned out an unbounded number of parallel HTTP requests. Both are fixed here, plus a third unrelated regression to the `BusinessProcess` card-type colour spotted along the way.

### Fixed
- **Catalogue imports no longer crash on large selections.** Importing more than 2000 entries from the Capability / Process / Value Stream catalogue used to fail with a 422 (the backend caps `catalogue_ids` at 2000 per request, and the UI sent everything in one shot — selecting all 9329 capabilities reliably blanked the dialog and tripped the React error boundary). The frontend now batches the selection into chunks of 500 and POSTs them sequentially with a per-batch progress bar; partial failures preserve already-committed batches and report how far the import got.
- **Bulk archive / bulk delete no longer trip Chrome's `ERR_INSUFFICIENT_RESOURCES` or report cascade-race responses as failures.** The Inventory used to dispatch one parallel `POST /cards/{id}/archive` (or `DELETE /cards/{id}`) per selected card; with thousands of cards Chrome's per-origin socket pool exhausted before the requests left the browser. Two intermediate frontend workarounds (a 5-worker queue, then a "treat 400/404 as idempotent" adapter) didn't fully solve it because the per-card endpoints aren't designed to compose into a coherent batch. **New approach: server-side `POST /cards/bulk-archive` and `POST /cards/bulk-delete` endpoints** that take the full id list and process it in a single database transaction — no parallel HTTP fan-out, no cascade race (parent + descendant in the same input both end up in the desired state because they're resolved together), no per-card retry logic on the client. The frontend dialog now makes one round-trip per bulk action instead of N. Skipped items (already-archived, missing, etc.) are reported in a structured `skipped` list rather than as errors.

### Added
- **Mass restore from Inventory.** When viewing archived cards (filter "Show archived") and selecting multiple, a *Restore* button now appears alongside *Permanently delete*. Backed by the new `POST /cards/bulk-restore` endpoint, which mirrors `bulk-archive` for the inverse operation: one transaction, structured `skipped` reporting (`already_active` / `not_found`), idempotent semantics. Works with selections of any size — the bulk endpoint caps each request at 10 000 cards.
- **`BusinessProcess` card type built-in colour restored to `#028f00`.** The seed default had drifted to `#e65100` (orange); existing installs on the original colour were unaffected, but any reseed picked up the wrong default. Migration `072` performs a guarded `UPDATE` on the `card_types` row only if its colour still matches the drifted value, so customers with the original colour or with admin-customised colours are left untouched. Hardcoded `#e65100` / `#8e24aa` fallbacks in `ProcessNavigator` and the dashboard activity stream were realigned to the new token, and the `CLAUDE.md` metamodel reference table (which had been wrong since the relationship-rework commit) plus `frontend/UI_GUIDELINES.md` were corrected.

### Changed
- **Built-in metamodel default convention.** `CLAUDE.md` now documents that editing a built-in card type's `color` / `icon` / `label` in `seed.py` has zero effect on existing installs (the seed only inserts missing rows), and that any such change must be paired with a guarded `UPDATE` migration. `072_restore_business_process_color.py` is the canonical pattern.

## [1.6.1] - 2026-05-10

### Performance
- **App boot is materially faster.** Three independent fixes collapse the per-page-navigation chatter that used to dominate boot time on the inventory and dashboard pages.
  - Module-level singleton hooks (`useMetamodel`, `useDateFormat`, `useCurrency`, `useBpmEnabled`, `usePpmEnabled`, `useTurboLensReady`) had a race where multiple components mounting simultaneously each saw an empty cache and fired their own `GET`. They now share a single inflight promise, so concurrent first-callers attach to one fetch instead of N. The pattern is now documented in `CLAUDE.md` under Frontend Conventions so any new singleton hook follows it from the start.
  - **New `GET /api/v1/settings/bootstrap`** returns currency, date format, app title, BPM/PPM/TurboLens toggles, enabled locales, fiscal-year start, BPM row order, and the principles-tab toggle in one round-trip. The frontend calls it once after login (`useAuth.loadUser`) and primes each per-hook singleton cache via top-level `invalidate*` exports so first-mount components skip their own `GET`. Per-endpoint reads remain for selective refresh after admin edits. New boot-time public settings should be added to bootstrap rather than introducing another per-setting endpoint.
  - **Default-logo / default-favicon redirects now carry `Cache-Control: public, max-age=300`,** so browsers stop re-doing the round-trip on every page navigation. The static target was already cached by nginx; only the redirect step was un-cached.

### Security
- **Removed unused `gosu` binary from the bundled `db` image.** The upstream `postgres:18-alpine` image bundles a `gosu` binary built against an older Go stdlib that Trivy flags for 8 CVEs (`CVE-2026-33811`, `-33814`, `-39820`, `-39823`, `-39825`, `-39826`, `-39836`, `-42499`). `gosu` is only invoked by the entrypoint when running as root to drop privileges; our image runs as a fixed non-root UID, so the binary was never invoked at runtime. Deleting it during image build closes all 8 alerts without changing observable behaviour.

## [1.6.0] - 2026-05-09

### Upgrade notes

- **GHCR image users: pull the new `docker-compose.yml` too, not just the image.** The bundled `turbo-ea-capabilities` wheel grew significantly in this release (now 9329 capabilities + 1273 processes + 64 value streams), and the catalogue browsers exercise it on every visit. The default `BACKEND_MEMORY_LIMIT` was bumped from `512M` → `2G` to accommodate this. If you only run `docker compose pull && docker compose up -d` without also pulling the new compose file (or without removing an explicit `BACKEND_MEMORY_LIMIT=512M` from your `.env`), your container keeps the old 512M cap and may OOM-cycle on first hit to a catalogue page or any large `?page_size=` inventory request. The safe upgrade flow is:
  ```bash
  git pull              # picks up the new docker-compose.yml + .env.example
  docker compose pull   # pulls the new images
  docker compose up -d
  ```
  Symptoms of the old cap on the new image: `docker compose ps` shows `Up Xs (healthy)` flickering, `dmesg | grep oom` shows `Memory cgroup out of memory: Killed process … (uvicorn) anon-rss:5XXMB`, and the browser shows a wave of `502` errors on every endpoint. Bumping the cap to `1G` (or removing the `BACKEND_MEMORY_LIMIT` line entirely so the new `2G` default kicks in) resolves it.

### Added
- **Process Catalogue** at `/process-catalogue` — browse the bundled APQC-PCF business-process tree (Category → Process Group → Process → Activity, ~1200 entries) and import selected entries as `BusinessProcess` cards in bulk. Subtypes are derived from the catalogue level; hierarchy is preserved through `parent_id`. On import, `relProcessToBC` (supports) relations are auto-created to every existing `BusinessCapability` whose ID appears in the process's `realizes_capability_ids` (skipped silently when the target card hasn't been imported yet).
- **Value Stream Catalogue** at `/value-stream-catalogue` — browse the bundled value-stream library (Acquire-to-Retire, Order-to-Cash, Hire-to-Retire, …) and import streams + stages as `BusinessContext` cards (subtype Value Stream). Stages land as children of their parent stream; selecting a stage alone automatically pulls in the parent. On import, `relBizCtxToBC` (stage → capability) and `relProcessToBizCtx` (process → stage) relations are auto-created to every existing target.
- **`POST /process-catalogue/import`**, **`POST /value-stream-catalogue/import`**, plus the matching `GET` payloads and admin `update-status` / `update-fetch` endpoints. The wheel ships all three artefact types in a single download, so any one of the three "Fetch update" admin actions hydrates all three caches at the same time.

### Changed
- **Reference Catalogues section in the user menu is now collapsible** (Capability + Process + Value Stream + Principles) and starts collapsed by default to keep the menu compact. Open/closed state is persisted in `localStorage`. The drop-down now shows a chevron next to the section header.
- **Frontend catalogue UI generalised into `frontend/src/features/reference-catalogue/`** — `<CatalogueBrowser>`, `<CataloguePage>`, `IndustryFilter`, the CSS, and the types are shared across all three catalogues. The accent and selection colours are driven by CSS custom properties (`--tcc-accent`, `--tcc-selection`) so each per-catalogue page passes its brand colour without duplicating the stylesheet.
- **`turbo-ea-capabilities` minimum version bumped to `>=2026.5.10.494`** — first the move to `schema_version=2` (which ships `business-processes.json` + `value-streams.json` alongside `capabilities.json`), then the latest content drops. The bundled wheel now carries 9329 capabilities, **1273 processes** (up from 1211), and 64 value streams across all eight supported locales.
- **Backend catalogue services refactored**: cross-cutting concerns (PyPI fetch + wheel extraction, settings cache, locale resolution, BFS ordering, existing-card lookup) extracted to `backend/app/services/catalogue_common.py` so the three per-catalogue services stay focused on their own import semantics.
- **Backend default memory limit raised from 512M → 2G.** The bundled `turbo-ea-capabilities` wheel + the metamodel + optional demo seed sit around 250–500M at idle on x86 hosts, and request-time spikes (e.g. `?page_size=10000` inventory dumps, large bundled catalogue payloads, long-lived SSE connections) regularly cross the previous 1G ceiling, OOM-killing the backend mid-request under cgroup limits. The `BACKEND_MEMORY_LIMIT` env var is unchanged — set it back to 1G if you've disabled SEED_DEMO/SEED_BPM/SEED_PPM and rarely use the catalogue browsers, or 512M for the most aggressive tightening.

## [1.5.1] - 2026-05-08

### Changed
- **Archiving no longer permanently deletes cross-boundary peer relations.** When a card is archived without cascading to a peer, the `relations` row is now kept in the database and simply hidden from active views (the `GET /relations` filter, dependency reports, capability heatmap, RelationsSection, etc.) for as long as either end is archived. Restoring the card automatically re-exposes the row — no more re-linking by hand. Hard-delete and the 30-day auto-purge still clean up referencing rows, so archived-then-purged cards leave nothing behind. The `card.archived.batch` audit event no longer carries `severed_relation_count` since severance no longer happens.

### Fixed
- **iPhone-width layout regressions on the Card Detail side panel and EA Delivery → Initiatives tab.** The Card Detail side panel header now lets the data-quality / lifecycle / approval badges wrap to a second row on `xs` viewports so the title and subtype no longer truncate to "A…" / "p…". The EA Delivery page header wraps the "New artefact" / "New ADR" button to its own line on narrow viewports instead of overlapping the description text. The Initiatives tab swaps its 320 px sticky sidebar for a left-anchored MUI Drawer on `xs` so the workspace can use the full viewport width; the drawer auto-closes when an initiative is selected.
- **Restore dialog warning narrowed.** The cascade warning previously claimed both parent links *and* peer relationships had to be re-linked manually after restore. Peer relationships now come back automatically, so the copy was misleading; it now only mentions parent links severed by the disconnect / reparent strategies. Re-translated into all 8 supported locales (the previous string was English-in-every-file).
- **Inventory column picker — Type and Name are now always-on.** Deselecting the Type or Name columns broke row identification and downstream features in subtle ways. They now render as checked + disabled (greyed out) with an "Always visible" tooltip, and "Clear all" preserves them. Backwards-compatible: any saved column preferences that omitted them get them merged back in on load.
- **Inventory column picker — Tags column is now in the Default columns set.** The Tags column was rendered unconditionally and missing from the picker entirely, so users couldn't toggle it off and a default-column reset wouldn't bring it back if it had ever been hidden by a custom column profile. It is now exposed under Default columns alongside Type / Name / Path / etc., on by default, and a one-time migration adds it to existing users' saved column selection so they don't lose the column visually.
- **Inventory mass-selection toolbar overflowed on iPhone.** The Mass Edit / Archive / Clear Selection buttons sat in a fixed-gap flex row that wrapped text inside each button on narrow viewports ("Mass Edit" rendered as two stacked lines, etc.). The toolbar now wraps to multiple rows with `flexWrap`, the buttons keep their text on a single line via `whiteSpace: nowrap`, and the desktop layout is unchanged.
- **Inventory filter drawer no longer closes on every keystroke on iPhone.** The mobile drawer was wired to dismiss itself on any filter change, including each character typed into the search field. The drawer now stays open while the user filters; it dismisses via the backdrop, swipe, or the explicit collapse button.

## [1.5.0] - 2026-05-08

### Added
- **Archive and delete dialogs now ask what to do with children and related cards.** When archiving or deleting a card that has children (via `parent_id`), a strategy chooser appears with three options: archive/delete all descendants too (cascade), keep children as root cards (disconnect their `parent_id`), or move children up to the grandparent (reparent — hidden when no grandparent exists). When the card has peer relations, the same dialog lists every linked card grouped by relation type with checkboxes so the user can opt to archive/delete those cards in the same operation. Inventory bulk actions reuse the same dialog with a global toggle to also process every selected card's direct relations.
- **`GET /cards/{id}/archive-impact`** endpoint surfaces the children, grandparent, and peer relations the dialog needs in one round-trip. Hidden card-types and already-archived peers are filtered.
- **Restore dialog cascades back the bubble.** Restoring a card now offers a preview of the children and peer cards that were archived together with it (read from the latest `card.archived.batch` audit event). Each passenger has a checkbox; ticked passengers are flipped back to ACTIVE in the same operation. The same dialog also notes that severed parent links and peer relationships do not come back automatically — they have to be re-linked by hand.
- **`GET /cards/{id}/restore-impact`** endpoint lists the still-archived passengers from the latest archive batch.

### Changed
- **`POST /cards/{id}/archive`** and **`DELETE /cards/{id}`** accept an optional JSON body `{child_strategy, related_card_ids, cascade_all_related}`. The endpoints now return a richer response (`primary` + affected ID lists for archive; `deleted_card_ids` + affected ID lists for delete). Callers who omit the body but have direct children get **409 Conflict** with `{"error": "children_present"}` so they make a deliberate choice. Backwards-compatible when the card has no children.
- **`POST /cards/{id}/restore`** accepts an optional `{also_restore_card_ids: [...]}` body and returns `{primary, restored_passenger_ids}`. Existing callers that send no body still get a single-card flip.
- **APPROVED children whose `parent_id` is mutated by `disconnect` or `reparent` become BROKEN** — same rule as the existing manual `parent_id` edit.
- **Archive now severs every relation that crosses out of the archived set.** Peer rows between the archived card and a card that stays active are deleted. Rows between two cards that were archived together (cascade bubble + ticked peers) survive, so they reappear in the active landscape if both ends are later restored. The existing `disconnect`/`reparent` strategies already cleared `parent_id`; the relations table is now treated symmetrically.

### Fixed
- **Auto-purge no longer fails on cards that still have children pointing at them.** The hourly purge loop now disconnects any stranded children (`parent_id = NULL`) before deleting the parent, fixing a latent FK violation that would have hit historical data created before the new strategy chooser shipped.
- **Hard-deleting a card with children no longer fails with an integrity error.** The new cascade/disconnect/reparent flow handles the `cards.parent_id` self-FK properly.
- **`GET /relations` no longer returns rows whose source or target is archived**, mirroring the existing hidden-type filter. Defends against historical or manually-created rows that the new sever-at-archive rule didn't touch.

## [1.4.0] - 2026-05-08

### Added
- **EA Principles Reference Catalogue.** A curated set of 10 industry-standard EA principles (Reuse before Buy before Build, Prefer fully managed Services, Business value-driven Architecture, One capability One solution, Exit Strategy, TCO, Seamless Integration, Technical Debt, Legal & Regulatory Compliance, Security by Design) is now browsable from the user menu. Admins can multi-select entries and import them into the EA principles register; imports are idempotent — re-running an import skips already-imported entries and survives title edits via a sticky `catalogue_id`.
- **Reference Catalogues section in the user menu.** The Capability Catalogue and the new Principles Catalogue are grouped under a `REFERENCE CATALOGUES` section header in the avatar dropdown, mirroring how the `ADMIN` section is rendered.
- **Demo dataset now ships with 5 EA principles pre-seeded.** Running `SEED_DEMO=true` populates the first 5 catalogue principles so the NexaTech demo has a realistic principles landscape; the remaining 5 stay catalogue-only so users can test the import workflow.

### Changed
- **`ea_principles` table gains a `catalogue_id` column** (nullable, indexed) so principles imported from the catalogue carry a stable, locale-agnostic identifier independent of their display title.

## [1.3.0] - 2026-05-07

### Changed
- **EA Delivery — Initiatives tab redesigned as a two-pane workspace.** The previous vertical stack of expandable cards with a 3-column artefact grid is replaced by a left-side initiative tree (search + Status / Subtype / Artefacts filters + favourites, indented hierarchy with tree guide lines, synthetic "Unlinked artefacts" row at the top) and a right-side workspace that shows the selected initiative's deliverables, child initiatives, and details. The selection is URL-backed (`?initiative=<id>`), so refreshes and shared links preserve context. Cards/list view toggle removed in favour of the two-pane layout.

### Added
- **Single primary "+ New artefact" CTA on the EA Delivery page header**, with a dropdown for SoAW / Diagram / ADR. Each option pre-links to the currently selected initiative. Per-section "+ Add" buttons on empty deliverable groups give the same flow inline.
- **Diagram creation from the Initiatives tab.** Diagrams could previously only be linked from this tab, not created. The `+ New artefact ▾` menu now exposes "New Diagram", which opens the existing Diagrams create dialog (extracted to `CreateDiagramDialog` for reuse) pre-linked to the selected initiative and routes to the editor on save.

### Fixed
- **EA Delivery URL params no longer wipe each other.** Switching tabs preserved the `?tab=` param but the underlying setter was destructive — clicking a tab would silently drop any other query string (now used by the new `?initiative=` param). Replaced with a merge-style `updateParams` helper.

## [1.2.2] - 2026-05-07

### Fixed
- **AI description suggest available in card side panel.** The AI suggest icon in the Description section header was only wired into the full-page card view, so opening a card via the inventory eye-icon side panel hid the feature even when AI was enabled. The side panel now fetches AI status, exposes the suggest button under the same gating (AI enabled, edit permission, not archived, no pending suggestion), and renders the `AiSuggestPanel` above the tabs to apply or dismiss results.

## [1.2.1] - 2026-05-07

### Fixed
- **Demo saved views and saved reports.** Demo `BOOKMARK_DEFS` now use the `Filters` shape the inventory page actually reads (`types`, `subtypes`, `lifecyclePhases`, etc.) and column keys with their `core_` / `attr_` prefixes; demo `SAVED_REPORT_DEFS` configs now use the keys each report component's `consumeConfig` effect reads. Previously both loaded as no-ops because the shapes didn't match anything the frontend recognised. Backed by new `test_seed_demo` checks so future drift fails CI.
- **Survey response acceptance now writes a card.updated audit event.** Applying a survey response would silently update card attributes without leaving any trace in the History tab. The `apply_responses` endpoint now publishes a `card.updated` event with the same payload shape as the regular PATCH path plus a `source: "survey_response"` discriminator and the survey/response IDs.
- **History tab attribute changes now show field labels, not raw keys.** Card History was rendering attribute changes by their internal key (e.g. `attr_costTotalAnnual` for survey-driven updates, `costTotalAnnual` for PATCH updates) instead of the metamodel-defined label. `HistoryTab` now resolves attribute keys against the card type's `fields_schema` so users see "Total Annual Cost" — works for both the new `attr_X` survey payload format and the existing PATCH-attribute-snapshot format.

### Changed
- **Demo saved reports refreshed.** Replaced the Technology Lifecycle and Application Dependencies presets (which needed extra clicks to be useful) with two more interesting examples: **Application Portfolio by Organization** (apps grouped by the owning Organization, coloured by time model) and **Cost by Provider (Apps + IT Components)** (annual cost rolled up by vendor across related applications and IT components). Also fixed the existing **Application Portfolio Overview** preset, which used a bare attribute key for grouping (`businessCriticality`) instead of the prefixed form (`attr:businessCriticality`) the report writes when the user clicks Save — the preset now actually applies.
- **Dependencies view dark-mode readability.** Card-type colors used for node borders, type labels, and swim-lane labels are now lightened in dark mode so darker palette entries (BusinessCapability navy, DataObject purple, etc.) read cleanly against the dark paper. Applies to both the Layered Dependency View and the tree view inside the Dependencies report.
- **Dashboard chart tooltip text in dark mode.** Recharts tooltips now also pass `labelStyle` / `itemStyle` through the theme palette — without those, Recharts kept the default near-black text inside the dark-themed tooltip wrapper, so hover labels were unreadable.
- **ADR register row hover affordance.** Rows in `/ea-delivery` ADR list now show a pointer cursor and a stronger hover background, signalling that rows are clickable.
- **Diagram editor / viewer top toolbar hidden on iPad.** The Back / Edit / Sync bar at the top of the diagram pages was hidden / out of reach on iPad Safari while the URL bar was visible — `100vh` reports the larger layout-viewport size, which let the editor extend past the visible area. Switched the page-level height calc to `100dvh` (with a `@supports` fallback to `vh` for older browsers) so the editor tracks the actual visible viewport. Affects both `DiagramEditor` and `DiagramViewer`.

## [1.2.0] - 2026-05-07

### Added
- **Inventory: pop-out card detail side panel.** Each name cell now has an eye icon that opens a right-anchored side panel showing the card's full detail without leaving the inventory grid. Clicking the name itself still navigates to the full card page.
- **Inventory: separate Name and Path columns.** The Name column now shows just the card's own name; a new Path column shows the breadcrumb to the parent and is shown by default. Both columns can be toggled in the column selector.
- **Inventory column selector: Default columns section.** The previously always-visible columns (Type, Name, Path, Description, Subtype, Lifecycle, Approval Status, Data Quality) are now listed at the top of the column selector and can be deselected — useful for tightening a saved view to just the columns you need.
- **Import: read-only field warning.** Importing rows that supply values for read-only or calculated fields (e.g. `attr_capabilityLevel`) now surfaces a warning per row and skips the value rather than silently passing it through. The import still proceeds.

### Changed
- **Top-nav links open in a new tab on Ctrl/Cmd/middle-click.** Inventory, Reports, BPM, PPM, EA Delivery, the Reports submenu, the brand logo, the user-menu admin items, and a card's name in the Inventory grid now render as real anchors. Plain clicks behave as before.
- **Top-nav Create button.** Clicking Create now opens the Create Card dialog over the user's current screen instead of routing them to `/inventory?create=true` first. The previous URL still works for any saved deep links.
- **Export filenames include time.** XLSX/PPTX/DOCX/CSV exports for inventory, reports, SoAW documents, ADRs, and the cards CSV API now use a `YYYY-MM-DD_HHMM` local-time stamp so multiple same-day exports don't collide.

## [1.1.0] - 2026-05-06

### Added
- **Multi-select export of Architecture Decision Records to Word.** The Decisions tab on EA Delivery now has a checkbox column on the ADR grid; selecting one or more rows reveals an "Export to Word" button that generates a single styled `.docx` with a cover page, a table of contents (when more than one decision is selected), and one section per ADR containing reference, title, status, metadata, Context / Decision / Consequences / Alternatives, linked cards, and signatures. Useful for circulating the decisions taken during an architecture review meeting as a single deliverable.

## [1.0.9] - 2026-05-06

### Changed
- **Excel export/import is now portable across instances.** The export sheet replaces the per-instance `parent_id` UUID with a `parent_path` column (a `" / "`-separated chain of ancestor names, with `\` and `/` both escaped), inspired by LeanIX's LDIF approach. Import resolves the parent by walking that path against the target instance's hierarchy and falls back to the legacy `parent_id` column for same-instance round-trips. A source `id` that doesn't match any local card no longer hard-fails the row — it's demoted to a "create" with a warning so a full-dataset export drops cleanly into a fresh tenant. Empty required attributes on a create are also demoted from a blocking error to a warning, since the backend treats required fields as a data-quality signal rather than a hard constraint — incomplete source data now imports and is reflected in the card's quality score instead of stopping the whole migration. Ambiguous parent paths (siblings with identical names) emit a warning and pick the first match; users can still disambiguate by including the GUID column.

## [1.0.8] - 2026-05-06

### Security
- **Upgraded bundled pip in the `mcp-server` image too.** `1.0.7` patched the `backend` image but missed the optional `mcp-server` image, which is built from the same `python:3.12-alpine` base and shipped its own pip 25.0.1 — Trivy kept flagging `CVE-2025-8869`, `CVE-2026-1703`, and `CVE-2026-6357` against the published `mcp-server` image. The mcp-server stage now upgrades pip past `pip>=26.1` before installing the app, with the same rationale (pip is never invoked at runtime; this is purely scan hygiene).

## [1.0.7] - 2026-05-06

### Security
- **Triaged the second wave of Trivy findings: removed dead Java JARs from the drawio webapp, upgraded bundled pip past three CVEs, and extended the gosu allowlist with sixteen new Go stdlib advisories.** The frontend image is `nginx:alpine` (no JRE), so the upstream `WEB-INF/lib/*.jar` payload bundled by `jgraph/drawio` (commons-fileupload, commons-io, commons-lang3) was unreachable dead weight that Trivy kept re-flagging — it is now stripped during the `frontend` build. The backend image's bundled pip is bumped past `pip>=26.1` to clear `CVE-2025-8869`, `CVE-2026-1703`, and `CVE-2026-6357` even though pip is never invoked at runtime. Sixteen additional Go stdlib CVEs in the upstream `gosu` binary shipped by `postgres:18-alpine` (net/http, net/url, net/mail, net/textproto, html/template, encoding/asn1, encoding/pem, crypto/x509, crypto/tls, archive/tar, os.Root) are added to `.github/trivy-allowlist` with the same "gosu only does setuid+exec" rationale as the existing block — they cannot be rebuilt from this repo and land when postgres rebuilds against Go 1.25.9+ / 1.26.2+.

## [1.0.6] - 2026-05-06

### Changed
- **Deleting a user from the Users admin page now actually removes the row.** The delete handler used to flip `is_active = False` (soft delete), which made the user disappear from the table client-side but reappear on refresh because the list call requests `include_inactive=true`. The handler now hard-deletes; a new Alembic migration (`070_user_fk_ondelete_set_null`) adds `ON DELETE SET NULL` to every author / owner / assignee FK that pointed at `users.id` without an `ondelete` clause so the cascade works at the DB layer (and drops `NOT NULL` on `ppm_status_reports.reporter_id` and `process_assessments.assessor_id` so authorship can outlive the author). Tables already configured with `CASCADE` (stakeholders, comments, bookmarks, favorites, saved reports, notifications, survey responses) are unchanged. The "Disable login" action is unchanged — operators who want to retain an audit author can still deactivate instead of delete. The last active admin can no longer be deleted.

### Fixed
- **Invitation and test emails now use the configured installation name and stop naming the SSO provider.** The "You've been invited to …" subject and body, plus the SMTP test email, were hardcoded to "Turbo EA" instead of the admin-configured app title. The SSO variant additionally said "sign in with Microsoft" (or whichever provider was configured), which is misleading when the deployment is rebranded. All three variants now read from the configured app title and the SSO copy is provider-agnostic ("Click the button below to sign in").
- **SMTP failures during invitation send are no longer silent.** `email_service._send_sync` previously logged the SMTP exception and swallowed it, so `POST /users` always returned 201 even when the invitation never left the building (e.g. wrong `SMTP_USER` / `SMTP_PASSWORD` → `SMTPAuthenticationError`). The send helpers now propagate the underlying exception; the user-invite endpoint catches it, keeps the created user (since the row was already committed), and returns the SMTP error message back in the response under `email_error`. The Users admin page renders that as a warning banner so the admin sees "the account was created but the email could not be sent — fix SMTP and re-send" instead of a misleading success. The `POST /settings/email/test` endpoint now also returns the actual SMTP error message in its 502 body and 400s when SMTP isn't configured at all.

## [1.0.5] - 2026-05-06

### Changed
- **Bundled Ollama now exposes an `OLLAMA_KEEP_ALIVE` sample-env setting.** Operators can keep the selected AI model warm between requests by setting `OLLAMA_KEEP_ALIVE` in `.env` (for example `24h` or `-1` to keep it loaded indefinitely), instead of being limited to the upstream 5-minute default.

## [1.0.4] - 2026-05-06

### Fixed
- **Trivy publish workflow now actually runs.** The allowlist file added in `1.0.2` was named `.github/trivy-allowlist.yaml`, but Trivy 0.65+ infers the ignorefile format from the extension — `.yaml` triggers the YAML schema parser, which fails on bare `CVE-XXXX-YYYYY` lines (`yaml decode error: cannot unmarshal !!str into result.IgnoreConfig`). Trivy aborted before producing the SARIF, breaking the publish for all five images. Renamed to `.github/trivy-allowlist` (no extension → plain-text parser) and added an inline note in the file header so future renames don't regress this.

## [1.0.3] - 2026-05-06

### Fixed
- **Surveys can now target a single specific card.** A new "Specific cards" filter in the Survey Builder lets admins pick one or more exact target cards (filtered to the chosen card type), alongside the existing "Cards related to" relation-based filter. Previously the only card picker was the relation filter, so picking a single card silently excluded it (the resolver looked for cards *related to* it, not the card itself), producing zero recipients.
- **Survey response form now shows translated labels instead of raw keys.** The card type chip, subtype chip, section names and select-option values displayed under "Current value" are now resolved through the metamodel's translations. The backend `respond` endpoint enriches the survey snapshot with the live metamodel translations so existing surveys benefit without re-saving.
- **Demo seed surveys now reference fields that exist on their target card type.** The Application survey no longer asks to maintain the removed `vendor` text field (Applications use the Provider relation instead) and the IT Component survey no longer references the non-existent `supportLevel` field. A new `test_survey_field_keys_match_target_type` test in `tests/services/test_seed_demo.py` prevents this drift in the future.
- **Count badges on the My Tasks tabs (Todos / Surveys) no longer get clipped.** The Tab labels positioned the count Badge with `right: -12` but the parent Tabs/Tab containers had `overflow: hidden`, so the floating badge was clipped on the right edge. Added right padding and forced `overflow: visible` on the tab + scroller.
- **Survey Builder now shows localized field-type labels (e.g. "Single Select", "Sélection unique") instead of raw keys** (`single_select`) in the field-list type chip. Reuses the existing `common:fieldTypes.*` translations already used by the metamodel field editor.

## [1.0.2] - 2026-05-06

### Security
- **Triaged the Trivy baseline and added apk patch-upgrade to every runtime image stage.** Each runtime Dockerfile stage (`backend`, `db`, `frontend`, `nginx`, `mcp-server`) now runs `apk upgrade --no-cache` before installing its app payload, so apk-package CVEs in the pinned alpine bases are picked up automatically when fixes ship in the alpine repo. Findings that cannot be fixed from this repo — build-stage-only CVEs in `alpine/git:v2.47.2` (drawio clone) and `node:20-alpine` (npm dev deps), and upstream Go binaries (`gosu` in `postgres:18-alpine`, the `ollama` binary) — are now captured with rationale in `.github/trivy-allowlist.yaml` and re-evaluated quarterly. The Trivy gate stays non-blocking (`exit-code: 0`) for this release; a follow-up will flip it to enforcing once the apk-upgrade chain has drained the backlog.

## [1.0.1] - 2026-05-06

### Fixed
- **Bundled edge nginx now starts on IPv4-only hosts and defaults to standard public ports in the sample env file.** The generated nginx config no longer forces IPv6 `listen [::]` sockets when the container runtime does not support them, but operators can re-enable them with `NGINX_ENABLE_IPV6=true` on dual-stack hosts. The stock root-only `user` directive is stripped from the nginx main config to avoid non-root startup noise, and `.env.example` now defaults to `HOST_PORT=80` / `TLS_HOST_PORT=443` so direct TLS deployments land on the normal public ports without extra edits.

## [1.0.0] - 2026-05-05

`1.0.0` is a stability declaration, not a feature release. The code shipping here is the same code that shipped in `0.71.0`, plus the supply-chain hardening and contributor-flow changes below. What's actually new is the **commitment** that `1.x` will not break operators within a major version line — see [`docs/reference/compatibility.md`](docs/reference/compatibility.md) for the full contract (Alembic migrations stay additive, the seeded metamodel and `/api/v1/` surface stay stable, permission keys stay stable, and removals go through a deprecation cycle).

### Added — Stability commitment
- **Documented backwards-compatibility policy for the `1.x` line.** New `docs/reference/compatibility.md` spells out what's covered (database schema, REST API under `/api/v1/`, permission keys, the seeded built-in metamodel, encrypted-at-rest secret format) and what's not (internal Python module layout, JSONB blob shapes, frontend internals, operator-introduced metamodel customisations). Every covered change goes through a deprecation cycle: marked in minor `N`, kept working in `N+1`, earliest removal in `N+2` or `2.0`. For deprecated REST endpoints, the response now carries `Deprecation: true` and `Sunset` headers per RFC 8594.
- **Pre-release channel documented.** New `docs/reference/releases.md` covers GHCR tag conventions, when an `-rc.N` is required (breaking-layout minors), the 48–72h bake window, and the maintainer release checklist. The publish workflow's existing `flavor: latest=auto` already excludes prereleases from `:latest` / `:X.Y` / `:X`, so RC tags only ship as `:X.Y.0-rc.N`. On the GitHub Release side the prerelease flag is flipped manually for now (`gh release edit vX.Y.0-rc.N --prerelease`); a future minor will automate that.

### Added — Supply chain
- **Container images on GHCR are signed with cosign keyless OIDC.** Every image in the multi-arch matrix (`db`, `backend`, `frontend`, `nginx`, `mcp-server`) is now signed by digest after build-push. There is no shared signing key — the certificate is issued by Sigstore's Fulcio for the workflow identity and recorded in the public Rekor transparency log. Operators can verify before pulling: `cosign verify --certificate-identity-regexp 'https://github.com/vincentmakes/turbo-ea/.+' --certificate-oidc-issuer 'https://token.actions.githubusercontent.com' ghcr.io/vincentmakes/turbo-ea/backend:1.0.0`. The signature applies to the manifest list digest, so one verification covers both `linux/amd64` and `linux/arm64`. Full reference in `docs/admin/supply-chain.md` and the new "Verifying images" subsection of the README Quick Start.
- **Trivy scans every published image for HIGH and CRITICAL CVEs and uploads the result as SARIF to the GitHub Security tab.** The gate is intentionally **non-blocking** at `1.0.0` (`exit-code: 0`) — the alpine bases used by every image carry baseline musl-libc and apk transitive findings that would block all publishes from day one. The scan is informational so findings are visible and triageable; a follow-up release will populate `.github/trivy-allowlist.yaml` with rationale per CVE and flip the gate to enforcing.
- **SBOM generation was already on (`sbom: true` on `docker/build-push-action`)**; this release just makes it discoverable. Buildkit emits an SPDX SBOM as an OCI referrer for every image — pull it with `docker buildx imagetools inspect --format '{{ json .SBOM }}' <image>:<tag>`. Useful as input to operator-side vulnerability scanning or component inventory.

### Changed — CI hardening
- **All GitHub Actions are pinned to 40-character commit SHAs.** Floating major tags like `@v6` silently re-resolve when the upstream maintainer pushes a new release; pinning freezes the action source until Dependabot proposes a deliberate update through the existing monthly `github-actions` ecosystem refresh. The blast radius was largest in `ci.yml`'s `openapi-spec` job, which holds `contents: write` and auto-commits regenerated OpenAPI specs to `main` with `[skip ci]` — pinning closes the path where a compromised upstream account could push to `main` without any diff in this repository. The pin set covers `actions/{checkout,setup-python,setup-node}`, `dorny/paths-filter`, the full `docker/*` stack, and `softprops/action-gh-release` (which previously had a `# TODO: pin to a SHA before merging` comment that is now resolved).

### Added — Contributor flow
- **`SECURITY.md` at the repo root** documents private vulnerability reporting via [GitHub Advisories](https://github.com/vincentmakes/turbo-ea/security/advisories/new) instead of "contact me via my GitHub profile". Includes supported-versions policy (latest minor only), 7-day acknowledgement / 30-day fix-plan SLA, and an explicit out-of-scope list (operator misconfigurations, demo-data deployments, transitive deps without an exploitable path).
- **Issue templates** for bug reports, feature requests, and the SSO / ServiceNow integration-tester volunteer ask. Blank issues are disabled; the chooser routes ideas and questions to Discussions, security reports to the private advisory flow.
- **PR template adds a `Type` checkbox row and a free-text `Test plan` section** above the existing 10-item conventions checklist. The checklist is unchanged — it already covered CLAUDE.md's permission-check, migration, async, i18n, and screenshot requirements.

### Changed
- **README ServiceNow callout updated and linked to the new integration-tester issue template** (the SSO half of the prior callout had already been resolved earlier in the `0.x` line). SSO and ServiceNow are both shipping; the maintainer just has limited access to real-world identity providers and ServiceNow instances, so volunteer testers in those environments are the bottleneck on integration-bug feedback.
- **Rewrote the user-manual installation guide to match the actual deployment.** `docs/getting-started/setup.md` (and all 7 locale variants) had drifted significantly: it documented installation via a non-existent `docker-compose.db.yml` file and pinned `0.65.3` as the version-pinning example. The page now describes the canonical `docker compose pull && docker compose up -d` flow from GHCR images, the `--profile ai` and `--profile mcp` opt-ins, the `SEED_DEMO` / `SEED_BPM` / `SEED_PPM` / `RESET_DB` seed flow, the 0.71.0 direct-HTTPS env vars, and points readers at `docs/admin/supply-chain.md` for cosign verification. The Quick Reference table is rebuilt around the actual commands (no stray `--build` flags in production rows).
- **Expanded the user-manual first page to cover the platform's actual surface.** The Key Concepts table on `docs/index.md` (and all 7 locale variants) now defines Inventory, Reports, PPM, TurboLens, EA Delivery, ADR, Risk Register, Web Portal, MCP Server, and RBAC alongside the existing Card / Card Type / Relationship / Metamodel / Lifecycle / BPM / SoAW rows. Operators landing on the index page can now see what the project ships without having to discover each feature by clicking through the nav.

### Removed
- Two stale internal planning notes (`plan.md`, `docs-internal-tagging-plan.md`) that pre-date the docs/reference/ home for compatibility and release-channel material.

## [0.71.0] - 2026-05-05

### Added
- **Direct HTTPS support in the official docker-compose deployment.** The bundled edge nginx can now terminate TLS itself with no compose override files: set `TURBO_EA_TLS_ENABLED=true`, point `TLS_CERTS_DIR` at your cert directory (for example `../certbot/certs`), and publish both `HOST_PORT=80` and `TLS_HOST_PORT=443`. The image derives `server_name`, forwarded proto, and certificate paths from `.env`, serves both HTTP and HTTPS, and redirects HTTP traffic to HTTPS automatically.

## [0.70.4] - 2026-05-05

### Changed
- **The card side panel opened from a diagram now shows the Layered Dependency View at the bottom**, matching the full Card Detail page. Previously the LDV section was hidden in the side panel; it is now enabled by default since it renders fine even at narrow widths.
- **CI now skips backend, frontend, and MCP jobs that aren't relevant to the changed paths.** `VERSION` was removed from the backend filter (the OpenAPI spec is version-agnostic, so a bump can't drift it) and `.github/workflows/ci.yml` now triggers a dedicated `ci` filter that fans out only when the workflow itself changes. A frontend-only PR (with VERSION + CHANGELOG bump) no longer runs backend tests.
- **Backend integration tests now run in parallel via `pytest-xdist`.** `pytest -n auto` is enabled in the integration job; the existing `conftest.py` already allocates a per-worker Postgres schema (`test_gw0`, `test_gw1`, ...) so workers don't collide on the savepoint-rollback fixture. Expected to roughly halve the integration job wall-clock on the 4-vCPU GitHub-hosted runner.

## [0.70.3] - 2026-05-05

### Added
- **CI safety check that catches `VERSION` ↔ `CHANGELOG.md` drift at PR time.** A new `version-check.yml` workflow runs on PRs that touch the `VERSION` file and fails if `CHANGELOG.md` is missing a matching `## [<version>]` heading. Without the check, bumping the version without a changelog entry causes the Publish-GitHub-Release workflow to fail at tag time with no easy diagnosis.

## [0.70.2] - 2026-05-05

### Fixed
- **Non-root nginx containers now restart cleanly.** The custom `frontend` and edge `nginx` images now grant uid:gid `1000:1000` ownership of the full runtime pid directory instead of only the pid file, fixing `unlink() "/run/nginx.pid" failed (13: Permission denied)` during `docker compose restart`.
- **Bundled edge nginx now derives its public hostname and forwarded scheme from `.env` without an extra mounted hook/config file.** The image renders its built-in config from `TURBO_EA_PUBLIC_URL` at container start, so normal deployments no longer need to mount a separate `nginx/default.conf` just to set `server_name` and public-proto handling.

## [0.70.1] - 2026-05-05

### Changed
- **CI no longer rebuilds the `ollama` image on every `main` push.** The image is just a thin non-root patch over `ollama/ollama:latest` (mkdir + chown + USER), so rebuilding multi-arch on every commit was wasteful. The Dockerfile target stays so operators can still build it locally; republish to GHCR manually when upstream Ollama changes meaningfully.

## [0.70.0] - 2026-05-05

### Changed
- **Breaking change: the Docker stack now runs as uid:gid `1000:1000` across all compose services, including PostgreSQL, edge nginx, and the optional Ollama + MCP profiles.** The stack now uses custom non-root images published from the root multi-target `Dockerfile` for `db`, `backend`, `frontend`, `nginx`, `ollama`, and `mcp-server`. PostgreSQL was converted from a shell-level probe to a real compose boot test and now starts cleanly as `1000:1000`; Ollama model storage moved from `/root/.ollama` to the configurable `OLLAMA_MODELS` path (default `/models`); and the Ollama healthcheck now uses the built-in `ollama list` CLI instead of `curl`, which the image does not ship.
- **Breaking change: persistent Docker volume names changed to avoid reusing old root-owned data automatically.** The PostgreSQL volume is now `postgres_data` and the Ollama models volume is now `ollama_models`. Upgrades from pre-`0.70.0` releases require a manual data migration if you want to retain existing data.
- **Non-root nginx now binds a high internal port instead of relying on privileged port capabilities.** Both nginx containers listen on `8080` internally, the edge service publishes `${HOST_PORT}:8080`, and the Ollama models path is now fixed to `/models` so the named volume cannot be remapped to an unwritable location by accident.

## [0.65.4] - 2026-05-05

### Changed
- **Production and development Docker Compose are now explicitly separated.** The root `docker-compose.yml` is now production-only and pulls published GHCR images without any `build:` sections, while the new `dev/docker-compose.dev.yml` adds local source builds for `backend`, `frontend`, and `mcp-server` only when developers opt in. The Docker publish workflow now builds all three images from the root multi-target `Dockerfile`, and `latest` tagging is delegated to `docker/metadata-action`'s safe automatic semver handling so older hotfix tags can no longer overwrite the current `latest` image.
- **Docker helper files are now grouped by role.** The test-only PostgreSQL harness moved to `test/docker-compose.test.yml`, with a short README beside it, and the Makefile now exposes symmetric production shortcuts (`pull-prod`, `up-prod`, `down-prod`) alongside the existing development helpers.

## [0.65.3] - 2026-05-04

### Changed
- **Diagrams open in a read-only viewer by default.** Opening a diagram (`/diagrams/:id`) now lands you on a read-only canvas with the DrawIO chrome stripped away, so you can read and explore without risk of accidental edits. Click any card on the canvas to pop open a right-side panel showing that card's full details (data quality, lifecycle, attributes, relations, comments, stakeholders, history). Users with the `diagrams.manage` permission see an **Edit** button in the toolbar that switches into the existing DrawIO editor at `/diagrams/:id/edit`; viewers without it never see the button, and direct URL access to the editor route redirects back to the viewer. Closing the editor returns to the viewer rather than the gallery.
- **Card details panel reachable from the editor too.** Right-click any card on the canvas in edit mode and choose **View Card Details…** to open the same side panel that the read-only viewer uses, without leaving the editor. The shortcut only appears when the click landed on a card cell.

### Internal
- **Backend CI tests split into unit + integration jobs.** The previous monolithic `backend-test` job ran ~15 min and was the long pole on most PRs. It's now two jobs: **Backend Unit Tests** runs `tests/core/` + `tests/services/` with no Postgres (~2 min, required for merge), and **Backend Integration Tests** runs `tests/api/` against Postgres with coverage (~15 min, informational — `continue-on-error: true`). PRs are mergeable as soon as the unit suite passes. The integration suite still runs and reports failures so regressions are caught quickly post-merge; flip `continue-on-error: false` in `.github/workflows/ci.yml` to make it required again. **Branch protection note**: if `Backend Tests` was a required check, replace it with `Backend Unit Tests` (the integration job intentionally doesn't gate merge anymore).

## [0.65.2] - 2026-05-04

### Added
- **Pre-built Docker images on GitHub Container Registry.** The `backend`, `frontend`, and `mcp-server` images are now published to `ghcr.io/vincentmakes/turbo-ea/*` on every push to `main` and on every `v*.*.*` tag, in both `linux/amd64` and `linux/arm64`. Operators can skip the local build (5–10 minutes on first run) by running `docker compose pull && docker compose up -d` against the standard compose files. Pin a specific version with `TURBO_EA_TAG=0.65.2`. The original `docker compose up --build` flow is unchanged for everyone else.

## [0.65.1] - 2026-05-04

### Fixed
- **Capability reference catalogue — branch selection now respects active filters.** When you applied a filter (industry, level, search, or the deprecated toggle) and then ticked a branch (e.g. an L1 capability) to import its subtree, the import payload silently included every descendant from the unfiltered catalogue — including the capabilities you had just filtered out — so users were creating cards they never saw. Subtree selection now scopes to the currently-visible part of the tree, matching the existing "Select visible" behaviour. Deselecting a branch under an active filter likewise affects only the visible subtree, leaving any previously-selected hidden descendants intact (clear the filter to see and manage them).

### Internal
- **Committed OpenAPI spec is now version-agnostic, so VERSION bumps no longer cause CI drift.** `scripts/dump_openapi.py` normalises `info.version` to the constant `"latest"` before writing `docs/api/openapi.json`. The previous behaviour embedded the real `VERSION` value, so every PR's version bump produced drift unless the contributor had run `pre-commit install` locally — in practice CI failed on most PRs. The `openapi-regenerate-on-version` pre-commit hook is removed (no longer needed). Backend route and request/response schema changes still require a manual `python scripts/dump_openapi.py` run, which the existing PR-time CI check enforces. The live spec served by a running backend at `/api/openapi.json` keeps the real version (it's produced by `app.openapi()` at runtime).

## [0.65.0] - 2026-05-03

### Fixed
- **PPM module on iPad/tablet.** The Tasks Kanban and the Gantt timeline are now usable on touch devices. On the **Tasks** board, long-press (~250 ms) on a task to pick it up and drag it across columns; a quick tap still opens the task dialog and a vertical swipe still scrolls a long column. The previous build was unusable on touch because `PointerSensor` was claiming the gesture before the long-press delay could fire — `PointerSensor` has been replaced with `MouseSensor` so touch goes exclusively through `TouchSensor`. On the **Gantt**, use **two fingers** to pan the timeline horizontally; one-finger swipes scroll the page vertically as normal, and one-finger drags on a bar / handle / milestone still resize and move tasks via the gantt library. Mouse and trackpad behaviour on desktop is unchanged.
- **PPM Gantt — "Align start" preserves task duration.** When you create a finish-to-start dependency and click **Align start** in the snackbar, the successor's whole bar now shifts so it starts the day after its predecessor finishes — its end / due date moves by the same delta as its start. Previously only the start date was patched, which stretched the task instead of moving it.
- **PPM work-package completion now counts in-progress tasks at 50%.** A WBS's rolled-up completion is the duration-weighted average of its tasks where each task contributes `100% × duration` if `done`, `50% × duration` if `in_progress`, and `0%` otherwise — matching the per-task fill the Gantt has always shown. Previously `in_progress` tasks contributed 0 to the parent, so a work package with all in-progress tasks read 0% even though every task underneath visibly read 50%.

### Changed
- **PPM WBS dates auto-track their tasks (bidirectional).** A work package's `start_date` / `end_date` now equal the exact bounds of its tasks: widen when a task moves outside the range, shrink when tasks move inward or are reassigned / deleted. The change cascades up the WBS hierarchy so parents and grandparents also follow their descendants. A WBS with no tasks (and no children with dates) keeps whatever dates you last set.
- **PPM WBS completion is now duration-weighted across the whole subtree.** A 5-day task that's done now contributes 5x more to its work package's completion than a 1-day task that's done, and parent work packages aggregate the durations across all descendants rather than averaging children's percentages — so a child with one short done task and a sibling with one long open task no longer reports 50% complete at the parent. Tasks without dates default to 1 day so they still count, and a WBS whose subtree contains no tasks at all keeps any manually-typed completion value.

### Internal
- Pre-commit hook regenerates `docs/api/openapi.json` whenever `VERSION` is staged, since the spec embeds `info.version` and CI fails PRs whose committed spec drifts. Install once with `pip install pre-commit && pre-commit install` from the repo root.

## [0.64.2] - 2026-05-03

### Security
- **Capability catalogue update-status no longer echoes PyPI exception details into the response.** `GET /capability-catalogue/update-status` previously returned `f"Could not reach PyPI: {exc}"`, mixing the raw exception string from `httpx.HTTPError` / `ValueError` into the JSON payload (CodeQL alert `py/stack-trace-exposure`). The endpoint is admin-only and the captured exceptions are bounded, so practical risk is low — but the response now returns the constant `"Could not reach PyPI"` and logs the full cause server-side via `logger.exception(...)`, matching the pattern already used by the sibling `update-fetch` endpoint.

## [0.64.1] - 2026-05-03

### Fixed
- **Report PPTX export — pagination, capture and slide layout polish.** The PPTX export of large reports now splits charts across multiple slides only where it's safe to do so, and only for reports that opt in: Lifecycle gantt, Capability Map, Portfolio and Data Quality paginate by their card / row containers, while Matrix, Cost treemap, Dependencies and other single-canvas visualizations always stay on a single slide. The boundary detector is column-aware (a horizontal cut is only used at a Y where no card in any column straddles the line), pages smaller than 25% of the slide chart area are merged with their neighbours so the export no longer alternates with near-empty slides, and trailing tiny slices roll back into the previous page. The chart capture now expands all `overflow: auto/scroll/hidden` descendants to `visible` for the duration of the export, so horizontally scrolling timelines like the Lifecycle gantt are captured at their full content width instead of looking "zoomed in" on the slide. Material Symbols icon spans are filtered out of the capture (their font-ligature names no longer leak through as raw text), and PPTX no longer emits redundant data-table slides — the chart image already covers what's on screen, and XLSX remains the path for raw data export.
- **Report XLSX export from chart view no longer crashes with "Workbook is empty".** Charts that don't currently render any `<table>` (most reports in chart mode) used to throw when invoked from the export menu. The menu now hides "Export to Excel" while a report is in chart view and "Export to PowerPoint" while it's in table view, matching each format to the view that produces meaningful output. As a defensive guard the workbook still falls back to a Summary sheet (title, generation timestamp, active filters) when no data tables are detected, so a future caller can never produce an empty file.

## [0.64.0] - 2026-05-02

### Added
- **PowerPoint (.pptx) and Excel (.xlsx) export on every report.** The "⋮" menu on Portfolio, Capability Map, Lifecycle, Dependencies, Cost, Matrix, Data Quality, EOL, and Process Map now offers **Export to Excel** and **Export to PowerPoint** alongside Print and Copy link. The PPTX deck opens with a combined title-and-chart slide (report title, generation timestamp, active filter summary across the top, the live chart underneath at 2× DPI) followed by one or more data-table slides paginated automatically. The XLSX workbook contains one sheet per data table currently rendered, with auto-sized columns and currency / number formatting preserved. Implementation is handled inside `ReportShell` itself — it captures the chart container as a PNG via `html-to-image` and scrapes any `<table>` rendered inside the chart area, so reports get export for free without per-report glue. Translated into all 8 supported UI locales (`en`, `de`, `fr`, `es`, `it`, `pt`, `zh`, `ru`).

## [0.63.0] - 2026-05-02

### Added
- **`costs.view` permission to gate cost field visibility on cards and reports.** Cost-typed fields (e.g. `costTotalAnnual` on Applications, IT Components and the `relAppToITC` relation; `costBudget`/`costActual` on Initiatives) are now hidden from users who lack the new `costs.view` app-level permission. Stakeholders of a card always see costs on that card regardless — assignment to any stakeholder role is the per-card escape hatch. Granted by default to `admin`, `bpm_admin`, and `member` roles; explicitly **off** for `viewer` so read-only users no longer see landscape-wide cost data. Backend redaction is the source of truth: the `/cards` GET/list/CSV-export endpoints, `/cards` PATCH (cost keys are dropped silently if the user can't see them), `/relations` reads, the OData feed (`/bookmarks/{id}/odata`), and unauthenticated public portals (`/web-portals/public/{slug}` — always strips costs) all enforce the rule. Cost reports (`/reports/cost`, `/reports/cost-treemap`) and the `size_field` axis on `/reports/portfolio` require `costs.view` directly. PPM is **unchanged**: anyone with `ppm.view` keeps full access to `PpmCostLine` / `PpmBudgetLine` and the PPM dashboard. Card Detail renders a "Restricted" placeholder with a lock icon for cost fields a user cannot see. Inventory grid hides cost columns and Excel export omits them when the global permission is missing. Translated into all 8 supported UI locales (`en`, `de`, `fr`, `es`, `it`, `pt`, `zh`, `ru`).

### Changed
- **Cost Analysis Report — removed time-travel slider.** The lifecycle-based timeline slider has been removed from the Cost Report. Cost values reflect a card's current state and are updated on a different cadence than its lifecycle phases, so projecting them backwards via lifecycle dates was misleading. The report now always shows current costs; lifecycle-based "time travel" remains available on the Lifecycle and Roadmap reports where it is meaningful.

### Migrations
- `069_grant_costs_view_default_roles.py` — sets `costs.view: true` on the seeded `bpm_admin` and `member` roles and `costs.view: false` on `viewer`. Custom roles are not modified — administrators must grant the new permission explicitly. Admin (wildcard) is unaffected.

## [0.62.1] - 2026-05-02

### Fixed
- **Swagger UI (`/api/docs`) blocked by CSP.** The strict Content-Security-Policy applied by nginx to the SPA was blocking Swagger UI's CSS and JS bundles from `cdn.jsdelivr.net`, leaving the docs page unstyled and non-functional. Added a dedicated `location = /api/docs` block in `nginx.conf` that proxies to the backend with a relaxed CSP whitelisting `https://cdn.jsdelivr.net` for `script-src` and `style-src`. All other security headers (HSTS, X-Frame-Options, etc.) are preserved on the docs page; the strict CSP for the rest of the SPA is unchanged.

## [0.62.0] - 2026-05-02

### Added
- **Cost Analysis Report — drill down into a rectangle.** When at least one aggregate **Cost Source** is active (e.g. `IT Component · Total Annual Cost` rolled into Applications), the treemap rectangles are now clickable: clicking one replaces the chart with a treemap of the related cards contributing to that rectangle's roll-up, sized by their direct cost — so you can answer "what's driving this number?" without leaving the report. With **multiple cost sources** active, the drilled view shows **one treemap per source side-by-side** (e.g. clicking a Provider with both `Application · Annual cost` and `IT Component · Annual cost` selected gives two independent treemaps for that vendor, each on its own scale and with its own per-panel total) — keeping different card types from being squashed into a single chart. A breadcrumb (`All Applications › NexaCore ERP`) appears above the panels; click any segment to walk back up. Existing filters (timeline slider, cost source) are preserved across the drill, and the drilled-in level is included in saved reports so a saved view re-opens at the same depth. With no aggregate active, clicking a rectangle still opens the card side panel as before. Backend: `/reports/cost-treemap` accepts a new optional `parent_card_id=<uuid>` query parameter that restricts the primary card set to those linked (in either direction) to the parent. Translated into all 8 supported UI locales.

### Changed
- **Cost Analysis Report — snappier treemap animation.** The treemap rectangle re-layout animation runs at `animationDuration=300` ms (down from Recharts' default 1500 ms), so drilling in / popping out / changing filters feels responsive instead of sluggish.

## [0.61.0] - 2026-05-02

### Added
- **Cost Analysis Report — aggregate from related cards (multi-source).** A new **Cost Source** multi-select picker appears whenever the selected card type has at least one relation type pointing to a type that owns a cost field. Each option is a `Type · Field` pair — for example, viewing *Provider* now lets you tick `Application · Total Annual Cost` and `IT Component · Total Annual Cost` together to see a vendor's total spend across both kinds of related card in a single roll-up. The picker is metamodel-driven (relation types and cost fields are discovered at render time) and double-counting is prevented by construction: each (type, field) pair is offered once, parallel relations between the same two cards are de-duped server-side, and different types cannot share cards. Selecting nothing keeps today's *Direct* behaviour. Backend: `/reports/cost-treemap` accepts a new repeatable `aggregate=<typeKey>:<fieldKey>` query parameter with full input validation (unknown type, non-cost field, malformed spec, duplicate pair → `400`). Translated into all 8 supported UI locales.

## [0.60.1] - 2026-05-02

### Fixed
- **PPM Gantt — fan-out dependencies now work; relation dots stay grabbable on bars that already have an arrow.** Each rendered arrow has an invisible 12 px wide transparent click stroke for delete-by-click. It was being painted for the full path length — including the segments that hug the source bar's row, where the lib's relation circle handle sits (at `bar.right + 10`). Hovering near a bar that already had an outgoing dependency landed on our click path instead of the bar wrapper, so the lib's `:hover` rule never fired and the dot stayed at `opacity: 0` and ungrabbable — making the Gantt feel one-to-one. The painted (visible) arrow still draws full-length so its chevron tips into the target bar; the click target now uses a routing-aware "clickSafe" path that (a) insets ~18 px at each end for forward / same-row arrows and (b) skips the entire short exit segment for loop-back arrows (where a small inset would still hug the bar's row). Also added belt-and-suspenders `pointer-events: none` on the lib's hidden `<svg class="ArrowClassName">` and parent `<g class="arrows">` wrappers so they can't intercept hover either.

### Changed
- **PPM Gantt — "Align start" now snaps the successor to the day AFTER the predecessor's end date.** Previously the snackbar's *Align start* action set the successor's `start_date` equal to the predecessor's end date, which made the two bars share a calendar day. With finish-to-start the successor should pick up the next working day, so the action now adds one day before patching the successor (tasks: `start_date`; WBS: `start_date`, plus `end_date` rolled forward when the existing end would now precede the new start, milestones still keep `start == end`). The label and translation key are unchanged.

### Added
- **PPM Gantt — explicit one-to-many / many-to-one dependency tests.** Added integration coverage that verifies a single successor can have multiple predecessors (fan-in: A→C and B→C) and that a single predecessor can drive multiple successors (fan-out: A→B and A→C), so the existing Postgres edge-tuple uniqueness and cycle-detection logic stay correct as the dependency graph evolves.

## [0.60.0] - 2026-05-01

### Added
- **PPM Gantt — Linear-style dependency arrows.** Replaces the Gantt library's hardcoded staircase arrows (sharp 90° corners, no override hooks) with a custom SVG overlay that draws clean orthogonal paths with **rounded SVG arc corners** at every elbow. Forward dependencies (predecessor ends before successor starts) collapse to a 3-segment H–V–H with two corners; loop-back dependencies (overlapping bars) route around to the LEFT of both bars with five segments and four corners; same-row dependencies render as a single horizontal segment. Coordinates are read from each bar's `getBoundingClientRect()` and re-measured on scroll, resize, view-mode change, and any subtree mutation, so arrows track the bars perfectly during drag, zoom and scroll. Per-arrow click-to-delete with confirmation. The library's built-in arrows are hidden via CSS; the drag-preview line for creating new dependencies is preserved.
- **PPM Gantt — Quarter and Year view scales plus +/− zoom controls.** The view-mode picker on the PPM initiative Gantt (`/ppm/:id` → Gantt tab) now offers five scales — Day, Week, Month, **Quarter**, **Year** — instead of the previous three, making it possible to take in multi-year programmes without horizontal scrolling. A pair of zoom-in / zoom-out icon buttons sit next to the picker and step through the same scale one notch at a time (disabled at the boundaries); the chosen scale is persisted to `localStorage` per browser so it survives a refresh. Translated into all 8 supported UI locales.
- **PPM Gantt — finish-to-start dependencies between WBS items and tasks.** The relation handles ("dots") on each side of every Gantt bar are now functional: drag from the right-side dot of one row to the left-side dot of another to create a dependency arrow. Dependencies are any-to-any (WBS↔WBS, WBS↔Task, Task↔Task) and persisted in a new `ppm_dependencies` table with polymorphic endpoints (dual nullable FKs + CHECK constraint, CASCADE on every endpoint so arrows disappear automatically when an endpoint is deleted). Backend rejects cycles (BFS check), self-references, cross-initiative endpoints, and duplicates with friendly error toasts. Double-click an arrow to delete it. Demo data adds 3–4 sample arrows on the SAP S/4HANA Migration initiative. The schema reserves a `kind` column for future SS / FF / SF kinds; only FS is exposed today. New endpoints: `GET/POST /ppm/initiatives/{id}/dependencies`, `DELETE /ppm/dependencies/{id}` — all gated on the existing `ppm.view` / `ppm.manage` permissions. Translated into all 8 supported UI locales.

## [0.59.0] - 2026-05-01

### Added
- **Dashboard — new admin-only "Admin" tab.** Users holding the `admin.users` permission now see a third tab on the Dashboard (next to Overview and My Workspace) showing system-wide governance and adoption signals that don't overlap with the existing Data Quality report. Top of the tab is a KPI strip with four tiles: Active users in the last 30 days vs total active accounts, cards without any stakeholder assignment, system-wide overdue todos (with an unassigned-todo subtotal), and stuck approvals — cards in `DRAFT` / `PENDING` whose `updated_at` is older than 30 days, plus a separate count of `BROKEN` approvals. Below the strip are six section cards: Top contributors over the last 30 days (leaderboard ranked by mutating event count), Stakeholder coverage by card type (per-type missing / total ratio with a colour-coded bar), Idle users (active accounts with no login or > 90 days, plus a count of pending SSO invitations whose email hasn't yet redeemed into a User row), Approval pipeline by card type (stacked DRAFT / PENDING / BROKEN bar per type), Recent system activity (last 50 events, reuses the existing `RecentActivity` component), and Oldest overdue todos with the assignee's display name. A new backend endpoint `GET /reports/admin-dashboard` returns all of this in a single payload and is gated on the existing `admin.users` permission, so non-admins receive 403 and the tab is hidden from the UI (a stale `?tab=admin` URL falls back to the user's pinned default tab). Translated into all 8 supported UI locales (en, de, fr, es, it, pt, zh, ru) with `_one` / `_other` plural variants where counts are displayed.

## [0.58.0] - 2026-05-01

### Added
- **Card Detail — subtype is now editable inline.** The subtype shown next to the card type in the header is now a clickable target on any card whose type defines subtypes. Clicking it opens a small dropdown listing every available subtype (with localised labels resolved from the metamodel `translations` map) plus a *None* option, and the change is persisted via `PATCH /cards/{id}` — the backend already accepted `subtype` updates and treats them as approval-breaking. The control respects the existing `card.edit` permission and is hidden on archived cards. Translated into all 8 supported UI locales.

### Changed
- **Card Detail — AI "suggest description" button moved into the Description section.** The sparkle icon previously lived in the page-level header next to the badges and overflow menu, which separated it from the field it was acting on. It is now rendered inline next to the Description section's edit pencil, so the affordance sits exactly where the generated content will land. Behaviour is unchanged — same `aiEnabled` gate, same `POST /ai/suggest` call, same suggestion panel below.

## [0.57.1] - 2026-05-01

### Changed
- **Card Detail header — quality and subtype redesigned for visual consistency.** The data-quality circular wheel is replaced with a pill-shaped progress bar that matches the height of the Lifecycle and Approval Status pills next to it (24px, outlined, color-coded green / orange / red with an internal fill that visualises the percentage). The subtype, which used to render as a small outlined pill displaying the raw subtype key, is now inline text rendered after a middle-dot separator next to the card type label, both colored with the card type's brand color and resolved through the i18n translation map so it displays the localised label instead of the key.

## [0.57.0] - 2026-05-01

### Added
- **Dashboard — new "My Workspace" tab + pinable default tab.** The Dashboard at `/` is now tabbed: the existing KPI / charts view becomes the **Overview** tab (unchanged), and a new **My Workspace** tab gives every user a personal landing page. Top of the tab is a four-tile metric row (My Favorites, Cards I have a role in, Open todos, Pending surveys), followed by a contextual "Needs my attention" banner that aggregates overdue todos plus cards in `BROKEN` approval status that the user is responsible for, and six section cards: My Favorites, Cards I Have a Role In (with role chips), My Open Todos, My Pending Surveys, Recent Activity on My Cards (events on cards I follow or have favorited, reusing the existing `RecentActivity` component), and Cards I Created. Each section lazy-loads its own list independently so the metric row never waits on the slowest query, and every section has a friendly empty state with a link to the relevant feature page. A small `push_pin` icon embedded in each tab label lets the user pin one of the two tabs as their default — the next time they open Turbo EA, that tab loads first. The pinned preference is stored per-user in a new `users.ui_preferences` JSONB column (so it follows the user across devices) via `PATCH /users/me/ui-preferences`, mirrors the existing `notification_preferences` pattern, and is included in the `/auth/me` payload so the Dashboard knows the preferred tab without an extra round-trip. Explicit `?tab=overview` / `?tab=workspace` URLs always win over the pinned default so deep-links are stable. New backend endpoints: `GET /reports/my-workspace` (six per-user counters), `GET /cards/my-stakeholder` (cards I'm assigned to with aggregated role list), `GET /cards/my-created` (uses the existing `Card.created_by` column), `GET /events/my-cards` (recent activity on favorited + stakeholder cards). All endpoints respect hidden card types and exclude archived cards. Translated into all 8 supported UI locales (en, de, fr, es, it, pt, zh, ru) with `_one` / `_other` plural variants for the "Needs my attention" sentence.
- **Card Detail — favorite (★) toggle in the header.** Every card detail page now has a star button next to the approval status badge: clicking it adds or removes the card from the user's favorites via the existing `/favorites` endpoints. The filled gold variant indicates the card is currently favorited, the outlined variant means it isn't. This is the first generic "mark as favorite" UI in the product — favorites previously only existed on the EA Delivery → Initiatives tab — and is what makes the new Dashboard → My Workspace → My Favorites section actually populate.

### Changed
- **`useAuth` hook now exposes `refreshUser()`** so any component can re-fetch `/auth/me` after mutating user-scoped settings (e.g. the dashboard pin toggle). Backed by a small new `AuthContext` provider so `Dashboard` and `CardDetail` can read the current user / refresh function without re-invoking the hook (which would double-fetch on every page).

## [0.56.0] - 2026-04-30

### Added
- **Inventory mass edit — link / unlink related cards across many cards at once.** The mass-edit modal now exposes every relation type valid for the currently-filtered card type as its own field option, listed under a dedicated **Relations** group beneath **General** and **Attributes** (so attributes and relations can never be confused for each other). Picking a relation reveals an Add link / Remove link toggle and a multi-select autocomplete of candidate target cards (typed search against the correct other-end card type, with the type's brand colour rendered next to each option). Hitting **Apply** then iterates the selection: in **Add** mode every selected card is linked to every chosen target — duplicates are detected up-front via a single `GET /relations?type=…` and skipped, so re-running is idempotent and won't create stacked duplicates; in **Remove** mode every matching link between a selected card and a chosen target is deleted. Self-links are blocked, and self-referential relation types appear twice in the dropdown (once per direction with the verb / reverse_label of each side) so the user can pick the semantically correct direction. Per-card failures surface in the existing partial-summary banner ("X updated, Y blocked") with deep-links back to the offending card, and a soft message explains the no-op cases ("Every selected card is already linked …" / "None of the selected cards are linked …") instead of a hard error. Hidden relation types and relations to hidden card types are filtered out so the option list only ever shows links the user could actually create. Translated into all 8 supported UI locales with proper `_one` / `_other` plural variants on the "this will affect N cards" hint.

## [0.55.3] - 2026-04-30

### Fixed
- **Inventory mass edit — partial successes were hidden behind a generic failure.** Mass-approving (or mass-editing attributes on) a selection where any single card failed used to reject the whole `Promise.all`, leaving the dialog stuck on a one-line "Mass edit failed" banner even though the cards that *did* satisfy the rules had already been committed server-side. The flow now uses `Promise.allSettled`, reloads the grid so successful updates are visible, and replaces the banner with a per-card list ("X updated, Y blocked") that names every blocked card and the exact mandatory relations / tag groups it's still missing — pulled straight from the structured `approval_blocked_mandatory_missing` 400 detail. Each blocked card name is a link to its detail page so the user can fix it in one click. Translated into all 8 supported UI locales.
- **Create Card modal — Provider relation was never created.** Selecting an existing Provider or creating a new one in the Provider linker showed an optimistic "linked" chip but the resulting Application / IT Component had no inbound Provider relation; instead the Provider's name was silently saved as a plain-text `vendor` attribute. The picker now stages the picked / created Provider and the dialog posts the `relProviderToApp` / `relProviderToITC` relation immediately after the card is saved, with the correct source/target direction. The orphan `vendor` text attribute is no longer written.

### Changed
- **Create Card modal — Provider linker is now labelled "Provider"** instead of "Vendor" on Application and IT Component (English UI). The picker has always written to the Provider relation; the old "Vendor" label was a leftover from before that relation existed and confused it with the separate `vendor` text attribute. The other 7 supported locales already used their localised "Provider" term and are unchanged.

### Removed
- **Redundant `vendor` text attribute on Application and IT Component card types.** Provider linkage is now exclusively expressed as the `relProviderToApp` / `relProviderToITC` relation that the Create Card modal already manages. On installs where any card has the attribute populated the field is left intact automatically (per-instance migration check), so existing data is never silently dropped.

## [0.55.2] - 2026-04-30

### Added
- **EOL section — one-click product suggestions on Card Detail.** The EOL accordion on the Card Detail page now mirrors the **Suggested matches** pill pattern that already ships in the Create Card flow: as soon as the user expands the accordion on an Application or IT Component, Turbo EA debounce-fuzzy-searches `endoflife.date` using the card's name and renders the top 5 matches as scored pills (gold border + bold for high-confidence matches with score ≥ 0.7, plain outline for weaker matches). One click on a pill selects the product and immediately surfaces the cycle dropdown — no more manual retyping the card name into the search field. The pills only appear while the search is empty and the card isn't already linked, so they stay out of the way once the user starts typing or has confirmed a link. Reuses the existing `/eol/products/fuzzy` endpoint, the existing `EolProductMatch` type, and the existing `eol.searching` / `eol.suggestedMatches` / `eol.noMatches` translations from the Create Card flow — no new translation keys required.

## [0.55.1] - 2026-04-30

### Fixed
- Capability Catalogue now actually follows the active UI language for users who have a **remote-fetched** catalogue cached. Previously, after an admin clicked **Fetch update**, the cached payload was served as canonical English regardless of the requested locale — language switching looked like a no-op even though `turbo-ea-capabilities` ships translations for all 8 locales. The fetch path now extracts and stores the wheel's `data/i18n/<lang>.json` files alongside the catalogue data, and the serve path applies them. Caches stored before this fix continue to work too: they fall back to the bundled package's translations matched by capability id, so no manual re-fetch is needed to get back into sync.
- Dependencies Report: long-pressing a card to re-centre the Layered Dependency View no longer shows an empty graph (the user previously had to refresh the page to see anything). React Flow's `fitView` prop only fits on the initial render; once the parent navigated to a new centre, the new layout was at different coordinates and rendered off-screen. The view now imperatively re-fits whenever the underlying nodes/edges change. As part of the same investigation, long-press also clears the hover-dimming state — previously the `ldv-hover-active` class persisted because long-press fires `onNodeShiftClick` directly from the pointer-down timer, bypassing the click handler that would normally reset it.

### Changed
- **Layered Dependency View** — Turbo EA's dependency-diagram notation is now formally named the **Layered Dependency View (LDV)**: a layered EA dependency view inspired by ArchiMate's layering and the C4 Model's "good defaults" philosophy, but distinct from both. The Dependencies Report toolbar, the Card Detail dependency section, and the TurboLens Architect target architecture all surface the new label across all 8 supported UI locales. The standard is documented in [`frontend/UI_GUIDELINES.md`](frontend/UI_GUIDELINES.md) § 3.10 and the user manual ([Reports → Layered Dependency View](docs/guide/reports.md)). The renderer was also renamed: `C4DiagramView` → `LayeredDependencyView`, `C4DiagramSection` → `LayeredDependencySection`, `c4Layout` → `layeredDependencyLayout`, plus all internal symbols (`buildC4Flow` → `buildLdvFlow`, `C4_NODE_W/H` → `LDV_NODE_W/H`, `C4Node`/`C4Group`/`C4Edge*` → `LdvNode`/`LdvGroup`/`LdvEdge*`, React Flow node-type strings, CSS class `c4-hover-active` → `ldv-hover-active`, keyframe `c4-lp-ring` → `ldv-lp-ring`, i18n keys `dependency.c4*` → `dependency.ldv*`). The toggle-button / saved-report `chartMode` value `"c4"` is intentionally kept for backwards compatibility with existing saved reports.
- Importing a capability from a localized catalogue view now creates the card in that language. A user browsing the catalogue in French and clicking **Create** lands a card whose `name`, `description`, and `aliases` are French — previously every imported card was written in English regardless of which language the user was reading. Card identity stays locale-agnostic via the immutable `catalogueId` attribute, so the green-tick "already exists" check still survives a language switch and there's no risk of duplicate cards across languages. The locale used at import time is recorded under `attributes.catalogueLocale` for auditing.

## [0.55.0] - 2026-04-29

### Added
- **TurboLens enable/disable toggle** under Admin → Settings → TurboLens. Administrators can now turn the module on or off without having to remove the AI provider configuration; when disabled, the TurboLens menu entry and dashboard link are hidden across the app.
- **Standard third-party data-exchange warning** on the AI and TurboLens settings tabs, prompting administrators to confirm that AI processing of card metadata, descriptions, and portfolio data is aligned with the organisation's IT, security, and data-protection policies before enabling. Translated into all 8 supported UI locales.
- **Module access guard** for the optional modules (BPM, PPM, TurboLens). Direct navigation to `/bpm`, `/ppm`, `/turbolens` (and their sub-routes) when the module is disabled now renders a friendly "module is disabled" placeholder with links back to the dashboard and to the relevant admin settings tab, instead of loading an empty page or firing API calls that would fail. Translated into all 8 supported UI locales.

### Changed
- `GET /turbolens/status` now also returns the `enabled` flag and only reports `ready: true` when both AI is configured and the module is enabled. New public `GET /settings/turbolens-enabled` and admin-only `PATCH /settings/turbolens-enabled` endpoints back the toggle.
- `useBpmEnabled`, `usePpmEnabled`, and `useTurboLensReady` hooks now also expose a `loaded` flag so route guards can wait for the first status fetch to resolve before deciding whether to render the page or the disabled placeholder.

## [0.54.0] - 2026-04-29

### Changed
- Inventory **Lifecycle** column now renders the localized phase label with a phase-specific icon (Plan / Phase In / Active / Phase Out / End of Life) instead of the raw phase key.
- Card Detail **Lifecycle** bar redesigned: phase icons replace plain dots, the connecting line is hidden behind the markers, the reached-phase progress is shown as a coloured gradient, and the current phase gets a soft halo so the active step is unmistakable.
- BPM Process Navigator drawer: the **Open Card** action moved out of the Overview body and into the top banner as an icon next to the process name, so it's always visible regardless of the active tab.

### Added
- BPM **Process Assessments** tab now has a **help icon** next to the title that opens a side panel explaining each dimension (Efficiency, Effectiveness, Compliance, Automation, Overall) with definitions, scoring anchors, and references to APQC PCF, CMMI, Lean Six Sigma, BPMN 2.0, COBIT, ISO 9001, and TOGAF Business Architecture, plus general best-practice scoring guidelines. Translated into all 8 supported UI locales.

### Fixed
- BPM Process Assessments trend chart: smaller x-axis font, better tick spacing, and dates now respect the configured **Date Format** general setting (both in the chart and in the assessments table).

## [0.53.0] - 2026-04-29

### Added
- New **Date Format** preference under General Settings, mirroring the existing currency picker. Five formats are offered — `MM/DD/YYYY` (US), `DD/MM/YYYY` (EU), `YYYY-MM-DD` (ISO), `DD MMM YYYY` (default), and `MMM DD, YYYY` — with a live preview against a sample date. Once changed, all displayed dates across the app update without a page refresh: card lifecycle phases, inventory grid columns, ADR/SoAW signed dates, the Risk Register, PPM tasks/reports/costs, BPM process flow versions, comments and history timestamps, dashboard activity, notifications, the public web portal, and admin pages. Backed by a public `GET /settings/date-format` endpoint and admin-only `PATCH /settings/date-format`. Translated into all 8 supported UI locales.

## [0.52.1] - 2026-04-29

### Fixed
- Capability Catalogue's **Check for update** no longer reports "you're on the latest version" right after a new `turbo-ea-capabilities` package is published to PyPI. The check now queries `https://pypi.org/pypi/turbo-ea-capabilities/json` directly — the source of truth at publish time — instead of the docs site at `capabilities.turbo-ea.org`, which only refreshes when the GitHub Pages deploy completes and could lag a successful publish by many minutes. **Fetch update** likewise pulls the wheel artefact from PyPI and extracts the cached payload from inside it, so a successful fetch reliably matches what the check reports and clears the "update available" badge. Override the index URL with `CAPABILITY_CATALOGUE_PYPI_URL` for airgapped or private-mirror deployments (the previous `CAPABILITY_CATALOGUE_URL` env var no longer applies).

## [0.52.0] - 2026-04-28

### Fixed
- Disabled (`is_active=false`) users no longer appear in owner / assignee / stakeholder pickers across the app. `GET /users` now excludes inactive accounts by default; the Users admin page opts back in via `?include_inactive=true` so admins can still see and re-enable disabled users.
- Dashboard Recent Activity no longer leaks raw translation keys (e.g. `dashboard.activity.action.risk.added`) for the new event types. Added action labels for all stakeholder / relation.updated / risk / document / file events in every supported locale, and gave them dedicated icons + colours (group / report / attachment) instead of falling into the generic "other" bucket. The fallback path is now resilient to the i18n config (`returnEmptyString: false` makes missing keys resolve to themselves), so any future backend event type renders as _"performed {{type}}"_ instead of the raw key. Locked in with a regression test.

### Changed
- Capability Catalogue's filter + action bars and the bulk-import bar at the bottom no longer stick on mobile (`xs` breakpoint). They scroll with the page so they don't eat scarce vertical space on small phones; on tablets and desktops they still stick as before.

### Added
- Card history now records changes to **Stakeholders**, **Relations**, **Risks**, and **Resources** (document links + file attachments), in addition to the existing card-level events. New event types: `stakeholder.added`, `stakeholder.role_changed`, `stakeholder.removed`, `relation.updated`, `risk.added`, `risk.updated`, `risk.removed`, `document.added`, `document.removed`, `file.uploaded`, `file.deleted`, plus a label for `comment.created`. Relations now log on both the source and target card so the change shows up wherever you open history. Each new entry shows a one-line summary (peer card name, role, risk reference + level, etc.) below the actor + timestamp. Translated for all 8 supported UI locales.
- Relation entries in card history now show the human-readable relation label from the metamodel (e.g. _supports_ / _supported by_ instead of the raw key), pick the forward or reverse label depending on which side you're viewing from, and link the peer card name (with its type icon) directly to its detail page. Risk entries link the `R-NNNNNN` reference to the risk register and show a coloured level chip (critical / high / medium / low). Document-link events render the document name as a clickable external link.

## [0.51.0] - 2026-04-28

### Changed
- Capability Catalogue's **filter bar** and **action bar** now stick just below the top navigation as you scroll, so the search field, level chips, industry filter, deprecated toggle, match counters, level stepper, and select-visible / clear-selection buttons stay reachable even when you're deep inside an L1 subtree. A subtle drop-shadow (tuned for both light and dark modes) separates the sticky band from the grid content scrolling underneath.
- Capability Catalogue's **L1 grid** is now grouped under industry headings. The pinned **Cross-Industry** group always renders first; other industries follow alphabetically; capabilities with no industry tag fall into a localised **General** bucket pinned to the bottom. Filtering by industry collapses every other group out of the view.

### Added
- Capability Catalogue gained a floating **back-to-top** button (a circular Material `Fab` with an upward arrow) that fades in once you've scrolled 300 px past the header and smoothly scrolls the page back to the top on click. The button auto-slides up to clear the bulk **Create N capabilities** sticky bar whenever capabilities are selected, so it never overlaps the import action. Translated for all 8 supported UI locales (en/de/fr/es/it/pt/zh/ru).

## [0.50.2] - 2026-04-28

### Fixed
- Creating a new relation type from the Metamodel admin no longer leaves the **Create** button silently disabled. The auto-generated key was being prefilled in `source_to_target` (snake_case) form, which the key validator correctly rejects (no underscores), but the validation error stayed hidden until the user touched the field — so the only visible symptom was a greyed-out button with no explanation. The auto-generated key now follows the same `relSourceToTarget` camelCase convention used by all built-in relation types (e.g. `ApplicationToITComponent`), so the prefilled value is valid by default and the dialog works as expected.
- Key-input helper text now matches what the validator actually accepts. The hint previously said "camelCase (e.g. businessFit)", but the validator allows any letters/digits sequence starting with a letter — so PascalCase keys like `BusinessCapability` or `ApplicationToITComponent` (the same convention used by all built-in card types and the auto-prefilled relation key) are equally valid. Hint reworded to "Letters and digits only, no separators (e.g. businessFit or ApplicationToITComponent)" and translated for all 8 supported UI locales (en/de/fr/es/it/pt/zh/ru).
- Removed snake_case examples from key-input labels and placeholders that contradicted the validator. The Metamodel admin's "Key" field used to show `Key (e.g. my_custom_type)` and the new stakeholder role panel showed `e.g. data_steward` — both contained underscores that the validator rejects. Updated to `myCustomType` and `dataSteward` respectively, in all 8 supported UI locales.

## [0.50.1] - 2026-04-28

### Changed
- Capability Catalogue's **Industry filter** restyled to match the public reference catalogue at `https://capabilities.turbo-ea.org/`. The trigger is now a single rounded button with a bold uppercase **INDUSTRY** label baked in alongside the value (`All`, the industry name, or `{n} selected`) and a chevron. The popover pins **Cross-Industry** at the top above a hairline separator, surfaces a magenta `Clear ({{count}})` row whenever any items are selected, and washes selected rows in soft navy with a filled-navy checkbox. The trigger has a fixed width and the menu's anchor is captured on open so the popover no longer drifts when filtering the catalogue resizes the page (scrollbar appearing/disappearing was reflowing the filter row); the menu remains vertically scrollable when the industry list overflows the viewport. Translated for all 8 supported UI locales (en/de/fr/es/it/pt/zh/ru).

## [0.50.0] - 2026-04-27

### Changed
- Dashboard's **Recent Activity** panel redesigned. Each entry is now a timeline row with a category-coloured icon (created / edited / approved / rejected / archived / deleted / relation / comment / process / ADR / SoAW) sitting on a vertical rail that runs below each dot, a natural-language sentence ("Vincent approved **NexaCore ERP**") with the card name as a clickable link to the card detail, and a relative timestamp ("3 minutes ago") that reveals the absolute time on hover. Approvals and edits now always show the affected card by name — `/reports/dashboard` resolves names server-side via a single batch lookup so legacy events whose payload only carries `card_id` (`card.updated`, `card.approval_status.*`, etc.) still link correctly. Entries are grouped under day separators (Today, Yesterday, Mon Apr 27) and consecutive same-user same-card edits collapse into a single row ("Vincent made 4 edits to NexaCore ERP") — for per-field detail, users open the affected card and consult its History tab. New tab filters at the top of the panel — All / Cards / Approvals / Relations / Comments — let users focus on the activity stream they care about. Translated for all 8 supported UI locales (en/de/fr/es/it/pt/zh/ru).

## [0.49.6] - 2026-04-27

### Added
- **UI guidelines and design tokens**. A new `frontend/src/theme/tokens.ts` module is now the single source of truth for color, spacing, radius, icon-size, and typography values used across the frontend — with semantic names (`STATUS_COLORS.success`, `SEVERITY_COLORS.high`, `APPROVAL_STATUS_COLORS.APPROVED`, `LAYER_COLORS["Application & Data"]`, `CARD_TYPE_COLORS.Application`, `VENDOR_ACCENT.fill`, `TIMELINE_COLORS.past`, etc.) instead of raw hex codes. The MUI theme now wires `success`/`warning`/`error`/`info` palette entries to these tokens so existing `<Chip color="…">` and `<Alert severity="…">` consumers automatically resolve to the canonical values, and a new `frontend/UI_GUIDELINES.md` document codifies layout patterns, button/dialog/form/table conventions, status representation, accessibility, and a full color-token reference table — written from what the app already does, so nothing changes visually.

### Changed
- Refactored duplicated color maps to import from the new tokens module: `APPROVAL_STATUS_COLORS` (Inventory + Dashboard), `DATA_QUALITY_COLORS` and lifecycle phase colors (Dashboard), `MATURITY_COLORS` + `RISK_COLORS` + chart palette (BPM Dashboard), `PRIORITY_COLORS` (PPM task card), `LAYER_COLORS` (C4 layout), `VENDOR_ACCENT` (VendorField), `TIMELINE_COLORS` (TimelineSlider), and the AI suggestion confidence colors (AiSuggestPanel). The hardcoded `gap: "4px"` in ColorPicker now uses the MUI scale (`gap: 0.5`). `SearchDialog` keeps its custom `DialogContent` `p: 0` padding but is now annotated as the documented exception.



### Changed
- Card title is now editable directly at title level on the card detail page. Hovering the title reveals an edit pencil; clicking it swaps the heading for an inline text field with Save / Cancel buttons (Enter saves, Escape cancels). The redundant Name field has been removed from the Description panel's edit form, which now only edits description and extra fields. Permission gating (`card.edit`) and archived-card protection match the rest of the page.

## [0.49.4] - 2026-04-27

### Fixed
- Codespaces demo no longer 502s on the forwarded port. Three independent issues compounded into the same symptom: (1) the bundled `db` service in `docker-compose.db.yml` is `postgres:18-alpine`, and pg18 introduced a multi-version on-disk layout — by default data goes to `/var/lib/postgresql/18/docker` and the entrypoint refuses to start if it sees a non-empty `/var/lib/postgresql/data` (which a fresh Docker named-volume mount always presents, since the mount target is created by Docker before pg ever runs). The container restart-looped on every start, the backend and frontend never came up because they `depends_on` a healthy db, and port 8920 had nothing listening — fixed by setting `PGDATA: /var/lib/postgresql/data` on the db service, which tells pg18 to keep using the legacy data path the compose volume already mounts. This keeps existing pg17→pg18 upgrades seamless (the data path is unchanged for everyone) and unblocks fresh installs. (2) The `postCreateCommand` health-check was calling `curl` inside the backend container, but the `python:3.12-alpine` runtime image doesn't ship `curl`, so the wait loop returned a false negative on every iteration and silently exited 0 — the user opened port 8920 before the stack was actually serving. The check now hits `http://localhost:8920/api/health` from the codespace host, which validates the full chain (nginx → backend → db) the user's browser will hit, with a longer 8-minute budget for first-run `SEED_DEMO=true` builds on 2-core machines. (3) The script aborted with a non-zero exit on any `docker compose up` failure (showing a red cross next to the postCreateCommand step) and produced no diagnostics — it now retries the build once on transient network failures, always exits 0, and prints `docker compose ps` plus recent backend/frontend logs whenever the readiness probe times out so the user can see what to fix instead of staring at an opaque 502. A new `postStartCommand` (`.devcontainer/start-demo.sh`) re-runs `docker compose up -d` whenever the codespace is resumed, so containers come back automatically after a stop/start cycle (the dockerd from the docker-in-docker feature boots fresh each time and `restart: unless-stopped` alone wasn't enough). The `POSTGRES_PASSWORD` is now generated with `openssl rand` instead of using the hard-coded `demo-codespaces`, and re-running the setup script preserves the existing `.env` so cached JWTs stay valid.

## [0.49.3] - 2026-04-27

### Added
- Capability Catalogue browser now follows the active UI language. When the user picks any of the 8 supported UI locales (en/de/fr/es/it/pt/zh/ru), the catalogue renders capability names, descriptions, aliases, and scope notes in that language if the bundled `turbo-ea-capabilities>=2026.4.27` package ships translations for it — falling back silently to English per-field when a translation is missing. The integration is fully locale-agnostic: it feature-detects via `available_locales()` at request time, so any future upstream translation drop (DE/ES/IT/PT/ZH/RU) lights up automatically with just a package version bump — no Turbo EA code change. Today the wheel ships English + French, so the other 6 UI locales render English and the response advertises that explicitly via `active_locale: "en"` in the version metadata. BCP-47 regional tags (`fr-FR`, `pt-BR`, etc.) from `navigator.language` are normalized to their primary subtag so first-time visitors who haven't picked a locale from the menu yet still see the correct translations. Existing-card matching, the import path, and the catalogueId hierarchy all stay on canonical English so a user switching languages mid-session never sees a green tick disappear or imports cards under non-English names. The remote-cached catalogue (`https://capabilities.turbo-ea.org`) is unaffected — it serves English only and is reported as `active_locale: "en"`.

## [0.49.2] - 2026-04-26

### Changed
- Capability Catalogue browser: capability text sizes now match the public reference catalogue at `https://capabilities.turbo-ea.org/`. L1 names go from 15px/700 to 14px/600, L2/L3+ row names from 14px/500 to 13px/500, the L-level pill from 10px/700 to 11px/600, and the detail-modal tree name/description from 13/12px to 14/13px. Cap-count and cap-id badges already matched the reference and are unchanged.

## [0.49.1] - 2026-04-26

### Changed
- Capability Catalogue browser: the selected-state ring and row wash now use the magenta `#D63384` accent from the public reference catalogue at `https://capabilities.turbo-ea.org/`, with the matching pink wash on row backgrounds and a magenta-tinted MUI checkbox. The brand navy `#003399` is kept for the L1 type-icon prefix, the L1 name, and hover — so chrome stays navy and selection visibly pops in pink, mirroring the reference site's convention. Dark mode uses the lifted pink `#f472b6` for the same role on `#1e1e1e` paper.

## [0.49.0] - 2026-04-26

### Added
- **Capability Catalogue** browser, accessible from the user menu (top-right profile icon). Browse the bundled Business Capability reference catalogue (filter by level, industry, search), select any combination of capabilities, and **mass-create** them as `BusinessCapability` cards in one action. Existing capabilities (matched by display name, case-insensitive) show a green tick instead of a checkbox and are skipped on import — re-runs are idempotent. Hierarchy from the catalogue is preserved automatically and is repaired in both directions: when both parent and child are in the same batch, or when one side already exists locally as a top-level card, `parent_id` is wired correctly. Manual nestings (an existing card whose `parent_id` is already set) are never overwritten, and the import response includes a `relinked` count alongside `created` and `skipped`. Card creation goes through the regular `inventory.create` permission.
- Each L1 card on the catalogue browser carries a `−` / `+` stepper pill in its header that walks the subtree one level at a time — `+` opens the next level of descendants, `−` closes the deepest open level. The two buttons are always visible (the inactive direction goes disabled), the action is scoped to that one L1 only so other branches stay put, and the global level stepper at the top of the page is unaffected.
- The catalogue browser has been retuned to align with the rest of the app's hierarchy conventions (`HierarchySection`, `CapabilityMapReport.CapabilityCard`, `PpmTaskCard`): depth is now read from indentation and a typography step-down on neutral paper surfaces, with the brand navy `#003399` reserved for the L1 type-icon prefix (`account_tree`), the L1 name, and the selected-state ring. The earlier per-level blue gradient on row backgrounds has been removed so the page no longer reads as wall-to-wall blue; nested levels are signalled by indent + a faint vertical rail. Names wrap onto multiple lines instead of being truncated. Dark mode mirrors the same neutral approach on `#1e1e1e` paper with lifted-lavender text.
- Existing-card detection (the green tick + the import re-link logic) now matches on `attributes.catalogueId` first, falling back to a case-insensitive display-name match. So a card previously imported through the catalogue and then renamed by hand is still recognised as "already exists" — and still gets re-parented under a newly-created catalogue parent in the same import. The relink walk now applies **unconditionally** when the catalogue parent is created in the same import: every matched child has its `parent_id` set to the new parent regardless of any pre-existing value (NULL, archived, or hand-nested under another card). The catalogue hierarchy is the source of truth on import; users who want a different layout can adjust the card's parent afterwards. The write goes through an explicit SQL UPDATE so the new value lands in the row independent of any session-state quirks.
- L1 checkbox semantics: the tick state now reflects only L1's own membership in the selection. Selecting L1 cascades down (so the subtree gets ticked too), but unticking an L2/L3 leaves the L1 checkbox visibly ticked — it's still in the selection. The indeterminate state is reserved for the case where L1 itself isn't selected but some of its descendants are.
- Selection on the catalogue browser cascades down the subtree in both directions, but never touches ancestors: ticking an unselected capability adds it plus every selectable descendant, unticking a selected capability removes it plus every selectable descendant. So unticking a parent collapses the whole subtree, while unticking a single child leaves its parent and siblings selected — making "L1 + a couple of leaves" achievable by selecting the parent and then pruning intermediate L2/L3 you don't want.
- The catalogue itself ships as a bundled Python dependency (`turbo-ea-capabilities` on PyPI), so the page works offline / in airgapped deployments. Admins (`admin.metamodel`) get **Check for update** and **Fetch update** controls that talk to the public catalogue at `https://capabilities.turbo-ea.org` and cache a newer version into `app_settings.general_settings.capability_catalogue` — a server-side override that wins over the bundled package only when its version is strictly greater. The remote URL is configurable via `CAPABILITY_CATALOGUE_URL`.

## [0.48.1] - 2026-04-23

### Changed
- Risk Register detail: the **Affected cards** picker now lives inside the **Identification** section (linking a card is part of identifying what the risk touches), and the inline card search fires on the first character typed instead of waiting for the second.

## [0.48.0] - 2026-04-22

### Added
- Mandatory relations and mandatory tag groups now gate card approval. Marking a `RelationType` as `source_mandatory` / `target_mandatory`, or a `TagGroup` as `mandatory`, blocks the **Approve** action with a clear in-page list of what's missing until the card has at least one matching relation / tag. The `data_quality` score now also reflects mandatory coverage so the indicator drops when a requirement is unmet.
- "Required" visual cues on the Card Detail: relation types render the existing `Required` chip when the corresponding side is mandatory, mandatory tag groups display a red asterisk in the **Tags** section (with a tooltip), and unsatisfied mandatory tag groups now appear as empty-state rows so users can discover the requirement before they hit Approve. The shared TagPicker dropdown group headers also annotate mandatory groups with `*`.
- `restrict_to_types` is now editable on tag groups via `POST /tag-groups` and `PATCH /tag-groups/{id}` (previously only seedable). The PATCH response also surfaces the current value.

### Removed
- Unused `tag_groups.create_mode` column. It was pre-Alembic scaffolding never written or read by anything in the codebase. Migration `065_drop_tag_groups_create_mode` drops the column with a symmetrical downgrade.

## [0.47.0] - 2026-04-22

### Added
- Card tagging: every card now has a **Tags** section on its detail page, sitting just before Relations on all 14 built-in card types. Users can attach tags via a group-aware picker that respects single-vs-multi mode and `restrict_to_types` scoping, and chips render with the tag's configured colour.
- Tags can also be selected at card creation time from the New Card dialog — they're attached to the new card immediately after it's saved.
- Inventory: new **Tags** column rendering up to three coloured chips with a "+N" overflow, plus a **Tags** filter section in the sidebar (one multi-select per applicable tag group, OR-within-group and AND-across-groups semantics, same as relation filters). Selections persist in saved views / bookmarks automatically.
- Excel import/export round-trips tags through a new `Tags` column formatted as `Group: Tag, Group: Tag`. Unknown tag entries surface as per-row warnings rather than blocking errors.
- Web Portal viewer: one select per tag group in the filter panel, sends the selection as `?tag_ids=...` to the existing public backend query.
- Demo seed: the **Business Domain** tag group now covers Organizations, Business Capabilities, Initiatives and the IoT platform as well as Applications; plus three new groups — **Initiative Theme** (Digital / Growth / Cost-Out / Compliance), **Data Sensitivity** (Public / Internal / Confidential, restricted to Data Objects) and **Provider Tier** (Strategic / Preferred / Commodity, restricted to Providers).

### Changed
- `POST /cards/{id}/tags` and `DELETE /cards/{id}/tags/{tag_id}` now accept **either** `tags.manage` (admin) **or** `card.edit` on the target card, so a normal card editor can tag their own card without admin rights. Tag-group / tag CRUD stays `tags.manage`-only.
- `GET /tag-groups` now also returns `restrict_to_types` so the new picker can scope groups per card type.

## [0.46.0] - 2026-04-22

### Added
- Tag Management admin: tag groups and individual tags can now be renamed, recoloured, and deleted — previously only creation was supported. Deleting a tag group removes its tags from every card; deleting an individual tag removes only that tag from the cards it was assigned to.

## [0.45.0] - 2026-04-22

### Added
- General Settings: new **Application Title** setting, in the same spirit as the custom logo and favicon. The configured title propagates to the browser tab, image `alt` text on the navbar and login page, and the header/footer of outgoing notification emails. A public `GET /settings/app-title` endpoint lets unauthenticated surfaces (login page, browser tab) render the customized title.

### Changed
- Risk Register: the matrix on the register and detail pages now uses the same risk-level color palette as the TurboLens Security risk matrix, derived from the probability × impact level (critical / high / medium / low), with a shared color legend rendered below each matrix.
- Risk Register: the matrix axis caption is now read as **Impact → / Probability ↓** so the horizontal axis is announced first.
- TurboLens Security risk matrix now shares the Risk Register color helper and legend, and the same colors appear on both surfaces.

### Removed
- Risk Register: the **Architect AI** risk source has been removed from the source filter. No feature created risks from this source; the option was misleading and was never written to the database.

## [0.44.1] - 2026-04-22

### Fixed
- BPM: Pre-linking elements in a draft process flow now shows the available Application, Data Object, and IT Component cards immediately when a cell is clicked, instead of requiring the user to type before any options appear

## [0.44.0] - 2026-04-21

### Added
- TurboLens Security & Compliance scan — new on-demand tab that queries the NIST NVD for CVEs affecting every Application and IT Component in the landscape, prioritises each finding with AI (business impact, remediation, priority, probability), and produces a CVSS-standard risk report with a 5×5 probability × severity matrix, filterable table, drawer detail, status workflow (open → acknowledged → in progress → mitigated / accepted), and CSV export
- TurboLens compliance gap analysis against EU AI Act, GDPR, NIS2, DORA, SOC 2 and ISO 27001, with a compliance heatmap, per-regulation scores, and links back to the offending cards
- EU AI Act semantic AI detection — cards that embed AI (LLMs, recommendation engines, fraud / credit scoring, chatbots, predictive analytics) are flagged even when their subtype is not `AI Agent` / `AI Model`, with an "AI-detected" badge on the resulting findings
- Optional `NVD_API_KEY` environment variable to raise NVD rate limits from 5 req/30 s to 50 req/30 s

### Changed
- TurboLens Security & Compliance — the single "Run scan" button is split into **two independent scans**: CVE scan and Compliance scan. Each has its own background task, progress bar (phase + current/total), and status card on the Overview tab. The compliance scan lets the user pick which regulations to include via checkboxes, and never wipes CVE findings (and vice versa).
- Security scan progress now streams into the analysis-run row, so the UI shows a phase-aware progress bar (loading cards → querying NVD → AI prioritisation → saving findings, or loading cards → semantic AI detection → per-regulation check). A page refresh no longer interrupts the scan: on mount the tab queries `/turbolens/security/active-runs` and reattaches the poll loop to any scan still in progress.
- TurboLens risk matrix is now **clickable** — click a probability × severity cell to jump to the CVEs tab filtered to that bucket, and clear with the chip that appears above the table.

### Added (EA Risk Register)
- New **Risk Register** under EA Delivery (`/ea-delivery/risks`) aligned to TOGAF ADM Phase G. Captures the full risk lifecycle: identification → analysis → mitigation planning → residual assessment → monitoring → closure (with a separate accepted branch that requires an explicit rationale).
- Risks are **many-to-many** with Cards: one risk can span multiple Applications / IT Components, and each Card detail page has a new **Risks** tab showing every risk linked to it.
- **Promote a finding to a risk** from any TurboLens CVE drawer or compliance finding — one click creates a risk with prefilled title, description, category, probability, impact, mitigation, and the affected card link. Already-promoted findings flip to **Open risk R-000123** so the relationship stays visible and idempotent.
- Risk matrix on the register header is toggleable between **Initial** and **Residual** views so mitigation progress is visible at a glance.
- Seed-demo data ships five demo risks (identified → analysed → in_progress → mitigated → accepted) so a fresh install has content.

### Security
- New `security_compliance.view` and `security_compliance.manage` permissions; granted to admin by default (view also granted to bpm_admin, member and viewer).
- New `risks.view` and `risks.manage` permissions; view granted to admin, bpm_admin, member, viewer; manage granted to admin, bpm_admin, member.

## [0.43.1] - 2026-04-21

### Fixed
- Card archive and delete confirmation dialogs now correctly render the card name in bold instead of showing literal `<strong>` tags

## [0.43.0] - 2026-04-14

### Added
- Dashboard KPI tiles (Total Cards, Avg Completion, Approved, Broken) now show a coloured trend indicator comparing the current value to a snapshot from up to ~30 days ago, including the absolute change (e.g. "+5") and the comparison window ("vs last 30 days"). Backed by a new daily `kpi_snapshots` capture. On fresh installs the indicator falls back to the oldest available snapshot so trends appear from day 2 instead of waiting a full 30 days, and displays a muted "Collecting trend data…" placeholder until the first prior snapshot is recorded (vincentmakes/turbo-ea#418)

## [0.42.5] - 2026-04-07

### Changed
- Consolidated the AI intelligence module under the TurboLens name across the entire codebase (routes, components, database tables, permissions, translations, documentation)

## [0.42.4] - 2026-03-26

### Added
- GitHub Codespaces support for one-click demo — new `.devcontainer/` config auto-builds and starts a fully seeded demo instance in the browser with zero local installs

## [0.42.3] - 2026-03-24

### Changed
- Replaced the top-bar search field with a compact search icon button that opens a modal dialog (Cmd/Ctrl+K shortcut supported)

## [0.42.2] - 2026-03-17

### Added
- Docs: Embedded YouTube overview video in the Architecture AI section of the TurboLens guide (all 8 locales)

## [0.42.1] - 2026-03-17

### Fixed
- TurboLens: Previously selected solution option is now visually highlighted with a border and "Selected" badge when navigating back to the Solution Options step
- TurboLens: Pointer cursor now correctly appears on all reachable stepper steps, including forward steps when navigating back

### Changed
- Docs: Remove screenshot placeholders from the TurboLens guide pages (all 8 locales) and the screenshot automation script
- Docs: Document clickable stepper navigation and selected option highlighting in the Architecture AI section

## [0.42.0] - 2026-03-16

### Added
- Inventory: Dynamic columns tab in the side panel — choose which attribute, relation, and metadata columns to display in the grid
- Inventory: Metadata columns (Created, Modified, Created by, Modified by) available as optional grid columns
- Inventory: When multiple card types are selected, common fields across all types are offered as column options
- Inventory: Column search and select-all/clear-all controls for efficient column management
- TurboLens: Navigate between phases in the Architecture AI wizard by clicking any previously-reached stepper step — viewing previous answers preserves all downstream progress; data is only cleared when re-submitting a phase

## [0.41.0] - 2026-03-16

### Added
- TurboLens: Resume saved assessments — non-committed assessments can be reopened into the interactive Architecture AI wizard with full state restored (answers, selections, options, gap analysis)
- TurboLens: Resume button on the Assessments list and the read-only Assessment Viewer for quick access
- TurboLens: Re-save assessments after changing approach — PATCH updates the existing assessment instead of creating a new one

### Fixed
- TurboLens: Phase transition from Technical Fit to Solution no longer shows stale gap analysis data from a previous assessment stored in the browser session

## [0.40.0] - 2026-03-15

### Added
- TurboLens: Commit & Create Initiative from Phase 5 target architecture assessment — creates Initiative card, new component cards with AI-generated descriptions, relations, and a draft ADR in one action
- TurboLens: Assessment persistence with save/commit workflow and read-only assessment history viewer
- New Assessments tab in TurboLens navigation for browsing saved and committed architecture assessments
- TurboLens: Phase 5 guardrails enforce Application → Business Capability and Business Capability → Objective relations automatically
- TurboLens: Orphan cards with no relations are automatically removed from architecture proposals
- TurboLens: Initiative name defaults to the selected solution option title
- TurboLens: AI disclaimer banner on Architecture AI wizard informing users that output requires professional review

### Fixed
- TurboLens: ADR decision field now correctly captures selected products and recommendations instead of index references
- TurboLens: Initiative description summarizes the full assessment context instead of generic AI-generated text
- TurboLens: Cross-layer edges (e.g., Application → Business Capability) now render correctly in C4 diagrams
- TurboLens: New Business Capabilities appear in the Proposed New Cards list for selection and renaming before commit
- TurboLens: Changing approach properly re-saves the assessment with updated session data

## [0.39.1] - 2026-03-15

### Added
- Comprehensive user documentation for the TurboLens AI Intelligence module covering all features: dashboard, vendor analysis, vendor resolution, duplicate detection, modernization assessment, and the 5-step Architecture AI wizard — in all 8 supported locales
- Expanded CLAUDE.md TurboLens section with full API route table, Architecture AI flow description, and frontend component reference
- Automated screenshot entries for all 6 TurboLens pages in all 8 locales

## [0.39.0] - 2026-03-15

### Added
- Architecture AI Phase 3a now asks users to select Business Objectives and uses AI to map capabilities, propose new cards, and visualize the dependency impact
- Objective search autocomplete with debounced backend search for existing Objective cards
- Capability mapping AI function that analyzes existing dependencies, identifies relevant Business Capabilities, and proposes new cards fitting the metamodel
- Dependency diagram view using the C4DiagramView component to visualize existing and proposed architecture
- Proposed components shown with dashed borders and green "NEW" badge in dependency diagrams
- New backend endpoints: `GET /turbolens/architect/objectives` and updated `POST /turbolens/architect/phase3/options` with objective-based capability mapping
- Full i18n support for capability mapping UI across all 8 locales

### Changed
- Architecture AI Phase 3a flow replaced option cards with objective-driven capability mapping and dependency visualization
- Architecture diagram layout switched from dagre to deterministic grid for consistent cross-layer rendering

## [0.38.0] - 2026-03-14

### Added
- TurboLens AI Intelligence module — AI-powered vendor analysis, duplicate detection, modernization assessment, and 3-phase architecture AI, integrated natively into Turbo EA
- Vendor categorisation across 45+ industry categories with AI-driven sub-category and reasoning
- Vendor resolution that groups aliases and product variants into a canonical vendor hierarchy
- Duplicate detection using union-find clustering to identify functionally overlapping cards
- Modernization assessment that evaluates effort, priority, and recommendations per card type
- 3-phase Architecture AI: business clarification, technical deep-dive, and full architecture generation with Mermaid diagrams and landscape cross-referencing
- Multi-page TurboLens UI: Dashboard, Vendors, Resolution, Duplicates, Architect, and History pages
- TurboLens navigation section with sub-items (visible when AI is configured)
- New permissions: `turbolens.view` (granted to admin, bpm_admin, member) and `turbolens.manage` (admin only)
- Background task execution with polling for long-running AI analyses
- Five new database tables: `turbolens_vendor_analysis`, `turbolens_vendor_hierarchy`, `turbolens_duplicate_clusters`, `turbolens_modernization_assessments`, `turbolens_analysis_runs`
- Full i18n support for TurboLens UI across all 8 supported locales
- User documentation for TurboLens module in all 8 supported locales

## [0.37.2] - 2026-03-13

### Fixed
- Edge labels in C4 diagrams now have a semi-opaque background for better readability
- Overlapping edge label clusters are automatically spread apart vertically
- Edge highlighting responds reliably during fast mouse movement between cards

## [0.37.1] - 2026-03-13

### Added
- Hover highlighting of connected cards and edges in C4 diagram view
- Highlight mode toggle button in C4 diagram controls for touch devices (iPad)

## [0.37.0] - 2026-03-13

### Added
- C4 diagram section on card detail page showing dependency neighborhood centered on the current card
- Section appears at bottom of Card tab for all card types with lazy loading on expand
- Full navigation support: shift+click, long press, back/forward arrows, and home button to re-center on current card
- Section hidden in side panel to avoid recursion when opened from dependency report

## [0.36.1] - 2026-03-13

### Changed
- Optimized Docker build context by excluding docs, marketing-site, and scripts directories (~80 MB reduction)
- Backend Dockerfile uses multi-stage build to exclude gcc/musl-dev build tools from final image

## [0.36.0] - 2026-03-12

### Added
- Expanded demo seed data with comments, stakeholders, history events, diagrams, saved reports, surveys, todos, documents, and bookmarks
- Standalone script (`scripts/seed_extras.py`) to populate extra demo data on existing databases
## [0.35.0] - 2026-03-12

### Added
- Navigation bar in C4 diagram view with home, previous, and next buttons for browsing cards
- Home button in tree view for returning to the card picker
- Hover-only C4 navigation icon on cards in picker and tree view to jump directly to C4 diagram

### Changed
- C4 diagram is now the default view in the Dependency Report (was tree view)
- Removed minimap from C4 diagram view for a cleaner display

## [0.34.2] - 2026-03-12

### Added
- UML, C4, Azure, and SAP shape libraries in the DrawIO diagram editor sidebar

## [0.34.1] - 2026-03-12

### Added
- Installation & Setup guide in README and user documentation covering seed demo data (BPM, PPM), Docker Compose options (embedded vs external database), environment configuration, and optional AI/MCP profiles — available in all 8 supported languages

## [0.34.0] - 2026-03-12

### Added
- C4 diagram view toggle in the Dependency Report — switch between the existing tree view and a C4-notation diagram powered by React Flow, with nodes grouped by architectural layer, directional labeled edges, pan/zoom, and minimap

## [0.33.0] - 2026-03-12

### Added
- Signature recall workflow for SoAW and ADR — authors and admins can recall pending signature requests, resetting the document to draft
- Signature rejection workflow for SoAW and ADR — signatories can reject with a comment, resetting the document to draft with an incremented revision number
- Notifications sent to all affected parties on recall and rejection

### Changed
- Status dropdown on SoAW editor no longer shows "In Review" or "Signed" — these states are only reachable via the proper workflow buttons
- Direct status changes to "in_review" or from "in_review" to "draft" via PATCH are now blocked on both SoAW and ADR endpoints

## [0.32.6] - 2026-03-12

### Added
- Demo seed data for 3 SoAW documents and 4 additional ADRs in the EA Delivery module
- Standalone script (`scripts/seed_soaw_adrs.py`) to seed SoAW and ADR demo data on existing databases

### Changed
- Added MCP server conventions, ADR and file attachment routes, and missing env vars to CLAUDE.md
- Fixed DrawIO version in README (v29.5.1 → v26.0.9) and expanded environment variables table
- Added MCP server tests and docs build validation to CI pipeline
- Added version bump, i18n, and docs update reminders to PR template checklist
- Set mkdocs.yml site_url to actual docs domain instead of placeholder
- Updated locale count from seven to eight across all documentation (Russian added in v0.30.0)
- Expanded admin index page from stub to comprehensive overview of all admin pages (all 8 locales)
- Added Fiscal Year Start, PPM Module toggle sections to admin settings docs (all 8 locales)
- Added fiscal year budget grouping reference and WBS completion rollup details to PPM guide (all 8 locales)
- Added metamodel translations section documenting the Translation Dialog (all 8 locales)
- Completed Spanish translation of ServiceNow integration documentation
- Added Fiscal Year, OData Feed, and BPM Row Order terms to glossary (all 8 locales)

## [0.32.5] - 2026-03-11

### Changed
- Renamed navigation label from "Delivery" to "EA Delivery" to distinguish from PPM
- Added page subtitle on the EA Delivery page explaining its TOGAF alignment and purpose

### Fixed
- Stakeholder roles in card details now display translated labels instead of raw keys
- Stakeholder role labels are now included in the metamodel translation management dialog
- Stakeholder role panel in metamodel admin now supports inline label translations

## [0.32.4] - 2026-03-11

### Added
- URL persistence for PPM tab selection, task board filters, and portfolio grouping across page refreshes
- Backend integration tests for all PPM API endpoints (status reports, costs, budgets, risks, tasks, WBS, task comments, completion)
- Backend integration tests for PPM portfolio report endpoints (dashboard, gantt, group-options)
- Frontend unit tests for the `usePpmEnabled` hook
- PPM user guide documentation page in all 8 supported languages
- PPM-related terms added to the glossary in all 8 supported languages
- PPM screenshot definitions added to the automated screenshot capture script

## [0.32.3] - 2026-03-11

### Added
- Gantt table shows start date and end date columns alongside the title for at-a-glance visibility
- Create Task button in Gantt toolbar to add tasks directly from the Gantt view
- Work Package selector now visible when editing tasks from the Gantt tab
- Right-click context menu on Gantt rows for quick edit, add task, mark done, and delete
- Context menu also available on the table list side (right-click on rows)
- Delete confirmation dialogs for both WBS items and tasks to prevent accidental deletion
- Delete button in task edit dialog (previously only available from the Task Board)
- Progress bar dragging on WBS items to adjust completion directly in the Gantt chart
- Task bars use distinct blue color to visually differentiate them from WBS summary bars
- Resizable table columns in Gantt (drag column borders to adjust width)

### Changed
- Gantt bar label text is now white for better contrast on colored bars
- Gantt chart uses full page width for more timeline space
- Date columns use compact format (dd MMM 'yy) to prevent cropping
- Today button in Gantt toolbar now scrolls the chart to the current date
- PPM navigation icon changed to view_kanban

## [0.32.2] - 2026-03-11

### Added
- PPM budget/cost rollup: budget and cost line totals automatically sync to Initiative card attributes (costBudget/costActual)
- Cost fields marked as auto-computed (readonly with badge) in Card Detail when PPM lines exist
- New endpoint `GET /ppm/initiatives/{id}/has-costs` for lightweight PPM cost existence check

### Changed
- Portfolio dashboard group headers use darker background for better visual separation
- Gantt bar resizing no longer jumps to week/month boundaries — custom `roundDate` ensures smooth 1-day snapping

### Fixed
- Gantt bar drag/resize caused bars to snap to week or month boundaries instead of individual days

## [0.32.1] - 2026-03-11

### Changed
- Gantt chart bar resizing is now 1-day granular regardless of zoom level (day/week/month)
- PPM color palette aligned with MUI theme (primary, success, warning, error) across all components
- Financials KPI and Budget/Costs cards merged into a single combined card in project overview
- Card Details tab in PPM project detail now shows full card detail with all tabs (comments, todos, stakeholders, resources, history)

### Removed
- Standalone PpmCardDetailsTab component replaced by reusable CardDetailContent

## [0.32.0] - 2026-03-10

### Added
- Project Portfolio Management (PPM) module with enable/disable toggle in admin settings
- Portfolio dashboard with KPI cards, health pie charts, and status distribution
- Gantt chart with quarterly ticks, timeline bars, RAG health indicators, and budget progress
- Per-initiative detail view with overview, monthly status reports, and task management tabs
- Status reports with RAG health tracking (schedule/cost/scope), cost line items (CapEx/OpEx), and risk register
- AG Grid-based task manager with filter sidebar, inline editing, and assignee management
- New permissions: `ppm.view`, `ppm.manage`, `reports.ppm_dashboard`
- Database tables: `ppm_status_reports`, `ppm_tasks`

## [0.31.0] - 2026-03-10

### Added
- Subtype sub-templates: each subtype can now control field visibility, hiding irrelevant fields from card detail and creation forms
- Hidden fields are excluded from data quality scoring so users are only scored on visible fields
- Subtype template editor in the metamodel admin with per-field visibility toggles
- Last login date/time column on the User Management admin page

## [0.30.0] - 2026-03-10

### Added
- Russian language support for the application and documentation (8th supported locale)

## [0.29.0] - 2026-03-09

### Added
- Artefact filter toggle (with/without artefacts) on Initiatives tab
- Search field in Link Diagrams dialog for quick filtering
- Linked initiative names shown as chips on each diagram in the Link Diagrams dialog

### Changed
- Redesigned Initiatives tab in EA Delivery with cleaner two-row card headers, parent-child hierarchy visualization, and 3-column artefact layout (SoAW / Diagrams / ADRs)
- Streamlined Initiatives list view from 9 columns to 7 with hierarchy indentation and artefact-focused layout
- Decomposed 1750-line EADeliveryPage monolith into 6 focused sub-components for better maintainability
- Responsive artefact grid collapses to single column on narrow screens

## [0.28.0] - 2026-03-09

### Added
- Diagrams section in the Resources tab of card details — link and unlink diagrams from any card type, not just initiatives
- Card-level permission `card.manage_diagram_links` for controlling diagram link management per stakeholder role

### Changed
- Generalized diagram-card linking from initiative-only to all card types (renamed `diagram_initiatives` table to `diagram_cards`)
- API fields renamed from `initiative_ids` to `card_ids` in diagram endpoints

## [0.27.0] - 2026-03-09

### Added
- Architecture Decisions tab now uses AG Grid with a persistent filter sidebar for card types, status, and date ranges
- Link type dropdown (Documentation, Security, Compliance, Architecture, Operations, Support, Other) when adding document links in the Resources tab
- Document category dropdown (Architecture, Security, Compliance, Operations, Meeting Notes, Design, Other) when uploading files in the Resources tab
- Colored pills in ADR listings matching linked card type colors throughout Resources tab and EA Delivery page
- Full-text search and right-click context menu on the ADR grid

### Changed
- Architecture Decisions tab in EA Delivery replaced card-based list with AG Grid table view
- Document link icons now reflect the link type category

## [0.26.2] - 2026-03-08

### Fixed
- ADRs not shown in artifacts column of EA Delivery initiatives table view

## [0.26.1] - 2026-03-08

### Changed
- ADR initiative linking now uses standard card links instead of a dedicated field — initiatives are linked like any other card
- ADR list view now shows all linked cards as chips instead of a single initiative name
- Initiative filter on Decisions tab works via linked cards, supporting ADRs linked to multiple initiatives
- Create ADR and Signature Request dialogs no longer resize when search results appear or disappear

### Removed
- Dedicated initiative dropdown from ADR editor and create dialog (use card linking instead)
- `initiative_id` column from architecture decisions (migrated to card link junction table)

## [0.26.0] - 2026-03-08

### Added
- Architecture Decision Records (ADR) with TOGAF-style approval workflow (draft, in review, signed)
- ADR editor with rich text sections: Context, Decision, Alternatives Considered, Consequences
- ADR reference numbering (ADR-001, ADR-002, ...) with duplication and revision chain support
- Architecture Decisions tab in EA Delivery panel with search, status, and initiative filters
- ADRs linkable to Initiatives in EA Delivery and visible under initiative artefacts
- Resources tab on card detail with three sections: Architecture Decisions, File Attachments, Document Links
- Create ADR with inline card linking from Resources tab, EA Delivery, or initiative context
- Initiative-level create button offers choice between SoAW and ADR
- File attachment uploads (up to 10 MB) stored in database with download support
- Document link management on card detail
- ADR signing workflow reusing SoAW pattern (request signatures, sign, revise)
- Search-based signature request dialog for both SoAW and ADR (replaces flat user list)
- Read-only ADR preview page
- New permissions: adr.view, adr.manage, adr.sign, adr.delete, card.manage_adr_links

## [0.25.2] - 2026-03-04

### Changed
- AI portfolio insights now use an advisory tone — findings are presented as expert EA guidance without severity pills or timeline suggestions
- AI portfolio insights now consider the active grouping and filters displayed in the report
- Insight structure simplified to title, observation, and recommendation

## [0.25.1] - 2026-03-04

### Changed
- EA Principles rationale and implications now render each new line as a bullet point for better readability
- AI portfolio insights now return structured results with title, observation, risk, action, and severity for clearer actionable guidance

### Added
- EA Principles read-only tab in the EA Delivery page showing all active principles to all users

## [0.25.0] - 2026-03-04

### Added
- AI-driven portfolio insights: generate on-demand strategic analysis of the application portfolio using the configured AI provider
- AI provider settings separated from AI description settings — provider configuration is now shared across all AI features
- New `ai.portfolio_insights` permission controlling access to portfolio AI insights
- EA Principles tab in Metamodel Configuration for defining architecture principles (title, statement, rationale, implications)
- Active EA principles are automatically included in AI portfolio insights analysis for principle-compliance evaluation

### Changed
- AI admin settings page reorganised into three sections: Provider Configuration, Description Suggestions, and Portfolio Insights
- AI portfolio insights prompt refined with structured 5-lens EA framework and principle-compliance analysis

## [0.24.0] - 2026-03-03

### Added
- AI suggestions now recommend Commercial Application and Hosting Type fields for Application cards when evidence is found in web search results
- Commercial Application boolean field added to Application card type

## [0.23.3] - 2026-03-03

### Added
- User Manual link in the profile menu that opens the documentation site in a new tab

## [0.23.2] - 2026-02-28

### Added
- MCP Integration admin documentation page with full setup guide, tool reference, security details, and troubleshooting (all 7 locales)
- MCP Server section in README with feature description and project structure entry
- MCP glossary term added to all 7 locale glossaries
- Navigation entry for MCP Integration in mkdocs.yml with translated labels for all 6 non-English locales

### Fixed
- Frontend nginx crash on startup when MCP server is not running — deferred DNS resolution to request time so missing upstream returns 502 instead of crashing

## [0.23.1] - 2026-02-28

### Fixed
- Backend startup hang caused by nested asyncio event loops during Alembic migrations — now passes the existing engine connection directly to Alembic
- Increased Docker health check start_period from 30s to 60s to accommodate slower first-run migrations

## [0.23.0] - 2026-02-28

### Added
- MCP server for AI tool integration — allows Claude, Copilot, Cursor, and other AI tools to query Turbo EA data with per-user RBAC
- SSO-delegated OAuth 2.1 authentication for MCP — users authenticate via their existing corporate SSO provider (Entra ID, Google, Okta, or generic OIDC)
- Automatic token refresh for MCP sessions — users stay connected without re-authentication
- Admin MCP integration settings with enable/disable toggle and setup instructions
- `admin.mcp` permission key for managing MCP settings

## [0.22.6] - 2026-02-28

### Fixed
- Restored missing diacritical marks (accents) in all French and Italian documentation files
- Fixed English language selector link from `/en/` to `/` (root) since English is the default locale

### Added
- Localized navigation menu labels in mkdocs.yml for all 6 non-English languages (Spanish, German, French, Italian, Portuguese, Chinese)

## [0.22.5] - 2026-02-28

### Added
- User manual translations for 5 new languages: French, German, Italian, Portuguese, and Chinese (125 translated documentation files)
- Enabled French, German, Italian, Portuguese, and Chinese in mkdocs i18n plugin, search, and language selector
- Placeholder screenshot directories for all 5 new locales (using English images as baseline)

## [0.22.4] - 2026-02-28

### Added
- Comprehensive user manual rewrite: expanded 4 stub pages (Diagrams, EA Delivery, Tasks, Metamodel) from placeholders to full documentation
- 8 new admin guide pages: General Settings, Calculations, Tags, End-of-Life, Surveys, Web Portals, ServiceNow Integration, Saved Reports
- 2 new user guide pages: Notifications, Saved Reports
- Integrated the ServiceNow admin guide (previously a standalone root-level file) into the documentation site
- TOGAF reference and description added to the SoAW (Statement of Architecture Work) section
- 17 new terms added to the glossary (Approval Status, BPMN, Calculation, Data Quality, Diagram, DrawIO, EOL, Notification, Relation, Saved Report, Section, Survey, Tag, TOGAF, Web Portal, and more)
- Spanish translations for all new and updated documentation pages

### Changed
- Expanded Inventory guide with saved views/bookmarks, advanced filtering (subtypes, relations, attributes), Excel import/export details, AG Grid features, and the System card type
- Expanded Card Details guide with lifecycle phases, custom attribute sections, hierarchy, relations, tags, documents, EOL section, approval workflow, archiving behavior, and process flow tab
- Expanded Reports guide with detailed descriptions of all 9 report types including configurable axes, heatmap coloring, treemap visualization, and cross-reference grids
- Expanded BPM guide with BPMN editor, starter templates, element extraction, element linking, approval workflow, process assessments, and BPM reports
- Expanded Dashboard guide with recent activity feed and quick navigation
- Updated login page with correct language names (added accents, added Italiano)
- Updated introduction page with new key benefits (diagrams, BPM, ServiceNow integration)
- Updated mkdocs.yml navigation to include all new pages
- Updated glossary from 15 to 32 terms, removed hardcoded version from footer
- Fixed docker compose command in AI admin guide (removed incorrect -f flag)

## [0.22.3] - 2026-02-28

### Security
- Updated rollup from 4.57.1 to 4.59.0 to fix arbitrary file write via path traversal (CVE-2026-27606)
- Updated minimatch to 3.1.5 and 9.0.9 to fix ReDoS via matchOne() combinatorial backtracking (CVE-2026-27903)

## [0.22.2] - 2026-02-28

### Added
- AI Description Suggestions documentation page in the user manual (English and Spanish) covering setup, usage, providers, permissions, and troubleshooting
- AI-related terms (AI Suggestion, LLM, Ollama, Confidence Score) added to the glossary

### Changed
- User manual introduction rewritten for all users (architects, analysts, admins) instead of only executives and decision makers
- Expanded AI-powered descriptions benefit to cover commercial LLM providers and confidence scoring
- README AI section updated to list all supported LLM providers and admin controls
- README SSO section updated to list all supported identity providers (Microsoft Entra ID, Google Workspace, Okta, Generic OIDC) and removed outdated untested warning

## [0.22.1] - 2026-02-27

### Fixed
- Auth cookie now detects HTTPS via X-Forwarded-Proto header instead of hardcoding Secure flag based on ENVIRONMENT, fixing login failures on HTTP deployments (e.g. local networks without TLS)

### Added
- Manual OIDC endpoint configuration (authorization, token, JWKS URI) as fallback when the backend cannot reach the provider's discovery document (e.g. Docker networking or self-signed certificates)
- Admin ability to change a user's authentication method (Local / SSO) in the edit dialog, enabling linking of existing local accounts to SSO
- Invitation email now uses the actual configured SSO provider name instead of hardcoded provider references

## [0.22.0] - 2026-02-27

### Added
- Support for multiple SSO identity providers: Google Workspace, Okta, and Generic OIDC, in addition to the existing Microsoft Entra ID
- Dedicated Authentication tab in admin settings for SSO and registration configuration
- Provider-specific login button with appropriate branding on the sign-in page
- Google hosted domain restriction and Okta domain configuration options
- Generic OIDC provider with automatic discovery document support
- Support for commercial LLM providers (OpenAI, Google Gemini, Azure OpenAI, OpenRouter, Anthropic Claude) for AI description suggestions
- Encrypted API key storage for commercial LLM providers
- Provider type selector in AI admin settings with conditional form fields

### Changed
- SSO and self-registration settings moved from the General tab to a new Authentication tab
- SSO login button now shows the configured provider name instead of always displaying Microsoft
- Simplified AI search provider — DuckDuckGo is always used automatically for web context
- AI admin UI now shows provider-specific fields (URL, API key, model placeholders) based on selected provider type

## [0.21.1] - 2026-02-27

### Changed
- AI admin page now uses Ollama-specific terminology instead of generic LLM references, with gemma3:4b recommended as the default model for description generation

## [0.21.0] - 2026-02-26

### Changed
- AI suggestions now generate only a type-aware description instead of populating multiple metadata fields — cleaner, more reliable results
- AI web search queries are type-aware: searches for Applications use "software application", Organizations use "company", Providers use "technology vendor", etc.
- Simplified AI suggestion panel UI to show a single editable description with confidence score and clickable source links

### Removed
- Removed per-field `ai_suggest` flag from the metamodel — no longer needed since only description is suggested

## [0.20.0] - 2026-02-26

### Changed
- AI settings moved to a dedicated tab in the admin settings page, organized under an "AI Cards" section to prepare for additional AI use cases

## [0.19.1] - 2026-02-26

### Added
- Bundled Ollama container as an opt-in Docker Compose profile (`--profile ai`) with a persistent volume for model storage — no model re-download on rebuilds
- AI status endpoint now returns the currently loaded Ollama model, displayed as a chip in the suggestion panel

### Changed
- AI suggestions now skip internal assessment fields (business criticality, technical suitability, costs, maturity, risk level, etc.) that cannot be determined from external sources — only externally verifiable metadata is suggested

## [0.19.0] - 2026-02-26

### Added
- Auto-configuration of AI settings on startup when `AI_AUTO_CONFIGURE=true` is set, so pointing to an external Ollama instance requires only env vars — no manual admin setup
- Background model pull on startup when the configured model is not yet available in Ollama

## [0.18.0] - 2026-02-26

### Added
- AI-powered metadata suggestions for cards: search the web and use a local LLM (Ollama) to propose description, vendor, status, and other field values when creating or editing cards
- Three web search provider options: DuckDuckGo (default, zero-config), Google Custom Search API, and SearXNG (self-hosted)
- Admin settings panel for AI configuration: enable/disable, LLM provider URL, model selection, search provider, and per-card-type enablement
- AI suggest button on card detail page header for populating metadata on existing cards
- New `ai.suggest` permission key for controlling access to AI suggestions

## [0.17.4] - 2026-02-25

### Changed
- Redesigned card detail header badges for a cleaner, more harmonious look: smaller data quality ring, outlined chips with colored dots, and merged approval status badge with action menu into a single interactive chip

## [0.17.3] - 2026-02-25

### Security
- Moved JWT storage from sessionStorage to httpOnly cookies, preventing JavaScript access to authentication tokens (CWE-922)
- Added `POST /auth/logout` endpoint to clear the auth cookie server-side

### Fixed
- Login session no longer lost on page refresh

## [0.17.2] - 2026-02-24

### Security
- Suppressed implicit exception chaining on all ServiceNow endpoint error responses to prevent potential stack trace exposure (CWE-209)

## [0.17.1] - 2026-02-24

### Fixed
- Hidden successor/lineage relation types from admin Card Type drawer, Relation Types tab, and metamodel graph since they are already managed via the Lineage toggle
- Limited the Add Relation dialog on card detail pages to only show relation types not already visible as dedicated sections

## [0.17.0] - 2026-02-24

### Added
- Visible and Mandatory toggles per relation type in the Card Type admin drawer, configurable independently for source and target sides
- Visible/mandatory relation types are always displayed on card detail pages, even when empty
- Inline add button per relation type group on card detail pages for faster relation creation without a generic dialog
- Required badge on mandatory relation types in card detail view

### Changed
- Redesigned Relations section on card detail pages with grouped card-style layout and per-relation-type inline search

## [0.16.2] - 2026-02-24

### Security
- Fixed exception information exposure in ServiceNow integration endpoints — all external service calls now catch exceptions and return sanitized error messages instead of leaking internal details
- Fixed unhandled httpx exception in SSO token exchange that could expose the identity provider URL and tenant ID on network failures

## [0.16.1] - 2026-02-24

### Security
- Fixed remaining information exposure through exceptions in calculation engine, ServiceNow sync, and EOL proxy endpoints — error responses no longer leak internal exception details

## [0.16.0] - 2026-02-24
### Added
- Successor / Predecessor relationships: new `has_successors` toggle on card types enables a dedicated Lineage section on card detail pages
- Built-in successor relation types for Application, IT Component, Initiative, Platform, Business Process, Interface, and Data Object card types
- Admin UI toggle and card layout support for the Lineage section
-
## [0.15.3] - 2026-02-24

### Security
- Fixed incomplete HTML sanitization in PortalViewer and SoAW export — replaced regex-based tag stripping with DOMParser for safe text extraction
- Fixed DOM-based XSS in SoAW PDF export — user-controlled values are now HTML-escaped before interpolation into document.write
- Moved JWT token from sessionStorage to in-memory storage to prevent exfiltration via XSS accessing browser storage APIs
- Fixed ReDoS vulnerability in calculation engine — replaced polynomial regex with string-based assignment parsing
- Fixed path traversal in BPM template endpoint — template keys are now validated and resolved paths are confined to the template directory
- Fixed information exposure in ServiceNow connection test, calculation test, and formula validation endpoints — error responses no longer leak internal exception details

## [0.15.1] - 2026-02-24

### Fixed
- Hardcoded English strings in report filter/legend areas (Portfolio, Capability Map, Lifecycle) now use i18n translation keys
- Report filter dropdowns (group-by, color-by, field filters, option labels, color legends) now resolve metamodel field and option translations for the current locale, falling back to the entity key when no translation exists
- Cost report field and group-by dropdowns now resolve metamodel translations; replaced hardcoded "Unspecified" with localized fallback

## [0.15.0] - 2026-02-24

### Added
- Admin-configurable enabled languages setting under General Settings — controls which locales are available in the language picker and translation dialog
- Alembic migration to backfill English translations from label fields into the translations JSONB
- Seed helper to auto-inject English translations so `en` is treated as a first-class locale

### Changed
- Translation architecture: English is now stored in translations JSONB alongside all other locales, rather than implicitly in the label column
- Metamodel label resolution falls back to the entity key when no translation exists for the current locale, instead of always showing the English label
- TranslationDialog now shows all enabled locales (including English) and uses the entity key as reference instead of the English label
- Metamodel form fields (type label, field label, etc.) now save against the admin's current UI locale
- Removed all inline translation accordions from FieldEditorDialog, CardLayoutEditor, StakeholderRolePanel, and MetamodelAdmin — translations are managed exclusively via the centralized TranslationDialog
- Language picker in the nav bar is filtered to only show admin-enabled locales

### Fixed
- SoAW editor displaying "Part I: Part I: Statement of Architecture Work" — removed duplicate Part prefix from section headers

## [0.14.2] - 2026-02-23

### Added
- Translation checklist in CLAUDE.md to ensure all new content includes i18n translations
- Comprehensive i18n test suites for both frontend (locale file completeness, interpolation, plurals, resolveLabel) and backend (seed data translation coverage for all types, subtypes, sections, fields, options, relations)

### Changed
- Moved "Manage Translations" button to the TypeDetailDrawer header bar for quicker access

### Fixed
- Seed metamodel now merges translations into existing built-in types on upgrade (subtypes, sections, fields, and options were missing translations in pre-existing instances)
- Icon field alignment in TypeDetailDrawer first row

## [0.14.1] - 2026-02-23

### Added
- Dedicated TranslationDialog for managing all metamodel translations (type labels, subtypes, sections, fields, options) in a single focused dialog with locale tabs and completion badges
- Seed translations for all subtypes, section names, field labels, and select option labels across all 6 non-English locales (DE, FR, ES, IT, PT, ZH)

### Changed
- Replaced scattered inline translation accordions in TypeDetailDrawer with a centralized "Manage Translations" button and dialog
- Simplified subtype management UI in TypeDetailDrawer by removing nested translation accordions

### Fixed
- Section names not translated in public web portals (PortalViewer)
- Field and option labels not translated in survey response forms (SurveyRespond)
- Field labels not translated in survey results admin view (SurveyResults)
- Hardcoded English subtype labels in BPM ProcessNavigator replaced with metamodel-driven translation resolution

## [0.14.0] - 2026-02-23

### Added
- Complete translations for all 6 non-English locales (DE, FR, ES, IT, PT, ZH) across all 12 namespaces — 2,014 keys per language, no empty placeholders remaining
- i18n English fallback for missing or empty translations (`returnEmptyString: false`) so untranslated strings show English instead of blank text
- CLAUDE.md documentation for i18n conventions and step-by-step guide for adding new languages

### Fixed
- Invalid JSON in Chinese locale files caused by unescaped double quotes (replaced with CJK corner brackets `「」`)

## [0.13.0] - 2026-02-23

### Added
- Metamodel translation support: card types, relation types, and stakeholder roles now store per-locale translations in a JSONB `translations` column
- Admin UI translation inputs in TypeDetailDrawer, FieldEditorDialog, StakeholderRolePanel, and CardLayoutEditor for managing label translations across all supported locales
- `resolveLabel()` / `useResolveLabel()` / `useResolveMetaLabel()` frontend helpers that resolve translated metamodel labels based on the user's current locale
- All metamodel-driven components (inventory, card detail, reports, diagrams, dashboard, admin) now display type/relation/field/option labels in the user's chosen language
- Seed data includes translations for all 14 built-in card types and 30+ relation types across 6 non-English locales (DE, FR, ES, IT, PT, ZH)

## [0.12.0] - 2026-02-23

### Added
- Full internationalization (i18n) support: all UI strings across the entire frontend are now translatable via react-i18next
- 2,014 translation keys across 12 namespaces covering every page, component, dialog, and error message
- 7 supported locales: English (complete), German, French, Spanish, Italian, Portuguese, Chinese (skeleton files ready for translation)
- Language selector in user menu with server-side locale persistence
- User locale preference stored in the database and synced on login
- All locale skeleton files synchronized with the complete English key set

### Changed
- ErrorBoundary, CardDetailContent, CardDetailSidePanel, EditableTable, FilterSelect, and IconPicker now use translation keys instead of hardcoded strings

## [0.11.0] - 2026-02-23

### Added
- i18n Phase 3: all ~80 feature files now use translation keys via react-i18next
- ~1,900 English translation keys across 12 namespaces (inventory, cards, reports, admin, bpm, diagrams, delivery, common, auth, nav, notifications, validation)
- All inventory pages (grid, filters, import, export, mass edit/archive/delete) fully translatable
- All card detail sections and tabs (description, lifecycle, attributes, hierarchy, relations, stakeholders, comments, todos, history) fully translatable
- All 15 report pages (portfolio, capability map, lifecycle, dependencies, cost, matrix, data quality, EOL, process map, saved reports) fully translatable
- All 18 admin pages (metamodel, roles, users, settings, calculations, tags, card layout, EOL admin, surveys, web portals, ServiceNow) fully translatable
- All 10 BPM pages (dashboard, process flow, assessments, templates, modeler, viewer, element linker, navigator, reports) fully translatable
- All 7 diagram pages (gallery, editor, sync panel, card sidebar/picker, create/relation dialogs) fully translatable
- All other features (EA delivery, SoAW editor/preview/export, todos, surveys, web portals) fully translatable
- German locale skeleton files updated with all 1,983 translation keys (empty values, ready for translation)

## [0.10.0] - 2026-02-23

### Added
- i18n Phase 2: all core UI components now use translation keys (auth pages, dashboard, shared components)
- German (DE) added as the 7th supported locale
- English translation files populated with ~200 keys across 5 namespaces (common, auth, cards, notifications, validation)
- All hardcoded strings in LoginPage, SetPasswordPage, SsoCallback, Dashboard, CreateCardDialog, NotificationBell, NotificationPreferencesDialog, LifecycleBadge, ApprovalStatusBadge, EolLinkSection, VendorField, ColorPicker, KeyInput, and TimelineSlider now use `t()` calls

## [0.9.0] - 2026-02-23

### Added
- Internationalization (i18n) infrastructure: react-i18next with 12 translation namespaces and 7 supported locales (EN, DE, FR, ES, IT, PT, ZH)
- Language switcher in the user menu to change the UI language
- User locale preference stored on the backend and synced on login
- Navigation bar labels, search placeholder, and action buttons now use translation keys

## [0.8.1] - 2026-02-23

### Fixed
- Matrix report dark mode: heatmap cells, dots, highlights, depth controls, and count text now use theme-aware colors instead of hardcoded light-mode values
- Time travel date from a saved report no longer leaks into the regular report view

## [0.8.0] - 2026-02-23

### Added
- All reports and BPM pages now open card details in a right-side panel instead of navigating away, so users can browse cards without losing their current view

### Changed
- Extracted shared card detail rendering into a reusable `CardDetailContent` component used by both the full card page and the new side panel

## [0.7.6] - 2026-02-23

### Fixed
- Portfolio report leaf cards no longer show an incorrect percentage when apps belong to multiple groups

### Changed
- Portfolio report leaf cards now show a 100% stacked bar chart illustrating the color-by distribution instead of a single-color percentage bar
- Version is now only maintained in `/VERSION` — `pyproject.toml` and `package.json` use a static placeholder to avoid triggering unnecessary CI jobs

## [0.7.5] - 2026-02-22

### Changed
- CI workflow now skips backend jobs on frontend-only changes and vice versa, using path-based change detection

## [0.7.4] - 2026-02-22

### Changed
- Settings page tabs now use the standard app tab style (matching Metamodel and other admin pages)
- Settings and Metamodel page tabs are now horizontally scrollable on mobile viewports

## [0.7.3] - 2026-02-22

### Added
- Report filter dropdowns now include an "(empty)" option to filter cards with missing field values or no relations
- Extracted shared FilterSelect component used across Portfolio, Capability Map, and Process Map reports

### Changed
- Filter dropdowns now show all selected values as chips that wrap within the field, expanding downward as needed
- Filter label font reduced for better fit; long labels truncate with ellipsis before the dropdown chevron

## [0.7.2] - 2026-02-22

### Fixed
- CSP inline script violation in BPM process flow print view by replacing inline onclick handlers with addEventListener

## [0.7.1] - 2026-02-22

### Fixed
- Donut chart labels on Dashboard no longer clipped and now show per-segment colors (reverted to Recharts native label positioning)
- BPM Dashboard bar/pie chart hover highlight now adapts to dark mode (aligned with main Dashboard pattern)

## [0.7.0] - 2026-02-22

### Changed
- Settings page now uses a tabbed layout with General, EOL Search, Web Portals, and ServiceNow tabs
- General tab groups existing settings into Appearance, Modules, Authentication, and Email sections
- EOL Search, Web Portals, and ServiceNow admin pages consolidated under Settings
- Old admin routes (/admin/eol, /admin/web-portals, /admin/servicenow) redirect to the new Settings tabs

## [0.6.0] - 2026-02-22

### Added
- Dark theme with toggle in account menu, persisted via localStorage
- Dependabot configuration for pip, npm, and GitHub Actions ecosystems
- Security scanning in CI (pip-audit for Python, npm audit for Node)
- Backend test coverage threshold (40% ratchet — prevents regression)
- Structured JSON logging in production (human-readable in development)
- Python lockfile workflow via pip-compile
- Branch protection recommendations documentation

### Fixed
- Dark theme: replaced all hardcoded light backgrounds, borders, and text colors with theme-aware tokens across 20+ components

### Changed
- CI pipeline now enforces `--cov-fail-under=40` on backend tests

## [0.5.0] - 2025-12-15

### Added
- ServiceNow CMDB bi-directional sync integration
- Web portals with public slug-based URLs
- Survey system for data-maintenance workflows
- Saved report configurations with thumbnails
- End-of-Life (EOL) tracking via endoflife.date proxy
- Notification system with in-app bell and email delivery
- BPM process flow version approval workflow
- Process assessment scoring (efficiency, effectiveness, compliance)
- BPM reports: maturity dashboard, risk overview, automation analysis
- DrawIO diagram sync panel (card-to-diagram linking)
- Statement of Architecture Work (SoAW) editor with DOCX export
- Calculated fields engine with sandboxed formula evaluation
- Multi-level RBAC: app-level roles + per-card stakeholder roles
- AG Grid inventory with Excel import/export
- SSO OAuth support (OIDC)
- Rate limiting on auth endpoints (slowapi)
- Fernet encryption for database-stored secrets
- Docker hardening: non-root users, cap_drop ALL, memory limits

### Security
- JWT tokens now validate issuer and audience claims
- Default SECRET_KEY blocked in non-development environments
- Nginx security headers (CSP, HSTS, X-Frame-Options, etc.)
