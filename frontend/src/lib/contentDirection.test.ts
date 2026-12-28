import { describe, expect, it } from "vitest";

import { CONTENT_LINE, contentDir, contentSlot } from "./contentDirection";

describe("contentDir", () => {
  it("lets the text decide, and an empty box follow the page", () => {
    expect(contentDir("نظام")).toBe("auto");
    expect(contentDir("CRM")).toBe("auto");
    for (const empty of ["", null, undefined]) expect(contentDir(empty)).toBeUndefined();
  });

  it("gives a field its direction, and a line the edge of its column", () => {
    expect(contentSlot("نظام CRM")).toEqual({ htmlInput: { dir: "auto" } });
    expect(contentSlot("")).toEqual({ htmlInput: { dir: undefined } });
    expect(CONTENT_LINE).toEqual({ textAlign: "match-parent" });
  });
});
