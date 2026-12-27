/**
 * Arabic has six plural forms. A form that is missing falls back to English,
 * so a count of 0, 2 or 3 to 99 would show an English sentence.
 */
import { describe, expect, it } from "vitest";

const files = import.meta.glob<Record<string, unknown>>("./locales/ar/*.json", { eager: true, import: "default" });

describe("Arabic counted texts", () => {
  it("have every plural form", () => {
    const missing = Object.entries(files).flatMap(([file, texts]) =>
      Object.keys(texts)
        .filter((key) => key.endsWith("_other") && key.replace(/_other$/, "_one") in texts)
        .flatMap((key) => ["zero", "two", "few", "many"].map((form) => key.replace(/other$/, form)))
        .filter((key) => !(key in texts))
        .map((key) => `${file}: ${key}`),
    );
    expect(Object.keys(files).length).toBeGreaterThan(10);
    expect(missing).toEqual([]);
  });
});
