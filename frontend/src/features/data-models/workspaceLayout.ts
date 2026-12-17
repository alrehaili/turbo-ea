/**
 * How the designer shares its width between the entity list, the canvas and
 * the properties panel. The canvas comes first: a side column stays docked
 * only while the canvas keeps at least {@link MIN_CANVAS_WIDTH}; past that it
 * floats over the canvas instead of squeezing it, which is what left the
 * boxes tiny with the panel open on a laptop screen.
 */
import { PANEL_MAX_WIDTH } from "./panelPrefs";

/** The narrowest canvas a docked column may leave. */
export const MIN_CANVAS_WIDTH = 560;
export const RAIL_WIDTH = 220;
export const RAIL_COMPACT_WIDTH = 176;
/** Below this the entity list takes its compact width. */
export const RAIL_COMPACT_BELOW = 1200;
/** Below this the entity list floats over the canvas, shown on request. */
export const RAIL_OVERLAY_BELOW = 760;
/** A docked panel narrower than this is no use; it floats instead. */
export const PANEL_DOCKED_MIN = 380;
/** The panel's resize handle, docked beside it (``PanelResizer``). */
export const RESIZER_WIDTH = 6;
/** A floating column leaves this much of the canvas showing beside it. */
const OVERLAY_GUTTER = 48;

export type ColumnMode = "docked" | "overlay";

export interface WorkspaceLayout {
  rail: { mode: ColumnMode; width: number };
  /** ``width`` is what the panel gets now; ``maxWidth`` caps its resizer. */
  panel: { mode: ColumnMode; width: number; maxWidth: number };
}

/**
 * ``available`` is the width under the toolbar; ``panelWidth`` the width the
 * person chose (kept, and given back when the window is wide again). An
 * unmeasured width (0: not laid out yet, or a test DOM) is treated as wide.
 */
export function workspaceLayout(available: number, panelWidth: number, railVisible = true): WorkspaceLayout {
  if (!(available > 0)) {
    return {
      rail: { mode: "docked", width: RAIL_WIDTH },
      panel: { mode: "docked", width: panelWidth, maxWidth: PANEL_MAX_WIDTH },
    };
  }
  const railMode: ColumnMode = available < RAIL_OVERLAY_BELOW ? "overlay" : "docked";
  const railWidth = available < RAIL_COMPACT_BELOW ? RAIL_COMPACT_WIDTH : RAIL_WIDTH;
  const room = available - (railMode === "docked" && railVisible ? railWidth : 0) - RESIZER_WIDTH - MIN_CANVAS_WIDTH;
  if (room >= PANEL_DOCKED_MIN) {
    const maxWidth = Math.min(PANEL_MAX_WIDTH, room);
    return {
      rail: { mode: railMode, width: railWidth },
      panel: { mode: "docked", width: Math.min(panelWidth, maxWidth), maxWidth },
    };
  }
  const maxWidth = Math.max(0, Math.min(PANEL_MAX_WIDTH, available - OVERLAY_GUTTER));
  return {
    rail: { mode: railMode, width: railWidth },
    panel: { mode: "overlay", width: Math.min(panelWidth, maxWidth), maxWidth },
  };
}
