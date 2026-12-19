import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import TechRadarPolar from "./TechRadarPolar";

const theme = createTheme();

function setup() {
  const onBlipClick = vi.fn();
  const { container } = render(
    <ThemeProvider theme={theme}>
      <TechRadarPolar
        matrix={{ Integration: { preferred: [{ id: "b1", name: "Kafka", open_exceptions: 1 }] } }}
        categories={["Integration", "Technology", "Security"]}
        statuses={["preferred", "allowed", "prohibited"]}
        statusColor={{ preferred: "green" }}
        catLabel={(c) => c}
        statusLabel={(s) => s}
        onBlipClick={onBlipClick}
      />
    </ThemeProvider>,
  );
  return { svg: container.querySelector("svg")!, onBlipClick };
}

describe("TechRadarPolar", () => {
  it("draws rings and sector lines in real theme colours, never an unset CSS variable", () => {
    const { svg } = setup();
    const strokes = [...svg.querySelectorAll("circle, line")]
      .map((el) => el.getAttribute("stroke"))
      .filter((s) => s && s !== "white" && !s.startsWith("#fff"));
    // 3 rings + the hole + 3 sector lines, all in the theme's divider colour.
    expect(strokes.filter((s) => s === theme.palette.divider)).toHaveLength(7);
    expect(svg.innerHTML).not.toContain("var(--mui");
    // An open exception rings its blip in the theme's warning colour.
    expect(strokes).toContain(theme.palette.warning.main);
  });

  it("pads the view box so outer category labels are not clipped", () => {
    const { svg } = setup();
    const [x, y, w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    const labels = [...svg.querySelectorAll("text")].filter((t) => t.getAttribute("font-weight") === "600");
    expect(labels.map((t) => t.textContent)).toEqual(["Integration", "Technology", "Security"]);
    for (const t of labels) {
      const lx = Number(t.getAttribute("x"));
      const anchor = t.getAttribute("text-anchor");
      // Room for a 12px-bold label of ~130px on the side it extends to.
      if (anchor === "start") expect(x + w - lx).toBeGreaterThanOrEqual(130);
      if (anchor === "end") expect(lx - x).toBeGreaterThanOrEqual(130);
      expect(Number(t.getAttribute("y"))).toBeGreaterThan(y);
      expect(Number(t.getAttribute("y"))).toBeLessThan(y + h);
    }
  });

  it("lays itself out left to right so label anchors hold on an Arabic page", () => {
    const { svg } = setup();
    expect(svg.getAttribute("direction")).toBe("ltr");
  });

  it("opens a standard from its blip", () => {
    const { svg, onBlipClick } = setup();
    svg.querySelector("g")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onBlipClick).toHaveBeenCalledWith({ id: "b1", name: "Kafka", open_exceptions: 1 });
  });
});
