import { describe, expect, it } from "vitest";

import { contentDir } from "./contentDirection";

describe("contentDir", () => {
  it("lets the text decide, and an empty box follow the page", () => {
    expect(contentDir("نظام")).toBe("auto");
    expect(contentDir("CRM")).toBe("auto");
    for (const empty of ["", null, undefined]) expect(contentDir(empty)).toBeUndefined();
  });
});
