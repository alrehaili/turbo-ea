/**
 * Where entity boxes go on a data model view, by their real size.
 *
 * A box grows with its rows, so any placement that assumes a fixed height
 * stacks tall boxes on top of each other. Everything here works on
 * rectangles: `autoLayout` arranges a whole view (dagre for the boxes that are
 * connected, a packed grid under them for the rest), `placeBeside` puts newly
 * imported boxes next to what is already there, and `freeSpot` finds room for
 * one new box. Pure functions: no React, no React Flow.
 */
import dagre from "@dagrejs/dagre";
import { ENTITY_WIDTH } from "./erdProjection";

/** Box chrome, matching `EntityNode`: the header bar and one row. */
export const HEADER_HEIGHT = 40;
export const ROW_HEIGHT = 25; // 24 px row + its 1 px divider
/** The space kept between two boxes. */
export const GAP = 48;
const RANK_GAP = 140;
const GRID_COLUMNS = 3;

export interface Size {
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point, Size {}

/** A box's size before React Flow has measured it. */
export function estimateSize(rowCount: number, collapsed: boolean): Size {
  return { width: ENTITY_WIDTH, height: HEADER_HEIGHT + (collapsed ? 0 : rowCount * ROW_HEIGHT) };
}

/** Whether two boxes overlap, counting `gap` as part of each. */
export function overlaps(a: Rect, b: Rect, gap = 0): boolean {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
}

/** Shelf packing: rows of up to `columns` boxes, each row as tall as its tallest box. */
export function packGrid(sizes: Size[], origin: Point, columns = GRID_COLUMNS, gap: Point = { x: GAP, y: GAP }): Point[] {
  const out: Point[] = [];
  let y = origin.y;
  for (let start = 0; start < sizes.length; start += columns) {
    const row = sizes.slice(start, start + columns);
    let x = origin.x;
    for (const s of row) {
      out.push({ x, y });
      x += s.width + gap.x;
    }
    y += Math.max(...row.map((s) => s.height)) + gap.y;
  }
  return out;
}

export interface AutoLayoutOptions {
  /** Rank direction of the connected boxes: left to right (default) or top to bottom. */
  rankdir?: "LR" | "TB";
  /** Boxes per row in the grid of unconnected boxes (default 3). */
  columns?: number;
  /** Space between two boxes of one rank, or of the grid (default ``GAP``). */
  gap?: Point;
  /** Space between two ranks (default 140). */
  rankGap?: number;
}

/**
 * Arrange a whole view. Connected boxes are laid out left to right (or top to
 * bottom), parent before child; boxes with no relationship are packed in a
 * grid underneath. The result starts at `origin` and is the same for the same
 * input.
 */
export function autoLayout(
  boxes: { id: string; size: Size }[],
  links: { parent: string; child: string }[],
  origin: Point = { x: 0, y: 0 },
  { rankdir = "LR", columns = GRID_COLUMNS, gap = { x: GAP, y: GAP }, rankGap = RANK_GAP }: AutoLayoutOptions = {},
): Record<string, Point> {
  const ids = new Set(boxes.map((b) => b.id));
  const usable = links.filter((l) => l.parent !== l.child && ids.has(l.parent) && ids.has(l.child));
  const linked = new Set(usable.flatMap((l) => [l.parent, l.child]));
  const out: Record<string, Point> = {};

  let bottom = origin.y;
  const connected = boxes.filter((b) => linked.has(b.id));
  if (connected.length) {
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir, nodesep: rankdir === "LR" ? gap.y : gap.x, ranksep: rankGap, marginx: 0, marginy: 0 });
    g.setDefaultEdgeLabel(() => ({}));
    for (const b of connected) g.setNode(b.id, { width: b.size.width, height: b.size.height });
    for (const l of usable) g.setEdge(l.parent, l.child);
    dagre.layout(g);
    // dagre gives centres; turn them into top-left corners at the origin.
    const corners = connected.map((b) => {
      const n = g.node(b.id);
      return { id: b.id, x: n.x - b.size.width / 2, y: n.y - b.size.height / 2, h: b.size.height };
    });
    const minX = Math.min(...corners.map((c) => c.x));
    const minY = Math.min(...corners.map((c) => c.y));
    for (const c of corners) {
      out[c.id] = { x: Math.round(origin.x + c.x - minX), y: Math.round(origin.y + c.y - minY) };
      bottom = Math.max(bottom, out[c.id].y + c.h + gap.y);
    }
  }

  const loose = boxes.filter((b) => !linked.has(b.id));
  packGrid(
    loose.map((b) => b.size),
    { x: origin.x, y: bottom },
    columns,
    gap,
  ).forEach((p, i) => (out[loose[i].id] = p));
  return out;
}

/**
 * Place new boxes as a packed grid to the right of the boxes already on the
 * view, top-aligned with them; on an empty view, at `fallback`.
 */
export function placeBeside(existing: Rect[], sizes: Size[], fallback: Point, gap: Point = { x: GAP, y: GAP }): Point[] {
  if (!existing.length) return packGrid(sizes, fallback, GRID_COLUMNS, gap);
  const right = Math.max(...existing.map((r) => r.x + r.width));
  const top = Math.min(...existing.map((r) => r.y));
  return packGrid(sizes, { x: right + Math.max(GAP * 2, gap.x), y: top }, GRID_COLUMNS, gap);
}

/** The first spot at or below `start` where a box of `size` touches no other box. */
export function freeSpot(existing: Rect[], size: Size, start: Point): Point {
  const spot = { ...start };
  for (;;) {
    const hit = existing.find((r) => overlaps({ ...spot, ...size }, r, GAP / 2));
    if (!hit) return spot;
    spot.y = hit.y + hit.height + GAP;
  }
}
