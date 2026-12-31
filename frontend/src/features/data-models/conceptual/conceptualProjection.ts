/**
 * The Level 1 canvas, as React Flow nodes and edges (plan §5.2, proposal §13).
 *
 * Pure: semantic content + one view's layout in, nodes and edges out. Nothing
 * here is persisted and nothing is invented — every edge is a relationship the
 * architect saved (G1-1); the live inventory is never drawn.
 *
 * - A concept is a solid node; a context card an outlined node in its card
 *   type's colour; a group a frame drawn around its member concepts, so it
 *   follows them when they move (an empty group keeps the frame its view saved).
 * - Several relationships between one pair are separate curves, offset from
 *   each other — opposite directions included — each with its own label.
 * - A context card or concept the view has not placed yet gets a slot below
 *   what is placed, so nothing saved is ever left off the canvas.
 */
import type { Edge, Node } from "@xyflow/react";
import type { DmCardinality, DmConceptRelationship, DmContent, DmView } from "@/types";

export const CONCEPT_WIDTH = 200;
export const CONCEPT_HEIGHT = 112;
export const CONTEXT_WIDTH = 190;
export const CONTEXT_HEIGHT = 64;
/** Space between a group frame and the concepts in it; the top leaves room for the title. */
export const FRAME_PAD = 24;
export const FRAME_TITLE = 32;
const EMPTY_FRAME = { width: 260, height: 140 };
/** Distance between two curves joining the same pair. */
export const EDGE_SPACING = 36;
const SLOT_GAP = 48;
/** Room between two concepts side by side for the name and cardinalities of their relationship. */
export const COLUMN_GAP = 200;
/** The same, between two concepts one above the other. */
export const ROW_GAP = 88;

export interface ConceptNodeData extends Record<string, unknown> {
  entityId: string;
  related?: boolean;
  connectionRole?: "source" | "target";
  name: string;
  definition: string | null;
  /** The inventory card the concept realises, when there is one (else a draft concept). */
  card: { id: string; type: string; name: string } | null;
  unplaced: boolean;
}

export interface ContextNodeData extends Record<string, unknown> {
  contextId: string;
  related?: boolean;
  connectionRole?: "source" | "target";
  cardId: string;
  /** Null when the card is hidden from this reader or was deleted since. */
  name: string | null;
  type: string | null;
  role: "context" | "scope";
  missing: boolean;
  unplaced: boolean;
}

export interface GroupNodeData extends Record<string, unknown> {
  groupId: string;
  name: string;
  domain: { id: string; type: string; name: string } | null;
  members: number;
}

export interface SemanticEdgeData extends Record<string, unknown> {
  relationshipId: string;
  name: string;
  reverseName: string | null;
  directed: boolean;
  /** Null at an end means "not stated" — drawn as nothing, never as 0..*. */
  sourceCardinality: DmCardinality | null;
  targetCardinality: DmCardinality | null;
  /** Both ends are concepts, so a cardinality could be stated. */
  betweenConcepts: boolean;
  /** At least one end is a context card: drawn dashed. */
  touchesContext: boolean;
  origin: "manual" | "inventory";
  /** Inventory-backed, but a provenance card was deleted or did not travel. */
  provenanceUnavailable: boolean;
  relationType: string | null;
  /** Signed distance of this curve from the straight line between the pair. */
  offset: number;
  /** More of the same, to pass around a card in the way (``placeEdgeLabels``). */
  bend?: number;
  /** Where the name goes; the middle of the curve when it was not worked out. */
  labelAt?: { x: number; y: number };
}

export type ConceptualNode = Node<ConceptNodeData> | Node<ContextNodeData> | Node<GroupNodeData>;

export interface ConceptualProjection {
  nodes: ConceptualNode[];
  edges: Edge<SemanticEdgeData>[];
}

export interface ProjectOptions {
  /** Draw context cards and the relationships that reach them (default true). */
  showContext?: boolean;
  contextType?: string;
  selectedId?: string | null;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const endOf = (r: DmConceptRelationship, side: "source" | "target"): string | null =>
  (side === "source" ? r.source_entity_id ?? r.source_context_id : r.target_entity_id ?? r.target_context_id) ?? null;

/**
 * The offset of each relationship from the straight line between its two ends.
 * Curves on one pair are spread evenly around the line. The sign is taken in
 * one orientation of the pair, so a relationship running the other way bends
 * to its own side instead of retracing its partner's curve.
 */
export function edgeOffsets(rels: DmConceptRelationship[]): Map<string, number> {
  const byPair = new Map<string, DmConceptRelationship[]>();
  for (const r of rels) {
    const s = endOf(r, "source");
    const t = endOf(r, "target");
    if (!s || !t) continue;
    const key = s < t ? `${s}|${t}` : `${t}|${s}`;
    if (!byPair.has(key)) byPair.set(key, []);
    byPair.get(key)!.push(r);
  }
  const out = new Map<string, number>();
  for (const [key, list] of byPair) {
    const first = key.split("|")[0];
    const sorted = [...list].sort((a, b) => a.id.localeCompare(b.id));
    sorted.forEach((r, i) => {
      const along = (i - (sorted.length - 1) / 2) * EDGE_SPACING;
      // Positive means "to the left of first → second"; a reversed edge flips it.
      out.set(r.id, endOf(r, "source") === first ? along : -along);
    });
  }
  return out;
}

/** The rectangle around a group's placed members, with room for its title. */
export function frameAround(members: Rect[]): Rect | null {
  if (members.length === 0) return null;
  const left = Math.min(...members.map((m) => m.x)) - FRAME_PAD;
  const top = Math.min(...members.map((m) => m.y)) - FRAME_PAD - FRAME_TITLE;
  const right = Math.max(...members.map((m) => m.x + m.width)) + FRAME_PAD;
  const bottom = Math.max(...members.map((m) => m.y + m.height)) + FRAME_PAD;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Slots in rows below what is placed, for what the view has not placed yet. */
function slotter(placed: Rect[]) {
  const bottom = placed.length ? Math.max(...placed.map((r) => r.y + r.height)) : 0;
  const left = placed.length ? Math.min(...placed.map((r) => r.x)) : 0;
  let x = left;
  let y = placed.length ? bottom + SLOT_GAP * 2 : 0;
  const perRow = 4;
  let inRow = 0;
  return (size: { width: number; height: number }) => {
    if (inRow === perRow) {
      inRow = 0;
      x = left;
      y += CONCEPT_HEIGHT + SLOT_GAP;
    }
    const spot = { x, y };
    x += size.width + COLUMN_GAP;
    inRow += 1;
    return spot;
  };
}

export function projectConceptual(
  content: DmContent,
  view: DmView,
  opts: ProjectOptions = {},
): ConceptualProjection {
  const activeRelationship = content.concept_relationships?.find((r) => r.id === opts.selectedId);
  const related = new Set(activeRelationship ? [endOf(activeRelationship, "source"), endOf(activeRelationship, "target")] : []);
  const showContext = opts.showContext ?? true;
  const els = view.elements;
  const contexts = showContext ? content.context_refs ?? [] : [];
  const groups = content.groups ?? [];

  const traced = new Map<string, { id: string; type: string; name: string }>();
  for (const t of content.traces) {
    if (t.mapping_kind === "realizes_concept" && t.card && !traced.has(t.entity_id)) traced.set(t.entity_id, t.card);
  }

  const placedRects: Rect[] = [];
  for (const e of content.entities) {
    const el = els[e.id];
    if (el) placedRects.push({ x: el.x, y: el.y, width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT });
  }
  for (const c of contexts) {
    const el = els[c.id];
    if (el) placedRects.push({ x: el.x, y: el.y, width: CONTEXT_WIDTH, height: CONTEXT_HEIGHT });
  }
  const nextSlot = slotter(placedRects);

  const conceptNodes: Node<ConceptNodeData>[] = content.entities.map((e) => {
    const el = els[e.id];
    const position = el ? { x: el.x, y: el.y } : nextSlot({ width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT });
    return {
      id: e.id,
      type: "dmConcept",
      position,
      selected: e.id === opts.selectedId,
      data: {
        entityId: e.id,
        related: related.has(e.id),
        name: e.name,
        definition: e.definition,
        card: traced.get(e.id) ?? null,
        unplaced: !el,
      },
    };
  });

  const contextNodes: Node<ContextNodeData>[] = contexts.filter((c) => !opts.contextType || c.card?.type === opts.contextType).map((c) => {
    const el = els[c.id];
    const position = el ? { x: el.x, y: el.y } : nextSlot({ width: CONTEXT_WIDTH, height: CONTEXT_HEIGHT });
    const captured = content.card_labels?.[c.card_id];
    return {
      id: c.id,
      type: "dmContext",
      position,
      selected: c.id === opts.selectedId,
      data: {
        contextId: c.id,
        related: related.has(c.id),
        cardId: c.card_id,
        name: c.card?.name ?? captured?.name ?? null,
        type: c.card?.type ?? captured?.type ?? null,
        role: c.role,
        missing: !!c.card_missing || !c.card,
        unplaced: !el,
      },
    };
  });

  const where = new Map(conceptNodes.map((n) => [n.id, n.position]));
  const groupNodes: Node<GroupNodeData>[] = groups.map((g) => {
    const members = content.entities.filter((e) => e.group_id === g.id);
    const frame =
      frameAround(
        members.map((m) => ({ ...where.get(m.id)!, width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT })),
      ) ??
      (() => {
        const el = els[g.id];
        const size = { width: el?.width || EMPTY_FRAME.width, height: el?.height || EMPTY_FRAME.height };
        const at = el ? { x: el.x, y: el.y } : nextSlot(size);
        return { ...at, ...size };
      })();
    return {
      id: g.id,
      type: "dmGroup",
      position: { x: frame.x, y: frame.y },
      width: frame.width,
      height: frame.height,
      style: { width: frame.width, height: frame.height },
      // Behind the concepts, and moved by moving them, never on its own.
      zIndex: -1,
      draggable: true,
      connectable: false,
      selected: g.id === opts.selectedId,
      data: {
        groupId: g.id,
        name: g.name,
        domain: g.domain_card ? { id: g.domain_card.id, type: g.domain_card.type, name: g.domain_card.name } : null,
        members: members.length,
      },
    };
  });

  const drawn = new Set([...conceptNodes, ...contextNodes].map((n) => n.id));
  const concepts = new Set(content.entities.map((e) => e.id));
  const rels = (content.concept_relationships ?? []).filter((r) => {
    const s = endOf(r, "source");
    const t = endOf(r, "target");
    return !!s && !!t && drawn.has(s) && drawn.has(t);
  });
  const offsets = edgeOffsets(rels);
  const edges: Edge<SemanticEdgeData>[] = rels.map((r) => {
    const source = endOf(r, "source")!;
    const target = endOf(r, "target")!;
    return {
      id: r.id,
      type: "dmSemantic",
      source,
      target,
      selected: r.id === opts.selectedId,
      data: {
        relationshipId: r.id,
        name: r.name,
        reverseName: r.reverse_name,
        directed: r.directed,
        sourceCardinality: r.source_cardinality,
        targetCardinality: r.target_cardinality,
        betweenConcepts: concepts.has(source) && concepts.has(target),
        touchesContext: !!(r.source_context_id || r.target_context_id),
        origin: r.origin,
        provenanceUnavailable:
          r.origin === "inventory" && !(r.inventory_source_card_id && r.inventory_target_card_id),
        relationType: r.relation_type,
        offset: offsets.get(r.id) ?? 0,
      },
    };
  });

  return { nodes: [...groupNodes, ...conceptNodes, ...contextNodes], edges };
}

/**
 * Where a line from a box's centre towards ``towards`` leaves the box. Lines
 * end on the border, so an arrowhead or a cardinality is never under a node.
 */
export function borderPoint(box: Rect, towards: { x: number; y: number }): { x: number; y: number } {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = towards.x - cx;
  const dy = towards.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const sx = dx === 0 ? Infinity : box.width / 2 / Math.abs(dx);
  const sy = dy === 0 ? Infinity : box.height / 2 / Math.abs(dy);
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}

export interface Curve {
  path: string;
  label: { x: number; y: number };
  start: { x: number; y: number };
  end: { x: number; y: number };
  /** The point at ``t`` (0 at the start, 1 at the end). */
  at: (t: number) => { x: number; y: number };
  /** The unit normal at ``t``. */
  normalAt: (t: number) => { x: number; y: number };
}

type P = { x: number; y: number };

/** A Bézier curve of any degree, by its control points. */
function bezier(points: P[]): Pick<Curve, "at" | "normalAt"> {
  const at = (t: number): P => {
    let level = points;
    while (level.length > 1) {
      level = level.slice(1).map((p, i) => ({
        x: level[i].x + (p.x - level[i].x) * t,
        y: level[i].y + (p.y - level[i].y) * t,
      }));
    }
    return level[0];
  };
  const normalAt = (t: number): P => {
    const p = at(Math.max(0, t - 0.01));
    const q = at(Math.min(1, t + 0.01));
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return { x: (q.y - p.y) / len, y: -(q.x - p.x) / len };
  };
  return { at, normalAt };
}

/**
 * The curve between two boxes: a quadratic Bézier whose control point sits
 * ``offset`` to the left of the centre line, ending on both borders. A box
 * joined to itself gets a loop above it. Returns the SVG path, where its label
 * goes, and the two end points (for the cardinalities).
 */
export function curveBetween(
  a: Rect,
  b: Rect,
  offset: number,
): Curve {
  const ac = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  const bc = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  if (ac.x === bc.x && ac.y === bc.y) {
    const top = a.y;
    const lift = 60 + Math.abs(offset);
    const start = { x: ac.x - a.width / 4, y: top };
    const end = { x: ac.x + a.width / 4, y: top };
    const path = `M ${start.x} ${start.y} C ${start.x} ${top - lift}, ${end.x} ${top - lift}, ${end.x} ${end.y}`;
    const loop = bezier([start, { x: start.x, y: top - lift }, { x: end.x, y: top - lift }, end]);
    return { path, label: { x: ac.x, y: top - lift * 0.75 }, start, end, ...loop };
  }
  const dx = bc.x - ac.x;
  const dy = bc.y - ac.y;
  const len = Math.hypot(dx, dy);
  // The left-hand normal of a → b on screen (SVG's y axis points down).
  const nx = dy / len;
  const ny = -dx / len;
  const mid = { x: (ac.x + bc.x) / 2, y: (ac.y + bc.y) / 2 };
  // A quadratic curve passes halfway to its control point: double the offset.
  const ctrl = { x: mid.x + nx * offset * 2, y: mid.y + ny * offset * 2 };
  const start = borderPoint(a, ctrl);
  const end = borderPoint(b, ctrl);
  const path = `M ${start.x} ${start.y} Q ${ctrl.x} ${ctrl.y} ${end.x} ${end.y}`;
  const label = {
    x: 0.25 * start.x + 0.5 * ctrl.x + 0.25 * end.x,
    y: 0.25 * start.y + 0.5 * ctrl.y + 0.25 * end.y,
  };
  return { path, label, start, end, ...bezier([start, ctrl, end]) };
}
