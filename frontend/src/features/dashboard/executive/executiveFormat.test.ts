import { describe, expect, it } from "vitest";
import i18n from "@/i18n";
import { deliveryTone, pct, unavailableReason } from "./executiveFormat";

describe("pct", () => {
  it("is null for an unknown value, never 0%", () => {
    expect(pct(null)).toBeNull();
    expect(pct(undefined)).toBeNull();
    expect(pct(0)).toBe("0%");
    expect(pct(66.66)).toBe("66.7%");
  });
});

describe("deliveryTone", () => {
  it("takes the worst state that has initiatives", () => {
    expect(deliveryTone({ onTrack: 3, atRisk: 1, offTrack: 1 })).toBe("offTrack");
    expect(deliveryTone({ onTrack: 3, atRisk: 1, offTrack: 0 })).toBe("atRisk");
    expect(deliveryTone({ onTrack: 3, atRisk: 0, offTrack: 0 })).toBe("onTrack");
  });

  it("does not treat not-reported initiatives as healthy", () => {
    expect(deliveryTone({ onTrack: 0, atRisk: 0, offTrack: 0, notReported: 5 })).toBe("none");
    expect(deliveryTone(undefined)).toBe("none");
  });
});

describe("unavailableReason", () => {
  const t = i18n.getFixedT("en", "common");

  it("explains a pending decision or later release per indicator, never by ID", () => {
    const strategy = unavailableReason({ slot: "strategy", reason: { code: "decision_pending", decisions: ["D-21"] } }, t);
    expect(strategy).toBe("Shown once strategic KPIs have ratified targets and verified measurements.");
    const value = unavailableReason({ slot: "value", reason: { code: "later_phase", phase: 4 } }, t);
    expect(value).toBe("Shown once realised benefits are confirmed by Finance.");
    expect(`${strategy} ${value}`).not.toMatch(/D-\d|phase/i);
  });

  it("keeps the specific wording for other reasons and falls back plainly", () => {
    expect(unavailableReason({ slot: "delivery", reason: { code: "not_reported" } }, t)).toBe(
      "No in-flight initiative has a current status report.",
    );
    expect(unavailableReason({ slot: "delivery", reason: { code: "something_new" } }, t)).toBe(
      "The source for this figure has not been agreed yet.",
    );
  });
});
