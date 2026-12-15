import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return {
    ...actual,
    Handle: ({ id, type }: { id: string; type: string }) => <span data-handle={`${type}:${id}`} />,
  };
});

import PhysicalTableNode, { physicalNodeCallbacks } from "./PhysicalTableNode";
import { COUPONS, CUSTOMERS, ORDERS } from "./catalogTestGraph";
import { visibleColumns, type DisplayMode } from "./catalogGraphAdapter";
import type { CatalogGraphTable } from "@/types";

type Over = {
  collapsed?: boolean;
  highlighted?: string[];
  selected?: boolean;
  mode?: DisplayMode;
  related?: boolean;
  dimmed?: boolean;
};

function setup(table: CatalogGraphTable, over: Over = {}) {
  const collapsed = !!over.collapsed;
  const columns = visibleColumns(table, over.mode ?? "all", collapsed);
  const props = {
    id: table.id,
    data: {
      table,
      collapsed,
      columns,
      hiddenColumns: collapsed || over.mode === "tables" ? 0 : table.columns.length - columns.length,
      highlightedColumnIds: over.highlighted ?? [],
      related: !!over.related,
      dimmed: !!over.dimmed,
    },
    selected: !!over.selected,
  } as unknown as ComponentProps<typeof PhysicalTableNode>;
  return render(<PhysicalTableNode {...props} />);
}

afterEach(() => {
  physicalNodeCallbacks.onToggleCollapse = undefined;
});

describe("PhysicalTableNode", () => {
  it("shows the table, its namespace, version and every column with its native type kept LTR", () => {
    setup(ORDERS);
    const box = screen.getByLabelText("Table orders, 4 columns");
    expect(box).toHaveAttribute("data-role", "selected");
    expect(within(box).getByText("demo_db.app")).toHaveAttribute("dir", "ltr");
    expect(within(box).getByText("v0.2")).toBeInTheDocument();
    expect(within(box).getByText("customer_id")).toHaveAttribute("dir", "ltr");
    const row = screen.getByLabelText("customer_id, BIGINT, Not null");
    expect(within(row).getByLabelText("Foreign key")).toBeInTheDocument();
    expect(screen.getByLabelText("id, BIGINT, Not null").querySelector("[aria-label='Primary key']")).not.toBeNull();
  });

  it("marks unknown nullability with ? and never as nullable or not null", () => {
    setup(ORDERS);
    const row = screen.getByLabelText("coupon_id, BIGINT, Nullability not reported");
    expect(within(row).getByText("?")).toHaveAttribute("title", "Nullability not reported");
  });

  it("marks a native type with no logical hint as unmapped", () => {
    setup(ORDERS);
    const type = screen.getByText((_, el) => el?.textContent === "GEOGRAPHY*" && el.tagName === "SPAN");
    expect(type).toHaveAttribute("title", "No logical type for this native type");
    for (const t of screen.getAllByText("BIGINT")) expect(t).not.toHaveAttribute("title");
  });

  it("counts foreign keys leaving the authorized scope without naming them", () => {
    setup(ORDERS);
    expect(screen.getByLabelText("2 foreign keys point outside the schemas you may read")).toHaveTextContent("2");
  });

  it("flags unreported constraints and an unverified composite key order", () => {
    setup(CUSTOMERS);
    expect(screen.getAllByLabelText(/reports no constraints/)).toHaveLength(1);
    expect(within(screen.getByLabelText("id, VARCHAR(40), Not null")).getByLabelText("Key column order not verified by the source")).toBeInTheDocument();
    expect(within(screen.getByLabelText("tenant, VARCHAR(40), Not null")).getByLabelText("Key column order not verified by the source")).toBeInTheDocument();
    expect(within(screen.getByLabelText("region, VARCHAR(40), Not null")).queryByLabelText("Key column order not verified by the source")).toBeNull();
  });

  it("draws a boundary stub dashed with how many columns it shows", () => {
    setup(COUPONS);
    const box = screen.getByLabelText("Table coupons, 6 columns");
    expect(box).toHaveAttribute("data-role", "boundary");
    expect(screen.getByText("referenced only · 1 of 6 columns")).toBeInTheDocument();
    expect(screen.queryByText(/^v/)).toBeNull();
  });

  it("highlights the selected key's columns", () => {
    setup(ORDERS, { highlighted: ["c-o-cust"] });
    expect(screen.getByLabelText("customer_id, BIGINT, Not null").closest("[data-column-id]")).toHaveAttribute("data-column-id", "c-o-cust");
  });

  it("hides the rows when collapsed and asks the explorer to toggle", async () => {
    const toggle = vi.fn();
    physicalNodeCallbacks.onToggleCollapse = toggle;
    setup(ORDERS, { collapsed: true });
    expect(screen.queryByText("customer_id")).toBeNull();
    expect(document.querySelector("[data-handle='source:table:r']")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show attributes" }));
    expect(toggle).toHaveBeenCalledWith("t-orders");
  });

  it("draws only key columns in keys mode and says how many it left out", () => {
    setup(ORDERS, { mode: "keys" });
    expect(screen.getByText("customer_id")).toBeInTheDocument();
    expect(screen.queryByText("ship_to")).toBeNull();
    expect(screen.getByText("1 more column")).toBeInTheDocument();
  });

  it("draws no rows and no footer in tables-only mode", () => {
    setup(ORDERS, { mode: "tables" });
    expect(screen.queryByText("customer_id")).toBeNull();
    expect(screen.queryByText(/more column/)).toBeNull();
  });

  it("marks a related table and dims an unrelated one", () => {
    const { unmount } = setup(CUSTOMERS, { related: true });
    expect(screen.getByTestId("catalog-table-node")).toHaveAttribute("data-related", "true");
    unmount();
    setup(CUSTOMERS, { dimmed: true });
    const node = screen.getByTestId("catalog-table-node");
    expect(node).toHaveAttribute("data-dimmed", "true");
    expect(node).not.toHaveAttribute("data-related");
  });

  it("badges a single-column unique key UQ and a composite one UQ+ naming its partners", () => {
    const base = ORDERS.columns;
    const table: CatalogGraphTable = {
      ...ORDERS,
      columns: [base[0], { ...base[1], unique: true }, base[2], base[3]],
      keys: [
        ...ORDERS.keys,
        { id: "k-u", kind: "unique", column_ids: ["c-o-coupon", "c-o-geo"], order_verified: true },
      ],
    };
    setup(table);
    const cust = screen.getByLabelText("customer_id, BIGINT, Not null");
    expect(within(cust).getByLabelText("Unique")).toHaveTextContent("UQ");
    const coupon = screen.getByLabelText("coupon_id, BIGINT, Nullability not reported");
    expect(within(coupon).getByLabelText("Unique together: coupon_id, ship_to")).toHaveTextContent("UQ+");
    expect(within(coupon).queryByLabelText("Unique")).toBeNull();
  });

  it("marks not null, nullable and unknown with distinct signs", () => {
    setup(CUSTOMERS);
    expect(within(screen.getByLabelText("region, VARCHAR(40), Not null")).getByText("●")).toBeInTheDocument();
    expect(within(screen.getByLabelText("referrer_id, VARCHAR(40), Nullable")).getByText("○")).toBeInTheDocument();
  });
});
