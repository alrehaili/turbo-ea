/**
 * The catalog graph (built and mapped by the backend) -> React Flow nodes and
 * edges. Adapting and laying out only: every fact — nullability, key order,
 * which end is optional, which table is a boundary stub — comes from the DTO
 * as it is. Nothing here infers a cardinality or fills in an unknown.
 */
import type { Edge, Node } from "@xyflow/react";
import type { CatalogGraph, CatalogGraphRelationship, CatalogGraphTable } from "@/types";
import { autoLayout, type Point } from "../erdLayout";
import { edgeSides, type Side } from "../erdProjection";

export const PHYSICAL_WIDTH = 300;
export const PHYSICAL_HEADER = 52; // name + namespace line
export const PHYSICAL_ROW = 25;

export interface PhysicalNodeData extends Record<string, unknown> {
  table: CatalogGraphTable;
  collapsed: boolean;
  highlightedColumnIds: string[];
}

export interface PhysicalEdgeData extends Record<string, unknown> {
  relationship: CatalogGraphRelationship;
  childName: string;
  parentName: string;
}

export function columnHandleId(columnId: string, side: Side): string {
  return `${columnId}:${side}`;
}

export function tableHandleId(side: Side): string {
  return `table:${side}`;
}

export function physicalSize(table: CatalogGraphTable, collapsed: boolean) {
  return {
    width: PHYSICAL_WIDTH,
    height: PHYSICAL_HEADER + (collapsed ? 0 : table.columns.length * PHYSICAL_ROW),
  };
}

/** Positions for every table: parents left of their children, unlinked tables packed below. */
export function layoutTables(graph: CatalogGraph, collapsed: ReadonlySet<string>): Record<string, Point> {
  return autoLayout(
    graph.tables.map((t) => ({ id: t.id, size: physicalSize(t, collapsed.has(t.id)) })),
    graph.relationships.map((r) => ({ parent: r.parent_table_id, child: r.child_table_id })),
    { x: 0, y: 0 },
  );
}

export function toFlow(
  graph: CatalogGraph,
  positions: Record<string, Point>,
  collapsed: ReadonlySet<string>,
  selection: { tableId: string | null; relationshipId: string | null },
): { nodes: Node<PhysicalNodeData>[]; edges: Edge<PhysicalEdgeData>[] } {
  const byId = new Map(graph.tables.map((t) => [t.id, t]));
  const selectedRel = graph.relationships.find((r) => r.id === selection.relationshipId);
  const highlighted = new Set(
    selectedRel ? [...selectedRel.child_column_ids, ...selectedRel.parent_column_ids] : [],
  );
  const nodes: Node<PhysicalNodeData>[] = graph.tables.map((t) => ({
    id: t.id,
    type: "catalogTable",
    position: positions[t.id] ?? { x: 0, y: 0 },
    selected: t.id === selection.tableId,
    data: {
      table: t,
      collapsed: collapsed.has(t.id),
      highlightedColumnIds: t.columns.filter((c) => highlighted.has(c.id)).map((c) => c.id),
    },
  }));
  const edges: Edge<PhysicalEdgeData>[] = [];
  for (const r of graph.relationships) {
    const child = byId.get(r.child_table_id);
    const parent = byId.get(r.parent_table_id);
    if (!child || !parent) continue;
    const cx = positions[child.id]?.x ?? 0;
    const px = positions[parent.id]?.x ?? 0;
    const [cs, ps] = r.self_reference ? (["r", "r"] as [Side, Side]) : edgeSides(cx, px, PHYSICAL_WIDTH);
    const handle = (t: CatalogGraphTable, colId: string | undefined, side: Side) =>
      !collapsed.has(t.id) && colId && t.columns.some((c) => c.id === colId)
        ? columnHandleId(colId, side)
        : tableHandleId(side);
    edges.push({
      id: r.id,
      type: "catalogFk",
      source: child.id,
      target: parent.id,
      sourceHandle: handle(child, r.child_column_ids[0], cs),
      targetHandle: handle(parent, r.parent_column_ids[0], ps),
      selected: r.id === selection.relationshipId,
      data: { relationship: r, childName: child.name, parentName: parent.name },
    });
  }
  return { nodes, edges };
}
