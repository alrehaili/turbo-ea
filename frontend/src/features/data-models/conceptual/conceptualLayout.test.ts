import { describe, expect, it } from "vitest";
import type { DmContent } from "@/types";
import { conceptualLayout } from "./conceptualLayout";
import { CONCEPT_HEIGHT, CONCEPT_WIDTH } from "./conceptualProjection";
import { labelWidth } from "./edgeLabels";

it("keeps groups contiguous, context separate, and omitted context untouched", () => {
  const content = {
    entities: [{ id: "a", group_id: "g" }, { id: "b", group_id: "g" }, { id: "c" }],
    groups: [
      { id: "g", ordinal: 0 },
      { id: "empty", ordinal: 1 },
    ],
    context_refs: [
      { id: "p", card: { type: "Process" } },
      { id: "app", card: { type: "Application" } },
    ],
  } as unknown as DmContent;
  const layout = conceptualLayout(content, true, "Process");
  expect(layout.a.y).toBe(layout.b.y);
  expect(layout.c.x).toBeGreaterThan(layout.b.x);
  expect(layout.p.y).toBeLessThan(layout.a.y);
  expect(layout.app).toBeUndefined();
  expect(layout.empty).toBeDefined();
  expect(conceptualLayout(content, false).p).toBeUndefined();
});

describe("related concepts", () => {
  const entities = ["a", "b", "c", "d"].map((id) => ({ id, group_id: "g" }));
  const groups = [{ id: "g", ordinal: 0 }];
  const rel = (id: string, from: string, to: string, name = "has") => ({ id, name, origin: "manual", source_entity_id: from, target_entity_id: to });
  const layoutOf = (over: object) => conceptualLayout({ entities, groups, ...over } as unknown as DmContent, true);

  it("stand From before To, with room for the longest name between them", () => {
    const name = "is contractually responsible for";
    const at = layoutOf({ concept_relationships: [rel("r1", "a", "b", name), rel("r2", "b", "c")] });
    const room = at.b.x - (at.a.x + CONCEPT_WIDTH);
    expect(room).toBeGreaterThan(labelWidth(name, false));
    expect(at.c.x).toBeGreaterThan(at.b.x);
    const spots = Object.values(at);
    spots.forEach((p, i) => spots.slice(i + 1).forEach((q) =>
      expect(Math.abs(p.x - q.x) >= CONCEPT_WIDTH || Math.abs(p.y - q.y) >= CONCEPT_HEIGHT).toBe(true)));
  });

  it("pull their context cards above them, in the order of the concepts", () => {
    const at = layoutOf({
      concept_relationships: [
        rel("r1", "a", "b"),
        { id: "c1", name: "uses", source_context_id: "right", target_entity_id: "b" },
        { id: "c2", name: "uses", source_context_id: "left", target_entity_id: "a" },
      ],
      context_refs: [{ id: "right" }, { id: "none" }, { id: "left" }],
    });
    expect(at.left.x).toBe(at.a.x);
    expect(at.right.x).toBeGreaterThan(at.left.x);
    expect(at.none.x).toBeGreaterThan(at.right.x);
    expect(at.left.y).toBeLessThan(at.a.y);
  });

  it("start a new row sooner when the groups are wide", () => {
    const wide = ["g1", "g2", "g3"].map((id, ordinal) => ({ id, ordinal }));
    const members = wide.flatMap((g) => ["x", "y"].map((n) => ({ id: `${g.id}${n}`, group_id: g.id })));
    const at = conceptualLayout({ entities: members, groups: wide } as unknown as DmContent, true);
    expect(at.g2x.y).toBe(at.g1x.y);
    expect(at.g3x.x).toBe(at.g1x.x);
    expect(at.g3x.y).toBeGreaterThan(at.g1x.y);
  });

  it("start a new row after three groups", () => {
    const many = ["g1", "g2", "g3", "g4"].map((id, ordinal) => ({ id, ordinal }));
    const at = conceptualLayout({ entities: [], groups: many } as unknown as DmContent, true);
    expect(at.g3.y).toBe(at.g1.y);
    expect(at.g4).toMatchObject({ x: at.g1.x });
    expect(at.g4.y).toBeGreaterThan(at.g1.y);
  });
});
