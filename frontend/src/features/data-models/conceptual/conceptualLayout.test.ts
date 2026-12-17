import { expect, it } from "vitest";
import type { DmContent } from "@/types";
import { conceptualLayout } from "./conceptualLayout";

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
