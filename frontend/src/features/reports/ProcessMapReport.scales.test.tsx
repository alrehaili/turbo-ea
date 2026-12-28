/** The Process Map rates a process by the scale its own metamodel gives the field (D3, D9). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/components/CardDetailSidePanel", () => ({ default: () => null }));

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { withGovorgMetamodel } from "@/test/govorgReports";
import { hookState } from "@/test/hooks";
import { renderWithProviders } from "@/test/render";
import ProcessMapReport from "./ProcessMapReport";

const proc = (id: string, attributes: Record<string, unknown>) => ({
  id,
  name: `Process ${id}`,
  subtype: "category",
  parent_id: null,
  attributes,
  lifecycle: {},
  app_count: 0,
  total_cost: 0,
  apps: [],
  data_objects: [],
  org_ids: [],
  ctx_ids: [],
});
const LEVELS = ["0", "1", "2", "3", "4", "notAssessed"];
const items = [
  ...LEVELS.map((level, i) => proc(level, { automationLevel: level, processMaturity: i ? String(i) : "notAssessed" })),
  proc("none", {}),
];

const chart = () => document.querySelector(".report-chart-area") as HTMLElement;
const cell = (id: string) => within(chart()).getByText(`Process ${id}`).parentElement!.parentElement!.textContent!;

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  setSemanticProfile("govorg");
  withGovorgMetamodel();
  mockApi.on("get", "/reports/bpm/process-map", { items, organizations: [], business_contexts: [] });
});
afterEach(() => setSemanticProfile(""));

const pick = async (name: string) => {
  fireEvent.mouseDown(screen.getByLabelText("Heatmap Metric"));
  const options = await screen.findAllByRole("option");
  const names = options.map((o) => o.textContent);
  fireEvent.click(options.find((o) => o.textContent!.includes(name))!);
  return names;
};

describe("ProcessMapReport on the GovOrg metamodel", () => {
  it("shows every recorded maturity level, and tells not assessed from not recorded", async () => {
    renderWithProviders(<ProcessMapReport />);
    await within(await screen.findByText("Process 0").then(chart)).findByText("Process 1");
    for (const [i, id] of LEVELS.entries()) {
      expect(cell(id), id).toMatch(i ? new RegExp(`${i}`) : /not assessed/i);
      expect(cell(id), id).not.toContain("\u2014");
    }
    expect(cell("none")).toContain("\u2014");
  });

  it("gives a level the same shade whatever the other processes have", async () => {
    const fill = async (shown: typeof items) => {
      mockApi.on("get", "/reports/bpm/process-map", { items: shown, organizations: [], business_contexts: [] });
      const view = renderWithProviders(<ProcessMapReport />);
      const name = await screen.findByText("Process 3");
      const box = name.closest("[class*=MuiPaper], [class*=MuiBox]")!;
      const colour = getComputedStyle(box).backgroundColor;
      view.unmount();
      return colour;
    };
    const alone = await fill([items[3]]);
    expect(alone).not.toBe("");
    expect(await fill(items)).toBe(alone);
  });

  it("shades the legend like the cells", async () => {
    renderWithProviders(<ProcessMapReport />);
    const cellBox = (await screen.findByText("Process 3")).closest("[class*=MuiPaper], [class*=MuiBox]")!;
    const legend = document.querySelector(".report-legend") as HTMLElement;
    const swatch = within(legend).getByText(/^3/).previousElementSibling!;
    expect(getComputedStyle(swatch).backgroundColor).toBe(getComputedStyle(cellBox).backgroundColor);
  });

  it("shows every automation level, zero included, and offers no risk nobody can record", async () => {
    renderWithProviders(<ProcessMapReport />);
    await screen.findByText("Process 0");
    const offered = await pick("Automation");
    expect(offered.some((o) => /risk/i.test(o ?? ""))).toBe(false);
    for (const level of LEVELS) expect(cell(level), level).not.toContain("\u2014");
    expect(cell("none")).toContain("\u2014");
  });
});
