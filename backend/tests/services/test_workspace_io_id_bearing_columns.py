"""Every blob a workspace transfer copies has been asked "do you hold an id?" (#1246).

The generic entity engine copies a JSON, text or asset column verbatim by
introspection. That is what let a diagram's ``cardId`` attributes travel to
another instance unchanged: nothing ever asked whether the column held an
instance-local card, relation or tag id. This guard asks it of every such
column — either the section declares it in ``id_bearing_columns`` with a
``rewrite`` (see ``workspace_io/remap.py``), or it is listed below with the
reason it holds none. A new column, or a new section, fails here until someone
has answered.
"""

from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from app.services.workspace_io.sections import ENTITY_SECTIONS

PROSE = "free text a person typed"
DISPLAY = "display names / labels, not ids"
PICTURE = "a rendered picture; regenerated on the next save"
KEYS = "metamodel keys (types, fields, roles, options), not ids"
BINARY = "uploaded file bytes"
# [FORK] benefits / implementation evidence: module row ids, kept on import.
MODULE_IDS = "ids of module rows, which keep their primary keys on import"
ENUM = "a fixed status / category value stored as text"
CATALOG = "what an external data catalog reported (names, versions, its own ids), no Turbo EA id"

ID_FREE_COLUMNS: dict[tuple[str, str], str] = {
    # Data Model Designer: definitions are prose; a view's elements and a
    # revision's view snapshots map entity ids (module rows, kept on import).
    ("DataModels", "description"): PROSE,
    ("DataModelEntities", "definition"): PROSE,
    ("DataModelAttributes", "definition"): PROSE,
    ("DataModelTraces", "rationale"): PROSE,
    ("DataModelGroups", "description"): PROSE,
    ("DataModelConceptRelationships", "definition"): PROSE,
    ("DataModelEntities", "source_ref"): CATALOG,
    ("DataModelAttributes", "physical"): CATALOG,
    ("DataModelKeys", "source_ref"): CATALOG,
    ("DataModelRelationships", "source_ref"): CATALOG,
    ("DataModelObservations", "scope"): CATALOG,
    ("DataModelObservations", "source_versions"): CATALOG,
    ("DataModelObservations", "snapshot"): CATALOG,
    ("DataModelObservations", "findings"): CATALOG,
    ("DataModelObservations", "unsupported"): CATALOG,
    ("DataModelViews", "elements"): MODULE_IDS,
    ("DataModelRevisions", "views"): MODULE_IDS,
    # Fork blob audit (2026-10-25): prose stays prose, including evidence URLs.
    # Structured executable/scoping fields are declared on their sections.
    ("AdmWorkspaces", "description"): PROSE,
    ("AdmPhases", "approval_comment"): PROSE,
    ("AdmPhases", "approval_override_reason"): PROSE,
    ("AdmPhases", "description"): PROSE,
    ("AdmPhases", "gate_notes"): PROSE,
    ("AdmPhases", "notes"): PROSE,
    ("AdmPhaseArtefacts", "notes"): PROSE,
    ("AdmPhaseArtefacts", "waived_reason"): PROSE,
    ("Roadmaps", "description"): PROSE,
    ("RationalizationAssessments", "description"): PROSE,
    ("AssessmentDecisions", "notes"): PROSE,
    ("AssessmentDecisions", "rationale"): PROSE,
    ("RationalizationHistory", "changes"): "changed plain values; never ids",
    ("AssessmentDecisions", "risk_note"): PROSE,
    ("TechStandards", "description"): PROSE,
    ("TechStandards", "rationale"): PROSE,
    ("StandardExceptions", "compensating_controls"): PROSE,
    ("StandardExceptions", "justification"): PROSE,
    ("StandardExceptions", "remediation_evidence"): PROSE,
    ("StandardExceptions", "withdrawal_reason"): PROSE,
    # Document / file-attachment ids (+ a name snapshot): module rows keep their PKs.
    ("StandardExceptions", "remediation_evidence_refs"): MODULE_IDS,
    # Verifier's prose + the confirmed evidence refs (document / file ids, kept on import).
    ("StandardExceptions", "remediation_attestation"): MODULE_IDS,
    ("GovernanceTransitions", "reason"): PROSE,
    ("EaProgramDeliverables", "description"): PROSE,
    ("EaProgramDeliverables", "evidence"): "human-entered evidence notes/URLs, not executable refs",
    ("EaRequirements", "description"): PROSE,
    ("EaRequirements", "expected_outcome"): PROSE,
    ("ImprovementOpportunities", "description"): PROSE,
    ("SwotEntries", "text"): PROSE,
    ("MaturityDimensions", "description"): PROSE,
    ("MaturityAssessments", "notes"): PROSE,
    (
        "MaturityDimensionScores",
        "evidence",
    ): "human-entered evidence notes/URLs, not executable refs",
    ("MaturityDimensionScores", "notes"): PROSE,
    ("NoraPlateaus", "description"): PROSE,
    ("NoraSegments", "description"): PROSE,
    ("NoraSegments", "related_type_keys"): KEYS,
    ("ReferenceModels", "description"): PROSE,
    ("ReferenceModels", "narrative"): PROSE,
    ("ReferenceModelItems", "description"): PROSE,
    ("ReferenceModelMappings", "rationale"): PROSE,
    ("ReferenceModelVersions", "change_summary"): PROSE,
    ("ReferenceModelVersions", "snapshot"): (
        "snapshot_items stores code/parent_code, names, description and sort order; no UUID refs"
    ),
    ("ReferenceModelRelationships", "description"): PROSE,
    ("ArbReviews", "decision_notes"): PROSE,
    ("ArbReviews", "summary"): PROSE,
    ("ArbConditions", "text"): PROSE,
    ("ArbConditions", "evidence_required"): PROSE,
    ("ArbConditions", "waive_reason"): PROSE,
    ("ArbReviews", "participants"): PROSE,
    ("ArbReviews", "void_reason"): PROSE,
    # Document / file ids (kept on import) or a reference, as decision actions cite them.
    ("ArbReviews", "decision_evidence"): MODULE_IDS,
    ("ArbReviews", "proposed"): "outcome, reason, dates and options of a recorded decision; no id",
    ("Scenarios", "description"): PROSE,
    ("Documents", "url"): "an external link the user entered",
    ("Comments", "content"): PROSE,
    ("Todos", "description"): PROSE,
    ("Todos", "completion_note"): PROSE,
    # Decision-action evidence: document / file ids (kept on import) or a system reference.
    ("Todos", "evidence_refs"): MODULE_IDS,
    ("DecisionImplementations", "submission_note"): PROSE,
    ("DecisionImplementations", "disposition_reason"): PROSE,
    ("EaReviewApplicability", "justification"): PROSE,
    ("CapabilityAssessments", "scope"): PROSE,
    ("CapabilityAssessments", "evidence"): PROSE,
    ("CapabilityAssessments", "target_criteria"): PROSE,
    ("CapabilityAssessments", "review_note"): PROSE,
    ("ArchitectureGapTargets", "acceptance_criteria"): PROSE,
    ("ArchitectureGapTargets", "reason"): PROSE,
    ("ArchitectureGapTargets", "decision_note"): PROSE,
    ("AssessmentDelegations", "reason"): PROSE,
    ("ArchitectureAssessments", "review_note"): PROSE,
    ("ArchitectureGaps", "acceptance_criteria"): PROSE,
    ("ArchitectureGaps", "finding"): PROSE,
    ("ArchitectureGaps", "closure_evidence"): PROSE,
    ("ArchitectureGapProjects", "note"): PROSE,
    ("ArchitectureAssessments", "scope"): PROSE,
    ("ArchitectureAssessments", "decision_note"): PROSE,
    ("ArchitectureAssessmentItems", "evidence"): PROSE,
    ("ApprovalSteps", "comment"): PROSE,
    ("Benefits", "description"): PROSE,
    ("Benefits", "counterfactual_note"): PROSE,
    ("Benefits", "method_note"): PROSE,
    ("Benefits", "validation_note"): PROSE,
    ("Benefits", "close_reason"): PROSE,
    ("BenefitActuals", "report_note"): PROSE,
    ("BenefitActuals", "decision_note"): PROSE,
    ("BenefitActuals", "reverse_reason"): PROSE,
    # Benefit evidence: document / file ids (kept on import) or a recorded reference.
    ("BenefitActuals", "evidence_refs"): MODULE_IDS,
    ("BenefitAllocations", "rationale"): PROSE,
    ("BenefitAssessments", "note"): PROSE,
    ("BenefitAssessments", "evidence_refs"): MODULE_IDS,
    ("BenefitHistory", "note"): PROSE,
    ("BenefitHistory", "changes"): "changed values as labels and amounts (I-75); never ids",
    # Verifier's prose + the action evidence as verified (module ids, kept on import).
    ("DecisionImplementations", "attestation"): MODULE_IDS,
    ("FileAttachments", "data"): BINARY,
    ("CardLogos", "data"): BINARY,
    ("Diagrams", "description"): PROSE,
    ("ProcessDiagrams", "svg_thumbnail"): PICTURE,
    ("ProcessElements", "documentation"): PROSE,
    ("ProcessElements", "custom_fields"): "a step's own attribute values",
    ("ProcessFlowVersions", "svg_thumbnail"): PICTURE,
    ("ProcessFlowVersions", "withdrawal_reason"): PROSE,
    ("ProcessAssessments", "notes"): PROSE,
    ("ProcessAssessments", "action_items"): PROSE,
    ("PpmStatusReports", "schedule_health"): ENUM,
    ("PpmStatusReports", "cost_health"): ENUM,
    ("PpmStatusReports", "scope_health"): ENUM,
    ("PpmStatusReports", "summary"): PROSE,
    ("PpmStatusReports", "accomplishments"): PROSE,
    ("PpmStatusReports", "next_steps"): PROSE,
    ("PpmCostLines", "description"): PROSE,
    ("PpmCostLines", "category"): ENUM,
    ("PpmBudgetLines", "description"): PROSE,
    ("PpmBudgetLines", "category"): ENUM,
    ("PpmRisks", "title"): PROSE,
    ("PpmRisks", "status"): ENUM,
    ("PpmRisks", "description"): PROSE,
    ("PpmRisks", "mitigation"): PROSE,
    ("PpmWbs", "title"): PROSE,
    ("PpmWbs", "description"): PROSE,
    ("PpmTasks", "title"): PROSE,
    ("PpmTasks", "status"): ENUM,
    ("PpmTasks", "priority"): ENUM,
    ("PpmTasks", "description"): PROSE,
    ("PpmTasks", "tags"): "free-form task labels",
    ("PpmTaskComments", "content"): PROSE,
    ("PpmDependencies", "kind"): ENUM,
    ("Risks", "description"): PROSE,
    ("Risks", "acceptance_rationale"): PROSE,
    ("RiskMitigationTasks", "description"): PROSE,
    ("RiskMitTaskOccurrences", "completion_notes"): PROSE,
    ("TurbolensAnalysisRuns", "results"): (
        "display-only history of a past scan; the findings it produced are remapped"
    ),
    ("TurbolensAnalysisRuns", "error_message"): PROSE,
    ("ComplianceFindings", "requirement"): PROSE,
    ("ComplianceFindings", "gap_description"): PROSE,
    ("ComplianceFindings", "evidence"): PROSE,
    ("KpiMeasurements", "evidence"): PROSE,
    ("KpiMeasurements", "correction_reason"): PROSE,
    ("KpiTargetRatifications", "note"): PROSE,
    ("KpiMeasurements", "unit"): DISPLAY,
    ("KpiTargetRatifications", "unit"): DISPLAY,
    ("ComplianceFindings", "remediation"): PROSE,
    ("ComplianceFindings", "review_note"): PROSE,
    ("DocumentImages", "data"): BINARY,
    ("Adrs", "attributes"): "an extension's own ext.<key>.* bag; core cannot know its shape",
    ("AdrFileContents", "data"): BINARY,
    ("Soaws", "document_info"): PROSE,
    ("Soaws", "version_history"): PROSE,
    ("SavedReports", "description"): PROSE,
    ("SavedReports", "thumbnail"): PICTURE,
    ("Bookmarks", "columns"): KEYS,
    ("Bookmarks", "column_state"): KEYS,
    ("Bookmarks", "column_filter_model"): (
        "grid filter values: from 2.227.0 the text the grid's cells show (names "
        "and labels, in the saving user's language); views saved earlier may "
        "hold option keys and user ids, read as labels when the view is applied "
        "and not remapped on transfer"
    ),
    ("Bookmarks", "sort"): KEYS,
    ("WebPortals", "description"): PROSE,
    ("WebPortals", "display_fields"): KEYS,
    ("WebPortals", "card_config"): KEYS,
    ("WebPortals", "allowed_email_domains"): "e-mail domains",
    ("CollectionRounds", "message"): PROSE,
    ("CollectionAssignments", "type_keys"): KEYS,
    ("CollectionAssignments", "comment"): PROSE,
    ("Surveys", "description"): PROSE,
    ("Surveys", "message"): PROSE,
    ("Surveys", "target_roles"): KEYS,
    ("Surveys", "fields"): KEYS,
    ("CustomLocaleStrings", "strings"): (
        "translations keyed by i18n key or metamodel label key (type / field / dashboard keys, "
        "no ids)"
    ),
    ("CustomLocaleStrings", "meta"): (
        "source-text hashes and origins keyed by i18n key or metamodel label key (no ids)"
    ),
}


def _blob_columns(section) -> set[str]:
    """The columns the engine copies as blobs: JSONB, Text and binary value
    columns plus every offloaded asset."""
    managed = {a[0] for a in section.asset_columns} | {a[0] for a in section.json_asset_columns}
    copied = set(section.value_columns()) | managed
    out = set(managed)
    for col in section.model.__table__.columns:
        if col.name in copied and isinstance(col.type, (JSONB, sa.Text, sa.LargeBinary)):
            out.add(col.name)
    return out


def test_every_blob_column_is_declared_or_allowlisted():
    unanswered = []
    for section in ENTITY_SECTIONS:
        for col in sorted(_blob_columns(section)):
            if col in section.id_bearing_columns:
                continue
            if (section.sheet, col) not in ID_FREE_COLUMNS:
                unanswered.append(f"{section.sheet}.{col}")
    assert unanswered == [], (
        "These columns are copied verbatim by workspace transfer. If they can hold a "
        "card, relation or tag id, declare them in id_bearing_columns with a rewrite "
        "(workspace_io/remap.py); otherwise allowlist them in ID_FREE_COLUMNS with a reason."
    )


def test_no_allowlist_entry_is_stale():
    live = {(s.sheet, c) for s in ENTITY_SECTIONS for c in _blob_columns(s)}
    stale = sorted(k for k in ID_FREE_COLUMNS if k not in live)
    assert stale == []


def test_a_rewrite_and_its_columns_come_together():
    for section in ENTITY_SECTIONS:
        assert (section.rewrite is None) == (not section.id_bearing_columns), section.sheet
        columns = {c.name for c in section.model.__table__.columns}
        for col in section.id_bearing_columns:
            assert col in columns, f"{section.sheet}.{col}"
            assert (section.sheet, col) not in ID_FREE_COLUMNS, f"{section.sheet}.{col}"


def test_the_sections_that_hold_ids_are_the_known_ones():
    declared = {s.sheet: s.id_bearing_columns for s in ENTITY_SECTIONS if s.id_bearing_columns}
    assert declared == {
        "AdmPhaseArtefacts": ("ref_id", "ref_url"),
        "Roadmaps": ("config",),
        "ScenarioChanges": ("baseline", "payload"),
        "Todos": ("link",),
        "Diagrams": ("data",),
        "ProcessDiagrams": ("bpmn_xml",),
        "ProcessElements": ("called_element",),
        "ProcessFlowVersions": ("bpmn_xml", "draft_element_links"),
        "ComplianceFindings": ("finding_key",),
        "Adrs": (
            "context",
            "decision",
            "consequences",
            "alternatives_considered",
            "signatories",
        ),
        "Soaws": ("sections", "signatories"),
        "ArbReviews": ("decision_makers",),
        "DocumentComments": ("body",),
        "DocumentHistory": ("content", "signatories"),
        "SavedReports": ("config",),
        "Bookmarks": ("filters", "query"),
        "WebPortals": ("filters", "tiles"),
        "Surveys": ("target_filters",),
        "SurveyResponses": ("responses",),
        "DataModelRevisions": ("semantic",),
        "CapabilityAssessments": ("signatures",),
        "ArchitectureGaps": ("signatures",),
        "ArchitectureGapTargets": ("signatures",),
        "ArchitectureAssessments": ("signatures",),
    }
