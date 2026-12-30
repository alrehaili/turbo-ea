import { describe, expect, it } from "vitest";
import { filterReferenceItems } from "./referenceItemOptions";

const items = [
  { id: "1", code: "A1", name: "Online payments" },
  { id: "2", code: "PAY", name: "Billing" },
  { id: "3", code: "B2", name: "Case management" },
];
const codes = (query: string) => filterReferenceItems(items, query).map((i) => i.code);

describe("filterReferenceItems", () => {
  it("finds an element by its code or its name, best match first", () => {
    expect(codes("pay")).toEqual(["PAY", "A1"]);
    // The start of a word before the middle of one, whatever the order given.
    expect(codes("m")).toEqual(["B2", "A1"]);
    expect(codes(" CASE ")).toEqual(["B2"]);
    expect(codes("nothing")).toEqual([]);
  });

  it("offers every element without a query", () => {
    expect(codes("  ")).toEqual(["A1", "PAY", "B2"]);
  });
});
