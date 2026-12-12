import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { dmContent } from "@/test/fixtures/dataModel";
import type { DmContent, DmKey, DmOp } from "@/types";
import KeyDialog from "./KeyDialog";
import { relationshipsReferencing } from "./keyRefs";

/** Customer with three columns, so a key can be composite and reordered. */
function content(): DmContent {
  const c = dmContent();
  c.attributes.push({ id: "c-region", entity_id: "cust", name: "region", logical_type: "text", nullable: false, ordinal: 3, definition: null });
  return c;
}

function setup(keyToEdit?: DmKey, c: DmContent = content(), readOnly = false) {
  const onApply = vi.fn<(ops: DmOp[]) => void>();
  const onClose = vi.fn();
  render(<KeyDialog content={c} entityId="cust" keyToEdit={keyToEdit} readOnly={readOnly} onClose={onClose} onApply={onApply} />);
  return { onApply, onClose };
}

const members = () =>
  within(screen.getByRole("list", { name: "Members, in order" }))
    .queryAllByRole("listitem")
    .map((li) => li.querySelector(".MuiListItemText-primary")?.textContent);

async function addMember(name: string) {
  await userEvent.click(screen.getByRole("combobox", { name: "Add an attribute" }));
  await userEvent.click(await screen.findByRole("option", { name: new RegExp(`^${name} ·`) }));
}

describe("KeyDialog", () => {
  it("creates a composite alternate key with its members in the order chosen", async () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue("ak-new" as `${string}-${string}-${string}-${string}-${string}`);
    const { onApply } = setup();
    expect(screen.getByRole("heading", { name: "Add alternate key" })).toBeInTheDocument();
    // Customer already has one alternate key: the default name counts on.
    expect(screen.getByRole("textbox", { name: "Key name" })).toHaveValue("AK_Customer_2");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    await addMember("region");
    await addMember("email");
    expect(members()).toEqual(["1. region", "2. email"]);
    // Reorder: email first.
    await userEvent.click(screen.getByRole("button", { name: "Move email up" }));
    expect(members()).toEqual(["1. email", "2. region"]);
    expect(screen.getByRole("button", { name: "Move email up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move region down" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([
      { op: "key.set", id: "ak-new", entity_id: "cust", kind: "alternate", name: "AK_Customer_2", members: ["c-email", "c-region"] },
    ]);
    vi.mocked(crypto.randomUUID).mockRestore();
  });

  it("edits an unreferenced key: rename, move a member down, remove one", async () => {
    const c = content();
    const key: DmKey = { id: "ak-c", entity_id: "cust", kind: "alternate", name: "AK_email", members: ["c-email", "c-region"] };
    c.keys = c.keys.map((k) => (k.id === "ak-c" ? key : k));
    const { onApply } = setup(key, c);
    expect(screen.getByRole("heading", { name: "Edit alternate key" })).toBeInTheDocument();
    expect(screen.queryByTestId("dm-key-locked")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Move email down" }));
    expect(members()).toEqual(["1. region", "2. email"]);
    await userEvent.click(screen.getByRole("button", { name: "Remove region from the key" }));
    await userEvent.clear(screen.getByRole("textbox", { name: "Key name" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Key name" }), "AK_contact");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith([
      { op: "key.set", id: "ak-c", entity_id: "cust", kind: "alternate", name: "AK_contact", members: ["c-email"] },
    ]);
  });

  it("a key with no members, or no name, cannot be applied", async () => {
    setup();
    await addMember("email");
    await userEvent.clear(screen.getByRole("textbox", { name: "Key name" }));
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Key name" }), "AK");
    expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Remove email from the key" }));
    expect(screen.getByText("Add at least one attribute.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("a key a relationship references keeps its members: only the name can change", async () => {
    const c = content();
    c.relationships.push({
      ...c.relationships[0],
      id: "by-email",
      name: "contacted by",
      referenced_key_id: "ak-c",
      fk: [{ child_attribute_id: "o-cust", parent_attribute_id: "c-email" }],
    });
    const key = c.keys.find((k) => k.id === "ak-c")!;
    expect(relationshipsReferencing(c, "ak-c").map((r) => r.id)).toEqual(["by-email"]);
    const { onApply } = setup(key, c);
    expect(screen.getByTestId("dm-key-locked")).toHaveTextContent("Used by contacted by.");
    expect(screen.getByRole("button", { name: "Remove email from the key" })).toBeDisabled();
    expect(screen.queryByRole("combobox", { name: "Add an attribute" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Key name" }), "2");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply.mock.calls[0][0][0]).toMatchObject({ name: "AK_email2", members: ["c-email"] });
  });

  it("read-only cannot apply", () => {
    setup(dmContent().keys.find((k) => k.id === "ak-c"), content(), true);
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });
});
