import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RelationPhrase from "./RelationPhrase";

const textOf = (ui: React.ReactElement) => render(ui).container.textContent;

describe("RelationPhrase", () => {
  // The text itself, not the layout: a margin does not survive copying or
  // a screen reader (UX-06).
  it.each([
    ["supports", "Business Capability", "supports Business Capability"],
    ["is affected by", "Initiative", "is affected by Initiative"],
    ["CRUD", "Data Object", "CRUD Data Object"],
    ["يدعم", "قدرة أعمال", "يدعم قدرة أعمال"],
    ["يدعم", "Business Capability", "يدعم Business Capability"],
  ])("keeps %s and %s apart with one space", (verb, typeName, phrase) => {
    expect(textOf(<RelationPhrase verb={verb} typeName={typeName} />)).toBe(phrase);
    expect(textOf(<RelationPhrase verb={verb} typeName={typeName} muted="verb" />)).toBe(phrase);
  });

  it("adds no space after a verb that stands alone", () => {
    expect(textOf(<RelationPhrase verb="supports" />)).toBe("supports");
  });

  it("is isolated from its neighbours in the page's own direction", () => {
    const { container } = render(<RelationPhrase verb="يدعم" typeName="Objective" />);
    expect(container.firstElementChild).toHaveStyle({ unicodeBidi: "isolate" });
    expect(container.querySelector("[dir]")).toBeNull();
  });
});
