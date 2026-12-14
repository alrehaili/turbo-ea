import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { Position } from "@xyflow/react";

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return { ...actual, BaseEdge: ({ path }: { path: string }) => <path data-testid="base" d={path} /> };
});

import PhysicalFkEdge from "./PhysicalFkEdge";
import { GRAPH } from "./catalogTestGraph";

function setup(index: number, selected = false) {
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
    data: { relationship: r, childName: "orders", parentName: r.parent_table_id === "t-coupons" ? "coupons" : "customers" },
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
});
