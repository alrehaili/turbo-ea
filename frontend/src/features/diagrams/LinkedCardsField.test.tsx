import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/cardsByIds", () => ({
  fetchCardsByIdsLenient: vi.fn(async (ids: string[]) => ({
    cards: ids.map((id) => ({ id, name: `Card ${id}`, type: "Application" })),
  })),
}));
interface PickerProps {
  open: boolean;
  title: string;
  helperText: string;
  value: string[];
  initialOptions: { id: string; name: string }[];
  applyLabel: (count: number) => string;
  onClose: () => void;
  onChange: (ids: string[], cards: unknown[]) => void;
}
const picker = vi.hoisted(() => ({ props: {} as unknown }));
vi.mock("@/components/CardMultiPicker", () => ({
  default: (props: PickerProps) => {
    picker.props = props;
    return props.open ? (
      <button onClick={() => props.onChange(["a", "b"], [{ id: "b", name: "Picked B" }])}>stub-apply</button>
    ) : null;
  },
}));

import { fetchCardsByIdsLenient } from "@/api/cardsByIds";
import LinkedCardsField from "./LinkedCardsField";

const pickerProps = () => picker.props as PickerProps;
const asked = () => vi.mocked(fetchCardsByIdsLenient).mock.calls.map(([ids]) => ids);

// In braces: Vitest would call a returned mock as the test's cleanup.
beforeEach(() => {
  vi.mocked(fetchCardsByIdsLenient).mockClear();
});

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

  it("is one named group and tells the picker what the choice means", async () => {
    render(<LinkedCardsField value={["a"]} onChange={vi.fn()} />);
    expect(screen.getByRole("group", { name: "Related Inventory cards" })).toBeInTheDocument();
    expect(screen.getByText("Related Inventory cards")).toBeInTheDocument();
    // A card whose name is still on its way is no option yet.
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(pickerProps().initialOptions).toEqual([]);
    await screen.findByText("Card a");
    expect(pickerProps()).toMatchObject({
      title: "Related Inventory cards",
      helperText: expect.stringContaining("does not place them on the canvas"),
      value: ["a"],
      initialOptions: [{ id: "a", name: "Card a" }],
    });
    expect(pickerProps().applyLabel(3)).toBe("Link selected (3)");
  });

  it("asks only for the cards it cannot name, and for none without links", async () => {
    const { rerender } = render(<LinkedCardsField value={[]} onChange={vi.fn()} />);
    expect(asked()).toEqual([]);
    rerender(<LinkedCardsField value={["a", "b"]} onChange={vi.fn()} />);
    await screen.findByText("Card b");
    expect(asked()).toEqual([["a", "b"]]);
    expect(vi.mocked(fetchCardsByIdsLenient).mock.calls[0][1]).toEqual({ signal: expect.any(AbortSignal) });
    rerender(<LinkedCardsField value={["a", "c"]} onChange={vi.fn()} />);
    await screen.findByText("Card c");
    expect(asked()).toEqual([["a", "b"], ["c"]]);
    expect(screen.getByText("Card a")).toBeInTheDocument();
  });

  it("names a picked card without asking for it", async () => {
    const { rerender } = render(<LinkedCardsField value={["a"]} onChange={vi.fn()} />);
    await screen.findByText("Card a");
    await userEvent.click(screen.getByRole("button", { name: /Choose cards/ }));
    await userEvent.click(screen.getByText("stub-apply"));
    rerender(<LinkedCardsField value={["a", "b"]} onChange={vi.fn()} />);
    expect(screen.getByText("Picked B")).toBeInTheDocument();
    expect(screen.getByText("Card a")).toBeInTheDocument();
    expect(asked()).toEqual([["a"]]);
  });

  it("closes the picker when it says so", async () => {
    render(<LinkedCardsField value={[]} onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Choose cards/ }));
    expect(screen.getByText("stub-apply")).toBeInTheDocument();
    act(() => pickerProps().onClose());
    await waitFor(() => expect(screen.queryByText("stub-apply")).toBeNull());
  });
});
