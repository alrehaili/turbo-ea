import { describe, expect, it } from "vitest";
import { columnHandleId, layoutTables, physicalSize, tableHandleId, toFlow, PHYSICAL_HEADER, PHYSICAL_ROW } from "./catalogGraphAdapter";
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
});
