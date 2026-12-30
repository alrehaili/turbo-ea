import { afterEach, describe, it, expect, beforeAll, vi } from "vitest";
import { CURRENCY_SYMBOL_OVERRIDES, currencySymbolOverride, loadCurrencyFont } from "./currency";

// jsdom has no real canvas; stub getContext to null so glyph measurement is
// skipped (canRenderGlyph then defaults to "supported") instead of throwing.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

describe("currency symbol overrides", () => {
  it("maps SAR to the U+20C1 Saudi Riyal sign", () => {
    expect(CURRENCY_SYMBOL_OVERRIDES.SAR).toBe("⃁");
  });

  it("returns the override glyph for SAR when the glyph is renderable", () => {
    // In jsdom canvas measurement is unavailable, so canRenderGlyph defaults to
    // true and the override is preferred.
    expect(currencySymbolOverride("SAR")).toBe("⃁");
  });

  it("maps KZT to the U+20B8 Tenge sign, which Intl only gives as a narrow symbol", () => {
    expect(CURRENCY_SYMBOL_OVERRIDES.KZT).toBe("₸");
    expect(currencySymbolOverride("KZT")).toBe("₸");
  });

  it("returns null for currencies without an override", () => {
    expect(currencySymbolOverride("USD")).toBeNull();
    expect(currencySymbolOverride("EUR")).toBeNull();
  });
});

describe("loadCurrencyFont", () => {
  const withFonts = (load: unknown) =>
    Object.defineProperty(document, "fonts", { configurable: true, value: load && { load } });

  afterEach(() => {
    Reflect.deleteProperty(document, "fonts");
    vi.useRealTimers();
  });

  it("asks for both weights of the shipped Riyal sign", async () => {
    const load = vi.fn().mockResolvedValue([]);
    withFonts(load);
    await loadCurrencyFont();
    expect(load.mock.calls).toEqual([
      ['400 16px "Saudi Riyal"', "\u20c1"],
      ['700 16px "Saudi Riyal"', "\u20c1"],
    ]);
  });

  it("never holds the app back: not on a failure, a slow font or an old browser", async () => {
    withFonts(vi.fn().mockRejectedValue(new Error("blocked")));
    await expect(loadCurrencyFont()).resolves.toBeUndefined();
    vi.useFakeTimers();
    withFonts(vi.fn(() => new Promise(() => {})));
    const waiting = loadCurrencyFont(50);
    await vi.advanceTimersByTimeAsync(50);
    await expect(waiting).resolves.toBeUndefined();
    withFonts(undefined);
    await expect(loadCurrencyFont()).resolves.toBeUndefined();
  });
});
