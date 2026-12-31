import type { DmContent } from "@/types";
import { CONCEPT_WIDTH, CONCEPT_HEIGHT, CONTEXT_WIDTH } from "./conceptualProjection";

/** Room between two concepts side by side for the name and cardinalities of their relationship. */
const COLUMN_GAP = 152;

/** Keep each model-local group contiguous; context sits in a separate band. */
export function conceptualLayout(content: DmContent, showContext: boolean, contextType = "") {
  const positions: Record<string, { x: number; y: number; collapsed: boolean }> = {};
  const groups = [...(content.groups ?? [])].sort((a, b) => a.ordinal - b.ordinal || a.id.localeCompare(b.id));
  let x = 0;
  for (const group of [...groups, null]) {
    const members = content.entities.filter((e) => (e.group_id ?? null) === (group?.id ?? null));
    const columns = Math.max(1, Math.ceil(Math.sqrt(members.length)));
    members.forEach((e, i) => {
      positions[e.id] = {
        x: x + (i % columns) * (CONCEPT_WIDTH + COLUMN_GAP),
        y: 180 + Math.floor(i / columns) * (CONCEPT_HEIGHT + 64),
        collapsed: false,
      };
    });
    if (group && !members.length) positions[group.id] = { x, y: 180, collapsed: false };
    if (group || members.length) x += columns * (CONCEPT_WIDTH + COLUMN_GAP) + 72;
  }
  const contexts = showContext
    ? (content.context_refs ?? []).filter((c) => !contextType || c.card?.type === contextType)
    : [];
  contexts.forEach((c, i) => {
    positions[c.id] = { x: i * (CONTEXT_WIDTH + 48), y: 0, collapsed: false };
  });
  return positions;
}
