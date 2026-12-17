# Data Model Designer

The **Data Model Designer** describes your data at three levels. A conceptual model records business concepts and their meaning. Logical and physical models describe entities, columns, keys and foreign keys. Each model can link its entities to existing inventory cards.

Open it from **Architecture → Modelling → Data Models**.

## The list of models

The page shows every model you may open as a card, with its kind, status (**Draft** or **Published**), its revision and the start of its description. A **Restricted** badge marks a model that is not open to everyone, and **View only** a model shared with you to read only (see [Sharing a model](#sharing-a-model)). **Observed** marks a physical model created from a metadata catalog: it shows what the database reported, not an approved design (see [Creating a physical model from a catalog](#creating-a-physical-model-from-a-catalog)).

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
