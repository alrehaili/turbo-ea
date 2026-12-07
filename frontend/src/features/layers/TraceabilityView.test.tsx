import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/features/layers/LayerCardDrawer", () => ({
  default: ({ cardId }: { cardId: string | null }) =>
    cardId ? <div data-testid="drawer">drawer:{cardId}</div> : null,
}));
// The picker is exercised by its own suite; here it only hands over a card.
vi.mock("@/components/CardPicker", () => ({
  default: ({ onChange }: { onChange: (v: { id: string; name: string; type: string }) => void }) => (
    <div>
      <button onClick={() => onChange({ id: "a1", name: "Billing", type: "Application" })}>
        pick Billing
      </button>
      <button onClick={() => onChange({ id: "lonely", name: "Lonely", type: "Unknown" })}>
        pick Lonely
      </button>
    </div>
  ),
}));
vi.mock("@/hooks/useMetamodel", async () => {
  const f = await import("@/test/fixtures/metamodel");
  const types = [
    f.makeCardType({ key: "Application", label: "Application", category: "Application" }),
    f.makeCardType({ key: "Process", label: "Process", category: "Business" }),
    f.makeCardType({ key: "DataObject", label: "Data Object", category: "Data" }),
  ];
  const relationTypes = [
    f.makeRelationType({ key: "supports", label: "supports", reverse_label: "is supported by",
      source_type_key: "Application", target_type_key: "Process" }),
    f.makeRelationType({ key: "reads", label: "reads", reverse_label: "is read by",
      source_type_key: "Process", target_type_key: "DataObject" }),
  ];
  return { useMetamodel: () => ({ types, relationTypes, getType: () => undefined }) };
});

import { mockApi } from "@/test/apiMock";
import { renderWithProviders } from "@/test/render";
import { makeCard } from "@/test/fixtures/metamodel";
import TraceabilityView from "./TraceabilityView";

const ref = (id: string, type: string, name: string) => ({ id, type, name });

const RELS = [
  { id: "r1", type: "supports", source: ref("a1", "Application", "Billing"),
    target: ref("p1", "Process", "Invoice") },
  { id: "r2", type: "mystery", source: ref("d1", "DataObject", "Ledger"),
    target: ref("a1", "Application", "Billing") },
  // Two-hop: Invoice reads Customer (twice) and Ledger (already direct).
  { id: "r3", type: "reads", source: ref("p1", "Process", "Invoice"),
    target: ref("d2", "DataObject", "Customer") },
  { id: "r4", type: "reads", source: ref("p1", "Process", "Invoice"),
    target: ref("d1", "DataObject", "Ledger") },
  { id: "r5", type: "reads", source: ref("x9", "Mystery", "Outsider"),
    target: ref("d1", "DataObject", "Ledger") },
  { id: "r6", type: "reads", source: ref("p1", "Process", "Invoice"),
    target: ref("d2", "DataObject", "Customer") },
  { id: "r7", type: "reads", source: null, target: ref("a1", "Application", "Billing") },
];

beforeEach(() => {
  mockApi.reset();
  mockApi.on("get", "/relations", RELS);
  mockApi.on("get", "/cards/a1", makeCard({ id: "a1", type: "Application", name: "Billing",
    description: "Bills customers", data_quality: 80, lifecycle: { active: "2020-01-01" } }));
  mockApi.fail("get", "/cards/lonely", 404);
});

describe("TraceabilityView", () => {
  it("asks for a card first", async () => {
    renderWithProviders(<TraceabilityView />);
    expect(await screen.findByText(/Pick a card above/)).toBeInTheDocument();
  });

  it("traces a card's direct and two-hop connections across layers", async () => {
    const { user } = renderWithProviders(<TraceabilityView />);
    await screen.findByText(/Pick a card above/);
    await user.click(screen.getByRole("button", { name: "pick Billing" }));
    expect(await screen.findByText("Bills customers")).toBeInTheDocument();
    expect(screen.getByText("2 direct relationships")).toBeInTheDocument();

    const diagram = screen.getByText("Direct traceability diagram").closest(".MuiPaper-root")!;
    const d = within(diagram as HTMLElement);
    expect(d.getByText("Invoice • supports")).toBeInTheDocument();
    expect(d.getByText("Ledger • mystery")).toBeInTheDocument();
    expect(d.getAllByText("No direct link")).toHaveLength(4);

    const connected = screen.getByText("Direct connections by layer").closest(".MuiPaper-root")!;
    const c = within(connected as HTMLElement);
    expect(c.getByText("→ supports")).toBeInTheDocument();
    expect(c.getByText("← mystery")).toBeInTheDocument();

    const impact = screen.getByText("Two-hop connected components").closest(".MuiPaper-root")!;
    const i = within(impact as HTMLElement);
    // Customer once (duplicate edge), Ledger never (it is direct), Billing never (itself).
    expect(i.getByText("2 items")).toBeInTheDocument();
    expect(i.getByText("Customer")).toBeInTheDocument();
    expect(i.getByText("via Invoice")).toBeInTheDocument();
    // Outsider has no layer but is still two hops away, through Ledger.
    expect(i.getByText("Outsider")).toBeInTheDocument();
    expect(i.getByText("via Ledger")).toBeInTheDocument();
  });

  it("opens the drawer from the summary, the diagram, the lists and the impact", async () => {
    const { user } = renderWithProviders(<TraceabilityView />);
    await user.click(await screen.findByRole("button", { name: "pick Billing" }));
    await user.click(await screen.findByRole("button", { name: "Open details" }));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:a1");

    const diagram = screen.getByText("Direct traceability diagram").closest(".MuiPaper-root")!;
    await user.click(within(diagram as HTMLElement).getByText("Invoice • supports"));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:p1");
    await user.click(within(diagram as HTMLElement).getByText("Billing"));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:a1");

    const connected = screen.getByText("Direct connections by layer").closest(".MuiPaper-root")!;
    await user.click(within(connected as HTMLElement).getByText("Ledger"));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:d1");

    const impact = screen.getByText("Two-hop connected components").closest(".MuiPaper-root")!;
    await user.click(within(impact as HTMLElement).getByText("Customer"));
    expect(screen.getByTestId("drawer")).toHaveTextContent("drawer:d2");
  });

  it("explains a card with no connections whose details cannot load", async () => {
    const { user } = renderWithProviders(<TraceabilityView />);
    await user.click(await screen.findByRole("button", { name: "pick Lonely" }));
    expect(await screen.findByText(/No direct relationships captured/)).toBeInTheDocument();
    expect(screen.getByText("No extended impacts found.")).toBeInTheDocument();
    expect(screen.getAllByText("No direct link")).toHaveLength(7);
    // A failed detail load is said, not left spinning.
    expect(await screen.findByText("This card's details could not be loaded.")).toBeInTheDocument();
  });

  it("reports an unloadable relation set as an error, never as no links", async () => {
    mockApi.fail("get", "/relations", 500);
    renderWithProviders(<TraceabilityView />);
    expect(
      await screen.findByText("Relations could not be loaded, so connections cannot be shown."),
    ).toBeInTheDocument();
    expect(screen.queryByText("0 direct relationships")).not.toBeInTheDocument();
  });
  it("counts every two-hop component and pages them with Show all", async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      id: `m${i}`, type: "reads", source: ref("p1", "Process", "Invoice"),
      target: ref(`dx${i}`, "DataObject", `Extra ${String(i).padStart(2, "0")}`),
    }));
    mockApi.on("get", "/relations", [...RELS, ...many]);
    const { user } = renderWithProviders(<TraceabilityView />);
    await user.click(await screen.findByRole("button", { name: "pick Billing" }));
    await screen.findByText("Bills customers");
    // Customer, Outsider (via Ledger) + 14 extras = 16 two-hop components, 12 shown.
    const showAll = await screen.findByRole("button", { name: "Show all 16" });
    expect(screen.queryByText("Extra 13")).not.toBeInTheDocument();
    await user.click(showAll);
    expect(await screen.findByText("Extra 13")).toBeInTheDocument();
  });

  it("leaves out relations that are no longer in effect", async () => {
    mockApi.on("get", "/relations", [
      ...RELS,
      { id: "old", type: "supports", source: ref("a1", "Application", "Billing"),
        target: ref("p2", "Process", "Retired Flow"),
        lifecycle: { active: "2000-01-01", endOfLife: "2001-01-01" } },
    ]);
    const { user } = renderWithProviders(<TraceabilityView />);
    await user.click(await screen.findByRole("button", { name: "pick Billing" }));
    await screen.findByText("Bills customers");
    expect(screen.getAllByText("Invoice").length).toBeGreaterThan(0);
    expect(screen.queryByText("Retired Flow")).not.toBeInTheDocument();
  });

  it("retries a failed relation load", async () => {
    mockApi.fail("get", "/relations", 500);
    const { user } = renderWithProviders(<TraceabilityView />);
    const retry = await screen.findByRole("button", { name: "Retry" });
    mockApi.on("get", "/relations", RELS);
    await user.click(retry);
    expect(await screen.findByText(/Pick a card above/)).toBeInTheDocument();
  });
});
