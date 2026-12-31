# Card Details

Clicking on any card in the inventory opens the **detail view** where you can view and edit all information about the component.

![Card Detail View](../assets/img/en/04_card_detail.png)

## Card Header

The top of the card shows:

- **Type icon and label** — Color-coded card type indicator
- **Card name** — Editable inline
- **Any language** — A card has one name, one description and one alias, in Arabic, English or both. Everyone sees the same text, whatever the language of their screen, and each text sets its own direction. Labels of the application, such as card types and field names, still follow the screen language
- **Alias** — The card's other name, shown under the title when set. Click the title's edit pencil to change the name and the alias together. Aliases are matched by every search box, so a card can be found by the name your organisation actually uses for it.
- **Subtype** — Secondary classification (if applicable)
- **Origin chip** — Shown when the card was not created in the web interface: **MCP** for a card an AI assistant created through the [MCP server](../admin/mcp.md), **API** for a script or integration, **Extension** for an installed extension, **System** for a background job. Hover it to see who created the card and when — the person stays the creator; the chip says which channel they used. Cards created in the web interface, and cards created before Turbo EA recorded the channel, show no chip.
- **Status group** — The architecture state, the lifecycle phase and the **approval status** (Draft, Approved, Broken or Rejected) sit together in one outlined group
- **AI suggest button** — Click to generate a description with AI (visible when AI is enabled for this card type and the user has edit permission)
- **Data completeness ring** — Visual indicator of information completeness (0–100%), labelled **Completeness**. It says how much of the important information is filled in, not whether it is correct, approved or compliant. An explicit **No** and a **0** count as filled in. Hover it to see the three things that would raise the score most, each with how many points it would add (for example *Fill Business Criticality +12.5%*). Click it (or focus it and press Enter) to open the full breakdown as a panel on the right of the page that stays open while you edit: every slot still to fill, sorted by how much it adds, and an **Already counted** list of what is in place. Each item still to fill is a link: clicking it opens the section where it is filled **in edit mode**, with that field focused (or the **Add relation** dialog for the relation type, the tag editor, or the **Stakeholders** tab's add form), and the panel stays open. Without the right to edit that part of the card, the link only opens the section and scrolls to it. While a required field is empty the score stays at 0%; the breakdown names those fields and shows what the score would be without them. The same goes for a built-in attribute — Description, Lifecycle or Subtype — that your administrator has made required for the card type (see [Required built-in attributes](../admin/metamodel.md#required-built-in-attributes)), and for a stakeholder role the card type requires while nobody holds it on the card, named for example *Stakeholder: Business Application Owner* (see [Required stakeholder roles](../admin/metamodel.md#required-stakeholder-roles)). Close the panel with the **Close** button in its header; your browser remembers whether it is open, so it is still there on the next card. On a window narrower than 900 px it opens as a drawer instead, which closes when you follow one of its links.

![Data completeness breakdown panel](../assets/img/en/63_card_data_quality_breakdown.png)

When an administrator turns on [TurboRPG](../admin/settings.md#turborpg-gamified-data-completeness) mode (gamified data completeness), every save that raises the score is celebrated like gaining health in a game: a glowing **+X%** leaves the section you just saved, flies to the score and hits it — the ring flashes and glows, its fill grows to the new score and the figure counts up. Once you scroll past the header, a slim score bar pinned under the top bar keeps the score in view and the gain lands on it instead. Click the bar's score — the chip with the chevron — to open the same breakdown as the ring. Reaching the green band (80%) and reaching 100% are milestones with a short burst of confetti. Clearing or removing data plays the toned-down reverse: a red **−X%** flies off the score back to the section, and the bar drains and counts down, with no flash or confetti. With reduced motion turned on in your operating system nothing flies; you see a static **+X%** or **−X%** instead.

- **Actions menu** — Archive, delete, and approval actions. Also includes a one-click **Observe this card** toggle (when the card type defines an Observer role) so any user with view access can follow the card without going through the Stakeholders tab.

### Custom Logo

Cards of a type that allows it can carry their own **logo** instead of the
generic type icon — so an Application for SAP, Kafka or Jira shows that
product's own mark. Recognisable logos make an inventory much faster to scan,
especially for people who are reading it rather than maintaining it.

Hover the icon at the top-left of the card and click it to **upload**,
**replace** or **remove** the image. The type icon does not disappear: it moves
to a small badge on the corner of the logo, so you can still tell at a glance
what kind of card you are looking at.

- **Accepted formats** — PNG, JPEG, WebP or GIF, up to 1 MB. SVG is not
  accepted, because it can carry scripts.
- **Where it shows** — the card header, the optional **Logo** column in the
  [Inventory](inventory.md), and any published web portal built on that card
  type.
- **When there is no logo** — the card falls back to its type icon, exactly as
  before.

Logos are available on card types where an administrator has switched them on;
out of the box that is Application and IT Component. See
[Meta Model](../admin/metamodel.md).

Click the logo and choose **Choose a brand icon…** to pick from a built-in
pack of several thousand brand marks — search for the product by name and
select it; no image file is needed. **Upload** takes your own file instead.
An AI assistant connected over [MCP](../admin/mcp.md) can set logos the same
way in bulk, and where a product is not in the pack it will fetch the mark
itself and upload it.

The same menu is available from the **Logo** column in the
[Inventory](inventory.md) — hover a logo cell and click — so marks can be put
on a freshly imported landscape without opening every card. It is one card at a
time on purpose: a logo is not offered to fill-down or Mass Edit.

### Approval Workflow

Cards can go through an approval cycle:

| Status | Meaning |
|--------|---------|
| **Draft** | Default state, not yet reviewed |
| **Approved** | Reviewed and accepted by a responsible party |
| **Broken** | Was approved, but has been edited since — needs re-review |
| **Rejected** | Reviewed and rejected, needs corrections |

When an approved card is edited, its status automatically changes to **Broken** to indicate it needs re-review. Archiving a card's parent has the same effect on any approved children it moves in the hierarchy. Everyone with a stakeholder role on the card is notified — except whoever made the change — and the flip is recorded on the card's **History** tab. One action that breaks several cards, such as a mass edit, sends each person a single summary rather than one notification per card.

#### What can block approval

A card can only be approved once it is complete enough for its card type:

- **Mandatory relations** and **mandatory tag groups** must always be in place. A planned relation meets a mandatory relation; an ended one does only on a card that has itself reached its End of Life (see [When a relation applies](#when-a-relation-applies)).
- Where your administrator has switched them on for the card type (see [Approval requirements](../admin/metamodel.md#approval-requirements)), every **required field** must be filled, and the **data completeness score** must reach a minimum percentage. A built-in attribute the card type makes required — Description, Lifecycle or Subtype (see [Required built-in attributes](../admin/metamodel.md#required-built-in-attributes)) — counts as a required field, and every stakeholder role the card type requires must be held by someone (see [Required stakeholder roles](../admin/metamodel.md#required-stakeholder-roles)).

When something is missing, the **Approve** action in the approval status menu is disabled and the menu lists what is missing: a relation, a tag group, a required field or built-in attribute, a required stakeholder role, or how far the score is below the minimum. Each entry takes you to where it is filled — the field in edit mode, the Description or Lifecycle section, the **Stakeholders** tab, the **Add relation** dialog, the tag editor, or the data completeness breakdown. A missing subtype is chosen from the subtype chip in the card's header. Once everything is in place, **Approve** is available again. **Reject** and **Reset to Draft** are never blocked.

When the card type has a minimum score and the card is below it, the [data completeness breakdown](#card-header) shows one extra line saying what the approval needs and how many points are still missing (for example *Approval needs 70% (12 points to go)*).

These requirements are checked only at the moment of approving. An approved card stays approved if its score later drops or its administrator tightens the requirements. Editing an approved card still changes it to **Broken**, as described above, and it must then meet the requirements to be approved again.

## Overview Tab (Main)

The card opens on **Overview**. Under the title it shows the description and up to six **key fields**: the filled fields that matter most for the card type, required fields first. They come from the sections that start folded; a section that starts open shows its own fields just below. A field that is hidden for the subtype, or that you may not see, is left out.

- By default the description, the first field section, End of Life and Relations are open. The others are folded, and Lifecycle and Hierarchy say the essential in their header. A type set up under [Card Layout](../admin/metamodel.md) keeps its own order and its own open or folded sections.
- A section without fields for this card is a single line that says so.
- Each section has its own pencil. It opens the section and puts the cursor in the first field. **Save** and **Cancel** stay in view while you scroll.
- When the tabs do not fit the width, **All tabs** at the end of the row lists every tab with its count.

The detail tab is organized into **sections** that can be reordered and configured by an administrator per card type (see [Card Layout Editor](../admin/metamodel.md#card-layout-editor)).

An open card keeps itself up to date: when another user, an integration or an automation changes it, the page shows the new values within a moment, with no refresh. This covers the card's own fields (dates derived from its relations included) and its **Relations**, **Hierarchy** and **Lineage** sections. A section you are editing is left alone until you save or cancel, and then catches up. The tabs — History, Stakeholders, Comments and the others — show what was there when you opened them; switch back to the tab or refresh the page to see later changes. When such a change alters what you are looking at, a short message at the bottom of the page says what changed and, when it can tell, who changed it — for example *Jane Doe updated Lifecycle and Cost & Ownership*, *Lifecycle was updated*, or *This card's relations were updated* — and its **Show** button opens the changed section and scrolls to it. When the page caught up on several changes at once (after you finished editing a section, came back to the browser tab or reconnected), it names no one. Your own changes never raise it.

### Description Section

- **Description** — Rich text description of the component. Supports the AI suggestion feature for automatic generation
- **Additional description fields** — An administrator can file any of a card type's own fields under Description, so this section may carry extra fields beyond the description itself
- **Links** — A web address (`http://` or `https://`) typed into the description, any text field, a comment or a to-do becomes a link that opens in a new tab

### Lifecycle Section

The lifecycle model tracks a component through five phases:

| Phase | Description |
|-------|-------------|
| **Plan** | Under consideration, not yet started |
| **Phase In** | Being implemented or deployed |
| **Active** | Currently operational |
| **Phase Out** | Being decommissioned |
| **End of Life** | No longer in use or supported |

Each phase has a **date picker** so you can record when the component entered or will enter that phase. A visual timeline bar shows the component's position in its lifecycle.

A phase with no date that the card has already passed — for example **Phase In** on a card that went straight from **Plan** to **Active** — is drawn with a dashed outline and marked **Skipped**, so it does not read as reached.

If a phase is dated after a phase that should follow it — for example **Phase Out** after **End of Life** — a warning icon appears next to that date, and the same warning shows under the field while editing. It is only a hint: the dates can still be saved as entered.

An info icon beside each phase on the timeline explains what the phase means — hover over it to read the definition. It shows a default explanation unless your administrator changed it to describe how your organisation uses the phase, or removed it. The timeline, with its icons, stays on screen while you edit the dates. The texts are set under **Admin → Metamodel → Lifecycle phases** (see [Lifecycle phases](../admin/metamodel.md#lifecycle-phases)).

**Dates set automatically** — An installed extension can keep some of a card's lifecycle dates up to date by itself, for example from the dates of the card's relations. Such a phase carries an **Automatic** chip on the timeline; hover over it to see which extension sets it. While you edit the section, that phase's date field is greyed out and only the other phases can be changed. Their date pickers are kept in order with the automatic dates (a hint under the field says so), and when you save, Turbo EA may move a date you typed so it stays in order with an automatic one. When every phase is set automatically the section has no edit button. The same dates cannot be changed from a spreadsheet import, the REST API or an AI assistant either: an import leaves them as they are and says how many it skipped, and the others are refused with a message naming the extension. The lock lasts only while the extension is enabled and licensed — see [Lifecycle dates set by an extension](../admin/extensions.md#lifecycle-dates-set-by-an-extension).

**Relation lifecycles** — When some of the card's relations have their own dates (see [When a relation applies](#when-a-relation-applies)), the Lifecycle section ends with a **Relation lifecycles** block. It puts them on one time axis with the card itself: the top row, **This card**, draws the card's own phases, and below it each relation is a slim phase bar of its own, grouped under its verb as read from this card (for example *is used by*). A dashed **Today** line runs across every row, so you can see at a glance which relations are planned, which are in effect and which ended — and whether the card's relations line up with its own phases. The header counts the relations in effect, planned and ended. Each row names the other card (click it to open that card) with the same chip the Relations section shows, and a warning icon when the relation is still in effect after this card's own **End of Life**. Where you may manage relations and the relation type tracks lifecycle, the clock beside a row edits its dates; a change made here or in the Relations section shows in both straight away. Ended relations are tucked behind **Show ended**, and a long list shows its first eight rows with **Show all**. A card with no dated relations shows no such block. The block appears in the card's side panel as well.

![Relation lifecycles in a card's Lifecycle section](../assets/img/en/106_card_relation_lifecycles.png)

### Custom Attribute Sections

Depending on the card type, you will see additional sections with **custom fields** configured in the metamodel. Field types include:

- **Text** — Free text input
- **Multi-line Text** — Free text input that preserves line breaks, rendered as an auto-growing text area
- **Number** — Numeric value
- **Cost** — Numeric value displayed with the platform's configured currency. Cost fields are shown to users whose role holds the `costs.view` permission (listed under **Costs** in the role editor), and to a card's stakeholders when their [stakeholder role](../admin/metamodel.md) allows it. Everyone else sees *Restricted* in their place and cannot change the value. Observing a card does not show its costs
- **Boolean** — Chosen from a Yes / No list, with **None** to clear it; shown as a green *Yes* or blue *No* pill, — when unset
- **Date** — Date picker
- **URL** — Clickable link (validated for http/https/mailto)
- **Single select** — Dropdown with predefined options
- **Multiple select** — Multi-selection with chip display

Where your administrator has written **help text** for a field, an info icon appears beside its label: hover over it (or tab to it with the keyboard) to read what the field means. While you edit the section, the same icon sits beside the field. In the Inventory, hovering the field's column header shows it too.

Fields marked as **calculated** show a badge and cannot be edited manually — their values are computed by [admin-defined formulas](../admin/calculations.md).

On a wide screen the fields of a section are laid out in two columns. While you read a card, a section shows the fields that are filled in and the required ones, filled in or not. An explicit **No** and a **0** count as filled in. Empty optional fields are folded away: **Show optional fields** under the section says how many there are and shows them in their usual place, and **Hide optional fields** folds them again. The choice is not saved. A cost you may not see keeps its lock and is never counted among them. Editing always offers every field.

A section with nothing filled in and nothing required is one line that says nothing is recorded there yet. If you may edit the card, the line also gives examples of what you can add and offers **Fill in**. Number and cost fields show the value with thousands separators under the field while you type. Fields the platform keeps for itself, such as **Hierarchy Level**, are not shown.

**Edit all fields** above the sections opens every field section for editing at once. Change what you need across the sections, then **Save all** saves them together; **Cancel** drops every change. Saving a single section changes only that section's fields, so two sections edited side by side do not overwrite each other.

The fields are grouped by subject, such as *Core Information*, *Portfolio Assessment*, *Cost* or *Classification & Handling*. The first section is open and the others are one click away. The header of a closed section says when nothing is recorded yet, and when something required is missing. The most important filled-in values stand at the top of the page, whatever section they belong to.

### Reference models

The **Reference models** section, above the relations, names the elements of the published [reference model](reference-models.md) the card is mapped to, with their codes. Its header names the first one, so you can read it without opening the section. A name leads to that element in the model.

On a card type with a reference code field, the mappings stand below that field, in the same section. The name of the element is shown beside the code, and you can search for it by code or by name when you edit the field.

With the permission to map cards to reference models you can **Map to a reference element**, or change or remove a mapping. These are the same mappings as on the page of the model.

Before a model is published for the card type, the card says so, and says who can publish one. A reference code is then saved as you type it.

### Hierarchy Section

For card types that support hierarchy (e.g., Organization, Business Capability, Application):

- **Parent** — The card's parent in the hierarchy (click to navigate)
- **Children** — List of child cards (click any to navigate)
- **Open in new tab** — The parent, children and breadcrumb are links: middle-click or Ctrl/Cmd-click one (or right-click → *Open in new tab*) to open that card in a new browser tab while this one stays put
- **Group by subtype** — When a card has many children of different subtypes (for example business units, regions and teams under one company), they are automatically grouped into collapsible subtype sections, each with a count, with a trailing **No subtype** section for unclassified children. Use the group/list toggle next to the **Children** count to switch between the grouped and flat views.
- **Hierarchy breadcrumb** — Shows the full path from root to current card
- **Link type** — When an administrator has configured link types for this card type, each parent-child link can be labelled — for example one subsidiary that is *commercial* and another that is *sales*. The label sits on the child, so the parent's card shows a label beside every child and the child's card shows its own beside its parent. Removing or moving a card to the top level clears its label, and the change is recorded on the **History** tab.

### Relations Section

When a card has several groups of relations, a row above the lists names the eight largest with their counts, and **Show all** adds the rest. Click one to go to it. **Open dependency map** opens the Dependencies section further down the page.

Shows all connections to other cards, grouped by relation type. The section is open by default and sits near the top of the card. Only relation types with at least one link are listed, along with any the card type requires; one **Add Relation** button at the top of the section lists every relation type, named by its card type and verb. A cardinality chip appears only when a relation is limited to one card (for example *1:n*); hover it for what that means. Where the administrator described a relation type, an info icon beside its name explains it — useful when two groups link the same kinds of card, such as an interface an application provides and one it consumes. For each relation:

- **Related card name** — Click to navigate to the related card. Middle-click or Ctrl/Cmd-click it (or right-click → *Open in new tab*) to open it in a new browser tab instead — the same works in the **+N in sub-items** list, the Lineage lists and a stakeholder's hover card
- **Relation type** — The nature of the connection (e.g., "uses", "runs on", "depends on")
- **Add relation** — Click **+** on a group, or pick the relation from **Add Relation**, to open the add dialog for it. It lists matching cards as you type (best matches first, more load as you scroll) and hides the ones already linked, with a caption showing how many. Clicking a card links it straight away and it appears as a chip at the top — click a chip's **×** to undo that one. The dialog stays open so you can add as many as you like, and on a phone it opens full-screen. When the linked type is hierarchical — Business Capability, Organization and the like — the dialog shows it as an indented tree instead of an alphabetical list, so you can pick a sub-capability by its branch. Searching keeps a match's parents visible for context, and cards you can't pick (already linked, just added, or this card itself) stay in place greyed out so the levels around them still read correctly. When you create a card from the dialog, it also shows the fields that type requires. You can leave them empty: the card is then saved as an incomplete draft, the dialog names what is missing, and the card cannot be approved until it is filled in.
- **Ordering** — Related cards are listed alphabetically by name
- **Remove relation** — Click the delete icon to remove a relation. A message at the bottom of the screen confirms it, with **Undo** to put the link back
- **Group by subtype** — When a relation section has many related cards, they are automatically grouped into collapsible subtype buckets (each with a count), with a trailing **No subtype** bucket for unclassified cards. Use the group/list toggle in the section header to switch between the grouped and flat views.
- **Cards linked to sub-items** — When a card has sub-items, each relation group shows a **+N in sub-items** chip counting the cards linked further down the hierarchy — for example, the applications attached to a capability's sub-capabilities. Click it to open a read-only list where each row names the sub-item holding the link (a card reached through several sub-items appears once, with each one listed). The count only includes cards that are not already listed in the group above it. To change a link, open the sub-item that owns it. The list is grouped into collapsible subtype sections, so the subtype is named once per section instead of on every row. Within a section, cards whose lifecycle phase needs attention come first (end of life, then phasing out), and each card's phase is shown as a coloured dot next to its name — hover it for the phase name.

#### Relationships by purpose

Where the administrator has given relation types a purpose, as in the GovOrg metamodel, the section works differently:

- Links are listed under headings such as *Ownership and responsibility* or *Technology and hosting*. A purpose without links is not shown.
- **Add Relation** asks for the card first, then lists only the relationships possible between the two cards, each with its meaning. One that already exists is greyed out.
- **By Relationship Type** starts from the relationship instead, to link several cards at once.
- A project shows everything it changes in one **Architecture changes** table: the changed element, the action, the architecture state, the evidence and the delivery status. Click the pencil to edit a row. A change recorded here does not alter the other card.

#### When a relation applies

A relation can carry its own **lifecycle** — the same five phases a card has (Plan, Phase In, Active, Phase Out, End of Life). It is for facts that hold only for a period: one global application used by several organisations, each from a different date, or an organisation that stops using an application next year while others carry on. A relation without dates is simply in effect, as every relation was before.

- **Setting the dates** — when an administrator has switched on **Track lifecycle** for the relation type (see [Relation Types](../admin/metamodel.md#relation-types)), each relation row carries a **clock** icon next to its remove button, for anyone allowed to manage relations. The icon is greyed out with a dashed outline while the relation has no dates. Click it to open one date field per phase; save to apply, or use **Clear dates** to make the relation always in effect again. You can also date relations as you add them (the **Relation dates** block of the add dialog), and from the inventory's relation cell popover, which carries the same clock on each relation. The fields warn — without blocking the save — when a phase is dated after one that should follow it, exactly as the card lifecycle does.
- **Planned** — a relation whose **Active** date is still ahead (or that has a Plan or Phase In date but no Active date yet) has not started. Its row stays in the list with a chip such as *Planned · from 1 Mar 2027*.
- **Until** — a relation in effect whose **End of Life** date is still ahead shows *Until …* with that date.
- **Ended** — once the **End of Life** date arrives, the relation has ended. Ended relations stay recorded but are tucked away: each group offers **Show ended (N)** to list them, with an *Ended …* chip.

Reports, the orphaned flag, dashboards, calculated fields and the count beside the section title count only relations **in effect today**. A mandatory relation is the exception: it is met by a relation that is in effect **or planned**, so a planned relation does not block approval and counts toward the data-completeness score for that mandatory relation. On a card that has itself reached its End of Life, an ended relation meets the mandatory relation too: its history is the complete record. On a card still in use, a mandatory relation whose relations have all ended is flagged as missing — the group says so. Nothing is recalculated by hand: when a relation's start or end date arrives, the cards at both ends are refreshed overnight, and so is a card whose own End of Life date arrives.

Dates on a relation are shown wherever they come from — a LeanIX import, a workspace transfer, the API, an AI assistant or an extension — even when the relation type does not offer the clock. A pair of cards has one relation per relation type, so a relation has a single period: an organisation that stops using an application and adopts it again later cannot be shown as two periods on the same relation. Changes to a relation's dates appear in the **History** tab of both cards, under the relation they belong to. To see a card's dated relations on a time axis, open its **Lifecycle** section (see [Lifecycle Section](#lifecycle-section)), or the [Lifecycle Report](reports.md#lifecycle-report), which lists each card's dated relations beneath it.

![Relation groups showing the sub-items roll-up chip](../assets/img/en/59_card_subitem_chip.png)

![Cards linked through sub-items, grouped by subtype](../assets/img/en/60_card_subitem_relations.png)

### Dependencies Section

A [Layered Dependency View](reports.md) of the card and everything one hop away, grouped into the four architecture layers. Shift-click a card to re-centre on it and walk the landscape without leaving the page.

Cards of card types an administrator has hidden in the metamodel are not drawn. When the card the view is centred on is related to any you may read, a line above the view says how many, so they never disappear without notice.

The **open in new tab** icon in the view's toolbar opens the full [Dependencies report](reports.md) in a new tab, centred on whatever the view is centred on at that moment — so a card you navigated to, not necessarily the one you started from. Use it when you need what the report adds around the same picture: time travel, the transition marks, the table view, and saving the view as a report.

### Tags Section

Apply tags from the configured [tag groups](../admin/tags.md). Depending on the group mode, you can select one tag (single select) or multiple tags (multi select).

### Resources Tab

The **Resources** tab consolidates all supporting materials for a card:

- **File Attachments** — Upload and manage files (documents, spreadsheets, presentations, OpenDocument and legacy Office files, images, archives, Outlook and e-mail messages, CSV, Markdown, JSON and XML — up to 20 MB). When uploading, select a **document category** from: Architecture, Security, Compliance, Operations, Meeting Notes, Design, or Other. The category appears as a chip next to each file. Use the replace icon next to a file to upload a new version in its place — the entry is then dated and attributed as a fresh upload, and the previous version remains only in the card's History tab — and the pencil icon to rename it or change its category; the extension must stay the same.
- **Document Links** — URL-based document references. When adding a link, select a **link type** from: Documentation, Security, Compliance, Architecture, Operations, Support, or Other. The link type appears as a chip next to each link, and the icon changes based on the selected type. Use the pencil icon next to a link to change its name, URL or link type; the URL must start with `http://`, `https://` or `mailto:`, and every change is recorded in the card's History tab.
- **Diagrams** — Link existing [diagrams](diagrams.md) to this card. Linked diagrams appear as thumbnail previews that you can click to open in the diagram editor. Use the **Link Diagram** button to search for and attach an existing diagram, or click the unlink icon to remove the association.

#### Previewing files {: #file-preview }

Click a file's name, or the eye icon next to it, to look at the file without downloading it. The preview opens in a dialog with a **Download** button:

- **Pictures** — PNG, JPEG, GIF, WebP and SVG.
- **PDF** — every page in one scrolling view, with zoom in, zoom out and **Fit to width**. Password-protected PDFs cannot be previewed.
- **Text** — TXT, Markdown, JSON and XML, shown as written (Markdown is not rendered; JSON is re-indented). Only the first megabyte of a long file is shown.
- **Spreadsheets** — CSV, XLSX, XLS and ODS as a read-only grid, one tab per sheet, limited to the first 1,000 rows and 100 columns of each sheet.

Every other format — Word, PowerPoint, OpenDocument text, archives, e-mail messages — has no eye icon, and clicking its name downloads it. A preview needs the same permission as a download, and the file never leaves Turbo EA: it is drawn in your browser.

### EOL Section

Shown on Applications and IT Components by default, and on any other card type whose administrator [turned it on](../admin/eol.md#end-of-life-on-other-card-types). If the card is linked to an [endoflife.date](https://endoflife.date/) product (via [EOL Administration](../admin/eol.md)):

- **Product name and version** — a custom product is named by its title and marked **Custom**
- **Support status** — Color-coded, by the same rule as the EOL report: Supported, Approaching EOL (within six months of the EOL date, or once active support has ended), End of Life
- **Key dates** — Release date, active support end, EOL date, the latest version and its release date
- **Release notes** — the product's page on endoflife.date, or the **Vendor page** of a custom product

**Link**, **Change** and **Unlink** appear only if you may edit the card. Users with the **Manage EOL** permission can define a [custom EOL product](../admin/eol.md#custom-eol-products) right from this section, through the **Define it as a custom product…** link under the product search: the form opens with the card's name (or what you typed) as the product name, and the card is linked to the new product on save. They also get a shortcut to **Manage custom products** in Settings, and can add a missing release cycle from the cycle list. Everyone else sees a hint to ask an EOL manager when endoflife.date has no match. Custom products behave like endoflife.date products everywhere else.

## Tab counts

The **Comments**, **Todos**, **Stakeholders**, **ADRs**, **Risks** and **Compliance** tabs show how many items they hold, for example *Comments (3)*. A tab with none shows its name alone.

## Comments Tab

![Card Comments Section](../assets/img/en/05_card_comments.png)

- **Add comments** — Leave notes, questions, or decisions about the component
- **Timestamps** — See when each comment was posted and by whom. A comment an AI assistant posted through the MCP server carries an **MCP** chip beside the author
- **Links** — A web address in a comment is clickable and opens in a new tab
- **Delete comments** — A comment can be deleted by its author and by anyone allowed to manage comments, whether through their role or through a stakeholder role that grants it on the card. The **Delete** button sits at the right of the comment and asks you to confirm before anything is removed. Deleting a comment also deletes the replies under it, whoever wrote them, and the confirmation says how many there are. Deleting is permanent: the comment, its replies and the in-app notifications that quoted them are gone (e-mails already sent cannot be recalled), and the card's **History** records only that a comment was deleted, not what it said

## Todos Tab

![Todos Associated with a Card](../assets/img/en/06_card_todos.png)

- **Create todos** — Add tasks linked to this specific card
- **Assign** — Set a responsible person for each task
- **Due date** — Set deadlines
- **Status** — Toggle between Open and Done
- **Recurring** — Switch on **Repeats** to make a todo repeat on a schedule (every N days, weeks, months, or years); completing it automatically creates the next occurrence

## Stakeholders Tab

![Card Stakeholders](../assets/img/en/07_card_stakeholders.png)

Stakeholders are people with a specific **role** on this card. The available roles depend on the card type (configured in the [metamodel](../admin/metamodel.md)). Common roles include:

- **Application Owner** — Responsible for business decisions
- **Technical Owner** — Responsible for technical decisions
- **Custom roles** — Additional roles as defined by your administrator

Stakeholder assignments affect **permissions**: a user's effective permissions on a card are the combination of their app-level role and any stakeholder roles they hold on that card.

Where a role has a **colour** set in the metamodel, its group is marked with it, so you can pick out an owner from an observer at a glance.

Roles appear in the order your administrator set for the card type. Roles that don't make anyone an owner of the card, such as **Observer**, come last under **Following this card**: the people listed there follow the card and are kept informed, but they don't count as its owners or toward its data completeness.

A role the card type requires is marked with a red asterisk, like a required field. While nobody holds it, a **Required** chip stands beside *No … assigned*: the card's warning banner names the role, its data completeness score stays at 0%, and it may not be approvable until someone is assigned (see [Required stakeholder roles](../admin/metamodel.md#required-stakeholder-roles)).

Where a role has a **description**, an info icon appears beside its name: hover over it to read what the role means. The description also shows under the role's name in the role picker when you add a stakeholder.

### Searching and inviting

Pick a stakeholder via the **searchable autocomplete** — start typing and the dropdown filters on both name and email (email appears as the secondary line so two users with the same name can be told apart at a glance).

If the email you type doesn't match an existing user, an **"Invite «email» as a new user"** option appears at the end of the dropdown. Selecting it expands an inline mini-form right inside the picker — optionally edit the display name, and submit. The new user receives the **default role** set in [Users & Roles](../admin/users.md#roles). The new user is invited via the standard invitation email **and** assigned the chosen stakeholder role on the card in a single action, so you never have to leave the card to onboard a contributor.

The invite path requires the **`users.invite`** permission, a delegated form of `admin.users` that admins can grant to trusted members. A privilege-escalation guard prevents non-admins from inviting users into any other role: without `admin.users`, an invited user can only receive the default role, Member or Viewer.

## History Tab

![Card Change History](../assets/img/en/08_card_history.png)

Shows the **complete audit trail** of changes made to the card: **who** made the change, **when** it was made, and **what** was modified (previous value vs. new value). This enables full traceability of all modifications over time.

A change that did not come from the web interface carries a chip beside the person's name: **MCP** when an AI assistant made it through the [MCP server](../admin/mcp.md) on that person's behalf, **API**, **Extension** or **System** otherwise.

A change an extension made when someone used it — pressing a button on an extension page, for example — can be recorded under that person's name, with the **Extension** chip beside it. Changes an extension makes on its own, such as a scheduled sync, show **System** as the author.

Everything that moves the card's **Modified** date appears here — an edit by hand, a spreadsheet import, a platform migration or ServiceNow sync, a tag change, a bulk edit, or a hierarchy move that pulled this card along. System housekeeping changes neither: recalculating data-completeness scores, re-running calculated fields, and backfilling hierarchy levels or card IDs leave both the history and the **Modified** date alone.

## ADRs Tab

Every card carries an **ADRs** tab listing the [Architecture Decision Records](delivery.md) linked to it — the current revision of each decision, plus any revision being drafted — showing each decision's reference, title, standing (or its status while it is not signed yet), all of its linked cards, and when it was last modified. Click a row to open the decision; earlier revisions are reached from it.

If you are allowed to manage ADR links, the tab also offers **Link ADR** to attach an existing decision and **Create ADR** to start a new one that is pre-linked to this card, plus an unlink action on every row. On cards with no linked decisions the tab is hidden unless you hold that permission, so read-only users never see an empty tab.

Below the list, **Mentioned in** lists the decisions and Statements of Architecture Work whose text mentions this card, and those whose discussion mentions it (marked *in the discussion*), with each document's reference or revision and its standing or status. A mention does not link the card to the decision; it only shows here. The list shows only the documents you can open and is left out when there are none. See [Mentions](grc.md#decision-mentions).

## Risks Tab (GRC enabled, when present)

When the [GRC module](grc.md) is enabled **and** the card has at least one linked risk, a **Risks** tab appears listing every risk linked to the card with a one-click path back to the [Risk Register](risks.md). The tab is auto-hidden when no risk is linked, so cards with no GRC activity don't carry an empty tab.

## Compliance Tab (GRC enabled, when present)

When the [GRC module](grc.md) is enabled **and** the card has at least one linked compliance finding, a **Compliance** tab appears listing every finding currently linked to the card. The same Acknowledge / Accept / **Create risk** / **Open risk** actions as the [GRC Compliance grid](compliance.md) are available so the card owner can triage their own findings without leaving the card. Auto-hidden when no finding is linked.

## Process Flow Tab (Business Process cards only)

For **Business Process** cards, an additional **Process Flow** tab appears with an embedded BPMN diagram viewer/editor. See [BPM](bpm.md) for details on process flow management.

## PPM Tab (Initiative cards only)

When the [PPM module](ppm.md) is enabled, **Initiative** cards display an additional **PPM** tab as the last tab. Clicking this tab navigates to the PPM Initiative Detail View where you can manage status reports, budgets, risks, tasks, and Gantt timelines.

## Archiving

Cards can be **archived** (soft-deleted) via the actions menu. Archived cards:

- Are hidden from the default inventory view (visible only with the "Show archived" filter)
- Are automatically **permanently deleted after 30 days**
- Can be restored before the 30-day window expires
