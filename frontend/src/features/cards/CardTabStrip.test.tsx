import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CardTabStrip from "./CardTabStrip";

const ITEMS = [
  { value: "card", text: "Overview" },
  { value: "comments", text: "Comments (3)" },
  { value: "ext:x:y", text: "Extension" },
];

/** jsdom lays nothing out: every tab is 100px wide in a row of `row` px. */
function layout(row: number) {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(row);
}

afterEach(() => vi.restoreAllMocks());

function setup() {
  const onSelect = vi.fn();
  render(<CardTabStrip items={ITEMS} value="card" onSelect={onSelect} idPrefix="p" />);
  return { onSelect, user: userEvent.setup() };
}

describe("CardTabStrip", () => {
  it("ties the selected tab to its panel", () => {
    layout(1000);
    setup();
    const tab = screen.getByRole("tab", { name: "Overview" });
    expect(tab).toHaveAttribute("id", "p-tab-card");
    expect(tab).toHaveAttribute("aria-controls", "p-panel");
    expect(screen.getByRole("tab", { name: "Extension" })).not.toHaveAttribute("aria-controls");
  });

  it("offers no menu while every tab fits", () => {
    layout(300);
    setup();
    expect(screen.queryByRole("button", { name: /All tabs/ })).not.toBeInTheDocument();
  });

  it("lists every tab with its count once they do not fit, and selects from it", async () => {
    layout(250);
    const { onSelect, user } = setup();
    await user.click(screen.getByRole("button", { name: /All tabs/ }));
    expect((await screen.findAllByRole("menuitem")).map((m) => m.textContent)).toEqual([
      "Overview",
      "Comments (3)",
      "Extension",
    ]);
    expect(screen.getByRole("menuitem", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("comments");
  });
});
