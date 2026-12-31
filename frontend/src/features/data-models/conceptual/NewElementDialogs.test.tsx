import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DmContent } from "@/types";
import { NewConceptDialog, NewGroupDialog } from "./NewElementDialogs";

const content = {
  entities: [{ id: "a", name: "Supplier", group_id: "g" }, { id: "b", name: "Contract", group_id: null }],
  groups: [{ id: "g", name: "Supply" }],
} as unknown as DmContent;

it("refuses a group name already used, whatever its case", async () => {
  const onCreate = vi.fn();
  render(<NewGroupDialog content={content} onClose={vi.fn()} onCreate={onCreate} />);
  await userEvent.type(screen.getByRole("textbox", { name: /^Name/ }), " SUPPLY {Enter}");
  expect(screen.getByText("This model already has a group with this name.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Create group" })).toBeDisabled();
  expect(onCreate).not.toHaveBeenCalled();
});

it("keeps what was typed and says so when the server refuses", async () => {
  const onCreate = vi.fn().mockResolvedValue(false), onClose = vi.fn();
  render(<NewConceptDialog content={content} onClose={onClose} onCreate={onCreate} />);
  await userEvent.type(screen.getByRole("textbox", { name: /^Name/ }), "  Invoice ");
  await userEvent.click(screen.getByRole("button", { name: "Create concept" }));
  expect(await screen.findByText(/It could not be saved/)).toBeInTheDocument();
  expect(onCreate).toHaveBeenCalledWith({ name: "Invoice", definition: null, group_id: null });
  expect(screen.getByRole("textbox", { name: /^Name/ })).toHaveValue("  Invoice ");
  expect(onClose).not.toHaveBeenCalled();
});
