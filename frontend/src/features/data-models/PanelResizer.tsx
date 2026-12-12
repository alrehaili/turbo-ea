/**
 * The drag handle on the side panel's inner edge. Drag it, or focus it and use
 * the arrow keys (Home / End for the limits), to change the panel's width.
 * The panel sits at the inline end, so in a right-to-left page it is on the
 * left and dragging the other way widens it.
 */
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import { PANEL_MAX_WIDTH, PANEL_MIN_WIDTH, clampPanelWidth } from "./panelPrefs";

const KEY_STEP = 20;

interface Props {
  width: number;
  /** Every change while dragging or on a key press. */
  onResize: (width: number) => void;
  /** Once, when a drag ends or after a key press: the width to remember. */
  onCommit: (width: number) => void;
}

export default function PanelResizer({ width, onResize, onCommit }: Props) {
  const { t, i18n } = useTranslation("diagrams");
  const rtl = i18n.dir() === "rtl";
  const drag = useRef<{ startX: number; startWidth: number; last: number } | null>(null);

  const widthAt = (clientX: number) => {
    const d = drag.current!;
    const moved = clientX - d.startX;
    return clampPanelWidth(d.startWidth + (rtl ? moved : -moved));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { startX: e.clientX, startWidth: width, last: width };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current.last = widthAt(e.clientX);
    onResize(drag.current.last);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const final = drag.current.last;
    drag.current = null;
    onCommit(final);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // The arrow that points into the panel narrows it.
    const wider = rtl ? "ArrowRight" : "ArrowLeft";
    const narrower = rtl ? "ArrowLeft" : "ArrowRight";
    let next: number | null = null;
    if (e.key === wider) next = width + KEY_STEP;
    else if (e.key === narrower) next = width - KEY_STEP;
    else if (e.key === "Home") next = PANEL_MIN_WIDTH;
    else if (e.key === "End") next = PANEL_MAX_WIDTH;
    if (next === null) return;
    e.preventDefault();
    const clamped = clampPanelWidth(next);
    onResize(clamped);
    onCommit(clamped);
  };

  return (
    <Box
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t("dataModels.resizePanel")}
      aria-valuenow={width}
      aria-valuemin={PANEL_MIN_WIDTH}
      aria-valuemax={PANEL_MAX_WIDTH}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={onKeyDown}
      sx={{
        width: 6,
        flexShrink: 0,
        cursor: "col-resize",
        borderInlineStart: 1,
        borderColor: "divider",
        touchAction: "none",
        "&:hover, &:focus-visible": { bgcolor: "action.hover", outline: "none" },
      }}
    />
  );
}
