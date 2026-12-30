/**
 * [FORK] The grouped top bar: seven entries, the pages that used to be
 * top-level living in the group they belong to, and the dropdown filter.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { describeSourceScan } from "@/test/sourceScan";
import {
  GOVORG_PATH_TYPES,
  NAV_ANCHORS,
  NAV_ANCHOR_ALIASES,
  NAV_ITEM_DEFS,
  inactivePaths,
  menuRowsFor,
  resolveNavPlacement,
  withGroupHeadings,
} from "./navItems";
import { aboutKey, aboutKeyForPath, REPORT_GROUPS } from "./reportCatalog";
import ar from "@/i18n/locales/ar/nav.json";
import en from "@/i18n/locales/en/nav.json";

const childPaths = (key: string) =>
  NAV_ITEM_DEFS.find((d) => d.labelKey === key)?.children?.map((c) => c.path) ?? [];

describe("NAV_ITEM_DEFS — the grouped bar", () => {
  it("is seven top-level entries", () => {
    expect(NAV_ITEM_DEFS.map((d) => d.labelKey)).toEqual([
      "dashboard",
      "inventory",
      "architecture",
      "reports",
      "governance",
      "ppm",
      "todos",
    ]);
  });

  it("lists every page exactly once across the whole menu", () => {
    const all = NAV_ITEM_DEFS.flatMap((d) => [
      ...(d.path ? [d.path] : []),
      ...(d.children ?? []).flatMap((c) => [c.path, ...(c.secondary ? [c.secondary.path] : [])]),
    ]);
    expect(all.filter((p, i) => all.indexOf(p) !== i)).toEqual([]);
  });

  it("puts the modelling workspaces under Architecture and the programmes under Governance", () => {
    expect(childPaths("architecture")).toEqual(
      expect.arrayContaining(["/view-library", "/diagrams", "/data-models", "/bpm", "/reference-models"]),
    );
    expect(childPaths("governance")).toEqual(
      expect.arrayContaining(["/ea-delivery/adm", "/grc", "/nora-program"]),
    );
    // ADM is a governance workspace, not a report.
    expect(childPaths("reports")).not.toContain("/ea-delivery/adm");
  });

  it("folds each layer's summary into the layer's row", () => {
    const arch = NAV_ITEM_DEFS.find((d) => d.labelKey === "architecture")!.children!;
    const layers = arch.filter((c) => c.secondary);
    expect(layers.map((c) => [c.path, c.secondary!.path])).toEqual([
      ["/layers/strategy", "/layers/strategy-summary"],
      ["/layers/business", "/layers/business-summary"],
      ["/layers/beneficiary", "/layers/beneficiary-summary"],
      ["/layers/application", "/layers/application-summary"],
      ["/layers/data", "/layers/data-summary"],
      ["/layers/technology", "/layers/technology-summary"],
      ["/layers/security", "/layers/security-summary"],
      ["/layers/ai", "/layers/ai-summary"],
    ]);
    // The security layer page needs risks.view; its summary does not.
    const security = layers.find((c) => c.path === "/layers/security")!;
    expect(security.permission).toBe("risks.view");
    expect(security.secondary!.permission).toBe("inventory.view");
  });

  it("pins the report catalogue and Saved Reports, the latter kept last in the data so extension reports land before it", () => {
    const reports = NAV_ITEM_DEFS.find((d) => d.labelKey === "reports")!.children!;
    expect(reports.filter((c) => c.pinned).map((c) => c.path)).toEqual([
      "/reports/catalog",
      "/reports/saved",
    ]);
    expect(reports[reports.length - 1].path).toBe("/reports/saved");
  });

  it("gives every report its own icon", () => {
    const icons = NAV_ITEM_DEFS.find((d) => d.labelKey === "reports")!.children!.map(
      (c) => c.icon,
    );
    expect(icons.filter((icon, i) => icons.indexOf(icon) !== i)).toEqual([]);
  });
});

describe("menuRowsFor", () => {
  const rows = [
    { label: "Application Portfolio", dividerLabel: "landscape" },
    { label: "Data Flow", dividerLabel: "data" },
    { label: "Data Completeness" },
    { label: "Business Layer", secondary: { label: "Business Summary" } },
    { label: "Saved Reports", pinned: true },
  ];

  it("lists pinned rows first and keeps the sections when there is no query", () => {
    expect(menuRowsFor(rows, "  ").map((r) => r.label)).toEqual([
      "Saved Reports",
      "Application Portfolio",
      "Data Flow",
      "Data Completeness",
      "Business Layer",
    ]);
    expect(menuRowsFor(rows, "")[1].dividerLabel).toBe("landscape");
  });

  it("keeps only matches, ranked, without section headings", () => {
    const hits = menuRowsFor(rows, "data");
    // Both start with the word, so the name decides.
    expect(hits.map((r) => r.label)).toEqual(["Data Completeness", "Data Flow"]);
    expect(hits.every((r) => r.dividerLabel === undefined)).toBe(true);
    // A word-start match outranks a plain substring match.
    expect(menuRowsFor(rows, "port").map((r) => r.label)).toEqual([
      "Application Portfolio",
      "Saved Reports",
    ]);
  });

  it("matches a row on its secondary action's label", () => {
    expect(menuRowsFor(rows, "summary").map((r) => r.label)).toEqual(["Business Layer"]);
  });

  it("finds an entry by what it answers, after every match on a name", () => {
    const described = [
      { label: "Data Flow", aboutText: "Which data moves between applications" },
      { label: "Lineage", aboutText: "Which table a flow ends in" },
    ];
    expect(menuRowsFor(described, "flow").map((r) => r.label)).toEqual(["Data Flow", "Lineage"]);
    expect(menuRowsFor(described, "table").map((r) => r.label)).toEqual(["Lineage"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(menuRowsFor(rows, "zzz")).toEqual([]);
  });
});

describe("retired anchors", () => {
  const BAR = ["dashboard", "inventory", "architecture", "reports", "governance", "ppm", "todos"];

  it("still accepts every anchor an extension could have named before", () => {
    for (const old of ["viewLibrary", "layers", "referenceModels", "bpm", "diagrams", "grc", "noraProgram"]) {
      expect(NAV_ANCHORS).toContain(old);
    }
  });

  it("places an entry next to the group that now holds the named page", () => {
    expect(resolveNavPlacement(BAR, "after:bpm")).toBe(BAR.indexOf("architecture") + 1);
    expect(resolveNavPlacement(BAR, "before:grc")).toBe(BAR.indexOf("governance"));
    for (const [, group] of Object.entries(NAV_ANCHOR_ALIASES)) {
      expect(BAR).toContain(group);
    }
  });

  it("prefers the key itself when the bar still carries it", () => {
    const legacy = ["dashboard", "bpm", "architecture"];
    expect(resolveNavPlacement(legacy, "before:bpm")).toBe(1);
  });
});

describe("the report catalogue", () => {
  it("names, describes and heads every report in both languages", () => {
    const keys = REPORT_GROUPS.flatMap((g) => [
      g.labelKey,
      ...g.reports.flatMap((r) => [r.labelKey, aboutKey(r), `reports.purpose.${r.purpose}`]),
    ]);
    for (const words of [en, ar] as Record<string, string>[]) {
      expect(keys.filter((k) => !words[k])).toEqual([]);
    }
  });

  it("gives no two reports the same description", () => {
    const texts = REPORT_GROUPS.flatMap((g) => g.reports).map((r) => (en as Record<string, string>)[aboutKey(r)]);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("knows a report by its path, and nothing else", () => {
    expect(aboutKeyForPath("/reports/tech-stack")).toBe("reports.about.techStack");
    expect(aboutKeyForPath("/ppm")).toBeUndefined();
  });

  it("keeps a section's heading when its first entry is hidden", () => {
    const rows = [
      { path: "b", group: "one" },
      { path: "c", group: "one" },
      { path: "x", dividerLabel: "own" },
    ];
    expect(withGroupHeadings(rows).map((r) => r.dividerLabel)).toEqual(["one", undefined, "own"]);
  });
});

describe("inactivePaths — pages about inactive building blocks", () => {
  const types = (...keys: string[]) => keys.map((key) => ({ key }));

  it("lists a page once everything it is about is inactive", () => {
    const paths = inactivePaths("govorg", types("Application", "Mission"));
    expect(paths).toContain("/reports/ai-readiness");
    expect(paths).toContain("/layers/ai");
    // One of its building blocks is active.
    expect(paths).not.toContain("/reports/strategic-house");
    expect(paths).not.toContain("/reports/resilience");
  });

  it("lists nothing before the metamodel is loaded, or on another metamodel", () => {
    expect(inactivePaths("govorg", [])).toEqual([]);
    expect(inactivePaths("nora", types("Application"))).toEqual([]);
  });
});

describeSourceScan("GOVORG_PATH_TYPES against the shipped definition", () => {
  it("names real building blocks and real pages", () => {
    const root = path.resolve(__dirname, "../../../backend/app/metamodel/govorg/blocks");
    const keys = new Set(
      fs
        .readdirSync(root)
        .flatMap((file) => [...fs.readFileSync(path.join(root, file), "utf8").matchAll(/^ {2}"key": "([A-Za-z]+)"/gm)])
        .map((m) => m[1]),
    );
    expect(keys.size).toBeGreaterThanOrEqual(55);
    expect(Object.values(GOVORG_PATH_TYPES).flat().filter((k) => !keys.has(k))).toEqual([]);
    const app = fs.readFileSync(path.resolve(__dirname, "../App.tsx"), "utf8");
    const missing = Object.keys(GOVORG_PATH_TYPES).filter(
      (p) => !app.includes(`path="${p}"`) && !p.startsWith("/layers/"),
    );
    expect(missing).toEqual([]);
  });
});
