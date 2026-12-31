import { describe, expect, it } from "vitest";
import type { Edge } from "@xyflow/react";
import { CONCEPT_HEIGHT, CONCEPT_WIDTH, curveBetween, type ConceptualNode, type SemanticEdgeData } from "./conceptualProjection";
import { LABEL_HEIGHT, LABEL_MAX_WIDTH, labelWidth, placeEdgeLabels } from "./edgeLabels";

interface Rect { x: number; y: number; width: number; height: number }
const node = (id: string, x: number, y: number): ConceptualNode => ({ id, type: "dmConcept", position: { x, y }, data: {} }) as unknown as ConceptualNode;
const edge = (id: string, source: string, target: string, over: Partial<SemanticEdgeData> = {}): Edge<SemanticEdgeData> => ({
  id, source, target, type: "dmSemantic",
  data: { relationshipId: id, name: "is ordered by", directed: true, sourceCardinality: null, targetCardinality: null, origin: "manual", offset: 0, ...over } as SemanticEdgeData,
});
const boxOf = (n: ConceptualNode): Rect => ({ ...n.position, width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT });
const labelBox = (e: Edge<SemanticEdgeData>): Rect => {
  const width = labelWidth(e.data!.name, e.data!.origin === "inventory");
  return { x: e.data!.labelAt!.x - width / 2, y: e.data!.labelAt!.y - LABEL_HEIGHT / 2, width, height: LABEL_HEIGHT };
};
const touches = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("placeEdgeLabels", () => {
  it("keeps a name in the middle of its line where there is room", () => {
    const [e] = placeEdgeLabels([node("a", 0, 0), node("b", 600, 0)], [edge("r", "a", "b")]);
    expect(e.data).toMatchObject({ bend: 0, labelAt: { x: 400, y: 56 } });
  });

  it("puts a name that does not fit between two close cards outside both", () => {
    const nodes = [node("a", 0, 0), node("b", CONCEPT_WIDTH + 40, 0)];
    const [e] = placeEdgeLabels(nodes, [edge("r", "a", "b")]);
    for (const n of nodes) expect(touches(labelBox(e), boxOf(n))).toBe(false);
  });

  it("bends a line around a card between its ends, whichever way it is drawn", () => {
    const nodes = [node("a", 0, 0), node("mid", 400, 0), node("z", 800, 0)];
    for (const [source, target] of [["a", "z"], ["z", "a"]]) {
      const [e] = placeEdgeLabels(nodes, [edge("r", source, target)]);
      expect(e.data!.bend).not.toBe(0);
      const at = (id: string) => boxOf(nodes.find((n) => n.id === id)!);
      const curve = curveBetween(at(source), at(target), e.data!.offset + e.data!.bend!);
      for (let i = 1; i < 20; i++) expect(touches({ ...curve.at(i / 20), width: 0, height: 0 }, boxOf(nodes[1]))).toBe(false);
      expect(touches(labelBox(e), boxOf(nodes[1]))).toBe(false);
    }
  });

  it("keeps the names of several relationships of one pair apart", () => {
    const edges = [-36, 0, 36].map((offset, i) => edge(`r${i}`, "a", "b", { offset }));
    const placed = placeEdgeLabels([node("a", 0, 0), node("b", 420, 0)], edges).map(labelBox);
    placed.forEach((x, i) => placed.slice(i + 1).forEach((y) => expect(touches(x, y)).toBe(false)));
  });

  it("stays clear of a group's title but not of its open frame", () => {
    const group = (y: number) => ({ id: "g", type: "dmGroup", position: { x: 300, y }, width: 260, height: 400, data: {} }) as unknown as ConceptualNode;
    const ends = [node("a", 0, 0), node("b", 660, 0)];
    const [onTitle] = placeEdgeLabels([group(40), ...ends], [edge("r", "a", "b")]);
    expect(touches(labelBox(onTitle), { x: 300, y: 40, width: 260, height: 32 })).toBe(false);
    const [inFrame] = placeEdgeLabels([group(-200), ...ends], [edge("r", "a", "b")]);
    expect(inFrame.data!.labelAt).toEqual({ x: 430, y: 56 });
  });

  it("leaves a relationship alone whose card is not drawn", () => {
    const e = edge("r", "a", "gone");
    expect(placeEdgeLabels([node("a", 0, 0)], [e])[0]).toBe(e);
  });
});

it("estimates a width that grows with the name up to the limit", () => {
  expect(labelWidth("owns", false)).toBeLessThan(labelWidth("owns", true));
  expect(labelWidth("x".repeat(200), false)).toBe(LABEL_MAX_WIDTH);
});
