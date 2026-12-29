"""Entity-section descriptors for the card-context and module tables, consumed by
the generic :mod:`entities` engine.

Listed in dependency order: a section's intra-module parents come first
(``PpmWbs`` before ``PpmTask`` before ``PpmTaskComment``; ``Risk`` before
``RiskCard``/``RiskMitigationTask`` before the occurrences; ``ArchitectureDecision``
before its card links, decision links, people, files and diagram links, with the
file contents before the files; ``Survey`` before ``SurveyResponse``). Cards and relations
are applied earlier by the bespoke core sections, so card FKs always resolve.

Deliberately absent: ``events``, ``mutation_batches`` and ``audit_log``. They are
this instance's own history — who changed what, who signed in, which admin
touched which setting — not workspace content. Copying the security audit log
(``audit_log``, migration 154) onto another instance would forge that instance's
sign-in and admin record, so it is never exported and never imported.

Also absent: ``mcp_sessions`` (migration 181). A row is a live credential, an
AI tool's connection to this instance's MCP server, bound to this instance's
SECRET_KEY: on another instance it would be either useless or, with the same
secret, a connection nobody there signed in for.
"""

from __future__ import annotations

import sqlalchemy as sa

from app.models.adm import AdmPhase, AdmPhaseArtefact, AdmWorkspace
from app.models.approval_step import ApprovalStep
from app.models.arb_condition import ArbCondition
from app.models.arb_review import ArbReview
from app.models.architecture_assessment import (
    ArchitectureAssessment,
    ArchitectureAssessmentItem,
    ArchitectureGap,
    ArchitectureGapProject,
    ArchitectureGapTarget,
    AssessmentDelegation,
    CapabilityAssessment,
)
from app.models.architecture_decision import ArchitectureDecision
from app.models.architecture_decision_card import ArchitectureDecisionCard
from app.models.architecture_decision_diagram import ArchitectureDecisionDiagram
from app.models.architecture_decision_file import (
    ArchitectureDecisionFile,
    ArchitectureDecisionFileContent,
)
from app.models.architecture_decision_link import ArchitectureDecisionLink
from app.models.architecture_decision_person import ArchitectureDecisionPerson
from app.models.benefit import Benefit, BenefitLink
from app.models.benefit_actual import BenefitActual, BenefitAllocation
from app.models.benefit_assessment import BenefitAssessment, BenefitHistory
from app.models.bookmark import Bookmark
from app.models.card_logo import CardLogo
from app.models.comment import Comment
from app.models.custom_locale import CustomLocale, CustomLocaleString
from app.models.data_collection import CollectionAssignment, CollectionRound
from app.models.data_model import (
    DataModel,
    DataModelAttribute,
    DataModelConceptRelationship,
    DataModelContextRef,
    DataModelEntity,
    DataModelEntityLink,
    DataModelFkMember,
    DataModelGroup,
    DataModelKey,
    DataModelKeyMember,
    DataModelObservation,
    DataModelRelationship,
    DataModelRevision,
    DataModelShare,
    DataModelTrace,
    DataModelView,
)
from app.models.decision_implementation import DecisionImplementation
from app.models.diagram import Diagram
from app.models.diagram_favorite import DiagramFavorite
from app.models.diagram_group import DiagramGroup
from app.models.document import Document
from app.models.document_comment import DocumentComment
from app.models.document_history import DocumentHistoryEntry
from app.models.document_image import DocumentImage
from app.models.ea_requirement import EaRequirement, EaRequirementCard, EaRequirementDecision
from app.models.ea_review_applicability import EaReviewApplicability
from app.models.file_attachment import FileAttachment
from app.models.governance_transition import GovernanceTransition
from app.models.improvement_opportunity import (
    ImprovementOpportunity,
    ImprovementOpportunityCard,
)
from app.models.kpi_measurement import KpiMeasurement, KpiTargetRatification
from app.models.maturity import (
    MaturityAssessment,
    MaturityDimension,
    MaturityDimensionScore,
)
from app.models.nora_landscape import NoraPlateau, NoraSegment
from app.models.nora_program import EaProgramDeliverable
from app.models.ppm_cost_line import PpmBudgetLine, PpmCostLine
from app.models.ppm_dependency import PpmDependency
from app.models.ppm_risk import PpmRisk
from app.models.ppm_status_report import PpmStatusReport
from app.models.ppm_task import PpmTask
from app.models.ppm_task_comment import PpmTaskComment
from app.models.ppm_wbs import PpmWbs
from app.models.process_assessment import ProcessAssessment
from app.models.process_diagram import ProcessDiagram
from app.models.process_element import ProcessElement, ProcessElementOrganization
from app.models.process_flow_version import ProcessFlowVersion
from app.models.process_message_flow import ProcessMessageFlow
from app.models.rationalization import (
    AssessmentDecision,
    RationalizationAssessment,
    RationalizationHistory,
)
from app.models.reference_model import (
    ReferenceModel,
    ReferenceModelItem,
    ReferenceModelMapping,
    ReferenceModelRelationship,
    ReferenceModelVersion,
)
from app.models.risk import Risk, RiskCard
from app.models.risk_governance_link import RiskGovernanceLink
from app.models.risk_mitigation_task import RiskMitigationTask, RiskMitigationTaskOccurrence
from app.models.roadmap import Roadmap, RoadmapMilestone
from app.models.saved_report import SavedReport
from app.models.scenario import Scenario, ScenarioChange
from app.models.soaw import SoAW
from app.models.stakeholder import Stakeholder
from app.models.survey import Survey, SurveyResponse
from app.models.swot_entry import SwotEntry
from app.models.tech_standard import StandardApplicability, StandardException, TechStandard
from app.models.todo import Todo
from app.models.turbolens import TurboLensAnalysisRun, TurboLensComplianceFinding
from app.models.web_portal import WebPortal
from app.schemas.single_value import retired_text_problem
from app.services import custom_locale_store, maturity, nora_program
from app.services.workspace_io import remap
from app.services.workspace_io.entities import EntitySection

# Sheet name for the bespoke Diagram↔Card association (handled like CardTags).
SHEET_DIAGRAM_CARDS = "DiagramCards"
# Sheet name for the bespoke Diagram↔Group association (both PKs preserved).
SHEET_DIAGRAM_GROUP_MEMBERS = "DiagramGroupMembers"
# Sheet name for the bespoke Bookmark↔User share association (user matched by email).
SHEET_BOOKMARK_SHARES = "BookmarkShares"

ENTITY_SECTIONS: tuple[EntitySection, ...] = (
    # --- Card context ----------------------------------------------------
    EntitySection(
        "Stakeholders", Stakeholder, card_fk_columns=("card_id",), user_fk_columns=("user_id",)
    ),
    EntitySection(
        "Documents", Document, card_fk_columns=("card_id",), user_fk_columns=("created_by",)
    ),
    EntitySection(
        "Comments",
        Comment,
        card_fk_columns=("card_id",),
        user_fk_columns=("user_id",),
        self_parent_column="parent_id",
    ),
    EntitySection(
        "Todos",
        Todo,
        card_fk_columns=("card_id",),
        user_fk_columns=("assigned_to", "created_by", "completed_by"),
        # An in-app link: /cards/{id}, /ppm/{id}?tab=…
        rewrite=remap.rewrite_todo_row,
        id_bearing_columns=("link",),
    ),
    EntitySection(
        "FileAttachments",
        FileAttachment,
        card_fk_columns=("card_id",),
        user_fk_columns=("created_by",),
        asset_columns=(("data", "bytes", "bin"),),
        filename_column="name",  # keep the original filename + extension
    ),
    EntitySection(
        "CardLogos",
        CardLogo,
        card_fk_columns=("card_id",),
        user_fk_columns=("created_by",),
        asset_columns=(("data", "bytes", "bin"),),
        # Served to visitors with no account (GET /cards/{id}/logo).
        image_columns=("data", "mime_type"),
    ),
    EntitySection(
        "Diagrams",
        Diagram,
        user_fk_columns=("created_by",),
        # Extract the DrawIO XML from data["xml"] into a real .drawio file;
        # the thumbnail / view / card_refs keys stay inline as JSON.
        json_asset_columns=(("data", "xml", "drawio"),),
        filename_column="name",
        # Publication state never travels. A diagram imported into another
        # instance lands unpublished with no slug, so cloning a workspace can
        # never silently re-expose a public link on the target — the operator
        # there has to make that decision themselves. Excluded rather than
        # exported-and-reset because `public_slug` is unique: carrying it would
        # also collide the moment two instances shared a bundle.
        exclude_columns=(
            "is_published",
            "public_slug",
            "access_mode",
            "allowed_email_domains",
        ),
        # Every card cell carries cardId="<uuid>" and every synced edge
        # relationId="<uuid>" (#1246).
        rewrite=remap.rewrite_diagram_row,
        id_bearing_columns=("data",),
    ),
    # Diagram groups (shared) + per-user favorites. After Diagrams so the
    # favorites' diagram_id (an intra-module FK, preserved verbatim) resolves.
    EntitySection("DiagramGroups", DiagramGroup, user_fk_columns=("created_by",)),
    EntitySection("DiagramFavorites", DiagramFavorite, user_fk_columns=("user_id",)),
    # --- BPM --------------------------------------------------------------
    EntitySection(
        "ProcessDiagrams",
        ProcessDiagram,
        card_fk_columns=("process_id",),
        user_fk_columns=("created_by",),
        asset_columns=(("bpmn_xml", "text", "bpmn"), ("svg_thumbnail", "text", "svg")),
        # calledElement / turboea:processRef name a BusinessProcess card.
        rewrite=remap.rewrite_process_diagram_row,
        id_bearing_columns=("bpmn_xml",),
    ),
    EntitySection(
        "ProcessElements",
        ProcessElement,
        card_fk_columns=(
            "process_id",
            "application_id",
            "data_object_id",
            "it_component_id",
            "business_process_id",
            "activity_id",
            "role_id",
        ),
        # A copy of the called process's card id out of the XML.
        rewrite=remap.rewrite_process_element_row,
        id_bearing_columns=("called_element",),
    ),
    # After ProcessElements so the junction's element_id (an intra-module FK,
    # preserved verbatim) resolves; organization_id is remapped by card ref.
    EntitySection(
        "ProcessElementOrgs",
        ProcessElementOrganization,
        card_fk_columns=("organization_id",),
    ),
    # Message flows between pools; `interface_id` is the one EA link a flow
    # carries, remapped by card ref like an element's Application link.
    EntitySection(
        "ProcessMessageFlows",
        ProcessMessageFlow,
        card_fk_columns=("process_id", "interface_id"),
    ),
    EntitySection(
        "ProcessFlowVersions",
        ProcessFlowVersion,
        card_fk_columns=("process_id",),
        user_fk_columns=("created_by", "submitted_by", "approved_by", "withdrawn_by"),
        self_parent_column="based_on_id",
        asset_columns=(("bpmn_xml", "text", "bpmn"), ("svg_thumbnail", "text", "svg")),
        # The XML as above, plus a draft's per-step card links.
        rewrite=remap.rewrite_flow_version_row,
        id_bearing_columns=("bpmn_xml", "draft_element_links"),
    ),
    EntitySection(
        "ProcessAssessments",
        ProcessAssessment,
        card_fk_columns=("process_id",),
        user_fk_columns=("assessor_id",),
    ),
    # --- PPM (wbs before task before comment/dependency) -----------------
    EntitySection(
        "PpmStatusReports",
        PpmStatusReport,
        card_fk_columns=("initiative_id",),
        user_fk_columns=("reporter_id",),
    ),
    EntitySection("PpmCostLines", PpmCostLine, card_fk_columns=("initiative_id",)),
    EntitySection("PpmBudgetLines", PpmBudgetLine, card_fk_columns=("initiative_id",)),
    EntitySection(
        "PpmRisks", PpmRisk, card_fk_columns=("initiative_id",), user_fk_columns=("owner_id",)
    ),
    EntitySection(
        "PpmWbs",
        PpmWbs,
        card_fk_columns=("initiative_id",),
        user_fk_columns=("assignee_id",),
        self_parent_column="parent_id",
    ),
    EntitySection(
        "PpmTasks", PpmTask, card_fk_columns=("initiative_id",), user_fk_columns=("assignee_id",)
    ),
    EntitySection("PpmTaskComments", PpmTaskComment, user_fk_columns=("user_id",)),
    EntitySection("PpmDependencies", PpmDependency, card_fk_columns=("initiative_id",)),
    # --- GRC risk register -----------------------------------------------
    EntitySection("Risks", Risk, user_fk_columns=("owner_id", "accepted_by", "created_by")),
    EntitySection("RiskCards", RiskCard, card_fk_columns=("card_id",)),
    EntitySection(
        "RiskMitigationTasks", RiskMitigationTask, user_fk_columns=("owner_id", "created_by")
    ),
    EntitySection(
        "RiskMitTaskOccurrences",
        RiskMitigationTaskOccurrence,
        user_fk_columns=("assigned_owner_id", "completed_by", "owner_at_completion"),
    ),
    # --- TurboLens compliance ----------------------------------------------
    # Runs before findings (NOT-NULL run_id resolves verbatim — module PKs are
    # preserved); after Risks so a promoted finding's risk_id back-link resolves.
    # Only runs actually referenced by a finding are exported — vendor/duplicate/
    # architect analysis results stay instance-local (they can be regenerated).
    EntitySection(
        "TurbolensAnalysisRuns",
        TurboLensAnalysisRun,
        user_fk_columns=("created_by",),
        export_where=sa.or_(
            TurboLensAnalysisRun.id.in_(sa.select(TurboLensComplianceFinding.run_id)),
            TurboLensAnalysisRun.id.in_(
                sa.select(TurboLensComplianceFinding.last_seen_run_id).where(
                    TurboLensComplianceFinding.last_seen_run_id.is_not(None)
                )
            ),
        ),
    ),
    EntitySection(
        "ComplianceFindings",
        TurboLensComplianceFinding,
        card_fk_columns=("card_id",),
        user_fk_columns=("reviewed_by",),
        # A hash over the card id: a copied key never matches a re-scan.
        rewrite=remap.refresh_finding_key_row,
        id_bearing_columns=("finding_key",),
    ),
    # --- Governance / delivery -------------------------------------------
    # The pictures in decision and SoAW text, before the documents that show
    # them. The text names a picture by its id
    # (``/api/v1/document-images/{kind}/{id}``), which survives the transfer
    # like every module PK, so no text is rewritten. ``used_at`` travels with
    # the row: a picture a document holds is never purged as unused.
    EntitySection(
        "DocumentImages",
        DocumentImage,
        user_fk_columns=("created_by",),
        asset_columns=(("data", "bytes", "bin"),),
    ),
    EntitySection(
        "Adrs",
        ArchitectureDecision,
        user_fk_columns=("created_by", "recorded_by", "outcome_by"),
        self_parent_column="parent_id",
        # Mention spans name cards and users in the four text sections; the
        # signatories name users.
        rewrite=remap.rewrite_adr_row,
        id_bearing_columns=(
            "context",
            "decision",
            "consequences",
            "alternatives_considered",
            "signatories",
        ),
    ),
    EntitySection("AdrCards", ArchitectureDecisionCard, card_fk_columns=("card_id",)),
    # Decision-to-decision links: both ends are decision ids, preserved
    # verbatim like every module PK, so they need no remap.
    EntitySection("AdrLinks", ArchitectureDecisionLink),
    # A person whose user has no match on the target keeps the stored name
    # with user_id null (the FK is nullable).
    EntitySection("AdrPeople", ArchitectureDecisionPerson, user_fk_columns=("user_id",)),
    # The bytes before the file rows that point at them: one content row may
    # be shared by the file rows of several revisions.
    EntitySection(
        "AdrFileContents",
        ArchitectureDecisionFileContent,
        asset_columns=(("data", "bytes", "bin"),),
    ),
    EntitySection("AdrFiles", ArchitectureDecisionFile, user_fk_columns=("created_by",)),
    # Live links from a decision to a free-draw diagram. Both ends are module
    # PKs (``Diagrams`` and ``Adrs`` both come earlier and keep their ids), so
    # they resolve verbatim with no remap, like ``AdrLinks``.
    EntitySection("AdrDiagrams", ArchitectureDecisionDiagram),
    EntitySection(
        "Soaws",
        SoAW,
        card_fk_columns=("initiative_id",),
        user_fk_columns=("created_by", "outcome_by"),
        self_parent_column="parent_id",
        # Mention spans in each section's rich text; signatories name users.
        rewrite=remap.rewrite_soaw_row,
        id_bearing_columns=("sections", "signatories"),
    ),
    # The discussion and the timeline of decisions and SoAWs, after both
    # owners. A reply's parent is a preserved PK, placed before it. Both carry
    # ``created_at`` (threads and replies are ordered by it; it is a timeline
    # row's date). An empty ``body`` (a deleted comment, a rejection without a
    # reason) comes back as ``""``, as every section's empty text does.
    EntitySection(
        "DocumentComments",
        DocumentComment,
        user_fk_columns=("author_id", "resolved_by"),
        self_parent_column="parent_id",
        rewrite=remap.rewrite_document_comment_row,
        id_bearing_columns=("body",),
        carry_timestamps=("created_at",),
    ),
    # ``seq`` is an identity the target assigns: never carried. Exported in
    # ``seq`` order and inserted in sheet order, so the timeline keeps it.
    EntitySection(
        "DocumentHistory",
        DocumentHistoryEntry,
        user_fk_columns=("actor_id",),
        exclude_columns=("seq",),
        export_order_by=(DocumentHistoryEntry.seq,),
        rewrite=remap.rewrite_document_history_row,
        id_bearing_columns=("content", "signatories"),
        carry_timestamps=("created_at",),
    ),
    # --- ADM Governance Workspace (workspace → phases → artefacts) ---------
    # SoAW module rows keep their UUIDs on import, so ``soaw_id`` resolves
    # verbatim. ``initiative_id`` points at a card and is remapped via
    # ``card_fk_columns``. Artefact ``ref_id`` is a soft FK dispatched by
    # ``kind`` at the API layer; when the referenced entity is a card the
    # remap dispatches by kind; module references keep their source UUIDs.
    EntitySection(
        "AdmWorkspaces",
        AdmWorkspace,
        card_fk_columns=("initiative_id",),
        user_fk_columns=("owner_id", "created_by"),
        needs_one_of=("soaw_id", "initiative_id"),
    ),
    EntitySection(
        "AdmPhases",
        AdmPhase,
        user_fk_columns=("owner_id", "approved_by"),
    ),
    EntitySection(
        "AdmPhaseArtefacts",
        AdmPhaseArtefact,
        user_fk_columns=("waived_by", "linked_by"),
        rewrite=remap.rewrite_adm_artefact_row,
        id_bearing_columns=("ref_id", "ref_url"),
    ),
    # --- Transformation roadmaps (roadmap before its milestones) ---------
    EntitySection(
        "Roadmaps",
        Roadmap,
        user_fk_columns=("owner_id",),
        rewrite=remap.rewrite_saved_report_row,
        id_bearing_columns=("config",),
    ),
    EntitySection("RoadmapMilestones", RoadmapMilestone, card_fk_columns=("initiative_id",)),
    # --- Rationalization (assessment before its decisions) -----------------
    EntitySection(
        "RationalizationAssessments",
        RationalizationAssessment,
        user_fk_columns=("created_by",),
    ),
    EntitySection(
        "AssessmentDecisions",
        AssessmentDecision,
        card_fk_columns=("card_id", "successor_id", "initiative_id"),
    ),
    EntitySection(
        "RationalizationHistory",
        RationalizationHistory,
        card_fk_columns=("card_id",),
        user_fk_columns=("actor_id",),
    ),
    # --- Technology standards (standard before its exceptions) -----------
    # replacement_id is an intra-module self-FK; module rows keep their PKs on
    # import so it resolves verbatim (no remap needed).
    # tech_category_id points at a TechCategory card (NORA TRM link, WP1.3) —
    # card PKs are reassigned on import, so it must go through the card remap.
    EntitySection(
        "TechStandards",
        TechStandard,
        card_fk_columns=("tech_category_id",),
        user_fk_columns=("owner_id",),
    ),
    EntitySection(
        "StandardApplicability",
        StandardApplicability,
        card_fk_columns=("product_id",),
        needs_one_of=("product_id", "product_category"),
    ),
    EntitySection(
        "StandardExceptions",
        StandardException,
        card_fk_columns=("card_id", "initiative_id", "product_id"),
        user_fk_columns=(
            "approver_id",
            "created_by",
            "remediation_submitted_by",
            "remediation_verified_by",
            "withdrawn_by",
        ),
    ),
    # --- NORA EA Program tracker (WP3.1) ----------------------------------
    # A new GovOrg workspace already has the catalogue's deliverables, under ids
    # of its own: matched by key, and an untouched one takes the bundle's work.
    EntitySection(
        "EaProgramDeliverables",
        EaProgramDeliverable,
        user_fk_columns=("owner_id", "approved_by"),
        natural_key=("key",),
        as_seeded=nora_program.is_untouched,
    ),
    # --- EA requirements register (WP6.1, requirement before its links) ---
    EntitySection(
        "EaRequirements",
        EaRequirement,
        card_fk_columns=("initiative_id",),
        user_fk_columns=("created_by", "approved_by", "sponsor_id"),
    ),
    EntitySection(
        "EaRequirementCards",
        EaRequirementCard,
        card_fk_columns=("card_id",),
    ),
    # --- Improvement opportunities (WP3.3, opportunity before its links) ---
    EntitySection(
        "ImprovementOpportunities",
        ImprovementOpportunity,
        card_fk_columns=("initiative_id", "journey_card_id"),
        user_fk_columns=("created_by",),
    ),
    EntitySection(
        "ImprovementOpportunityCards",
        ImprovementOpportunityCard,
        card_fk_columns=("card_id",),
    ),
    # --- Structured SWOT entries (WP3.3) -----------------------------------
    # ``soaw_id`` (SoAW) and ``opportunity_id`` (ImprovementOpportunity) are
    # intra-module FKs: both target tables preserve their source UUIDs on
    # import, so they resolve verbatim — no card-FK remap. Only ``created_by``
    # needs the email remap. Placed *after* ImprovementOpportunities so the
    # ``opportunity_id`` FK target already exists on apply.
    EntitySection(
        "SwotEntries",
        SwotEntry,
        user_fk_columns=("created_by",),
    ),
    # --- EA maturity self-assessment (WP5.2, dimension → assessment → score) ---
    # Seeded on a new GovOrg workspace like the deliverables above.
    EntitySection(
        "MaturityDimensions",
        MaturityDimension,
        natural_key=("key",),
        as_seeded=maturity.is_untouched,
    ),
    EntitySection(
        "MaturityAssessments",
        MaturityAssessment,
        user_fk_columns=("created_by", "approved_by"),
    ),
    EntitySection(
        "MaturityDimensionScores",
        MaturityDimensionScore,
        parent_columns=(("dimension_id", "MaturityDimensions"),),
    ),
    # --- NORA plateaus + segment scopes (WP5.4) ---------------------------
    EntitySection("NoraPlateaus", NoraPlateau),
    EntitySection("NoraSegments", NoraSegment, card_fk_columns=("root_card_id",)),
    # --- Reference models (WP100.3, model before its items) ---------------
    EntitySection(
        "ReferenceModels",
        ReferenceModel,
        user_fk_columns=("created_by", "published_by"),
        refuse_row=retired_text_problem,
    ),
    EntitySection(
        "ReferenceModelItems",
        ReferenceModelItem,
        self_parent_column="parent_id",
        # A refused row takes the rows below it along: their FKs would fail.
        parent_columns=(("model_id", "ReferenceModels"), ("parent_id", "ReferenceModelItems")),
        refuse_row=retired_text_problem,
    ),
    EntitySection(
        "ReferenceModelMappings",
        ReferenceModelMapping,
        card_fk_columns=("card_id",),
        user_fk_columns=("reviewed_by", "created_by"),
        parent_columns=(("model_id", "ReferenceModels"), ("item_id", "ReferenceModelItems")),
    ),
    EntitySection(
        "ReferenceModelVersions",
        ReferenceModelVersion,
        parent_columns=(("model_id", "ReferenceModels"),),
        user_fk_columns=("published_by",),
    ),
    # Item↔item cross-model links (after items so both FKs resolve verbatim —
    # module rows keep their source PKs, so item FKs need no remap).
    EntitySection(
        "ReferenceModelRelationships",
        ReferenceModelRelationship,
        user_fk_columns=("created_by",),
        parent_columns=(
            ("source_item_id", "ReferenceModelItems"),
            ("target_item_id", "ReferenceModelItems"),
        ),
    ),
    # --- Architecture Review Board ---------------------------------------
    EntitySection(
        "ArbReviews",
        ArbReview,
        card_fk_columns=("subject_card_id",),
        user_fk_columns=(
            "reviewer_id",
            "created_by",
            "recorded_by",
            "confirmed_by",
            "voided_by",
        ),
        # A review names the earlier decision it is about.
        self_parent_column="supersedes_id",
        rewrite=remap.rewrite_board_decision,
        id_bearing_columns=("decision_makers",),
    ),
    # Conditions of a board approval (WP-2); their work is in DecisionImplementations.
    EntitySection("ArbConditions", ArbCondition, user_fk_columns=("owner_id", "waived_by")),
    # Status history of ADRs, ARB reviews and exceptions (D-35). After all
    # three: ``record_id`` names a module row, whose PK an import preserves.
    EntitySection(
        "GovernanceTransitions",
        GovernanceTransition,
        user_fk_columns=("actor_id",),
    ),
    # Implementation of a signed ADR / approved ARB review (D-41). After both:
    # ``decision_id`` names a module row, whose PK an import preserves.
    EntitySection(
        "DecisionImplementations",
        DecisionImplementation,
        user_fk_columns=("submitted_by", "verified_by", "disposition_by"),
    ),
    # Risk <-> governance-record links (D-42). After risks, ADRs, ARB reviews
    # and exceptions: ``record_id`` names a module row whose PK an import keeps.
    EntitySection(
        "RiskGovernanceLinks",
        RiskGovernanceLink,
        user_fk_columns=("created_by",),
    ),
    # EA governance applicability of initiatives (D-37): append-only rows.
    EntitySection(
        "EaReviewApplicability",
        EaReviewApplicability,
        card_fk_columns=("card_id",),
        user_fk_columns=("decided_by",),
    ),
    # Capability assessments, gaps and their projects (WP3.2), parents first.
    EntitySection(
        "CapabilityAssessments",
        CapabilityAssessment,
        card_fk_columns=("card_id",),
        user_fk_columns=(
            "target_proposed_by",
            "target_approved_by",
            "created_by",
            "submitted_by",
            "reviewed_by",
            "confirmed_by",
            "confirmed_for",
        ),
        # Each signature names a user by id beside the name.
        rewrite=remap.rewrite_signature_row,
        id_bearing_columns=("signatures",),
    ),
    EntitySection(
        "ArchitectureGaps",
        ArchitectureGap,
        card_fk_columns=("card_id",),
        user_fk_columns=("created_by", "submitted_by", "decided_by"),
        rewrite=remap.rewrite_signature_row,
        id_bearing_columns=("signatures",),
    ),
    EntitySection(
        "ArchitectureGapTargets",
        ArchitectureGapTarget,
        user_fk_columns=("proposed_by", "decided_by"),
        rewrite=remap.rewrite_signature_row,
        id_bearing_columns=("signatures",),
    ),
    EntitySection(
        "AssessmentDelegations",
        AssessmentDelegation,
        card_fk_columns=("card_id",),
        user_fk_columns=("owner_id", "delegate_id"),
    ),
    EntitySection(
        "ArchitectureGapProjects",
        ArchitectureGapProject,
        card_fk_columns=("project_id",),
        user_fk_columns=("created_by",),
    ),
    # Shared assessment results; an item's exception is a module row, above.
    EntitySection(
        "ArchitectureAssessments",
        ArchitectureAssessment,
        card_fk_columns=("subject_card_id", "related_card_id"),
        user_fk_columns=("created_by", "submitted_by", "reviewed_by", "decided_by"),
        rewrite=remap.rewrite_signature_row,
        id_bearing_columns=("signatures",),
    ),
    EntitySection(
        "ArchitectureAssessmentItems",
        ArchitectureAssessmentItem,
        card_fk_columns=("card_id",),
        user_fk_columns=("recorded_by",),
    ),
    # A card's review chain (governance mode, WP2.2): every step of the
    # current round, with its submitter and actor, so an in-flight review
    # resumes on the target and an approved card keeps the evidence of who
    # approved it (FR-05). Card and users are remapped; the step PK is kept.
    EntitySection(
        "ApprovalSteps",
        ApprovalStep,
        card_fk_columns=("card_id",),
        user_fk_columns=("submitted_by", "actor_user_id"),
    ),
    # Tracked data collection (GD-51): who was asked for what, by when.
    # The returned files (``collection_files``) stay behind: they are deleted
    # after a while anyway, and one that is missing can be uploaded again.
    EntitySection("CollectionRounds", CollectionRound, user_fk_columns=("created_by",)),
    EntitySection(
        "CollectionAssignments",
        CollectionAssignment,
        card_fk_columns=("unit_card_id",),
        user_fk_columns=("contact_user_id", "created_by"),
    ),
    # Benefits register (D-12, Phase 4), parents before children. A benefit's
    # ``decision_id`` names a module row (ADR, ARB review, rationalization
    # decision, opportunity), whose PK an import preserves.
    EntitySection(
        "Benefits",
        Benefit,
        card_fk_columns=("kpi_card_id",),
        user_fk_columns=(
            "owner_id",
            "created_by",
            "estimated_by",
            "validated_by",
            "closed_by",
        ),
    ),
    EntitySection("BenefitLinks", BenefitLink, card_fk_columns=("card_id",)),
    EntitySection(
        "BenefitActuals",
        BenefitActual,
        user_fk_columns=("reported_by", "decided_by", "reversed_by"),
    ),
    EntitySection("BenefitAllocations", BenefitAllocation, card_fk_columns=("card_id",)),
    EntitySection("BenefitAssessments", BenefitAssessment, user_fk_columns=("assessed_by",)),
    EntitySection("BenefitHistory", BenefitHistory, user_fk_columns=("actor_id",)),
    # --- Scenario planning (scenario before its changes) -----------------
    EntitySection("Scenarios", Scenario, user_fk_columns=("created_by", "merged_by")),
    EntitySection(
        "ScenarioChanges",
        ScenarioChange,
        card_fk_columns=("target_card_id",),
        rewrite=remap.rewrite_scenario_change_row,
        id_bearing_columns=("baseline", "payload"),
    ),
    # --- Saved views + surveys -------------------------------------------
    # Report scopes and filters, survey targets, portal and bookmark tag
    # filters all hold card or tag ids.
    EntitySection(
        "SavedReports",
        SavedReport,
        user_fk_columns=("owner_id",),
        rewrite=remap.rewrite_saved_report_row,
        id_bearing_columns=("config",),
    ),
    EntitySection(
        "Bookmarks",
        Bookmark,
        user_fk_columns=("user_id",),
        rewrite=remap.rewrite_bookmark_row,
        id_bearing_columns=("filters", "query"),
    ),
    EntitySection(
        "WebPortals",
        WebPortal,
        user_fk_columns=("created_by",),
        rewrite=remap.rewrite_portal_row,
        id_bearing_columns=("filters", "tiles"),
    ),
    EntitySection(
        "Surveys",
        Survey,
        user_fk_columns=("created_by",),
        rewrite=remap.rewrite_survey_row,
        id_bearing_columns=("target_filters",),
    ),
    EntitySection(
        "SurveyResponses",
        SurveyResponse,
        card_fk_columns=("card_id",),
        user_fk_columns=("user_id",),
        # A relation answer is a list of {id, name} card refs.
        rewrite=remap.rewrite_survey_response_row,
        id_bearing_columns=("responses",),
    ),
    # KPI measurement history (D-19). A KPI card's measurements travel with the
    # card; the landscape-wide system series (dashboard trend, executive
    # metrics) describe the source instance's landscape and stay behind, as
    # `kpi_snapshots` always did. Superseded rows come before their corrections.
    EntitySection(
        "KpiMeasurements",
        KpiMeasurement,
        card_fk_columns=("kpi_card_id",),
        user_fk_columns=("recorded_by", "verified_by"),
        self_parent_column="supersedes_id",
        export_where=KpiMeasurement.kpi_card_id.is_not(None),
        needs_one_of=("metric_key", "kpi_card_id"),
    ),
    EntitySection(
        "KpiTargetRatifications",
        KpiTargetRatification,
        card_fk_columns=("kpi_card_id",),
        user_fk_columns=("ratified_by",),
    ),
    # Custom languages: the language, then its strings (one row per namespace).
    # ``translate_job`` is this instance's transient AI-job state, not content.
    # The two blobs are far over a workbook cell's 32 767 characters, so they
    # travel as JSON assets. A language's ``metamodel`` labels travel inside
    # the metamodel records' own ``translations`` (bespoke core sections).
    # A language is matched by its code as well as its id: a target that
    # created the same language itself keeps its own row, and the bundle's
    # strings land on it — a namespace it already holds is skipped, a missing
    # one is added. A row a hand-edited bundle gives a built-in code (``de``)
    # or an English name unfit for a prompt is refused, with its strings.
    EntitySection(
        "CustomLocales",
        CustomLocale,
        exclude_columns=("translate_job",),
        natural_key=("code",),
        refuse=custom_locale_store.transfer_problem,
    ),
    EntitySection(
        "CustomLocaleStrings",
        CustomLocaleString,
        asset_columns=(("strings", "json", "json"), ("meta", "json", "json")),
        natural_key=("locale_id", "namespace"),
        parent_columns=(("locale_id", "CustomLocales"),),
    ),
    # --- Data Model Designer (model, then its semantic rows in FK order) --
    # Every row keeps its id, so keys, key members, a relationship's
    # referenced key and its ordered FK members resolve verbatim; ``ordinal``
    # is part of the member tables' primary key, so order travels exactly.
    # A trace and the model's own card are the card FKs. Views map entity ids
    # (module PKs) to layout.
    # A published revision is an immutable snapshot: inserted when missing,
    # its trace card ids translated, never rewritten afterwards.
    # ``data_model_commands`` stays behind on purpose: it is the idempotency
    # log of requests this instance answered (a retried request returns its
    # recorded result), its results hold this instance's card ids, and undo /
    # redo history lives in the browser, not in it. ``revision`` travels, so
    # a client's next command is checked against the imported counter.
    # The link to its Data Model card is one to one on the target as well.
    EntitySection(
        "DataModels",
        DataModel,
        card_fk_columns=("card_id",),
        unique_card_columns=("card_id",),
        user_fk_columns=("created_by", "owner_id"),
    ),
    # Who a restricted model is shared with, by email; a person the target
    # does not have is refused (the column is NOT NULL), never shared blindly.
    EntitySection(
        "DataModelShares",
        DataModelShare,
        user_fk_columns=("user_id",),
        natural_key=("model_id", "user_id"),
        parent_columns=(("model_id", "DataModels"),),
    ),
    # Conceptual groups come before the entities that sit in them; a group's
    # domain association is a nullable card FK (left empty when the card does
    # not travel).
    EntitySection("DataModelGroups", DataModelGroup, card_fk_columns=("domain_card_id",)),
    EntitySection("DataModelEntities", DataModelEntity),
    EntitySection("DataModelAttributes", DataModelAttribute),
    EntitySection("DataModelKeys", DataModelKey),
    EntitySection("DataModelKeyMembers", DataModelKeyMember),
    EntitySection("DataModelRelationships", DataModelRelationship),
    EntitySection("DataModelFkMembers", DataModelFkMember),
    EntitySection("DataModelTraces", DataModelTrace, card_fk_columns=("card_id",)),
    EntitySection("DataModelContextRefs", DataModelContextRef, card_fk_columns=("card_id",)),
    # Level 1 relationships, after the entities and context cards they join.
    # The two inventory provenance cards are nullable card FKs: a card that
    # does not travel leaves its id empty and the origin ``inventory``, so the
    # comparison reports the provenance as unavailable, never as a manual design.
    EntitySection(
        "DataModelConceptRelationships",
        DataModelConceptRelationship,
        card_fk_columns=("inventory_source_card_id", "inventory_target_card_id"),
        # A context card whose card did not travel is not imported, and a
        # relationship ending on it cannot be either (it would dangle).
        parent_columns=(
            ("source_context_id", "DataModelContextRefs"),
            ("target_context_id", "DataModelContextRefs"),
        ),
    ),
    # Cross-model links name two module rows (both models keep their ids).
    EntitySection("DataModelEntityLinks", DataModelEntityLink, user_fk_columns=("created_by",)),
    EntitySection("DataModelViews", DataModelView),
    EntitySection(
        "DataModelRevisions",
        DataModelRevision,
        user_fk_columns=("published_by",),
        rewrite=remap.rewrite_data_model_revision_row,
        id_bearing_columns=("semantic",),
        immutable=True,
    ),
    # The catalog read a reverse-engineered model was built from (NDMO C):
    # catalog names, versions and ids only, so it travels verbatim with its
    # model and is never rewritten.
    EntitySection(
        "DataModelObservations",
        DataModelObservation,
        user_fk_columns=("created_by",),
        immutable=True,
    ),
    # Requirement -> ADR / ARB links (fix plan Part 12). Last, so both the
    # requirement and the decision it names (preserved ids) exist first.
    EntitySection(
        "EaRequirementDecisions",
        EaRequirementDecision,
    ),
)
