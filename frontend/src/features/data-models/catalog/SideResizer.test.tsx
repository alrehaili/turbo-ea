import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import i18n from "@/i18n";
import SideResizer from "./SideResizer";

// jsdom has no PointerEvent: without one, a fired pointer event carries no clientX.
if (typeof window.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
    }
  }
  window.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

function setup(side: "start" | "end", width = 300) {
  const onResize = vi.fn();
  const onCommit = vi.fn();
  render(<SideResizer side={side} width={width} min={220} max={560} label="Resize catalog" onResize={onResize} onCommit={onCommit} />);
  return { handle: screen.getByRole("separator", { name: "Resize catalog" }), onResize, onCommit };
}

afterEach(() => vi.restoreAllMocks());

describe("SideResizer", () => {
  it("is a focusable vertical separator that reports its width and bounds", () => {
    const { handle } = setup("start");
    expect(handle).toHaveAttribute("tabindex", "0");
    expect(handle).toHaveAttribute("aria-orientation", "vertical");
    expect(handle).toHaveAttribute("aria-valuenow", "300");
    expect(handle).toHaveAttribute("aria-valuemin", "220");
    expect(handle).toHaveAttribute("aria-valuemax", "560");
  });

  it("widens a start panel when dragged toward the end, and commits once on release", () => {
    const { handle, onResize, onCommit } = setup("start");
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 140, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 150, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(350);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle, { clientX: 150, pointerId: 1 });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(350);
    // after release, moving does nothing
    fireEvent.pointerMove(handle, { clientX: 400, pointerId: 1 });
    expect(onResize).toHaveBeenCalledTimes(2);
  });

  it("widens an end panel when dragged toward the start, within the bounds", () => {
    const { handle, onResize, onCommit } = setup("end");
    fireEvent.pointerDown(handle, { clientX: 500, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 450, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(350);
    fireEvent.pointerMove(handle, { clientX: 0, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(560);
    fireEvent.pointerMove(handle, { clientX: 2000, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(220);
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onCommit).toHaveBeenCalledWith(220);
  });

  it("ignores a move or release without a drag", () => {
    const { handle, onResize, onCommit } = setup("start");
    fireEvent.pointerMove(handle, { clientX: 200 });
    fireEvent.pointerUp(handle, { clientX: 200 });
    expect(onResize).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("resizes by keyboard in steps, to the limits with Home and End", () => {
    const { handle, onResize, onCommit } = setup("start");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(onCommit).toHaveBeenLastCalledWith(320);
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onCommit).toHaveBeenLastCalledWith(280);
    fireEvent.keyDown(handle, { key: "Home" });
    expect(onCommit).toHaveBeenLastCalledWith(220);
    fireEvent.keyDown(handle, { key: "End" });
    expect(onCommit).toHaveBeenLastCalledWith(560);
    expect(onResize).toHaveBeenCalledTimes(4);
    fireEvent.keyDown(handle, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledTimes(4);
  });

  it("widens an end panel with the left arrow", () => {
    const { handle, onCommit } = setup("end");
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onCommit).toHaveBeenLastCalledWith(320);
  });

  it("mirrors in a right-to-left page", () => {
    vi.spyOn(i18n, "dir").mockReturnValue("rtl");
    const { handle, onResize, onCommit } = setup("start");
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onCommit).toHaveBeenLastCalledWith(320);
    fireEvent.pointerDown(handle, { clientX: 300, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 250, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(350);
  });
});
