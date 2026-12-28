/** What `/arb` answers. The server decides which steps a reader is offered. */
export type ReviewStatus = "scheduled" | "deferred" | "recorded" | "approved" | "conditional" | "rejected";
export type Outcome = "approved" | "conditional" | "rejected";
export type EarlierApproval = "remains_valid" | "no_longer_valid";
export type SupersedeKind = "replacement" | "correction";

export interface CardBrief {
  id: string;
  name: string;
  type: string;
}
export interface BoardPerson {
  id: string;
  display_name: string | null;
}

export interface Review {
  id: string;
  title: string;
  subject: CardBrief | null;
  summary: string | null;
  status: ReviewStatus;
  decision_notes: string | null;
  decided_at: string | null;
  decision_date: string | null;
  /** Nobody recorded the day; the day of entry stands in for it. */
  decision_date_is_entry: boolean;
  origin: string;
  in_force: boolean;
  replaced_on: string | null;
  replaced_kind: SupersedeKind | null;
  voided_at: string | null;
}

export interface RelatedReview {
  id: string;
  title: string;
  status: ReviewStatus;
  kind: SupersedeKind | null;
  decision_date: string | null;
  in_force: boolean;
}

export type ConditionState = "proposed" | "open" | "awaiting_verification" | "closed" | "waived" | "replaced";
export interface BoardCondition {
  id: string;
  text: string;
  evidence_required: string;
  criterion: string | null;
  owner: BoardPerson | null;
  due_date: string | null;
  original_due_date: string | null;
  state: ConditionState;
  overdue: boolean;
  closed_at: string | null;
  waived_by: BoardPerson | null;
  waived_at: string | null;
  waive_reason: string | null;
  can_waive: boolean;
}

/** A project and its assessment, as the reports read them. */
export interface ReviewGovernance {
  connected: boolean;
  is_project: boolean;
  review_need: string | null;
  gate: string | null;
  approval: "valid" | "replaced" | "none" | null;
  warnings: string[];
  /** What still stands between this review and an approval. */
  missing: string[];
  assessment: { id: string; title: string; status: string; reviewed_at: string | null } | null;
  assessment_withheld: boolean;
}

export type ReviewAction =
  | "edit"
  | "delete"
  | "defer"
  | "decide"
  | "link_assessment"
  | "record"
  | "confirm"
  | "replace"
  | "void";

export type BoardEvidence = { kind: string; id?: string; name?: string; text?: string } | { kind: string; hidden: true };

export interface ReviewDetail extends Review {
  raised_by: BoardPerson | null;
  decision_makers: { user_id: string | null; name: string | null }[];
  decided_by: BoardPerson | null;
  recorded_by: BoardPerson | null;
  recorded_at: string | null;
  confirmed_by: BoardPerson | null;
  confirmed_at: string | null;
  /** The recorded decision that waits for its confirmation. */
  proposed: {
    outcome: Outcome;
    reason: string | null;
    earlier_approval: EarlierApproval | null;
  } | null;
  proposed_date: string | null;
  committee: string | null;
  meeting_date: string | null;
  participants: string | null;
  minutes_reference: string | null;
  evidence: BoardEvidence[];
  earlier_approval: EarlierApproval | null;
  voided_by: BoardPerson | null;
  void_reason: string | null;
  earlier: RelatedReview | null;
  later: RelatedReview[];
  conditions: BoardCondition[];
  governance: ReviewGovernance;
  actions: Record<ReviewAction, boolean>;
  context: {
    // ``risk_count`` is null when the reader may not view risks.
    impact: { total_affected: number; critical_count: number; risk_count: number | null } | null;
    risks: { id: string; reference: string; title: string; level: string; status: string }[];
    adrs: { id: string; title: string; status: string }[];
    exceptions: { id: string; standard: string; status: string; expiry_date: string | null }[];
    /** Context blocks the caller has no module permission for (FR-02). */
    withheld?: ("risks" | "adrs" | "exceptions")[];
  };
}

export const REVIEW_COLOR: Record<ReviewStatus, "info" | "success" | "error" | "warning"> = {
  scheduled: "info",
  deferred: "warning",
  recorded: "warning",
  approved: "success",
  conditional: "success",
  rejected: "error",
};

export const isApproval = (status: ReviewStatus): boolean => status === "approved" || status === "conditional";

/** The earlier approval whose fate a decision has to state, or `null`. An approval
 *  nobody named is found by the server for a project of the connected workflow. */
export function statesEarlierApproval(review: ReviewDetail): boolean {
  const { earlier, governance } = review;
  if (earlier) return earlier.in_force && isApproval(earlier.status) && earlier.kind !== "correction";
  return governance.connected && governance.approval === "valid";
}
