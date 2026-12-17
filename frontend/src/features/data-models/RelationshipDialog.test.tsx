import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { dmContent } from "@/test/fixtures/dataModel";
import type { DmContent, DmOp } from "@/types";
import RelationshipDialog, { type RelationshipDraft } from "./RelationshipDialog";

function setup(draft: RelationshipDraft, content: DmContent = dmContent()) {
  const onApply = vi.fn<(ops: DmOp[]) => void>();
  const onClose = vi.fn();
  render(<RelationshipDialog open content={content} draft={draft} onClose={onClose} onApply={onApply} />);
  return { onApply, onClose };
}

async function pick(label: string | RegExp, option: string | RegExp) {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

/** A model with an Invoice that has no column for Customer.id yet. */
function withInvoice(): DmContent {
  const c = dmContent();
  c.entities.push({ id: "inv", name: "Invoice", definition: null });
  c.attributes.push({ id: "i-id", entity_id: "inv", name: "id", logical_type: "identifier", nullable: false, ordinal: 1, definition: null });
  return c;
}

describe("RelationshipDialog", () => {
  it("cannot apply until a name and a referenced key are chosen", async () => {
    setup({ childEntityId: "ord" });
    const apply = screen.getByRole("button", { name: "Apply" });
    expect(apply).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Relationship name" }), "places");
    expect(apply).toBeDisabled();
    await pick("Referenced entity", "Customer");
    expect(apply).toBeEnabled();
  });

  it("warns when the referenced entity has no key", async () => {
    const c = dmContent();
    c.keys = c.keys.filter((k) => k.entity_id !== "cust");
    setup({ childEntityId: "ord" }, c);
    await pick("Referenced entity", "Customer");
    expect(screen.getByRole("alert")).toHaveTextContent("The referenced entity has no key yet.");
  });

  it("maps a key member to the dragged column and sends one relationship.create", async () => {
    const { onApply } = setup({ childEntityId: "ord", parentEntityId: "cust", childAttributeId: "o-cust" });
    await userEvent.type(screen.getByRole("textbox", { name: "Relationship name" }), " places ");
    await pick(/refers to/, "one or more");
    await pick(/^Each Customer has/, "exactly one");
    await userEvent.click(screen.getByRole("checkbox", { name: /Identifying/ }));
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([
      {
        op: "relationship.create",
        name: "places",
        parent_entity_id: "cust",
        child_entity_id: "ord",
        parent_min: 1,
        parent_max: null,
        child_min: 1,
        child_max: 1,
        identifying: true,
        referenced_key_id: "pk-c",
        fk: [{ child_attribute_id: "o-cust", parent_attribute_id: "c-id" }],
      },
    ]);
  });

  it("reads the relationship back in words", async () => {
    setup({ childEntityId: "ord", parentEntityId: "cust" });
    expect(
      screen.getByText("Each Order refers to exactly one Customer; each Customer has zero or more Order."),
    ).toBeInTheDocument();
  });

  it("never maps the key onto the child's own primary key, but onto the column named for the parent", async () => {
    const { onApply } = setup({ childEntityId: "ord", parentEntityId: "cust" });
    // Order's "id" shares the name of Customer's key member, but it is Order's
    // own identity; "customer_id" is the foreign key.
    expect(screen.getByRole("combobox", { name: /Column mapped to id/ })).toHaveTextContent("customer_id · identifier");
    await userEvent.type(screen.getByRole("textbox", { name: "Relationship name" }), "r");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply.mock.calls[0][0]).toHaveLength(1);
    expect(onApply.mock.calls[0][0][0].fk).toEqual([{ child_attribute_id: "o-cust", parent_attribute_id: "c-id" }]);
  });

  it("creates a parent-named column instead of reusing the child's own id (live: Bill of Materials → Employee)", async () => {
    // Invoice has only its own "id" PK: the FK must be a new "customer_id".
    const c = withInvoice();
    c.keys.push({ id: "pk-i", entity_id: "inv", kind: "primary", name: "PK_Invoice", members: ["i-id"] });
    const { onApply } = setup({ childEntityId: "inv", parentEntityId: "cust" }, c);
    expect(screen.getByRole("combobox", { name: /Column mapped to id/ })).toHaveTextContent("New column «customer_id»");
    await userEvent.type(screen.getByRole("textbox", { name: "Relationship name" }), "r");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply.mock.calls[0][0][0]).toMatchObject({ op: "attribute.create", entity_id: "inv", name: "customer_id" });
  });

  it("lets an identifying relationship reuse the child's same-named PK column", async () => {
    const c = withInvoice();
    c.keys.push({ id: "pk-i", entity_id: "inv", kind: "primary", name: "PK_Invoice", members: ["i-id"] });
    setup({ childEntityId: "inv", parentEntityId: "cust" }, c);
    await userEvent.click(screen.getByRole("checkbox", { name: /Identifying/ }));
    expect(screen.getByRole("combobox", { name: /Column mapped to id/ })).toHaveTextContent("id · identifier");
  });

  it("creates the missing FK column in the same command, mandatory for a mandatory parent", async () => {
    const randomUUID = vi.spyOn(crypto, "randomUUID").mockReturnValue("0000-new" as `${string}-${string}-${string}-${string}-${string}`);
    const c = withInvoice();
    c.attributes = c.attributes.filter((a) => a.id !== "i-id");
    const { onApply } = setup({ childEntityId: "inv", parentEntityId: "cust" }, c);
    expect(screen.getByRole("combobox", { name: /Column mapped to id/ })).toHaveTextContent("New column «id»");
    await userEvent.type(screen.getByRole("textbox", { name: "Relationship name" }), "billed to");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    const ops = onApply.mock.calls[0][0];
    expect(ops[0]).toEqual({
      op: "attribute.create",
      id: "0000-new",
      entity_id: "inv",
      name: "id",
      logical_type: "identifier",
      nullable: false,
    });
    expect(ops[1]).toMatchObject({ op: "relationship.create", fk: [{ child_attribute_id: "0000-new", parent_attribute_id: "c-id" }] });
    randomUUID.mockRestore();
  });

  it("prefixes a new column whose name is taken, and makes it nullable for an optional parent", async () => {
    const c = withInvoice();
    const { onApply } = setup({ childEntityId: "inv", parentEntityId: "cust" }, c);
    await pick(/Column mapped to id/, "New column «customer_id»");
    await pick(/refers to/, "zero or one");
    await userEvent.type(screen.getByRole("textbox", { name: "Relationship name" }), "r");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply.mock.calls[0][0][0]).toMatchObject({ op: "attribute.create", name: "customer_id", nullable: true });
  });

  it("numbers the prefixed name when that is taken too", async () => {
    const c = withInvoice();
    c.attributes.push({ id: "i-c", entity_id: "inv", name: "Customer_id", logical_type: "text", nullable: true, ordinal: 2, definition: null });
    setup({ childEntityId: "inv", parentEntityId: "cust" }, c);
    await userEvent.click(screen.getByRole("combobox", { name: /Column mapped to id/ }));
    expect(await screen.findByRole("option", { name: "New column «customer_id_2»" })).toBeInTheDocument();
  });

  it("offers the parent's other keys", async () => {
    const { onApply } = setup({ childEntityId: "ord", parentEntityId: "cust" });
    await pick("Referenced key", /AK_email/);
    expect(screen.getByRole("combobox", { name: /Column mapped to email/ })).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Relationship name" }), "r");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply.mock.calls[0][0].at(-1)).toMatchObject({ referenced_key_id: "ak-c" });
  });

  it("closes on Cancel", async () => {
    const { onClose, onApply } = setup({ childEntityId: "ord" });
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });

  // ── editing an existing relationship ─────────────────────────────────

  /** Order's PK is composite (id, customer_id); Line references it with two columns. */
  function withLine(): DmContent {
    const c = dmContent();
    c.entities.push({ id: "line", name: "Line", definition: null });
    c.attributes.push(
      { id: "l-order", entity_id: "line", name: "order_id", logical_type: "identifier", nullable: false, ordinal: 1, definition: null },
      { id: "l-cust", entity_id: "line", name: "order_customer", logical_type: "identifier", nullable: false, ordinal: 2, definition: null },
      { id: "l-other", entity_id: "line", name: "other", logical_type: "identifier", nullable: true, ordinal: 3, definition: null },
    );
    c.relationships.push({
      id: "contains",
      name: "contains",
      parent_entity_id: "ord",
      child_entity_id: "line",
      parent_min: 1,
      parent_max: 1,
      child_min: 2,
      child_max: 5,
      identifying: false,
      referenced_key_id: "pk-o",
      fk_name: "fk_contains",
      // Stored in key order: o-id first, then o-cust.
      fk: [
        { child_attribute_id: "l-order", parent_attribute_id: "o-id" },
        { child_attribute_id: "l-cust", parent_attribute_id: "o-cust" },
      ],
    });
    return c;
  }

  it("editing starts from the relationship as it is, composite mapping in key order", async () => {
    setup({ childEntityId: "line", relationshipId: "contains" }, withLine());
    expect(screen.getByRole("heading", { name: "Edit relationship" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Relationship name" })).toHaveValue("contains");
    expect(screen.getByRole("combobox", { name: "Referenced entity" })).toHaveTextContent("Order");
    expect(screen.getByRole("combobox", { name: "Referenced key" })).toHaveTextContent(/PK_Order/);
    expect(screen.getByRole("combobox", { name: /mapped to id \(position 1\)/ })).toHaveTextContent("order_id");
    expect(screen.getByRole("combobox", { name: /customer_id \(position 2\)/ })).toHaveTextContent("order_customer");
    // A 2..5 end is not one of the four shapes: it is shown and kept.
    expect(screen.getByRole("combobox", { name: "Each Order has" })).toHaveTextContent("2 to 5");
    expect(screen.getByRole("checkbox", { name: /Identifying/ })).not.toBeChecked();
  });

  it("applying an unchanged edit sends one update that keeps every value", async () => {
    const { onApply } = setup({ childEntityId: "line", relationshipId: "contains" }, withLine());
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([
      {
        op: "relationship.update",
        id: "contains",
        name: "contains",
        parent_entity_id: "ord",
        child_entity_id: "line",
        parent_min: 1,
        parent_max: 1,
        child_min: 2,
        child_max: 5,
        identifying: false,
        referenced_key_id: "pk-o",
        fk: [
          { child_attribute_id: "l-order", parent_attribute_id: "o-id" },
          { child_attribute_id: "l-cust", parent_attribute_id: "o-cust" },
        ],
      },
    ]);
  });

  it("an edit can remap one member of a composite FK, change the ends and make it identifying", async () => {
    const { onApply } = setup({ childEntityId: "line", relationshipId: "contains" }, withLine());
    await pick(/customer_id \(position 2\)/, /^other/);
    await pick("Each Order has", "one or more");
    await userEvent.click(screen.getByRole("checkbox", { name: /Identifying/ }));
    await userEvent.clear(screen.getByRole("textbox", { name: "Relationship name" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Relationship name" }), "holds");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    const [ops] = onApply.mock.calls[0];
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
      op: "relationship.update",
      id: "contains",
      name: "holds",
      child_min: 1,
      child_max: null,
      identifying: true,
      fk: [
        { child_attribute_id: "l-order", parent_attribute_id: "o-id" },
        { child_attribute_id: "l-other", parent_attribute_id: "o-cust" },
      ],
    });
  });

  it("pointing an edit at another key starts the mapping over, one row per member of that key", async () => {
    const c = withLine();
    c.keys.push({ id: "ak-o", entity_id: "ord", kind: "alternate", name: "AK_Order_id", members: ["o-id"] });
    const { onApply } = setup({ childEntityId: "line", relationshipId: "contains" }, c);
    await pick("Referenced key", /AK_Order_id/);
    expect(screen.queryByRole("combobox", { name: /customer_id \(position 2\)/ })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /mapped to id \(position 1\)/ })).toBeInTheDocument();
    await pick(/mapped to id \(position 1\)/, /^order_id/);
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply.mock.calls[0][0][0]).toMatchObject({
      referenced_key_id: "ak-o",
      fk: [{ child_attribute_id: "l-order", parent_attribute_id: "o-id" }],
    });
  });

  it("an edit that needs a new FK column creates it in the same command", async () => {
    const c = withLine();
    const { onApply } = setup({ childEntityId: "line", relationshipId: "contains" }, c);
    vi.spyOn(crypto, "randomUUID").mockReturnValue("new-col" as `${string}-${string}-${string}-${string}-${string}`);
    await pick(/customer_id \(position 2\)/, /New column/);
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    const [ops] = onApply.mock.calls[0];
    expect(ops.map((o) => o.op)).toEqual(["attribute.create", "relationship.update"]);
    expect(ops[0]).toMatchObject({ id: "new-col", entity_id: "line", name: "customer_id" });
    expect(ops[1].fk).toEqual([
      { child_attribute_id: "l-order", parent_attribute_id: "o-id" },
      { child_attribute_id: "new-col", parent_attribute_id: "o-cust" },
    ]);
    vi.mocked(crypto.randomUUID).mockRestore();
  });

  it("read-only: the sheet shows the relationship but cannot apply", () => {
    const onApply = vi.fn();
    render(
      <RelationshipDialog
        open
        content={withLine()}
        draft={{ childEntityId: "line", relationshipId: "contains" }}
        onClose={vi.fn()}
        onApply={onApply}
        readOnly
      />,
    );
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });
  it("shows a directional mapping preview and calls out new model columns", () => {
    const c = withInvoice();
    c.keys.push({ id: "pk-inv", entity_id: "inv", name: "PK_Invoice", kind: "primary", members: ["i-id"] });
    setup({ childEntityId: "inv", parentEntityId: "cust" }, c);
    expect(screen.getByRole("heading", { name: "Relationship meaning" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Key mapping" })).toBeInTheDocument();
    expect(screen.getByText("Invoice.customer_id → Customer.id")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Apply will create these columns in this model: customer_id.");
  });

  it("blocks mapping two key members onto the same referencing column", async () => {
    setup({ childEntityId: "line", relationshipId: "contains" }, withLine());
    await pick(/mapped to id \(position 1\)/, /^other/);
    await pick(/customer_id \(position 2\)/, /^other/);
    expect(screen.getByRole("alert")).toHaveTextContent("Each referenced key column must map to a different referencing column.");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("preserves an unreported parent minimum when applying an unchanged physical relationship", async () => {
    const c = withLine();
    c.kind = "physical";
    c.relationships = c.relationships.map((r) => r.id === "contains" ? { ...r, parent_min_known: false } : r);
    const { onApply } = setup({ childEntityId: "line", relationshipId: "contains" }, c);
    expect(screen.getByRole("combobox", { name: "Line refers to" })).toHaveTextContent("Not reported by the source");
    expect(screen.getByRole("combobox", { name: "Referenced table" })).toHaveTextContent("Order");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply.mock.calls[0][0][0]).not.toHaveProperty("parent_min");
    expect(onApply.mock.calls[0][0][0]).toMatchObject({ op: "relationship.update", id: "contains", parent_max: 1 });
  });

});
