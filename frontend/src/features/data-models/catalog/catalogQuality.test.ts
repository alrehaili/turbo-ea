import { describe, expect, it } from "vitest";
import { humanizeKey, tableQuality } from "./catalogQuality";
import { COUPONS, CUSTOMERS, GRAPH, ORDERS } from "./catalogTestGraph";

const t = (k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k);
const keys = (r: ReturnType<typeof tableQuality>) => r.items.map((i) => i.key);

describe("humanizeKey", () => {
  it("turns a snake or kebab key into a sentence-case label", () => {
    expect(humanizeKey("column_defaults")).toBe("Column defaults");
    expect(humanizeKey("unique_indexes_without_constraint")).toBe("Unique indexes without constraint");
    expect(humanizeKey("check-constraints")).toBe("Check constraints");
    expect(humanizeKey("_x_")).toBe("X");
    expect(humanizeKey("")).toBe("");
  });
});

describe("tableQuality", () => {
  it("reads unknown nullability, unmapped types and out-of-scope keys off the table", () => {
    const q = tableQuality(GRAPH, ORDERS, t);
    expect(keys(q)).toEqual(["null", "unmapped", "scope"]);
    expect(q.items[0]).toEqual({
      key: "null",
      severity: "warning",
      text: 'dataModels.catalog.finding.SRC_NULLABILITY_UNKNOWN {"count":1,"of":4}',
    });
    expect(q.items[1].severity).toBe("info");
    expect(q.items[2].text).toContain('"count":2');
    expect(q.named).toEqual(["SRC_NULLABILITY_UNKNOWN"]);
  });

  it("says when constraints are not reported and a composite key's order is unverified", () => {
    const q = tableQuality(GRAPH, CUSTOMERS, t);
    expect(keys(q)).toEqual(["constraints", "keys"]);
    expect(q.items[1].text).toContain('"count":1,"of":1');
    expect(q.named).toEqual(["CONSTRAINTS_NOT_REPORTED"]);
  });

  it("explains a boundary stub with how many of its columns are shown", () => {
    const q = tableQuality(GRAPH, COUPONS, t);
    expect(keys(q)).toEqual(["boundary"]);
    expect(q.items[0].text).toContain('"shown":1,"count":6');
    expect(q.named).toEqual([]);
  });

  it("flags missing types, list-order columns and missing parents", () => {
    const table = {
      ...ORDERS,
      foreign_keys_out_of_scope: 0,
      foreign_keys_parent_missing: 3,
      columns: [
        { ...ORDERS.columns[0], native_type: null },
        { ...ORDERS.columns[1], ordinal_basis: "array_order" as const },
      ],
    };
    const q = tableQuality({ ...GRAPH, findings: [] }, table, t);
    expect(keys(q)).toEqual(["type", "order", "missing"]);
    expect(q.items.map((i) => i.severity)).toEqual(["warning", "info", "warning"]);
  });

  it("finds nothing to say about a clean table", () => {
    const table = { ...CUSTOMERS, constraints_reported: true, keys: [] };
    expect(tableQuality({ ...GRAPH, findings: [] }, table, t)).toEqual({ items: [], named: [] });
  });
});
