import { describe, expect, it } from "vitest";
import { ENTITY_WIDTH } from "./erdProjection";
import {
  GAP,
  HEADER_HEIGHT,
  ROW_HEIGHT,
  autoLayout,
  estimateSize,
  freeSpot,
  overlaps,
  packGrid,
  placeBeside,
  type Rect,
  type Size,
} from "./erdLayout";

const box = (rows: number): Size => estimateSize(rows, false);
const rects = (pos: Record<string, { x: number; y: number }>, sizes: Record<string, Size>): Rect[] =>
  Object.entries(pos).map(([id, p]) => ({ ...p, ...sizes[id] }));
function expectNoOverlap(list: Rect[]) {
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) expect(overlaps(list[i], list[j]), `boxes ${i} and ${j}`).toBe(false);
}

describe("estimateSize", () => {
  it("grows with the rows and shrinks to the header when collapsed", () => {
    expect(estimateSize(4, false)).toEqual({ width: ENTITY_WIDTH, height: HEADER_HEIGHT + 4 * ROW_HEIGHT });
    expect(estimateSize(4, true)).toEqual({ width: ENTITY_WIDTH, height: HEADER_HEIGHT });
  });
});

describe("overlaps", () => {
  const a = { x: 0, y: 0, width: 100, height: 100 };
  it("sees overlapping boxes, not touching or distant ones", () => {
    expect(overlaps(a, { x: 50, y: 50, width: 100, height: 100 })).toBe(true);
    expect(overlaps(a, { x: 100, y: 0, width: 100, height: 100 })).toBe(false);
    expect(overlaps(a, { x: 0, y: 100, width: 100, height: 100 })).toBe(false);
  });
  it("counts the gap as part of each box", () => {
    expect(overlaps(a, { x: 110, y: 0, width: 10, height: 10 }, 20)).toBe(true);
    expect(overlaps(a, { x: 0, y: 110, width: 10, height: 10 }, 20)).toBe(true);
    expect(overlaps(a, { x: 120, y: 0, width: 10, height: 10 }, 20)).toBe(false);
  });
});

describe("packGrid", () => {
  it("fills rows of three, each row as tall as its tallest box", () => {
    const sizes = [box(10), box(1), box(1), box(2)];
    expect(packGrid(sizes, { x: 5, y: 7 })).toEqual([
      { x: 5, y: 7 },
      { x: 5 + ENTITY_WIDTH + GAP, y: 7 },
      { x: 5 + 2 * (ENTITY_WIDTH + GAP), y: 7 },
      { x: 5, y: 7 + sizes[0].height + GAP },
    ]);
  });
  it("places nothing for no boxes", () => {
    expect(packGrid([], { x: 0, y: 0 })).toEqual([]);
  });
});

describe("autoLayout", () => {
  const sizes: Record<string, Size> = { a: box(12), b: box(3), c: box(20), d: box(1), e: box(6), f: box(9) };
  const boxes = Object.entries(sizes).map(([id, size]) => ({ id, size }));
  const links = [
    { parent: "a", child: "b" },
    { parent: "a", child: "c" },
  ];

  it("never overlaps boxes of very different heights", () => {
    expectNoOverlap(rects(autoLayout(boxes, links), sizes));
  });

  it("puts a parent left of its children and loose boxes under the connected ones", () => {
    const pos = autoLayout(boxes, links, { x: 100, y: 50 });
    expect(pos.a.x).toBeLessThan(pos.b.x);
    expect(pos.a.x).toBeLessThan(pos.c.x);
    const connectedBottom = Math.max(...["a", "b", "c"].map((id) => pos[id].y + sizes[id].height));
    for (const id of ["d", "e", "f"]) expect(pos[id].y).toBeGreaterThanOrEqual(connectedBottom + GAP);
    // Starts at the origin.
    expect(Math.min(...Object.values(pos).map((p) => p.x))).toBe(100);
    expect(Math.min(...Object.values(pos).map((p) => p.y))).toBe(50);
  });

  it("is the same for the same input", () => {
    expect(autoLayout(boxes, links)).toEqual(autoLayout(boxes, links));
  });

  it("ignores links to boxes not on the view and links to the same box", () => {
    const pos = autoLayout(
      [{ id: "a", size: sizes.a }, { id: "b", size: sizes.b }],
      [{ parent: "a", child: "zzz" }, { parent: "b", child: "b" }],
      { x: 0, y: 0 },
    );
    // No usable link: both are packed in the grid, side by side.
    expect(pos).toEqual({ a: { x: 0, y: 0 }, b: { x: ENTITY_WIDTH + GAP, y: 0 } });
  });

  it("lays out nothing for an empty view", () => {
    expect(autoLayout([], [])).toEqual({});
  });
});

describe("autoLayout options", () => {
  const wide = { width: 300, height: 100 };
  const boxes = ["p", "c"].map((id) => ({ id, size: wide }));
  const links = [{ parent: "p", child: "c" }];

  it("ranks left to right by default and top to bottom when asked", () => {
    const lr = autoLayout(boxes, links);
    expect(lr.c.x).toBeGreaterThan(lr.p.x);
    expect(lr.c.y).toBe(lr.p.y);
    const tb = autoLayout(boxes, links, { x: 0, y: 0 }, { rankdir: "TB" });
    expect(tb.c.y).toBeGreaterThan(tb.p.y);
    expect(tb.c.x).toBe(tb.p.x);
  });

  it("packs loose boxes in the number of columns asked for, three by default", () => {
    const loose = Array.from({ length: 6 }, (_, i) => ({ id: `l${i}`, size: wide }));
    const xs = (pos: Record<string, { x: number }>) => new Set(Object.values(pos).map((p) => p.x)).size;
    expect(xs(autoLayout(loose, []))).toBe(3);
    expect(xs(autoLayout(loose, [], { x: 0, y: 0 }, { columns: 6 }))).toBe(6);
    expect(xs(autoLayout(loose, [], { x: 0, y: 0 }, { columns: 2 }))).toBe(2);
  });
});

describe("placeBeside", () => {
  const existing: Rect[] = [
    { x: 0, y: 100, width: ENTITY_WIDTH, height: 400 },
    { x: 400, y: 40, width: ENTITY_WIDTH, height: 100 },
  ];
  it("puts new boxes right of what is there, top-aligned, and touching nothing", () => {
    const sizes = [box(15), box(2), box(30), box(4)];
    const at = placeBeside(existing, sizes, { x: 0, y: 0 });
    expect(at[0]).toEqual({ x: 400 + ENTITY_WIDTH + 2 * GAP, y: 40 });
    expectNoOverlap([...existing, ...at.map((p, i) => ({ ...p, ...sizes[i] }))]);
  });
  it("keeps the space asked for between new boxes and the old ones", () => {
    const old = { x: 0, y: 0, width: 100, height: 50 };
    const size = { width: 100, height: 50 };
    expect(placeBeside([old], [size, size, size, size], { x: 0, y: 0 }, { x: 200, y: 88 })).toEqual([
      { x: 300, y: 0 },
      { x: 600, y: 0 },
      { x: 900, y: 0 },
      { x: 300, y: 138 },
    ]);
  });
  it("uses the fallback point on an empty view", () => {
    expect(placeBeside([], [box(1)], { x: 7, y: 9 })).toEqual([{ x: 7, y: 9 }]);
  });
});

describe("freeSpot", () => {
  it("keeps the start when it is free", () => {
    expect(freeSpot([{ x: 0, y: 0, width: 100, height: 100 }], box(2), { x: 1000, y: 0 })).toEqual({ x: 1000, y: 0 });
  });
  it("moves below every box in the way, however tall", () => {
    const existing: Rect[] = [
      { x: 0, y: 0, width: ENTITY_WIDTH, height: 600 },
      { x: 0, y: 600 + GAP, width: ENTITY_WIDTH, height: 50 },
    ];
    const spot = freeSpot(existing, box(3), { x: 20, y: 10 });
    expect(spot).toEqual({ x: 20, y: 600 + GAP + 50 + GAP });
    expectNoOverlap([...existing, { ...spot, ...box(3) }]);
  });
});
