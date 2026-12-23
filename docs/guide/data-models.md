# Data Model Designer

The **Data Model Designer** describes your data at three levels. A conceptual model records business concepts and their meaning. Logical and physical models describe entities, columns, keys and foreign keys. Each model can link its entities to existing inventory cards.

Open it from **Architecture → Modelling → Data Models**.

## The list of models

The page shows every model you may open as a card, with its kind, status (**Draft** or **Published**), when it was last updated, its working-draft edit count and the start of its description. A **Restricted** badge marks a model that is not open to everyone, and **View only** a model shared with you to read only (see [Sharing a model](#sharing-a-model)). **Observed** marks a physical model created from a metadata catalog: it shows what the database reported, not an approved design (see [Creating a physical model from a catalog](#creating-a-physical-model-from-a-catalog)).

The number beside the title counts the models. Type in **Search models** to narrow the list by name or description, pick a **Kind** to show only conceptual, logical or physical models, and use **Sort by** to order them by name or by most recent update. When nothing matches, **Clear search and filter** brings the whole list back.

Click a card to open the model. Its **⋮** menu offers **Open in a new tab**, **Share…** (on a model you own, or as an administrator) and **Export as JSON**.

To create a model, click **New data model** and give it a name and a kind:

| Kind | Use it for |
|---|---|
| **Conceptual** | The main things the business talks about and how they relate, without columns or keys |
| **Logical** | Entities with typed columns, keys and foreign keys, independent of any database product |
| **Physical** | The design as a particular database will hold it |

A logical model must give every entity a primary key before it can be published.

## Level 1: conceptual modelling

![Conceptual HR model with business context](../assets/img/en/conceptual-data-model.jpg)

Give the model a description and choose **As-Is**, **To-Be**, **Transition**, or **Not stated**. A business scope is optional: the picker offers only visible domain cards configured for this metamodel. Under NORA, domain cards are hidden; organise concepts in model-local **groups** instead.

**Add from inventory** previews concepts, context cards and eligible relationships. Review the rows before applying them. A new concept can also remain a local draft; linking it to an existing card never creates an inventory card. The designer never creates or edits inventory relationships.

Draw relationships using business wording, with an optional reverse label and definition. Cardinality is optional and available only between concepts: an unspecified value remains **Not stated**. Context cards provide business context without becoming entities. Hide context or filter by card type without changing the saved model.

Select a concept, context card, relationship or group to inspect it. Concept definitions and group membership are editable; inventory metadata, including classification and personal-data indicators, is read-only. Older attributes and keys remain in **Legacy structure — read-only**. Cross-model links list the logical entities that explicitly refine a concept; links may pin a published target revision and appear only when you may view both models.

Groups have their own names, definitions, order and layout. Moving a group moves its concepts; deleting it leaves the concepts intact. A group can explicitly reference a visible domain card. Groups never match inventory cards by name. **Auto-layout** arranges groups and context while preserving the saved model's meaning.

**Compare with inventory** reports matched, changed, missing, manual and new relationships. Changes are never accepted silently: explicitly accept a difference or detach an inventory relationship to retain a manual one. Published revisions retain their saved topology, direction and labels.

Open a revision number above the conceptual canvas to view its immutable snapshot. The banner identifies its publisher and publication date. Inventory drift appears separately as **Inventory now** or **Card archived or removed**, without replacing the captured labels. Return to the working model to edit.

Administrators with `admin.metamodel` open **Conceptual modelling roles** from the models list or conceptual workspace. Assign each visible card type to a single concept, domain or context role and explicitly select eligible discovery relation types. Several relation types may connect the same ordered type pair. No additional relation type is enabled automatically.

The inspector becomes an overlay on compact screens. Keyboard users can reach labelled toolbar buttons and form controls with **Tab**; **Esc** closes dialogs and the compact inspector. Arabic mirrors the workspace and preserves the direction of each saved relationship.

## The logical and physical designer

The designer has three parts: the **entity list** on the left, the **canvas** in the middle and the **side panel** on the right.

The toolbar, from left to right:

- the back arrow to the list of models, the model's name, its revision and the view it shows;
- **Undo** and **Redo**;
- **Zoom in**, **Zoom out**, **Fit to screen** and **Auto-arrange**;
- **Validate**, to list the model's problems;
- the button that hides or shows the side panel;
- **Share…** (to its owner and administrators: a lock when the model is restricted);
- **Publish** (when your role may publish).

Every change is saved as you make it. There is no Save button.

### Adding entities

Two ways:

- **Add entity** on the palette at the canvas's left edge: click it to place a new entity near what you are looking at, or drag it onto the canvas to place it where you drop it.
- **Import from inventory**, beside it. Pick one or more Data Object cards. Each becomes an entity named after the card, and the **Data Attribute** cards related to it become its columns. You can rename each entity, choose each column's type, leave a card out, and have an identifier column added as the primary key, all before anything is created. Each imported entity stays linked to its card.

An empty model offers both on the canvas itself.

New entities never land on top of each other. **Auto-arrange** lays out every entity on the view so none overlaps, parents to the left of their children and unrelated entities in a grid below.

### Editing an entity

Select an entity on the canvas or in the entity list to open it in the side panel. There you:

- rename it and write its **definition**;
- add, rename and reorder its **attributes** (columns), and set each one's **type** and whether it may be empty (**Null**);
- choose which attributes form the **primary key**;
- add **alternate keys** — each a named, ordered set of attributes;
- see and edit its **relationships**;
- link it to inventory cards (**Traces to EA cards**);
- delete it, with its keys and relationships (**Undo** restores them).

The attribute types are identifier, text, integer, decimal, boolean, date, timestamp, uuid, binary and money.

On the canvas, a key icon marks primary-key columns and a link icon foreign-key columns. **Hide attributes** on an entity collapses it to its header.

### Relationships

To relate two entities, point at the entity that holds the foreign key, drag from one of its dots and drop on the other entity. While you drag, every entity you can drop on is outlined. You can also use **Add relationship** in the side panel.

The relationship dialog asks for:

- the **relationship name**;
- the **referencing entity** (it holds the foreign key) and the **referenced entity**;
- the **referenced key**: the referenced entity's primary key or one of its alternate keys;
- how its columns map onto the key, in order. A column that does not exist yet is created for you;
- the cardinality at both ends: *zero or one*, *exactly one*, *zero or more* or *one or more*;
- whether it is **identifying** (the foreign key is part of the child's primary key).

The dialog reads the result back in a sentence, for example *Each Order refers to exactly one Customer; each Customer has zero or more Order*. The canvas draws it with Crow's Foot ends.

Double-click a relationship's line, or pick it in the side panel's list, to edit it. Select it and press **Delete** to remove it.

A key that a relationship uses cannot be deleted, and its members keep their order; point those relationships at another key first.

### Links to inventory cards

An entity can be linked to one or more cards of the inventory, each with a link type:

| Link type | Meaning |
|---|---|
| **realizes** | The entity is how this model represents the card's concept |
| **described by** | The card describes the entity |
| **stored in** | The entity's data is held in the card (an application or a database, for example) |

Linking never changes the card. You only see links to cards you may read.

### Cross-model links

An entity in a logical model can record the concept it **refines** in a conceptual model. A table in a physical model can record the logical entity it **implements**. When there is no logical model, the table can implement a concept directly; you do not need to create a logical model only for the trace. Open the entity's panel and, under **Cross-model links**, choose **Refines a concept…** or **Implements…**. Then pick a model you may view and one of its entities.

A link always points to a more conceptual level, so links never form a circle.

- **Version.** Keep *Working draft* to follow later changes to the target model, or pin the link to one of its published revisions.
- **Suggestions.** Entities that link to the same inventory card as this one are listed first and marked **Suggested**. That is a hint only: a link is created only when you choose one.
- **Removing.** Remove a link with the icon beside it.

Links are recorded on the logical or physical model, which needs edit access. A conceptual model only shows the logical entities and tables linked to its concepts. A published revision is read-only, so its links cannot be added or removed.

### The model's card in the inventory

On a workspace with the GovOrg metamodel, a model can belong to a **Data Model** card. One card has one model, and one model has one card.

- **From the card**, the **Data model** section creates a designer model or links an existing one, and **Open in the designer** opens it.
- **In the designer**, **Link to a card** chooses or creates the card. **Inventory card** opens it.

You need edit rights on both the model and the card. While they are linked, the name and description come from the card and are edited there. The card reads the model type, architecture state and published revision from the designer, so nothing has to be copied. Removing the link keeps the card, the model and all revisions.

The architecture state is shown together with how far you can rely on it:

| Shown as | Meaning |
|---|---|
| **Observed** | Read from a catalog. It shows what the database reported, not an approved design |
| **Not published** | As-Is, To-Be or Transition is declared, but no revision is published |
| **Approved** | The state is declared and a revision is published |

To change the state, select it in the designer. Declaring an observed model as As-Is, To-Be or Transition, or changing the state of a published model, needs the permission to publish data models.

Mapped entities and cross-model links also appear as relationships between cards: *Describes*, *Refines* and *Implements*. They are listed on both cards and drawn in the dependency diagrams and the impact analysis. They are changed only in the designer.

**Trace** lists each recorded chain from concept to logical entity to physical table, with the table's catalog reference. A table linked directly to a concept is a complete chain without a logical entity. It points out a linked entity that no longer exists, a link to an older revision, columns without a data type, and a table linked to the same concept both directly and through a logical entity.

### Views

A model can have several views of the same entities. A view decides only which entities are shown and where; entities, columns, keys and relationships are shared by every view, so a change made in one view is in all of them. Pick the view in the toolbar. **Show in this view** and **Remove from this view** in the entity list add an entity to the current view or take it out of it, without deleting it.

### Keyboard shortcuts

| Keys | Action |
|---|---|
| Ctrl+Z | Undo |
| Ctrl+Y or Ctrl+Shift+Z | Redo |
| Delete | Delete the selected relationship |
| F | Fit the model to the screen |

### Working with others

Several people can edit the same model. When someone else saves a change first, your designer reloads the model, says so, and clears your undo history. Moving entities on the canvas changes only the view's layout and never conflicts with someone's edit of the model.

## Validating and publishing

**Validate** lists the model's findings. A structural problem — a duplicate name, a key with no members, a relationship whose columns do not match its key — is refused when you make the change, so a saved model is always structurally sound. Publishing adds its own checks: in a logical model every entity needs a primary key, and an entity without a definition is pointed out.

In a physical model, columns without a native database type are reported as a warning. The model still describes the data, but it is not an implementable database design until each column's native type is recorded. The warning does not prevent publishing, and no type is inferred from the logical mapping.

**Publish** saves the model as it is now as a numbered, read-only revision (*Published as revision 1*). Editing continues on the draft; each publish adds the next revision, and a published revision never changes.

## Sharing a model

A model has an **owner**: the person who created it. It is either:

- **Open** — everyone whose role can use data models can open it, and edit it if their role allows. This is how every model starts.
- **Restricted** — only its owner, the people it is shared with and administrators can see it. Everyone else does not see it in the list, and a link to it says it does not exist.

To change this, click **Share…** in the designer's toolbar or in the model's **⋮** menu on the list. Only the owner and administrators see it. In the dialog:

1. Choose **Open** or **Restricted**.
2. Under **Add people**, pick the people to share it with. Each starts at **View**; switch them to **Edit** where they should change it.
3. Click **Save**.

A person's role is still the limit: **Edit** lets someone change the model only if their role can edit data models, and someone at **View** opens it read-only, with a note saying so. The list is kept while the model is open, so you can prepare it before restricting.

Only an administrator can give a model a new owner, so a model is never locked away when its owner leaves.

## Creating a physical model from a catalog

When an administrator has connected a metadata catalog ([OpenMetadata](../admin/openmetadata.md)), **Explore catalog** shows the tables of the schemas it may read as a read-only diagram. Nothing is saved while you explore. The workspace has three panels, each of which you can resize by dragging its edge or collapse to a narrow rail:

- **Catalog** (left) lists the catalog's own hierarchy — service, database, schema, then **Tables** and **Views**. Search filters the active schema and says how many tables match out of how many it holds. Tick tables one by one, or use **Select matching** to tick every match (up to the diagram limit), **Add referenced** to tick the tables your selection points to, and **Show selected only** to review your picks. Each table shows its column and foreign-key counts; hover a name to see it whole with its full path. Ticks survive a new search and switching schema, and the footer shows how many are ticked against the diagram limit (for example *3 selected · Limit: 50*). Choose whether to bring in the tables they reference (**Include referenced parents**) and click **Open diagram**. This button is also the diagram's status: after changing the selection it reads **Update diagram**, and **Diagram up to date** when nothing has changed. While the catalog panel is folded away, **Update diagram** appears in the diagram toolbar instead. A diagram icon shows which tables are already in the diagram.
- **Diagram** (centre) has a toolbar for auto layout, zoom, fit, full screen, the minimap, the display mode (**Tables only**, **Keys only** or **All columns** — this changes only what is drawn, never the metadata), foreign-key labels, a **Legend** of every badge and line end, and **Export PNG**. Click a table to highlight it and its related tables; click a line to inspect that foreign key. Tables you move stay where you put them. The minimap appears by itself for diagrams of eight or more tables on a canvas wide enough for it; once you show or hide it, your choice is kept. When a panel opens, closes or is resized, or the window changes size, the diagram is fitted again, unless you have zoomed or panned it yourself (**Fit to screen** brings that back).
- **Inspector** (right) shows a summary of the diagram when nothing is selected. For a table it has tabs for Overview, Columns, Relationships, Lineage, Governance and Metadata quality; for a foreign key it describes both ends, the cardinality the catalog reported and how it was verified. Metadata findings stay reachable from the banner at the top while something is selected.

The diagram keeps most of the window. On a laptop screen (narrower than 1440 pixels) the side panels start narrower, though a width you dragged a panel to is kept wherever it fits. Narrower than 1024 pixels, the inspector floats over the diagram: open it from its rail, or it opens when you click a table or a foreign key, and **Esc** or a click on the empty canvas closes it. Narrower than 768 pixels, the catalog floats the same way. Right-to-left languages mirror the layout.

To keep what you see, click **Save as physical draft**. A preview lists what the new model will hold — tables, columns, keys and foreign keys — and what the catalog did not say. Give the model a name, tick the confirmation and click **Create draft**. The catalog is read again as you save: if it changed since the preview, nothing is saved and the updated preview is shown so you can review it first. The new model opens as a **Physical** draft marked **Observed**, laid out as you arranged the explorer.

The draft keeps exactly what the catalog reported, and marks what it did not:

| On the diagram | Means |
|---|---|
| ● after a type | Not null |
| ○ after a type | Nullable |
| **?** after a type (orange) | The catalog did not report whether the column may be empty |
| **\*** after a type | A database type with no logical equivalent (for example `geography`) |
| **?** at the parent end of a line | The catalog did not say whether the parent is required |
| Dashed table | A referenced table outside your selection: only the columns the foreign keys use are shown |

None of these unknowns is guessed. In the side panel an unknown nullability shows as a half-ticked box; ticking or clearing it records your decision. Publishing lists every unknown still open as advice, without blocking. Columns, keys and foreign keys keep their database names, which are compared exactly (so `Users` and `users` are different tables). The catalog does not report column defaults, check constraints, constraint names or what happens on delete, so the draft has none of them; key names such as `orders_pkey` are generated.

Saving needs `data_models.edit` and `data_models.import` as well as `catalog.view`. Each saved draft is recorded in the [Security & admin log](../admin/audit-log.md).

## Export and import

**Export as JSON** downloads the model with its views and published revisions in a versioned format. Links to cards travel by card type and name, so another instance can link them to its own cards. Importing such a file is done through the [API](../admin/api.md) (`POST /api/v1/data-models/import`) by someone whose role has `data_models.import`. Who a model is shared with does not travel in this export; the person importing it becomes its owner.

A [workspace transfer](../admin/workspace-transfer.md) carries every model, owners and sharing included.

## Permissions

| Permission | Allows |
|---|---|
| `data_models.view` | Open the models you may see |
| `data_models.edit` | Create models and edit drafts and views |
| `data_models.publish` | Publish a revision |
| `data_models.export` | Export a model as JSON |
| `data_models.import` | Import a model from JSON, or create one from a catalog |
| `catalog.view` | Explore the connected metadata catalog |

Administrators set these per role under [Users & Roles](../admin/users.md). Creating, editing, publishing, importing and sharing a model are recorded in the [Security & admin log](../admin/audit-log.md).

### Editing concepts safely

Select a concept or group to edit its name, definition and grouping at the top of the inspector. **Apply** saves the changes; **Discard changes** restores the saved values. Relationships, legacy structure and inventory metadata are in collapsible sections below.

If you select another item, clear the selection, or start another modelling action with unapplied changes, choose **Apply**, **Discard changes**, or **Cancel**. Leaving the page or reloading also warns about unapplied changes. Undo and redo become available after applying or discarding the inspector changes.

The labelled toolbar provides **New concept**, **Add from inventory**, and **Add business relationship**. **More actions** contains groups, inventory comparison, auto-arrange, validation, published revisions and role settings. Canvas zoom controls remain in the lower corner.

### Logical and physical workspace

The entity list can be folded with the list button at any screen width. The properties panel opens when you select an entity and floats over the canvas when docking would leave too little room. Use **Expand attribute editor** in its header for a wider grid, or resize the panel. The grid supports attribute search, horizontal scrolling and sticky column headings.

**Add entity**, **Import from inventory** and **Add relationship** are labelled toolbar actions. Select an entity before adding a relationship. **More actions** contains auto-arrange and validation; zoom controls remain on the canvas. You can still drag **Add entity** onto the canvas.

Names save when you leave a field or press Enter; type and checkbox options save immediately. The editor reports editing, saving, saved and failed states. Failed text edits remain in the field: use **Retry** to save again or **Escape** to discard. Leaving the page or switching entities warns about an unsaved draft. Other changes and publishing wait until the text draft has saved or been discarded.

### Relationships and physical database types

The relationship editor separates **Relationship meaning** (participants, cardinality and the sentence preview) from **Key mapping** (referenced key and ordered column pairs). Each mapping previews the direction as `referencing_table.column → referenced_table.column`. An information notice lists any columns that **Apply** will create in the model. Duplicate mappings are blocked. An unreported parent minimum stays unreported unless you explicitly choose a cardinality.

Physical models use **Tables** and **Columns** throughout the browser, canvas and editor. Table names are qualified by schema when recorded. The column grid shows **Native database type** separately from its editable **Logical mapping**, with captured length, precision and scale where available. Missing native types display **Not recorded**, including models created from inventory without database type metadata. The editor never infers a database type from a logical mapping. The canvas uses native types with a nullability legend; schema and source-table details appear in the inspector. These are model edits, not database schema deployments.


### Validation and published revisions

The toolbar distinguishes the working draft edit counter from the latest published revision. Publish opens a validation review: errors block publishing, while warnings remain visible. Revalidate if the draft changes or validation fails, then confirm the new revision. The server validates again and captures the saved model and all saved views. Apply or save pending editor changes first. Revision history opens immutable snapshots for conceptual, logical and physical models, with a selector for captured views. Layout changes can differ even when the semantic edit counter matches the latest publication.


### Compare revisions

Use **Compare revisions** in the workspace toolbar or revision history. Choose a published baseline and compare it with the saved working draft or another publication. Counts and filters distinguish added, removed and changed objects. Expand a result to see property values before and after, including native database types, key member order, FK mappings and saved view layouts. The comparison reads the whole model, including objects outside the current view. Unapplied editor text and pending layout changes are not included; save changes and refresh the comparison. Live inventory label drift and edit counters are excluded. This is a read-only comparison of data you have access to.

Comparison results are grouped by owning table or entity, with columns, keys, inventory links and outgoing/referencing relationships beneath it. Each changed object is counted once; objects without an owning entity appear under Shared model objects. Model changes and Layout changes have separate tabs and counts. Revision selectors, summary counts and filters remain above the scrolling results. Counts reflect all changes in the selected tab; search and change-type filters narrow the displayed results.

Each table group now lists changed columns in a compact grid: change status, name, native database type (physical models), logical mapping/type, nullability and PK/AK/FK membership. Modified values show before and after inline. Details expands the full property comparison. Added and removed objects show a single details column from their respective snapshot, rather than repeated missing-side values. Physical comparisons use Tables and Columns; missing source database types remain Not recorded and never fall back to the logical mapping.

The fixed comparison header reports “Showing X of Y changes” for the selected tab, including active filters and the current results limit. Clear filters resets both search and change type while preserving the chosen revisions and tab. Column details prioritize additional properties such as definition, position and source metadata. Values already shown in the grid stay available in a separate collapsed section, including full before/after comparisons. Physical-model details consistently use Logical mapping, Table, Referenced/Referencing table and Referenced/Referencing column.

Revision selectors and comparison help are expandable from the compact header; the comparison direction, tabs, filters and counts remain visible. Each table heading stays with its group while scrolling. One keyboard-focusable results scroll region keeps table names and column headings pinned together, with horizontal scrolling for wide grids. Layout changes describe view creation/removal/renaming and object placement, movement, collapse or expansion in plain language. Raw coordinate/property differences remain available under Technical details. Removing an object from a view describes a layout change, not deletion from the model.


### Conceptual modelling workflow

Starting Add business relationship from a selected concept or business-context object prefills From. Choose the other endpoint and enter a Relationship verb; the dialog previews the forward and optional reverse sentence, with directed or undirected markers. Existing inventory-backed endpoints retain their restrictions. Concept cards show three lines of the saved model definition, with the full text available on hover. Inventory source details remain in the inspector. Their shared layout dimensions include the preview. The inspector keeps Business relationships open, lists readable relationship sentences for selection, and offers Add business relationship. Cross-model links and preserved attributes/keys live under collapsed read-only Technical references; inventory metadata remains separate. Existing Apply/Discard and unsaved-edit protection still apply before changing selection or opening another action.


### Conceptual toolbar and relationship navigation

The conceptual workspace keeps creation, relationship browsing, Fit model, context filters and secondary actions in a compact toolbar. Hover or focus the information icon for the business-perspective explanation. Context visibility and type filters open on demand. Initial framing and Fit model cap automatic zoom at 100%; manual zoom remains available.

Choose a relationship from the toolbar or inspector to highlight its source and target without selecting them as a multi-node drag group. The inspector offers Previous/Next, Focus endpoints and endpoint navigation. Browsing a relationship reveals any hidden business-context endpoint and clears its context-type filter. Endpoint framing accounts for an overlaid inspector. Navigation uses the same Apply/Discard/Cancel protection for unapplied concept edits and does not write model or layout data.

The toolbar shows the current zoom percentage. Use minus/plus to zoom, click the percentage to reset to 100%, or use Fit model to frame visible objects. Context filter status stays visible beside the filter button; Reset filters restores all context types and visibility. With no selection, the inspector shows model counts and relationship guidance. An empty relationship browser is replaced by No relationships yet; creation requires two endpoints and editing permission. For selected concepts and context cards, Business relationships appears above the editing fields.

Overview counts open searchable concept, context, relationship and group lists. Selecting a result opens its inspector and frames it; hidden context is revealed. With no context cards, the filter popover explains how to add context from inventory. Connect cards enters endpoint selection mode: click From, then To, and choose Connect selected to open the relationship editor with both endpoints prefilled. Click a chosen card again to deselect it, or Cancel to leave selection mode. Groups cannot be endpoints; dragging is disabled during selection. Creating the relationship still requires a verb and Apply, with the existing permissions and unsaved-edit guard.

Connection selection now stays in a fixed inspector section, with From and To badges on the chosen concept or context cards. The section shows endpoint names, Swap endpoints, Connect selected and Cancel without expanding the toolbar. Swapping updates the badges and editor prefills but saves nothing. Model overview remains above the scrolling inspector content and preserves the unsaved-edit guard.

While connecting, the inspector shows only connection tasks. Change From or Change To makes the next canvas click replace that endpoint; duplicate endpoints and groups are rejected with guidance. A third-card click leaves the pair and its highlighting unchanged and explains how to replace an endpoint. Clear selection empties both slots; clearing one card preserves the other card’s From/To role. Focus endpoints frames the chosen cards. These actions do not save model or layout data; Connect selected still opens the editor for explicit Apply.

Concept cards now use three lines of larger definition text and omit inventory/draft footers; inventory source details and links remain in the inspector. Card dimensions stay unchanged. Cancel replacement exits only the pending From/To replacement and keeps both current endpoints. Continue to relationship details is the primary next-step action, separated from Swap, Clear and Focus; it opens the existing relationship editor. Cancel connection exits the selection workflow.

Relationship details now prioritize the verb, direction and sentence preview. Reverse wording, inventory mapping, cardinality and definition are under collapsed Additional details; existing optional values remain preserved. Back to endpoint selection retains both endpoint roles and unsaved wording/details, including changes made in the dialog. Continue uses the current canvas endpoints while keeping the draft wording. Cancel still exits the workflow. Cancel replacement occupies the active Change button’s space, and connection guidance reserves space so the lower actions stay stationary.

Inventory relation choices now match the ordered From/To card types and conceptual role configuration; multiple relation types for the same pair remain separate choices. Unlinked concepts use configured concept-role types, while linked concepts use all realises-concept traces. Changing an endpoint retains an incompatible mapping visibly for correction and blocks Apply until it is replaced or made model-local. Unchanged existing mappings remain editable for wording-only changes. Required endpoints and verbs, and verb length limits, have inline feedback. Additional details summarizes configured reverse wording, mapping, cardinality and definition while collapsed; invalid optional fields open for correction.

Relationship forms mark required fields and explain how to enable Add relationship. Inventory mapping guidance distinguishes missing endpoints, loading, and no compatible types; model-local relationships remain available. Swap endpoints also swaps their cardinalities. Self-relationships display a neutral hint. Optional details summarize reverse wording and cardinalities.
