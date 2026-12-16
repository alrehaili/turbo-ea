# Claude Prompt — Enterprise Data Architecture: Conceptual Data Model Designer

## 1. Context and objective

Project: Turbo EA fork (`F:\Dev\turbo-ea`).
Running application: `http://localhost:8920`.

Explore Catalog has been developed and reviewed as a read-only physical metadata exploration workspace. Its responsive three-panel design is the approved UX reference, not a definition of what every model should contain.

The next goal is to align the Data Model Designer with our agreed **Enterprise Data Architecture**, starting with:

> **Level 1 — Conceptual Data Model**  
> Business perspective — what data exists and how it relates.

This is a functional architecture change, not merely a visual redesign. The present designer appears to use largely the same entity/attribute/key-oriented workspace for all three model kinds. Inventory import exists, but is currently restricted to `DataObject` and produces entities, optional identifiers, attributes and a trace.

**Your first assignment is investigation and planning only. Produce an evidence-based implementation plan for my approval. Do not implement features, change the schema, commit, push, merge, or publish a release during this planning gate.**

## 2. Agreed architecture

| Level | Purpose | Primary elements | Relationships | Inventory integration |
|---|---|---|---|---|
| 1 — Conceptual Data Model | Business perspective: what information exists and how it relates | Business information concepts and data objects, grouped by domain | Named business relationships, optional business cardinality | Data objects/domains and contextual business capabilities, processes, services, organizations, applications |
| 2 — Logical Data Model | Technology-independent data structure | Entities, business attributes, identifiers and definitions | Logical relationships, cardinalities, identifiers | Data objects, entities, attributes, and mappings to Level 1 |
| 3 — Physical Data Model | Actual or proposed database implementation | Tables, columns, keys, constraints and native data types | Foreign keys and physical relationships | Databases, schemas, applications, technologies and OpenMetadata discovery |

Complementary enterprise data architecture deliverables include application/data mappings, data dissemination, lineage, and architecture baselines. These are not all to be implemented in Level 1.

OpenMetadata is authoritative for discovered technical metadata. Turbo EA is authoritative for governed enterprise architecture, architecture relationships, approved models, decisions and target designs. Do not duplicate the complete technical catalog or make an EA design write to the source database.

## 3. Gate 0 — Inspect the current system

Read the actual repository instructions and the relevant module documentation, check current Git status, branch and version, and preserve unrelated work.

Inspect the current source, API and running UI, including:

- `frontend/src/features/data-models/DataModelWorkspace.tsx`
- `DataModelsPage.tsx`, `modelKind.ts`, `EntityEditor.tsx`, `EntityNode.tsx`
- `ImportFromInventoryDialog.tsx`, `inventoryImport.ts`, `LinkCardDialog.tsx`, `RelationshipDialog.tsx`
- Explore Catalog layout, panel, diagram and toolbar components; `ExploreCatalogUX-Summary.md`
- `backend/app/api/v1/data_models.py`, `backend/app/models/data_model.py`, associated services, schemas, tests, permissions, revisions and workspace transfer support
- The actual NORA-aligned metamodel, available card types, field schemas, relations and inventory records; do not assume names or hardcode new card types
- Existing diagram editor and inventory pickers, including how cards and relationships are loaded and permissions are enforced.

Verify the observed gap rather than treating this prompt as proof: the shared workspace appears to differentiate the model kind mainly with a label; `IMPORT_CARD_TYPE = "DataObject"` limits import; `buildImportOps` can create attributes and keys for every model kind; traces currently link entities to inventory cards. Identify any existing features that already satisfy requirements.

Produce a current-state assessment with file/function references and screenshots when the running application is available. Distinguish confirmed implementation, gaps and assumptions. Do not claim to have tested the application if access or the deployed version prevents testing.

## 4. Level 1 — Required experience and features

### 4.1 Workspace

When a user opens a Conceptual Data Model, show the purpose explicitly:

**Level 1 — Conceptual Data Model**  
**Business perspective — what data exists and how it relates.**

Use the approved responsive workspace principles from Explore Catalog, reusing shared components where sensible. Conceptual modeling must not look or behave like a physical ERD by default.

```text
Architecture / Data Models / Level 1 — Conceptual Data Model
Business perspective — what data exists and how it relates.
------------------------------------------------------------------
Inventory             Conceptual model canvas        Inspector
Search / filter       Business information objects   Overview
Data domains          Named semantic relationships   Definition
Data objects          Domain grouping                Domain
Business context      Optional context overlay       Ownership
+ New concept         Auto-layout / fit / export     Relationships
                      Save / revision controls       Inventory links
------------------------------------------------------------------
```

- Left: configurable inventory browser, search, type/domain filters, multi-select, drag-and-drop, and creation of a new concept.
- Center: readable concept nodes, named directed or undirected relationships as appropriate, domain grouping, optional business-context visualization, zoom, fit, auto layout, legend and export.
- Right: contextual inspector for a concept, relationship, context card, domain or whole model.
- Support English/Arabic and RTL, light/dark, accessible keyboard interaction, resize/collapse and compact responsive layout.
- Provide appropriate empty states and a clear workflow: select scope, bring in information concepts, discover relevant relationships, review and edit, save as a governed model.

### 4.2 Inventory-driven concept modeling

Users must be able to browse and select relevant types defined in Turbo EA's configurable metamodel. The list below describes semantic roles, not mandatory hardcoded type keys. Verify actual deployed card-type and relation-type identifiers.

| Inventory role | How it should be used in Level 1 |
|---|---|
| Data Domain or equivalent | Organize information concepts and model scope |
| Data Object / business information concept | Primary conceptual model node |
| Business Capability | Business context: which capability needs or uses the information |
| Business Process | Business context: where information is created, consumed or exchanged |
| Business Service, where configured | Context: services supported by the information |
| Organization | Business responsibility and ownership context |
| Application | Supporting application or authoritative source context |
| Other administrator-configured eligible types | Based on metamodel semantics and explicit mappings |

Do not convert capabilities, processes, services, organizations or applications into data entities. Distinguish concept nodes, domain groupings and contextual architecture references visually and semantically. Users can filter or hide context; the conceptual model remains readable.

Plan for:

1. Select one or many inventory cards, or drag them to the canvas.
2. Preview selected elements, existing eligible relationships, and proposed connections.
3. Reference stable inventory IDs; avoid duplicate entities/cards and matching by name alone.
4. Discover existing relevant relations using configured relation types and card-level permissions; preserve actual relation type, direction and provenance. If multiple relationship types connect the same pair, preserve each distinct type.
5. Allow a user to include, exclude and review suggested connections before applying. Do not infer or invent missing business relationships.
6. Create new conceptual information objects when needed through an explicit, governed workflow. Distinguish a model-local draft concept from creating a canonical inventory card; if promoting to inventory is supported, plan an explicit permissioned preview and approval action.
7. Define named business relationships, optional cardinality and definitions without demanding a primary key, foreign-key mapping, database type or column.
8. Show business definitions, data domain, relevant business ownership, classifications and authoritative source when available and authorized. Clearly identify their origin. Do not fabricate missing metadata.
9. Allow linking to logical entities in Level 2 and ultimately physical representations in Level 3 using stable, typed mappings.
10. Keep layout and model edits separate from global inventory edits; no silent changes to the inventory, no silent copying of external metadata.

A concept should reference the canonical inventory where appropriate. Evaluate whether the existing model entity projection plus trace records supports this without data duplication, or whether a carefully designed extension is needed. Document options and the recommended trade-off.

### 4.3 Example: business-led model

Use a synthetic Service Sustainability example, or suitable non-sensitive demo inventory to test the workflow:

```text
Service Sustainability (business capability)
     |
Supplier Management (business process)
     | uses
Supplier -- is party to --> Contract -- covers --> Product
                                    |
                                    +-- governs --> Delivery
```

The four information concepts are the center of Level 1. Capability and process are connected contextual cards, not tables. The example's relationships are illustrative; only existing or explicitly user-confirmed relations should be represented as actual enterprise facts.

Use a second example with an HR capability, Employee information concept, HR process, organization and HR application to demonstrate ownership and source of truth.

### 4.4 Model creation and actions

Review the creation and opening workflow:
- Choose the model level, model name, description, data domain/business scope and intended architecture state as applicable.
- Make level-specific features and terminology obvious.
- Conceptual concepts, semantic relationships, inventory import/references and context controls must be first-class actions.
- Hide attribute/key/FK/physical database editing from the Level 1 workflow unless a genuinely justified conceptual feature is agreed.
- Use the shared modeling engine where possible. Do not build three independent applications.

## 5. Governance and versioning

Preserve existing saved models, revisions, permissions, approval/publication behavior and read-only experiences. Investigate the current versioning model before proposing extensions.

Plan how the following would work:
- As-Is (approved baseline), To-Be (target draft and approved design), transition and historical versions.
- Discovered/current inventory changes must never overwrite a historical approved model or silently change the meaning of an approved relationship.
- Stable traceability to inventory cards; distinguish live linked metadata from captured revision semantics, and define refresh, drift and archived/missing-card behavior.
- Link conceptual concepts to logical entities and later physical representations without requiring all three levels to be populated simultaneously.
- State which functionality is already implemented, what Level 1 needs now, and what must be deferred to later architecture lifecycle work.

Do not introduce migrations or modify shared persisted semantics during planning. If the plan proposes schema changes, explain alternatives, ORM/Alembic impact, compatibility, data migration, workspace export/import, API contract, permissions, audit and tests.

## 6. Required implementation plan

Produce `ConceptualDataModel-ImplementationPlan.md` in the repository root. The document must include:

1. Executive summary, scope and non-goals.
2. As-is code and UX findings with references and an agreed-target vs as-is gap matrix.
3. Existing model/inventory/metamodel mapping: relevant actual card types, relation types, fields, permission controls and existing trace semantics.
4. Comparison of architectural options (reuse/extend current engine; repository-backed references vs snapshots; separate views by kind); recommendation with rationale and risks. Avoid speculative abstractions.
5. Detailed Level 1 feature specifications and workflow, including inventory selection, relationship discovery, context filtering, creation, linking, editing and saving.
6. Visual wireframes for at least the model creation screen, empty conceptual workspace, populated workspace, inventory import preview, concept inspector, semantic relationship editor, business-context view and read-only approved revision. Include desktop and compact layouts; explain which controls appear and why.
7. Proposed frontend and backend component/module boundaries, API contracts, model schema/revision changes only if needed, integration with permissions and metamodel, and compatibility with existing logical/physical models.
8. How Level 1 maps to Level 2 and Level 3 (interface and traceability design only; do not implement those designers in this package).
9. Phased work packages with priorities, prerequisites, dependencies, acceptance criteria, risks and estimates.
10. Test plan (unit, integration, permission/negative tests, browser, RTL, responsive, performance, regression, versioning, workspace transfer where relevant).
11. Explicit decisions required from me before implementation. Do not ask for approval on routine choices already determined by the existing code or requirements.
12. Implementation checklist, gate criteria, recommended branch strategy and release validation.

Also provide `ConceptualDataModel-GapAssessment.md` if a separate detailed current-state assessment will make the plan easier to review; otherwise keep the assessment within the plan. Save any wireframe/reference images in a clearly named project subdirectory and link them using relative paths from the plan. Do not claim screenshots that were not captured.

## 7. Suggested work packages (refine after investigation)

| Package | Focus | Expected outcome |
|---|---|---|
| A — Current state and metamodel | Confirm existing implementation and NORA type/relation semantics | Evidence-backed gap analysis |
| B — Conceptual workspace | Level-specific layout, terminology and tools | Business-oriented conceptual experience |
| C — Inventory integration | Configurable concept and context selection, references, relation discovery and preview | Inventory-driven models without duplication |
| D — Semantic modeling | Named business connections, optional cardinality, domains, inspectors, context overlays | Conceptual model functionality |
| E — Governance & traceability | Preserve revisions, link to logical representations, explicit controlled creation | Governed architecture |
| F — Acceptance | Regression, accessibility, Arabic/RTL, responsiveness, export and real browser tests | Release-ready Level 1 |

These packages are planning placeholders, not instructions to implement immediately. Split them differently if the investigation finds a better dependency order.

## 8. Acceptance criteria for the eventual implementation

At minimum prove that:
- Opening a conceptual model shows its purpose and concept-specific actions, not physical key/FK tools.
- The user can add relevant existing inventory information concepts and context cards, search and select types, and use eligible existing relationships without unnecessary manual linking.
- Context cards do not become data entities or duplicate inventory records.
- The user can create and edit business semantic relationships without database identifiers.
- Existing contextual links, card IDs, relation types, direction, and permissions are preserved.
- An approved model's history remains intact after the inventory changes.
- A concept can be traced to a logical representation, with future physical traceability planned.
- Existing Explore Catalog and Logical/Physical models remain functional.
- Read-only exploration and permissions are not weakened.
- RTL, responsive layout, accessibility, and test coverage meet the approved quality bar.

## 9. Planning gate

Proceed with repository review, current UI inspection and writing the implementation plan. No feature implementation yet.

Report the exact filenames, the most important confirmed gaps, recommended architecture, work-package sequence and the decisions requiring approval. Stop at Gate 0 and wait for my approval before implementing.

**Do not redesign Explore Catalog again. The goal is a true inventory-driven Enterprise Data Architecture workspace, starting with Level 1 — Conceptual Data Model.**
