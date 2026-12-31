import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { dmContent } from "@/test/fixtures/dataModel";
import { restingStyle } from "@/test/restingStyle";

// The real picker browses the inventory; the link dialog's own test covers it.
vi.mock("@/components/CardPicker", () => ({ default: () => <div data-testid="card-picker" /> }));
import type { DmContent } from "@/types";
import EntityEditor from "./EntityEditor";

function setup(over: { content?: DmContent; entityId?: string; readOnly?: boolean } = {}) {
  const onRun = vi.fn();
  const onAddRelationship = vi.fn();
  render(
    <MemoryRouter>
      <EntityEditor
        content={over.content ?? dmContent()}
        entityId={over.entityId ?? "cust"}
        readOnly={over.readOnly ?? false}
        onRun={onRun}
        onAddRelationship={onAddRelationship}
      />
    </MemoryRouter>,
  );
  return { onRun, onAddRelationship };
}

const openTab = (name: "Overview" | "Keys" | "Relationships" | "Traceability") => userEvent.click(screen.getByRole("tab", { name }));

describe("EntityEditor", () => {
  it("renders nothing for an entity that is not in the model", () => {
    const { container } = render(
      <EntityEditor content={dmContent()} entityId="gone" readOnly={false} onRun={vi.fn()} onAddRelationship={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("lists the attributes in ordinal order with their key and null flags", () => {
    setup();
    const table = screen.getByRole("table", { name: "Attributes of Customer" });
    const names = within(table)
      .getAllByRole("textbox", { name: "Attribute name" })
      .map((el) => (el as HTMLInputElement).value);
    expect(names).toEqual(["id", "email"]);
    expect(screen.getByRole("checkbox", { name: "id is part of the primary key" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "email is part of the primary key" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "id may be empty" })).not.toBeChecked();
  });

  it("renames the entity once, on Enter, with the trimmed name", async () => {
    const { onRun } = setup();
    const field = screen.getByRole("textbox", { name: "Entity name" });
    await userEvent.clear(field);
    await userEvent.type(field, "  Client {Enter}");
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onRun).toHaveBeenCalledWith([{ op: "entity.update", id: "cust", name: "Client" }]);
  });

  it("sends nothing for an unchanged or empty name, and restores the old one", async () => {
    const { onRun } = setup();
    const field = screen.getByRole("textbox", { name: "Entity name" }) as HTMLInputElement;
    fireEvent.blur(field);
    await userEvent.clear(field);
    fireEvent.blur(field);
    expect(onRun).not.toHaveBeenCalled();
    expect(field.value).toBe("Customer");
  });

  it("Escape discards a draft name", async () => {
    const { onRun } = setup();
    const field = screen.getAllByRole("textbox", { name: "Attribute name" })[1] as HTMLInputElement;
    await userEvent.type(field, "_x");
    await userEvent.keyboard("{Escape}");
    expect(field.value).toBe("email");
    fireEvent.blur(field);
    expect(onRun).not.toHaveBeenCalled();
  });

  it("renames an attribute on blur", async () => {
    const { onRun } = setup();
    const field = screen.getAllByRole("textbox", { name: "Attribute name" })[1];
    await userEvent.type(field, "_address");
    fireEvent.blur(field);
    expect(onRun).toHaveBeenCalledWith([{ op: "attribute.update", id: "c-email", name: "email_address" }]);
  });

  it("adds a column to the existing primary key, keeping ordinal order", async () => {
    const { onRun } = setup();
    await userEvent.click(screen.getByRole("checkbox", { name: "email is part of the primary key" }));
    expect(onRun).toHaveBeenCalledWith([
      { op: "key.set", id: "pk-c", entity_id: "cust", kind: "primary", name: "PK_Customer", members: ["c-id", "c-email"] },
    ]);
  });

  it("deletes the primary key when its last column is unticked", async () => {
    const { onRun } = setup();
    await userEvent.click(screen.getByRole("checkbox", { name: "id is part of the primary key" }));
    expect(onRun).toHaveBeenCalledWith([{ op: "key.delete", id: "pk-c" }]);
  });

  it("creates a primary key named after the entity when there is none", async () => {
    const c = dmContent();
    c.keys = c.keys.filter((k) => k.id !== "pk-c");
    const { onRun } = setup({ content: c });
    await userEvent.click(screen.getByRole("checkbox", { name: "email is part of the primary key" }));
    expect(onRun).toHaveBeenCalledWith([
      { op: "key.set", entity_id: "cust", kind: "primary", name: "PK_Customer", members: ["c-email"] },
    ]);
  });

  it("toggles nullability", async () => {
    const { onRun } = setup();
    await userEvent.click(screen.getByRole("checkbox", { name: "email may be empty" }));
    expect(onRun).toHaveBeenCalledWith([{ op: "attribute.update", id: "c-email", nullable: true }]);
  });

  it("changes the logical type", async () => {
    const { onRun } = setup();
    const select = screen.getAllByRole("combobox")[1];
    await userEvent.click(select);
    await userEvent.click(await screen.findByRole("option", { name: "money" }));
    expect(onRun).toHaveBeenCalledWith([{ op: "attribute.update", id: "c-email", logical_type: "money" }]);
  });

  it("moves attributes from each row's menu, but not past either end", async () => {
    const { onRun } = setup();
    const openMenu = async (name: string) => {
      await userEvent.click(screen.getByRole("button", { name: `Actions for ${name}` }));
      return screen.findByRole("menu");
    };
    let menu = await openMenu("id");
    expect(within(menu).getByRole("menuitem", { name: /Move up$/ })).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(within(menu).getByRole("menuitem", { name: /Move down$/ }));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    menu = await openMenu("email");
    expect(within(menu).getByRole("menuitem", { name: /Move down$/ })).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(within(menu).getByRole("menuitem", { name: /Move up$/ }));
    expect(onRun.mock.calls).toEqual([
      [[{ op: "attribute.move", id: "c-id", ordinal: 2 }]],
      [[{ op: "attribute.move", id: "c-email", ordinal: 1 }]],
    ]);
  });

  it("shows an attribute's whole name on hover, since the column may cut it", () => {
    setup();
    const names = screen.getAllByRole("textbox", { name: "Attribute name" });
    expect(names.map((n) => n.getAttribute("title"))).toEqual(["id", "email"]);
  });

  it("offers no row menu when read-only", () => {
    setup({ readOnly: true });
    expect(screen.getByRole("button", { name: "Actions for id" })).toBeDisabled();
  });

  it("adds, deletes and relates", async () => {
    const { onRun, onAddRelationship } = setup();
    await userEvent.click(screen.getByRole("button", { name: /Add attribute$/ }));
    await userEvent.click(screen.getByRole("button", { name: "Actions for id" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Delete attribute$/ }));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await openTab("Overview");
    await userEvent.click(screen.getByRole("button", { name: /Delete entity$/ }));
    await openTab("Relationships");
    await userEvent.click(screen.getByRole("button", { name: /Add relationship$/ }));
    expect(onRun.mock.calls).toEqual([
      [[{ op: "attribute.create", entity_id: "cust", name: "attribute_3", logical_type: "text", nullable: true }]],
      [[{ op: "attribute.delete", id: "c-id" }]],
      [[{ op: "entity.delete", id: "cust", cascade: true }]],
    ]);
    expect(onAddRelationship).toHaveBeenCalledWith("cust");
  });

  it("lists the entity's traces to cards", async () => {
    const c = dmContent({
      traces: [
        { id: "t1", entity_id: "cust", card_id: "k1", mapping_kind: "realizes_concept", rationale: null, card: { id: "k1", type: "DataObject", name: "Customer data" } },
        { id: "t2", entity_id: "ord", card_id: "k2", mapping_kind: "stored_in", rationale: null },
      ],
    });
    setup({ content: c });
    await openTab("Traceability");
    const link = screen.getByRole("link", { name: "Customer data" });
    expect(link).toHaveAttribute("href", "/cards/k1");
    expect(link.parentElement).toHaveTextContent("Customer data · realizes");
    expect(screen.queryByText(/stored in/)).not.toBeInTheDocument();
    expect(screen.queryByText("Not linked to any inventory card.")).not.toBeInTheDocument();
  });

  it("removes a link, and says when there is none", async () => {
    const c = dmContent({
      traces: [{ id: "t1", entity_id: "cust", card_id: "k1", mapping_kind: "described_by", rationale: null, card: { id: "k1", type: "DataObject", name: "Customer data" } }],
    });
    const { onRun } = setup({ content: c });
    await openTab("Traceability");
    expect(screen.getByText(/described by/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove the link to Customer data" }));
    expect(onRun).toHaveBeenCalledWith([{ op: "trace.delete", id: "t1" }]);
  });

  it("links to a card through the link dialog", async () => {
    const { onRun } = setup();
    await openTab("Traceability");
    expect(within(screen.getByRole("tabpanel")).getByText("Not linked to any inventory card.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Link to card$/ }));
    const dialog = await screen.findByRole("dialog", { name: "Link to card" });
    expect(dialog).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onRun).not.toHaveBeenCalled();
  });

  it("disables every control when read-only", async () => {
    setup({ readOnly: true });
    expect(screen.getByRole("textbox", { name: "Entity name" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Add attribute$/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "id is part of the primary key" })).toBeDisabled();
    await openTab("Overview");
    expect(screen.getByRole("textbox", { name: "Description" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Delete entity$/ })).toBeDisabled();
    await openTab("Relationships");
    expect(screen.getByRole("button", { name: /Add relationship$/ })).toBeDisabled();
    await openTab("Traceability");
    expect(screen.getByRole("button", { name: /Link to card$/ })).toBeDisabled();
  });

  it("lists the entity's alternate keys with their members, and adds one through the key sheet", async () => {
    const { onRun } = setup();
    await openTab("Keys");
    const list = screen.getByRole("list", { name: "Alternate keys" });
    expect(within(list).getByText("AK_email (email)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Add alternate key$/ }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("combobox", { name: "Add an attribute" }));
    await userEvent.click(await screen.findByRole("option", { name: /^id ·/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(onRun).toHaveBeenCalledWith([
      expect.objectContaining({ op: "key.set", entity_id: "cust", kind: "alternate", members: ["c-id"] }),
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("edits and deletes an alternate key no relationship uses", async () => {
    const { onRun } = setup();
    await openTab("Keys");
    await userEvent.click(screen.getByRole("button", { name: "Edit key AK_email" }));
    expect(await screen.findByRole("heading", { name: "Edit alternate key" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete key AK_email" }));
    expect(onRun).toHaveBeenCalledWith([{ op: "key.delete", id: "ak-c" }]);
  });

  it("a key a relationship references cannot be deleted, and says which one uses it", async () => {
    const c = dmContent();
    c.relationships[0] = { ...c.relationships[0], name: "emails", referenced_key_id: "ak-c" };
    setup({ content: c });
    await openTab("Keys");
    expect(screen.getByRole("button", { name: "Delete key AK_email" })).toBeDisabled();
    await userEvent.hover(screen.getByRole("button", { name: "Delete key AK_email" }).parentElement!);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Used by emails");
  });

  it("says when there are no alternate keys, and read-only offers no key edits", async () => {
    const c = dmContent({ keys: dmContent().keys.filter((k) => k.kind === "primary") });
    setup({ content: c, readOnly: true });
    await openTab("Keys");
    expect(screen.getByText("No alternate keys.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add alternate key$/ })).toBeDisabled();
  });

  it("shows a nullability the source did not report as neither ticked nor clear, and a click decides it", async () => {
    const content = dmContent();
    content.attributes = content.attributes.map((a) =>
      a.id === "c-email"
        ? { ...a, nullable: true, nullable_known: false, native_type: "varchar(320)" }
        : a.id === "c-id"
          ? { ...a, logical_type: "unmapped", native_type: "geography" }
          : a,
    );
    const { onRun } = setup({ content });
    const box = screen.getByRole("checkbox", { name: "email may be empty" });
    expect(box).not.toBeChecked();
    expect(box).toHaveAttribute("data-indeterminate", "true");
    const known = screen.getByRole("checkbox", { name: "id may be empty" });
    expect(known).toHaveAttribute("data-indeterminate", "false");
    // An unmapped type is shown with its native text, and cannot be picked back.
    expect(screen.getAllByText("unmapped (geography)").length).toBeGreaterThan(0);
    await userEvent.click(box);
    expect(onRun).toHaveBeenCalledWith([{ op: "attribute.update", id: "c-email", nullable: true }]);
  });
  it("retains a failed rename and retries the same draft", async () => {
    const onRun = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const dirty = vi.fn();
    render(<MemoryRouter><EntityEditor content={dmContent()} entityId="cust" readOnly={false}
      onRun={onRun} onDirtyChange={dirty} onAddRelationship={vi.fn()} /></MemoryRouter>);
    const field = screen.getByRole("textbox", { name: "Entity name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Client{Enter}");
    expect(await screen.findByText("Save failed — draft retained")).toBeInTheDocument();
    expect(field).toHaveValue("Client");
    expect(dirty).toHaveBeenLastCalledWith(true);
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(onRun).toHaveBeenCalledTimes(2);
    expect(onRun.mock.calls[1]).toEqual(onRun.mock.calls[0]);
    await waitFor(() => expect(dirty).toHaveBeenLastCalledWith(false));
  });

  it("retains an in-progress draft when the server refreshes", async () => {
    const props = { entityId: "cust", readOnly: false, onRun: vi.fn(), onAddRelationship: vi.fn() };
    const { rerender } = render(<MemoryRouter><EntityEditor {...props} content={dmContent()} /></MemoryRouter>);
    const field = screen.getByRole("textbox", { name: "Entity name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Local draft");
    const updated = dmContent();
    updated.entities = updated.entities.map((e) => e.id === "cust" ? { ...e, name: "Server name" } : e);
    rerender(<MemoryRouter><EntityEditor {...props} content={updated} /></MemoryRouter>);
    expect(field).toHaveValue("Local draft");
    await userEvent.keyboard("{Escape}");
    expect(field).toHaveValue("Server name");
    expect(props.onRun).not.toHaveBeenCalled();
  });

  it("filters attributes without discarding a hidden field draft", async () => {
    setup();
    await userEvent.type(screen.getByRole("textbox", { name: "Find attribute" }), "email");
    const table = screen.getByRole("table", { name: "Attributes of Customer" });
    // A hidden row keeps its field, and with it an unsaved draft.
    const shown = within(table)
      .getAllByRole("textbox", { name: "Attribute name" })
      .filter((field) => restingStyle(field.closest("tr")!).style.display !== "none");
    expect(shown).toHaveLength(1);
    expect(shown[0]).toHaveValue("email");
  });

  it("shows physical columns with native types separate from editable logical mappings", async () => {
    const c = dmContent();
    c.kind = "physical";
    c.entities[0] = { ...c.entities[0], namespace: "sales", source_ref: { fqn: "warehouse.sales.Customer" } };
    c.attributes = c.attributes.map((a) => a.id === "c-email" ? { ...a, native_type: "varchar(255)", physical: { length: 255 } } : a);
    const onRun = vi.fn();
    render(<MemoryRouter><EntityEditor content={c} entityId="cust" readOnly={false} onRun={onRun} onAddRelationship={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("textbox", { name: "Table name" })).toHaveValue("Customer");
    expect(screen.getByRole("table", { name: "Columns of Customer" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Logical mapping" })).toBeInTheDocument();
    expect(screen.getByText("varchar(255)")).toBeInTheDocument();
    expect(screen.getByText("Not recorded")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Details of email" }));
    expect(screen.getByRole("textbox", { name: "Native database type" })).toHaveValue("varchar(255)");
    expect(screen.getByRole("textbox", { name: "Length" })).toHaveValue("255");
    expect(screen.getByRole("button", { name: /Add column$/ })).toBeEnabled();
    expect(onRun).not.toHaveBeenCalled();
  });

});


describe("EntityEditor — cross-model links (assessment F04)", () => {
  const linked = (over: Partial<DmContent> = {}) =>
    dmContent({
      links: [
        {
          id: "lk1",
          entity_id: "cust",
          to_model_id: "cm",
          to_entity_id: "c-cust",
          kind: "refines",
          to_revision_number: 2,
          to_entity_name: "Customer concept",
          to_model: { id: "cm", name: "Sales Conceptual", kind: "conceptual" },
        },
      ],
      ...over,
    });

  it("lists this entity's links and removes one with link.delete", async () => {
    const { onRun } = setup({ content: linked() });
    await openTab("Traceability");
    const block = screen.getByTestId("dm-cross-model-links");
    expect(within(block).getByText("Customer concept")).toBeInTheDocument();
    expect(within(block).getByText(/Published revision 2/)).toBeInTheDocument();
    await userEvent.click(within(block).getByRole("button", { name: "Remove the cross-model link to Customer concept" }));
    expect(onRun).toHaveBeenCalledWith([{ op: "link.delete", id: "lk1" }]);
  });

  it("offers 'Refines a concept…' on a logical entity and 'Implements…' on a physical one", async () => {
    setup();
    await openTab("Traceability");
    expect(screen.getByRole("button", { name: /Refines a concept…/ })).toBeEnabled();
    expect(screen.getByText("This entity does not refine a concept yet.")).toBeInTheDocument();
  });

  it("offers 'Implements…' on a physical table", async () => {
    setup({ content: dmContent({ kind: "physical" }) });
    await openTab("Traceability");
    expect(screen.getByRole("button", { name: /Implements…/ })).toBeInTheDocument();
  });

  it("keeps a published revision read-only", async () => {
    setup({ content: linked(), readOnly: true });
    await openTab("Traceability");
    expect(screen.getByRole("button", { name: /Refines a concept…/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove the cross-model link to Customer concept" })).toBeDisabled();
  });

  it("offers no authoring on a conceptual model", () => {
    setup({ content: dmContent({ kind: "conceptual" }) });
    expect(screen.queryByTestId("dm-cross-model-links")).not.toBeInTheDocument();
  });
});

describe("EntityEditor — physical design", () => {
  const physical = (over: Partial<DmContent["entities"][number]> = {}) => {
    const c = dmContent({ kind: "physical" });
    c.entities[0] = { ...c.entities[0], namespace: "sales", ...over };
    return c;
  };
  const renderTable = (content: DmContent, observed = false) => {
    const onRun = vi.fn().mockResolvedValue(true);
    render(<MemoryRouter><EntityEditor content={content} entityId="cust" readOnly={false} observed={observed} onRun={onRun} onAddRelationship={vi.fn()} /></MemoryRouter>);
    return onRun;
  };

  it("sets and clears a designed column's technical properties, one command each", async () => {
    const c = physical();
    c.attributes = c.attributes.map((a) => (a.id === "c-email" ? { ...a, native_type: "varchar", physical: { length: 320 } } : a));
    const onRun = renderTable(c);
    await userEvent.click(screen.getByRole("button", { name: "Details of id" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Native database type" }), "bigint{Enter}");
    await waitFor(() => expect(onRun).toHaveBeenLastCalledWith([{ op: "attribute.update", id: "c-id", native_type: "bigint" }]));
    await userEvent.type(screen.getByRole("textbox", { name: "Precision" }), "1x9{Enter}");
    // Digits only.
    await waitFor(() => expect(onRun).toHaveBeenLastCalledWith([{ op: "attribute.update", id: "c-id", precision: 19 }]));
    await userEvent.click(screen.getByRole("button", { name: "Details of id" }));
    await userEvent.click(screen.getByRole("button", { name: "Details of email" }));
    await userEvent.clear(screen.getByRole("textbox", { name: "Length" }));
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(onRun).toHaveBeenLastCalledWith([{ op: "attribute.update", id: "c-email", length: null }]));
  });

  it("edits the schema and the description of a designed table", async () => {
    const onRun = renderTable(physical());
    await openTab("Overview");
    const schema = screen.getByRole("textbox", { name: "Schema" });
    await userEvent.clear(schema);
    await userEvent.type(schema, "crm{Enter}");
    await waitFor(() => expect(onRun).toHaveBeenLastCalledWith([{ op: "entity.update", id: "cust", namespace: "crm" }]));
    const description = screen.getByRole("textbox", { name: "Description" });
    await userEvent.type(description, "People who buy");
    fireEvent.blur(description);
    await waitFor(() => expect(onRun).toHaveBeenLastCalledWith([{ op: "entity.update", id: "cust", definition: "People who buy" }]));
  });

  it("keeps what a source reported read-only, and leaves the model's own notes editable", async () => {
    renderTable(physical({ source_ref: { fqn: "svc.db.sales.Customer" } }), true);
    expect(screen.getByTestId("dm-observed-note")).toHaveTextContent("Read from the source database");
    expect(screen.getByRole("textbox", { name: "Table name" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Add column$/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "id is part of the primary key" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Details of id" }));
    expect(screen.getByRole("textbox", { name: "Native database type" })).toBeDisabled();
    expect(within(screen.getByRole("tabpanel")).getByRole("textbox", { name: "Description" })).toBeEnabled();
    await openTab("Keys");
    expect(screen.getByRole("button", { name: "Delete key AK_email" })).toBeDisabled();
    await openTab("Overview");
    expect(screen.getByRole("textbox", { name: "Schema" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Description" })).toBeEnabled();
  });

  it("a table the model itself added to an observed model stays editable", () => {
    renderTable(physical(), true);
    expect(screen.queryByTestId("dm-observed-note")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Table name" })).toBeEnabled();
  });

  it("the Keys tab leads to where the primary key is chosen", async () => {
    setup();
    await openTab("Keys");
    expect(within(screen.getByRole("tabpanel")).getByText("PK_Customer (id)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Choose it in the list of attributes" }));
    expect(screen.getByRole("tab", { name: "Attributes (2)" })).toHaveAttribute("aria-selected", "true");
  });
});
