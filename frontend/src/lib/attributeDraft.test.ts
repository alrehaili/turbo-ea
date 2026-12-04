import { describe, expect, it } from "vitest";
import { applyAttributeDraft } from "./attributeDraft";

describe("applyAttributeDraft", () => {
  it("sets the drafted values and removes the cleared keys, leaving the rest", () => {
    expect(
      applyAttributeDraft({ a: 1, b: 2, keep: 3 }, { values: { a: 9 }, cleared: ["b"] }),
    ).toEqual({ a: 9, keep: 3 });
  });

  it("does not change the attributes it was given", () => {
    const base = { a: 1, b: 2 };
    applyAttributeDraft(base, { values: { a: 5 }, cleared: ["b"] });
    expect(base).toEqual({ a: 1, b: 2 });
  });
});
