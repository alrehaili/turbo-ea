/**
 * The drag handle between a side panel and the diagram. Drag it, or focus it
 * and use the arrow keys (Home / End for the limits). `side` says where the
 * panel sits: "start" (the catalog, left in LTR) grows when dragged toward the
 * end; "end" (the inspector) grows when dragged toward the start. In a
 * right-to-left page both mirror.
 */
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";

const KEY_STEP = 20;

interface Props {
  side: "start" | "end";
  width: number;
  min: number;
  max: number;
  label: string;
  onResize: (width: number) => void;
  onCommit: (width: number) => void;
}

export default function SideResizer({ side, width, min, max, label, onResize, onCommit }: Props) {
  const { i18n } = useTranslation();
  const rtl = i18n.dir() === "rtl";
  const drag = useRef<{ startX: number; startWidth: number; last: number } | null>(null);
  const clamp = (w: number) => Math.round(Math.min(max, Math.max(min, w)));
  // +1 when moving the pointer right widens the panel.
  const sign = (side === "start" ? 1 : -1) * (rtl ? -1 : 1);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { startX: e.clientX, startWidth: width, last: width };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current.last = clamp(drag.current.startWidth + sign * (e.clientX - drag.current.startX));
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
    const widen = sign > 0 ? "ArrowRight" : "ArrowLeft";
    const narrow = sign > 0 ? "ArrowLeft" : "ArrowRight";
    let next: number | null = null;
    if (e.key === widen) next = width + KEY_STEP;
    else if (e.key === narrow) next = width - KEY_STEP;
    else if (e.key === "Home") next = min;
    else if (e.key === "End") next = max;
    if (next === null) return;
    e.preventDefault();
    const clamped = clamp(next);
    onResize(clamped);
    onCommit(clamped);
  };

  return (
    <Box
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={onKeyDown}
      sx={{
        width: 6,
        flexShrink: 0,
        cursor: "col-resize",
        bgcolor: "transparent",
        borderInlineStart: side === "end" ? 1 : 0,
        borderInlineEnd: side === "start" ? 1 : 0,
        borderColor: "divider",
        touchAction: "none",
        transition: "background-color 120ms",
        "&:hover, &:focus-visible": { bgcolor: "action.hover", outline: "none" },
      }}
    />
  );
}
