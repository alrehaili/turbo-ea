import { memo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import MaterialSymbol from "@/components/MaterialSymbol";
import {
  ENTITY_WIDTH,
  rowHandleId,
  summaryHandleId,
  type EntityNodeData,
  type Side,
} from "./erdProjection";

export const ROW_HEIGHT = 24;

const handleStyle = { width: 7, height: 7, minWidth: 7, minHeight: 7, opacity: 0.6 };

/**
 * Each anchor exists on both sides and as both handle types, so the projection
 * can route a line out of whichever side faces the other box. Every dot
 * starts and ends a drag: the canvas connects in loose mode, and the box you
 * drag from is always the one that holds the foreign key.
 */
function Anchors({ id }: { id: (side: Side) => string }) {
  return (
    <>
      <Handle type="target" position={Position.Left} id={id("l")} style={handleStyle} />
      <Handle type="source" position={Position.Right} id={id("r")} style={handleStyle} />
      <Handle type="source" position={Position.Left} id={id("l")} style={handleStyle} />
      <Handle type="target" position={Position.Right} id={id("r")} style={handleStyle} />
    </>
  );
}

interface Callbacks {
  onToggleCollapse?: (entityId: string) => void;
}

/** Callbacks are injected once by the workspace; nodes stay pure data. */
export const entityNodeCallbacks: Callbacks = {};

function EntityNode({ data, selected }: NodeProps<Node<EntityNodeData>>) {
  const { t } = useTranslation("diagrams");
  const hidden = data.collapsed ? data.rows.length : 0;
  return (
    <Box
      sx={{
        width: ENTITY_WIDTH,
        bgcolor: "background.paper",
        border: 1,
        borderColor: selected ? "primary.main" : "divider",
        borderStyle: data.stub ? "dashed" : "solid",
        borderRadius: 1,
        boxShadow: selected ? 3 : 1,
        opacity: data.stub ? 0.75 : 1,
        fontSize: 12,
      }}
      aria-label={t("dataModels.entityAria", { name: data.name, count: data.rows.length })}
    >
      <Box
        sx={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 1,
          py: 0.5,
          bgcolor: "action.hover",
          borderBottom: data.collapsed ? 0 : 1,
          borderColor: "divider",
        }}
      >
        <MaterialSymbol icon="table" size={16} />
        <Typography variant="subtitle2" noWrap dir="auto" sx={{ flex: 1, fontSize: 13 }}>
          {data.name}
        </Typography>
        {data.collapsed && hidden > 0 && (
          <Typography variant="caption" color="text.secondary">
            {t("dataModels.hiddenRows", { count: hidden })}
          </Typography>
        )}
        {!data.stub && (
          <Tooltip title={data.collapsed ? t("dataModels.expand") : t("dataModels.collapse")}>
            <IconButton
              size="small"
              className="nodrag"
              aria-label={data.collapsed ? t("dataModels.expand") : t("dataModels.collapse")}
              onClick={() => entityNodeCallbacks.onToggleCollapse?.(data.entityId)}
            >
              <MaterialSymbol icon={data.collapsed ? "unfold_more" : "unfold_less"} size={16} />
            </IconButton>
          </Tooltip>
        )}
        {/* Summary anchors for collapsed/filtered rows and conceptual links. */}
        <Anchors id={summaryHandleId} />
      </Box>
      {!data.collapsed &&
        data.rows.map(({ attribute, badges }) => {
          const highlighted = data.selectedAttributeIds.includes(attribute.id);
          return (
            <Box
              key={attribute.id}
              data-attribute-id={attribute.id}
              sx={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                height: ROW_HEIGHT,
                px: 1,
                bgcolor: highlighted ? "action.selected" : undefined,
                "&:not(:last-of-type)": { borderBottom: 1, borderColor: "divider" },
              }}
            >
              <Box sx={{ width: 40, display: "flex", gap: 0.25, flexShrink: 0 }}>
                {badges.map((b) => (
                  <Box
                    key={b}
                    component="span"
                    title={t(`dataModels.badge.${b}`)}
                    sx={{
                      fontSize: 9,
                      fontWeight: 700,
                      px: 0.25,
                      borderRadius: 0.5,
                      border: 1,
                      borderColor: b === "PK" ? "warning.main" : b === "FK" ? "info.main" : "divider",
                    }}
                  >
                    {b}
                  </Box>
                ))}
              </Box>
              <Typography
                dir="auto"
                noWrap
                sx={{ flex: 1, fontSize: 12, fontWeight: badges.includes("PK") ? 600 : 400 }}
              >
                {attribute.name}
              </Typography>
              <Typography
                component="span"
                dir="ltr"
                noWrap
                sx={{ fontSize: 11, color: "text.secondary", fontFamily: "monospace" }}
              >
                {attribute.logical_type}
                {attribute.nullable ? "?" : ""}
              </Typography>
              <Anchors id={(side) => rowHandleId(attribute.id, side)} />
            </Box>
          );
        })}
    </Box>
  );
}

export default memo(EntityNode);
