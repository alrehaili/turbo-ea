import { describe, expect, it } from "vitest";
import type { DmConceptRelationship, DmContent, DmView } from "@/types";
import {
  CONCEPT_HEIGHT,
  CONCEPT_WIDTH,
  EDGE_SPACING,
  FRAME_PAD,
  FRAME_TITLE,
  borderPoint,
  curveBetween,
  edgeOffsets,
  frameAround,
  projectConceptual,
  type ConceptNodeData,
  type ContextNodeData,
  type GroupNodeData,
  type SemanticEdgeData,
} from "./conceptualProjection";

const rel = (over: Partial<DmConceptRelationship>): DmConceptRelationship => ({
  id: "r",
  name: "rel",
  source_entity_id: null,
  source_context_id: null,
  target_entity_id: null,
  target_context_id: null,
  reverse_name: null,
  definition: null,
  directed: true,
  source_cardinality: null,
  target_cardinality: null,
  relation_type: null,
  origin: "manual",
  inventory_source_card_id: null,
  inventory_target_card_id: null,
  inventory_fingerprint: null,
  ...over,
});

const content = (over: Partial<DmContent> = {}): DmContent => ({
  schema_version: 3,
  kind: "conceptual",
  revision: 1,
  entities: [
    { id: "a", name: "A", definition: null, group_id: "g" },
    { id: "b", name: "B", definition: "Bee" },
  ],
  attributes: [],
  keys: [],
  relationships: [],
  traces: [
    { id: "t", entity_id: "a", card_id: "ca", mapping_kind: "realizes_concept", rationale: null, card: { id: "ca", type: "DataObject", name: "A card" } },
  ],
  descriptions: {},
  context_refs: [{ id: "x", card_id: "cx", role: "scope", ordinal: 0, card: { id: "cx", type: "BusinessProcess", name: "Sell", status: "ACTIVE" } }],
  groups: [
    { id: "g", name: "Parties", description: null, ordinal: 0, domain_card_id: null },
    { id: "empty", name: "Empty", description: null, ordinal: 1, domain_card_id: null },
  ],
  concept_relationships: [],
  ...over,
});

const view = (elements: DmView["elements"]): DmView => ({ id: "v", name: "Main", elements, view_revision: 1 });

describe("projectConceptual", () => {
  it("highlights relationship endpoints without selecting them as a draggable multi-selection", () => {
    const model = content({ concept_relationships: [rel({ id: "business", source_entity_id: "a", target_context_id: "x" })] });
    const result = projectConceptual(model, { id: "v", name: "Main", elements: {}, view_revision: 1 }, { selectedId: "business" });
    expect(result.nodes.find((n) => n.id === "a")?.data.related).toBe(true);
    expect(result.nodes.find((n) => n.id === "x")?.data.related).toBe(true);
    expect(result.nodes.find((n) => n.id === "b")?.data.related).toBe(false);
    expect(result.nodes.some((n) => n.selected)).toBe(false);
    expect(result.edges.find((e) => e.id === "business")?.selected).toBe(true);
  });

  it("relates nothing when the model has no relationships list at all", () => {
    const model = content();
    delete (model as Partial<DmContent>).concept_relationships;
    const result = projectConceptual(model, view({}), { selectedId: "a" });
    expect(result.nodes.every((n) => n.data.related === false || n.type === "dmGroup")).toBe(true);
    expect(result.nodes.find((n) => n.id === "a")?.selected).toBe(true);
  });

  it("draws concepts, context cards and group frames, each as its own kind", () => {
    const p = projectConceptual(content(), view({ a: { x: 0, y: 0, collapsed: false }, x: { x: 500, y: 0, collapsed: false } }));
    const byId = new Map(p.nodes.map((n) => [n.id, n]));
    expect(byId.get("a")!.type).toBe("dmConcept");
    expect((byId.get("a")!.data as ConceptNodeData).card).toEqual({ id: "ca", type: "DataObject", name: "A card" });
    expect((byId.get("b")!.data as ConceptNodeData).card).toBeNull();
    expect(byId.get("x")!.type).toBe("dmContext");
    expect(byId.get("x")!.data as ContextNodeData).toMatchObject({ name: "Sell", type: "BusinessProcess", role: "scope", missing: false });
    expect(byId.get("g")!.type).toBe("dmGroup");
    expect((byId.get("g")!.data as GroupNodeData).members).toBe(1);
    // Frames sit behind; dragging them moves their member concepts.
    expect(byId.get("g")!.zIndex).toBe(-1);
    expect(byId.get("g")!.draggable).toBe(true);
  });

  it("frames a group around its concepts and keeps an empty group's saved frame", () => {
    const p = projectConceptual(
      content(),
      view({ a: { x: 100, y: 200, collapsed: false }, empty: { x: 7, y: 8, collapsed: false, width: 400, height: 300 } }),
    );
    const g = p.nodes.find((n) => n.id === "g")!;
    expect(g.position).toEqual({ x: 100 - FRAME_PAD, y: 200 - FRAME_PAD - FRAME_TITLE });
    expect(g.width).toBe(CONCEPT_WIDTH + 2 * FRAME_PAD);
    const empty = p.nodes.find((n) => n.id === "empty")!;
    expect(empty.position).toEqual({ x: 7, y: 8 });
    expect([empty.width, empty.height]).toEqual([400, 300]);
  });

  it("gives what the view has not placed a slot below what it has, flagged as unplaced", () => {
    const p = projectConceptual(content(), view({ a: { x: 0, y: 0, collapsed: false } }));
    const b = p.nodes.find((n) => n.id === "b")!;
    expect((b.data as ConceptNodeData).unplaced).toBe(true);
    expect(b.position.y).toBeGreaterThan(CONCEPT_HEIGHT);
    const x = p.nodes.find((n) => n.id === "x")!;
    expect(x.position).not.toEqual(b.position);
  });

  it("names a missing context card by its captured label", () => {
    const p = projectConceptual(
      content({
        context_refs: [{ id: "x", card_id: "gone", role: "context", ordinal: 0, card_missing: true }],
        card_labels: { gone: { name: "Old process", type: "BusinessProcess" } },
      }),
      view({}),
    );
    expect(p.nodes.find((n) => n.id === "x")!.data as ContextNodeData).toMatchObject({ name: "Old process", missing: true });
  });

  it("draws one edge per saved relationship with what it means, and hides context on request", () => {
    const rels = [
      rel({ id: "r1", source_entity_id: "a", target_entity_id: "b", target_cardinality: "1..*" }),
      rel({
        id: "r2",
        source_context_id: "x",
        target_entity_id: "a",
        relation_type: "relUses",
        origin: "inventory",
        inventory_source_card_id: null,
        inventory_target_card_id: "ca",
        inventory_fingerprint: "f",
      }),
      rel({ id: "ghost", source_entity_id: "a", target_entity_id: "nowhere" }),
    ];
    const p = projectConceptual(content({ concept_relationships: rels }), view({}));
    expect(p.edges.map((e) => e.id)).toEqual(["r1", "r2"]);
    const [e1, e2] = p.edges.map((e) => e.data as SemanticEdgeData);
    expect(e1).toMatchObject({ betweenConcepts: true, touchesContext: false, sourceCardinality: null, targetCardinality: "1..*", origin: "manual" });
    expect(e2).toMatchObject({ betweenConcepts: false, touchesContext: true, origin: "inventory", provenanceUnavailable: true });
    expect(p.edges[1].source).toBe("x");
    const hidden = projectConceptual(content({ concept_relationships: rels }), view({}), { showContext: false });
    expect(hidden.nodes.some((n) => n.id === "x")).toBe(false);
    expect(hidden.edges.map((e) => e.id)).toEqual(["r1"]);
  });

  it("marks the selection", () => {
    const p = projectConceptual(
      content({ concept_relationships: [rel({ id: "r1", source_entity_id: "a", target_entity_id: "b" })] }),
      view({}),
      { selectedId: "r1" },
    );
    expect(p.edges[0].selected).toBe(true);
    expect(p.nodes.every((n) => !n.selected)).toBe(true);
  });
});

describe("edgeOffsets", () => {
  it("leaves a lone relationship straight", () => {
    expect(edgeOffsets([rel({ id: "r", source_entity_id: "a", target_entity_id: "b" })]).get("r")).toBe(0);
  });

  it("spreads several on one pair, opposite directions bending to their own side", () => {
    const off = edgeOffsets([
      rel({ id: "r1", source_entity_id: "a", target_entity_id: "b" }),
      rel({ id: "r2", source_entity_id: "b", target_entity_id: "a" }),
      rel({ id: "r3", source_entity_id: "a", target_entity_id: "b" }),
    ]);
    // Ordered by id: r1, r2, r3 → −S, 0, +S along a → b; r2 runs b → a.
    expect(off.get("r1")).toBe(-EDGE_SPACING);
    expect(off.get("r2")).toBe(-0);
    expect(off.get("r3")).toBe(EDGE_SPACING);
    const two = edgeOffsets([
      rel({ id: "p", source_entity_id: "a", target_entity_id: "b" }),
      rel({ id: "q", source_entity_id: "b", target_entity_id: "a" }),
    ]);
    // Each takes its own slot on the a → b axis (−S/2 and +S/2); q runs b → a,
    // so its +S/2 slot reads as −S/2 in its own frame. Equal signs here put the
    // two curves on opposite sides of the line between the boxes.
    expect(two.get("p")).toBe(-EDGE_SPACING / 2);
    expect(two.get("q")).toBe(-EDGE_SPACING / 2);
  });

  it("ignores a relationship without both ends", () => {
    expect(edgeOffsets([rel({ id: "r", source_entity_id: "a" })]).size).toBe(0);
  });
});

describe("geometry", () => {
  it("frames nothing as nothing", () => {
    expect(frameAround([])).toBeNull();
  });

  it("finds where a line leaves a box", () => {
    const box = { x: 0, y: 0, width: 200, height: 100 };
    expect(borderPoint(box, { x: 500, y: 50 })).toEqual({ x: 200, y: 50 });
    expect(borderPoint(box, { x: 100, y: -300 })).toEqual({ x: 100, y: 0 });
    expect(borderPoint(box, { x: 100, y: 50 })).toEqual({ x: 100, y: 50 });
  });

  it("curves between two boxes from border to border, bending by the offset", () => {
    const a = { x: 0, y: 0, width: 100, height: 100 };
    const b = { x: 400, y: 0, width: 100, height: 100 };
    const straight = curveBetween(a, b, 0);
    expect(straight.start).toEqual({ x: 100, y: 50 });
    expect(straight.end).toEqual({ x: 400, y: 50 });
    expect(straight.label).toEqual({ x: 250, y: 50 });
    const bent = curveBetween(a, b, 20);
    // The left of a → b (rightwards) is up the screen: the label rises.
    expect(bent.label.y).toBeLessThan(50);
    expect(bent.path.startsWith("M ")).toBe(true);
  });

  it("loops a box joined to itself above it", () => {
    const a = { x: 0, y: 100, width: 200, height: 80 };
    const loop = curveBetween(a, a, 0);
    expect(loop.start.y).toBe(100);
    expect(loop.end.y).toBe(100);
    expect(loop.label.y).toBeLessThan(100);
    expect(loop.path).toContain(" C ");
  });
});


it("filters context by type without changing saved concepts, context or relationships", () => {
  const saved = content({ concept_relationships: [rel({ id: "context-rel", source_context_id: "x", target_entity_id: "a" }), rel({ id: "concept-rel", source_entity_id: "a", target_entity_id: "b" })] });
  const before = JSON.stringify(saved);
  const projected = projectConceptual(saved, view({}), { contextType: "Application" });
  expect(projected.nodes.some((n) => n.id === "x")).toBe(false);
  expect(projected.edges.map((e) => e.id)).toEqual(["concept-rel"]);
  expect(JSON.stringify(saved)).toBe(before);
});
