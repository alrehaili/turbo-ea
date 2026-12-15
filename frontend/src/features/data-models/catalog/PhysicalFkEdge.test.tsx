import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { Position } from "@xyflow/react";

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return {
    ...actual,
    BaseEdge: ({ path, style }: { path: string; style?: { strokeWidth?: number } }) => (
      <path data-testid="base" d={path} data-width={style?.strokeWidth} />
    ),
    // The real renderer portals into the React Flow store's label layer.
    EdgeLabelRenderer: ({ children }: { children: ReactNode }) => <foreignObject>{children}</foreignObject>,
  };
});

import PhysicalFkEdge from "./PhysicalFkEdge";
import { GRAPH } from "./catalogTestGraph";

type EdgeOver = { highlighted?: boolean; dimmed?: boolean; showLabel?: boolean };

function setup(index: number, selected = false, over: EdgeOver = {}) {
  const r = GRAPH.relationships[index];
  const props = {
    id: r.id,
    sourceX: 0,
    sourceY: 0,
    targetX: 300,
    targetY: 0,
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    selected,
    data: {
      relationship: r,
      childName: "orders",
      parentName: r.parent_table_id === "t-coupons" ? "coupons" : "customers",
      highlighted: !!over.highlighted,
      dimmed: !!over.dimmed,
      showLabel: !!over.showLabel,
    },
  } as unknown as ComponentProps<typeof PhysicalFkEdge>;
  return render(
    <svg>
      <PhysicalFkEdge {...props} />
    </svg>,
  );
}

describe("PhysicalFkEdge", () => {
  it("describes the key in words: columns, mandatory parent, zero-to-many children", () => {
    setup(0);
    const g = screen.getByRole("img");
    expect(g).toHaveAttribute(
      "aria-label",
      "orders (customer_id) references customers (id). Parent: mandatory. Children per parent: zero to many.",
    );
    expect(g).toHaveAttribute("data-parent-optionality", "mandatory");
    expect(screen.queryByTestId("fk-unknown-optionality")).toBeNull();
    // A mandatory parent draws two bars and no circle at the parent end.
    expect(document.querySelectorAll("circle")).toHaveLength(1); // the child's zero
  });

  it("shows ? instead of guessing when the source does not say whether the parent is required", () => {
    setup(1);
    expect(screen.getByRole("img")).toHaveAttribute("data-parent-optionality", "unknown");
    expect(screen.getByTestId("fk-unknown-optionality")).toHaveTextContent("?");
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("Parent: not known.");
    expect(document.querySelectorAll("circle")).toHaveLength(1);
  });

  it("draws an optional parent with a circle and a one-only child", () => {
    setup(2);
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("Parent: optional. Children per parent: zero to one.");
    expect(document.querySelectorAll("circle")).toHaveLength(2);
  });

  it("draws no label unless labels are on, then names the columns on both ends", () => {
    const { unmount } = setup(0);
    expect(screen.queryByTestId("fk-label")).toBeNull();
    unmount();
    setup(0, false, { showLabel: true });
    expect(screen.getByTestId("fk-label")).toHaveTextContent("customer_id → id");
  });

  it("thickens a key touching the selected table and fades one that does not", () => {
    const { unmount } = setup(0, false, { highlighted: true });
    expect(screen.getByRole("img")).toHaveAttribute("data-highlighted", "true");
    expect(screen.getByTestId("base")).toHaveAttribute("data-width", "2.25");
    expect(screen.getByRole("img")).toHaveAttribute("opacity", "1");
    unmount();
    setup(0, false, { dimmed: true });
    expect(screen.getByRole("img")).toHaveAttribute("opacity", "0.4");
    expect(screen.getByRole("img")).not.toHaveAttribute("data-highlighted");
    expect(screen.getByTestId("base")).toHaveAttribute("data-width", "1.5");
  });

  it("keeps a faded key's line but drops its label, so the focused labels stay readable", () => {
    const { unmount } = setup(0, false, { showLabel: true, dimmed: true });
    expect(screen.queryByTestId("fk-label")).toBeNull();
    unmount();
    setup(0, true, { showLabel: true, dimmed: true });
    expect(screen.getByTestId("fk-label")).toBeInTheDocument();
  });

  it("stacks the labels of parallel keys instead of drawing them on top of each other", () => {
    const base = GRAPH.relationships[0];
    const { unmount } = setup(0, false, { showLabel: true });
    const first = screen.getByTestId("fk-label").style.transform;
    unmount();
    const parallel = { ...base, parallel_index: 1 };
    const original = GRAPH.relationships[0];
    GRAPH.relationships[0] = parallel;
    try {
      setup(0, false, { showLabel: true });
    } finally {
      GRAPH.relationships[0] = original;
    }
    const second = screen.getByTestId("fk-label").style.transform;
    expect(first).not.toEqual(second);
    expect(second).toMatch(/translate\(150px, 20px\)$/);
  });

  it("never fades the selected key, and draws it widest", () => {
    setup(0, true, { dimmed: true });
    expect(screen.getByRole("img")).toHaveAttribute("opacity", "1");
    expect(screen.getByTestId("base")).toHaveAttribute("data-width", "3");
  });
});
