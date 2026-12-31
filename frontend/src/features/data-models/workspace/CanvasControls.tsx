/**
 * The controls every designer canvas shares, in one place on the canvas:
 * zoom, fit, auto-arrange, minimap and focus mode (the workspace alone, over
 * the whole window). They sit on the left in both directions, because the
 * canvas itself is not mirrored and the minimap is drawn on the right.
 */
import { useTranslation } from "react-i18next";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import { useReactFlow, useViewport } from "@xyflow/react";
import MaterialSymbol from "@/components/MaterialSymbol";

interface Props {
  onFit: () => void;
  onArrange?: () => void;
  arrangeDisabled?: boolean;
  minimap: boolean;
  onMinimap: (shown: boolean) => void;
  focusMode: boolean;
  onFocusMode: (on: boolean) => void;
}

function Tool({ label, icon, onClick, disabled, pressed }: { label: string; icon: string; onClick: () => void; disabled?: boolean; pressed?: boolean }) {
  return (
    <Tooltip title={label}>
      <span>
        <IconButton size="small" aria-label={label} aria-pressed={pressed} color={pressed ? "primary" : "default"} disabled={disabled} onClick={onClick}>
          <MaterialSymbol icon={icon} size={20} />
        </IconButton>
      </span>
    </Tooltip>
  );
}

export default function CanvasControls({ onFit, onArrange, arrangeDisabled, minimap, onMinimap, focusMode, onFocusMode }: Props) {
  const { t, i18n } = useTranslation("diagrams");
  const flow = useReactFlow();
  const { zoom } = useViewport();
  return (
    <Paper
      variant="outlined"
      // Inline, so a right-to-left page does not mirror the position.
      style={{ position: "absolute", left: 12, bottom: 12, zIndex: 7 }}
      dir={i18n.dir()}
      data-testid="dm-canvas-controls"
    >
      <Stack direction="row" alignItems="center" sx={{ px: 0.5, py: 0.25 }}>
        <Stack direction="row" alignItems="center" role="group" aria-label={t("dataModels.conceptualNav.zoomControls")}>
          <Tool label={t("dataModels.conceptualNav.zoomOut")} icon="remove" disabled={zoom <= 0.1} onClick={() => void flow.zoomOut({ duration: 200 })} />
          <Tooltip title={t("dataModels.conceptualNav.actualSize")}>
            <Button
              size="small"
              color="inherit"
              aria-label={t("dataModels.conceptualNav.actualSize")}
              onClick={() => void flow.zoomTo(1, { duration: 200 })}
              sx={{ minWidth: 52, px: 0.5, fontVariantNumeric: "tabular-nums" }}
            >
              {Math.round(zoom * 100)}%
            </Button>
          </Tooltip>
          <Tool label={t("dataModels.conceptualNav.zoomIn")} icon="add" disabled={zoom >= 2} onClick={() => void flow.zoomIn({ duration: 200 })} />
          <Tool label={t("dataModels.conceptualNav.fitModel")} icon="fit_screen" onClick={onFit} />
        </Stack>
        <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />
        {onArrange && <Tool label={t("dataModels.autoArrange")} icon="auto_fix_high" disabled={arrangeDisabled} onClick={onArrange} />}
        <Tool label={t(minimap ? "dataModels.canvas.hideMinimap" : "dataModels.canvas.showMinimap")} icon="map" pressed={minimap} onClick={() => onMinimap(!minimap)} />
        <Tool
          label={t(focusMode ? "dataModels.canvas.leaveFocus" : "dataModels.canvas.focus")}
          icon={focusMode ? "fullscreen_exit" : "fullscreen"}
          pressed={focusMode}
          onClick={() => onFocusMode(!focusMode)}
        />
      </Stack>
    </Paper>
  );
}
