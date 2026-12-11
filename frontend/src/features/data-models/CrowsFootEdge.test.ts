import { describe, expect, it } from "vitest";
import { Position } from "@xyflow/react";
import { markerPath } from "./CrowsFootEdge";

describe("markerPath", () => {
  it("draws one bar for 'one' and a second bar for a mandatory minimum", () => {
    expect(markerPath(0, 0, Position.Right, "one-one")).toEqual({
      d: "M8,-7 L8,7 M19,-7 L19,7",
      circle: null,
    });
  });

  it("draws a bar and a circle for zero-or-one", () => {
    expect(markerPath(0, 0, Position.Right, "zero-one")).toEqual({ d: "M8,-7 L8,7", circle: [22, 0] });
  });

  it("draws a foot for many, opening onto the entity", () => {
    expect(markerPath(0, 0, Position.Right, "one-many")).toEqual({
      d: "M14,0 L0,-8 M14,0 L0,0 M14,0 L0,8 M19,-7 L19,7",
      circle: null,
    });
    expect(markerPath(0, 0, Position.Right, "zero-many").circle).toEqual([22, 0]);
  });

  it("points outward on every side", () => {
    expect(markerPath(100, 50, Position.Left, "zero-one").circle).toEqual([78, 50]);
    expect(markerPath(100, 50, Position.Top, "zero-one").circle).toEqual([100, 28]);
    expect(markerPath(100, 50, Position.Bottom, "zero-one").circle).toEqual([100, 72]);
    // The bar is perpendicular to the line: across x on a vertical edge.
    expect(markerPath(100, 50, Position.Top, "one-one").d.startsWith("M93,42 L107,42")).toBe(true);
  });
});
