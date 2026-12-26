import { describe, expect, it } from "vitest";
import type { Card, CardType } from "@/types";
import {
  ORG_NODE_HEIGHT,
  ORG_NODE_WIDTH,
  buildTree,
  initialLevels,
  layoutOrgChart,
  openToLevel,
  orgNodeIcon,
  orgNodeKind,
  pickOrgChartType,
  treeDepth,
} from "./orgChart";

const type = (key: string, is_hidden = false) => ({ key, is_hidden }) as CardType;

describe("pickOrgChartType", () => {
  it("uses Organizational Units when they are visible (NORA)", () => {
    expect(pickOrgChartType([type("Organization", true), type("OrganizationalUnit")])?.key).toBe(
      "OrganizationalUnit",
    );
  });

  it("falls back to Organization when units are hidden or absent (TOGAF)", () => {
    expect(pickOrgChartType([type("Organization"), type("OrganizationalUnit", true)])?.key).toBe(
      "Organization",
    );
    expect(pickOrgChartType([type("Organization")])?.key).toBe("Organization");
  });

  it("prefers units when both are visible, so nothing is drawn twice", () => {
    expect(pickOrgChartType([type("Organization"), type("OrganizationalUnit")])?.key).toBe(
      "OrganizationalUnit",
    );
  });

  it("uses a hidden type rather than nothing, and null without either", () => {
    expect(pickOrgChartType([type("Organization", true)])?.key).toBe("Organization");
    expect(pickOrgChartType([type("Application")])).toBeNull();
  });
});

describe("orgNodeKind / orgNodeIcon", () => {
  it("reads the subtype first, then a unit's unitType", () => {
    expect(orgNodeKind({ subtype: "sector", attributes: { unitType: "department" } })).toBe("sector");
    expect(orgNodeKind({ subtype: null, attributes: { unitType: "department" } })).toBe("department");
    expect(orgNodeKind({ attributes: { unitType: "" } })).toBeNull();
    expect(orgNodeKind({ attributes: { unitType: 3 } })).toBeNull();
    expect(orgNodeKind({})).toBeNull();
  });

  it("maps each level to its icon, with a default", () => {
    expect(orgNodeIcon("ministry")).toBe("account_balance");
    expect(orgNodeIcon("publicAdministration")).toBe("domain");
    expect(orgNodeIcon("department")).toBe("apartment");
    expect(orgNodeIcon("sectionUnit")).toBe("work");
    expect(orgNodeIcon("unknown")).toBe("corporate_fare");
    expect(orgNodeIcon(null)).toBe("corporate_fare");
  });
});

describe("the chart's layout", () => {
  const unit = (id: string, parent_id: string | null = null) =>
    ({ id, name: id, type: "OrganizationalUnit", parent_id }) as Card;
  const tree = (...cards: Card[]) => buildTree(cards);
  const all = (roots: ReturnType<typeof tree>) => openToLevel(roots, treeDepth(roots));
  const at = (roots: ReturnType<typeof tree>, open: ReadonlySet<string>) =>
    Object.fromEntries(layoutOrgChart(roots, open).map((p) => [p.node.card.id, p]));

  const FOUR = tree(
    unit("org"),
    unit("sector", "org"),
    unit("adm1", "sector"),
    unit("adm2", "sector"),
    unit("d1", "adm1"),
    unit("d2", "adm1"),
    unit("d3", "adm1"),
    unit("d4", "adm2"),
  );

  it("counts the levels, and opens as many as asked", () => {
    expect(treeDepth([])).toBe(0);
    expect(treeDepth(FOUR)).toBe(4);
    expect([...openToLevel(FOUR, 1)]).toEqual([]);
    expect([...openToLevel(FOUR, 3)].sort()).toEqual(["org", "sector"].sort());
    expect([...openToLevel(FOUR, 4)].sort()).toEqual(["adm1", "adm2", "org", "sector"]);
  });

  it("opens a small chart in full and a large one on two levels", () => {
    expect(initialLevels(FOUR, 40)).toBe(4);
    expect(initialLevels(FOUR, 41)).toBe(2);
    expect(initialLevels(tree(unit("a")), 41)).toBe(1);
  });

  it("draws only what is open", () => {
    expect(layoutOrgChart(FOUR, new Set()).map((p) => p.node.card.id)).toEqual(["org"]);
    expect(Object.keys(at(FOUR, new Set(["org"])))).toEqual(["org", "sector"]);
    // A unit left open below a closed one is not drawn either.
    expect(Object.keys(at(FOUR, new Set(["adm1"])))).toEqual(["org"]);
  });

  it("stands a parent centred above its units", () => {
    const placed = at(FOUR, new Set(["org", "sector"]));
    expect(placed.adm1.y).toBe(placed.adm2.y);
    expect(placed.adm1.y).toBeGreaterThan(placed.sector.y);
    expect(placed.sector.x).toBe((placed.adm1.x + placed.adm2.x) / 2);
    expect(placed.adm2.parentId).toBe("sector");
  });

  it("stands three or more closed units in a column, fewer in a row", () => {
    const placed = at(FOUR, all(FOUR));
    expect([placed.d1.x, placed.d2.x, placed.d3.x]).toEqual(Array(3).fill(placed.d1.x));
    expect(placed.d1.x).toBeGreaterThan(placed.adm1.x);
    expect([placed.d1.stacked, placed.d4.stacked]).toEqual([true, false]);
  });

  it("never lets two units overlap, with a dozen departments and several roots", () => {
    const roots = tree(
      unit("a"),
      unit("b"),
      ...["a1", "a2", "a3"].map((id) => unit(id, "a")),
      ...Array.from({ length: 12 }, (_, i) => unit(`x${i}`, "a1")),
      ...Array.from({ length: 2 }, (_, i) => unit(`y${i}`, "a2")),
      ...Array.from({ length: 4 }, (_, i) => unit(`z${i}`, "b")),
    );
    const placed = layoutOrgChart(roots, all(roots));
    expect(placed).toHaveLength(23);
    placed.forEach((p, i) =>
      placed.slice(i + 1).forEach((q) => {
        const clash =
          Math.abs(p.x - q.x) < ORG_NODE_WIDTH && Math.abs(p.y - q.y) < ORG_NODE_HEIGHT;
        expect(clash, `${p.node.card.id} / ${q.node.card.id}`).toBe(false);
      }),
    );
  });
});
