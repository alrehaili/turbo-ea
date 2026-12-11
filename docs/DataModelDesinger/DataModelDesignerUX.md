# Data Model Designer UX proposal

12 December 2026 · design proposal, not implemented. Browser observations and limits are recorded in [evaluation](DataModelDesignerEvaluation.md).

## Navigation and information architecture

Add **Architecture → Modelling → Data Models**, adjacent to Diagrams and Business Processes. Add a contextual “Data models” link from Data Layer and DataObject cards. Keep Reference Models → Data for reference catalogs; use “Data Models” consistently for authored design. Cross-link from the diagram gallery rather than make general diagrams the only entry point.

The model catalog shows name, kind, architecture state, publication status, owner, domain, updated date and latest baseline. Search/filter by those values; provide list/grid choice, favorites and recently opened. A model detail page contains Overview, Workspace, Revisions, EA Links and External Mappings. Views belong to a model and appear in a view switcher; a model is not a diagram file.

| Placement alternative | Actual UX consequence |
|---|---|
| Additional diagram type | Discoverable in existing gallery but implies creating a drawing before creating/reusing semantics; difficult to distinguish views from models. Suitable for a view shortcut only. |
| Dedicated Data Architecture module | Clear domain home, but a new top-level navigation item competes with existing Architecture layers and Modelling. Prefer contextual cross-links initially. |
| Specialized workspace with shared shell | Recommended: familiar authentication/navigation, focused editing and one model across views, no forced card navigation for each attribute. |
| Independent integrated designer | Can offer mature interactions but risks a second navigation system, save model, styling, keyboard conventions and object identity. Accept only if adapter POC resolves these. |

## Personas and primary workflows

- Enterprise architect: open a capability/process card → linked conceptual model → inspect definitions and target changes → follow trace to applications. Read-only view hides editing controls and explains publication state.
- Data architect: search existing concepts → create draft logical model → reuse/link concept → add attributes/keys → create relationships → validate → review/publish a baseline. Canvas and grid edit the same objects.
- Technical designer: later derive physical design from logical baseline → select dialect/version → review transformation mappings → compare to observed metadata → export reviewed DDL. No deploy button initially.
- Reviewer/steward: compare draft with baseline, inspect unresolved validation and external references, comment through the chosen review workflow, approve publication if permitted. Catalog stewardship stays in OpenMetadata.

A generic Customer/Order example is used below; deliverables contain no organization-specific card names or identifiers.

## Modeling workspace

```text
Architecture / Data Models / Sales Design       Logical · Target · Draft
View: Core entities v   [Saved rev 18]  Undo Redo   Validate (2)  Publish
+--------------------+----------------------------------+-----------------------+
| Search model       | Canvas / Entity grid              | Inspector             |
| Entities           |                                  | Customer              |
|  Customer          | + Customer ------------------+   | Definition            |
|  Order             | | PK customer_id : Identifier|   | Subject areas         |
| Subject areas      | |    name : Text             |   | Attributes / Keys     |
| EA links           | +----------------------------+   | Relationships         |
| + Add entity       |     1 ----------- o< Order       | EA / External links   |
|                    | [zoom] [fit] [layout] [minimap]   | NORA mapping (closed) |
+--------------------+----------------------------------+-----------------------+
| Validation: Error: Order.customer_id type differs [Focus]              |
+----------------------------------------------------------------------+
```

The text line is illustrative; actual Crow's Foot markers must render both ends independently and include an accessible text equivalent, such as “Each order has exactly one customer; a customer has zero or many orders.”

Left rail browses **model scope**, not the entire inventory. Provide a separate Add Existing dialog for searching repository concepts or entities already in the model. Explicitly distinguish “show existing entity in this view”, “create new entity”, and “link EA concept”. Adding the same entity twice must not clone semantics; initial policy is one occurrence per view, with a clear existing-location action.

Canvas supports drag placement, multi-select, zoom/pan, minimap, fit selection and fit view. Layout previews before applying and does not move pinned entities. Use full-screen focus mode and resizable/collapsible rails. Preserve viewport when opening an inspector or returning from an EA card. A bounded subject-area view is the normal way to work with a large model.

## Entity and attribute editing

Entity header displays name, semantic kind and a small EA-link indicator. Rows display PK/FK/alternate-key badges, name, type and requiredness. The inspector provides definition and exact type parameters; do not overload tiny rows with governance fields. Colors supplement text/icons, never replace meaning.

Use a keyboard-friendly attribute grid: add row, edit cells, reorder, batch paste with preview, and explicit key editor for ordered composite keys. A PK is a key object; toggling a badge edits membership through a command, not a disconnected boolean. One attribute may belong to several keys. FK badges derive from mapping membership, not manual decoration.

Enter commits a local field edit; Escape cancels it. Group a paste or multi-attribute change into one undo unit. Blur behavior and save state must be consistent. Display Saving / Saved revision / Save failed with recoverable pending edits. Do not claim “Saved” merely because the canvas moved. On conflict show baseline changed, offer refresh/export pending work, and require resolution; never discard or silently overwrite.

Copy/paste duplicates selected design objects with fresh IDs and remapped internal relationships. References outside the selection appear in a preview for explicit treatment. “Add to another view” keeps identity. Delete offers **Remove from view** by default; Delete from model is separate and lists affected keys, relationships, mappings and views. Prevent dangling references transactionally.

## Relationship creation and editing

Support two equivalent entry points: drag from an attribute handle to a target attribute, or select “Add relationship” in the inspector/grid. Dragging is never the only accessible path. In conceptual mode use entity-level handles and business verbs without requiring a physical FK.

In logical mode, selecting a candidate target key opens a relationship sheet:

```text
Relationship: Customer places Orders
Referenced key: Customer.PK (customer_id)
Local mapping:  Order.customer_id -> Customer.customer_id
Customer per Order: 1..1        Orders per Customer: 0..many
Identifying: No                 FK name: fk_order_customer
[Preview affected attributes]                  Cancel / Apply
```

Show referenced/referencing labels instead of ambiguous source/target language. Composite keys use ordered mapping rows; one drag starts the operation but cannot silently invent the remaining mappings. Offer creation of missing FK attributes only through an explicit preview. Identifying relationships explain how parent key participation affects the child key. Many-to-many conceptual links can be refined to an associative logical entity using a preview, with stable trace mappings.

On collapsed or filtered attributes, route to a labeled summary anchor with a hidden-attribute count. Selecting the line reveals/highlights the actual mapped rows. Row reordering, zoom or RTL must not change semantic endpoints. Relationship inspector supports optionality at both ends and displays verbal interpretation; arrowheads alone are insufficient.

EA links use repository relation-type choices with direction and verb, preserving multiple relation types for an endpoint pair. An ER foreign key and an EA “uses” relation are different actions in different inspector sections.

## Properties, validation and publication

Inspector tabs: Definition, Attributes, Keys, Relationships, EA Links, External References. Physical properties appear only for physical models. NORA Alignment is a collapsible mapping section and optional profile lens; ordinary data modeling does not require DRM codes or NORA-specific type names.

Validation drawer groups blocking errors, warnings and information. Each item names entity/attribute, explains the rule and offers Focus. Keep model-wide findings available in table view; canvas-visible entities are not the validation boundary. Inline errors aid editing; warnings do not pretend a design is invalid. No automatic normalization or destructive “fix all”.

Publish dialog shows revision, validation summary, changes since baseline, EA impact and intended audience. It creates an immutable internal baseline. “Published” never means publicly shared or deployed. Archived models remain browseable by permission. Current/Target badges remain separate from publication and operational lifecycle.

Revisions page supports read-only historical views, baseline comparison and “Create draft from revision”. Multiple views use the same selected semantic baseline. If a view follows a live draft, label it; if pinned, show the revision. Search results include whether an object is hidden in the current view and offer “show in view”.

## OpenMetadata user experience

External references show provider, asset path, last observed time, source version and completeness. Owner/classification/glossary links are read-only and labeled “Managed in OpenMetadata”; model owner is a separate field. Never show a green “synchronized” badge without an exact meaning and timestamp.

Compare intended versus observed in a side-by-side change table with Added / Removed / Changed / Unknown / Unsupported / Stale. Reconcile rename candidates explicitly. An observation can be refreshed without altering the design. “Adopt selected changes into draft” previews affected keys and trace mappings; it does not overwrite published intent. Technical lineage opens OpenMetadata context, while EA impact stays labeled as architectural dependency context.

## Accessibility, Arabic and responsive behavior

Use existing MUI and i18n infrastructure, English/Arabic labels and Cairo font support. Translate UI strings and validation messages through stable keys; preserve technical identifiers as user-entered content. Use logical CSS properties, `dir=auto` for names and definitions, and isolated LTR spans for SQL, types and identifiers. Do not mirror database names or key order.

RTL mirrors rails and reading order, not business meaning. Relationship min/max and referenced key orientation remain semantic. Test mixed Arabic/Latin names, digits, long descriptions, punctuation and SVG/PNG font embedding. Never infer language from script for identity or sorting. Arabic labels must not overflow row handles or alter hit targets.

Provide keyboard creation/connection, visible focus, screen-reader entity/attribute/relationship descriptions, non-color PK/FK indicators, 200% zoom, high contrast and reduced motion. Use focusable relationship list/grid as an alternative to navigating dense SVG edges. Validate against WCAG 2.2 AA during implementation; compliance is not verified by this evaluation.

At desktop widths, all three regions can be open. At tablet width use one contextual drawer at a time. At phone width prioritize model browsing, review and entity grid; advanced canvas editing may be explicitly desktop-oriented, but the read/review workflow must remain usable. The live evaluation did not simulate mobile or RTL, so these are requirements rather than observations.

## UX acceptance evidence required

In isolated tests, architects must complete entity/key/FK creation, conceptual-to-logical mapping, multi-view editing, error correction, conflict recovery and publication without external guidance. Include English and Arabic users, keyboard-only sessions and representative large schemas. Record task completion, errors and time; establish pilot targets before trials. A successful screenshot is insufficient evidence of a professional modeling workflow.
