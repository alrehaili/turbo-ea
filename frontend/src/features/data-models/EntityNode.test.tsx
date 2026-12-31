/**
 * EntityNode — one entity box on the canvas. React Flow's Handle needs a
 * provider, so it is replaced by a plain span carrying its props.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import type { DmAttribute } from "@/types";
import EntityNode, { entityNodeCallbacks } from "./EntityNode";
import type { EntityNodeData, RowBadge } from "./erdProjection";

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return {
    ...actual,
    Handle: ({ id, type, title, className }: { id: string; type: string; title?: string; className?: string }) => (
      <span data-handle={`${type}:${id}`} title={title} className={className} />
    ),
  };
});

const attr = (id: string, name: string, over: Partial<DmAttribute> = {}): DmAttribute => ({
  id,
  entity_id: "e1",
  name,
  logical_type: "text",
  nullable: false,
  ordinal: 1,
  definition: null,
  ...over,
});

function setup(over: Partial<EntityNodeData> = {}, selected = false) {
  const rows: { attribute: DmAttribute; badges: RowBadge[] }[] = [
    { attribute: attr("a-id", "id", { logical_type: "identifier" }), badges: ["PK"] },
    { attribute: attr("a-cust", "customer_id", { nullable: true }), badges: ["FK"] },
    { attribute: attr("a-mail", "email"), badges: ["AK"] },
  ];
  const data: EntityNodeData = {
    entityId: "e1",
    name: "Order",
    rows,
    collapsed: false,
    stub: false,
    boundary: false,
    selectedAttributeIds: [],
    ...over,
  };
  const props = { id: "e1", data, selected } as unknown as ComponentProps<typeof EntityNode>;
  return render(<EntityNode {...props} />);
}

afterEach(() => {
  entityNodeCallbacks.onToggleCollapse = undefined;
});

describe("EntityNode", () => {
  it("shows the name and every row with its type, nullable marked with ?", () => {
    setup();
    const box = screen.getByLabelText("Entity Order, 3 attributes");
    expect(within(box).getByText("Order")).toBeInTheDocument();
    expect(within(box).getByText("customer_id")).toBeInTheDocument();
    expect(within(box).getByText("identifier")).toBeInTheDocument();
    expect(within(box).getAllByText(/^text\??$/).map((el) => el.textContent)).toEqual(["text?", "text"]);
  });

  it("marks keys in the margin: an icon for PK and FK, letters for an alternate key", () => {
    setup();
    const pk = screen.getByLabelText("Primary key");
    const fk = screen.getByLabelText("Foreign key");
    const ak = screen.getByLabelText("Alternate key");
    expect(pk).toHaveAttribute("title", "Primary key");
    expect(pk).toHaveTextContent("key");
    expect(fk).toHaveTextContent("link");
    expect(ak).toHaveTextContent("AK");
  });

  it("is marked when selected, so its dots show", () => {
    const { rerender } = setup();
    expect(screen.getByLabelText("Entity Order, 3 attributes")).not.toHaveClass("dm-selected");
    rerender(
      <EntityNode
        {...({
          id: "e1",
          selected: true,
          data: { entityId: "e1", name: "Order", rows: [], collapsed: false, stub: false, selectedAttributeIds: [] },
        } as unknown as ComponentProps<typeof EntityNode>)}
      />,
    );
    expect(screen.getByLabelText("Entity Order, 0 attributes")).toHaveClass("dm-entity", "dm-selected");
  });

  it("collapsed, it hides the rows and says how many", async () => {
    const onToggle = vi.fn();
    entityNodeCallbacks.onToggleCollapse = onToggle;
    setup({ collapsed: true });
    expect(screen.queryByText("customer_id")).toBeNull();
    expect(screen.getByText("3 rows hidden")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show attributes" }));
    expect(onToggle).toHaveBeenCalledWith("e1");
  });

  it("an expanded box offers to hide its rows", async () => {
    const onToggle = vi.fn();
    entityNodeCallbacks.onToggleCollapse = onToggle;
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Hide attributes" }));
    expect(onToggle).toHaveBeenCalledWith("e1");
  });

  it("a stub (not placed on this view) cannot be collapsed", () => {
    setup({ stub: true, collapsed: true });
    expect(screen.queryByRole("button", { name: /attributes$/ })).toBeNull();
  });

  it("has dots for the box and each visible row, on both sides, each saying what it does", () => {
    const { container } = setup();
    const dots = [...container.querySelectorAll("[data-handle]")];
    // 4 per anchor (both sides, both types): the summary plus 3 rows.
    expect(dots).toHaveLength(16);
    expect(dots.map((d) => d.getAttribute("data-handle"))).toContain("source:a-cust:r");
    for (const d of dots) expect(d).toHaveAttribute("title", "Drag to another entity to create a relationship");
  });

  it("highlights the rows of the selected relationship", () => {
    setup({ selectedAttributeIds: ["a-cust"] });
    const row = screen.getByText("customer_id").closest("[data-attribute-id]")!;
    const plain = screen.getByText("email").closest("[data-attribute-id]")!;
    expect(row).toHaveAttribute("data-attribute-id", "a-cust");
    expect(getComputedStyle(row).backgroundColor).not.toBe(getComputedStyle(plain).backgroundColor);
  });

  it("draws a physical column as the catalog explorer does: native type and a nullability mark", () => {
    const rows: { attribute: DmAttribute; badges: RowBadge[] }[] = [
      { attribute: attr("p-id", "id", { native_type: "bigint", logical_type: "integer" }), badges: ["PK"] },
      { attribute: attr("p-note", "note", { native_type: "text", nullable: true }), badges: [] },
      {
        attribute: attr("p-team", "team_id", { native_type: "bigint", nullable: true, nullable_known: false }),
        badges: ["FK"],
      },
      { attribute: attr("p-geo", "geo", { native_type: "geography(Point,4326)", logical_type: "unmapped" }), badges: [] },
    ];
    setup({ rows });
    const mark = (id: string) =>
      screen.getByText(id).closest("[data-attribute-id]")!.querySelector("[data-nullability]")!;
    expect(screen.getAllByText("bigint")).toHaveLength(2);
    expect(mark("id")).toHaveTextContent("●");
    expect(mark("id")).toHaveAttribute("title", "Not null");
    expect(mark("note")).toHaveTextContent("○");
    expect(mark("team_id")).toHaveTextContent("?");
    expect(mark("team_id")).toHaveAttribute("data-nullability", "unknown");
    expect(mark("team_id")).toHaveAttribute("title", "Nullability not reported by the source");
    const geo = screen.getByText(/geography\(Point,4326\)/);
    expect(geo).toHaveTextContent("geography(Point,4326)*");
    expect(geo).toHaveAttribute("title", "Native type with no logical type");
    // The logical type is not shown on a physical row.
    expect(screen.queryByText("integer")).toBeNull();
  });

  it("dashes a referenced (boundary) table and says what it is", () => {
    setup({ boundary: true });
    expect(screen.getByText("Order")).toHaveAttribute("title", "Referenced table: only its key columns are shown");
    expect(screen.getByLabelText("Entity Order, 3 attributes")).toHaveStyle({ borderStyle: "dashed" });
    // A boundary table still collapses: it is placed, not a stub.
    expect(screen.getByRole("button", { name: "Hide attributes" })).toBeInTheDocument();
  });
  it("shortens a catalog path to its schema and keeps the whole path at hand", () => {
    setup({ physical: true, namespace: "svc.db.hr" });
    expect(screen.getByText("hr.Order")).toHaveAttribute("title", expect.stringContaining("svc.db.hr.Order"));
  });
  it("labels a physical table and never substitutes logical types for missing native types", () => {
    setup({ physical: true, namespace: "hr", rows: [
      { attribute: attr("p-id", "employee_id", { logical_type: "identifier", native_type: null }), badges: ["PK"] },
      { attribute: attr("p-name", "full_name", { native_type: "NOT REPORTED", physical: { native_type_reported: false } }), badges: [] },
    ] });
    expect(screen.getByLabelText("Table Order, 2 columns")).toBeInTheDocument();
    expect(screen.getByText("hr.Order")).toBeInTheDocument();
    expect(screen.getAllByText("Not recorded")).toHaveLength(2);
    expect(screen.queryByText("identifier")).not.toBeInTheDocument();
    expect(screen.queryByText("NOT REPORTED")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide columns" })).toBeInTheDocument();
  });

});
