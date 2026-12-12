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
});
