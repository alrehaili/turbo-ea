import { memo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { alpha, useTheme } from "@mui/material/styles";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import MaterialSymbol from "@/components/MaterialSymbol";
import { reportedNativeType } from "./nativeType";
import { LAYER_COLORS } from "@/theme";
import type { DmAttribute } from "@/types";
import {
  ENTITY_WIDTH,
  rowHandleId,
  summaryHandleId,
  type EntityNodeData,
  type Side,
} from "./erdProjection";

export const ROW_HEIGHT = 24;

/** Entities are data objects: the box wears the data layer's colour. */
const ENTITY_COLOR = LAYER_COLORS.Data;
const RADIUS = 8;

/** Key badges in the row's margin: an icon for PK and FK, letters for an alternate key. */
const BADGE_ICON: Record<string, string | null> = { PK: "key", FK: "link", AK: null };

/**
 * The dots stay out of the way until you point at a box (or while a
 * connection is being drawn: the canvas adds `dm-connecting`). On a touch
 * screen there is no hover, so they stay half visible.
 */
const anchorSx = {
  "& .dm-anchor": {
    width: 10,
    height: 10,
    minWidth: 10,
    minHeight: 10,
    bgcolor: "primary.main",
    border: 2,
    borderColor: "background.paper",
    opacity: 0,
    transition: "opacity 120ms",
    "@media (hover: none)": { opacity: 0.6 },
  },
  "&:hover .dm-anchor, &.dm-selected .dm-anchor": { opacity: 1 },
};

/**
 * Each anchor exists on both sides and as both handle types, so the projection
 * can route a line out of whichever side faces the other box. Every dot
 * starts and ends a drag: the canvas connects in loose mode, and the box you
 * drag from is always the one that holds the foreign key.
 */
function Anchors({ id, title }: { id: (side: Side) => string; title: string }) {
  const props = { className: "dm-anchor", title };
  return (
    <>
      <Handle type="target" position={Position.Left} id={id("l")} {...props} />
      <Handle type="source" position={Position.Right} id={id("r")} {...props} />
      <Handle type="source" position={Position.Left} id={id("l")} {...props} />
      <Handle type="target" position={Position.Right} id={id("r")} {...props} />
    </>
  );
}

interface Callbacks {
  onToggleCollapse?: (entityId: string) => void;
}

/**
 * A physical column, as the catalog explorer draws it: the native type (with
 * `*` when it has no logical type) and a nullability mark — ● not null,
 * ○ nullable, ? not reported by the source.
 */
function PhysicalType({ attribute }: { attribute: DmAttribute }) {
  const { t } = useTranslation("diagrams");
  const unknown = attribute.nullable_known === false;
  const native = reportedNativeType(attribute);
  const unmapped = attribute.logical_type === "unmapped";
  const nulls = unknown
    ? t("dataModels.physical.nullUnknown")
    : attribute.nullable
      ? t("dataModels.physical.nullable")
      : t("dataModels.physical.notNull");
  return (
    <>
      <Typography
        component="span"
        dir="ltr"
        noWrap
        title={unmapped && native ? t("dataModels.physical.unmapped") : native ?? t("dataModels.physicalUi.nativeMissing")}
        sx={{ fontSize: 11, color: "text.secondary", fontFamily: native ? "monospace" : undefined, maxWidth: 110 }}
      >
        {native ?? t("dataModels.physicalUi.nativeMissing")}
        {unmapped && native && "*"}
      </Typography>
      <Box
        component="span"
        title={nulls}
        aria-label={nulls}
        data-nullability={unknown ? "unknown" : attribute.nullable ? "nullable" : "not-null"}
        sx={{
          width: 12,
          textAlign: "center",
          fontSize: 11,
          fontWeight: 700,
          color: unknown ? "warning.main" : "text.secondary",
        }}
      >
        {unknown ? "?" : attribute.nullable ? "○" : "●"}
      </Box>
    </>
  );
}

/** Callbacks are injected once by the workspace; nodes stay pure data. */
export const entityNodeCallbacks: Callbacks = {};

function EntityNode({ data, selected }: NodeProps<Node<EntityNodeData>>) {
  const { t } = useTranslation("diagrams");
  const hidden = data.collapsed ? data.rows.length : 0;
  const connectHint = t("dataModels.connectHint");
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  return (
    <Box
      className={selected ? "dm-entity dm-selected" : "dm-entity"}
      sx={{
        ...anchorSx,
        width: ENTITY_WIDTH,
        bgcolor: "background.paper",
        border: 1,
        borderColor: selected ? "primary.main" : alpha(ENTITY_COLOR, dark ? 0.6 : 0.45),
        borderStyle: data.stub || data.boundary ? "dashed" : "solid",
        borderRadius: `${RADIUS}px`,
        // A selected box is ringed (no change in size, so nothing shifts).
        boxShadow: selected
          ? `0 0 0 2px ${theme.palette.primary.main}, ${theme.shadows[4]}`
          : theme.shadows[1],
        transition: "box-shadow 120ms",
        "&:hover": { boxShadow: selected ? undefined : theme.shadows[3] },
        opacity: data.stub ? 0.75 : 1,
        fontSize: 12,
      }}
      aria-label={t(data.physical ? "dataModels.physicalUi.tableAria" : "dataModels.entityAria", { name: data.name, count: data.rows.length })}
    >
      <Box
        sx={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 1,
          // 3 px colour band + padding + the 28 px button = the 40 px erdLayout counts on.
          pt: "2px",
          pb: 0.5,
          borderTop: `3px solid ${ENTITY_COLOR}`,
          borderRadius: `${RADIUS - 1}px ${RADIUS - 1}px ${data.collapsed ? RADIUS - 1 : 0}px ${data.collapsed ? RADIUS - 1 : 0}px`,
          bgcolor: alpha(ENTITY_COLOR, dark ? 0.24 : 0.1),
          borderBottom: data.collapsed ? 0 : 1,
          borderBottomColor: alpha(ENTITY_COLOR, dark ? 0.5 : 0.3),
        }}
      >
        <Box component="span" sx={{ color: dark ? alpha(ENTITY_COLOR, 0.9) : ENTITY_COLOR, display: "flex" }}>
          <MaterialSymbol icon={data.boundary ? "table_chart" : "table"} size={16} />
        </Box>
        <Typography
          variant="subtitle2"
          noWrap
          dir="auto"
          sx={{ flex: 1, fontSize: 13 }}
          title={data.boundary ? t("dataModels.physical.boundary") : data.physical ? (data.namespace ? `${data.namespace}.${data.name}` : data.name) : undefined}
        >
          {/* The schema alone: with its service and database in front, the table name would be cut off. */}
          {data.namespace && data.physical ? `${data.namespace.split(".").pop()}.${data.name}` : data.name}
        </Typography>
        {data.collapsed && hidden > 0 && (
          <Typography variant="caption" color="text.secondary">
            {t(data.physical ? "dataModels.physicalUi.hiddenColumns" : "dataModels.hiddenRows", { count: hidden })}
          </Typography>
        )}
        {!data.stub && (
          <Tooltip title={data.collapsed ? t(data.physical ? "dataModels.physicalUi.showColumns" : "dataModels.expand") : t(data.physical ? "dataModels.physicalUi.hideColumns" : "dataModels.collapse")}>
            <IconButton
              size="small"
              className="nodrag"
              aria-label={data.collapsed ? t(data.physical ? "dataModels.physicalUi.showColumns" : "dataModels.expand") : t(data.physical ? "dataModels.physicalUi.hideColumns" : "dataModels.collapse")}
              disabled={!!data.readOnly}
              onClick={() => entityNodeCallbacks.onToggleCollapse?.(data.entityId)}
            >
              <MaterialSymbol icon={data.collapsed ? "unfold_more" : "unfold_less"} size={16} />
            </IconButton>
          </Tooltip>
        )}
        {/* Summary anchors for collapsed/filtered rows and conceptual links. */}
        <Anchors id={summaryHandleId} title={connectHint} />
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
              <Box sx={{ width: 40, display: "flex", alignItems: "center", gap: 0.25, flexShrink: 0 }}>
                {badges.map((b) => {
                  const icon = BADGE_ICON[b];
                  return (
                    <Box
                      key={b}
                      component="span"
                      title={t(`dataModels.badge.${b}`)}
                      aria-label={t(`dataModels.badge.${b}`)}
                      sx={{
                        display: "inline-flex",
                        alignItems: "center",
                        color: b === "PK" ? "warning.main" : b === "FK" ? "info.main" : "text.secondary",
                        ...(icon
                          ? {}
                          : { fontSize: 9, fontWeight: 700, px: 0.25, borderRadius: 0.5, border: 1, borderColor: "divider" }),
                      }}
                    >
                      {icon ? <MaterialSymbol icon={icon} size={15} /> : b}
                    </Box>
                  );
                })}
              </Box>
              <Typography
                dir="auto"
                title={attribute.name}
                noWrap
                sx={{ flex: 1, fontSize: 12, fontWeight: badges.includes("PK") ? 600 : 400 }}
              >
                {attribute.name}
              </Typography>
              {data.physical || attribute.native_type ? (
                <PhysicalType attribute={attribute} />
              ) : (
                <Typography
                  component="span"
                  dir="ltr"
                  noWrap
                  sx={{ fontSize: 11, color: "text.secondary", fontFamily: "monospace" }}
                >
                  {attribute.logical_type}
                  {attribute.nullable ? "?" : ""}
                </Typography>
              )}
              <Anchors id={(side) => rowHandleId(attribute.id, side)} title={connectHint} />
            </Box>
          );
        })}
    </Box>
  );
}

export default memo(EntityNode);
