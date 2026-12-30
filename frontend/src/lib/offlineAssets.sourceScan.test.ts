/**
 * The app draws its text and icons without the internet (INF-01): `index.html`
 * and the font styles name no other host, and every font file they name is in
 * the repository. The same-origin faces are also what lets html-to-image embed
 * them in saved-report thumbnails and exports.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { describeSourceScan } from "@/test/sourceScan";
import { SRC } from "@/test/sourceScanners";
import { typography } from "@/theme/tokens";

const html = readFileSync(resolve(SRC, "../index.html"), "utf8");
const fonts = readFileSync(resolve(SRC, "fonts.css"), "utf8");
const main = readFileSync(resolve(SRC, "main.tsx"), "utf8");

describeSourceScan("offline assets", () => {
  it("loads no link, script or font from another host", () => {
    const urls = [...html.matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(1);
    expect(urls.filter((u) => /^(?:https?:)?\/\//.test(u))).toEqual([]);
    expect(fonts).not.toMatch(/https?:\/\//);
  });

  it("ships every font file its styles name", () => {
    const files = [...fonts.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
    expect(files).toHaveLength(3);
    for (const file of files) expect(existsSync(resolve(SRC, file)), file).toBe(true);
  });

  it("defines each family the theme and the icons use", () => {
    expect(fonts).toContain('font-family: "Saudi Riyal"');
    expect(fonts).toContain('font-family: "Material Symbols Outlined"');
    expect(main).toContain("@fontsource-variable/inter");
    expect(main).toMatch(/@fontsource[^"]*\/cairo/);
    expect(typography.fontFamily).toBe("'Saudi Riyal', 'Inter Variable', 'Cairo', sans-serif");
  });
});
