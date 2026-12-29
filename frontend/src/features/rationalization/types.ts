/** What the rationalization endpoints answer. */
import type { TimeProposal } from "@/features/govorg-reports/types";

export const TIME_DECISIONS = ["undecided", "tolerate", "invest", "migrate", "eliminate"] as const;
export type TimeDecision = (typeof TIME_DECISIONS)[number];
export type AssessmentStatus = "draft" | "active" | "completed" | "archived";

export const assessmentPath = (id: string) => `/rationalization?assessment=${encodeURIComponent(id)}`;

export const isOpenStatus = (status: AssessmentStatus) => status === "draft" || status === "active";

export const DECISION_COLOR: Record<TimeDecision, "default" | "info" | "success" | "warning" | "error"> = {
  undecided: "default",
  tolerate: "info",
  invest: "success",
  migrate: "warning",
  eliminate: "error",
};

export interface CardBrief {
  id: string;
  name: string;
  type: string;
  archived?: boolean;
}

export interface Decision {
  id: string;
  card: CardBrief | null;
  time_decision: TimeDecision;
  successor: CardBrief | null;
  initiative: CardBrief | null;
  /** The card's own while the assessment is open, and what it was at completion afterwards. */
  annual_cost: number | null;
  cost_basis: string | null;
  cost_visible: boolean;
  planned_savings: number | null;
  business_fit: number | null;
  technical_fit: number | null;
  proposal: TimeProposal | null;
  rationale: string | null;
  risk_note: string | null;
  notes: string | null;
  progress: number;
}

export interface Assessment {
  id: string;
  name: string;
  description: string | null;
  status: AssessmentStatus;
  target_savings: number | null;
  created_at: string | null;
}

/** Amounts are null for a reader who may not see costs. */
export interface AssessmentSummary extends Assessment {
  decision_count: number;
  planned_savings_total: number | null;
}

export interface AssessmentDetail extends Assessment {
  decisions: Decision[];
  may_delete: boolean;
  next_statuses: AssessmentStatus[];
  summary: {
    decision_count: number;
    by_decision: Partial<Record<TimeDecision, number>>;
    planned_savings_total: number | null;
    target_savings: number | null;
  };
}

export interface HistoryEntry {
  id: string;
  action: "assessment_created" | "assessment_updated" | "decision_added" | "decision_updated" | "decision_removed";
  card: CardBrief | null;
  /** A field without values is one whose content the history does not repeat. */
  changes: Record<string, { old?: string | number | null; new?: string | number | null }>;
  user_display_name: string | null;
  occurred_at: string;
}
