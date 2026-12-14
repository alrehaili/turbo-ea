/**
 * One catalog table on the read-only explorer canvas. It shows what the
 * source said and marks what it did not: `?` for unknown nullability, an
 * "unmapped" mark on a native type with no logical hint, "order unverified"
 * on a composite key, a dashed boundary stub for a referenced table outside
 * the selection, and a count (never a name) of foreign keys into tables
 * outside the authorized scope. Identifiers and native types stay LTR.
 */
import { memo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { alpha, useTheme } from "@mui/material/styles";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import MaterialSymbol from "@/components/MaterialSymbol";
import { LAYER_COLORS } from "@/theme";
import type { CatalogGraphColumn } from "@/types";
import {
  PHYSICAL_ROW,
  PHYSICAL_WIDTH,
  columnHandleId,
  tableHandleId,
  type PhysicalNodeData,
} from "./catalogGraphAdapter";

const COLOR = LAYER_COLORS.Data;

/** Callbacks injected once by the explorer; nodes stay pure data. */
export const physicalNodeCallbacks: { onToggleCollapse?: (tableId: string) => void } = {};

function Anchors({ id }: { id: (side: "l" | "r") => string }) {
  const style = { opacity: 0, width: 6, height: 6, minWidth: 6, minHeight: 6, border: 0 };
  return (
    <>
      <Handle type="target" position={Position.Left} id={id("l")} isConnectable={false} style={style} />
      <Handle type="source" position={Position.Right} id={id("r")} isConnectable={false} style={style} />
      <Handle type="source" position={Position.Left} id={id("l")} isConnectable={false} style={style} />
      <Handle type="target" position={Position.Right} id={id("r")} isConnectable={false} style={style} />
    </>
  );
}

function nullText(c: CatalogGraphColumn, t: (k: string) => string): string {
  if (c.nullable === null) return t("dataModels.catalog.nullUnknown");
  return c.nullable ? t("dataModels.catalog.nullable") : t("dataModels.catalog.notNull");
}

function PhysicalTableNode({ data, selected }: NodeProps<Node<PhysicalNodeData>>) {
  const { t } = useTranslation("diagrams");
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  const { table, collapsed } = data;
  const boundary = table.role === "boundary";
  const unverified = new Set(
    table.keys.filter((k) => !k.order_verified && k.column_ids.length > 1).flatMap((k) => k.column_ids),
  );
  return (
    <Box
      className={selected ? "dm-entity dm-selected" : "dm-entity"}
      data-testid="catalog-table-node"
      data-role={table.role}
      aria-label={t("dataModels.catalog.tableAria", { name: table.name, count: table.column_count })}
      sx={{
        width: PHYSICAL_WIDTH,
        bgcolor: "background.paper",
        border: 1,
        borderStyle: boundary ? "dashed" : "solid",
        borderColor: selected ? "primary.main" : alpha(COLOR, dark ? 0.6 : 0.45),
        borderRadius: "8px",
        boxShadow: selected ? `0 0 0 2px ${theme.palette.primary.main}, ${theme.shadows[4]}` : theme.shadows[1],
        opacity: boundary ? 0.85 : 1,
        fontSize: 12,
      }}
    >
      <Box
        sx={{
          position: "relative",
          px: 1,
          pt: "2px",
          pb: 0.5,
          minHeight: 49,
          borderTop: `3px solid ${COLOR}`,
          borderRadius: "7px 7px 0 0",
          bgcolor: alpha(COLOR, dark ? 0.24 : 0.1),
          borderBottom: collapsed ? 0 : 1,
          borderBottomColor: alpha(COLOR, dark ? 0.5 : 0.3),
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <MaterialSymbol icon={boundary ? "table_chart" : "table"} size={16} />
          <Typography variant="subtitle2" noWrap dir="ltr" sx={{ flex: 1, fontSize: 13, textAlign: "start" }}>
            {table.name}
          </Typography>
          {!table.constraints_reported && (
            <Tooltip title={t("dataModels.catalog.constraintsNotReported")}>
              <Box component="span" aria-label={t("dataModels.catalog.constraintsNotReported")} sx={{ display: "flex", color: "info.main" }}>
                <MaterialSymbol icon="info" size={15} />
              </Box>
            </Tooltip>
          )}
          {table.foreign_keys_out_of_scope > 0 && (
            <Tooltip title={t("dataModels.catalog.outOfScopeFks", { count: table.foreign_keys_out_of_scope })}>
              <Box
                component="span"
                aria-label={t("dataModels.catalog.outOfScopeFks", { count: table.foreign_keys_out_of_scope })}
                sx={{ display: "flex", alignItems: "center", color: "text.secondary", fontSize: 11 }}
              >
                <MaterialSymbol icon="lock" size={14} />
                {table.foreign_keys_out_of_scope}
              </Box>
            </Tooltip>
          )}
          <Tooltip title={collapsed ? t("dataModels.expand") : t("dataModels.collapse")}>
            <IconButton
              size="small"
              className="nodrag"
              aria-label={collapsed ? t("dataModels.expand") : t("dataModels.collapse")}
              onClick={() => physicalNodeCallbacks.onToggleCollapse?.(table.id)}
            >
              <MaterialSymbol icon={collapsed ? "unfold_more" : "unfold_less"} size={16} />
            </IconButton>
          </Tooltip>
        </Box>
        <Typography variant="caption" color="text.secondary" noWrap component="div" sx={{ display: "flex", gap: 1 }}>
          <span dir="ltr">{table.namespace}</span>
          {boundary ? (
            <span>
              {t("dataModels.catalog.boundaryColumns", {
                shown: table.columns.length,
                total: table.column_count,
              })}
            </span>
          ) : (
            table.catalog_version && <span dir="ltr">v{table.catalog_version}</span>
          )}
        </Typography>
        <Anchors id={tableHandleId} />
      </Box>
      {!collapsed &&
        table.columns.map((c) => {
          const highlighted = data.highlightedColumnIds.includes(c.id);
          const nulls = nullText(c, t);
          return (
            <Box
              key={c.id}
              data-column-id={c.id}
              aria-label={`${c.name}, ${c.native_type ?? t("dataModels.catalog.typeMissing")}, ${nulls}`}
              sx={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                height: PHYSICAL_ROW - 1,
                px: 1,
                bgcolor: highlighted ? "action.selected" : undefined,
                "&:not(:last-of-type)": { borderBottom: 1, borderColor: "divider" },
              }}
            >
              <Box sx={{ width: 44, display: "flex", alignItems: "center", gap: 0.25, flexShrink: 0 }}>
                {c.primary_key && (
                  <Box component="span" title={t("dataModels.badge.PK")} aria-label={t("dataModels.badge.PK")} sx={{ display: "flex", color: "warning.main" }}>
                    <MaterialSymbol icon="key" size={15} />
                  </Box>
                )}
                {c.foreign_key && (
                  <Box component="span" title={t("dataModels.badge.FK")} aria-label={t("dataModels.badge.FK")} sx={{ display: "flex", color: "info.main" }}>
                    <MaterialSymbol icon="link" size={15} />
                  </Box>
                )}
                {c.unique && !c.primary_key && (
                  <Box
                    component="span"
                    title={t("dataModels.catalog.unique")}
                    sx={{ fontSize: 9, fontWeight: 700, px: 0.25, borderRadius: 0.5, border: 1, borderColor: "divider" }}
                  >
                    U
                  </Box>
                )}
                {unverified.has(c.id) && (
                  <Box
                    component="span"
                    title={t("dataModels.catalog.orderUnverified")}
                    aria-label={t("dataModels.catalog.orderUnverified")}
                    sx={{ display: "flex", color: "warning.main" }}
                  >
                    <MaterialSymbol icon="swap_vert" size={14} />
                  </Box>
                )}
              </Box>
              <Typography dir="ltr" noWrap sx={{ flex: 1, fontSize: 12, fontWeight: c.primary_key ? 600 : 400, textAlign: "start" }}>
                {c.name}
              </Typography>
              <Typography
                component="span"
                dir="ltr"
                noWrap
                title={c.type_mapped ? undefined : t("dataModels.catalog.typeUnmapped")}
                sx={{ fontSize: 11, color: "text.secondary", fontFamily: "monospace", maxWidth: 130 }}
              >
                {c.native_type ?? "—"}
                {!c.type_mapped && "*"}
              </Typography>
              <Box
                component="span"
                title={nulls}
                sx={{
                  width: 14,
                  textAlign: "center",
                  fontSize: 11,
                  fontWeight: 700,
                  color: c.nullable === null ? "warning.main" : "text.secondary",
                }}
              >
                {c.nullable === null ? "?" : c.nullable ? "○" : "●"}
              </Box>
              <Anchors id={(side) => columnHandleId(c.id, side)} />
            </Box>
          );
        })}
    </Box>
  );
}

export default memo(PhysicalTableNode);
