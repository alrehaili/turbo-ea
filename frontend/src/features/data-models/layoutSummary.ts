import type { DmLayoutChange, DmView } from "@/types";

/** Compare placement records directly; object ids and view names may contain dots. */
export function layoutSummary(before: DmView | undefined, after: DmView | undefined): DmLayoutChange[] {
  const changes: DmLayoutChange[] = [];
  if (!before && after) changes.push({ kind: "viewAdded" });
  if (before && !after) changes.push({ kind: "viewRemoved" });
  if (before && after && before.name !== after.name) changes.push({ kind: "viewRenamed" });
  const left = before?.elements ?? {}, right = after?.elements ?? {};
  for (const entityId of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
    const a = left[entityId], b = right[entityId];
    if (!a && b) changes.push({ kind: "placed", entityId });
    else if (a && !b) changes.push({ kind: "unplaced", entityId });
    else if (a && b) {
      if (a.x !== b.x || a.y !== b.y) changes.push({ kind: "moved", entityId });
      if (a.collapsed !== b.collapsed) changes.push({ kind: b.collapsed ? "collapsed" : "expanded", entityId });
    }
  }
  return changes;
}
