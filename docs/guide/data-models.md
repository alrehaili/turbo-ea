# Data Model Designer

The **Data Model Designer** describes your data at three levels. A conceptual model records business concepts and their meaning. Logical and physical models describe entities, columns, keys and foreign keys. Each model can link its entities to existing inventory cards.

Open it from **Architecture → Modelling → Data Models**.

## The list of models

The page shows every model you may open as a card. A card names the kind, whether the model is a **Draft** or has a **published** revision, its architecture state, its owner (or that none is recorded), the applications and data domains its elements are linked to, and when it was last updated. **Observed** marks a physical model read from a metadata catalog. Its card names the catalog, database and schema it was read from. It shows what the database reported, not an approved design (see [Creating a physical model from a catalog](#creating-a-physical-model-from-a-catalog)). A **Restricted** badge marks a model that is not open to everyone, and **View only** a model shared with you to read only (see [Sharing a model](#sharing-a-model)).

- **Search models** looks in names and descriptions.
- The **kind** and **status** chips show how many models each holds. Click one to see only those.
- **Architecture state**, **Source**, **Application** and **Data domain** appear when your models hold such values. An application or domain is shown only when an element of the model is linked to its card. Nothing is guessed.
- **Group related models** puts models that are linked to one another together, from conceptual to physical.
- **Sort by** orders the list by name or by most recent update.

Click a card to open the model. Its **⋮** menu offers **Open in a new tab**, **Share…** (on a model you own, or as an administrator), **Export as JSON**, and **Delete…** (see [Deleting a model](#deleting-a-model)).

## Creating a model

Click **New data model** and choose where to start:

| Start with | Use it to |
|---|---|
| **Conceptual model** | Understand business data and its context, without columns or keys |
| **Logical model** | Define entities, attributes and relationships, independent of any database product |
| **Physical model** | Design the tables, columns, keys and native types of a database |
| **Discover from OpenMetadata** | Read the structure of an existing database |

Then name the model and choose whether to start **from the inventory** or **empty**. From the inventory, the designer opens with the card picker. A physical model can also record its database engine and database name.

No level depends on another. You can start at any of them and link the models later.

A logical model must give every entity a primary key before it can be published.

## Level 1: conceptual modelling

![Conceptual model of customer services with its business context](../assets/img/en/conceptual-data-model.jpg)

Give the model a description and choose **As-Is**, **To-Be**, **Transition**, or **Not stated**. A business scope is optional: the picker offers only visible domain cards configured for this metamodel. Under NORA, domain cards are hidden; organise concepts in model-local **groups** instead.

**Add from inventory** opens the card picker with every eligible card type listed. Click a type to see only that type, and click more types to add them. **All types** and **Reset filters** list everything again. Cards you ticked stay ticked while you filter or search. The designer then previews concepts, context cards and eligible relationships. Review the rows before applying them. **New concept** asks for a name, a definition and a group, and creates a concept that exists only in the model until you link it to a card. The designer never creates or edits inventory relationships.

**Register in the inventory**, in the inspector of a concept that exists only in the model, opens a preview of what will happen. It shows cards that may already be the same thing, the name, type and definition of the proposed card, and the link that will be recorded. Choose one:

- **Link to an existing card** links the concept to one of the similar cards, or to another card you search for.
- **Register a new card** creates a card and links the concept to it. The card starts as a draft and follows the inventory's normal approval. If a card with the same name exists, you confirm that yours is something else.
- **Cancel** changes nothing.

Only card types that can stand for a concept, and that you may create, are offered. The link is kept in the model, and no relationship between inventory cards is created.

Draw relationships using business wording, with an optional reverse label and definition. Cardinality is optional and available only between concepts: an unspecified value remains **Not stated**. Context cards provide business context without becoming entities. Hide context or filter by card type without changing the saved model.

Select a concept, context card, relationship or group to inspect it. Concept definitions and group membership are editable; inventory metadata, including classification and personal-data indicators, is read-only. Attributes and keys that an older version stored on a concept remain under **Technical references — read-only**. **Traceability** shows the logical entities and tables linked to the concept, where you may view their models.

Groups have their own names, definitions, order and layout. Moving a group moves its concepts; deleting it leaves the concepts intact. A group can explicitly reference a visible domain card. Groups never match inventory cards by name. **Auto-arrange** places related concepts side by side within their group and context cards above the concepts they relate to, while preserving the saved model's meaning. Relationship names keep clear of the cards: a line bends around a card in its way, and a name that does not fit on its line stands beside it with a dotted lead.

**Compare with inventory** lists the concepts that exist only in the model, the concepts whose card has another name, and the matched, changed, missing, manual and new relationships. Changes are never accepted silently: explicitly accept a difference or detach an inventory relationship to retain a manual one. Published revisions retain their saved topology, direction and labels.

Open a revision number above the conceptual canvas to view its immutable snapshot. The banner identifies its publisher and publication date. Inventory drift appears separately as **Inventory now** or **Card archived or removed**, without replacing the captured labels. Return to the working model to edit.

Administrators with `admin.metamodel` open **Conceptual modelling roles** from the models list or conceptual workspace. Assign each visible card type to a single concept, domain or context role and explicitly select eligible discovery relation types. Several relation types may connect the same ordered type pair. No additional relation type is enabled automatically.

The model explorer and the inspector become overlays on compact screens. Keyboard users can reach labelled toolbar buttons and form controls with **Tab**; **Esc** closes dialogs and the compact inspector. Arabic mirrors the workspace and preserves the direction of each saved relationship.

### Working in the conceptual designer

- The **model explorer** lists the concepts by group, then the business context. The pencil beside a group opens it. **Relationships** at the bottom finds a relationship and shows both its ends.
- **More → New conceptual group** names a group and puts concepts in it in one step.
- **Add business relationship** opens the relationship form, with the selected concept as **From**. **Connect cards** lets you click the two cards on the canvas instead: first From, then To. **Swap endpoints**, **Change From** and **Change To** correct the choice.
- In the form, enter the relationship **verb** and check the sentence it reads back. The reverse wording, the inventory relation type, the cardinality and the definition are under **Additional details**.
- **Context filters** hides the business context or shows one card type. Browsing to a hidden card shows it again.
- **Apply** saves the name, definition, group and inventory link of a concept. **Discard changes** restores them. Selecting something else with unapplied changes asks what to do first.

On the canvas, a concept linked to the inventory has a solid border and an inventory icon. One that exists only in the model has a dashed border.

## The logical and physical designer

The designer has three parts, the same for every kind of model:

- The **model explorer** on the left lists every element of the model, on the canvas or not. Search it, or use **Show** to list only what is linked to the inventory, only in this model, not linked to another model, or not on this view. In a physical model the tables stand under their schema. An icon tells an element linked to the inventory from one that exists only in this model.
- The **canvas** in the middle. Its controls are in the lower corner: zoom, **Fit model**, **Auto-arrange**, the minimap, and **Focus mode**, which gives the designer the whole window.
- The **inspector** on the right shows the selected element. With nothing selected it shows the model overview.

The header holds the model's name and state, **Undo** and **Redo**, the view, **Validate**, **Trace**, **Revision history**, **Compare revisions**, **Share…** (to its owner and administrators) and **Publish** (when your role may publish).

Every change is saved as you make it. There is no Save button.

### Adding entities

Two ways:

- **Add entity** in the toolbar: click it to place a new entity near what you are looking at, or drag it onto the canvas to place it where you drop it.
- **Import from inventory**, beside it. Pick one or more Data Object cards. Each becomes an entity named after the card, and the **Data Attribute** cards related to it become its columns. You can rename each entity, choose each column's type, leave a card out, and have an identifier column added as the primary key, all before anything is created. Each imported entity stays linked to its card.

An empty model offers both on the canvas itself.

New entities never land on top of each other. **Auto-arrange** lays out every entity on the view so none overlaps, parents to the left of their children and unrelated entities in a grid below.

### Editing an entity

Select an entity on the canvas or in the model explorer to open it in the inspector. Its name is at the top, and the rest is in tabs:

- **Overview** — its description, its schema (in a physical model), where it was read from, and **Delete**. Deleting removes its keys and relationships too; **Undo** restores them.
- **Attributes** (**Columns** in a physical model) — each row holds the primary-key tick, the name, the type and whether the value may be empty. **FK** and **AK** mark foreign-key and alternate-key members. The arrow at the end of a row opens its details: the description and, in a physical model, the native type, length, precision and scale. The **⋮** menu moves or deletes the attribute.
- **Keys** — the primary key and the **alternate keys**, each a named, ordered set of attributes.
- **Relationships** — the entity's relationships, and **Add relationship**.
- **Traceability** — links to inventory cards and to other models (see [Traceability](#traceability)).

The attribute types are identifier, text, integer, decimal, boolean, date, timestamp, uuid, binary and money.

A text field saves when you leave it or press Enter, and says whether it was saved. A failed edit stays in the field: use **Retry** to save again or **Escape** to discard it. Type and tick-box choices save at once.

**Compare with inventory** on the attributes tab compares the attributes, by name, with those the inventory records for the linked Data Object card. It shows which are in both and which exist only in the model, and offers the missing ones. The model keeps no link per attribute, so a renamed attribute counts as only in this model.

On the canvas, a key icon marks primary-key columns and a link icon foreign-key columns. **Hide attributes** on an entity collapses it to its header.

### Physical designs and observed structures

In a physical model you design, you can record the **database engine** and **database** in the model overview, the **schema** of each table, and the **native type**, **length**, **precision** and **scale** of each column. All are optional, and none is guessed from the logical type. The logical type beside a column says what kind of value it holds; it does not change the native type. These are model edits and never change a database.

A model read from a catalog is different: the catalog is the authority. The names, schema, columns, native types, reported nullability and keys of its tables are read-only, and the inspector says so. You can still write descriptions, set logical types, decide a nullability the catalog did not report, and link the tables to other models. To plan a change, make it in a designed model.

### Relationships

To relate two entities, point at the entity that holds the foreign key, drag from one of its dots and drop on the other entity. While you drag, every entity you can drop on is outlined. You can also use **Add relationship** in the toolbar or in the inspector.

The relationship dialog asks for:

- the **relationship name**;
- the **referencing entity** (it holds the foreign key) and the **referenced entity**;
- the **referenced key**: the referenced entity's primary key or one of its alternate keys;
- how its columns map onto the key, in order. A column that does not exist yet is created for you;
- the cardinality at both ends: *zero or one*, *exactly one*, *zero or more* or *one or more*;
- whether it is **identifying** (the foreign key is part of the child's primary key).

The dialog reads the result back in a sentence, for example *Each Order refers to exactly one Customer; each Customer has zero or more Order*. The canvas draws it with Crow's Foot ends.

Double-click a relationship's line, or pick it in the inspector's list, to edit it. Select it and press **Delete** to remove it.

A key that a relationship uses cannot be deleted, and its members keep their order; point those relationships at another key first.

### Links to inventory cards

An entity can be linked to one or more cards of the inventory, each with a link type:

| Link type | Meaning |
|---|---|
| **realizes** | The entity is how this model represents the card's concept |
| **described by** | The card describes the entity |
| **stored in** | The entity's data is held in the card (an application or a database, for example) |

Linking never changes the card. You only see links to cards you may read.

### Traceability

An entity in a logical model can record the concept it **refines** in a conceptual model. A table in a physical model can record the logical entity it **implements**. When there is no logical model, the table can implement a concept directly; you do not need to create a logical model only for the trace. Open the entity's **Traceability** tab and, under **Cross-model links**, choose **Refines a concept…** or **Implements…**. Then pick a model you may view and one of its entities.

A link always points to a more conceptual level, so links never form a circle.

- **Version.** Keep *Working draft* to follow later changes to the target model, or pin the link to one of its published revisions.
- **Suggestions.** Elements of two models that name the same inventory card are suggested as a match. **Suggested links** in the toolbar lists them for the whole model, and the **Traceability** tab for one element, each with its reason. **Missing links** are for elements with no link at that level. **Other possible links** are for elements that already have one, which is shown beside the suggestion. An element may have several links when all are right. A link is created only when you confirm it.
- **Removing.** Remove a link with the icon beside it.

The **Traceability** tab also shows the element's place **from inventory to implementation**: its inventory card, concept, logical entity and tables. Click one to go straight to that element in its model. A level with nothing linked says so. No level is required.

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

A model can have several views of the same entities. A view decides only which entities are shown and where; entities, columns, keys and relationships are shared by every view, so a change made in one view is in all of them. Pick the view in the header. **Show in this view** and **Remove from this view** in the model explorer add an entity to the current view or take it out of it, without deleting it.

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

**Validate** lists the model's findings in three groups. **Errors** stop publishing, **warnings** point at something important that is incomplete, and **suggestions** are optional. Each finding says what was found, why it matters and how to resolve it, and names the elements concerned. Click an element to open it where it can be fixed. A structural problem — a duplicate name, a key with no members, a relationship whose columns do not match its key — is refused when you make the change, so a saved model is always structurally sound. Publishing adds its own checks: in a logical model every entity needs a primary key, and an entity without a definition is pointed out.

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

## Deleting a model

Choose **Delete…** in the model's **⋮** menu on the list and confirm. Only the owner and administrators see it, and their role must be able to edit data models. A model with a published revision also needs `data_models.publish`.

Deleting is permanent. It removes the model with its elements, views and published revisions. Links from other models to it are removed, and those models stay. Inventory cards stay too. If the model has its own Data Model card, you need permission to edit that card, and the card is kept without a model. To keep a copy, use **Export as JSON** first.

## Creating a physical model from a catalog

When an administrator has connected a metadata catalog ([OpenMetadata](../admin/openmetadata.md)), **Explore catalog** shows the tables of the schemas it may read as a read-only diagram. Nothing is saved while you explore. The workspace has three panels, each of which you can resize by dragging its edge or collapse to a narrow rail:

- **Catalog** (left) lists the catalog's own hierarchy — service, database, schema, then **Tables** and **Views**. Search filters the active schema and says how many tables match out of how many it holds. Tick tables one by one, or use **Select matching** to tick every match (up to the diagram limit), **Add referenced** to tick the tables your selection points to, and **Show selected only** to review your picks. Each table shows its column and foreign-key counts; hover a name to see it whole with its full path. Ticks survive a new search and switching schema, and the footer shows how many are ticked against the diagram limit (for example *3 selected · Limit: 50*). Choose whether to bring in the tables they reference (**Include referenced parents**) and click **Open diagram**. This button is also the diagram's status: after changing the selection it reads **Update diagram**, and **Diagram up to date** when nothing has changed. While the catalog panel is folded away, **Update diagram** appears in the diagram toolbar instead. A diagram icon shows which tables are already in the diagram.
- **Diagram** (centre) has a toolbar for auto layout, zoom, fit, full screen, the minimap, the display mode (**Tables only**, **Keys only** or **All columns** — this changes only what is drawn, never the metadata), foreign-key labels, a **Legend** of every badge and line end, and **Export PNG**. Click a table to highlight it and its related tables; click a line to inspect that foreign key. Tables you move stay where you put them. The minimap appears by itself for diagrams of eight or more tables on a canvas wide enough for it; once you show or hide it, your choice is kept. When a panel opens, closes or is resized, or the window changes size, the diagram is fitted again, unless you have zoomed or panned it yourself (**Fit to screen** brings that back).
- **Inspector** (right) shows a summary of the diagram when nothing is selected. For a table it has tabs for Overview, Columns, Relationships, Lineage, Governance and Metadata quality; for a foreign key it describes both ends, the cardinality the catalog reported and how it was verified. Metadata findings stay reachable from the banner at the top while something is selected.

The diagram keeps most of the window. On a laptop screen (narrower than 1440 pixels) the side panels start narrower, though a width you dragged a panel to is kept wherever it fits. Narrower than 1024 pixels, the inspector floats over the diagram: open it from its rail, or it opens when you click a table or a foreign key, and **Esc** or a click on the empty canvas closes it. Narrower than 768 pixels, the catalog floats the same way. Right-to-left languages mirror the layout.

When models were already saved from the open schema, **saved models** in the bar above the diagram lists them and opens one with a click.

To keep what you see, click **Save as physical draft**. A preview lists what the new model will hold — tables, columns, keys and foreign keys — and what the catalog did not say. The suggested name holds the database and the schema. Change it if you like, tick the confirmation and click **Create draft**. The catalog is read again as you save: if it changed since the preview, nothing is saved and the updated preview is shown so you can review it first. The new model opens as a **Physical** draft marked **Observed**, laid out as you arranged the explorer.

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

Administrators set these per role under [Users & Roles](../admin/users.md). Creating, editing, publishing, importing, sharing and deleting a model are recorded in the [Security & admin log](../admin/audit-log.md).

### The relationship form

The form separates **Relationship meaning** (participants, cardinality and the sentence it reads back) from **Key mapping** (the referenced key and the ordered column pairs). A notice lists the columns that **Apply** will create. A column cannot be mapped twice. A parent minimum the catalog did not report stays unreported unless you choose a cardinality.

### Validation and published revisions

The toolbar distinguishes the working draft edit counter from the latest published revision. Publish opens a validation review: errors block publishing, while warnings remain visible. Revalidate if the draft changes or validation fails, then confirm the new revision. The server validates again and captures the saved model and all saved views. Apply or save pending editor changes first. Revision history opens immutable snapshots for conceptual, logical and physical models, with a selector for captured views. Layout changes can differ even when the semantic edit counter matches the latest publication.


### Compare revisions

Use **Compare revisions** in the workspace toolbar or revision history. Choose a published baseline and compare it with the saved working draft or another publication. Counts and filters distinguish added, removed and changed objects. Expand a result to see property values before and after, including native database types, key member order, FK mappings and saved view layouts. The comparison reads the whole model, including objects outside the current view. Unapplied editor text and pending layout changes are not included; save changes and refresh the comparison. Live inventory label drift and edit counters are excluded. This is a read-only comparison of data you have access to.

Comparison results are grouped by owning table or entity, with columns, keys, inventory links and outgoing/referencing relationships beneath it. Each changed object is counted once; objects without an owning entity appear under Shared model objects. Model changes and Layout changes have separate tabs and counts. Revision selectors, summary counts and filters remain above the scrolling results. Counts reflect all changes in the selected tab; search and change-type filters narrow the displayed results.

Each table group now lists changed columns in a compact grid: change status, name, native database type (physical models), logical mapping/type, nullability and PK/AK/FK membership. Modified values show before and after inline. Details expands the full property comparison. Added and removed objects show a single details column from their respective snapshot, rather than repeated missing-side values. Physical comparisons use Tables and Columns; missing source database types remain Not recorded and never fall back to the logical mapping.

The fixed comparison header reports “Showing X of Y changes” for the selected tab, including active filters and the current results limit. Clear filters resets both search and change type while preserving the chosen revisions and tab. Column details prioritize additional properties such as definition, position and source metadata. Values already shown in the grid stay available in a separate collapsed section, including full before/after comparisons. Physical-model details consistently use Logical mapping, Table, Referenced/Referencing table and Referenced/Referencing column.

Revision selectors and comparison help are expandable from the compact header; the comparison direction, tabs, filters and counts remain visible. Each table heading stays with its group while scrolling. One keyboard-focusable results scroll region keeps table names and column headings pinned together, with horizontal scrolling for wide grids. Layout changes describe view creation/removal/renaming and object placement, movement, collapse or expansion in plain language. Raw coordinate/property differences remain available under Technical details. Removing an object from a view describes a layout change, not deletion from the model.
