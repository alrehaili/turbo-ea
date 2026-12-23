/** Answers of the GovOrg reports (`backend/app/api/v1/govorg_reports.py`) and of the
 *  assessment store (`architecture_assessments.py`). */
export interface CardRef {
  id: string;
  name: string;
  type: string;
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
  })[];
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
  > & { coverage_pct: number | null };
  restricted: boolean;
}

export interface CapabilityRow extends CardRef {
  parent_id: string | null;
  importance: string | null;
  owners: CardRef[];
  realized_through: (CardRef & { approved: boolean })[];
  realization: "approved" | "not_approved" | "none";
  applications: CardRef[];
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
  cost_visible: boolean;
  missing: string[];
  services: CardRef[];
  processes: CardRef[];
  capabilities: CardRef[];
  dependent_applications: CardRef[];
  authoritative_data: CardRef[];
  alternatives: CardRef[];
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
export interface ArchitectureChanges {
  changes: (CardRef & {
    state: string;
    actions: string[];
    baseline: CardRef | null;
    baseline_missing: boolean;
    projects: (CardRef & ChangeFacts & { end_date: string | null; objectives: CardRef[] })[];
    used_by: CardRef[];
    traced: boolean;
  })[];
  waves: { wave: string; projects: DeliveryRow[] }[];
  backlog: (DeliveryRow & { reason: "undated" | "not_approved" })[];
  summary: Record<
    "changes" | "traced" | "untraced" | "without_objective" | "baseline_missing" | "backlog",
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
  project: CardRef & { status: string | null; end_date: string | null };
  owners: CardRef[];
  objectives: (CardRef & { paths: { initiative: CardRef | null }[] })[];
  changes: (ChangeFacts & { card: CardRef; card_state: string; owners: CardRef[] })[];
  uses: CardRef[];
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

export interface StoredItem {
  id: string;
  criterion: string;
  card: CardRef | null;
  result: Result;
  exception_id: string | null;
  evidence: string | null;
}
export interface StoredAssessment {
  id: string;
  title: string;
  scope: string;
  as_of: string;
  status: string;
  created_by: Person | null;
  reviewed_by: Person | null;
  review_note: string | null;
  decided_by: Person | null;
  decided_at: string | null;
  decision_note: string | null;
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
