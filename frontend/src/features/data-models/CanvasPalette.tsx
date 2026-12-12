/**
 * The palette on the canvas's left edge, like the BPM editor's: the tools that
 * create things. Add entity is clicked (the entity goes where you are looking)
 * or dragged onto the canvas (it goes where it is dropped).
 */
import type { DragEvent } from "react";
import { useTranslation } from "react-i18next";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Tooltip from "@mui/material/Tooltip";
import MaterialSymbol from "@/components/MaterialSymbol";

/** The drag payload type the canvas accepts as "place a new entity here". */
export const NEW_ENTITY_DRAG_TYPE = "application/x-turboea-dm-entity";

interface Props {
  disabled: boolean;
  onAddEntity: () => void;
  onImport: () => void;
}

export default function CanvasPalette({ disabled, onAddEntity, onImport }: Props) {
  const { t } = useTranslation("diagrams");
  const onDragStart = (e: DragEvent<HTMLButtonElement>) => {
    e.dataTransfer.setData(NEW_ENTITY_DRAG_TYPE, "1");
    e.dataTransfer.effectAllowed = "copy";
  };
  return (
    <Paper
      elevation={2}
      role="toolbar"
      aria-label={t("dataModels.palette")}
      aria-orientation="vertical"
      sx={{ position: "absolute", top: 12, left: 12, zIndex: 6, display: "flex", flexDirection: "column", p: 0.5, gap: 0.5 }}
    >
      <Tooltip title={t("dataModels.addEntityHint")} placement="right">
        <span>
          <IconButton
            size="small"
            aria-label={t("dataModels.addEntity")}
            disabled={disabled}
            draggable={!disabled}
            onDragStart={onDragStart}
            onClick={onAddEntity}
            sx={{ cursor: disabled ? undefined : "grab" }}
          >
            <MaterialSymbol icon="add_box" size={22} />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={t("dataModels.importFromInventory")} placement="right">
        <span>
          <IconButton size="small" aria-label={t("dataModels.importFromInventory")} disabled={disabled} onClick={onImport}>
            <MaterialSymbol icon="input" size={22} />
          </IconButton>
        </span>
      </Tooltip>
    </Paper>
  );
}
