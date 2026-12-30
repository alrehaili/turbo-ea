/**
 * The one place money becomes text (UX-01). Every screen, chart, tooltip and
 * export uses these functions; `moneyGuard.sourceScan.test.ts` fails a file that formats
 * an amount by itself.
 *
 * - `moneyCompact`  ⃁ 1.2 M      where space is short; the exact amount is in a tooltip
 * - `moneyExact`    ⃁ 1,200,000
 * - `moneySpoken`   1,200,000 Saudi riyals   for screen readers
 * - `moneyMachine`  SAR 1200000   for files that other programs read
 *
 * The Riyal follows the Saudi Central Bank's guideline: the sign is at the far
 * left in both directions, a space apart, with the minus sign beside the number
 * and not before the sign. Every other currency keeps its own locale's position
 * and spacing. Nothing here converts or changes an amount.
 */
import { isRtlLocale } from "@/i18n";
import { currencySymbolOverride } from "./currency";

const NBSP = "\u00a0";
/** Marks that keep an amount in one piece inside text of the other direction. */
const LRI = "\u2066";
const RLI = "\u2067";
const PDI = "\u2069";
const LRM = "\u200e";
const BIDI_MARKS = /[\u200e\u200f\u061c]/g;

/** The magnitude an amount is shortened to; `1` is the amount itself. */
export type MoneyScale = 1 | 1e3 | 1e6 | 1e9;

const WORDS: Record<"ltr" | "rtl", Record<MoneyScale, string>> = {
  ltr: { 1: "", 1e3: "K", 1e6: "M", 1e9: "B" },
  rtl: { 1: "", 1e3: "ألف", 1e6: "مليون", 1e9: "مليار" },
};

/** What stands around the number: the currency, on its own side of it. */
interface Layout {
  before: string;
  after: string;
  /** The minus sign stands before the currency (`-$5`), not beside the number. */
  signFirst: boolean;
  /** Decimals the currency has: 2 for SAR, 0 for JPY, 3 for KWD. */
  digits: number;
  rtl: boolean;
  wrap: (text: string) => string;
}

const numberFormats = new Map<string, Intl.NumberFormat>();
function plainNumber(value: number, locale: string, min: number, max: number): string {
  const key = `${locale}|${min}|${max}`;
  let fmt = numberFormats.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, { minimumFractionDigits: min, maximumFractionDigits: max });
    numberFormats.set(key, fmt);
  }
  return fmt.format(value);
}

function layoutOf(currency: string, locale: string): Layout {
  const rtl = isRtlLocale(locale);
  const wrap = (text: string) => (rtl ? `${RLI}${text}${PDI}` : text);
  const override = currencySymbolOverride(currency);
  if (currency === "SAR") {
    const sign = override ?? currency;
    return {
      before: rtl ? "" : `${sign}${NBSP}`,
      after: rtl ? `${NBSP}${sign}` : "",
      signFirst: false,
      digits: 2,
      rtl,
      wrap: (text) => `${rtl ? RLI : LRI}${text}${PDI}`,
    };
  }
  let parts: Intl.NumberFormatPart[];
  let digits: number;
  try {
    const fmt = new Intl.NumberFormat(locale, { style: "currency", currency });
    digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
    parts = fmt.formatToParts(1);
  } catch {
    // An unknown code must not take the page down: the code stands beside the number.
    const code = rtl ? `${LRI}${currency}${PDI}` : currency;
    return { before: "", after: `${NBSP}${code}`, signFirst: true, digits: 2, rtl, wrap };
  }
  const text = (from: Intl.NumberFormatPart[]) =>
    from
      .map((p) => {
        if (p.type !== "currency") return p.value.replace(BIDI_MARKS, "");
        const symbol = override ?? p.value;
        // "US$" ends in a neutral character that would take the Arabic direction.
        return rtl ? `${LRI}${symbol}${PDI}` : symbol;
      })
      .join("");
  const first = parts.findIndex((p) => p.type === "integer");
  const last = parts.reduce(
    (found, p, i) => (p.type === "integer" || p.type === "fraction" ? i : found),
    first,
  );
  return {
    before: text(parts.slice(0, first)),
    after: text(parts.slice(last + 1)),
    signFirst: true,
    digits,
    rtl,
    wrap,
  };
}

const round = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(Math.abs(value) * factor) / factor;
};

/**
 * The magnitude an amount reads in. It is chosen after rounding, so 999,999 is
 * "1 M" and never "1,000 K", while 994,999 stays "995 K".
 */
export function moneyScale(value: number): MoneyScale {
  let scale: MoneyScale = 1;
  for (const next of [1e3, 1e6, 1e9] as const) {
    if (round(value / scale, 2) >= 1000) scale = next;
  }
  return scale;
}

function numberIn(value: number, scale: MoneyScale, layout: Layout, locale: string): string {
  const digits = scale === 1 ? layout.digits : 2;
  const amount = round(value / scale, digits);
  // Cents are written in full (1,234.50) or not at all; a shortened amount drops every zero.
  const min = scale === 1 && !Number.isInteger(amount) ? digits : 0;
  return plainNumber(amount, locale, min, digits);
}

const minus = (value: number, shown: string, layout: Layout) => {
  // An amount that rounds to zero has no sign.
  if (!(value < 0) || !/[1-9\u0661-\u0669]/.test(shown)) return "";
  return layout.rtl && layout.signFirst ? `${LRM}-` : "-";
};

const wordAfter = (scale: MoneyScale, layout: Layout, spaced: boolean) => {
  const word = WORDS[layout.rtl ? "rtl" : "ltr"][scale];
  return word && `${spaced ? NBSP : ""}${word}`;
};

function assemble(value: number, currency: string, locale: string, scale: MoneyScale): string {
  const layout = layoutOf(currency, locale);
  const number = numberIn(value, scale, layout, locale);
  const sign = minus(value, number, layout);
  const word = wordAfter(scale, layout, layout.rtl || currency === "SAR");
  const { before, after, signFirst } = layout;
  return layout.wrap(
    signFirst && before
      ? `${sign}${before}${number}${word}${after}`
      : `${before}${sign}${number}${word}${after}`,
  );
}

/** The amount in full: `⃁ 2,000,000`, `$1,234.50`. */
export function moneyExact(value: number, currency: string, locale: string): string {
  return assemble(value, currency, locale, 1);
}

/** The amount in thousands, millions or billions: `⃁ 1.2 M`, `$1.2M`. */
export function moneyCompact(value: number, currency: string, locale: string): string {
  return assemble(value, currency, locale, moneyScale(value));
}

/** The full amount with the currency's name, as a screen reader should say it. */
export function moneySpoken(value: number, currency: string, locale: string): string {
  const { digits } = layoutOf(currency, locale);
  const min = Number.isInteger(round(value, digits)) ? 0 : digits;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      currencyDisplay: "name",
      minimumFractionDigits: min,
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    return `${plainNumber(value, locale, min, digits)} ${currency}`;
  }
}

/** Holds the `moneyMachine` text of a shortened amount on screen, for exports. */
export const MONEY_EXPORT_ATTR = "data-money";

/** The amount for another program: ISO code, plain digits, a point for decimals. */
export function moneyMachine(value: number, currency: string): string {
  return `${currency} ${value}`;
}

export interface MoneyPairText {
  before: string;
  actual: string;
  planned: string;
  after: string;
  rtl: boolean;
}

/**
 * Two amounts that share one magnitude and one currency, chosen from the
 * larger: `⃁ 1.5 / 2.1 M`. A scale per figure would read "773 K / 1.4 M",
 * which cannot be compared at a glance. `null` is an amount nobody recorded.
 */
export function moneyPair(
  actual: number | null,
  planned: number,
  currency: string,
  locale: string,
): MoneyPairText {
  const layout = layoutOf(currency, locale);
  const scale = moneyScale(Math.max(Math.abs(actual ?? 0), Math.abs(planned)));
  const figure = (value: number) => {
    const number = numberIn(value, scale, layout, locale);
    return `${minus(value, number, layout)}${number}`;
  };
  return {
    before: layout.before,
    actual: actual === null ? "—" : figure(actual),
    planned: figure(planned),
    after: `${wordAfter(scale, layout, layout.rtl || currency === "SAR")}${layout.after}`,
    rtl: layout.rtl,
  };
}
