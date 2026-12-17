import { describe, expect, it } from "vitest";
import {
  MIN_CANVAS_WIDTH,
  PANEL_DOCKED_MIN,
  RAIL_COMPACT_WIDTH,
  RAIL_WIDTH,
  RESIZER_WIDTH,
  workspaceLayout,
} from "./workspaceLayout";

describe("workspaceLayout", () => {
  it("wide: both columns docked at the chosen widths", () => {
    expect(workspaceLayout(1600, 460)).toEqual({
      rail: { mode: "docked", width: RAIL_WIDTH },
      panel: { mode: "docked", width: 460, maxWidth: 760 },
    });
  });

  it("medium: the inspector floats instead of squeezing names and the canvas", () => {
    const layout = workspaceLayout(1100, 460);
    expect(layout.rail).toEqual({ mode: "docked", width: RAIL_COMPACT_WIDTH });
    // Dock only when both the readable inspector and minimum canvas fit.
    expect(layout.panel).toEqual({ mode: "overlay", width: 460, maxWidth: 760 });
    const tight = workspaceLayout(950, 460);
    expect(tight.panel).toEqual({ mode: "overlay", width: 460, maxWidth: 760 });
    expect(tight.panel.mode).toBe("overlay");
  });

  it("past the point a docked panel would be too narrow, it floats over the canvas", () => {
    // Both readable columns cannot fit at this width.
    expect(880 - RAIL_COMPACT_WIDTH - RESIZER_WIDTH - MIN_CANVAS_WIDTH).toBeLessThan(PANEL_DOCKED_MIN);
    expect(workspaceLayout(880, 460)).toEqual({
      rail: { mode: "docked", width: RAIL_COMPACT_WIDTH },
      panel: { mode: "overlay", width: 460, maxWidth: 760 },
    });
  });

  it("narrow: the list floats too, and a floating panel leaves a strip of canvas", () => {
    expect(workspaceLayout(700, 460)).toEqual({
      rail: { mode: "overlay", width: RAIL_COMPACT_WIDTH },
      // The overlay leaves a 48 px strip of canvas.
      panel: { mode: "overlay", width: 460, maxWidth: 652 },
    });
    expect(workspaceLayout(360, 460).panel).toEqual({ mode: "overlay", width: 312, maxWidth: 312 });
    expect(workspaceLayout(200, 460).panel.maxWidth).toBe(152);
  });

  it("the boundaries: compact from 1199, the list floats from 759", () => {
    expect(workspaceLayout(1200, 400).rail.width).toBe(RAIL_WIDTH);
    expect(workspaceLayout(1199, 400).rail.width).toBe(RAIL_COMPACT_WIDTH);
    expect(workspaceLayout(760, 400).rail.mode).toBe("docked");
    expect(workspaceLayout(759, 400).rail.mode).toBe("overlay");
    // Exactly the docked minimum still docks.
    const exact = RAIL_COMPACT_WIDTH + RESIZER_WIDTH + MIN_CANVAS_WIDTH + PANEL_DOCKED_MIN;
    expect(workspaceLayout(exact, 400).panel).toEqual({ mode: "docked", width: 380, maxWidth: 380 });
    expect(workspaceLayout(exact - 1, 400).panel.mode).toBe("overlay");
  });

  it("an unmeasured width is treated as wide", () => {
    expect(workspaceLayout(0, 500)).toEqual({
      rail: { mode: "docked", width: RAIL_WIDTH },
      panel: { mode: "docked", width: 500, maxWidth: 760 },
    });
    expect(workspaceLayout(Number.NaN, 500).panel.mode).toBe("docked");
  });
});

 it("gives the canvas the collapsed rail width back", () => {
   const layout = workspaceLayout(1100, 460, false);
   expect(layout.panel).toEqual({ mode: "docked", width: 460, maxWidth: 534 });
 });
