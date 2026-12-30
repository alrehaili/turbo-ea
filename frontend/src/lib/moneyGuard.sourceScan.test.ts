/**
 * Money becomes text in `lib/money.ts` alone (UX-01). A screen that formats an
 * amount by itself drifts from the approved format, as eight helpers once did.
 */
import fs from "node:fs";
import { expect, it } from "vitest";
import { describeSourceScan } from "@/test/sourceScan";
import { SRC, rel, walkSources } from "@/test/sourceScanners";

const OWN_FORMAT: [string, RegExp][] = [
  ["Intl currency style", /style:\s*["']currency["']/],
  ["compact number notation", /notation:\s*["']compact["']/],
  ["hand-made thousands or millions", /toFixed\(\d\)\}\s?[kKMB]\b|["'`]\s?[kKMB]\$\{currency/],
];

const ALLOWED: Record<string, string> = {
  "src/lib/money.ts": "the shared formatter",
  "src/hooks/useCurrency.ts": "reads the currency's symbol, formats no amount",
  "src/features/admin/SettingsAdmin.tsx": "shows each currency's symbol in the currency picker",
};

describeSourceScan("money formatting", () => {
  it("happens in lib/money.ts only", () => {
    const files = walkSources(SRC);
    expect(files.length).toBeGreaterThan(500);
    const offenders = files.flatMap((file) => {
      if (rel(file) in ALLOWED) return [];
      const text = fs.readFileSync(file, "utf8");
      return OWN_FORMAT.filter(([, rule]) => rule.test(text)).map(([what]) => `${rel(file)}: ${what}`);
    });
    expect(offenders).toEqual([]);
  });
});
