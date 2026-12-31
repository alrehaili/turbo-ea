import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FieldDef } from "@/types";
import { isRestrictedField, isShownByDefault, useOptionalFields } from "./fieldVisibility";

const field = (key: string, over: Partial<FieldDef> = {}): FieldDef => ({
  key,
  label: key,
  type: "text",
  ...over,
});

describe("isShownByDefault", () => {
  it.each([
    ["a text", { f: "x" }, true],
    ["an explicit No", { f: false }, true],
    ["a zero", { f: 0 }, true],
    ["a list", { f: ["a"] }, true],
    ["an empty text", { f: "" }, false],
    ["an empty list", { f: [] }, false],
    ["null", { f: null }, false],
    ["nothing recorded", {}, false],
    ["no attributes", undefined, false],
  ])("decides on an optional field with %s", (_what, attributes, shown) => {
    expect(isShownByDefault(field("f"), attributes)).toBe(shown);
  });

  it("always shows a required field, a yes/no one included", () => {
    expect(isShownByDefault(field("f", { required: true }), {})).toBe(true);
    expect(isShownByDefault(field("f", { required: true, type: "boolean" }), {})).toBe(true);
  });

  it("shows a restricted cost, filled or not, and folds an empty one the reader may see", () => {
    const cost = field("f", { type: "cost" });
    expect(isShownByDefault(cost, {}, false)).toBe(true);
    expect(isShownByDefault(cost, {}, true)).toBe(false);
    expect(isShownByDefault(cost, {})).toBe(false);
  });
});

describe("isRestrictedField", () => {
  it("is a cost field without the right to see costs, and nothing else", () => {
    expect(isRestrictedField({ type: "cost" }, false)).toBe(true);
    expect(isRestrictedField({ type: "cost" }, true)).toBe(false);
    expect(isRestrictedField({ type: "number" }, false)).toBe(false);
  });
});

describe("useOptionalFields", () => {
  const fields = [field("a"), field("b"), field("c", { required: true }), field("d")];
  const keys = (list: FieldDef[]) => list.map((f) => f.key);

  it("folds empty optional fields, and unfolds them in their own place", () => {
    const { result } = renderHook(() => useOptionalFields(fields, { b: 0 }, true));
    expect(keys(result.current.shown)).toEqual(["b", "c"]);
    expect(result.current.optionalCount).toBe(2);
    expect(result.current.showOptional).toBe(false);

    act(() => result.current.toggleOptional());
    expect(keys(result.current.shown)).toEqual(["a", "b", "c", "d"]);
    expect(result.current.optionalCount).toBe(2);
    expect(result.current.showOptional).toBe(true);

    act(() => result.current.toggleOptional());
    expect(keys(result.current.shown)).toEqual(["b", "c"]);
  });

  it("unfolds for each new request, and only then", () => {
    const { result, rerender } = renderHook(
      ({ on }: { on?: number }) => useOptionalFields(fields, {}, true, on),
      { initialProps: {} as { on?: number } },
    );
    expect(result.current.showOptional).toBe(false);
    rerender({ on: 1 });
    expect(result.current.showOptional).toBe(true);
    act(() => result.current.toggleOptional());
    rerender({ on: 1 });
    expect(result.current.showOptional).toBe(false);
    rerender({ on: 2 });
    expect(result.current.showOptional).toBe(true);
  });
});
