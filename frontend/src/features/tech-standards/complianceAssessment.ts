/**
 * Whether the standards-compliance scan assessed anything (assessment F11).
 *
 * `/tech-standards/compliance-scan` returns the violation rows and, beside
 * them, the assessed population behind GOV-03. A zero is only reassuring when
 * that population exists; otherwise the tab says why nothing was assessed.
 */
export interface ComplianceAssessment {
  status: "ok" | "unavailable";
  reason?: { code: string } | null;
  assessed?: number | null;
  compliant?: number | null;
  violating?: number | null;
  population?: number | null;
  compliance_pct?: number | null;
  coverage_pct?: number | null;
}

export type AssessmentView =
  | { kind: "assessed"; assessed: number; population: number; coveragePct: number | null }
  | { kind: "unassessed"; reasonCode: string | null }
  | { kind: "unknown" };

/** How the Compliance tab should present the scan's assessment block. */
export function assessmentView(assessment: ComplianceAssessment | null | undefined): AssessmentView {
  if (!assessment) return { kind: "unknown" };
  if (assessment.status === "ok") {
    return {
      kind: "assessed",
      assessed: assessment.assessed ?? 0,
      population: assessment.population ?? 0,
      coveragePct: assessment.coverage_pct ?? null,
    };
  }
  return { kind: "unassessed", reasonCode: assessment.reason?.code ?? null };
}
