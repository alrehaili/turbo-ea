# Data Model Designer evaluation

Evaluation date: 12 December 2026. Baseline: fork `main`, `0f446482a`, VERSION `2.63.0`. Status: recommendation for discussion; implementation and POC are not authorized by this document.

## Executive assessment

Recommend **Option C: a dedicated data modeling domain and workspace using shared platform infrastructure and, provisionally, React Flow**. Reuse the existing installed canvas library rather than assume the saved-diagram DrawIO integration is the right editor. Keep semantic persistence independent of either renderer. Approve only a comparative POC next, after reviewing these documents.

The most important investment is a trustworthy model repository: stable entity and attribute identities, ordered composite keys, relationship endpoint constraints, immutable published revisions, explicit EA mappings, and controlled changes. Crow's Foot rendering is a smaller part of the problem. Merely adding an ERD notation to DrawIO would leave most of this work unresolved.

Deliver a coherent conceptual/logical modeling release first. Defer physical engineering until logical semantics and revision integrity are proven. OpenMetadata should supply observed technical metadata and governance references; Turbo EA should own design intent and EA traceability. Do not begin with bidirectional synchronization or database deployment.

Confidence: **high** in separating semantics from diagrams and external observations; **medium** in React Flow as the final renderer; **medium-low** in delivery effort and large-model performance until measured. No measured performance or usability claim is made here.

## Evidence and investigation boundaries

Labels used below: **V** = verified in local source/history; **B** = observed in browser; **E** = external primary source inspected; **R** = recommendation; **U** = unverified.

- V: initial `git status --porcelain` was empty. `main` tracks `origin/main`. No checkout, fetch, reset, dependency installation, commit, or push was performed.
- V: local `upstream/main` is `14f22faa5`, dated 4 December, and is an ancestor of HEAD (`HEAD...upstream/main`: 246/0). This comparison alone does not establish current synchronization.
- E: read-only `git ls-remote upstream refs/heads/main` returned `624b9d0a2afadca2ca2fc4ce492685e8694e8b73`; the GitHub commit API identifies it as “Make dark mode readable across the app (#1522) (#1523)”. That object is absent locally. **The checkout includes the relevant ArchiMate work but cannot be described as synchronized with the current remote tip.** Exact ahead/behind counts against that tip were not established; local tracking refs were preserved.
- B: signed in to the supplied localhost application; inspected navigation, filtered Data Object inventory, a data card, relation-type menu, dependency view options, diagram gallery, viewer, and editor shell. No card, relation, diagram, metamodel, or setting was saved.
- U: runtime backend/image SHA was not independently matched to HEAD. Login can generate normal authentication/audit state; no business-data mutations were intentionally issued.
- U: no write/save round-trip, non-admin impersonation, actual mobile viewport, Arabic session, large-model test, or full automated suite execution. These would require an isolated test environment. Existing tests were inspected, not reported as passing.
- Screenshots were inspected in-session to confirm the broken iframe. They are not persisted in the deliverables because the screen includes repository details. UX wireframes use synthetic names only.

## Current platform and source evidence

Paths are relative to repository root; symbols and distinctive sections are more stable than line numbers across upstream merges.

| Area | Verified implementation and reference | Reuse assessment |
|---|---|---|
| Frontend | `frontend/package.json`: React `^19.2.8`, MUI `^6.3.0`, TypeScript `~5.6.0`, `@xyflow/react ^12.10.1`, dagre `^2.0.4`, bpmn-js `^18.33.1`, html-to-image; `frontend/src/App.tsx`, `layouts/AppLayout.tsx` | Reuse lazy routing, shell, theme, i18n, error boundaries; package ranges are not exact installed versions. AGENTS prose mentioning React 18/older DrawIO is stale. |
| Backend | `backend/pyproject.toml`, `app/main.py`, `database.py`, `api/v1/router.py`: FastAPI, Pydantic, async SQLAlchemy/PostgreSQL, Alembic | Reuse deployment and transaction infrastructure; new domain services required. |
| Repository | `backend/app/models/card.py`: type/subtype, JSONB attributes, hierarchy, translations, archive, approval, current/transition/target, successor; `models/relation.py`: typed card endpoints and JSONB attributes | Reuse cards for EA identity/context. Do not make every column an inventory card by default. |
| Metamodel | `models/card_type.py`: JSONB fields/subtypes and permissions; `models/relation_type.py`: typed endpoints, cardinality, attributes, impact and ArchiMate mapping; `api/v1/metamodel.py` | Admin-configured EA mapping can remain data-driven. It does not supply a relational modeling schema. |
| Saved diagrams | `models/diagram.py`: `diagrams.data` JSONB and `diagram_cards` M:N; `api/v1/diagrams.py` create/get/patch/delete/publish | XML/presentation storage and card linkage exist. There is no first-class data-model aggregate or model revision in this model. Public picture publication is not semantic model publication. |
| DrawIO editor | `features/diagrams/DiagramEditor.tsx`: `bootstrapDrawIO`, `saveDiagram`, message handler, `VITE_DRAWIO_URL`; `drawio-shapes.ts` | Same-origin iframe/mxGraph integration, custom cell metadata and manual sync are coupled to this editor. Reuse patterns selectively, not as a new domain contract. |
| Diagram sync | `cardSync.ts`, `relationSync.ts`, `DiagramSyncPanel.tsx`, `RelationPickerDialog.tsx`, `staleCheck.ts` | Pending visual items can be synchronized to cards/relations. This eventual/manual reconciliation is unsuitable as authoritative FK editing. |
| Dependency visualization | `features/reports/LayeredDependencyView.tsx`: `ReactFlow`, custom node/edge types, 24 handles; `ldvHandles.ts`: 200×80 fixed cards; `layeredDependencyLayout.ts`, `ldvLayoutShared.ts`, `ldvEdgeRouting.ts` | Installed React Flow and rendering expertise are valuable. Fixed card dimensions, layer grouping, routing assumptions and repository navigation are not a general ERD editor. |
| BPM precedent | `features/bpm/BpmnModeler.tsx`, `models/process_diagram.py`, `api/v1/bpm.py` | A specialized workspace sharing EA context is already an architectural precedent. BPMN XML versioning is not reusable logical-model validation. |
| Authorization | `api/deps.py`, `core/permissions.py`, `services/permission_service.py`, `card_read_scope.py`; diagram routes require `diagrams.view/manage/publish` | Reuse auth and read-scope mechanisms. New model permissions and object scope must cover search, exports, revisions and jobs too. |
| Relation writes | `api/v1/relations.py::create_relation`, `_require_cardinality_room`, `apply_relation_operations`; `card_write_service.py::upsert_relation`; `relation_orientation.py` | Triple-key upsert and orientation exist. Bulk cardinality guard explicitly excludes single POST. Type cardinality is a repository count policy, not ordered FK or ER min/max semantics. |
| EA data views | `services/data_flow_service.py::gather_data_flow`, `api/v1/reports.py` GET `/data-flow`, `features/reports/DataFlowMap.tsx` | Existing Data Object grouping/adjacency view is useful context. Current implementation collects neighbors by card type, losing relation meaning; it is not verified technical lineage. |
| Impact | `services/impact_service.py`, `impact_semantics.py`, GET `/reports/impact` | Reuse bounded, scoped EA traversal. Connected context is not predicted failure; attribute/FK impact requires additional semantic traversal. |
| Transfer/import | `services/workspace_io/{schema,exporter,applier,entities,sections,remap,secrets}.py`; `api/v1/workspace.py`; `services/migration/{protocol,registry,staging,apply}.py` | Strong transfer and adapter patterns. Every new table/reference must be explicitly registered and round-trip tested; existing exports will not automatically cover a new domain. |
| Extensions | `services/extensions/sdk.py`: SDK 1.23, `TurboExtension`, `ExtensionContext`, ext permission/table namespace, supported core bridges | Evaluate packaging separately. Extension code cannot freely import core models; extension-first is not automatically low-conflict if required bridges and frontend surfaces are absent. |

Relevant current endpoints are `/api/v1/cards`, `/relations` (including `/bulk`), `/metamodel`, `/diagrams`, `/diagrams/{id}`, `/diagrams/{id}/cards`, `/diagrams/{id}/publish`, `/reports/dependencies`, `/reports/data-flow`, `/reports/impact`, `/settings/bootstrap`, and `/admin/workspace`. Data-model routes proposed elsewhere do not exist today.

### ArchiMate implementation and upstream history

V: commit `97f6585ef` (#1499, 8 December) added mapping columns through migration `186_archimate_mapping.py`, backend vocabulary validation in `services/archimate.py`, admin element/relation selectors, palette presets, DrawIO shapes/lines, notation persistence and transfer coverage. `frontend/src/lib/archimate.ts` contains matching element/relationship definitions. `features/diagrams/notation.ts::readDiagramNotation` accepts ArchiMate explicitly and defaults absent/unknown values to standard.

V: current `Dockerfile:131` pins DrawIO **v32.7.10**. ArchiMate code derives vocabulary from that release's ArchiMate 4 palette. This establishes what Turbo EA implements; it is not independent certification of conformance to an external standard. Mapping validation checks identifiers, not the full legality of every ArchiMate source/relationship/target combination.

V: commit `2d21ad067` (#1501) added coverage for ArchiMate paths missed by the mutation gate. Commit `70f046359` (#1503, 9 December) added dependency-view notation: generated SVG geometry, marker ends/patterns, decorated custom edges, fallback for unmapped relations, and parity tests with DrawIO. Key files: `ArchimateNodeShape.tsx`, `ldvArchimateEdges.ts`, `LdvArchimateMarkers.tsx`, `archimateSvg.ts`, `lib/archimateNodeShapes.ts`, `scripts/gen-archimate-icons.mjs`.

V: fork commit `c7e0655f1` adds `services/archimate_nora.py`, migration `1189_nora_archimate_elements_fork.py`, and tests. It fills null built-in mappings without overwriting administrator choices. DataAttribute → data-object and DataDomain → grouping are visual mappings, not proof that a data attribute is an ER entity or database column.

Conclusion: this is substantial **notation mapping and rendering reuse**, not a data modeling engine. ERDs additionally need row identity, ordered compound references, per-end optionality, identifying rules, editing commands and revision isolation. ArchiMate support does not remove those requirements.

### Persistence and integrity limitations

V: the general Diagram model has no semantic revision field or optimistic concurrency token. `DiagramEditor.tsx::saveDiagram` PATCHes presentation payload; routes persist arbitrary diagram data. Old migration names mentioning versions do not establish a current semantic version system. Existing public diagram sharing can intentionally expose rendered text even after private metadata is stripped (`sanitise_public_xml`); do not automatically publish modeling diagrams through this mechanism.

V: repository type keys on cards/relations are denormalized strings. General relation attributes can carry annotations but cannot alone enforce composite key membership, same-model revision scope, attribute existence, matching FK arity/types, or key nullability. Adding JSONB fields labeled PK/FK would create the appearance of correctness without these guarantees.

R: permit extensible annotations as data while treating relational modeling invariants as specialized domain rules. “Everything is metamodel data” should not mean configurable integrity semantics with no enforceable contract.

## Browser and UX findings

| Observation | Implication and confidence |
|---|---|
| B: navigation has Architecture → layers, Modelling (View Library, Diagrams, Business Processes), and Reference Models including Data | Add Data Models under Modelling, cross-linked from Data Layer. Avoid overloading “Reference Models” or hiding authoring in Reports. |
| B: inventory supports type, architecture state, lifecycle, attributes, relationships, stakeholders, search, saved views, export/import and Grid Edit | Good repository browsing; too much navigation for repeated attribute/key authoring. Use a model-scoped grid. Search control was observed; search correctness/performance was not benchmarked. |
| B: data card separates Current, Active and Draft; has Data Information and NORA Alignment sections; hierarchy and dependencies are separate | Preserve distinctions among architecture state, operational lifecycle and model publication. Collapse NORA fields into an optional mapping inspector. |
| B: Add Relation lists two Application verbs and two Data Vault verbs for the same endpoint types | Actual UX confirms multi-relation-type pairs. Do not deduplicate or infer semantics by pair. Clarify verb/direction when mapping EA context. |
| B: admin sees Edit All Fields, Add Relation, Create, Import/Export, and diagram Edit | Observed available actions only; role enforcement was assessed from source, not live negative tests. |
| B: gallery has search, sort, groups, favorites and three existing entries; viewer/editor shell loads | Reuse gallery conventions, with model status and revision metadata added. |
| B: both saved-diagram iframes show nested Turbo EA Dashboard instead of DrawIO; confirmed by screenshot | Canvas interactions, property panel, row rendering, save/load round-trip and live DrawIO ArchiMate could not be evaluated. `vite.config.ts` proxies only `/api`; missing `/drawio` serving is a plausible cause, not a proven deployment diagnosis. No fix attempted. |
| B: dependency view renders a card and exposes zoom, fit, expand, highlight, image export and notation options | React Flow visualization works independently of broken DrawIO. ArchiMate option was inspected without changing saved/display configuration. Rendering parity and usability remain source/test evidence. |
| U: narrow desktop screenshot (~947 CSS pixels), no phone/tablet or large graph tested | Dense inspector layouts need explicit responsive testing; do not infer large-model suitability from a one-node view. |

Creating and editing business records was intentionally not completed. The evaluation therefore does not claim live mutation validation or lossless save/reload. These limitations do not prevent selecting a semantic architecture, but they block final renderer sign-off.

## Requirements, priorities and gaps

Essential means a coherent first production release after POC, not everything in its first development increment. Advanced means a subsequent separately accepted release. Future means demand and separate approval required.

| Capability group | Essential | Advanced | Future / qualification |
|---|---|---|---|
| Conceptual | Entities, definitions, named relationships with end min/max, subject areas/domains, reuse/link EA business objects, capability/process links | Rich business rule catalog and cross-domain reuse workflows | Automated conceptual extraction |
| Logical | Entities/attributes with stable IDs; logical types, requiredness; ordered PK/candidate/alternate keys and FK mappings; optionality/cardinality; identifying/non-identifying relations; associative entities; validation | Inheritance/specialization with explicit total/disjoint rules; functional dependency capture and normalization guidance | Automated normalization cannot infer business dependencies reliably |
| Physical | Explicit mapping placeholders and read-only external links; no claim of physical authoring | Database/schema/table/column design, physical types, constraints, indexes, defaults, database properties; one selected dialect; metadata import and intended/observed comparison | Multi-dialect DDL, advanced vendor objects; direct database reverse engineering only if OpenMetadata cannot meet a validated need |
| Canvas | Drag/drop, attribute rows and handles, PK/FK badges, Crow's Foot, relationship inspector, zoom/pan/minimap, manual and basic automatic layout | Routing refinements, very large model virtualization | Unbounded full-schema canvas is not a goal |
| Editing | Shared canvas/grid commands, properties inspector, grouped undo/redo, safe copy/paste, model search, validation with focus links | Bulk refactoring, semantic merge assistance | Real-time collaborative editing |
| Repository | Multiple views of one model, explicit revisions, draft/published/archived, current/target axis, EA links, SVG/PNG and versioned JSON export | Baseline comparison, approval workflows, physical derivations | Branch merging and cross-model libraries |
| Engineering | No database execution | Deterministic reviewed DDL export for one dialect, reverse import via OpenMetadata snapshots | Automatic migration generation/deployment is a separate product decision |

Existing repository forms support portions of conceptual documentation. None of the inspected implementations establishes complete logical/physical model semantics. Basic undo in a drawing library must not be confused with undo of persisted semantic commands.

## Open-source reference evaluation

External snapshots checked on the evaluation date through repository metadata, source trees, selected raw source and README/package files. No tools were installed or run. This is focused source evaluation, not a comprehensive security audit. Pin and re-review the exact release and transitive license set before incorporation.

| Project / inspected snapshot | Evidence, useful learning | Suitability |
|---|---|---|
| [pgModeler](https://github.com/nullptrlabs/pgmodeler), `7d982ccc92e58ca2d820831cbc610798bce37a27`, GPL-3.0 | `libs/libcore/src/databasemodel.h` separates database object management and XML/SQL generation; FK visual customization is retained across relationship reconstruction. Strong PostgreSQL engineering reference. | C++/Qt desktop and PostgreSQL-specific; learn constraint/dependency handling. Do not embed or copy into the FSL application without compatibility review and any necessary permissions. |
| [DBeaver CE](https://github.com/dbeaver/dbeaver), `aec078132e7c71b0e418f5cf448165eb40e22764`, Apache-2.0 | `plugins/org.jkiss.dbeaver.model.erd/.../{ERDEntity,ERDAssociation,ERDDiagram}.java`; `org.jkiss.dbeaver.ui.editors.erd/.../CrowsFootDiagramNotation.java` derives decorations from PK constraints and association optionality. | Useful deployed-schema exploration and notation reference. Eclipse/Java UI is not a React engine. Do not attribute paid-edition engineering features to CE without verification. |
| [ERD Editor](https://github.com/dineug/erd-editor), `1cc0519a7f7d33d5223ca55d31f6ab4f5a022895`, MIT | Package version 5.1.1 exports editor/viewer/engine/peer/SVG entry points. Source tree has DrawRelationship, relationship rendering and browser tests. Package includes Konva, RxJS, ELK and its own rendering ecosystem; README describes SQL/DBML/GraphQL import and DDL/code export. | Strongest Option D comparator. Potential embeddable engine; must prove semantic adapter, accessible MUI shell, RTL, CSP/workers, serialization fidelity, controlled persistence and no competing source of truth. MIT does not prove transitive compatibility. |
| [drawDB](https://github.com/drawdb-io/drawdb), `5194e15b405d5b584dd09d3b613b7086b900ca33`, AGPL-3.0 | `src/components/EditorCanvas/Table.jsx` renders field rows/key icons; `Relationship.jsx` uses field pairs, composite geometry and cardinality glyphs. Good compact table/relationship editing reference; project offers SQL generation. | A React application rather than a drop-in domain engine. Its UI stack and persistence assumptions need adaptation. AGPL integration with FSL is a material gate; no source copying recommended. |
| [SchemaSpy](https://github.com/schemaspy/schemaspy), `408e05b7dfdfb8958061b07f101b8f57b451ea44`, LGPL-3.0 | Repository/README inspection: database documentation and generated relationship diagrams. | Useful read-only reverse-documentation reference, not an interactive design engine. Runtime and source internals were not deeply assessed. |

Learning from behavior, consuming a library, and incorporating source have different costs. Prefer independently specified semantics and UI requirements. Candidate integration must include SBOM, license notices, dependency/CVE review, offline behavior, CSP compatibility, malicious import tests, maintenance history and exit/export plan. No conclusion here constitutes legal clearance. Turbo EA's checked-in `LICENSE` is **FSL-1.1-MIT**, not presently blanket MIT; permissive future licensing must not be assumed to resolve current GPL/AGPL compatibility.

## OpenMetadata boundary and feasibility

E: the [OpenMetadata standards/API navigation](https://docs.open-metadata.org/v2.1.x/api-reference/sdk/openmetadata-standards) exposes technical assets, columns, lineage, teams, glossaries, classifications and versions. Its [table schema source](https://github.com/open-metadata/OpenMetadata/blob/main/openmetadata-spec/src/main/resources/json/schema/entity/data/table.json) contains columns and constraints. V: Turbo EA's `data_flow_service.py` explicitly describes the OpenMetadata connector as separate follow-up work; a focused source search found no implemented connector.

R: OpenMetadata owns observed technical structure, catalog stewardship/ownership, catalog classification/glossary terms and technical lineage. Turbo EA owns conceptual/logical intent, target physical specifications when introduced, model publication, EA mappings and transformation decisions. Database engines remain authoritative for actual deployed structures; OpenMetadata is an observed catalog with its own ingestion delay and coverage limits.

Import read-only selected metadata snapshots with provenance and timestamps; map logical entities/attributes to those assets. Do not overwrite designed definitions with a catalog refresh. Use connection identity plus asset UUID where available; retain FQN/version for display and change detection. Columns may require a table UUID + versioned column path mapping rather than an assumed immutable column UUID. Rename/delete/recreate must trigger reconciliation when identity cannot be proved.

Compare a published intended physical baseline to a timestamped observed snapshot. Distinguish “different”, “not collected”, “unsupported” and “stale”. No automatic deletion from a missing page, failed scan or inaccessible asset. No initial push API or database credentials inside Turbo EA. Details and API/security controls appear in the architecture document.

U: the user's OpenMetadata version, connectors, API schema, column identifiers, SSO policies, network accessibility and permissions were not provided or inspected. Some legacy documentation URLs redirect or fail; connector compatibility must be established against the installed instance, not “latest” documentation.

## Weighted architectural decision

Scoring: 1 poor, 3 feasible with material work, 5 strong. Weighted result = sum(weight × score)/100, maximum 5. Weights prioritize semantic correctness and sustainable operation, not initial speed. Scores are reasoned estimates, not benchmark measurements. C means reuse of shared platform and existing React Flow primitives, **not reuse of DrawIO XML as semantic storage**. B means a new standalone modeling renderer within Turbo EA. D uses ERD Editor as the most credible external candidate.

| Criterion | Weight | A extend DrawIO | B dedicated engine | C hybrid | D external engine |
|---|---:|---:|---:|---:|---:|
| Functional modeling suitability | 14 | 2 | 5 | 4 | 4 |
| Integrity and semantic/presentation separation | 14 | 2 | 5 | 5 | 3 |
| UX, accessibility and RTL control | 10 | 2 | 4 | 4 | 3 |
| Maintainability and total ownership cost | 12 | 2 | 2 | 4 | 3 |
| Platform consistency and upstream merge isolation | 10 | 2 | 3 | 4 | 3 |
| Performance and scalability potential | 8 | 3 | 3 | 3 | 3 |
| Security and authorization integration | 8 | 3 | 4 | 4 | 3 |
| Testability and regression isolation | 8 | 2 | 4 | 4 | 3 |
| Licensing and dependency compatibility | 6 | 4 | 4 | 4 | 3 |
| Migration and backward compatibility | 5 | 2 | 3 | 3 | 2 |
| Extensibility and vendor/dialect support | 5 | 2 | 4 | 4 | 4 |
| **Weighted / 5** | **100** | **2.28** | **3.81** | **4.01** | **3.14** |

A is penalized for mixed visual/repository sync, iframe coupling and missing semantic infrastructure, despite mature drawing interactions. B has maximal control but adds renderer, routing, selection and accessibility maintenance. C retains the same necessary domain work as B while using the already adopted canvas library; custom attribute handles and performance remain uncertain. D can accelerate physical ERD interactions but adds a second semantic schema, UI/runtime ecosystem and translation boundary. D is not rejected merely for being third party.

Sensitivity: B and C differ by only 0.20. If the POC lowers C's functional score from 4 to 3 and performance from 3 to 2, C becomes 3.79 and B leads. If an external adapter proves lossless and materially reduces ownership cost, rescore D. Licensing/security/integrity failures are exclusion gates regardless of total score. A “canvas-only DrawIO plus dedicated domain” variant is also a hybrid; compare it if row-port behavior is competitive.

## Recommendation, risks and unresolved decisions

R: a specialized **Data Models** workspace under Architecture, with a new semantic domain integrated into the existing repository. Keep DrawIO diagrams and dependency views intact. Share primitive libraries/services behind narrow adapters; do not turn the large dependency-view component into a universal editor.

| Risk | Response / decision owner |
|---|---|
| Duplicate EA DataObject and model entity identities | Architect approves explicit canonical concept mapping, many-to-many design realizations, no automatic card-per-column. |
| Whole-model save overwrites another user's work | Backend owner implements revision preconditions, atomic commands and conflict UI before pilot. |
| External refresh silently changes approved intent | Integration owner separates observed snapshots and design revisions; explicit adoption only. |
| Incorrect FK/DDL gives false assurance | Data architect defines ordered key/type rules; dialect capability matrix; no execution. |
| Transfer loses IDs or embeds old card UUIDs | Persistence owner registers all sections, references, JSON remapping and import collision policy; restore rehearsal. |
| Upstream merge churn | Module boundary and adapter tests; refresh baseline before approved POC; core vs extension packaging ADR. |
| Large schemas overwhelm canvas | Model-scoped views, detail-on-demand and bounded loads; POC budgets below. |
| Sensitive names leak through SVG, thumbnails or public diagrams | Scope all exports and caches, private by default, no inherited public publishing. |

Open decisions: target DB dialect and version; model ownership/approval roles; whether entities can be reused across model aggregates; policy for cross-model FK references (recommend disallow initially); exact EA card mapping for domain/database/physical object types; installed OpenMetadata contract; retention and backup requirements; core-module versus SDK extension packaging; representative maximum sizes; final renderer after POC.

These documents propose a direction, not production readiness. Review [architecture](DataModelDesignerArchitecture.md), [UX](DataModelDesignerUX.md), [POC](DataModelDesignerPOC.md), and [workplan](DataModelDesignerWorkplan.md) before authorizing isolated implementation.
