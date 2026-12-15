/**
 * The catalog explorer's per-browser view preferences: each side panel's
 * width and open state, the display mode, and whether the minimap and the
 * relationship labels show. View settings only — never a selection, a
 * catalog value or anything read from the source. A stored value that is
 * missing, unreadable or out of range falls back to the default.
 */
import type { DisplayMode } from "./catalogGraphAdapter";

export type PanelSide = "catalog" | "inspector";

export const PANEL_LIMITS: Record<PanelSide, { min: number; max: number; def: number }> = {
  catalog: { min: 220, max: 560, def: 300 },
  inspector: { min: 280, max: 640, def: 360 },
};

const PREFIX = "turboea.catalogExplorer.";

function read(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Private mode or a full store: the choice still holds for this visit.
  }
}

export function clampWidth(side: PanelSide, width: number): number {
  const { min, max, def } = PANEL_LIMITS[side];
  if (!Number.isFinite(width)) return def;
  return Math.round(Math.min(max, Math.max(min, width)));
}

export function readWidth(side: PanelSide): number {
  const raw = read(`${side}.width`);
  return raw === null ? PANEL_LIMITS[side].def : clampWidth(side, Number(raw));
}

/** The width the person chose by resizing, or ``null`` when they never did (the layout then picks one). */
export function readChosenWidth(side: PanelSide): number | null {
  const raw = read(`${side}.width`);
  return raw === null ? null : clampWidth(side, Number(raw));
}

export function writeWidth(side: PanelSide, width: number): void {
  write(`${side}.width`, String(clampWidth(side, width)));
}

export function readOpen(side: PanelSide): boolean {
  return read(`${side}.open`) !== "closed";
}

export function writeOpen(side: PanelSide, open: boolean): void {
  write(`${side}.open`, open ? "open" : "closed");
}

export function readDisplayMode(): DisplayMode {
  const raw = read("displayMode");
  return raw === "tables" || raw === "keys" || raw === "all" ? raw : "all";
}

export function writeDisplayMode(mode: DisplayMode): void {
  write("displayMode", mode);
}

/** A show / hide the person set, or ``null`` when they never toggled it (the view then decides). */
export function readChoice(key: "minimap"): boolean | null {
  const raw = read(key);
  return raw === "1" ? true : raw === "0" ? false : null;
}

export function readFlag(key: "minimap" | "labels", fallback: boolean): boolean {
  const raw = read(key);
  return raw === null ? fallback : raw === "1";
}

export function writeFlag(key: "minimap" | "labels", value: boolean): void {
  write(key, value ? "1" : "0");
}
