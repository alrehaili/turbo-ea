/**
 * Which card type the Organization Chart draws, and how a node looks.
 *
 * GovOrg models the organization with Organizational Units. Another workspace may
 * hold both that type and Organization; the visible one is drawn. The chart draws ONE type, so an install holding both never shows a unit twice.
 */
import { organizationTypeKeys } from "@/lib/semantics";
import type { Card, CardType } from "@/types";

/** The first visible organization type, else the first that exists, else null. */
export function pickOrgChartType(types: CardType[]): CardType | null {
  const candidates = organizationTypeKeys().map((key) => types.find((t) => t.key === key)).filter(
    (t): t is CardType => t !== undefined,
  );
  return candidates.find((t) => !t.is_hidden) ?? candidates[0] ?? null;
}

// Organization subtypes and Organizational Unit `unitType` values → icon.
const ORG_NODE_ICONS: Record<string, string> = {
  ministry: "account_balance",
  authority: "account_balance",
  agency: "account_balance",
  sector: "account_balance",
  generalDepartment: "domain",
  publicAdministration: "domain",
  department: "apartment",
  sectionUnit: "work",
};

/** The value that classifies a node: the subtype, or a unit's `unitType`. */
export function orgNodeKind(card: {
  subtype?: string | null;
  attributes?: Record<string, unknown> | null;
}): string | null {
  if (card.subtype) return card.subtype;
  const unitType = card.attributes?.unitType;
  return typeof unitType === "string" && unitType ? unitType : null;
}

export function orgNodeIcon(kind: string | null): string {
  return (kind && ORG_NODE_ICONS[kind]) || "corporate_fare";
}

export interface TreeNode {
  card: Card;
  children: TreeNode[];
}

export function buildTree(cards: Card[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>(cards.map((c) => [c.id, { card: c, children: [] }]));
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.card.parent_id ? nodes.get(node.card.parent_id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sortRec = (list: TreeNode[]) => {
    list.sort((a, b) => a.card.name.localeCompare(b.card.name));
    list.forEach((n) => sortRec(n.children));
  };
  sortRec(roots);
  return roots;
}

/** How many levels the tree has; 0 when it is empty. */
export function treeDepth(roots: TreeNode[]): number {
  return roots.length === 0 ? 0 : 1 + Math.max(...roots.map((n) => treeDepth(n.children)));
}

/** The units that are open when `levels` levels are shown. */
export function openToLevel(roots: TreeNode[], levels: number): Set<string> {
  const open = new Set<string>();
  const walk = (list: TreeNode[], level: number) => {
    if (level >= levels) return;
    for (const n of list) {
      if (n.children.length > 0) open.add(n.card.id);
      walk(n.children, level + 1);
    }
  };
  walk(roots, 1);
  return open;
}

/** A chart this small opens in full; a larger one opens on its first levels. */
const OPEN_IN_FULL_UP_TO = 40;
const LEVELS_OF_A_LARGE_CHART = 2;

export function initialLevels(roots: TreeNode[], units: number): number {
  const depth = treeDepth(roots);
  return units <= OPEN_IN_FULL_UP_TO ? depth : Math.min(depth, LEVELS_OF_A_LARGE_CHART);
}

export const ORG_NODE_WIDTH = 220;
export const ORG_NODE_HEIGHT = 76;
const GAP_X = 28;
const GAP_Y = 56;
const STACK_GAP_Y = 20;
const STACK_INDENT = 36;
/** From this many on, units with nothing open below them stand in a column. */
const STACK_FROM = 3;

export interface PlacedUnit {
  node: TreeNode;
  parentId: string | null;
  open: boolean;
  /** Drawn in the column under its parent, so its line arrives from the side. */
  stacked: boolean;
  x: number;
  y: number;
}

/**
 * Where each visible unit stands: a parent centred over the units below it, in
 * the order of the list. Units with nothing open below them stand in a column
 * instead of a row, which keeps an administration of a dozen departments from
 * making the chart a dozen cards wide.
 */
export function layoutOrgChart(roots: TreeNode[], open: ReadonlySet<string>): PlacedUnit[] {
  const placed: PlacedUnit[] = [];
  const shown = (n: TreeNode) => (open.has(n.card.id) ? n.children : []);

  /** Places `node` and what is below it from `left`; returns the width it took. */
  const place = (node: TreeNode, parentId: string | null, left: number, y: number): number => {
    const children = shown(node);
    const unit: PlacedUnit = { node, parentId, open: children.length > 0, stacked: false, x: left, y };
    placed.push(unit);
    if (children.length === 0) return ORG_NODE_WIDTH;
    const childY = y + ORG_NODE_HEIGHT + GAP_Y;
    if (children.length >= STACK_FROM && children.every((c) => shown(c).length === 0)) {
      children.forEach((child, i) =>
        placed.push({
          node: child,
          parentId: node.card.id,
          open: false,
          stacked: true,
          x: left + STACK_INDENT,
          y: y + (i + 1) * (ORG_NODE_HEIGHT + STACK_GAP_Y),
        }),
      );
      return ORG_NODE_WIDTH + STACK_INDENT;
    }
    let x = left;
    for (const child of children) x += place(child, node.card.id, x, childY) + GAP_X;
    const width = x - GAP_X - left;
    unit.x = left + (width - ORG_NODE_WIDTH) / 2;
    return width;
  };

  let left = 0;
  for (const root of roots) left += place(root, null, left, 0) + GAP_X * 2;
  return placed;
}
