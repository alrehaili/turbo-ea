import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const picker = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock("@/components/CardPicker", () => ({
  default: (props: { onChange: (c: { id: string; name: string; type: string } | null) => void; label: string }) => {
    picker.props = props;
    return (
      <button type="button" onClick={() => props.onChange({ id: "k1", name: "Customer data", type: "DataObject" })}>
        {props.label}
      </button>
    );
  },
}));

import LinkCardDialog from "./LinkCardDialog";

function setup() {
  const onApply = vi.fn();
  const onClose = vi.fn();
  render(<LinkCardDialog open entityId="e1" linkedCardIds={["k0"]} onClose={onClose} onApply={onApply} />);
  return { onApply, onClose };
}

describe("LinkCardDialog", () => {
  it("hides the cards already linked and needs a card before linking", async () => {
    const { onApply } = setup();
    expect(picker.props!.excludeIds).toEqual(["k0"]);
    const link = screen.getByRole("button", { name: "Link" });
    expect(link).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Card" }));
    await userEvent.click(link);
    expect(onApply).toHaveBeenCalledWith([
      { op: "trace.create", entity_id: "e1", card_id: "k1", mapping_kind: "realizes_concept", rationale: null },
    ]);
  });

  it("sends the chosen link type and the trimmed reason", async () => {
    const { onApply } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Card" }));
    await userEvent.click(screen.getByRole("combobox", { name: "Link type" }));
    await userEvent.click(await screen.findByRole("option", { name: "stored in" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Why (optional)" }), "  the CRM table ");
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(onApply.mock.calls[0][0][0]).toMatchObject({ mapping_kind: "stored_in", rationale: "the CRM table" });
  });

  it("closes on Cancel", async () => {
    const { onClose, onApply } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });
});
