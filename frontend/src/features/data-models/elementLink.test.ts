import { expect, it } from "vitest";
import { elementPath } from "./elementLink";

it("opens the element in the draft, or the revision a link is pinned to", () => {
  expect(elementPath("m", "e")).toBe("/data-models/m?entity=e");
  expect(elementPath("m", "e", 3)).toBe("/data-models/m/revisions/3");
});
