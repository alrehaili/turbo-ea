import { describe, expect, it } from "vitest";
import {
  columnHandleId,
  extent,
  isKeyColumn,
  layoutTables,
  physicalSize,
  tableHandleId,
  toFlow,
  visibleColumns,
  PHYSICAL_FOOTER,
  PHYSICAL_HEADER,
  PHYSICAL_ROW,
} from "./catalogGraphAdapter";
import { CUSTOMERS, GRAPH, ORDERS } from "./catalogTestGraph";

const none = { tableId: null, relationshipId: null };

describe("catalogGraphAdapter", () => {
  it("sizes a table by its rows, header only when collapsed", () => {
    expect(physicalSize(ORDERS, false).height).toBe(PHYSICAL_HEADER + 4 * PHYSICAL_ROW);
    expect(physicalSize(ORDERS, true).height).toBe(PHYSICAL_HEADER);
  });

  it("lays every table out, a parent left of its child", () => {
    const pos = layoutTables(GRAPH, new Set());
    expect(Object.keys(pos).sort()).toEqual(["t-coupons", "t-customers", "t-orders"]);
    expect(pos["t-customers"].x).toBeLessThan(pos["t-orders"].x);
  });

  it("makes one node per table and one edge per foreign key, carrying the DTO unchanged", () => {
    const pos = layoutTables(GRAPH, new Set());
    const { nodes, edges } = toFlow(GRAPH, pos, new Set(), none);
    expect(nodes.map((n) => [n.id, n.type])).toEqual([
      ["t-orders", "catalogTable"],
      ["t-customers", "catalogTable"],
      ["t-coupons", "catalogTable"],
    ]);
    expect(nodes[1].data.table).toBe(CUSTOMERS);
    expect(edges.map((e) => [e.id, e.source, e.target, e.type])).toEqual([
      ["r-cust", "t-orders", "t-customers", "catalogFk"],
      ["r-coupon", "t-orders", "t-coupons", "catalogFk"],
      ["r-self", "t-customers", "t-customers", "catalogFk"],
    ]);
    expect(edges[1].data?.relationship.parent_optionality).toBe("unknown");
    expect(edges[0].data?.childName).toBe("orders");
    expect(edges[0].data?.parentName).toBe("customers");
  });

  it("anchors an edge on its first mapped column, or the header when collapsed", () => {
    const pos = { "t-orders": { x: 0, y: 400 }, "t-customers": { x: 600, y: 0 }, "t-coupons": { x: 0, y: 0 } };
    const open = toFlow(GRAPH, pos, new Set(), none).edges[0];
    expect(open.sourceHandle).toBe(columnHandleId("c-o-cust", "r"));
    expect(open.targetHandle).toBe(columnHandleId("c-c-id", "l"));
    const folded = toFlow(GRAPH, pos, new Set(["t-orders"]), none).edges[0];
    expect(folded.sourceHandle).toBe(tableHandleId("r"));
    expect(folded.targetHandle).toBe(columnHandleId("c-c-id", "l"));
  });

  it("leaves from the left when the parent is to the left, and loops right on a self reference", () => {
    const pos = { "t-orders": { x: 700, y: 0 }, "t-customers": { x: 0, y: 0 }, "t-coupons": { x: 0, y: 600 } };
    const [cust, , self] = toFlow(GRAPH, pos, new Set(), none).edges;
    expect(cust.sourceHandle).toBe(columnHandleId("c-o-cust", "l"));
    expect(cust.targetHandle).toBe(columnHandleId("c-c-id", "r"));
    expect(self.sourceHandle).toBe(columnHandleId("c-c-ref", "r"));
    expect(self.targetHandle).toBe(columnHandleId("c-c-id", "r"));
  });

  it("marks the selection and highlights the selected key's columns on both ends", () => {
    const pos = layoutTables(GRAPH, new Set());
    const { nodes, edges } = toFlow(GRAPH, pos, new Set(), { tableId: "t-orders", relationshipId: "r-cust" });
    expect(nodes.find((n) => n.id === "t-orders")?.selected).toBe(true);
    expect(nodes.find((n) => n.id === "t-customers")?.selected).toBe(false);
    expect(edges.find((e) => e.id === "r-cust")?.selected).toBe(true);
    expect(nodes.find((n) => n.id === "t-orders")?.data.highlightedColumnIds).toEqual(["c-o-cust"]);
    expect(nodes.find((n) => n.id === "t-customers")?.data.highlightedColumnIds).toEqual(["c-c-id"]);
    expect(nodes.find((n) => n.id === "t-coupons")?.data.highlightedColumnIds).toEqual([]);
  });

  it("drops an edge whose table is not in the graph instead of inventing one", () => {
    const g = { ...GRAPH, tables: GRAPH.tables.filter((t) => t.id !== "t-coupons") };
    const { edges } = toFlow(g, layoutTables(g, new Set()), new Set(), none);
    expect(edges.map((e) => e.id)).toEqual(["r-cust", "r-self"]);
  });

  it("counts a column in any reported key as a key column", () => {
    expect(ORDERS.columns.filter((c) => isKeyColumn(ORDERS, c)).map((c) => c.name)).toEqual(["id", "customer_id", "coupon_id"]);
    // tenant is only in the composite primary key, flagged on the column too
    expect(CUSTOMERS.columns.filter((c) => isKeyColumn(CUSTOMERS, c)).map((c) => c.name)).toEqual(["id", "tenant", "referrer_id"]);
    const keyed = { ...CUSTOMERS, keys: [{ id: "k", kind: "unique" as const, column_ids: ["c-c-region"], order_verified: true }] };
    expect(isKeyColumn(keyed, CUSTOMERS.columns[1])).toBe(true);
  });

  it("picks the drawn columns by display mode without touching the table", () => {
    const before = JSON.stringify(ORDERS);
    expect(visibleColumns(ORDERS, "all", false)).toHaveLength(4);
    expect(visibleColumns(ORDERS, "keys", false).map((c) => c.name)).toEqual(["id", "customer_id", "coupon_id"]);
    expect(visibleColumns(ORDERS, "tables", false)).toEqual([]);
    expect(visibleColumns(ORDERS, "all", true)).toEqual([]);
    expect(JSON.stringify(ORDERS)).toBe(before);
  });

  it("sizes keys mode with a footer only when columns were left out", () => {
    expect(physicalSize(ORDERS, false, "keys").height).toBe(PHYSICAL_HEADER + 3 * PHYSICAL_ROW + PHYSICAL_FOOTER);
    expect(physicalSize(ORDERS, false, "tables").height).toBe(PHYSICAL_HEADER);
    const allKeys = { ...ORDERS, columns: ORDERS.columns.slice(0, 3) };
    expect(physicalSize(allKeys, false, "keys").height).toBe(PHYSICAL_HEADER + 3 * PHYSICAL_ROW);
  });

  it("measures the bounding box of laid-out tables", () => {
    expect(extent({}, {})).toEqual({ width: 0, height: 0 });
    const pos = { a: { x: 10, y: 0 }, b: { x: 100, y: 50 } };
    const size = { a: { width: 50, height: 20 }, b: { width: 30, height: 40 } };
    expect(extent(pos, size)).toEqual({ width: 120, height: 90 });
  });

  it("lays out fifty unlinked tables in a wide grid, not one column", () => {
    const tables = Array.from({ length: 50 }, (_, i) => ({ ...ORDERS, id: `t${i}`, name: `t${i}` }));
    const graph = { ...GRAPH, tables, relationships: [] };
    const pos = layoutTables(graph, new Set());
    const xs = new Set(Object.values(pos).map((p) => p.x));
    expect(xs.size).toBeGreaterThan(3);
  });

  it("marks tables linked to the selected one as related and dims the rest", () => {
    const pos = layoutTables(GRAPH, new Set());
    const { nodes, edges } = toFlow(GRAPH, pos, new Set(), { tableId: "t-coupons", relationshipId: null });
    const n = Object.fromEntries(nodes.map((x) => [x.id, x.data]));
    expect(n["t-orders"].related).toBe(true);
    expect(n["t-orders"].dimmed).toBe(false);
    expect(n["t-customers"].related).toBe(false);
    expect(n["t-customers"].dimmed).toBe(true);
    expect(n["t-coupons"].related).toBe(false);
    expect(n["t-coupons"].dimmed).toBe(false);
    const e = Object.fromEntries(edges.map((x) => [x.id, x]));
    expect(e["r-coupon"].data?.highlighted).toBe(true);
    expect(e["r-coupon"].zIndex).toBe(1);
    expect(e["r-cust"].data?.dimmed).toBe(true);
    expect(e["r-cust"].zIndex).toBe(0);
  });

  it("dims nothing when no table is selected and passes the labels option to every edge", () => {
    const pos = layoutTables(GRAPH, new Set());
    const { nodes, edges } = toFlow(GRAPH, pos, new Set(), { tableId: null, relationshipId: null }, { showLabels: true });
    expect(nodes.every((x) => !x.data.dimmed && !x.data.related)).toBe(true);
    expect(edges.every((x) => x.data?.showLabel && !x.data.dimmed && !x.data.highlighted)).toBe(true);
  });

  it("anchors on the header when keys mode hides the key's column, and counts hidden columns", () => {
    const pos = layoutTables(GRAPH, new Set());
    const { nodes, edges } = toFlow(GRAPH, pos, new Set(), { tableId: null, relationshipId: null }, { mode: "tables" });
    expect(nodes.every((x) => x.data.columns.length === 0 && x.data.hiddenColumns === 0)).toBe(true);
    expect(edges.find((x) => x.id === "r-cust")?.sourceHandle).toMatch(/^table:/);
    const keys = toFlow(GRAPH, pos, new Set(), { tableId: null, relationshipId: null }, { mode: "keys" });
    expect(keys.nodes.find((x) => x.id === "t-orders")?.data.hiddenColumns).toBe(1);
    expect(keys.edges.find((x) => x.id === "r-cust")?.sourceHandle).toMatch(/^c-o-cust:[lr]$/);
  });
});
