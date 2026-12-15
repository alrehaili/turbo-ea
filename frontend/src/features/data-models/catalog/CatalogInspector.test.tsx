import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import { api } from "@/api/client";
import CatalogInspector from "./CatalogInspector";
import { GRAPH } from "./catalogTestGraph";
import type { CatalogGraph } from "@/types";

function setup(over: { tableId?: string | null; relationshipId?: string | null; graph?: CatalogGraph } = {}) {
  const onSelectTable = vi.fn();
  const onSelectRelationship = vi.fn();
  const props = {
    graph: over.graph ?? GRAPH,
    tableId: over.tableId ?? null,
    relationshipId: over.relationshipId ?? null,
    connectionId: "conn-1",
    schemaId: "schema-1",
    selectedCount: 1,
    onSelectTable,
    onSelectRelationship,
  };
  const view = render(<CatalogInspector {...props} />);
  return { ...view, props, onSelectTable, onSelectRelationship };
}

const stat = (icon: string) => document.querySelector(`[data-stat='${icon}']`);

beforeEach(() => {
  vi.mocked(api.get).mockReset().mockResolvedValue({
    state: "edges",
    upstream: [{ name: "raw_orders", fqn: "svc.db.raw.raw_orders" }],
    downstream: [],
    filtered: false,
    filtered_out: 0,
    source_link: null,
  });
});

describe("CatalogInspector", () => {
  it("summarises the diagram when nothing is selected, with its findings and what the catalog does not carry", () => {
    setup({ graph: { ...GRAPH, unsupported: ["column_defaults", "tableProfile"] } });
    const summary = screen.getByTestId("catalog-inspector-summary");
    expect(stat("check_box")).toHaveTextContent("1");
    expect(stat("table")).toHaveTextContent("3");
    expect(stat("view_column")).toHaveTextContent("9");
    expect(stat("link")).toHaveTextContent("3");
    expect(stat("border_style")).toHaveTextContent("1");
    expect(stat("account_tree")).toHaveTextContent("1");
    expect(within(summary).getByText(/1 warning$/)).toBeInTheDocument();
    expect(within(summary).getByText("Nullability not reported for 1 of 9 columns.")).toBeInTheDocument();
    const unsupported = screen.getByTestId("catalog-unsupported");
    expect(within(unsupported).getByText("Column defaults")).toBeInTheDocument();
    expect(within(unsupported).getByText("TableProfile")).toBeInTheDocument();
    expect(screen.queryByTestId("catalog-findings-banner")).toBeNull();
  });

  it("says nothing is missing when the diagram has no findings", () => {
    setup({ graph: { ...GRAPH, findings: [], unsupported: [] } });
    expect(screen.getByText("Nothing missing.")).toBeInTheDocument();
    expect(screen.queryByTestId("catalog-unsupported")).toBeNull();
  });

  it("keeps the findings reachable while a table is selected", async () => {
    const user = userEvent.setup();
    const { onSelectTable } = setup({ tableId: "t-orders" });
    const banner = screen.getByTestId("catalog-findings-banner");
    expect(banner).toHaveTextContent("2 metadata findings");
    await user.click(within(banner).getByRole("button", { name: "Review" }));
    expect(onSelectTable).toHaveBeenCalledWith(null);
  });

  it("shows a table's overview, then its columns with badges and nullability", async () => {
    const user = userEvent.setup();
    setup({ tableId: "t-orders" });
    const table = screen.getByTestId("catalog-inspector-table");
    expect(within(table).getByText("demo_svc.demo_db.app.orders")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(within(table).getByText("Regular")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Columns" }));
    const grid = screen.getByTestId("catalog-columns-table");
    expect(within(grid).getAllByRole("row")).toHaveLength(5);
    const row = within(grid).getByText("coupon_id").closest("tr")!;
    expect(within(row).getByLabelText("Foreign key")).toBeInTheDocument();
    expect(within(row).getByText("?")).toBeInTheDocument();
    expect(within(grid).getByText("GEOGRAPHY*")).toBeInTheDocument();
  });

  it("lists outgoing and incoming keys and opens one", async () => {
    const user = userEvent.setup();
    const { onSelectRelationship, unmount } = setup({ tableId: "t-orders" });
    await user.click(screen.getByRole("tab", { name: "Relationships" }));
    expect(screen.getByText(/^References \(outgoing\)/)).toHaveTextContent("(2)");
    expect(screen.getByText("No table in the diagram references this table.")).toBeInTheDocument();
    expect(screen.getByText(/2 foreign keys point outside/)).toBeInTheDocument();
    await user.click(screen.getByText("coupons"));
    expect(onSelectRelationship).toHaveBeenCalledWith("r-coupon");
    unmount();
    setup({ tableId: "t-customers" });
    await user.click(screen.getByRole("tab", { name: "Relationships" }));
    // the self reference counts as outgoing only
    expect(screen.getByText(/^Referenced by \(incoming\)/)).toHaveTextContent("(1)");
  });

  it("reads lineage for a selected table only", async () => {
    const user = userEvent.setup();
    const { rerender, props } = setup({ tableId: "t-orders" });
    await user.click(screen.getByRole("tab", { name: "Lineage" }));
    expect(await screen.findByText("raw_orders")).toBeInTheDocument();
    expect(screen.getByTestId("catalog-lineage")).toHaveAttribute("data-state", "edges");
    expect(api.get).toHaveBeenCalledWith("/catalog/connections/conn-1/tables/src-t-orders/lineage?schema=schema-1", expect.anything());
    // The tab stays on Lineage when another table is picked.
    rerender(<CatalogInspector {...props} tableId="t-coupons" />);
    expect(screen.getByRole("tab", { name: "Lineage" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Lineage is shown for tables in the selection.")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("says governance is not read rather than showing an empty owner", async () => {
    const user = userEvent.setup();
    setup({ tableId: "t-orders" });
    await user.click(screen.getByRole("tab", { name: "Governance" }));
    const gov = screen.getByTestId("catalog-governance");
    expect(within(gov).getAllByText("Not read from the catalog in this release")).toHaveLength(3);
    expect(within(gov).getByRole("link", { name: /Open in the catalog/ })).toBeInTheDocument();
  });

  it("lists a table's quality points and goes back to the diagram's", async () => {
    const user = userEvent.setup();
    const { onSelectTable, unmount } = setup({ tableId: "t-customers" });
    await user.click(screen.getByRole("tab", { name: /Metadata quality/ }));
    const q = screen.getByTestId("catalog-table-quality");
    expect(within(q).getByText(/reports no constraints/)).toBeInTheDocument();
    expect(within(q).getByText("Column order not verified for 1 of 1 keys.")).toBeInTheDocument();
    await user.click(within(q).getByRole("button", { name: /View the whole diagram's metadata quality/ }));
    expect(onSelectTable).toHaveBeenCalledWith(null);
    unmount();
    const clean = { ...GRAPH.tables[1], constraints_reported: true, keys: [] };
    setup({ tableId: "t-customers", graph: { ...GRAPH, tables: [GRAPH.tables[0], clean, GRAPH.tables[2]] } });
    await user.click(screen.getByRole("tab", { name: /Metadata quality/ }));
    expect(screen.getByText("Nothing missing for this table.")).toBeInTheDocument();
  });

  it("describes a foreign key with an unknown parent end and a boundary parent, and opens either end", async () => {
    const user = userEvent.setup();
    const { onSelectTable } = setup({ relationshipId: "r-coupon" });
    const fk = screen.getByTestId("catalog-inspector-fk");
    expect(fk).toHaveTextContent("Parent: not known.");
    expect(within(fk).getByText("Not reported by the catalog")).toBeInTheDocument();
    expect(within(fk).getByText(/does not say whether the child columns allow nulls/)).toBeInTheDocument();
    expect(within(fk).getByText("The referenced table is outside the selection and drawn as a boundary stub.")).toBeInTheDocument();
    expect(within(fk).queryByText("Catalog relationship type")).toBeNull();
    await user.click(within(fk).getByRole("button", { name: "orders" }));
    expect(onSelectTable).toHaveBeenCalledWith("t-orders");
    await user.click(within(fk).getByRole("button", { name: "coupons" }));
    expect(onSelectTable).toHaveBeenCalledWith("t-coupons");
  });

  it("shows the catalog's own relationship type when it reports one", () => {
    setup({ relationshipId: "r-cust" });
    const fk = screen.getByTestId("catalog-inspector-fk");
    expect(within(fk).getByText("MANY_TO_ONE")).toBeInTheDocument();
    expect(within(fk).queryByText(/does not say whether the child columns allow nulls/)).toBeNull();
  });
});
