/**
 * Where the name of each relationship goes on the conceptual canvas, and how
 * far its line bends, worked out for all of them together.
 *
 * A name in the middle of its line ended up behind a card whenever two cards
 * stood close or a third one stood between them. Here a line first bends around
 * the cards in its way; then its name takes the spot nearest the middle that
 * touches no card, no arrowhead, no cardinality and no other name. Pure: the
 * nodes and edges of the canvas in, the same edges with ``labelAt`` out, so
 * dragging a card moves the names with it. Nothing here is saved.
 */
import type { Edge } from "@xyflow/react";
import {
  CONCEPT_HEIGHT,
  CONCEPT_WIDTH,
  CONTEXT_HEIGHT,
  CONTEXT_WIDTH,
  curveBetween,
  FRAME_TITLE,
  type ConceptualNode,
  type Curve,
  type SemanticEdgeData,
} from "./conceptualProjection";

interface Point {
  x: number;
  y: number;
}
interface Rect extends Point {
  width: number;
  height: number;
}

export const LABEL_HEIGHT = 24;
export const LABEL_MAX_WIDTH = 220;
/** Clear space kept around a name. */
const MARGIN = 4;
/** Room at an end for the arrowhead, and for the cardinality written above it. */
const END_BOX = { width: 34, height: 34 };
const SAMPLES = 24;
/** Bends tried, in order, until the line passes no third card. */
const BENDS = [0, 80, -80, 120, -120, 170, -170];
/** Places along the line, from the middle outwards. */
const ALONG = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];
/** Distances off the line, tried only when no place on it is free. */
const ASIDE = [0, 26, -26, 52, -52, 78, -78, 104, -104];

/** A name's width before the browser has drawn it (12 px text, padding, the inventory badge). */
export function labelWidth(name: string, badge: boolean): number {
  return Math.min(LABEL_MAX_WIDTH, Math.round(name.length * 6.8) + 16 + (badge ? 18 : 0));
}

const boxAround = (p: Point, width: number, height: number): Rect => ({
  x: p.x - width / 2,
  y: p.y - height / 2,
  width,
  height,
});

/** The area two boxes share, counting ``MARGIN`` around the first. */
function shared(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width + MARGIN, b.x + b.width) - Math.max(a.x - MARGIN, b.x);
  const h = Math.min(a.y + a.height + MARGIN, b.y + b.height) - Math.max(a.y - MARGIN, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const within = (p: Point, r: Rect, pad: number) =>
  p.x > r.x - pad && p.x < r.x + r.width + pad && p.y > r.y - pad && p.y < r.y + r.height + pad;

function rectOf(node: ConceptualNode): Rect {
  const size =
    node.type === "dmContext"
      ? { width: CONTEXT_WIDTH, height: CONTEXT_HEIGHT }
      : { width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT };
  return {
    ...node.position,
    width: node.measured?.width ?? size.width,
    height: node.measured?.height ?? size.height,
  };
}

/** How much of the curve runs behind boxes that are not its own ends. */
function covered(curve: Curve, others: Rect[]): number {
  let hits = 0;
  for (let i = 1; i < SAMPLES; i++) {
    const p = curve.at(i / SAMPLES);
    if (others.some((r) => within(p, r, 6))) hits += 1;
  }
  return hits;
}

/** The spot for a name on ``curve`` that hides the least: usually nothing at all. */
function spotFor(curve: Curve, width: number, avoid: Rect[]): Point {
  let best: { at: Point; cost: number } | null = null;
  for (const aside of ASIDE) {
    for (const along of ALONG) {
      const p = curve.at(along);
      const n = curve.normalAt(along);
      const at = { x: p.x + n.x * aside, y: p.y + n.y * aside };
      const box = boxAround(at, width, LABEL_HEIGHT);
      const hidden = avoid.reduce((sum, r) => sum + shared(box, r), 0);
      if (!hidden) return at;
      const cost = hidden + Math.abs(aside);
      if (!best || cost < best.cost) best = { at, cost };
    }
  }
  return best!.at;
}

export function placeEdgeLabels(
  nodes: ConceptualNode[],
  edges: Edge<SemanticEdgeData>[],
): Edge<SemanticEdgeData>[] {
  const rects = new Map<string, Rect>();
  const titles: Rect[] = [];
  for (const node of nodes) {
    if (node.type === "dmGroup") {
      // Only the title of a group is text; its frame is open canvas.
      titles.push({ ...node.position, width: node.width ?? 0, height: FRAME_TITLE });
    } else rects.set(node.id, rectOf(node));
  }
  /** One bend for all the relationships of a pair, so they stay side by side. */
  const bends = new Map<string, number>();
  const taken: Rect[] = [];
  return edges.map((edge) => {
    const a = rects.get(edge.source);
    const b = rects.get(edge.target);
    const data = edge.data;
    if (!a || !b || !data) return edge;
    const forward = edge.source <= edge.target;
    const key = forward ? `${edge.source}|${edge.target}` : `${edge.target}|${edge.source}`;
    if (!bends.has(key)) {
      const others = [...rects].filter(([id]) => id !== edge.source && id !== edge.target).map(([, r]) => r);
      let best = { bend: 0, hits: Infinity };
      for (const bend of edge.source === edge.target ? [0] : BENDS) {
        const hits = covered(curveBetween(a, b, data.offset + (forward ? bend : -bend)), others);
        if (hits < best.hits) best = { bend, hits };
        if (!hits) break;
      }
      bends.set(key, best.bend);
    }
    const bend = bends.get(key)! * (forward ? 1 : -1);
    const curve = curveBetween(a, b, data.offset + bend);
    const width = labelWidth(data.name, data.origin === "inventory");
    const ends = [
      ...(data.directed || data.targetCardinality ? [curve.end] : []),
      ...(data.sourceCardinality ? [curve.start] : []),
    ].map((p) => boxAround({ x: p.x, y: p.y - 8 }, END_BOX.width, END_BOX.height));
    const labelAt = spotFor(curve, width, [...rects.values(), ...titles, ...taken, ...ends]);
    taken.push(boxAround(labelAt, width, LABEL_HEIGHT));
    return { ...edge, data: { ...data, bend, labelAt } };
  });
}
