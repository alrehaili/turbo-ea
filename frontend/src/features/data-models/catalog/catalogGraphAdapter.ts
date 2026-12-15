/**
 * The catalog graph (built and mapped by the backend) -> React Flow nodes and
 * edges. Adapting and laying out only: every fact — nullability, key order,
 * which end is optional, which table is a boundary stub — comes from the DTO
 * as it is. Nothing here infers a cardinality or fills in an unknown.
 *
 * The display mode (tables only, keys only, all columns) is a view choice: it
 * picks which of the DTO's columns are drawn and never changes the DTO.
 */
import type { Edge, Node } from "@xyflow/react";
import type { CatalogGraph, CatalogGraphColumn, CatalogGraphRelationship, CatalogGraphTable } from "@/types";
import { autoLayout, type Point } from "../erdLayout";
import { edgeSides, type Side } from "../erdProjection";

// Wide enough for a key-badge column, a long column name and most native types side by side.
export const PHYSICAL_WIDTH = 420;
export const PHYSICAL_HEADER = 58; // name + namespace line
export const PHYSICAL_ROW = 28;
/** The "n more columns" line a keys-only table shows under its keys. */
export const PHYSICAL_FOOTER = 24;

export type DisplayMode = "tables" | "keys" | "all";
export const DISPLAY_MODES: DisplayMode[] = ["tables", "keys", "all"];

export interface PhysicalNodeData extends Record<string, unknown> {
  table: CatalogGraphTable;
  collapsed: boolean;
  /** The columns drawn, in source order: the display mode applied. */
  columns: CatalogGraphColumn[];
  /** Columns the display mode leaves out (0 when it shows them all). */
  hiddenColumns: number;
  highlightedColumnIds: string[];
  /** A table linked to the selected one by a drawn foreign key. */
  related: boolean;
  /** Something else is selected and this table is not linked to it. */
  dimmed: boolean;
}

export interface PhysicalEdgeData extends Record<string, unknown> {
  relationship: CatalogGraphRelationship;
  childName: string;
  parentName: string;
  /** Touches the selected table. */
  highlighted: boolean;
  /** A table is selected and this key does not touch it. */
  dimmed: boolean;
  showLabel: boolean;
}

export function columnHandleId(columnId: string, side: Side): string {
  return `${columnId}:${side}`;
}

export function tableHandleId(side: Side): string {
  return `table:${side}`;
}

/** Whether a column takes part in any key the source reported (PK, unique, FK). */
export function isKeyColumn(table: CatalogGraphTable, c: CatalogGraphColumn): boolean {
  return c.primary_key || c.foreign_key || c.unique || table.keys.some((k) => k.column_ids.includes(c.id));
}

/** The columns a table shows in a display mode (none when it is folded). */
export function visibleColumns(table: CatalogGraphTable, mode: DisplayMode, collapsed: boolean): CatalogGraphColumn[] {
  if (collapsed || mode === "tables") return [];
  if (mode === "keys") return table.columns.filter((c) => isKeyColumn(table, c));
  return table.columns;
}

export function physicalSize(table: CatalogGraphTable, collapsed: boolean, mode: DisplayMode = "all") {
  const shown = visibleColumns(table, mode, collapsed).length;
  const footer = !collapsed && mode === "keys" && shown < table.columns.length ? PHYSICAL_FOOTER : 0;
  return {
    width: PHYSICAL_WIDTH,
    height: PHYSICAL_HEADER + shown * PHYSICAL_ROW + footer,
  };
}

/** The width-to-height ratio a laid-out diagram aims for: a desktop canvas. */
export const TARGET_ASPECT = 1.6;

/** The bounding box of laid-out boxes. */
export function extent(positions: Record<string, Point>, sizes: Record<string, { width: number; height: number }>) {
  const ids = Object.keys(positions);
  if (!ids.length) return { width: 0, height: 0 };
  const minX = Math.min(...ids.map((id) => positions[id].x));
  const minY = Math.min(...ids.map((id) => positions[id].y));
  const maxX = Math.max(...ids.map((id) => positions[id].x + sizes[id].width));
  const maxY = Math.max(...ids.map((id) => positions[id].y + sizes[id].height));
  return { width: maxX - minX, height: maxY - minY };
}

/**
 * Positions for every table: parents before their children, unlinked tables
 * packed below. Both rank directions are tried and the one whose shape is
 * closest to a screen wins, so fifty tall tables do not end up as one column
 * no zoom level can show.
 */
export function layoutTables(
  graph: CatalogGraph,
  collapsed: ReadonlySet<string>,
  mode: DisplayMode = "all",
): Record<string, Point> {
  const boxes = graph.tables.map((t) => ({ id: t.id, size: physicalSize(t, collapsed.has(t.id), mode) }));
  const sizes = Object.fromEntries(boxes.map((b) => [b.id, b.size]));
  const links = graph.relationships.map((r) => ({ parent: r.parent_table_id, child: r.child_table_id }));
  const linked = new Set(links.filter((l) => l.parent !== l.child).flatMap((l) => [l.parent, l.child]));
  const loose = boxes.filter((b) => !linked.has(b.id)).length;
  const columns = Math.max(3, Math.ceil(Math.sqrt(loose * TARGET_ASPECT)));
  const score = (pos: Record<string, Point>) => {
    const { width, height } = extent(pos, sizes);
    return height > 0 && width > 0 ? Math.abs(Math.log(width / height / TARGET_ASPECT)) : 0;
  };
  // Left to right is the classic ERD reading and suits side-anchored keys; top
  // to bottom is taken only when it is clearly (more than twice) closer to a screen.
  const lr = autoLayout(boxes, links, { x: 0, y: 0 }, { rankdir: "LR", columns });
  const lrScore = score(lr);
  if (lrScore <= Math.LN2) return lr;
  const tb = autoLayout(boxes, links, { x: 0, y: 0 }, { rankdir: "TB", columns });
  return score(tb) + Math.LN2 < lrScore ? tb : lr;
}

export interface FlowOptions {
  mode?: DisplayMode;
  showLabels?: boolean;
}

export function toFlow(
  graph: CatalogGraph,
  positions: Record<string, Point>,
  collapsed: ReadonlySet<string>,
  selection: { tableId: string | null; relationshipId: string | null },
  { mode = "all", showLabels = false }: FlowOptions = {},
): { nodes: Node<PhysicalNodeData>[]; edges: Edge<PhysicalEdgeData>[] } {
  const byId = new Map(graph.tables.map((t) => [t.id, t]));
  const selectedRel = graph.relationships.find((r) => r.id === selection.relationshipId);
  const highlighted = new Set(
    selectedRel ? [...selectedRel.child_column_ids, ...selectedRel.parent_column_ids] : [],
  );
  const focusTable = selection.tableId && byId.has(selection.tableId) ? selection.tableId : null;
  const related = new Set<string>();
  if (focusTable) {
    for (const r of graph.relationships) {
      if (r.child_table_id === focusTable) related.add(r.parent_table_id);
      if (r.parent_table_id === focusTable) related.add(r.child_table_id);
    }
    related.delete(focusTable);
  }
  const shownColumns = new Map<string, CatalogGraphColumn[]>();
  const nodes: Node<PhysicalNodeData>[] = graph.tables.map((t) => {
    const columns = visibleColumns(t, mode, collapsed.has(t.id));
    shownColumns.set(t.id, columns);
    return {
      id: t.id,
      type: "catalogTable",
      position: positions[t.id] ?? { x: 0, y: 0 },
      selected: t.id === selection.tableId,
      data: {
        table: t,
        collapsed: collapsed.has(t.id),
        columns,
        hiddenColumns: collapsed.has(t.id) || mode === "tables" ? 0 : t.columns.length - columns.length,
        highlightedColumnIds: columns.filter((c) => highlighted.has(c.id)).map((c) => c.id),
        related: related.has(t.id),
        dimmed: !!focusTable && t.id !== focusTable && !related.has(t.id),
      },
    };
  });
  const edges: Edge<PhysicalEdgeData>[] = [];
  for (const r of graph.relationships) {
    const child = byId.get(r.child_table_id);
    const parent = byId.get(r.parent_table_id);
    if (!child || !parent) continue;
    const cx = positions[child.id]?.x ?? 0;
    const px = positions[parent.id]?.x ?? 0;
    const [cs, ps] = r.self_reference ? (["r", "r"] as [Side, Side]) : edgeSides(cx, px, PHYSICAL_WIDTH);
    const handle = (t: CatalogGraphTable, colId: string | undefined, side: Side) =>
      colId && (shownColumns.get(t.id) ?? []).some((c) => c.id === colId)
        ? columnHandleId(colId, side)
        : tableHandleId(side);
    const touches = !!focusTable && (r.child_table_id === focusTable || r.parent_table_id === focusTable);
    edges.push({
      id: r.id,
      type: "catalogFk",
      source: child.id,
      target: parent.id,
      sourceHandle: handle(child, r.child_column_ids[0], cs),
      targetHandle: handle(parent, r.parent_column_ids[0], ps),
      selected: r.id === selection.relationshipId,
      zIndex: touches || r.id === selection.relationshipId ? 1 : 0,
      data: {
        relationship: r,
        childName: child.name,
        parentName: parent.name,
        highlighted: touches,
        dimmed: !!focusTable && !touches,
        showLabel: showLabels,
      },
    });
  }
  return { nodes, edges };
}
