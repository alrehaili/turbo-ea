import { describe, expect, it } from "vitest";
import { isPpmCostField } from "./ppmCostFields";

describe("ppmCostFields", () => {
  it("is true for those fields on an Initiative only", () => {
    expect(isPpmCostField("Initiative", "costBudget")).toBe(true);
    expect(isPpmCostField("Initiative", "costActual")).toBe(true);
    expect(isPpmCostField("Initiative", "costTotalAnnual")).toBe(false);
    expect(isPpmCostField("Application", "costBudget")).toBe(false);
    expect(isPpmCostField("initiative", "costBudget")).toBe(false);
    expect(isPpmCostField(null, "costBudget")).toBe(false);
    expect(isPpmCostField(undefined, "costActual")).toBe(false);
  });
});
