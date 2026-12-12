/**
 * The designer's per-browser preferences: the side panel open or closed and
 * how wide (like the BPM editor's properties panel), and whether the
 * connect hint was closed. A stored value that is
 * missing, unreadable or out of range falls back to the default.
 */
const OPEN_KEY = "turboea.dataModels.panelOpen";
const WIDTH_KEY = "turboea.dataModels.panelWidth";
const CONNECT_HINT_KEY = "turboea.dataModels.connectHintSeen";

export const PANEL_MIN_WIDTH = 380;
export const PANEL_MAX_WIDTH = 760;
export const PANEL_DEFAULT_WIDTH = 460;

export function clampPanelWidth(width: number): number {
  if (!Number.isFinite(width)) return PANEL_DEFAULT_WIDTH;
  return Math.round(Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, width)));
}

export function readPanelOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) !== "closed";
  } catch {
    return true;
  }
}

/**
 * The person's own open / closed choice, or ``null`` when they never made one:
 * then the layout decides (open where it docks, closed where it would float).
 */
export function readPanelOpenChoice(): boolean | null {
  try {
    const raw = localStorage.getItem(OPEN_KEY);
    return raw === "open" ? true : raw === "closed" ? false : null;
  } catch {
    return null;
  }
}

export function writePanelOpen(open: boolean): void {
  try {
    localStorage.setItem(OPEN_KEY, open ? "open" : "closed");
  } catch {
    // Private mode or a full store: the panel still toggles for this visit.
  }
}

export function readPanelWidth(): number {
  try {
    const raw = localStorage.getItem(WIDTH_KEY);
    return raw === null ? PANEL_DEFAULT_WIDTH : clampPanelWidth(Number(raw));
  } catch {
    return PANEL_DEFAULT_WIDTH;
  }
}

export function writePanelWidth(width: number): void {
  try {
    localStorage.setItem(WIDTH_KEY, String(clampPanelWidth(width)));
  } catch {
    // As above.
  }
}

/** Whether the "drag between the dots" hint was closed in this browser. */
export function readConnectHintSeen(): boolean {
  try {
    return localStorage.getItem(CONNECT_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeConnectHintSeen(): void {
  try {
    localStorage.setItem(CONNECT_HINT_KEY, "1");
  } catch {
    // As above.
  }
}
