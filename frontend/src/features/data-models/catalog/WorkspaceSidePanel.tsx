/**
 * One side panel of a modelling workspace: the catalog at the start, the
 * inspector at the end. It is docked beside the canvas, folded to a narrow
 * rail, or — where the layout says the canvas has no room for it — floating
 * over the canvas from its rail (Escape closes it).
 *
 * The content stays mounted whichever way it shows, so a search, a scroll
 * position or an open branch survive folding and a window crossing a layout
 * band. The parent must be `position: relative` for a floating panel.
 */
import type { KeyboardEvent, ReactNode } from "react";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { RAIL, type PanelMode } from "./catalogLayout";
import SideResizer from "./SideResizer";

interface Props {
  side: "start" | "end";
  mode: PanelMode;
  open: boolean;
  width: number;
  minWidth: number;
  maxWidth: number;
  title: string;
  openLabel: string;
  closeLabel: string;
  resizeLabel: string;
  onOpen: () => void;
  onClose: () => void;
  onResize: (width: number) => void;
  onCommit: (width: number) => void;
  /** Where a floating panel starts, below the canvas toolbar so its controls stay in reach. */
  overlayTop?: number;
  testId?: string;
  children: ReactNode;
}

/** A folded side panel: a narrow rail with the button that opens it again. */
export function Rail({ label, icon, onOpen, side, active }: { label: string; icon: string; onOpen: () => void; side: "start" | "end"; active?: boolean }) {
  return (
    <Box
      sx={{
        width: RAIL,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        pt: 1,
        gap: 1,
        bgcolor: "background.paper",
        borderInlineEnd: side === "start" ? 1 : 0,
        borderInlineStart: side === "end" ? 1 : 0,
        borderColor: "divider",
      }}
    >
      <Tooltip title={label} placement={side === "start" ? "right" : "left"}>
        <IconButton
          size="small"
          aria-label={label}
          aria-expanded={active ?? false}
          onClick={onOpen}
          color={active ? "primary" : "default"}
          data-testid={`rail-${side}`}
        >
          <MaterialSymbol icon={icon} size={20} />
        </IconButton>
      </Tooltip>
    </Box>
  );
}

export function PanelHeader({ title, onClose, closeLabel, closeIcon }: { title: string; onClose: () => void; closeLabel: string; closeIcon: string }) {
  return (
    <Stack direction="row" alignItems="center" sx={{ px: 1.5, minHeight: 40, borderBottom: 1, borderColor: "divider", flexShrink: 0 }}>
      <Typography variant="overline" sx={{ flex: 1, fontWeight: 700, letterSpacing: 1 }}>
        {title}
      </Typography>
      <Tooltip title={closeLabel}>
        <IconButton size="small" aria-label={closeLabel} onClick={onClose}>
          <MaterialSymbol icon={closeIcon} size={18} />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}

export default function WorkspaceSidePanel({
  side,
  mode,
  open,
  width,
  minWidth,
  maxWidth,
  title,
  openLabel,
  closeLabel,
  resizeLabel,
  onOpen,
  onClose,
  onResize,
  onCommit,
  overlayTop = 0,
  testId,
  children,
}: Props) {
  const floats = mode === "overlay";
  const dockedOpen = open && !floats;
  const start = side === "start";
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!floats || e.key !== "Escape") return;
    // A menu, list or dialog inside the panel closes first.
    if (e.target instanceof Element && e.target.closest("[role='dialog'], [role='menu'], [role='listbox']")) return;
    e.stopPropagation();
    onClose();
  };
  const rail = !dockedOpen && (
    <Rail
      side={side}
      icon={start ? (open ? "left_panel_close" : "left_panel_open") : open ? "right_panel_close" : "right_panel_open"}
      label={open ? closeLabel : openLabel}
      onOpen={open ? onClose : onOpen}
      active={open}
    />
  );
  const resizer = dockedOpen && (
    <SideResizer side={side} width={width} min={minWidth} max={maxWidth} label={resizeLabel} onResize={onResize} onCommit={onCommit} />
  );
  // Each slot keeps its place, so the panel's content is never remounted.
  return (
    <>
      {start ? rail : resizer}
      <Paper
        square
        elevation={0}
        data-testid={testId}
        data-mode={mode}
        aria-hidden={!open || undefined}
        onKeyDown={onKeyDown}
        sx={{
          width,
          flexShrink: 0,
          display: open ? "flex" : "none",
          flexDirection: "column",
          minHeight: 0,
          ...(floats && {
            position: "absolute",
            top: overlayTop,
            bottom: 0,
            ...(start ? { insetInlineStart: RAIL } : { insetInlineEnd: RAIL }),
            zIndex: 8,
            boxShadow: 8,
          }),
        }}
      >
        <PanelHeader title={title} onClose={onClose} closeLabel={closeLabel} closeIcon={start ? "left_panel_close" : "right_panel_close"} />
        {children}
      </Paper>
      {start ? resizer : rail}
    </>
  );
}
