import { describe, expect, it } from "vitest";
import { groupByPurpose, purposeOf, usesPurposes } from "./relationPurpose";

const rt = (key: string, purpose?: string | null) => ({ key, purpose });

describe("relationPurpose", () => {
  it("lists the groups in display order, the rest last, and no empty one", () => {
    const groups = groupByPurpose(
      [rt("x"), rt("c", "change"), rt("o1", "ownership"), rt("o2", "ownership"), rt("y", "gone")],
      (r) => r,
    );
    expect(groups.map((g) => [g.purpose, g.items.map((i) => i.key)])).toEqual([
      ["ownership", ["o1", "o2"]],
      ["change", ["c"]],
      ["other", ["x", "y"]],
    ]);
  });

  it("reads an unset or unknown purpose as none", () => {
    expect(purposeOf(rt("a", null))).toBe("other");
    expect(usesPurposes([rt("a"), rt("b", "gone")])).toBe(false);
    expect(usesPurposes([rt("a"), rt("b", "data")])).toBe(true);
  });
});
