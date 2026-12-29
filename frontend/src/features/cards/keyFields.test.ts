import { describe, expect, it } from "vitest";
import type { CardType, FieldDef } from "@/types";
import { KEY_FIELD_LIMIT, pickKeyFields } from "./keyFields";

const f = (key: string, extra: Partial<FieldDef> = {}): FieldDef =>
  ({ key, label: key, type: "text", ...extra }) as FieldDef;

const typeWith = (
  fields: FieldDef[],
  extra: { config?: Record<string, unknown>; description?: FieldDef[] } = {},
): CardType =>
  ({
    key: "T",
    fields_schema: [
      ...(extra.description
        ? [{ section: "__description", fields: extra.description }]
        : []),
      { section: "One", fields },
    ],
    section_config: extra.config ?? {},
  }) as unknown as CardType;

const none = { hiddenFieldKeys: new Set<string>() };
const keys = (fields: FieldDef[]) => fields.map((x) => x.key);

describe("pickKeyFields", () => {
  it("keeps only filled fields, in metamodel order; an explicit No is filled", () => {
    const type = typeWith([f("a"), f("b"), f("c"), f("d", { type: "boolean" })]);
    expect(keys(pickKeyFields(type, { c: "3", a: "1", b: "", d: false }, none))).toEqual([
      "a",
      "c",
      "d",
    ]);
  });

  it("gives the places to required fields, then to the heaviest", () => {
    const type = typeWith([
      f("light", { weight: 0 }),
      f("plain"),
      f("heavy", { weight: 3 }),
      f("required", { required: true, weight: 0 }),
    ]);
    const values = { light: "x", plain: "x", heavy: "x", required: "x" };
    expect(keys(pickKeyFields(type, values, { ...none, limit: 1 }))).toEqual(["required"]);
    expect(keys(pickKeyFields(type, values, { ...none, limit: 2 }))).toEqual([
      "heavy",
      "required",
    ]);
    expect(keys(pickKeyFields(type, values, { ...none, limit: 3 }))).toEqual([
      "plain",
      "heavy",
      "required",
    ]);
  });

  it("stops at the limit", () => {
    const fields = Array.from({ length: KEY_FIELD_LIMIT + 2 }, (_, i) => f(`k${i}`));
    const values = Object.fromEntries(fields.map((x) => [x.key, "x"]));
    expect(pickKeyFields(typeWith(fields), values, none)).toHaveLength(KEY_FIELD_LIMIT);
  });

  it("leaves out a field the subtype hides, bookkeeping and long text", () => {
    const type = typeWith([
      f("hidden"),
      f("hierarchyLevel"),
      f("notes", { type: "multiline_text" }),
      f("shown"),
    ]);
    const values = { hidden: "x", hierarchyLevel: "2", notes: "x", shown: "x" };
    expect(
      keys(pickKeyFields(type, values, { hiddenFieldKeys: new Set(["hidden"]) })),
    ).toEqual(["shown"]);
  });

  it("leaves out costs for a reader who may not see them", () => {
    const type = typeWith([f("cost", { type: "cost" })]);
    expect(keys(pickKeyFields(type, { cost: 5 }, none))).toEqual(["cost"]);
    expect(pickKeyFields(type, { cost: 5 }, { ...none, canViewCosts: false })).toEqual([]);
  });

  it("gives nothing from a section hidden in Card Layout", () => {
    const type = typeWith([f("a")], { config: { "custom:0": { hidden: true } } });
    expect(pickKeyFields(type, { a: "x" }, none)).toEqual([]);
  });

  it("leaves out a section the caller skips, by its place among the sections", () => {
    const type = {
      ...typeWith([f("a")], { description: [f("d")] }),
      fields_schema: [
        { section: "__description", fields: [f("d")] },
        { section: "One", fields: [f("a", { required: true })] },
        { section: "Two", fields: [f("b")] },
      ],
    } as unknown as CardType;
    const values = { a: "x", b: "x", d: "x" };
    const skipSection = (key: string) => key === "custom:0";
    expect(keys(pickKeyFields(type, values, { ...none, skipSection }))).toEqual(["b"]);
    expect(keys(pickKeyFields(type, values, none))).toEqual(["a", "b"]);
  });

  it("offers the Description section's fields only when asked", () => {
    const type = typeWith([f("a")], { description: [f("d")] });
    const values = { a: "x", d: "x" };
    expect(keys(pickKeyFields(type, values, none))).toEqual(["a"]);
    expect(
      keys(pickKeyFields(type, values, { ...none, includeDescriptionFields: true })),
    ).toEqual(["d", "a"]);
  });

  it("gives nothing for a type that is not loaded or a card without values", () => {
    expect(pickKeyFields(undefined, { a: 1 }, none)).toEqual([]);
    expect(pickKeyFields(typeWith([f("a")]), null, none)).toEqual([]);
  });
});
