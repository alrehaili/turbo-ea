/** Answers of the GovOrg reports (`backend/app/api/v1/govorg_reports.py`) and of the
 *  assessment store (`architecture_assessments.py`). */
export interface CardRef {
  id: string;
  name: string;
  type: string;
  /** How the row's first card reaches this one, when no relationship links the two. */
  path?: { start: CardRef; steps: { relation: string; reverse: boolean; card: CardRef }[] };
}
interface Person {
  id: string;
  display_name: string;
}

export interface StrategyContribution {
  objectives: (CardRef & {
    parent_id: string | null;
    status: "evidenced" | "inherited_only" | "not_assessed";
    pillars: CardRef[];
    contributes_to: CardRef[];
    initiatives: CardRef[];
    projects: (CardRef & { paths: { initiative: CardRef | null }[]; changed_cards: number })[];
    inherited_projects: CardRef[];
    supported_by: CardRef[];
    kpis: (CardRef & {
      actual: number | null;
      target: number | null;
      measured_on: string | null;
      target_on: string | null;
    })[];
  })[];
  projects_without_objective: CardRef[];
  initiatives_without_objective: CardRef[];
  summary: Record<
    | "objectives"
    | "evidenced"
    | "inherited_only"
    | "not_assessed"
    | "projects"
    | "projects_traced"
    | "cancelled",
    number
  >;
  restricted: boolean;
}

export type CoverageClass = "direct" | "indirect" | "inherited_only" | "none";
export type CapabilityKind = "strategic" | "operational" | "supporting" | "not_recorded";
type CoverageCounts = Record<CoverageClass | "capabilities", number>;
export interface StrategicCoverage {
  capabilities: (CardRef & {
    parent_id: string | null;
    capability_type: Exclude<CapabilityKind, "not_recorded"> | null;
    importance: string | null;
    class: CoverageClass;
    objectives: CardRef[];
    paths: { through: CardRef | null; project: CardRef; objective: CardRef }[];
    /** What covers it only through a capability above; never counted. */
    covered_parent: CardRef | null;
    owners: CardRef[];
  })[];
  by_type: Record<CapabilityKind, CoverageCounts>;
  /** `unit` is null for the capabilities that no unit owns. */
  by_unit: (CoverageCounts & { unit: CardRef | null; objectives: number | null; projects: number | null })[];
  summary: CoverageCounts &
    Record<"strategic" | "strategic_covered" | "strategic_gaps" | "type_unknown", number> & {
      strategic_pct: number | null;
    };
  restricted: boolean;
}

export interface MandateCoverage {
  as_of: string;
  mandates: (CardRef & {
    state: "effective" | "unknown" | "expired" | "future" | "suspended";
    effective_from: string | null;
    effective_to: string | null;
    source: string | null;
    responsibility: "assigned" | "unassigned" | "ambiguous";
    accountable: CardRef | null;
    units: CardRef[];
    realized_through: (CardRef & { owners: CardRef[] })[];
    fulfilled_through: CardRef[];
    covered: boolean | null;
    /** Null when the reader may not see assessments. */
    assessment: "assessed" | "partially_assessed" | "not_assessed" | null;
    effectiveness: "not_assessed";
  })[];
  sees_assessments: boolean;
  summary: Record<
    | "eligible"
    | "covered"
    | "unassigned"
    | "ambiguous"
    | "without_realization"
    | "unknown"
    | "expired"
    | "future"
    | "suspended",
    number
  > &
    Record<"coverage_pct" | "assessment_pct" | "assessed" | "partially_assessed" | "not_assessed", number | null>;
  restricted: boolean;
}

export interface CapabilityRow extends CardRef {
  parent_id: string | null;
  importance: string | null;
  owners: CardRef[];
  realized_through: (CardRef & { approved: boolean })[];
  realization: "approved" | "not_approved" | "none";
  applications: CardRef[];
  /** Applications that support it only through one of their modules or functions. */
  applications_through_parts: CardRef[];
  /** Modules and functions that support it; they are not applications. */
  parts: CardRef[];
  confirmed_level: number | null;
  confirmed_on: string | null;
  recorded_level: number | null;
  target_level: number | null;
  gap: {
    id: string;
    reference: string;
    status: string;
    original: number | null;
    target_level: number | null;
    remaining: number | null;
  } | null;
}
export interface CapabilityCoverage {
  capabilities: CapabilityRow[];
  summary: {
    capabilities: number;
    covered: number;
    coverage_pct: number | null;
    /** Unique applications that support a capability directly. */
    applications: number;
    without_owner: number;
    without_realization: number;
    maturity: Record<string, number>;
    open_gaps: number;
  };
  assessments_included: boolean;
  restricted: boolean;
}

export type TimeProposal = "invest" | "tolerate" | "migrate" | "eliminate" | "review";
export interface TimeRow extends CardRef {
  business_fit: number | null;
  technical_fit: number | null;
  proposal: TimeProposal;
  decision: string | null;
  decision_approved: boolean;
  assessed_on: string | null;
  annual_cost: number | null;
  cost_basis: string | null;
  cost_visible: boolean;
  missing: string[];
  services: CardRef[];
  processes: CardRef[];
  capabilities: CardRef[];
  dependent_applications: CardRef[];
  /** 0 is a recorded count; null is not recorded. */
  number_of_users: number | null;
  authoritative_data: CardRef[];
  alternatives: CardRef[];
  /** The open assessments the application is part of. */
  assessments: { id: string; name: string }[];
}
export interface TimeRationalization {
  applications: TimeRow[];
  thresholds: { low_max: number; high_min: number };
  summary: Record<TimeProposal | "applications" | "decided" | "differs", number>;
  restricted: boolean;
}

export interface ChangeFacts {
  action: string | null;
  state: string | null;
  delivery_status: string | null;
  evidence: string | null;
  evidence_missing: boolean;
}
export interface DeliveryRow extends CardRef {
  status: string | null;
  start_date: string | null;
  end_date: string | null;
  transitions: (ChangeFacts & { card: CardRef })[];
}
export interface DomainChanges {
  domain: string | null;
  target_recorded: boolean;
  changes: number;
  planned: number;
  partly: number;
  delivered: number;
  not_stated: number;
  untraced: number;
  baseline_missing: number;
}
export interface ArchitectureChanges {
  /** Every architecture domain, also one without a planned card. */
  domains: DomainChanges[];
  changes: (CardRef & {
    domain: string | null;
    state: string;
    actions: string[];
    baseline: CardRef | null;
    baseline_missing: boolean;
    projects: (CardRef & ChangeFacts & { end_date: string | null; objectives: CardRef[] })[];
    used_by: CardRef[];
    traced: boolean;
    delivery: "planned" | "partly" | "delivered" | "not_stated";
  })[];
  waves: { wave: string; projects: DeliveryRow[] }[];
  backlog: (DeliveryRow & { reason: "undated" | "not_approved" })[];
  summary: Record<
    | "changes"
    | "traced"
    | "untraced"
    | "planned"
    | "partly"
    | "delivered"
    | "not_stated"
    | "without_objective"
    | "baseline_missing"
    | "backlog",
    number
  >;
  restricted: boolean;
}

export interface Replacements {
  replacements: {
    predecessor: CardRef & { state: string };
    successor: CardRef & { state: string };
    retirement_date: string | null;
    projects: CardRef[];
    owners: CardRef[];
    dependents: CardRef[];
    not_moved: CardRef[];
    open_points: string[];
  }[];
  restricted?: boolean;
}

export type Result =
  | "compliant"
  | "non_compliant"
  | "approved_exception"
  | "not_assessed"
  | "not_applicable";

export interface ProjectAlignment {
  project: CardRef & { status: string | null; cancelled: boolean; end_date: string | null };
  gate: GateState;
  /** Whether an approval is valid today, apart from the gate. */
  approval: ApprovalNow;
  review_need: ReviewNeed;
  board: BoardState;
  owners: CardRef[];
  objectives: (CardRef & { paths: { initiative: CardRef | null }[] })[];
  changes: (ChangeFacts & { card: CardRef; card_state: string; owners: CardRef[]; also_used: boolean })[];
  /** Everything it uses; `only_used` leaves out what it also changes. */
  uses: CardRef[];
  only_used: CardRef[];
  summary: Record<"affected" | "changed" | "changed_and_used" | "only_used" | "delivered", number>;
  depends_on: CardRef[];
  risks:
    | { id: string; reference: string; title: string; status: string; level: string | null; cards: CardRef[] }[]
    | null;
  gaps: { id: string; reference: string; status: string; card: CardRef }[] | null;
  standards: {
    results: Partial<Record<Result, number>>;
    uses: { asset: CardRef; product: CardRef; result: Result; standard: string | null }[];
  } | null;
  criteria: string[];
  can_manage: boolean;
  can_review: boolean;
  can_approve: boolean;
  restricted: boolean;
}

export type ApprovalNow = "valid" | "replaced" | "none";
export type ReviewNeed = "governed" | "ungoverned" | "exempt" | "predates" | "unknown";
interface BoardReview {
  id: string;
  title: string;
  status: string;
  decision_date: string | null;
  reason: string | null;
}
/** The board decision that applies to a project, and the review under way. */
export interface BoardState {
  /** The connected workflow is on: the board decides the assessment. */
  active: boolean;
  /** The reader may not see the reviews. */
  withheld: boolean;
  decision: BoardReview | null;
  open: BoardReview | null;
  can_raise: boolean;
}

export interface StoredItem {
  id: string;
  criterion: string;
  card: CardRef | null;
  result: Result;
  exception_id: string | null;
  evidence: string | null;
}
export type Recommendation = "reuse" | "integrate" | "consolidate" | "retain";
export interface AssessmentRights {
  can_manage: boolean;
  can_review: boolean;
  can_approve: boolean;
}
export interface AssessmentSubject {
  kind: "project_alignment" | "application_overlap" | "open_source" | "security_alignment" | "ai_readiness";
  card: CardRef;
  /** The other application of an overlap assessment. */
  related?: CardRef;
  criteria: string[];
}
export interface StoredAssessment {
  id: string;
  title: string;
  recommendation?: Recommendation | null;
  scope: string;
  as_of: string;
  status: string;
  created_by: Person | null;
  reviewed_by: Person | null;
  review_note: string | null;
  decided_by: Person | null;
  decided_at: string | null;
  decision_note: string | null;
  /** The board review that decides, or decided, this assessment. */
  review_id?: string | null;
  items?: StoredItem[];
}

export type Coverage = "met" | "partially_met" | "not_met" | "not_assessed" | "not_applicable";
export interface CapabilityAssessment {
  id: string;
  status: "draft" | "submitted" | "reviewed" | "confirmed" | "superseded";
  assessed_on: string;
  scope: string;
  current_level: number | null;
  current_coverage: Coverage;
  evidence: string | null;
  target_level: number | null;
  target_criteria: string | null;
  target_source: string | null;
  target_approved_by: Person | null;
  target_approved_at: string | null;
  created_by: Person | null;
  reviewed_by: Person | null;
  review_note: string | null;
  confirmed_by: Person | null;
  confirmed_for: Person | null;
  confirmed_at: string | null;
}

export interface Gap {
  id: string;
  reference: string;
  card: CardRef;
  basis: "maturity" | "coverage";
  status: "open" | "closure_submitted" | "closed" | "withdrawn";
  original: {
    current_level: number | null;
    target_level: number | null;
    gap: number | null;
    current_coverage: Coverage;
    acceptance_criteria: string | null;
  };
  target: { revision: number; level: number | null; acceptance_criteria: string | null };
  progress: {
    assessed_on: string | null;
    current_level: number | null;
    current_coverage: Coverage | null;
    remaining_gap: number | null;
    target_met: boolean | null;
  };
  target_revisions: {
    revision: number;
    status: "proposed" | "approved" | "rejected";
    target_level: number | null;
    acceptance_criteria: string | null;
    source: string | null;
    reason: string | null;
    proposed_by: Person | null;
    decided_by: Person | null;
  }[];
  finding: string | null;
  projects: (CardRef & { note: string | null })[];
  closure_evidence: string | null;
  created_by: Person | null;
  created_at: string | null;
  decided_by: Person | null;
  decided_at: string | null;
  /** Only when one gap is read. */
  can_edit?: boolean;
  can_approve?: boolean;
}

export interface CapabilityAssessments {
  latest_recorded: { level: number | null; assessed_on: string | null; confirmed: boolean };
  latest_confirmed: {
    level: number | null;
    assessed_on: string;
    confirmed_by: Person | null;
    confirmed_for: Person | null;
  } | null;
  assessments: CapabilityAssessment[];
  gaps: Gap[];
  can_edit: boolean;
  delegations: {
    id: string;
    delegate: Person | null;
    valid_until: string;
    reason: string;
    revoked_at: string | null;
  }[];
  can_delegate: boolean;
  can_review: boolean;
  can_confirm: boolean;
  can_approve: boolean;
}

export type SupportState = "unsupported" | "extended" | "within_first" | "within_second" | "later" | "unknown";
export interface SupportFacts {
  product: CardRef;
  version: string | null;
  category: string | null;
  support_end: string | null;
  extended_support_end: string | null;
  extended_confirmed: boolean;
  source: string | null;
  state: SupportState;
  days: number | null;
  replacements: CardRef[];
}
export interface TechnologyExposure {
  exposures: (SupportFacts & {
    id: string;
    asset: CardRef | null;
    role: string | null;
    environment: string | null;
    applications: CardRef[];
    services: CardRef[];
    criticality: string | null;
  })[];
  products: (SupportFacts & { providers: CardRef[]; used: boolean })[];
  days: { first: number; second: number };
  summary: Record<
    SupportState | "products_in_use" | "products_dated" | "affected_applications" | "without_replacement",
    number
  >;
  restricted: boolean;
}

export interface CloudReuse {
  environments: (CardRef & {
    state: string;
    deployment_model: string | null;
    service_model: string[];
    country: string | null;
    region: string | null;
    environment: string[];
    owners: CardRef[];
    governed_by: CardRef[];
    providers: CardRef[];
    consumers: CardRef[];
    storage: (CardRef & { usable_gb: number | null; allocated_gb: number | null; assessed_on: string | null })[];
    planned_demand: number;
  })[];
  demand: {
    id: string;
    project: CardRef;
    environment: CardRef;
    kind: "planned" | "in_use";
    status: string | null;
    start: string | null;
    end: string | null;
    annual_cost: number | null;
    cost_visible: boolean;
    funding: string | null;
    assessment: string | null;
    open_points: string[];
    position: "defer" | "conditional" | "ready_for_decision";
    closed: boolean;
    alternatives: CardRef[];
  }[];
  summary: Record<
    | "environments"
    | "applications"
    | "applications_in_cloud"
    | "planned_demand"
    | "not_funded"
    | "without_assessment"
    | "readiness_assessed",
    number
  >;
  restricted: boolean;
}

export type DataSource = CardRef & { scope: string | null };
export interface DataOwnership {
  data: (CardRef & {
    owners: CardRef[];
    steward: string | null;
    domains: CardRef[];
    domain_owners: CardRef[];
    producers: CardRef[];
    maintainers: CardRef[];
    consumers: CardRef[];
    custodians: CardRef[];
    stored_in: CardRef[];
    sources: DataSource[];
    source_conflict: "conflict" | "review" | null;
    classification: string | null;
    /** yes | no | notAssessed; independent of the classification. */
    personal_data: string | null;
    retention_years: number | null;
    glossary: string | null;
    missing: string[];
    attributes: (CardRef & {
      owners: CardRef[];
      owner_inherited: boolean;
      sources: DataSource[];
      source_conflict: "conflict" | "review" | null;
      classification: string | null;
      glossary: string | null;
    })[];
  })[];
  summary: Record<
    | "data"
    | "owned"
    | "without_owner"
    | "without_domain"
    | "without_glossary"
    | "without_source"
    | "without_classification"
    | "personal_data"
    | "personal_data_not_assessed"
    | "conflicts"
    | "source_review",
    number
  > & { owned_pct: number | null };
  restricted: boolean;
}

export interface TraceStep {
  model_id: string;
  model: string;
  kind: string;
  entity: string | null;
  namespace: string | null;
  standing: string;
  pinned: number | null;
  latest: number | null;
  untyped_columns: number;
  issues: string[];
  /** Tables only: bound to the catalog. */
  in_catalog: boolean | null;
}
export interface DataModelTrace {
  available: boolean;
  concepts: {
    id: string;
    concept: string;
    model_id: string;
    model: string;
    standing: string;
    counted: boolean;
    data: CardRef[];
    status: "complete" | "partial" | "not_assessed";
    catalog: "verified" | "not_verified" | null;
    chains: TraceStep[][];
  }[];
  summary:
    | (Record<"concepts" | "complete" | "catalog_verified" | "partial" | "not_assessed" | "not_approved", number> & {
        coverage_pct: number | null;
      })
    | null;
  restricted: boolean;
}

export interface IntegrationLandscape {
  interfaces: (CardRef & {
    state: string;
    producers: CardRef[];
    consumers: CardRef[];
    delivers: CardRef[];
    receives: CardRef[];
    functions: CardRef[];
    routed_through: CardRef[];
    circuits: CardRef[];
    pattern: string | null;
    types: string[];
    frequency: string | null;
    documentation: string | null;
    reach: string[];
    missing: string[];
    duplicates: CardRef[];
  })[];
  summary: Record<
    "interfaces" | "national" | "sectoral" | "routed" | "duplicates" | "incomplete" | "undocumented",
    number
  >;
  restricted: boolean;
}

export interface ReadinessFinding {
  kind: "missing_field" | "missing_relation" | "invalid_value" | "conflict" | "unconfirmed_current" | "stale";
  key?: string;
  side?: "source" | "target";
  label?: string;
}
export interface InventoryReadiness {
  cards: (CardRef & {
    approval: string;
    eligible: boolean;
    ready: boolean;
    owners: CardRef[];
    findings: ReadinessFinding[];
  })[];
  types: {
    type: string;
    category: string;
    cards: number;
    eligible: number;
    drafts: number;
    ready: number;
    ready_pct: number | null;
  }[];
  owners: {
    id: string;
    owner: CardRef | null;
    cards: number;
    eligible: number;
    ready: number;
    ready_pct: number | null;
  }[];
  pending: { id: string; label: string; kind: string }[];
  summary: Record<
    "cards" | "eligible" | "drafts" | "ready" | "circles" | ReadinessFinding["kind"],
    number
  > & { ready_pct: number | null };
  restricted: boolean;
}

export interface EvidencePack {
  requirements: {
    id: string;
    kind: "block" | "attribute" | "relationship";
    label: Record<string, string> | null;
    types: string[];
    elements: string[];
    domain: string | null;
    /** The inactive building blocks it is mapped to, by name. It counts all the same. */
    inactive: Record<string, Record<string, string>>;
    result: Result;
    artifact: CardRef | null;
    /** Who answers for the approved card: people, then owning units. */
    owners?: { name: string }[];
    artifact_hidden: boolean;
    artifact_approved: boolean | null;
    evidence: string | null;
    recorded_by: string | null;
    ready: boolean;
  }[];
  pack: {
    id: string;
    title: string;
    scope: string;
    status: string;
    as_of: string;
    rule_version: string;
    reviewed_by: string | null;
    decided_by: string | null;
    decided_at: string | null;
    decision_note: string | null;
  } | null;
  has_draft: boolean;
  has_approved: boolean;
  summary: Record<
    | "source_items"
    | "mapped"
    | "applicable"
    | "evidenced"
    | "deviations"
    | "missing"
    | "not_applicable"
    | "not_assessed",
    number
  > & { readiness_pct: number | null };
  can_manage: boolean;
  can_review: boolean;
  can_approve: boolean;
  restricted: boolean;
}

interface DecisionFigures {
  period: { key: string };
  eligible: number;
  on_time: number;
  late: number;
  open: number;
  pct: number | null;
}
interface BenefitAmount {
  currency: string;
  planned: number;
  reported: number;
  confirmed: number;
}
interface BenefitCounts {
  benefits: number;
  actuals_awaiting_finance: number;
  actuals_confirmed: number;
}
export type ReviewOutcome =
  | "approved"
  | "conditional"
  | "approved_unspecified"
  | "rejected"
  | "overdue"
  | "pending";

/** Where a project stands at the mandatory review; exactly one of these. */
export type GateState =
  | "approved"
  | "approved_late"
  | "review_overdue"
  | "bypassed"
  | "went_ahead_rejected"
  | "in_review"
  | "not_reached"
  | "rejected"
  | "exempt"
  | "predates"
  | "undetermined"
  | "date_unknown";
export type ConditionFigures = Record<
  | "due"
  | "closed"
  | "closed_on_time"
  | "timed"
  | "overdue"
  | "awaiting_verification"
  | "waived"
  | "closed_early"
  | "not_yet_due"
  | "total",
  number
> & { closure_pct: number | null };
export interface ExecutiveValue {
  gate: {
    states: Record<GateState, number>;
    projects: number;
    reached: number;
    in_time: number;
    compliance_pct: number | null;
    confirmed_bypass: number;
    rule_ratified: boolean;
  };
  period: { key: string };
  available_periods: string[];
  projects: (CardRef & {
    review: ReviewNeed;
    reviewed_on: string | null;
    start_date: string | null;
    late: boolean | null;
    status: string | null;
    gate: GateState;
    predates: boolean;
    approval: ApprovalNow;
    decision_date_is_entry: boolean;
    /** Conditions known only as text; nothing says whether they were met. */
    conditions: { text: string | null; as_of: string } | null;
    /** The recorded conditions of the decision that applies. */
    condition_work: ConditionFigures | null;
    warnings: string[];
    outcome: ReviewOutcome | "exempt" | "predates" | "unknown";
    alignment: string;
  })[];
  governance: Record<
    "projects" | "required" | "reviewed" | "on_time" | "late" | "date_unknown" | "exempt" | "predates" | "undetermined",
    number
  > & { on_time_pct: number | null; outcomes: Record<ReviewOutcome, number> };
  /** FC05-24-R02 over the approvals in force. */
  conditions: ConditionFigures & { not_tracked: number };
  alignment: Record<"assessed" | "approved" | "conditional" | "rejected" | "not_assessed", number> & {
    assessed_pct: number | null;
  };
  decisions: { current: DecisionFigures; previous: DecisionFigures };
  kpis: (CardRef & {
    objectives: CardRef[];
    owners: string[];
    source: string | null;
    unit: string | null;
    frequency: string | null;
    baseline: number | null;
    baseline_on: string | null;
    actual: number | null;
    measured_on: string | null;
    target: number | null;
    target_on: string | null;
    result: "met" | "not_met" | "not_assessed";
    change: number | null;
  })[];
  kpi_summary: { kpis: number; assessed: number; met: number; met_pct: number | null };
  benefits: {
    fiscal_year: number;
    counts: BenefitCounts;
    previous_counts: BenefitCounts;
    amounts: BenefitAmount[] | null;
    previous_amounts: BenefitAmount[] | null;
  } | null;
  restricted: boolean;
}

/** The assessment in force of a report row, or the newest one. */
export interface LatestAssessment {
  status: string;
  as_of: string;
  recommendation: Recommendation | null;
  results: Record<string, Result>;
}
interface Assessing extends AssessmentRights {
  criteria: string[];
  can_assess: boolean;
}

interface Digitized extends CardRef {
  owners: CardRef[];
  automation: string | null;
  maturity: string | null;
  supported_by: CardRef[];
  automated_by: CardRef[];
}
interface AutomationShare {
  levels: Record<string, number>;
  assessed: number;
  total: number;
}
export interface CandidateDelivery extends CardRef {
  through: CardRef | null;
  action: string | null;
  delivery_status: string | null;
  status: string | null;
  end_date: string | null;
}
export interface Digitization {
  candidates: (CardRef & {
    automation: string;
    eligibility: "recorded" | "not_recorded";
    owners: CardRef[];
    direct: CandidateDelivery[];
    indirect: CandidateDelivery[];
  })[];
  level_unknown: CardRef[];
  candidate_summary: Record<
    | "candidates"
    | "with_project"
    | "only_indirect"
    | "without_project"
    | "eligibility_unknown"
    | "level_unknown"
    | "assessed"
    | "max_level",
    number
  > & { rule_ratified: boolean };
  services: (Digitized & {
    audience: string | null;
    channels: string[];
    processes: CardRef[];
    manual_processes: CardRef[];
    platforms: (CardRef & { scope: string[]; access: string[] })[];
  })[];
  processes: (Digitized & { services: CardRef[] })[];
  distribution: { services: AutomationShare; processes: AutomationShare };
  channels: Record<string, number>;
  without_channel: number;
  restricted: boolean;
}

export interface ApplicationOverlap extends Assessing {
  pairs: {
    id: string;
    first: CardRef;
    second: CardRef;
    basis: "functional" | "capability";
    shared: CardRef[];
    capabilities: CardRef[];
    only_first: CardRef[];
    only_second: CardRef[];
    similarity: number | null;
    assessment: LatestAssessment | null;
  }[];
  summary: { pairs: number; functional: number; decided: number | null; applications: number; comparable: number };
  restricted: boolean;
}

interface Licensed extends CardRef {
  model: string | null;
  verified: boolean;
  expression: string | null;
  reference: string | null;
  licenses: CardRef[];
  assessment: LatestAssessment | null;
}
export interface OpenSourceAdoption extends Assessing {
  applications: (Licensed & {
    open_components: CardRef[];
    unverified_components: CardRef[];
    components: number;
  })[];
  products: (Licensed & { version: string | null; state: string; used_by: CardRef[] })[];
  summary: Record<
    | "applications"
    | "verified"
    | "open_source"
    | "labelled_only"
    | "unknown"
    | "using_components"
    | "with_components",
    number
  > & { models: Record<string, number> };
  restricted: boolean;
}

export interface Capacity {
  count: number;
  cpu: number | null;
  ram_gb: number | null;
  missing: number;
}
export interface InfrastructureConcentration {
  scopes: (CardRef & {
    assets: Record<string, number>;
    hosts: Capacity;
    virtual_servers: Capacity;
    physical_servers: Capacity;
    untyped_servers: number;
    without_environment: number;
    applications: CardRef[];
    critical: CardRef[];
    oldest_update: string | null;
  })[];
  applications: (CardRef & {
    criticality: string | null;
    hosts: CardRef[];
    locations: CardRef[];
    review: boolean;
  })[];
  summary: Record<
    "applications" | "hosted" | "critical" | "criticality_known" | "one_host" | "without_location",
    number
  >;
  restricted: boolean;
}

export interface SecurityAlignment extends Assessing {
  assets: (CardRef & {
    criticality: string | null;
    classification: string | null;
    authentication: string[];
    mfa: string | null;
    can_be_secured: boolean;
    protections: (CardRef & { field: string; functions: string[] })[];
    policies: CardRef[];
    risks: { id: string; reference: string; title: string; level: string | null }[] | null;
    assessment: LatestAssessment | null;
  })[];
  summary: Record<"applications" | "mapped" | "critical_unmapped" | "data_objects" | "classified", number> & {
    assessed: number | null;
  };
  restricted: boolean;
}

export interface AiReadiness extends Assessing {
  use_cases: (CardRef & {
    lifecycle: string | null;
    stage: "planned" | "pilot" | "implemented" | null;
    oversight: string | null;
    value: string | null;
    problem: string | null;
    owners: CardRef[];
    needs: CardRef[];
    kpis: CardRef[];
    solution: CardRef[];
    data: CardRef[];
    hosting: CardRef[];
    policies: CardRef[];
    protections: CardRef[];
    unbounded_agents: CardRef[];
    open_points: string[];
    assessment: LatestAssessment | null;
  })[];
  summary: Record<"use_cases" | "planned" | "pilot" | "implemented" | "other" | "with_open_points", number> & {
    assessed: number | null;
  };
  restricted: boolean;
}
