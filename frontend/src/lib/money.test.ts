/** The approved money format (UX-01): every expectation is written as the reader sees it. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  moneyCompact,
  moneyExact,
  moneyMachine,
  moneyPair,
  moneyScale,
  moneySpoken,
} from "./money";

const sar = vi.hoisted(() => ({ sign: "\u20c1" as string }));
vi.mock("./currency", async (original) => {
  const actual = await original<typeof import("./currency")>();
  return {
    ...actual,
    currencySymbolOverride: (code: string) =>
      code === "SAR" ? sar.sign : actual.currencySymbolOverride(code),
  };
});

const SIGN = "\u20c1";
/** The text without direction marks, no-break spaces read as spaces. */
const plain = (text: string) =>
  text.replace(/[\u2066-\u2069\u200e]/g, "").replace(/\u00a0/g, " ");

beforeEach(() => {
  sar.sign = SIGN;
});

describe("moneyCompact", () => {
  it.each([
    [2_000_000, `${SIGN} 2 M`],
    [1_200_000, `${SIGN} 1.2 M`],
    [1_250_000, `${SIGN} 1.25 M`],
    [830_000, `${SIGN} 830 K`],
    [-830_000, `${SIGN} -830 K`],
    [2_500_000_000, `${SIGN} 2.5 B`],
    [0, `${SIGN} 0`],
    [999, `${SIGN} 999`],
    [1_000, `${SIGN} 1 K`],
  ])("writes %s riyals as %s", (value, text) => {
    expect(plain(moneyCompact(value, "SAR", "en"))).toBe(text);
  });

  it.each([
    [999.99, `${SIGN} 999.99`],
    [999.999, `${SIGN} 1 K`],
    [994_999, `${SIGN} 995 K`],
    [999_994, `${SIGN} 999.99 K`],
    [999_995, `${SIGN} 1 M`],
    [999_999, `${SIGN} 1 M`],
    [-999_999, `${SIGN} -1 M`],
    [999_999_999, `${SIGN} 1 B`],
  ])("moves %s to the next magnitude only when it rounds there", (value, text) => {
    expect(plain(moneyCompact(value, "SAR", "en"))).toBe(text);
  });

  it.each([
    [2_000_000, `2 مليون ${SIGN}`],
    [830_000, `830 ألف ${SIGN}`],
    [-830_000, `-830 ألف ${SIGN}`],
    [1_200_000_000, `1.2 مليار ${SIGN}`],
    [0, `0 ${SIGN}`],
  ])("writes %s in Arabic with the word after the number and the sign last", (value, text) => {
    const out = moneyCompact(value, "SAR", "ar");
    expect(plain(out)).toBe(text);
    // One right-to-left run: what is written last stands at the far left.
    expect(out.startsWith("\u2067")).toBe(true);
    expect(out.endsWith("\u2069")).toBe(true);
  });

  it("keeps an English amount one left-to-right run", () => {
    expect(moneyCompact(2_000_000, "SAR", "en")).toBe(`\u2066${SIGN}\u00a02\u00a0M\u2069`);
  });

  it("writes the code, a space apart, when no font draws the sign", () => {
    sar.sign = "SAR";
    expect(plain(moneyCompact(1_200_000, "SAR", "en"))).toBe("SAR 1.2 M");
    expect(plain(moneyExact(-5, "SAR", "en"))).toBe("SAR -5");
    expect(plain(moneyCompact(1_200_000, "SAR", "ar"))).toBe("1.2 مليون SAR");
  });

  it("leaves other currencies their own position", () => {
    expect(moneyCompact(1_200_000, "USD", "en")).toBe("$1.2M");
    expect(moneyCompact(-830_000, "USD", "en")).toBe("-$830K");
    expect(moneyCompact(6_600_000, "EUR", "en")).toBe("€6.6M");
    expect(plain(moneyCompact(6_600_000, "EUR", "de"))).toBe("6,6M €");
    expect(moneyCompact(1_500, "JPY", "en")).toBe("¥1.5K");
  });

  it("holds a dollar sign to its letters in Arabic", () => {
    expect(moneyCompact(590_000, "USD", "ar")).toContain("\u2066US$\u2069");
    expect(plain(moneyCompact(590_000, "USD", "ar"))).toBe("590 ألف US$");
  });

  it("falls back to the code for a currency nobody knows", () => {
    expect(plain(moneyCompact(1_200, "not-a-code", "en"))).toBe("1.2K not-a-code");
    expect(plain(moneyCompact(1_200, "not-a-code", "ar"))).toBe("1.2 ألف not-a-code");
  });
});

describe("moneyExact", () => {
  it("groups the digits and shows cents only when there are some", () => {
    expect(plain(moneyExact(2_000_000, "SAR", "en"))).toBe(`${SIGN} 2,000,000`);
    expect(plain(moneyExact(1_234.5, "SAR", "en"))).toBe(`${SIGN} 1,234.50`);
    expect(plain(moneyExact(-1_234.5, "SAR", "en"))).toBe(`${SIGN} -1,234.50`);
    expect(plain(moneyExact(2_000_000, "SAR", "ar"))).toBe(`2,000,000 ${SIGN}`);
    expect(moneyExact(1_234.5, "USD", "en")).toBe("$1,234.50");
  });

  it("knows how many decimals a currency has", () => {
    expect(moneyExact(1_234.5, "JPY", "en")).toBe("¥1,235");
    expect(plain(moneyExact(1.2345, "KWD", "en"))).toBe("KWD 1.235");
  });

  it("gives an amount that rounds to zero no sign", () => {
    expect(plain(moneyExact(-0.001, "SAR", "en"))).toBe(`${SIGN} 0`);
    expect(moneyExact(-0.001, "USD", "en")).toBe("$0");
  });
});

describe("moneySpoken and moneyMachine", () => {
  it("says the full amount with the currency's name", () => {
    expect(moneySpoken(1_200_000, "SAR", "en")).toBe("1,200,000 Saudi riyals");
    expect(moneySpoken(-1_234.5, "USD", "en")).toBe("-1,234.50 US dollars");
    expect(moneySpoken(1_200_000, "SAR", "ar")).toContain("ريال سعودي");
    expect(moneySpoken(5, "not-a-code", "en")).toBe("5 not-a-code");
  });

  it("writes a plain code and number for other programs", () => {
    expect(moneyMachine(1_200_000, "SAR")).toBe("SAR 1200000");
    expect(moneyMachine(-0.5, "USD")).toBe("USD -0.5");
  });
});

describe("moneyPair", () => {
  it("shares the larger figure's magnitude and one currency", () => {
    expect(moneyPair(773_000, 1_400_000, "SAR", "en")).toEqual({
      before: `${SIGN}\u00a0`,
      actual: "0.77",
      planned: "1.4",
      after: "\u00a0M",
      rtl: false,
    });
    expect(moneyPair(3_000_000, -400_000, "USD", "en")).toMatchObject({
      before: "$",
      actual: "3",
      planned: "-0.4",
      after: "M",
    });
  });

  it("puts word and sign last in Arabic, and a dash for what nobody recorded", () => {
    expect(moneyPair(null, 1_400_000, "SAR", "ar")).toEqual({
      before: "",
      actual: "—",
      planned: "1.4",
      after: `\u00a0مليون\u00a0${SIGN}`,
      rtl: true,
    });
  });
});

describe("moneyScale", () => {
  it("ignores the sign", () => {
    expect([999, -1_000, 1e6, -1e9].map(moneyScale)).toEqual([1, 1e3, 1e6, 1e9]);
  });
});
