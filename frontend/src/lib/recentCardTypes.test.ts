import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RECENT_CARD_TYPES_KEY,
  RECENT_CARD_TYPES_MAX,
  readRecentCardTypes,
  rememberRecentCardType,
} from "./recentCardTypes";

afterEach(() => {
  window.localStorage.removeItem(RECENT_CARD_TYPES_KEY);
  vi.restoreAllMocks();
});

describe("recent card types", () => {
  it("reads nothing when nothing was stored", () => {
    expect(readRecentCardTypes()).toEqual([]);
  });

  it("puts the newest first, without duplicates, capped at the maximum", () => {
    expect(RECENT_CARD_TYPES_MAX).toBe(4);
    rememberRecentCardType("A");
    rememberRecentCardType("B");
    expect(rememberRecentCardType("A")).toEqual(["A", "B"]);
    for (const k of ["C", "D", "E"]) rememberRecentCardType(k);
    expect(readRecentCardTypes()).toEqual(["E", "D", "C", "A"]);
    expect(JSON.parse(window.localStorage.getItem(RECENT_CARD_TYPES_KEY)!)).toEqual([
      "E",
      "D",
      "C",
      "A",
    ]);
  });

  it("ignores a malformed or foreign value", () => {
    window.localStorage.setItem(RECENT_CARD_TYPES_KEY, "{not json");
    expect(readRecentCardTypes()).toEqual([]);
    window.localStorage.setItem(RECENT_CARD_TYPES_KEY, JSON.stringify({ a: 1 }));
    expect(readRecentCardTypes()).toEqual([]);
    window.localStorage.setItem(RECENT_CARD_TYPES_KEY, JSON.stringify(["A", 3, "", "B", "C", "D", "E"]));
    expect(readRecentCardTypes()).toEqual(["A", "B", "C", "D"]);
  });

  it("survives storage that refuses to write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(rememberRecentCardType("A")).toEqual(["A"]);
    expect(readRecentCardTypes()).toEqual([]);
  });
});
