import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";
import MetricCard from "./MetricCard";

const nameOf = (props: Partial<ComponentProps<typeof MetricCard>>) => {
  const { unmount } = render(
    <MetricCard {...({ label: "Total cost", ...props } as ComponentProps<typeof MetricCard>)} />,
  );
  const name = screen.getByRole("group").getAttribute("aria-label");
  unmount();
  return name;
};

describe("MetricCard's name for a screen reader", () => {
  it("is the label and a plain figure, zero included", () => {
    expect(nameOf({ value: 12 })).toBe("Total cost: 12");
    expect(nameOf({ value: 0 })).toBe("Total cost: 0");
    expect(nameOf({ value: "62%" })).toBe("Total cost: 62%");
  });

  it("uses the text given for a figure that is an element", () => {
    expect(nameOf({ value: <b>1.2 M</b>, valueText: "1,200,000 Saudi riyals" })).toBe(
      "Total cost: 1,200,000 Saudi riyals",
    );
  });

  it("never reads [object Object] for an element that came without a text", () => {
    expect(nameOf({ value: <b>1.2 M</b>, valueText: undefined })).toBe("Total cost");
  });

  it.each([[null], [undefined], [""], ["—"], [" - "]])("says that %j is not available", (value) => {
    expect(nameOf({ value })).toBe("Total cost: Not available");
  });

  it("shows a dash for a figure that is not there, and lets a caller name the tile", () => {
    render(<MetricCard label="Total cost" value={null} ariaLabel="Costs of 2026" />);
    expect(screen.getByRole("group", { name: "Costs of 2026" })).toHaveTextContent("Total cost—");
  });
});
