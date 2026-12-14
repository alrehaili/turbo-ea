import { describe, expect, it } from "vitest";
import i18next from "i18next";
import enDiagrams from "@/i18n/locales/en/diagrams.json";
import arDiagrams from "@/i18n/locales/ar/diagrams.json";

// Every count the catalog explorer shows has an Arabic form for every count.
// Arabic picks among zero / one / two / few / many / other; a missing form
// falls back to English, which put "tables in schema" on the Arabic page.
const pluralKeys = Object.keys(enDiagrams.dataModels.catalog)
  .filter((k) => k.endsWith("_other"))
  .map((k) => `dataModels.catalog.${k.slice(0, -"_other".length)}`);

async function translators() {
  const make = async (lng: string) => {
    const inst = i18next.createInstance();
    await inst.init({
      lng,
      fallbackLng: "en",
      ns: ["diagrams"],
      defaultNS: "diagrams",
      resources: { en: { diagrams: enDiagrams }, ar: { diagrams: arDiagrams } },
      interpolation: { escapeValue: false },
    });
    return inst.t.bind(inst);
  };
  return { ar: await make("ar"), en: await make("en") };
}

describe("catalog explorer Arabic plurals", () => {
  it("finds the explorer's count strings", () => {
    expect(pluralKeys).toContain("dataModels.catalog.tablesInSchema");
    expect(pluralKeys.length).toBeGreaterThanOrEqual(6);
  });

  // 0 → zero, 1 → one, 2 → two, 3 → few, 11 and 50 → many, 100 → other.
  it.each([0, 1, 2, 3, 11, 50, 100])("never falls back to English for %i", async (count) => {
    const { ar, en } = await translators();
    for (const key of pluralKeys) {
      const vars = { count, of: 7, shown: 3, total: 9 };
      expect(ar(key, vars), `${key} (${count})`).not.toBe(en(key, vars));
    }
  });

  it("says fifty tables in Arabic", async () => {
    const { ar } = await translators();
    const text = ar("dataModels.catalog.tablesInSchema", { count: 50 });
    expect(text).toContain("50");
    expect(text).not.toMatch(/tables in schema/);
  });
});
