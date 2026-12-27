/** Gap Summary and Project-to-Gap Traceability show the one gap report, and only what it says. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("./ReportShell", () => import("@/test/govorgReports").then((m) => m.reportShellModule()));
vi.mock("./MetricCard", () => import("@/test/govorgReports").then((m) => m.metricCardModule()));

import { setSemanticProfile } from "@/lib/semantics";
import { mockApi } from "@/test/apiMock";
import { frame, withGovorgMetamodel } from "@/test/govorgReports";
import { hookState } from "@/test/hooks";
import { renderWithProviders } from "@/test/render";
import GapSummaryReport from "./GapSummaryReport";
import InitiativeGapTraceability from "./InitiativeGapTraceability";

const NAME = "Case Management System for all the regional offices";
const work = (id: string, kind: string, extra = {}) => ({
  id,
  name: `Project ${id}`,
  type: "Project",
  transition_role: null,
  kind,
  status: null,
  priority: null,
  ...extra,
});
const change = (id: string, name: string, extra = {}) => ({
  id,
  name,
  type: "Application",
  architecture_state: "current",
  change_type: null,
  priority: null,
  delivery: "planned",
  replaces: null,
  initiatives: [],
  ...extra,
});
const report = {
  buckets: {
    create: [change("c1", "New portal", { initiatives: [work("a", "create", { status: "active" })] })],
    replace: [],
    modify: [],
    retire: [
      change("c2", NAME, {
        delivery: "delivered",
        initiatives: [work("a", "retire", { status: "active" }), work("b", "modify")],
      }),
    ],
    not_recorded: [change("c3", "Interim store", { delivery: "not_stated" })],
  },
  untraceable: [change("c3", "Interim store")],
  summary: { total_changes: 3, untraceable: 1, delivered: 1 },
};

const metrics = () => screen.getAllByTestId("metric").map((m) => m.textContent);
const table = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  setSemanticProfile("govorg");
  withGovorgMetamodel();
  mockApi.on("get", "/reports/gap-analysis", report);
});
afterEach(() => setSemanticProfile(""));

describe("Gap Summary", () => {
  it("lists every change, and claims no priority nobody recorded", async () => {
    renderWithProviders(<GapSummaryReport />);
    await screen.findByRole("table");
    const rows = table();
    expect(rows.map((r) => [r[0], r[2], r[4]])).toEqual([
      ["New portal", "New", "Not recorded"],
      [NAME, "Retirement", "Not recorded"],
      ["Interim store", "Change not recorded", "Not recorded"],
    ]);
    expect(metrics().map((m) => m!.trim())).toEqual([
      "Total changes: 3",
      "New: 1",
      "Replacement: 0",
      "Modification: 0",
      "Retirement: 1",
      "Change not recorded: 1",
      "Delivered: 1",
      expect.stringMatching(/^Without .+: 1$/),
    ]);
    expect(screen.getByRole("link", { name: NAME })).toHaveAttribute("href", "/cards/c2");
    expect(frame.build!().sheets[0].rows).toHaveLength(3);
  });
});

describe("Project-to-Gap Traceability", () => {
  it("shows the status of the project apart from what it changes, with every name in full", async () => {
    renderWithProviders(<InitiativeGapTraceability />);
    await screen.findByRole("table");
    const [first, second] = table();
    expect(first).toEqual(["Project a", "Active", "Not recorded", "2", `New: New portalRetirement: ${NAME}`]);
    // Its own link modifies the card, although another project retires it.
    expect(second).toEqual(["Project b", "Not recorded", "Not recorded", "1", `Modification: ${NAME}`]);
    expect(screen.getAllByRole("link", { name: NAME })[0]).toHaveAttribute("href", "/cards/c2");
  });
});
