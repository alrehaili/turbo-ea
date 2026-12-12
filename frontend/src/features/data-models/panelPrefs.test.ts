import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PANEL_DEFAULT_WIDTH,
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
  clampPanelWidth,
  readConnectHintSeen,
  readPanelOpen,
  readPanelOpenChoice,
  readPanelWidth,
  writeConnectHintSeen,
  writePanelOpen,
  writePanelWidth,
} from "./panelPrefs";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("clampPanelWidth", () => {
  it("keeps a width inside the bounds, rounded", () => {
    expect(clampPanelWidth(500.4)).toBe(500);
    expect(clampPanelWidth(10)).toBe(PANEL_MIN_WIDTH);
    expect(clampPanelWidth(5000)).toBe(PANEL_MAX_WIDTH);
    expect(clampPanelWidth(Number.NaN)).toBe(PANEL_DEFAULT_WIDTH);
  });
});

describe("panel open", () => {
  it("is open by default and remembers being closed", () => {
    expect(readPanelOpen()).toBe(true);
    writePanelOpen(false);
    expect(readPanelOpen()).toBe(false);
    writePanelOpen(true);
    expect(readPanelOpen()).toBe(true);
  });
});

describe("panel width", () => {
  it("uses the default until one is saved, and saves it clamped", () => {
    expect(readPanelWidth()).toBe(PANEL_DEFAULT_WIDTH);
    writePanelWidth(600);
    expect(readPanelWidth()).toBe(600);
    writePanelWidth(9999);
    expect(readPanelWidth()).toBe(PANEL_MAX_WIDTH);
  });

  it("ignores a stored value that is not a number", () => {
    localStorage.setItem("turboea.dataModels.panelWidth", "wide");
    expect(readPanelWidth()).toBe(PANEL_DEFAULT_WIDTH);
  });
});

describe("connect hint", () => {
  it("is unseen until it is closed", () => {
    expect(readConnectHintSeen()).toBe(false);
    writeConnectHintSeen();
    expect(readConnectHintSeen()).toBe(true);
  });
});

describe("when storage is unavailable", () => {
  it("falls back to the defaults and never throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readPanelOpen()).toBe(true);
    expect(readPanelWidth()).toBe(PANEL_DEFAULT_WIDTH);
    expect(() => writePanelOpen(false)).not.toThrow();
    expect(() => writePanelWidth(500)).not.toThrow();
    expect(readConnectHintSeen()).toBe(false);
    expect(() => writeConnectHintSeen()).not.toThrow();
  });
});

describe("readPanelOpenChoice", () => {
  it("is null until the person chooses, then their choice", () => {
    expect(readPanelOpenChoice()).toBeNull();
    writePanelOpen(false);
    expect(readPanelOpenChoice()).toBe(false);
    writePanelOpen(true);
    expect(readPanelOpenChoice()).toBe(true);
    localStorage.setItem("turboea.dataModels.panelOpen", "garbage");
    expect(readPanelOpenChoice()).toBeNull();
  });

  it("is null when storage cannot be read", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readPanelOpenChoice()).toBeNull();
  });
});
