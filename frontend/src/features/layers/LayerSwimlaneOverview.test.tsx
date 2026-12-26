import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/features/layers/LayerCardDrawer", () => ({
  default: ({ cardId, onClose }: { cardId: string | null; onClose: () => void }) =>
    cardId ? (
      <div data-testid="drawer">
        drawer:{cardId}
        <button onClick={onClose}>close drawer</button>
      </div>
    ) : null,
}));
const metamodel = vi.hoisted(() => ({ loading: false }));
vi.mock("@/hooks/useMetamodel", async () => {
  const f = await import("@/test/fixtures/metamodel");
  const types = [
    f.makeCardType({
      key: "Application",
      label: "Application",
      category: "Application",
      subtypes: [f.makeSubtype({ key: "saas", label: "SaaS" })],
    }),
    f.makeCardType({ key: "Interface", label: "Interface", category: "Application" }),
    f.makeCardType({ key: "Process", label: "Process", category: "Business" }),
    f.makeCardType({ key: "DataObject", label: "Data Object", category: "Data" }),
    f.makeCardType({ key: "Hidden", label: "Hidden", category: "Application", is_hidden: true }),
  ];
  const rel = (key: string, label: string, s: string, t: string, hidden = false) =>
    f.makeRelationType({
      key,
      label,
      reverse_label: `${label} (rev)`,
      source_type_key: s,
      target_type_key: t,
      is_hidden: hidden,
    });
  const relationTypes = [
    rel("appToProc", "supports", "Application", "Process"),
    rel("procToApp", "is run on", "Process", "Application"),
    rel("appToApp", "calls", "Application", "Application"),
    rel("dataToProc", "feeds", "DataObject", "Process"),
    rel("appHidden", "hidden", "Application", "DataObject", true),
  ];
  return { useMetamodel: () => ({ types, relationTypes, loading: metamodel.loading, getType: () => undefined }) };
});

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import { makeCard } from "@/test/fixtures/metamodel";
import type { Card } from "@/types";
import LayerSwimlaneOverview from "./LayerSwimlaneOverview";

const ref = (id: string, type: string, name: string) => ({ id, type, name });

function apps(): Card[] {
  return [
    makeCard({ id: "a1", type: "Application", name: "Billing", data_quality: 90, subtype: "saas",
      description: "Bills customers", lifecycle: { active: "2020-01-01" } }),
    makeCard({ id: "a2", type: "Application", name: "CRM", data_quality: 40 }),
    makeCard({ id: "a3", type: "Application", name: "ERP", data_quality: 80,
      lifecycle: { phaseOut: "2020-01-01" } }),
    makeCard({ id: "a4", type: "Mystery", name: "Odd", data_quality: 100 }),
  ];
}

const routes = [
  { path: "/layers/application" },
  { path: "/layers/:slug", element: <div>other layer page</div> },
  { path: "/inventory", element: <div>inventory page</div> },
];

function render(layer = "Application") {
  return renderWithProviders(<LayerSwimlaneOverview layer={layer} />, {
    route: "/layers/application",
    routes,
  });
}

/** Every relation type of the layer in one request; not the hidden one, nor the data one. */
const RELATIONS = "/relations?types=appToProc%2CprocToApp%2CappToApp";

beforeEach(() => {
  metamodel.loading = false;
  mockApi.reset();
  mockApi.on("get", "/cards?type=Application&page_size=2000", { items: apps() });
  mockApi.on("get", "/cards?type=Interface&page_size=2000", {
    items: [makeCard({ id: "i1", type: "Interface", name: "REST API", data_quality: 76 })],
  });
  mockApi.on("get", "/cards/counts", {
    by_type: [
      { type: "Application", count: 4 },
      { type: "Interface", count: 1 },
      { type: "Process", count: 7 },
    ],
  });
  mockApi.on("get", RELATIONS, [
    { id: "r1", type: "appToProc", source: ref("a1", "Application", "Billing"),
      target: ref("p1", "Process", "Invoice") },
    { id: "r2", type: "appToProc", source: ref("a1", "Application", "Billing"),
      target: ref("p2", "Process", "Collect") },
    { id: "r3", type: "appToProc", source: null, target: ref("p2", "Process", "Collect") },
    { id: "r4", type: "procToApp", source: ref("p3", "Process", "Onboard"),
      target: ref("a2", "Application", "CRM") },
    { id: "r5", type: "appToApp", source: ref("a1", "Application", "Billing"),
      target: ref("a2", "Application", "CRM") },
    { id: "r6", type: "mystery", source: ref("a2", "Application", "CRM"),
      target: ref("a3", "Application", "ERP") },
  ]);
});

describe("LayerSwimlaneOverview", () => {
  it("shows the layer health, KPIs and only queries visible types of the layer", async () => {
    render();
    expect(await screen.findByText("Layer health")).toBeInTheDocument();
    expect(screen.getByText(/Application . Layer Overview/)).toBeInTheDocument();
    expect(mockApi.calls.some((c) => c.path.includes("type=Hidden"))).toBe(false);
    expect(mockApi.calls.filter((c) => c.path.startsWith("/relations")).map((c) => c.path)).toEqual([RELATIONS]);
    // (90 + 40 + 80 + 100 + 76) / 5 = 77.2 → 77%, healthy.
    expect(screen.getAllByText("77%").length).toBeGreaterThan(0);
    expect(screen.getByText("Layer health").parentElement).toHaveTextContent("No lifecycle or data issues");
  });

  it("files cards into lifecycle lanes", async () => {
    render();
    const lanes = (await screen.findByText("Lifecycle view")).closest(".MuiPaper-root")!;
    expect(within(lanes as HTMLElement).getByText("Active (1)")).toBeInTheDocument();
    expect(within(lanes as HTMLElement).getByText("Phase-out (1)")).toBeInTheDocument();
    expect(within(lanes as HTMLElement).getByText("Not set (3)")).toBeInTheDocument();
    expect(within(lanes as HTMLElement).getAllByText("No cards")).toHaveLength(3);
  });

  it("groups cross-layer links by the other layer and lists in-layer relations", async () => {
    render();
    const mapping = (await screen.findByText("Cross-layer mapping")).closest(".MuiPaper-root")!;
    const m = within(mapping as HTMLElement);
    expect(await m.findByText("Application to Business")).toBeInTheDocument();
    expect(m.getAllByText("3 links").length).toBeGreaterThan(0);
    // Billing has two links, so it is listed before CRM.
    const anchors = m.getAllByRole("button", { name: /^(Billing|CRM)$/ }).map((b) => b.textContent);
    expect(anchors).toEqual(["Billing", "CRM"]);
    expect(m.getByText("Onboard")).toBeInTheDocument();

    const integration = screen.getByText("Relations within this layer").closest(".MuiPaper-root")!;
    const i = within(integration as HTMLElement);
    expect(i.getByText("calls →")).toBeInTheDocument();
    expect(i.getByText("mystery →")).toBeInTheDocument();
    expect(i.getByText("2 links")).toBeInTheDocument();
  });

  it("shows the layer stack with live counts and moves to another layer", async () => {
    const { user } = render();
    const stack = (await screen.findByText("Architecture layers")).closest(".MuiPaper-root")!;
    const s = within(stack as HTMLElement);
    expect(s.getByText("This layer")).toBeInTheDocument();
    expect(s.getByText("5 cards")).toBeInTheDocument();
    expect(s.getByText("7 cards")).toBeInTheDocument();
    await user.click(s.getByText("Business"));
    expect(screen.getByText("other layer page")).toBeInTheDocument();
  });

  it("opens the drawer from every list and closes it", async () => {
    const { user } = render();
    await screen.findByText("Needs attention");
    const attention = screen.getByText("Needs attention").closest(".MuiPaper-root")!;
    await user.click(within(attention as HTMLElement).getByText("CRM"));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:a2");
    await user.click(screen.getByRole("button", { name: "close drawer" }));
    expect(screen.queryByTestId("drawer")).not.toBeInTheDocument();

    const mapping = screen.getByText("Cross-layer mapping").closest(".MuiPaper-root")!;
    await user.click(within(mapping as HTMLElement).getByText("Invoice"));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:p1");
    await user.click(within(mapping as HTMLElement).getByRole("button", { name: "Billing" }));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:a1");

    const integration = screen.getByText("Relations within this layer").closest(".MuiPaper-root")!;
    await user.click(within(integration as HTMLElement).getAllByText("ERP")[0]);
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:a3");
    await user.click(within(integration as HTMLElement).getAllByText("Billing")[0]);
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:a1");

    const catalog = screen.getByText("Application cards").closest(".MuiPaper-root")!;
    await user.click(within(catalog as HTMLElement).getByText("REST API"));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:i1");

    const portfolio = screen.getByText("Application portfolio").closest(".MuiPaper-root")!;
    await user.click(within(portfolio as HTMLElement).getByText("Odd"));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:a4");

    const lanes = screen.getByText("Lifecycle view").closest(".MuiPaper-root")!;
    await user.click(within(lanes as HTMLElement).getByText("ERP"));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:a3");
  });

  it("prints the page", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const { user } = render();
    await user.click(await screen.findByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it("caps long lists and links to the inventory", async () => {
    const many = Array.from({ length: 52 }, (_, n) =>
      makeCard({ id: `m${n}`, type: "Application", name: `App ${String(n).padStart(2, "0")}`,
        data_quality: 10 }),
    );
    mockApi.on("get", "/cards?type=Application&page_size=2000", { items: many });
    mockApi.on("get", "/cards?type=Interface&page_size=2000", { items: [] });
    const inLayer = Array.from({ length: 14 }, (_, n) => ({
      id: `e${n}`, type: "appToApp", source: ref(`m${n}`, "Application", `App ${n}`),
      target: ref("m0", "Application", "App 00"),
    }));
    const toProc = Array.from({ length: 7 }, (_, n) =>
      Array.from({ length: n === 0 ? 10 : 1 }, (__, k) => ({
        id: `p${n}-${k}`, type: "appToProc", source: ref(`m${n}`, "Application", `Src ${n}`),
        target: ref(`p${n}-${k}`, "Process", `Proc ${n}-${k}`),
      })),
    ).flat();
    mockApi.on("get", RELATIONS, [...inLayer, ...toProc]);
    const { user } = render();
    await screen.findByText("Application portfolio");
    // Portfolio 52 − 12, lane 52 − 6, integration 14 − 12, chips 10 − 8, rows 7 − 6.
    expect(screen.getByText("+40 more")).toBeInTheDocument();
    expect(screen.getByText("+46 more")).toBeInTheDocument();
    expect(screen.getAllByText("+2 more").length).toBe(2);
    expect(screen.getByText("+1 more")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /View all 2 remaining cards/ }));
    expect(screen.getByText("inventory page")).toBeInTheDocument();
  });

  it("follows the portfolio's +more link to the inventory", async () => {
    const many = Array.from({ length: 13 }, (_, n) =>
      makeCard({ id: `m${n}`, type: "Application", name: `App ${n}`, data_quality: 90 }),
    );
    mockApi.on("get", "/cards?type=Application&page_size=2000", { items: many });
    const { user } = render();
    await user.click(await screen.findByRole("button", { name: "+2 more" }));
    expect(screen.getByText("inventory page")).toBeInTheDocument();
  });

  it("explains an empty layer, and an empty relation picture", async () => {
    mockApi.on("get", "/cards?type=Application&page_size=2000", { items: [] });
    mockApi.on("get", "/cards?type=Interface&page_size=2000", { items: [] });
    render();
    expect(await screen.findByText("No cards in this layer yet.")).toBeInTheDocument();
    expect(screen.queryByText("Layer health")).not.toBeInTheDocument();
  });

  it("says when there are no relations and nothing needs attention", async () => {
    mockApi.on("get", "/cards?type=Application&page_size=2000", { items: [apps()[0]] });
    mockApi.on("get", RELATIONS, []);
    mockApi.fail("get", "/cards/counts", 500);
    render();
    expect(await screen.findByText("Everything looks healthy.")).toBeInTheDocument();
    expect(screen.getByText(/No cross-layer relations captured yet/)).toBeInTheDocument();
    expect(screen.getByText("No relations between cards within this layer.")).toBeInTheDocument();
  });

  it("warns when a type fails to load", async () => {
    mockApi.fail("get", "/cards?type=Interface&page_size=2000", 500);
    render();
    expect(await screen.findByText("Failed to load layer data.")).toBeInTheDocument();
    expect(screen.getAllByText("Billing").length).toBeGreaterThan(0);
  });

  it("asks for nothing more when the layer holds no cards", async () => {
    mockApi.on("get", "/cards/counts", { by_type: [{ type: "Process", count: 7 }] });
    render();
    expect(await screen.findByText("No cards in this layer yet.")).toBeInTheDocument();
    expect(mockApi.calls.map((c) => c.path)).toEqual(["/cards/counts"]);
  });

  it("does not call the layer empty before the metamodel is there", () => {
    metamodel.loading = true;
    render();
    expect(screen.getByText(/Application . Layer Overview/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByText("No cards in this layer yet.")).not.toBeInTheDocument();
    expect(mockApi.calls).toEqual([]);
  });

  it("says so when the relations fail to load", async () => {
    mockApi.fail("get", RELATIONS, 500);
    render();
    expect(await screen.findByText("Failed to load layer data.")).toBeInTheDocument();
  });

  it("renders a layer with no card types", async () => {
    render("Security");
    expect(await screen.findByText("No cards in this layer yet.")).toBeInTheDocument();
  });
});
