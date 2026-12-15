import { describe, expect, it } from "vitest";
import {
  CATALOG_FLOATS_BELOW,
  COMPACT_WIDTH,
  INSPECTOR_FLOATS_BELOW,
  MIN_CANVAS,
  MINIMAP_FROM_TABLES,
  MINIMAP_MIN_CANVAS,
  RAIL,
  RESIZER,
  WIDE_FROM,
  catalogLayout,
  minimapShown,
} from "./catalogLayout";
import { PANEL_LIMITS } from "./catalogPrefs";

const NONE = { catalog: null, inspector: null };
/** What the diagram keeps with both panels docked and open. */
const canvas = (available: number, l: ReturnType<typeof catalogLayout>) =>
  available - l.catalog.width - RESIZER - l.inspector.width - RESIZER;

describe("catalogLayout", () => {
  it("treats an unmeasured width as wide and keeps the chosen widths", () => {
    expect(catalogLayout(0, { catalog: 333, inspector: 444 })).toEqual({
      catalog: { mode: "docked", width: 333, maxWidth: PANEL_LIMITS.catalog.max },
      inspector: { mode: "docked", width: 444, maxWidth: PANEL_LIMITS.inspector.max },
    });
    expect(catalogLayout(0, NONE).catalog.width).toBe(PANEL_LIMITS.catalog.def);
  });

  it("1920 and 1440: both docked at the default widths", () => {
    for (const w of [1920, WIDE_FROM]) {
      const l = catalogLayout(w, NONE);
      expect(l.catalog).toMatchObject({ mode: "docked", width: PANEL_LIMITS.catalog.def });
      expect(l.inspector).toMatchObject({ mode: "docked", width: PANEL_LIMITS.inspector.def });
    }
  });

  it("1439 to 1024: both docked, compact unless the person chose a width", () => {
    for (const w of [WIDE_FROM - 1, 1366, INSPECTOR_FLOATS_BELOW]) {
      const l = catalogLayout(w, NONE);
      expect(l.catalog).toMatchObject({ mode: "docked", width: COMPACT_WIDTH.catalog });
      expect(l.inspector).toMatchObject({ mode: "docked", width: COMPACT_WIDTH.inspector });
      expect(canvas(w, l)).toBeGreaterThanOrEqual(MIN_CANVAS);
    }
    expect(catalogLayout(1366, { catalog: 400, inspector: 380 })).toMatchObject({
      catalog: { mode: "docked", width: 400 },
      inspector: { mode: "docked", width: 380 },
    });
  });

  it("caps a chosen width so the diagram keeps its minimum, and gives it back when there is room", () => {
    const chosen = { catalog: 560, inspector: 640 };
    // Room for the wide catalog, not for the inspector beside it too: the inspector floats.
    const mid = catalogLayout(1100, chosen);
    expect(mid.catalog).toMatchObject({ mode: "docked", width: 560 });
    expect(mid.inspector.mode).toBe("overlay");
    // Less room: the catalog narrows to what leaves the diagram its minimum.
    const narrow = catalogLayout(1000, chosen);
    expect(narrow.catalog).toMatchObject({ mode: "docked", width: 1000 - RESIZER - RAIL - MIN_CANVAS });
    expect(narrow.catalog.maxWidth).toBe(narrow.catalog.width);
    expect(catalogLayout(2400, chosen)).toMatchObject({ catalog: { width: 560 }, inspector: { width: 640 } });
  });

  it("1023 to 768: the inspector floats, the catalog stays docked and compact", () => {
    for (const w of [INSPECTOR_FLOATS_BELOW - 1, 950, CATALOG_FLOATS_BELOW]) {
      const l = catalogLayout(w, NONE);
      expect(l.inspector.mode).toBe("overlay");
      expect(l.catalog).toMatchObject({ mode: "docked" });
      expect(l.catalog.width).toBeLessThanOrEqual(COMPACT_WIDTH.catalog);
      // Beside the inspector's rail, the diagram keeps its minimum.
      expect(w - l.catalog.width - RESIZER - RAIL).toBeGreaterThanOrEqual(MIN_CANVAS);
    }
  });

  it("below 768: both float, each leaving some diagram in sight", () => {
    const l = catalogLayout(CATALOG_FLOATS_BELOW - 1, NONE);
    expect(l.catalog.mode).toBe("overlay");
    expect(l.inspector.mode).toBe("overlay");
    const phone = catalogLayout(360, { catalog: 560, inspector: 640 });
    expect(phone.catalog.width).toBe(360 - 48);
    expect(phone.inspector.width).toBe(360 - 48);
  });

  it("lets the inspector take the room of a closed catalog", () => {
    // Too tight for both with the catalog at its widest; with it folded the inspector docks.
    const chosen = { catalog: 560, inspector: 300 };
    const both = catalogLayout(1100, chosen);
    expect(both.inspector.mode).toBe("overlay");
    const folded = catalogLayout(1100, chosen, { catalog: false, inspector: true });
    expect(folded.inspector).toMatchObject({ mode: "docked", width: 300 });
  });
});

describe("minimapShown", () => {
  it("follows the person's own choice whatever the diagram", () => {
    expect(minimapShown(true, 1, 300)).toBe(true);
    expect(minimapShown(false, 50, 2000)).toBe(false);
  });

  it("otherwise shows only for a larger diagram on a roomy canvas", () => {
    expect(minimapShown(null, MINIMAP_FROM_TABLES - 1, 2000)).toBe(false);
    expect(minimapShown(null, MINIMAP_FROM_TABLES, 2000)).toBe(true);
    expect(minimapShown(null, MINIMAP_FROM_TABLES, MINIMAP_MIN_CANVAS - 1)).toBe(false);
    expect(minimapShown(null, MINIMAP_FROM_TABLES, MINIMAP_MIN_CANVAS)).toBe(true);
    // Not laid out yet: no reason to hide it.
    expect(minimapShown(null, MINIMAP_FROM_TABLES, 0)).toBe(true);
  });
});
