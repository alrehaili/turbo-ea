/**
 * Renderer adapter for the Data Model Designer POC.
 *
 * Pure: turns the server's semantic read model + one view's layout into
 * React Flow nodes and edges. Nothing here is persisted and nothing here can
 * define a key or an FK — the renderer can be thrown away and rebuilt from
 * semantics + layout at any time.
 *
 * Handle ids are derived from **attribute ids**, never from row positions, so
 * renaming, reordering, collapsing or RTL mirroring cannot move an endpoint
 * onto another attribute.
 */
import type { Edge, Node } from "@xyflow/react";
import type { DmAttribute, DmContent, DmKey, DmRelationship, DmView } from "@/types";

export type CrowsFootEnd = "zero-one" | "one-one" | "zero-many" | "one-many";

/** Mirror of ``semantic.crowsfoot_marker`` on the server. */
export function crowsFootEnd(min: number, max: number | null): CrowsFootEnd {
  const many = max === null || max > 1;
  return `${min >= 1 ? "one" : "zero"}-${many ? "many" : "one"}` as CrowsFootEnd;
}

export type RowBadge = "PK" | "FK" | "AK";

export interface EntityRow {
  attribute: DmAttribute;
  badges: RowBadge[];
}

export interface EntityNodeData extends Record<string, unknown> {
  entityId: string;
  physical?: boolean;
  namespace?: string | null;
  name: string;
  rows: EntityRow[];
  collapsed: boolean;
  /** Entity is a far end of a relationship but not placed in this view. */
  stub: boolean;
  /** Reverse-engineered table only referenced by the selection: key columns only. */
  boundary: boolean;
  selectedAttributeIds: string[];
}

export interface RelationshipEdgeData extends Record<string, unknown> {
  relationshipId: string;
  name: string;
  parentEnd: CrowsFootEnd;
  childEnd: CrowsFootEnd;
  identifying: boolean;
  description: string;
  columns: number;
  /** The source did not say whether the parent is mandatory: draw "?" for the minimum. */
  parentUnknown: boolean;
}

/** Drawn width of an entity box; the projection needs it to pick edge sides. */
export const ENTITY_WIDTH = 260;

export type Side = "l" | "r";

export const SUMMARY_HANDLE = "entity";

export function rowHandleId(attributeId: string, side: Side): string {
  return `${attributeId}:${side}`;
}

/** The summary anchor on one side of the entity header. */
export function summaryHandleId(side: Side): string {
  return `${SUMMARY_HANDLE}:${side}`;
}

/**
 * Which sides a relationship leaves the child and enters the parent from, so
 * the line runs through the gap between the boxes instead of behind them.
 * Boxes that overlap horizontally (stacked, or a self-relationship) both use
 * the right side, which draws a loop beside them.
 */
export function edgeSides(childX: number, parentX: number, width = ENTITY_WIDTH): [Side, Side] {
  if (childX + width <= parentX) return ["r", "l"];
  if (parentX + width <= childX) return ["l", "r"];
  return ["r", "r"];
}

function badgesFor(content: DmContent): Map<string, RowBadge[]> {
  const out = new Map<string, Set<RowBadge>>();
  const add = (id: string, b: RowBadge) => {
    if (!out.has(id)) out.set(id, new Set());
    out.get(id)!.add(b);
  };
  content.keys.forEach((k: DmKey) =>
    k.members.forEach((m) => add(m, k.kind === "primary" ? "PK" : "AK")),
  );
  // FK badges derive from mapping membership, never from manual decoration.
  content.relationships.forEach((r) => r.fk.forEach((p) => add(p.child_attribute_id, "FK")));
  const order: RowBadge[] = ["PK", "FK", "AK"];
  return new Map([...out].map(([k, v]) => [k, order.filter((b) => v.has(b))]));
}

/** Where a relationship meets an entity: its first mapped row, or the summary. */
function endpoint(attributeId: string | undefined, visibleRows: Set<string>, side: Side): string {
  return attributeId && visibleRows.has(attributeId) ? rowHandleId(attributeId, side) : summaryHandleId(side);
}

export interface Projection {
  nodes: Node<EntityNodeData>[];
  edges: Edge<RelationshipEdgeData>[];
}

export function project(
  content: DmContent,
  view: DmView,
  opts: { selectedRelationshipId?: string | null; stubX?: number } = {},
): Projection {
  const badges = badgesFor(content);
  const byEntity = new Map<string, DmAttribute[]>();
  content.attributes.forEach((a) => {
    if (!byEntity.has(a.entity_id)) byEntity.set(a.entity_id, []);
    byEntity.get(a.entity_id)!.push(a);
  });
  byEntity.forEach((list) => list.sort((a, b) => a.ordinal - b.ordinal));

  const selected = content.relationships.find((r) => r.id === opts.selectedRelationshipId);
  const highlighted = new Set<string>(
    selected ? selected.fk.flatMap((p) => [p.child_attribute_id, p.parent_attribute_id]) : [],
  );

  const placed = new Set(Object.keys(view.elements));
  const nodes: Node<EntityNodeData>[] = [];
  const visibleRows = new Set<string>();
  let stubIndex = 0;
  for (const e of content.entities) {
    const layout = view.elements[e.id];
    const stub = !layout;
    const collapsed = stub || layout.collapsed;
    const rows = (byEntity.get(e.id) ?? []).map((attribute) => ({
      attribute,
      badges: badges.get(attribute.id) ?? [],
    }));
    if (!collapsed) rows.forEach((r) => visibleRows.add(r.attribute.id));
    nodes.push({
      id: e.id,
      type: "dmEntity",
      position: stub
        ? { x: opts.stubX ?? -360, y: 140 * stubIndex++ }
        : { x: layout.x, y: layout.y },
      data: {
        entityId: e.id,
        physical: content.kind === "physical",
        namespace: e.namespace,
        name: e.name,
        rows,
        collapsed,
        stub,
        boundary: e.source_ref?.boundary === true,
        selectedAttributeIds: rows.filter((r) => highlighted.has(r.attribute.id)).map((r) => r.attribute.id),
      },
    });
  }

  const positions = new Map(nodes.map((n) => [n.id, n.position]));
  const edges: Edge<RelationshipEdgeData>[] = content.relationships
    .filter((r) => placed.has(r.parent_entity_id) || placed.has(r.child_entity_id))
    .map((r: DmRelationship) => {
      const first = r.fk[0];
      const [childSide, parentSide] = edgeSides(
        positions.get(r.child_entity_id)?.x ?? 0,
        positions.get(r.parent_entity_id)?.x ?? 0,
      );
      return {
        id: r.id,
        type: "dmRelationship",
        // Child (FK holder) → parent (referenced key). Direction is semantic.
        source: r.child_entity_id,
        target: r.parent_entity_id,
        sourceHandle: endpoint(first?.child_attribute_id, visibleRows, childSide),
        targetHandle: endpoint(first?.parent_attribute_id, visibleRows, parentSide),
        selected: r.id === opts.selectedRelationshipId,
        data: {
          relationshipId: r.id,
          name: r.name,
          parentEnd: crowsFootEnd(r.parent_min, r.parent_max),
          childEnd: crowsFootEnd(r.child_min, r.child_max),
          identifying: r.identifying,
          description: content.descriptions[r.id] ?? r.name,
          columns: r.fk.length,
          parentUnknown: r.parent_min_known === false,
        },
      };
    });
  return { nodes, edges };
}
