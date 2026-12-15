import { describe, expect, it } from "vitest";
import { columnBadges, compositePartners, nullText } from "./catalogColumns";
import { CUSTOMERS, ORDERS } from "./catalogTestGraph";
import type { CatalogGraphTable } from "@/types";

const t = (k: string) => k.split(".").pop()!;

describe("catalogColumns", () => {
  it("names nullability as reported, and unknown as unknown", () => {
    expect(nullText(ORDERS.columns[0], t)).toBe("notNull");
    expect(nullText(ORDERS.columns[2], t)).toBe("nullUnknown");
    expect(nullText(CUSTOMERS.columns[3], t)).toBe("nullable");
  });

  it("badges primary and foreign keys from the column's flags", () => {
    expect(columnBadges(ORDERS, ORDERS.columns[0])).toEqual(["PK"]);
    expect(columnBadges(ORDERS, ORDERS.columns[1])).toEqual(["FK"]);
    expect(columnBadges(ORDERS, ORDERS.columns[3])).toEqual([]);
  });

  it("badges UQ for a unique flag or a one-column unique key, never on a primary key's own flag", () => {
    const table: CatalogGraphTable = {
      ...ORDERS,
      columns: [{ ...ORDERS.columns[0], unique: true }, ORDERS.columns[1], ORDERS.columns[2], { ...ORDERS.columns[3], unique: true }],
      keys: [...ORDERS.keys, { id: "u1", kind: "unique", column_ids: ["c-o-cust"], order_verified: true }],
    };
    expect(columnBadges(table, table.columns[0])).toEqual(["PK"]);
    expect(columnBadges(table, table.columns[1])).toEqual(["FK", "UQ"]);
    expect(columnBadges(table, table.columns[3])).toEqual(["UQ"]);
  });

  it("badges UQ+ for a composite unique key and names the columns it is unique with", () => {
    const table: CatalogGraphTable = {
      ...ORDERS,
      keys: [
        ...ORDERS.keys,
        { id: "u2", kind: "unique", column_ids: ["c-o-cust", "c-o-coupon"], order_verified: true },
        { id: "u3", kind: "unique", column_ids: ["c-o-cust", "c-o-ghost"], order_verified: true },
      ],
    };
    expect(columnBadges(table, table.columns[1])).toEqual(["FK", "UQ+"]);
    expect(compositePartners(table, table.columns[1])).toEqual(["customer_id, coupon_id", "customer_id, ?"]);
    expect(compositePartners(table, table.columns[0])).toEqual([]);
    // a composite primary key is not a unique key
    expect(compositePartners(CUSTOMERS, CUSTOMERS.columns[0])).toEqual([]);
    expect(columnBadges(CUSTOMERS, CUSTOMERS.columns[2])).toEqual(["PK"]);
  });
});
