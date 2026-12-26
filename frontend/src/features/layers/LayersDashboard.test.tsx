import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", async () => {
  const f = await import("@/test/fixtures/metamodel");
  const types = [
    f.makeCardType({
      key: "Application",
      label: "Application",
      category: "Application",
      subtypes: [f.makeSubtype({ key: "saas", label: "SaaS" })],
      fields_schema: [
        f.makeSection({
          fields: [
            f.makeField({
              key: "criticality",
              label: "Criticality",
              type: "single_select",
              options: [f.makeOption({ key: "high", label: "High" })],
            }),
            f.makeField({ key: "tags", label: "Labels", type: "multiple_select" }),
            f.makeField({ key: "cloud", label: "Cloud", type: "boolean" }),
            f.makeField({ key: "note", label: "Note", type: "text" }),
            f.makeField({ key: "blank", label: "Blank", type: "text" }),
          ],
        }),
      ],
    }),
    f.makeCardType({ key: "DataObject", label: "Data Object", category: "Data" }),
    f.makeCardType({ key: "Hidden", label: "Hidden", category: "Data", is_hidden: true }),
    f.makeCardType({ key: "Objective", label: "Objective", category: "Strategy" }),
  ];
  const relationTypes = [
    f.makeRelationType({
      key: "appToData",
      label: "uses",
      reverse_label: "is used by",
      source_type_key: "Application",
      target_type_key: "DataObject",
    }),
  ];
  return { useMetamodel: () => ({ types, relationTypes, getType: () => undefined }) };
});

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import { makeCard } from "@/test/fixtures/metamodel";
import type { Card } from "@/types";
import LayersDashboard from "./LayersDashboard";

const APPS: Card[] = [
  makeCard({ id: "app-ok", type: "Application", name: "Billing", data_quality: 90,
    description: "Bills customers", subtype: "saas",
    attributes: { criticality: "high", tags: ["a", "b"], cloud: true, note: "n", blank: "" },
    lifecycle: { active: "2020-01-01" } }),
  makeCard({ id: "app-risk", type: "Application", name: "Legacy CRM", data_quality: 30 }),
  makeCard({ id: "app-eol", type: "Application", name: "Mainframe", data_quality: 95,
    lifecycle: { endOfLife: "2020-01-01" } }),
];
const DATA: Card[] = [
  makeCard({ id: "data-warn", type: "DataObject", name: "Customer", data_quality: 60 }),
];

function routes() {
  return [
    { path: "/layers/overview" },
    { path: "/layers/traceability", element: <div>traceability page</div> },
    { path: "/layers/:slug", element: <div>layer page</div> },
    { path: "/inventory", element: <div>inventory page</div> },
    { path: "/cards/:id", element: <div>card page</div> },
  ];
}

function render() {
  return renderWithProviders(<LayersDashboard />, { route: "/layers/overview", routes: routes() });
}

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/cards?type=Application&page_size=2000", { items: APPS });
  mockApi.on("get", "/cards?type=DataObject&page_size=2000", { items: DATA });
  mockApi.on("get", "/cards?type=Objective&page_size=2000", { items: [] });
  mockApi.on("get", /^\/cards\/[\w-]+$/, (path) => {
    const card = [...APPS, ...DATA].find((c) => path.endsWith(c.id));
    return {
      ...card,
      stakeholders:
        card?.id === "app-ok"
          ? [
              { id: "s1", user_id: "u1", role: "owner", user_display_name: "Dana" },
              { id: "s2", user_id: "u2", role: "expert", user_email: "x@example.org" },
            ]
          : [],
    };
  });
  mockApi.on("get", /^\/relations\?card_id=/, (path) =>
    path.endsWith("app-ok")
      ? [
          { type: "appToData", source: { id: "app-ok", type: "Application", name: "Billing" },
            target: { id: "data-warn", type: "DataObject", name: "Customer" } },
          { type: "unknownRel", source: { id: "zz", type: "Nope", name: "Stranger" },
            target: { id: "app-ok", type: "Application", name: "Billing" } },
          { type: "appToData", source: null, target: null },
          { type: "appToData", source: { id: "p", type: "x", name: "P" },
            target: { id: "q", type: "x", name: "Q" } },
        ]
      : [],
  );
});

describe("LayersDashboard", () => {
  it("counts cards per layer and the risky ones, without querying hidden types", async () => {
    render();
    expect(await screen.findByText("Total cards")).toBeInTheDocument();
    expect(screen.getByText(/full enterprise architecture/)).toBeInTheDocument();
    expect(mockApi.calls.some((c) => c.path.includes("type=Hidden"))).toBe(false);
    // Total and risks/gaps tiles.
    const total = screen.getByText("Total cards").closest(".MuiCard-root, .MuiPaper-root")!;
    expect(total).toHaveTextContent("4");
    const risks = screen.getAllByText("Lifecycle or data issues")[0].closest(".MuiCard-root, .MuiPaper-root")!;
    expect(risks).toHaveTextContent("3");
    expect(screen.getByText(/^3 cards . 72% health$/)).toBeInTheDocument();
    expect(screen.getByText(/^1 cards . 60% health$/)).toBeInTheDocument();
  });

  it("lists the cards needing attention, worst quality first", async () => {
    render();
    await screen.findByText("Needs attention");
    const panel = screen.getByText("Needs attention").closest(".MuiPaper-root") as HTMLElement;
    const names = within(panel)
      .getAllByText(/^(Legacy CRM|Customer|Mainframe|Billing)$/)
      .map((el) => el.textContent);
    expect(names).toEqual(["Legacy CRM", "Customer", "Mainframe"]);
    expect(within(panel).getByText("3 items")).toBeInTheDocument();
  });

  it("says everything is healthy when no card needs attention", async () => {
    mockApi.on("get", "/cards?type=Application&page_size=2000", { items: [APPS[0]] });
    mockApi.on("get", "/cards?type=DataObject&page_size=2000", { items: [] });
    render();
    expect(await screen.findByText("Everything looks healthy.")).toBeInTheDocument();
  });

  it("shows an error when a layer fails to load and still renders the rest", async () => {
    mockApi.fail("get", "/cards?type=DataObject&page_size=2000", 500);
    render();
    expect(await screen.findByText("Failed to load layer data.")).toBeInTheDocument();
    expect(screen.getAllByText("Billing").length).toBeGreaterThan(0);
  });

  it("navigates to traceability, a layer page and the inventory", async () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      makeCard({ id: `m${i}`, type: "Application", name: `App ${String(i).padStart(2, "0")}`,
        data_quality: 80 }),
    );
    mockApi.on("get", "/cards?type=Application&page_size=2000", { items: many });
    const first = render();
    await first.user.click(await screen.findByRole("button", { name: /Explore traceability/ }));
    expect(screen.getByText("traceability page")).toBeInTheDocument();
    first.unmount();

    const second = render();
    await screen.findByText("From strategy to controls");
    const stack = screen.getByText("From strategy to controls").closest(".MuiPaper-root")!;
    await second.user.click(within(stack as HTMLElement).getByText("Data"));
    expect(screen.getByText("layer page")).toBeInTheDocument();
    second.unmount();

    const third = render();
    const link = await screen.findByRole("button", { name: /View all 3 remaining cards/ });
    // The preview shows the first twelve cards by name.
    expect(screen.getByText("App 11")).toBeInTheDocument();
    expect(screen.queryByText("App 12")).not.toBeInTheDocument();
    await third.user.click(link);
    expect(screen.getByText("inventory page")).toBeInTheDocument();
  });

  it("opens a layer card from the overview grid", async () => {
    const { user } = render();
    await screen.findByText("Enterprise architecture overview");
    const grid = screen.getByText("Enterprise architecture overview").closest(".MuiPaper-root")!;
    await user.click(within(grid as HTMLElement).getByText("Strategy"));
    expect(screen.getByText("layer page")).toBeInTheDocument();
  });
});

describe("LayerCardDrawer (from the dashboard)", () => {
  it("shows a card's details, stakeholders and connections, and re-targets in place", async () => {
    const { user } = render();
    const previewRow = (await screen.findByText("Bills customers")).closest("tr")!;
    await user.click(previewRow);
    const drawer = await screen.findByText("Component details");
    const panel = drawer.closest(".MuiDrawer-paper") as HTMLElement;
    expect(await within(panel).findByText("SaaS")).toBeInTheDocument();
    expect(within(panel).getByText("High")).toBeInTheDocument();
    expect(within(panel).getByText("a, b")).toBeInTheDocument();
    expect(within(panel).getByText("✓")).toBeInTheDocument();
    expect(within(panel).queryByText("Blank")).not.toBeInTheDocument();
    expect(within(panel).getByText("Dana")).toBeInTheDocument();
    expect(within(panel).getByText("x@example.org")).toBeInTheDocument();
    // Outgoing relation by its verb, incoming unknown type by its key.
    expect(await within(panel).findByText(/Data • uses/)).toBeInTheDocument();
    expect(within(panel).getByText("unknownRel")).toBeInTheDocument();
    expect(within(panel).queryByText("P")).not.toBeInTheDocument();

    await user.click(within(panel).getByText("Customer"));
    expect(await within(panel).findByText("No direct relationships captured.")).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: /Open full card/ }));
    expect(screen.getByText("card page")).toBeInTheDocument();
  });

  it("closes from its close button and when the card cannot be loaded", async () => {
    const { user } = render();
    const attention = (await screen.findByText("Needs attention")).closest(".MuiPaper-root")!;
    await user.click(within(attention as HTMLElement).getByText("Legacy CRM"));
    const close = await screen.findByRole("button", { name: "Close" });
    await user.click(close);
    await waitFor(() => expect(screen.queryByText("Component details")).not.toBeInTheDocument());

    mockApi.fail("get", "/cards/app-eol", 404);
    await user.click(within(attention as HTMLElement).getByText("Mainframe"));
    await waitFor(() =>
      expect(mockApi.calls.some((c) => c.path === "/cards/app-eol")).toBe(true),
    );
    await waitFor(() => expect(screen.queryByRole("presentation")).not.toBeInTheDocument());
  });
});
