import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/api/cardsByIds", () => ({
  fetchCardsByIdsLenient: vi.fn(async (ids: string[]) => ({
    cards: ids.map((id) => ({ id, name: `Card ${id}`, type: "Application" })),
  })),
}));
vi.mock("@/components/CardMultiPicker", () => ({
  default: ({ open, onChange }: { open: boolean; onChange: (ids: string[], cards: unknown[]) => void }) =>
    open ? <button onClick={() => onChange(["a", "b"], [{ id: "b", name: "Picked B" }])}>stub-apply</button> : null,
}));

import LinkedCardsField from "./LinkedCardsField";

describe("LinkedCardsField", () => {
  it("names the linked cards and says they are not placed on the canvas", async () => {
    const onChange = vi.fn();
    render(<LinkedCardsField value={["a", "b"]} onChange={onChange} />);
    const chip = await screen.findByText("Card a");
    expect(screen.getByText(/does not place them on the canvas/)).toBeInTheDocument();
    await userEvent.click(chip.closest(".MuiChip-root")!.querySelector("svg")!);
    expect(onChange).toHaveBeenCalledWith(["b"]);
  });

  it("chooses cards in the shared picker", async () => {
    const onChange = vi.fn();
    render(<LinkedCardsField value={[]} onChange={onChange} />);
    expect(screen.queryByText("stub-apply")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Choose cards/ }));
    await userEvent.click(screen.getByText("stub-apply"));
    expect(onChange).toHaveBeenCalledWith(["a", "b"]);
  });
});
