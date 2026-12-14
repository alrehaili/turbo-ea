import { describe, expect, it } from "vitest";
import { dmContent, dmView } from "@/test/fixtures/dataModel";
import {
  ENTITY_WIDTH,
  crowsFootEnd,
  edgeSides,
  project,
  rowHandleId,
  summaryHandleId,
} from "./erdProjection";

const content = dmContent;
const view = dmView;

describe("crowsFootEnd", () => {
  it.each([
    [0, 1, "zero-one"],
    [1, 1, "one-one"],
    [0, null, "zero-many"],
    [1, null, "one-many"],
    [1, 5, "one-many"],
    [2, 2, "one-many"],
  ] as const)("(%s, %s) is %s", (min, max, end) => {
    expect(crowsFootEnd(min, max)).toBe(end);
  });
});

describe("handle ids", () => {
  it("are keyed on the attribute id and the side", () => {
    expect(rowHandleId("a1", "l")).toBe("a1:l");
    expect(rowHandleId("a1", "r")).toBe("a1:r");
    expect(summaryHandleId("l")).toBe("entity:l");
  });
});

describe("edgeSides", () => {
  it("leaves a child on the left from its right side", () => {
    expect(edgeSides(0, ENTITY_WIDTH)).toEqual(["r", "l"]);
  });
  it("leaves a child on the right from its left side", () => {
    expect(edgeSides(ENTITY_WIDTH, 0)).toEqual(["l", "r"]);
  });
  it("loops on the right when the boxes overlap horizontally", () => {
    expect(edgeSides(0, ENTITY_WIDTH - 1)).toEqual(["r", "r"]);
    expect(edgeSides(ENTITY_WIDTH - 1, 0)).toEqual(["r", "r"]);
    expect(edgeSides(40, 40)).toEqual(["r", "r"]);
  });
  it("takes the box width as a parameter", () => {
    expect(edgeSides(0, 100, 100)).toEqual(["r", "l"]);
    expect(edgeSides(0, 100, 101)).toEqual(["r", "r"]);
  });
});

describe("project", () => {
  it("places entities at their layout and sorts rows by ordinal with derived badges", () => {
    const { nodes } = project(
      content(),
      view({ cust: { x: 0, y: 10, collapsed: false }, ord: { x: 600, y: 20, collapsed: false } }),
    );
    const cust = nodes.find((n) => n.id === "cust")!;
    expect(cust.type).toBe("dmEntity");
    expect(cust.position).toEqual({ x: 0, y: 10 });
    expect(cust.data.stub).toBe(false);
    expect(cust.data.rows.map((r) => [r.attribute.name, r.badges])).toEqual([
      ["id", ["PK"]],
      ["email", ["AK"]],
    ]);
    const ord = nodes.find((n) => n.id === "ord")!;
    // FK comes from the mapping, and badges keep the PK, FK, AK order.
    expect(ord.data.rows.map((r) => r.badges)).toEqual([["PK"], ["PK", "FK"]]);
  });

  it("draws the edge from the child's FK row to the parent's key row, facing each other", () => {
    const { edges } = project(
      content(),
      view({ cust: { x: 600, y: 0, collapsed: false }, ord: { x: 0, y: 0, collapsed: false } }),
    );
    expect(edges).toHaveLength(1);
    const e = edges[0];
    expect(e).toMatchObject({
      id: "rel",
      type: "dmRelationship",
      source: "ord",
      target: "cust",
      sourceHandle: "o-cust:r",
      targetHandle: "c-id:l",
      selected: false,
    });
    expect(e.data).toEqual({
      relationshipId: "rel",
      name: "places",
      parentEnd: "one-one",
      childEnd: "zero-many",
      identifying: true,
      description: "Each Order refers to exactly one Customer",
      columns: 1,
      parentUnknown: false,
    });
  });

  it("anchors on the summary when the entity is collapsed", () => {
    const { nodes, edges } = project(
      content(),
      view({ cust: { x: 600, y: 0, collapsed: true }, ord: { x: 0, y: 0, collapsed: false } }),
    );
    expect(nodes.find((n) => n.id === "cust")!.data.collapsed).toBe(true);
    expect(edges[0].sourceHandle).toBe("o-cust:r");
    expect(edges[0].targetHandle).toBe("entity:l");
  });

  it("anchors on the summary when a relationship has no mapping yet", () => {
    const c = content();
    c.relationships[0].fk = [];
    const { edges } = project(
      c,
      view({ cust: { x: 0, y: 0, collapsed: false }, ord: { x: 600, y: 0, collapsed: false } }),
    );
    expect(edges[0].sourceHandle).toBe("entity:l");
    expect(edges[0].targetHandle).toBe("entity:r");
    expect(edges[0].data!.columns).toBe(0);
  });

  it("shows an unplaced far end as a collapsed stub in a column of its own", () => {
    const c = content();
    c.entities.push({ id: "prod", name: "Product", definition: null });
    c.relationships.push({ ...c.relationships[0], id: "rel2", parent_entity_id: "prod", fk: [] });
    const { nodes, edges } = project(c, view({ ord: { x: 0, y: 0, collapsed: false } }), { stubX: -500 });
    const stubs = nodes.filter((n) => n.data.stub);
    expect(stubs.map((n) => [n.id, n.position])).toEqual([
      ["cust", { x: -500, y: 0 }],
      ["prod", { x: -500, y: 140 }],
    ]);
    expect(stubs.every((n) => n.data.collapsed)).toBe(true);
    // The stub's rows are hidden, so the edge meets its summary.
    expect(edges.find((e) => e.id === "rel")!.targetHandle).toMatch(/^entity:/);
  });

  it("uses -360 as the default stub column", () => {
    const { nodes } = project(content(), view({ ord: { x: 0, y: 0, collapsed: false } }));
    expect(nodes.find((n) => n.id === "cust")!.position).toEqual({ x: -360, y: 0 });
  });

  it("leaves out a relationship when neither end is placed", () => {
    expect(project(content(), view({})).edges).toEqual([]);
  });

  it("highlights both mapped columns of the selected relationship", () => {
    const { nodes, edges } = project(
      content(),
      view({ cust: { x: 0, y: 0, collapsed: false }, ord: { x: 600, y: 0, collapsed: false } }),
      { selectedRelationshipId: "rel" },
    );
    expect(nodes.find((n) => n.id === "cust")!.data.selectedAttributeIds).toEqual(["c-id"]);
    expect(nodes.find((n) => n.id === "ord")!.data.selectedAttributeIds).toEqual(["o-cust"]);
    expect(edges[0].selected).toBe(true);
  });

  it("highlights nothing without a selection, and falls back to the name as description", () => {
    const { nodes, edges } = project(
      content({ descriptions: {} }),
      view({ cust: { x: 0, y: 0, collapsed: false }, ord: { x: 600, y: 0, collapsed: false } }),
    );
    expect(nodes.every((n) => n.data.selectedAttributeIds.length === 0)).toBe(true);
    expect(edges[0].data!.description).toBe("places");
  });

  it("gives an entity without attributes no rows", () => {
    const c = content();
    c.entities.push({ id: "empty", name: "Empty", definition: null });
    const { nodes } = project(c, view({ empty: { x: 0, y: 0, collapsed: false } }));
    expect(nodes.find((n) => n.id === "empty")!.data.rows).toEqual([]);
  });

  it("marks a boundary table and a relationship whose parent optionality is unknown", () => {
    const c = content();
    const [first, second] = c.entities;
    c.entities = c.entities.map((e) =>
      e.id === second.id ? { ...e, source_ref: { role: "boundary", boundary: true } } : e,
    );
    c.relationships = c.relationships.map((r, i) => (i === 0 ? { ...r, parent_min_known: false } : r));
    const placed = Object.fromEntries(c.entities.map((e, i) => [e.id, { x: i * 400, y: 0, collapsed: false }]));
    const { nodes, edges } = project(c, view(placed));
    expect(nodes.find((n) => n.id === second.id)!.data.boundary).toBe(true);
    expect(nodes.find((n) => n.id === first.id)!.data.boundary).toBe(false);
    expect(edges.find((e) => e.id === c.relationships[0].id)!.data!.parentUnknown).toBe(true);
    expect(edges.filter((e) => e.data!.parentUnknown)).toHaveLength(1);
  });
});

