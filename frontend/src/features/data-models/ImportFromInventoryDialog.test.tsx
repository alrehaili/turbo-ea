import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { dmContent } from "@/test/fixtures/dataModel";
import type { DmContent } from "@/types";
import type { ImportPlan } from "./inventoryImport";

const picker = vi.hoisted(() => ({
  props: null as null | { types?: string; onChange: (ids: string[], picked: { id: string; name: string; type: string }[]) => void; onClose: () => void },
}));
vi.mock("@/components/CardMultiPicker", () => ({
  default: (props: NonNullable<typeof picker.props>) => {
    picker.props = props;
    return <div role="dialog" aria-label="card picker" />;
  },
}));
vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, api: { post: vi.fn() } };
});

import { api } from "@/api/client";
import ImportFromInventoryDialog from "./ImportFromInventoryDialog";

const PROPOSAL = [
  {
    card: { id: "k-prod", type: "DataObject", name: "Product", description: "Something sold" },
    attributes: [
      { card_id: "k-sku", name: "sku", description: null },
      { card_id: "k-price", name: "price", description: null },
    ],
  },
  { card: { id: "k-cust", type: "DataObject", name: "Customer", description: null }, attributes: [] },
];

function setup(content: DmContent = dmContent(), applied = true) {
  const onApply = vi.fn<(plan: ImportPlan) => Promise<boolean>>().mockResolvedValue(applied);
  const onClose = vi.fn();
  const view = render(<ImportFromInventoryDialog open modelId="m1" content={content} onClose={onClose} onApply={onApply} />);
  return { onApply, onClose, view };
}

async function pickCards(ids = ["k-prod", "k-cust"]) {
  await waitFor(() => expect(picker.props).not.toBeNull());
  // As the real picker does on Apply: report the picks, then close itself.
  const { onChange, onClose } = picker.props!;
  act(() => {
    onChange(ids, ids.map((id) => ({ id, name: id, type: "DataObject" })));
    onClose();
  });
  return screen.findByRole("dialog", { name: "Import from inventory" });
}

beforeEach(() => {
  picker.props = null;
  vi.mocked(api.post).mockReset().mockResolvedValue(PROPOSAL);
});

describe("ImportFromInventoryDialog", () => {
  it("renders nothing while closed", () => {
    const { container } = render(
      <ImportFromInventoryDialog open={false} modelId="m1" content={dmContent()} onClose={vi.fn()} onApply={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("opens the card picker on data objects first", async () => {
    setup();
    await waitFor(() => expect(picker.props?.types).toBe("DataObject"));
    expect(api.post).not.toHaveBeenCalled();
  });

  it("cancelling the picker closes without asking the server", async () => {
    const { onClose } = setup();
    await waitFor(() => expect(picker.props).not.toBeNull());
    act(() => picker.props!.onClose());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("applying an empty pick closes once, without asking the server", async () => {
    const { onClose } = setup();
    await waitFor(() => expect(picker.props).not.toBeNull());
    const { onChange, onClose: pickerClose } = picker.props!;
    act(() => {
      onChange([], []);
      pickerClose();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("stays open on the preview after the picker closes itself on Apply", async () => {
    const { onClose } = setup();
    const dialog = await pickCards(["k-prod"]);
    const names = await within(dialog).findAllByRole("textbox", { name: "Entity name" });
    expect(names[0]).toHaveValue("Product");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("drops a proposal that arrives after the dialog was closed", async () => {
    let answer: (v: unknown) => void = () => {};
    vi.mocked(api.post).mockReturnValueOnce(new Promise((r) => (answer = r)) as never);
    const { onClose, view } = setup();
    const dialog = await pickCards(["k-prod"]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => answer(PROPOSAL));
    // Opened again: the picker, not the stale preview.
    view.rerender(<ImportFromInventoryDialog open modelId="m1" content={dmContent()} onClose={onClose} onApply={vi.fn()} />);
    expect(screen.queryByRole("dialog", { name: "Import from inventory" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "card picker" })).toBeInTheDocument();
  });

  it("previews the picked cards, flags a taken name, and imports the reviewed choices", async () => {
    const { onApply, onClose } = setup();
    const dialog = await pickCards();
    expect(api.post).toHaveBeenCalledWith("/data-models/m1/inventory-proposal", { card_ids: ["k-prod", "k-cust"] });
    const names = await within(dialog).findAllByRole("textbox", { name: "Entity name" });
    expect(names.map((n) => (n as HTMLInputElement).value)).toEqual(["Product", "Customer"]);
    // Customer already exists in the model.
    expect(within(dialog).getByText("This name is already used in the model or in this import.")).toBeInTheDocument();
    expect(within(dialog).getByText(/No data attributes are linked to this card/)).toBeInTheDocument();
    const importButton = within(dialog).getByRole("button", { name: "Import 2 entities" });
    expect(importButton).toBeDisabled();

    await userEvent.clear(names[1]);
    expect(importButton).toBeDisabled(); // blank
    await userEvent.type(names[1], "Buyer");
    expect(importButton).toBeEnabled();

    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Import price" }));
    await userEvent.click(within(dialog).getByRole("combobox", { name: "Type of sku" }));
    await userEvent.click(await screen.findByRole("option", { name: "integer" }));
    await userEvent.click(within(dialog).getByRole("checkbox", { name: /identifier column/ }));
    await userEvent.click(importButton);

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const plan = onApply.mock.calls[0][0];
    expect(plan.entityIds).toHaveLength(2);
    expect(plan.ops.map((o) => [o.op, o.name ?? o.card_id ?? null])).toEqual([
      ["entity.create", "Product"],
      ["attribute.create", "sku"],
      ["trace.create", "k-prod"],
      ["entity.create", "Buyer"],
      ["trace.create", "k-cust"],
    ]);
    expect(plan.ops[1]).toMatchObject({ logical_type: "integer" });
  });

  it("a blank kept column blocks the import, a dropped one does not", async () => {
    vi.mocked(api.post).mockResolvedValue([PROPOSAL[0]]);
    setup();
    const dialog = await pickCards(["k-prod"]);
    const columns = await within(dialog).findAllByRole("textbox", { name: "Attribute name" });
    await userEvent.clear(columns[0]);
    const importButton = within(dialog).getByRole("button", { name: /^Import/ });
    expect(importButton).toBeDisabled();
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Import" }));
    expect(importButton).toBeEnabled();
  });

  it("says when a card is already linked to an entity", async () => {
    const c = dmContent({
      traces: [{ id: "t", entity_id: "ord", card_id: "k-prod", mapping_kind: "realizes_concept", rationale: null }],
    });
    setup(c);
    const dialog = await pickCards();
    expect(await within(dialog).findByText("This card is already linked to the entity «Order».")).toBeInTheDocument();
  });

  it("stays open when the import is refused", async () => {
    vi.mocked(api.post).mockResolvedValue([PROPOSAL[0]]);
    const { onClose, onApply } = setup(dmContent(), false);
    const dialog = await pickCards(["k-prod"]);
    await userEvent.click(await within(dialog).findByRole("button", { name: /^Import/ }));
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Import from inventory" })).toBeInTheDocument();
  });

  it("shows why the preview failed, and Cancel closes", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Card not found"));
    const { onClose } = setup();
    const dialog = await pickCards();
    expect(await within(dialog).findByText("Card not found")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });
});
