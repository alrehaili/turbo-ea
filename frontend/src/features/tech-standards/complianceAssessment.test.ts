import { describe, expect, it } from "vitest";
import { assessmentView } from "./complianceAssessment";

describe("assessmentView (assessment F11)", () => {
  it("keeps the old behaviour when the server sends no assessment", () => {
    expect(assessmentView(undefined)).toEqual({ kind: "unknown" });
    expect(assessmentView(null)).toEqual({ kind: "unknown" });
  });

  it("reads an unavailable assessment as unassessed, with its reason", () => {
    expect(assessmentView({ status: "unavailable", reason: { code: "no_governed_category" } })).toEqual({
      kind: "unassessed",
      reasonCode: "no_governed_category",
    });
    expect(assessmentView({ status: "unavailable" })).toEqual({ kind: "unassessed", reasonCode: null });
  });

  it("carries the assessed population and coverage", () => {
    expect(
      assessmentView({ status: "ok", assessed: 3, population: 12, coverage_pct: 25 }),
    ).toEqual({ kind: "assessed", assessed: 3, population: 12, coveragePct: 25 });
    expect(assessmentView({ status: "ok" })).toEqual({
      kind: "assessed",
      assessed: 0,
      population: 0,
      coveragePct: null,
    });
  });
});
