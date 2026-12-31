/**
 * The Capability Map and the Process Map shorten each cost to fit its box. The
 * exact amount has to be one Tab or hover away, without opening the box
 * (UX-01), and a click on the amount still opens the box's details.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { createRef, type ReactElement } from "react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/hooks/useDateFormat", () => import("@/test/hooks").then((m) => m.useDateFormatModule()));
vi.mock("@/hooks/useCurrency", async () => {
  const { moneyCompact, moneyExact } = await import("@/lib/money");
  const value = {
    currency: "SAR",
    symbol: "\u20c1",
    loading: false,
    invalidate: () => {},
    fmt: { format: (v: number) => moneyExact(v, "SAR", "en") },
    fmtShort: (v: number) => moneyCompact(v, "SAR", "en"),
  };
  return { useCurrency: () => value };
});
vi.mock("@/hooks/useSavedReport", () => ({
  useSavedReport: () => ({
    savedReport: null,
    savedReportName: null,
    saveDialogOpen: false,
    setSaveDialogOpen: () => {},
    loadedConfig: null,
    consumeConfig: () => ({ metric: "total_cost" }),
    resetSavedReport: () => {},
    persistConfig: () => {},
    resetAll: () => {},
    reportType: "map",
  }),
}));
vi.mock("@/hooks/useThumbnailCapture", () => ({
  useThumbnailCapture: () => ({ chartRef: createRef(), thumbnail: undefined, captureAndSave: () => {} }),
}));
vi.mock("@/hooks/useTimeline", () => ({
  useTimeline: () => ({
    timelineDate: Date.parse("2026-08-22"),
    setTimelineDate: () => {},
    todayMs: Date.parse("2026-08-22"),
    isTimeTraveling: false,
    persistValue: undefined,
    printParam: null,
    restore: () => {},
    reset: () => {},
  }),
}));
vi.mock("@/components/TimelineSlider", () => ({ default: () => null }));
vi.mock("@/features/reports/SaveReportDialog", () => ({ default: () => null }));
vi.mock("@/components/CardDetailSidePanel", () => ({ default: () => null }));

import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import { makeCardType } from "@/test/fixtures/metamodel";
import { keyboardFocusIsVisible } from "@/test/keyboardFocus";
import CapabilityMapReport from "./CapabilityMapReport";
import ProcessMapReport from "./ProcessMapReport";

const plain = (text: string | null | undefined) =>
  (text ?? "").replace(/[\u2066-\u2069]/g, "").replace(/\u00a0/g, " ");

const COST = 1_250_000;
const app = {
  id: "app-1",
  name: "Billing",
  attributes: { costTotalAnnual: COST, totalAnnualCost: COST },
  lifecycle: {},
  org_ids: [],
  related_by_type: {},
  related_by_rel_type: {},
  tag_ids: [],
};

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  withMetamodel([
    makeCardType({ key: "Application", label: "Application" }),
    makeCardType({ key: "BusinessCapability", label: "Business Capability" }),
    makeCardType({ key: "BusinessProcess", label: "Business Process" }),
  ]);
  mockApi.on("get", "/cards*", { items: [], total: 0 });
  mockApi.on("get", "/reports/capability-heatmap*", {
    items: [
      {
        id: "box",
        name: "Invoicing",
        parent_id: null,
        app_count: 1,
        total_cost: COST,
        risk_count: 0,
        attributes: {},
        apps: [app],
      },
    ],
    fields_schema: [
      { section: "Cost", fields: [{ key: "costTotalAnnual", label: "Annual Cost", type: "cost" }] },
    ],
    filterable_types: {},
    relation_types: [],
    tag_groups: [],
  });
  mockApi.on("get", "/reports/bpm/process-map*", {
    items: [
      {
        id: "box",
        name: "Invoicing",
        subtype: "process",
        parent_id: null,
        attributes: {},
        lifecycle: {},
        app_count: 1,
        total_cost: COST,
        apps: [app],
        data_objects: [],
        org_ids: [],
        ctx_ids: [],
      },
    ],
    organizations: [],
    business_contexts: [],
  });
});

describe.each<[string, ReactElement]>([
  ["Capability Map", <CapabilityMapReport key="capability" />],
  ["Process Map", <ProcessMapReport key="process" />],
])("%s costs", (_name, report) => {
  const mount = async () => {
    const user = userEvent.setup();
    const { container } = render(<MemoryRouter>{report}</MemoryRouter>);
    // The box's own amount: the other one is the legend's maximum.
    const inBox = () => container.querySelector<HTMLElement>(".MuiChip-label [data-money]");
    await waitFor(() => expect(inBox()).not.toBeNull());
    return { user, container, amount: inBox()! };
  };

  it("shows the short amount and gives the exact one to the keyboard and a screen reader", async () => {
    keyboardFocusIsVisible();
    const { amount } = await mount();
    expect(plain(amount.querySelector("[aria-hidden]")?.textContent)).toBe("\u20c1 1.25 M");
    expect(within(amount).getByText("1,250,000 Saudi riyals")).toBeInTheDocument();
    expect(amount).toHaveAttribute("tabindex", "0");
    amount.focus();
    expect(plain((await screen.findByRole("tooltip")).textContent)).toBe("\u20c1 1,250,000");
  });

  it("says the legend's maximum in full", async () => {
    const { container } = await mount();
    const legend = [...container.querySelectorAll("[data-money]")].find(
      (el) => !el.closest(".MuiChip-label"),
    );
    expect(plain(legend?.querySelector("[aria-hidden]")?.textContent)).toBe("Max: \u20c1 1.25 M");
    expect(legend).toHaveTextContent("Max: 1,250,000 Saudi riyals");
  });

  it("still opens the box's details from a click on the amount", async () => {
    const { user, amount } = await mount();
    await user.click(amount);
    const panel = await screen.findByRole("presentation");
    expect(plain(panel.textContent)).toContain("\u20c1 1,250,000");
  });
});
