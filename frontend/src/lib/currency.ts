/**
 * Currency symbol overrides for symbols that `Intl.NumberFormat` does not yet
 * render (newly-assigned Unicode currency signs). The override is only used when
 * the platform can actually draw the glyph — otherwise we fall back to the ISO
 * code so users never see a "tofu" box.
 */
export const CURRENCY_SYMBOL_OVERRIDES: Record<string, string> = {
  // U+20C1 SAUDI RIYAL SIGN — assigned in Unicode 17.0 (Sept 2025). The app
  // ships a font for it, since most installed fonts don't carry it yet.
  SAR: "⃁",
  // U+20B8 TENGE SIGN — Intl's standard symbol for KZT is the ISO code; only its
  // narrow symbol is ₸, so without the override every amount reads "KZT 1,234".
  KZT: "₸",
};

const _glyphSupport: Record<string, boolean> = {};

// A guaranteed-unassigned private-use character renders as the font's `.notdef`
// box; we compare against its width to detect a missing glyph.
const NOTDEF_REF = String.fromCharCode(0xe000);

/** The shipped font that holds the Riyal sign (`fonts.css`). */
const CURRENCY_FONT = '"Saudi Riyal"';

/**
 * Load the shipped Riyal sign, both weights, before the first render. Never
 * rejects and never waits long: without the font, `canRenderGlyph` decides
 * between a system font and the code `SAR`.
 */
export async function loadCurrencyFont(timeoutMs = 2000): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  const sign = CURRENCY_SYMBOL_OVERRIDES.SAR;
  await Promise.race([
    Promise.allSettled(
      ["400", "700"].map((weight) => document.fonts.load(`${weight} 16px ${CURRENCY_FONT}`, sign)),
    ),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

/**
 * Best-effort check that a shipped or platform font can render `glyph`.
 * Compares the measured width against the `.notdef` reference width. Cached per
 * glyph. Returns `true` when measurement isn't available (e.g. SSR / jsdom) so
 * the override is preferred by default.
 */
export function canRenderGlyph(glyph: string): boolean {
  if (glyph in _glyphSupport) return _glyphSupport[glyph];
  let supported = true;
  try {
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.font = `72px ${CURRENCY_FONT}, sans-serif`;
        const missingWidth = ctx.measureText(NOTDEF_REF).width;
        const glyphWidth = ctx.measureText(glyph).width;
        supported = glyphWidth > 0 && glyphWidth !== missingWidth;
      }
    }
  } catch {
    supported = true;
  }
  _glyphSupport[glyph] = supported;
  return supported;
}

/**
 * Display symbol for a currency code, applying an override glyph when one exists
 * and the font can render it. Returns `null` when there is no override (callers
 * then fall back to `Intl.NumberFormat`'s symbol).
 */
export function currencySymbolOverride(code: string): string | null {
  const override = CURRENCY_SYMBOL_OVERRIDES[code];
  if (!override) return null;
  return canRenderGlyph(override) ? override : code;
}
