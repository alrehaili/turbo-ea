# GFSA Enterprise Architecture Metamodel — Current-State Assessment

**Status: Accepted current-state baseline — independently reviewed and accepted by the user on 20 December 2026.**

Acceptance does not approve the existing metamodel or authorize software, database, configuration, or deployment changes.

**Assessment date:** 20 December 2026.

**Scope:** current-state verification and constraints only. No target metamodel, domain design, implementation authorization, or approved decisions.

## 1. Executive assessment

The fork already provides substantial architecture functionality. Its main limitation is the disconnect between a large configured catalogue, the information architects can maintain through visible types, and the specific keys and paths used by analyses. Adding more cards before resolving these semantics would increase maintenance without establishing decision value.

The immediate baseline issue is deployment drift: the checkout is **2.78.0**, but the running backend is **2.77.0**. Both running application images identify revision `be2a999b86329cd80319e75295ffbe946638edb2`; the checkout is `e89c5dd10`. Merged corrections must therefore be distinguished from deployed behavior. No deployment was performed.

The most significant verified concerns are:

1. **Hidden information remains structurally important:** 118 active cards occupy hidden types; 52 relationship definitions touch hidden types. Technology Standards specifically depends on hidden `ITComponent` and `TechCategory`.
2. **Impact coverage is incomplete by configuration:** 200 of 280 relationship definitions have unassessed propagation. Directed impact deliberately does not traverse them.
3. **Definitions and information quality need attention:** none of the 486 configured fields has description/help guidance; three fields are required, and no card type enables either configured approval field-completeness or minimum-quality gates.
4. **All three active calculations have stored errors:** their formulas refer to names outside the evaluator's documented context. This is verified configuration failure, not proof that the entire calculation engine is defective.
5. **Some modeling distinctions are weak:** application functions have no custom attributes or direct process/service coverage relations; enterprise data domains are hidden while conceptual modeling has no domain role configured. Several technology and application reference concepts remain free text.
6. **Integrity behavior is not uniform:** source inspection shows different cardinality enforcement between single and bulk relationship creation. This requires software consideration before relying on target cardinalities.

These findings justify a focused domain review, starting with Business Architecture. They do not justify automatically restoring every hidden type or replacing the NORA profile.

## 2. Evidence, method, and boundaries

### Evidence hierarchy

| Evidence | Use and confidence |
|---|---|
| Live PostgreSQL reads, 20 December | Primary for configured types, fields, relationships, roles, calculations, counts, viewpoint status, report/dashboard register, and modeling roles |
| Live `GET /api/health` and Docker image revision labels | Primary for running backend version and application image identity; frontend displayed version was not independently read |
| Current checkout | Primary for future compatibility constraints, with deployed differences explicitly identified |
| Chrome, authenticated existing session | Fresh inspection of Data Models, Conceptual Modelling Roles, Inventory, and an Objective card with relations and dependency graph |
| Existing metamodel JSON/XLSX export, 19 December | Reused detailed dictionary and dependency catalogue, checked against fresh live counts and field signatures |
| Existing assessment and correction evidence | Prior workflow observations; not represented as freshly repeated acceptance tests |

Database access used SQLAlchemy SELECT expressions through the existing backend container, without starting the application or importing its startup lifecycle. Connections set PostgreSQL `default_transaction_read_only=on`; the aggregate snapshot used REPEATABLE READ and confirmed `transaction_read_only=on`. A second read-only connection retrieved field schemas. No credentials, users, inventory record payloads, or secret settings were exported into the assessment. The evidence file contains aggregate counts, metamodel summaries, role type keys, and calculation error/formula configuration.

Fresh evidence: [current-state-evidence.json](current-state-evidence.json). Its `snapshot` timestamp identifies the aggregate read. Field schemas are nested under sections; **486 is the leaf-field count**, not the 111 section containers.

Reused material:

- [Existing metamodel JSON](../../Metamodel-Export/Metamodel-Current-State.json) and [XLSX](../../Metamodel-Export/Metamodel-Current-State.xlsx): full attributes, allowed values, subtype definitions, relationship meanings, roles and dependencies.
- [Previous end-to-end assessment](../../TurboEA-End-to-End-Assessment.md), [summary](../../TurboEA-Assessment-Summary.md), [findings](../../TurboEA-Assessment-Findings.md), and [correction results](../../TurboEA-Assessment-Correction-Results.md).
- [NORA metamodel plan](../../noraPlanMeta.md), [NORA readiness](../../NORAreadiness.md), [viewpoint comparison](../../NORA_DGA_Viewpoints_vs_Turbo_EA.md), and [conceptual modeling handover](../../ConceptualDataModel-Handover.md).
- [Executive dashboard assessment](../executive-dashboard-assessment/README.md) and local NORA inventory workbooks under `NORA/`.

No exhaustive repository audit, write-based workflow testing, scan execution, seeds, migrations, settings changes, service restart, source edits, commit, push, or release was performed. Browser reads can cause normal application telemetry; no application mutation was intentionally invoked. Positive independent approval, cross-user authorization, live integration health, and external Finance/PMO truth were not revalidated.

### Framework evidence boundary

The repository's NORA profile and local worksheets establish **implementation mapping**, not statutory applicability. This Stage 0 makes no claim that every implemented card or attribute is mandated by DGA. Exact official version, clause applicability, mandatory evidence, and reference recommendations remain unverified for the later compliance mapping. No regulatory deletion or compliance sign-off is proposed.

## 3. Verified live baseline

| Component | Previous export | Fresh observation |
|---|---:|---:|
| Architecture layers | 7 | 7 |
| Card types | 64 | 64 |
| Visible / hidden types | 48 / 16 | 48 / 16 |
| Subtypes | 96 | 96 |
| Custom fields | 486 | 486 |
| Field option entries | 479 | 479 |
| Fields with description or help | 0 | 0 |
| Required custom fields | — | 3 |
| Relationship types | 280 | 280 |
| Relationship attributes | 31 | 31 |
| Relationship types touching hidden types | 52 | 52 |
| Stakeholder role definitions | 135 | 135 |
| Calculated fields | 3 | 3 active, each with stored error |
| Viewpoints | 67 | 67; all registry status `available` |
| Saved reports | 45 | 45 |
| Dashboard definitions | 3 | 3, none hidden |
| Static dependency links | 484 | Reused export analysis; not a fresh complete scan |
| Inventory cards / relation rows | — | 483 / 992 |

All 483 cards in the grouped snapshot have status ACTIVE. These numbers include demonstration and QA content. They establish technical exposure, not organizational adoption, completeness, or GFSA production coverage.

Fresh ordered field signatures `(key, data type, required)` match the previous export for all 64 types. Option-entry totals also match, but a full semantic comparison of every localized option label, permission, stored report configuration, and dashboard widget was not repeated. Do not treat matching totals as a byte-for-byte configuration audit.

Active framework is `nora`; applied profile version is **22**, matching the source profile constant. Prior export records migration head `1194`; this Stage 0 did not independently reread the migration ledger.

### Visibility and overlapping vocabularies

| Hidden type with active cards | Cards | Main review concern |
|---|---:|---|
| ITComponent | 32 | Product/version, application stack, standards and lifecycle dependencies |
| Organization | 28 | OrganizationalUnit overlap; existing ownership/usage links still target this vocabulary |
| BusinessContext | 18 | Context distinct from government service; avoid name-based consolidation |
| TechCategory | 16 | Standards categorization and compliance path |
| Provider | 15 | ServiceProvider and contractor/vendor distinctions |
| Journey | 5 | BeneficiaryJourney overlap and old application links |
| Platform | 4 | Shared platform identity and cross-application reuse |
| **Total** | **118** | Hiding is not migration, retirement, or deletion |

Other hidden types: `SecurityFunction`, `Location`, `BeneficiaryPersona`, `Mandate`, `DataDomain`, `DataProduct`, `DataDictionary`, `DataTerm`, `JourneyImprovement`. They have no active records in the snapshot. Their absence does not establish that the concepts are unnecessary.

Only `Beneficiary`, `ApplicationModule`, and `ApplicationFunction` have zero custom fields among visible types. A zero-custom-field type still has shared name, description, lifecycle, state, approval and stakeholder functionality. Its usefulness depends on relations and the decisions it supports.

There is one same-ordered-pair group with multiple relationship types: BusinessProcess → BusinessProcess (`relProcessSuccessor`, `relProcessDependency`, `relProcessCalls`). These are not duplicates merely because endpoints match. Conversely, reverse pairs such as Application → DataObject and DataObject → Application warrant semantic review even though they are different ordered pairs.

### Fields, quality, roles, and calculations

Required fields are Application `businessCriticality`, Application `timeModel`, and BusinessProcess `processType`. Requiring TIME without an explicit assessment context is a review concern, not an approved change. None of the 64 types activates `approval_requires_fields` or `approval_min_data_quality`. This does not mean the separate ARB or publication workflows lack approval controls.

The 135 stakeholder definitions are per-card-type roles with permission effects, not 135 organization-wide job positions. The authoritative table is `stakeholder_role_definitions`; the older `card_types.stakeholder_roles` JSON list also exists. Review must distinguish accountability, editing rights, passive observation, and organizational ownership. Do not consolidate roles by label alone.

| Active calculation | Stored error | Assessment classification |
|---|---|---|
| Capability Coverage | Unknown name `related_applications` | Formula/context mismatch |
| Risk Exposure Score | Unknown name `related_risks` | Formula/context mismatch; numeric aggregation semantics also need review |
| Application Total Annual Cost | Unknown name `attributes` | Formula/context mismatch |

Stored last-run timestamps are 19 December. Calculations were not executed during this review; stale errors are not a fresh execution result. Source `calculation_engine.py::base_context_roots` exposes `data`, `relations`, `relation_count`, hierarchy and PPM roots, rather than these names. Fixing syntax alone would not establish that coverage, risk exposure, or annual cost is a valid management metric.

### Relationship constraints and analysis semantics

Configured cardinalities: **197 `n:m`, 36 `1:n`, 47 `n:1`**. No source or target relationship end is configured mandatory. Cardinality does not by itself establish minimum completeness.

Impact propagation: **200 unassessed, 45 none/context-only, 15 source-to-target, 14 target-to-source, 6 both**. Unassessed and context-only are materially different. A dependency picture can show a connection that directed impact deliberately excludes.

## 4. Practical observations and major concerns

| ID | Verified finding / assessment implication | Category | Preliminary priority |
|---|---|---|---|
| B01 | Checkout 2.78.0, deployed backend 2.77.0. Prior fixes cannot be assumed present live. | Deployment state | Essential |
| B02 | Hidden types retain 118 cards and 52 relationship definitions. Chrome explicitly warned that three related cards were hidden on the sampled Objective. | Configuration and continuity | Essential |
| B03 | Standards scan uses Application → ITComponent → TechCategory, with visibility cuts. Hiding either technology type can remove assessable paths; zero violations is not proof of compliance. | Configuration/feature contract | Essential |
| B04 | 200 propagation definitions unassessed. Impact completeness depends on type semantics and populated paths, not merely relation count. | Configuration | Essential |
| B05 | 486 fields have no guidance, making interpretation, source ownership, and consistent maintenance difficult. Current software supports field help. | Configuration | Essential |
| B06 | Three calculations have stored errors; formula roots do not match evaluator context. | Configuration failure; broader engine defect not established | Essential |
| B07 | Single and bulk relationship creation do not apply identical cardinality guards; bulk helper also does not explicitly constrain `n:1`. | Source-verified software concern; no new mutation reproduction | Essential |
| B08 | Application retains free-text `developmentTechnology`, `productName`, `contractor`, `authenticationMethod`, `rto`, `rpo`. Free text weakens normalization and comparable analysis. | Design hypothesis backed by schema | Recommended |
| B09 | ApplicationFunction relates to modules, interfaces and security elements, but lacks direct process/GovService coverage relations. Zero function/module fields are confirmed. | Modeling gap candidate | Recommended |
| B10 | Concept/domain/context separation exists, but domain role is empty and DataDomain hidden. Model-local groups are intentionally not enterprise data domains. | Configuration and ownership decision | Recommended |
| B11 | All viewpoint registry rows say available; this describes availability, not populated artifacts, approved evidence, or formal conformance. | Interpretation/governance | Essential |
| B12 | No type enables approval completeness/quality policy; semantic ownership and authoritative evidence remain organizational requirements. | Configuration/process | Recommended |

### Browser interaction and existing strengths

Fresh Chrome inspection confirmed navigable inventory and card relations, a visible dependency graph, data-quality and approval indicators, lifecycle and hierarchy sections, and separate stakeholder/ADR/history tabs. The sampled Objective was approved with 57% quality and empty NORA fields, illustrating why approval, completeness, and framework evidence must be interpreted separately. This is a sample observation, not an organization-wide quality conclusion.

Data Models displayed nine models including sample and QA records, conceptual/logical/physical kinds, published and draft states, and an Observed catalog model clearly distinguished from approved design. Conceptual Modelling Roles showed DataObject as concept, five EA context types, no domain types, and ten eligible discovery relationships. No Apply action was taken.

The earlier end-to-end assessment provides substantive workflow evidence for project reviews, impact, scenarios, roadmaps, OpenMetadata, publication, NORA evidence and executive reporting. It found independent approval and source-evidence limits; those remain limits of the reused evidence. This Stage 0 did not repeat every report, dashboard, Standards/Radar/Exceptions page, or create/edit dialog. Source and prior observations cover these areas provisionally; no new end-to-end pass is claimed.

### Corrections merged in 2.78.0

The correction report records fixes for delivery containers counted as gaps, cross-model link authoring, native-type publication warnings, governance headline rendering, compliance unavailable-state labeling, radar rendering and evidence-population labeling. The source contains these changes; the running images predate them. These are existing documented software defects/corrections, not new metamodel requirements. Cost reconciliation, delivery-data freshness, approval evidence and applicable framework conformance remain data/process concerns. Reuse the correction report rather than opening duplicate findings.

## 5. Significant implementation dependencies

References below refer to the current checkout. The named source contracts were inspected; this is a focused dependency map, not a complete static-analysis guarantee.

| Area | Actual source reference / symbol | Constraint on future design |
|---|---|---|
| Configurable types | [`CardType`](../../backend/app/models/card_type.py), [`RelationType`](../../backend/app/models/relation_type.py) | Labels, sections, fields, subtypes, visibility, roles, relation attributes and impact are data; changing a label does not rename a stable key |
| NORA profile lifecycle | [`nora_profile.py`](../../backend/app/services/nora_profile.py), `NORA_PROFILE_VERSION` line 117, `NORA_HIDDEN_TYPE_KEYS` line 158, `apply_nora_profile` line 8682, `ensure_framework_profile` line 9256 | Profile upgrades can reapply defaults and visibility. A lasting GFSA configuration must account for profile maintenance behavior |
| Built-in editing/help | [`metamodel.py`](../../backend/app/api/v1/metamodel.py), field-help handling around line 466, built-in merge around line 830, `create_relation_type` around line 1950 | Built-in definitions have editing protections. Configuration capability does not imply every built-in key/type property is freely mutable |
| Cardinality | [`relations.py::_require_cardinality_room`](../../backend/app/api/v1/relations.py#L550), `apply_relation_operations` | Single-create lacks the same guard, and bulk explicitly checks 1:1/1:n. Target cardinalities need consistent write-path verification |
| Directed impact | [`impact_semantics.py`](../../backend/app/services/impact_semantics.py), `DEFAULT_PROPAGATION`, `propagates` line 119 | Unassessed links are counted but not traversed. New relation types need explicit meaning and propagation |
| Standards/Radar | [`tech_standards_scan.py`](../../backend/app/services/tech_standards_scan.py), `REL_APP_TO_ITC`, `REL_ITC_TO_TECHCAT`, `ASSESSED_TYPES`, `assess_standard_compliance` line 191 | Technology product/category redesign can break the exact compliance chain. Existing scanner is not a generic arbitrary-NORA-technology assessment |
| Standards permissions/workflow | [`tech_standards.py`](../../backend/app/api/v1/tech_standards.py), `compliance_scan` line 398, exception handlers | Dedicated catalogue/exception workspace already exists; avoid duplicating its records as generic cards |
| Other compliance scanning | [`compliance_scanner.py::load_scan_targets`](../../backend/app/services/compliance_scanner.py#L134) | Broader scanner reads Application and infrastructure type keys plus vendor/product/version attributes. It is separate from Standards Radar compliance |
| Calculation context | [`calculation_engine.py::base_context_roots`](../../backend/app/services/calculation_engine.py#L485), `compose_context`, `validate_formula` | Formula contracts include stable field/relation keys. Current failed formulas do not establish a need for new card types |
| Shared card state | [`Card`](../../backend/app/models/card.py) | Current/transition/target, change_type and successor_id are shared columns, not new custom fields or separate card types |
| Gaps/roadmaps/AI signals | [`gap_scope.py`](../../backend/app/services/gap_scope.py), `DELIVERY_CONTAINER_TYPES`, `DELIVERING_TYPE`; [`nora_authoring.py::_landscape_signals`](../../backend/app/services/nora_authoring.py#L30) | Corrected source treats Initiative as deliverer and excludes Initiative/Project as changes. Replacing delivery vocabulary requires code consideration |
| NORA program/readiness | [`nora_program.py`](../../backend/app/api/v1/nora_program.py), KPI aggregation around line 194; [`nora_program` service](../../backend/app/services/nora_program.py) | Registry, approval, maturity and deliverables are distinct signals; inventory totals cannot demonstrate DGA conformance |
| Conceptual modeling roles | [`data_model/roles.py`](../../backend/app/services/data_model/roles.py), `DEFAULT_ROLES`, `effective` | Role registry explicitly filters hidden types; context is not promoted to data entity. Domain restoration alone does not establish enterprise ownership |
| Model traceability | [`data_model/semantic.py`](../../backend/app/services/data_model/semantic.py), `LINK_KINDS` / semantic validation; [`CrossModelLinkDialog.tsx`](../../frontend/src/features/data-models/CrossModelLinkDialog.tsx) | Conceptual/logical/physical links and published revision semantics are specialized model data, not just card relations; UI correction is not deployed |
| Metadata integration | [`catalog/openmetadata/adapter.py::adapt_table`](../../backend/app/services/catalog/openmetadata/adapter.py#L58), [`client.py`](../../backend/app/services/catalog/openmetadata/client.py) | External table/column/FK metadata has its own identity and provenance; technical reverse engineering is not proof of business lineage |
| AI authoring | [`ai_service.py`](../../backend/app/services/ai_service.py), type-specific context around line 246; NORA authoring signals above | Type/attribute contracts constrain suggestions. AI outputs do not replace approved metamodel definitions or accountable stewardship |
| Approval policies | [`approval_gate.py::evaluate`](../../backend/app/services/approval_gate.py#L144), `approval_blockers` | Configured gates can strengthen artifact readiness; separate from independent ARB decisions and model publication |
| Export/import | [`workspace_io/exporter.py`](../../backend/app/services/workspace_io/exporter.py), [`schema.py`](../../backend/app/services/workspace_io/schema.py), [`sections.py`](../../backend/app/services/workspace_io/sections.py); [`migration/sources/nora_xlsx`](../../backend/app/services/migration/sources/nora_xlsx/) | Stable references, type keys, FK remapping, secrets and specialized module sections constrain consolidation; hidden data must not silently disappear |
| Roles and security | [`StakeholderRoleDefinition`](../../backend/app/models/stakeholder_role_definition.py), [`core/permissions.py`](../../backend/app/core/permissions.py), relation mutation permission calls around lines 313/356 | Renaming or consolidating roles can affect permissions and quality. Data ownership and RBAC are different concerns |

Saved-report and widget configurations also embed type, field and relation keys. The prior export inventories 484 dependency links across viewpoints, saved reports, dashboards and 78 scanned built-in report routes. That static scan explicitly does not follow every imported constant or dynamic dependency; it must not be used as an exhaustive deletion-safety test.

### Live configuration versus defaults

The NORA profile source is unchanged between deployed revision and checkout. The prior export documents 17 override rows, including Pillar label/hierarchy/style, Persona missing `personaGoals`/`demographicInfo`, BeneficiaryJourney missing `journeyStage`/`persona`, and absent `direction` on `relAppToDataExchange`. Fresh field-key/type/required signatures match that export; live Pillar label is still `Pillar`. Styling, all subtype properties, and every override were not individually revalidated. These differences are not automatically defects: some may be intentional customizations or accumulated profile evolution.

Current source additions since deployment include the corrected Standards assessment wrapper; do not attribute its improved display semantics to the live UI. Likewise, changing a seed does not necessarily update existing rows, while a profile-version upgrade can reapply selected definitions. Configuration redesign needs both behaviors understood before later implementation planning.

## 6. Acceptance-scenario readiness

These are Stage 0 judgments based on fresh schema/source review and explicitly reused scenario evidence, not newly executed acceptance results.

| Scenario | Existing foundation | Main unresolved condition |
|---|---|---|
| Assess digital project | Alignment, review/ARB, risks, ADR and delivery context exist | Independent approval, authoritative requirements, evidence and relationship completeness |
| Replace application | Dependency/impact, scenarios, states, successor, gaps and roadmap exist | Unassessed propagation, hidden technology dependencies, replacement-versus-lineage distinction, deployed gap defect |
| Conceptual → logical → physical → metadata | Separate model kinds, revisioning, inventory trace and OpenMetadata adapter exist | Empty domain role, correct entity/context boundaries, explicit cross-model links; authoring fix is undeployed |
| Prepare DGA evidence | View library, program deliverables, maturity and evidence packs exist | Applicable official requirements, substantive approved artifacts and population scope; available renderer is insufficient |
| Report EA value to CEO | Executive metrics, governance, benefits and delivery mechanisms exist | Source reconciliation, freshness, independent verification, benefits attribution and undeployed headline fix |
| Duplicate functionality | Capability/application relations and module/function vocabulary exist | Functional granularity and process/service coverage semantics are insufficiently connected |
| Obsolete/noncompliant technology | Product lifecycle and Standards/Exceptions foundations exist | Hidden scanner chain and normalized product/version identity; coverage must accompany compliance |
| Capability coverage | Application/capability relations and reports exist | Coverage calculation currently errors; link presence alone does not establish adequate functional coverage |
| Cross-domain change effects | Relation graph and directed impact exist | Explicit propagation, visibility and authoritative maintained paths across all affected domains |

## 7. Ownership boundaries to validate in domain review

These are working boundaries from the user's stated operating model, not newly verified integration contracts or approved detailed design.

| Information category | Authoritative function/system | Turbo EA responsibility |
|---|---|---|
| Organization, mandate, business service/process | Authorized business owners and official organizational records | Architecture representation and accountable references |
| Capability maps and architecture assessments | EA with business owners | Cross-domain assessment, target alignment and governed artifacts |
| Technical metadata, classifications, stewardship, lineage | Data Office / OpenMetadata | Reference technical assets and enterprise concepts; avoid manual recreation |
| Runtime infrastructure and deployed instances | IT operational systems / CMDB | Architecture-significant dependencies, lifecycle exposure and links |
| Delivery execution, tasks, operational progress | PMO/project platforms and Digital Work | Delivery trace, architecture conditions and relevant progress references |
| Architecture decisions, standards exceptions, target designs | Authorized architecture governance bodies in Turbo EA | Decision record, rationale, approval and impact evidence |
| Security control operation and cyber compliance | Cybersecurity/GRC owners and their platforms | Architecture requirements, dependencies, design risks and decision references |
| Cost, strategic KPI actuals, realized benefits | Finance, strategy and accountable benefit owners | Comparable architecture analysis with source, period and verification status |

## 8. Review priorities and stop point

**Essential:** accept the version distinction; resolve semantics of hidden dependencies, assessed impact, calculations, field definitions and cardinality before relying on critical analysis. This is a review priority, not authorization to deploy or repair.

**Recommended:** evaluate maintenance ownership, application function coverage, technology identity and enterprise data-domain boundaries in their scheduled domain reviews. Prefer making existing capabilities usable over increasing catalogue size.

**Optional/deferred:** additional specialized cards, expanded viewpoints and new automations until a named decision, maintainer, source and consumer justify them.

No changes are approved. No restoration, consolidation, retirement or addition is decided. No implementation plan has been created. The next authorized review, after Stage 0 approval, is **Business Architecture only**. Subsequent domains remain unopened.

## Appendix A. Configured card catalogue

The following table is generated from the fresh live summary. Full field values and relationship dictionaries remain in the reused export; this avoids duplicating that large dictionary in Stage 0.

| Layer | Type key | Visibility | Fields | Subtypes | Active cards |
|---|---|---|---:|---:|---:|
| Application | `Application` | Visible | 29 | 4 | 59 |
| Application | `ApplicationFunction` | Visible | 0 | 0 | 0 |
| Application | `ApplicationModule` | Visible | 0 | 0 | 0 |
| Application | `Interface` | Visible | 12 | 3 | 33 |
| Beneficiary Experience | `Beneficiary` | Visible | 0 | 4 | 0 |
| Beneficiary Experience | `BeneficiaryJourney` | Visible | 7 | 2 | 0 |
| Beneficiary Experience | `Channel` | Visible | 2 | 0 | 0 |
| Beneficiary Experience | `Persona` | Visible | 5 | 4 | 5 |
| Beneficiary Experience | `Phase` | Visible | 1 | 0 | 0 |
| Beneficiary Experience | `Step` | Visible | 7 | 0 | 0 |
| Business | `Activity` | Visible | 5 | 0 | 0 |
| Business | `BeneficiaryPersona` | Hidden | 1 | 0 | 0 |
| Business | `BusinessCapability` | Visible | 9 | 0 | 90 |
| Business | `BusinessContext` | Hidden | 5 | 5 | 18 |
| Business | `BusinessProcess` | Visible | 16 | 4 | 43 |
| Business | `GovService` | Visible | 22 | 2 | 0 |
| Business | `Journey` | Hidden | 5 | 3 | 5 |
| Business | `JourneyImprovement` | Hidden | 1 | 0 | 0 |
| Business | `Mandate` | Hidden | 0 | 0 | 0 |
| Business | `ModelTemplate` | Visible | 3 | 2 | 0 |
| Business | `Organization` | Hidden | 5 | 9 | 28 |
| Business | `OrganizationalUnit` | Visible | 5 | 0 | 0 |
| Business | `Policy` | Visible | 8 | 2 | 0 |
| Business | `Position` | Visible | 3 | 3 | 0 |
| Business | `ProcessesGroup` | Visible | 2 | 0 | 0 |
| Business | `Product` | Visible | 4 | 0 | 0 |
| Business | `Role` | Visible | 1 | 0 | 0 |
| Business | `ServiceProvider` | Visible | 7 | 0 | 0 |
| Data | `DataAttribute` | Visible | 17 | 0 | 76 |
| Data | `DataDictionary` | Hidden | 1 | 0 | 0 |
| Data | `DataDomain` | Hidden | 5 | 0 | 0 |
| Data | `DataExchange` | Visible | 5 | 0 | 0 |
| Data | `DataObject` | Visible | 17 | 0 | 15 |
| Data | `DataProduct` | Hidden | 4 | 0 | 0 |
| Data | `DataTerm` | Hidden | 2 | 0 | 0 |
| Data | `DataVault` | Visible | 3 | 5 | 0 |
| Security | `SecurityControl` | Visible | 4 | 0 | 0 |
| Security | `SecurityFunction` | Hidden | 1 | 3 | 0 |
| Security | `SecurityHardware` | Visible | 12 | 0 | 0 |
| Security | `SecurityService` | Visible | 7 | 3 | 0 |
| Security | `SecuritySoftware` | Visible | 10 | 0 | 0 |
| Strategy | `Initiative` | Visible | 17 | 4 | 24 |
| Strategy | `KPI` | Visible | 14 | 0 | 11 |
| Strategy | `Mission` | Visible | 2 | 0 | 0 |
| Strategy | `Objective` | Visible | 6 | 1 | 9 |
| Strategy | `Pillar` | Visible | 3 | 0 | 0 |
| Strategy | `Platform` | Hidden | 1 | 2 | 4 |
| Strategy | `Project` | Visible | 13 | 0 | 0 |
| Strategy | `Vision` | Visible | 2 | 0 | 0 |
| Technology | `ContainerizationEngine` | Visible | 10 | 0 | 0 |
| Technology | `Datacenter` | Visible | 9 | 4 | 0 |
| Technology | `ITComponent` | Hidden | 37 | 22 | 32 |
| Technology | `InfrastructureManagementTool` | Visible | 9 | 0 | 0 |
| Technology | `InfrastructureService` | Visible | 10 | 0 | 0 |
| Technology | `License` | Visible | 9 | 0 | 0 |
| Technology | `Location` | Hidden | 1 | 0 | 0 |
| Technology | `NetworkCircuit` | Visible | 10 | 3 | 0 |
| Technology | `NetworkDevice` | Visible | 13 | 0 | 0 |
| Technology | `PeripheralDevice` | Visible | 12 | 0 | 0 |
| Technology | `PhysicalHost` | Visible | 18 | 0 | 0 |
| Technology | `Provider` | Hidden | 7 | 0 | 15 |
| Technology | `Server` | Visible | 18 | 2 | 0 |
| Technology | `Storage` | Visible | 11 | 0 | 0 |
| Technology | `TechCategory` | Hidden | 1 | 0 | 16 |
