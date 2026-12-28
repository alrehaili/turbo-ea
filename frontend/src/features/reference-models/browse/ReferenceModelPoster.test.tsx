import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("./ReferenceModelCapabilityMap", () => ({ default: () => <div>map</div> }));

import type { ReferenceModel } from "@/types";
import ReferenceModelPoster from "./ReferenceModelPoster";

function poster(narrative: unknown) {
  const model = { id: "m1", domain: "business", narrative } as unknown as ReferenceModel;
  render(<ReferenceModelPoster model={model} items={[]} selectedId={null} onSelect={() => {}} />);
}

describe("ReferenceModelPoster", () => {
  it("shows each text once, in its own direction, around the map", () => {
    poster({
      panels: [
        { id: "g", title: "Principles", kind: "list", text: "", items: ["مبدأ One", "Two"], placement: "grid" },
        { id: "h", title: "الرسالة", kind: "text", text: "Mission نص", items: [], placement: "header" },
      ],
    });
    expect(screen.getByText("الرسالة")).toHaveAttribute("dir", "auto");
    expect(screen.getByText("Mission نص")).toHaveAttribute("dir", "auto");
    expect(screen.getByText("Mission نص")).toHaveStyle({ whiteSpace: "pre-wrap" });
    // The bullet stays on the side of the list; only the text turns.
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["مبدأ One", "Two"]);
    for (const li of items) expect(li).not.toHaveAttribute("dir");
    expect(screen.getByText("مبدأ One").tagName).toBe("BDI");
    // A header panel is above the map, any other below it.
    const text = document.body.textContent ?? "";
    expect(text.indexOf("الرسالة")).toBeLessThan(text.indexOf("map"));
    expect(text.indexOf("map")).toBeLessThan(text.indexOf("Principles"));
  });

  it("is only the map without a narrative", () => {
    poster(null);
    expect(document.body.textContent).toBe("map");
  });
});
