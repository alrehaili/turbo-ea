import type { DmConceptRelationship, DmContent } from "@/types";
import { autoLayout } from "../erdLayout";
import {
  COLUMN_GAP,
  CONCEPT_HEIGHT,
  CONCEPT_WIDTH,
  CONTEXT_HEIGHT,
  CONTEXT_WIDTH,
  FRAME_PAD,
  FRAME_TITLE,
  ROW_GAP,
} from "./conceptualProjection";
import { labelWidth } from "./edgeLabels";

/** Groups side by side before the next one starts a new row. */
const BLOCKS_PER_ROW = 3;
/** ... or sooner, when they would make the diagram too wide to read as a whole. */
const ROW_WIDTH = 1800;
/** Between two groups: their frames, and the name of a relationship between them. */
const BLOCK_GAP = { x: COLUMN_GAP + 2 * FRAME_PAD, y: 96 + 2 * FRAME_PAD + FRAME_TITLE };
const CONTEXT_GAP = { x: 72, y: 48 };
/** Between the business context and the first group's frame. */
const BAND_GAP = 112;

/**
 * Keep each model-local group contiguous; context sits in a separate band.
 *
 * Inside a group, related concepts stand next to each other, From before To,
 * far enough apart for the longest name between them. Context cards stand above
 * the concepts they are related to, so their lines cross as little as possible.
 */
export function conceptualLayout(content: DmContent, showContext: boolean, contextType = "") {
  const positions: Record<string, { x: number; y: number; collapsed: boolean }> = {};
  const relationships: DmConceptRelationship[] = content.concept_relationships ?? [];
  const groups = [...(content.groups ?? [])].sort((a, b) => a.ordinal - b.ordinal || a.id.localeCompare(b.id));
  const contexts = showContext
    ? (content.context_refs ?? []).filter((c) => !contextType || c.card?.type === contextType)
    : [];

  const blocks = [...groups, null].flatMap((group) => {
    const members = content.entities.filter((e) => (e.group_id ?? null) === (group?.id ?? null));
    if (!members.length) {
      return group ? [{ at: { [group.id]: { x: 0, y: 0 } }, width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT }] : [];
    }
    const ids = new Set(members.map((e) => e.id));
    const inside = relationships.filter(
      (r) => r.source_entity_id && r.target_entity_id && ids.has(r.source_entity_id) && ids.has(r.target_entity_id),
    );
    const names = inside.map((r) => labelWidth(r.name, r.origin === "inventory"));
    const columnGap = Math.max(COLUMN_GAP, ...names.map((w) => w + 72));
    const at = autoLayout(
      members.map((e) => ({ id: e.id, size: { width: CONCEPT_WIDTH, height: CONCEPT_HEIGHT } })),
      inside.map((r) => ({ parent: r.source_entity_id!, child: r.target_entity_id! })),
      { x: 0, y: 0 },
      { columns: Math.max(1, Math.ceil(Math.sqrt(members.length))), gap: { x: columnGap, y: ROW_GAP }, rankGap: columnGap },
    );
    const spots = Object.values(at);
    return [{
      at,
      width: Math.max(...spots.map((p) => p.x)) + CONCEPT_WIDTH,
      height: Math.max(...spots.map((p) => p.y)) + CONCEPT_HEIGHT,
    }];
  });

  const blockRows: (typeof blocks)[] = [];
  let used = 0;
  for (const block of blocks) {
    const row = blockRows[blockRows.length - 1];
    if (!row || row.length === BLOCKS_PER_ROW || used + block.width > ROW_WIDTH) {
      blockRows.push([block]);
      used = 0;
    } else row.push(block);
    used += block.width + BLOCK_GAP.x;
  }
  let y = 0;
  for (const row of blockRows) {
    let x = 0;
    for (const block of row) {
      for (const [id, p] of Object.entries(block.at)) positions[id] = { x: x + p.x, y: y + p.y, collapsed: false };
      x += block.width + BLOCK_GAP.x;
    }
    y += Math.max(...row.map((b) => b.height)) + BLOCK_GAP.y;
  }

  /** The middle of the concepts a context card is related to; last when there is none. */
  const pull = (id: string) => {
    const xs = relationships
      .filter((r) => r.source_context_id === id || r.target_context_id === id)
      .map((r) => positions[r.source_entity_id ?? r.target_entity_id ?? ""]?.x)
      .filter((x) => x !== undefined);
    return xs.length ? xs.reduce((sum, x) => sum + x, 0) / xs.length : Infinity;
  };
  const ordered = contexts
    .map((c, i) => ({ id: c.id, pull: pull(c.id), i }))
    .sort((a, b) => (a.pull === b.pull ? a.i - b.i : a.pull - b.pull));
  const step = CONTEXT_WIDTH + CONTEXT_GAP.x;
  const span = Math.max(0, ...Object.values(positions).map((p) => p.x)) + CONCEPT_WIDTH;
  const perRow = Math.max(4, Math.floor((span + CONTEXT_GAP.x) / step));
  const rows = Math.ceil(ordered.length / perRow);
  const bandTop = -(FRAME_PAD + FRAME_TITLE + BAND_GAP + rows * (CONTEXT_HEIGHT + CONTEXT_GAP.y) - CONTEXT_GAP.y);
  for (let row = 0; row < rows; row++) {
    let next = -Infinity;
    for (const c of ordered.slice(row * perRow, (row + 1) * perRow)) {
      const x = Math.max(next, c.pull === Infinity ? Math.max(0, next) : c.pull);
      positions[c.id] = { x: Math.round(x), y: bandTop + row * (CONTEXT_HEIGHT + CONTEXT_GAP.y), collapsed: false };
      next = x + step;
    }
  }
  return positions;
}
