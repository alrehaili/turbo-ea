import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PANEL_LIMITS,
  clampWidth,
  readChoice,
  readChosenWidth,
  readDisplayMode,
  readFlag,
  readOpen,
  readWidth,
  writeDisplayMode,
  writeFlag,
  writeOpen,
  writeWidth,
} from "./catalogPrefs";

// An in-memory store: the test does not depend on the runner's localStorage.
let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("catalogPrefs", () => {
  it("clamps and rounds a width to the panel's bounds, and refuses a non-number", () => {
    expect(clampWidth("catalog", 100)).toBe(PANEL_LIMITS.catalog.min);
    expect(clampWidth("catalog", 9999)).toBe(PANEL_LIMITS.catalog.max);
    expect(clampWidth("inspector", 400.6)).toBe(401);
    expect(clampWidth("inspector", Number.NaN)).toBe(PANEL_LIMITS.inspector.def);
    expect(clampWidth("inspector", Number.POSITIVE_INFINITY)).toBe(PANEL_LIMITS.inspector.def);
  });

  it("uses the default width until one is saved, saves it clamped, and per panel", () => {
    expect(readWidth("catalog")).toBe(300);
    writeWidth("catalog", 10_000);
    expect(store.get("turboea.catalogExplorer.catalog.width")).toBe("560");
    expect(readWidth("catalog")).toBe(560);
    expect(readWidth("inspector")).toBe(360);
    store.set("turboea.catalogExplorer.inspector.width", "wide");
    expect(readWidth("inspector")).toBe(360);
  });

  it("is open until closed, and remembers each panel apart", () => {
    expect(readOpen("catalog")).toBe(true);
    writeOpen("catalog", false);
    expect(readOpen("catalog")).toBe(false);
    expect(readOpen("inspector")).toBe(true);
    writeOpen("catalog", true);
    expect(readOpen("catalog")).toBe(true);
  });

  it("shows all columns by default and keeps only a known display mode", () => {
    expect(readDisplayMode()).toBe("all");
    writeDisplayMode("keys");
    expect(readDisplayMode()).toBe("keys");
    store.set("turboea.catalogExplorer.displayMode", "everything");
    expect(readDisplayMode()).toBe("all");
  });

  it("reads a flag's fallback until it is set either way", () => {
    expect(readFlag("minimap", true)).toBe(true);
    expect(readFlag("labels", false)).toBe(false);
    writeFlag("minimap", false);
    writeFlag("labels", true);
    expect(readFlag("minimap", true)).toBe(false);
    expect(readFlag("labels", false)).toBe(true);
  });

  it("tells a width the person chose from one never chosen", () => {
    expect(readChosenWidth("catalog")).toBeNull();
    writeWidth("catalog", 9999);
    expect(readChosenWidth("catalog")).toBe(PANEL_LIMITS.catalog.max);
    store.set("turboea.catalogExplorer.inspector.width", "abc");
    expect(readChosenWidth("inspector")).toBe(PANEL_LIMITS.inspector.def);
  });

  it("tells a show / hide the person set from none", () => {
    expect(readChoice("minimap")).toBeNull();
    writeFlag("minimap", true);
    expect(readChoice("minimap")).toBe(true);
    writeFlag("minimap", false);
    expect(readChoice("minimap")).toBe(false);
    store.set("turboea.catalogExplorer.minimap", "maybe");
    expect(readChoice("minimap")).toBeNull();
  });

  it("falls back to the defaults and never throws when storage fails", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
    });
    expect(() => writeWidth("catalog", 400)).not.toThrow();
    expect(() => writeFlag("labels", true)).not.toThrow();
    expect(readWidth("catalog")).toBe(300);
    expect(readOpen("inspector")).toBe(true);
    expect(readDisplayMode()).toBe("all");
    expect(readFlag("minimap", true)).toBe(true);
    expect(readChosenWidth("catalog")).toBeNull();
    expect(readChoice("minimap")).toBeNull();
  });
});
