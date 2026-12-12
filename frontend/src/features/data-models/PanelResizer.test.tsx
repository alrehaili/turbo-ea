import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import i18n from "@/i18n";
import PanelResizer from "./PanelResizer";
import { PANEL_MAX_WIDTH, PANEL_MIN_WIDTH } from "./panelPrefs";

// jsdom has no PointerEvent, so fireEvent.pointer* would drop clientX.
beforeAll(() => {
  if (!("PointerEvent" in window)) {
    class PointerEventShim extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    }
    Object.defineProperty(window, "PointerEvent", { value: PointerEventShim, configurable: true });
  }
});

function setup(width = 500) {
  const onResize = vi.fn();
  const onCommit = vi.fn();
  render(<PanelResizer width={width} onResize={onResize} onCommit={onCommit} />);
  return { onResize, onCommit, handle: screen.getByRole("separator") };
}

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe("PanelResizer", () => {
  it("is a focusable vertical separator that reports the width and its limits", () => {
    const { handle } = setup(500);
    expect(handle).toHaveAccessibleName("Resize the side panel");
    expect(handle).toHaveAttribute("tabindex", "0");
    expect(handle).toHaveAttribute("aria-orientation", "vertical");
    expect(handle).toHaveAttribute("aria-valuenow", "500");
    expect(handle).toHaveAttribute("aria-valuemin", String(PANEL_MIN_WIDTH));
    expect(handle).toHaveAttribute("aria-valuemax", String(PANEL_MAX_WIDTH));
  });

  it("dragging toward the canvas widens the panel, and the drop is what is kept", () => {
    const { handle, onResize, onCommit } = setup(500);
    fireEvent.pointerDown(handle, { clientX: 800, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 760, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 700, pointerId: 1 });
    expect(onResize.mock.calls).toEqual([[540], [600]]);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle, { clientX: 700, pointerId: 1 });
    expect(onCommit).toHaveBeenCalledWith(600);
    // A move after the drop changes nothing.
    fireEvent.pointerMove(handle, { clientX: 100, pointerId: 1 });
    expect(onResize).toHaveBeenCalledTimes(2);
  });

  it("never drags past the limits", () => {
    const { handle, onResize } = setup(500);
    fireEvent.pointerDown(handle, { clientX: 800, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 2000, pointerId: 1 });
    expect(onResize.mock.calls).toEqual([[PANEL_MAX_WIDTH], [PANEL_MIN_WIDTH]]);
  });

  it("resizes from the keyboard: arrows step, Home and End jump to the limits", () => {
    const { handle, onResize, onCommit } = setup(500);
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "Home" });
    fireEvent.keyDown(handle, { key: "End" });
    fireEvent.keyDown(handle, { key: "a" });
    expect(onResize.mock.calls).toEqual([[520], [480], [PANEL_MIN_WIDTH], [PANEL_MAX_WIDTH]]);
    expect(onCommit.mock.calls).toEqual(onResize.mock.calls);
  });

  it("in a right-to-left page the panel is on the left, so both directions flip", async () => {
    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    const { handle, onResize } = setup(500);
    fireEvent.pointerDown(handle, { clientX: 400, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 450, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 450, pointerId: 1 });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onResize.mock.calls).toEqual([[550], [520], [480]]);
  });

  it("a tight window caps it: never wider than the room the canvas leaves", () => {
    const onResize = vi.fn();
    const onCommit = vi.fn();
    render(<PanelResizer width={330} max={354} onResize={onResize} onCommit={onCommit} />);
    const handle = screen.getByRole("separator");
    expect(handle).toHaveAttribute("aria-valuemax", "354");
    expect(handle).toHaveAttribute("aria-valuemin", "354");
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    fireEvent.keyDown(handle, { key: "End" });
    expect(onResize.mock.calls).toEqual([[354], [354]]);
  });

  it("a room narrower than the usual minimum lowers the minimum to it", () => {
    const onResize = vi.fn();
    render(<PanelResizer width={300} max={300} onResize={onResize} onCommit={vi.fn()} />);
    const handle = screen.getByRole("separator");
    expect(handle).toHaveAttribute("aria-valuemin", "300");
    fireEvent.keyDown(handle, { key: "Home" });
    fireEvent.pointerDown(handle, { clientX: 800, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, pointerId: 1 });
    expect(onResize.mock.calls).toEqual([[300], [300]]);
  });

  it("a cap above the usual maximum changes nothing", () => {
    const onResize = vi.fn();
    render(<PanelResizer width={500} max={2000} onResize={onResize} onCommit={vi.fn()} />);
    fireEvent.keyDown(screen.getByRole("separator"), { key: "End" });
    expect(onResize).toHaveBeenCalledWith(PANEL_MAX_WIDTH);
  });
});
