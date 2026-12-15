/**
 * How the explorer shares its width between the catalog, the diagram and the
 * inspector. The diagram comes first. Each side panel is either docked beside
 * the diagram or floats over it (opened from its rail, closed again with
 * Escape or a click on the canvas):
 *
 * | measured width | catalog                     | inspector                   |
 * |----------------|-----------------------------|-----------------------------|
 * | ≥ 1440         | docked, chosen or default   | docked, chosen or default   |
 * | 1024 – 1439    | docked, chosen or compact   | docked, chosen or compact   |
 * | 768 – 1023     | docked, chosen or compact   | floats                      |
 * | < 768          | floats                      | floats                      |
 *
 * A width the person chose by dragging is kept wherever it fits; one never
 * chosen takes the default on a wide screen and the compact width below it.
 * Whatever the band, a docked panel never leaves the diagram narrower than
 * {@link MIN_CANVAS}: it narrows first, then floats. Nothing stored is
 * overwritten here, only capped, so a chosen width comes back when the
 * window is wide again. An unmeasured width (0: not laid out yet, or a test
 * DOM) is treated as wide.
 *
 * Nothing here knows about catalogs: a later modelling workspace can call it
 * with its own limits.
 */
import { PANEL_LIMITS, type PanelSide } from "./catalogPrefs";

export const WIDE_FROM = 1440;
export const INSPECTOR_FLOATS_BELOW = 1024;
export const CATALOG_FLOATS_BELOW = 768;
/** The narrowest diagram a docked panel may leave. */
export const MIN_CANVAS = 440;
/** The width of a panel never resized, below {@link WIDE_FROM}. */
export const COMPACT_WIDTH: Record<PanelSide, number> = { catalog: 260, inspector: 300 };
/** The rail a closed or floating panel leaves, and the resize handle beside a docked one. */
export const RAIL = 40;
export const RESIZER = 6;
/** A floating panel leaves this much of the diagram showing beside it. */
const OVERLAY_GUTTER = 48;

export type PanelMode = "docked" | "overlay";

export interface PanelLayout {
  mode: PanelMode;
  /** The width it gets now. */
  width: number;
  /** The most its resize handle may give it now. */
  maxWidth: number;
}

export type CatalogLayout = Record<PanelSide, PanelLayout>;
/** A width the person chose, or ``null`` when they never resized the panel. */
export type ChosenWidths = Record<PanelSide, number | null>;

function overlay(side: PanelSide, want: number, available: number): PanelLayout {
  const { min, max } = PANEL_LIMITS[side];
  const maxWidth = Math.max(Math.min(min, available - OVERLAY_GUTTER), Math.min(max, available - OVERLAY_GUTTER));
  return { mode: "overlay", width: Math.min(want, maxWidth), maxWidth };
}

function docked(side: PanelSide, want: number, room: number, available: number): PanelLayout {
  const maxWidth = Math.min(PANEL_LIMITS[side].max, room);
  return maxWidth >= PANEL_LIMITS[side].min
    ? { mode: "docked", width: Math.min(want, maxWidth), maxWidth }
    : overlay(side, want, available);
}

/**
 * ``chosen`` are the widths the person picked; ``open`` says which panels are
 * open (a closed one leaves only its rail, so the other may take the room).
 */
export function catalogLayout(
  available: number,
  chosen: ChosenWidths,
  open: Record<PanelSide, boolean> = { catalog: true, inspector: true },
): CatalogLayout {
  const want = (side: PanelSide) =>
    chosen[side] ?? (available > 0 && available < WIDE_FROM ? COMPACT_WIDTH[side] : PANEL_LIMITS[side].def);
  if (!(available > 0)) {
    return {
      catalog: { mode: "docked", width: want("catalog"), maxWidth: PANEL_LIMITS.catalog.max },
      inspector: { mode: "docked", width: want("inspector"), maxWidth: PANEL_LIMITS.inspector.max },
    };
  }

  // The catalog first: it is where a diagram starts. It leaves the diagram
  // its minimum beside the inspector's rail.
  const catalog =
    available < CATALOG_FLOATS_BELOW
      ? overlay("catalog", want("catalog"), available)
      : docked("catalog", want("catalog"), available - RESIZER - RAIL - MIN_CANVAS, available);

  const catalogTakes = catalog.mode === "docked" && open.catalog ? catalog.width + RESIZER : RAIL;
  const inspector =
    available < INSPECTOR_FLOATS_BELOW
      ? overlay("inspector", want("inspector"), available)
      : docked("inspector", want("inspector"), available - catalogTakes - RESIZER - MIN_CANVAS, available);
  return { catalog, inspector };
}

/** A diagram with at least this many tables shows the minimap until the person says otherwise. */
export const MINIMAP_FROM_TABLES = 8;
/** Narrower than this, the minimap would cover the diagram it maps. */
export const MINIMAP_MIN_CANVAS = 640;

/**
 * Whether the minimap shows: the person's own show / hide when they made one;
 * otherwise only where it helps — a diagram of several tables on a canvas
 * with room beside them. An unmeasured canvas (0) counts as roomy.
 */
export function minimapShown(choice: boolean | null, tables: number, canvasWidth: number): boolean {
  if (choice !== null) return choice;
  return tables >= MINIMAP_FROM_TABLES && (canvasWidth === 0 || canvasWidth >= MINIMAP_MIN_CANVAS);
}
