/**
 * CrowsFootEdge: an unknown parent minimum is drawn as "?" with no circle,
 * never as the placeholder's mandatory bar.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { Position } from "@xyflow/react";

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return {
    ...actual,
    BaseEdge: ({ path }: { path: string }) => <path data-testid="base" d={path} />,
    EdgeLabelRenderer: ({ children }: { children: unknown }) => <foreignObject>{children as never}</foreignObject>,
  };
});

import CrowsFootEdge from "./CrowsFootEdge";
import type { RelationshipEdgeData } from "./erdProjection";

function setup(over: Partial<RelationshipEdgeData> = {}) {
  const data: RelationshipEdgeData = {
    relationshipId: "r1",
    name: "orders_user_id_fkey",
    parentEnd: "one-one",
    childEnd: "zero-many",
    identifying: false,
    description: "Each orders has exactly one users",
    columns: 1,
    parentUnknown: false,
    ...over,
  };
  const props = {
    id: "r1",
    sourceX: 0,
    sourceY: 0,
    targetX: 300,
    targetY: 0,
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    selected: false,
    data,
  } as unknown as ComponentProps<typeof CrowsFootEdge>;
  return render(
    <svg>
      <CrowsFootEdge {...props} />
    </svg>,
  );
}

describe("CrowsFootEdge", () => {
  it("draws a known optional parent with its circle and no question mark", () => {
    const { container } = setup({ parentEnd: "zero-one" });
    expect(screen.queryByTestId("dm-unknown-optionality")).toBeNull();
    // Child zero-many and parent zero-one each carry a circle.
    expect(container.querySelectorAll("circle")).toHaveLength(2);
    expect(screen.getByRole("img")).not.toHaveAttribute("data-parent-unknown");
  });

  it("draws an unknown parent minimum as ? with no circle and no mandatory bar", () => {
    const known = setup({ parentEnd: "one-one" }).container;
    const knownParent = known.querySelectorAll("g > g")[1].querySelector("path")!.getAttribute("d");
    known.remove();
    const { container } = setup({ parentEnd: "one-one", parentUnknown: true });
    expect(screen.getByTestId("dm-unknown-optionality")).toHaveTextContent("?");
    expect(screen.getByTestId("dm-unknown-optionality").querySelector("title")).toHaveTextContent(
      "Whether the parent is mandatory is unknown",
    );
    expect(screen.getByRole("img")).toHaveAttribute("data-parent-unknown", "true");
    // Only the child's circle is drawn.
    expect(container.querySelectorAll("circle")).toHaveLength(1);
    const parent = container.querySelectorAll("g > g")[1].querySelector("path")!.getAttribute("d");
    expect(parent).not.toBe(knownParent);
  });
});
