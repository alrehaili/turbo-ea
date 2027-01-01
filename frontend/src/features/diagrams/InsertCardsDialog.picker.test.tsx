/** What the editor's insert dialog asks of the shared picker, and what it hands the canvas. */
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const APP = vi.hoisted(() => ({ key: "Application", label: "Application", color: "#0f7eb5" }));
vi.mock("@/hooks/useMetamodel", () => {
  const types = [APP];
  return { useMetamodel: () => ({ types }) };
});

interface PickerProps {
  title: string;
  helperText?: string;
  lockedIds?: ReadonlySet<string>;
  lockedLabel?: string;
  footer: ReactNode;
  value: string[];
  applyLabel: (count: number) => string;
  onChange: (ids: string[], cards: unknown[]) => void;
}
const picker = vi.hoisted(() => ({ props: {} as unknown }));
vi.mock("@/components/CardMultiPicker", () => ({
  default: (props: PickerProps) => {
    picker.props = props;
    return <div>{props.footer}</div>;
  },
}));

import InsertCardsDialog from "./InsertCardsDialog";

const props = () => picker.props as PickerProps;
const PLACED = new Set(["on-page"]);
const CRM = { id: "a", name: "CRM", type: "Application" };
const ODD = { id: "b", name: "Odd", type: "Retired" };

function show(extra: Partial<React.ComponentProps<typeof InsertCardsDialog>> = {}) {
  const onInsert = vi.fn();
  const element = (open: boolean) => (
    <InsertCardsDialog open={open} onClose={vi.fn()} onInsert={onInsert} placedCardIds={PLACED} {...extra} />
  );
  const { rerender } = render(element(true));
  return { onInsert, setOpen: (open: boolean) => rerender(element(open)) };
}

beforeEach(() => {
  picker.props = {};
});

describe("InsertCardsDialog", () => {
  it("says what adding does and marks the cards already on the page", () => {
    show();
    expect(props()).toMatchObject({
      title: "Add Inventory cards",
      helperText:
        "The cards are placed on this page as links to their Inventory records. No new records are created.",
      lockedLabel: "On this page",
      value: [],
    });
    expect(props().lockedIds).toBe(PLACED);
    expect(props().applyLabel(3)).toBe("Insert selected (3)");
  });

  it("locks nothing when one card is picked to link a shape to", () => {
    show({ mode: "single" });
    expect(props().title).toBe("Pick a Card");
    expect(props().helperText).toBeUndefined();
    expect(props().lockedIds).toBeUndefined();
  });

  it("hands over the picked cards, the types it knows and the wish to draw relationships", () => {
    const { onInsert } = show();
    act(() => props().onChange(["a", "b"], [CRM, ODD]));
    expect(onInsert).toHaveBeenCalledWith([CRM, ODD], new Map([["a", APP]]), { showRelations: true });
  });

  it("inserts nothing when nothing was picked", () => {
    const { onInsert } = show();
    act(() => props().onChange([], []));
    expect(onInsert).not.toHaveBeenCalled();
  });

  it("leaves the relationships out when unticked, and offers them again the next time", async () => {
    const user = userEvent.setup();
    const { onInsert, setOpen } = show();
    const box = screen.getByRole("checkbox", { name: /Also draw the relationships/ });
    expect(box).toBeChecked();
    await user.click(box);
    act(() => props().onChange(["a"], [CRM]));
    expect(onInsert).toHaveBeenLastCalledWith([CRM], expect.any(Map), { showRelations: false });

    setOpen(false);
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    setOpen(true);
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("writes the option in the size of the text around it", () => {
    show();
    expect(screen.getByText(/Also draw the relationships/)).toHaveClass("MuiTypography-body2");
  });
});
