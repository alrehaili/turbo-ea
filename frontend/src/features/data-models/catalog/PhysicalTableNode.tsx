/**
 * One catalog table on the read-only explorer canvas. It shows what the
 * source said and marks what it did not: `?` for unknown nullability, an
 * "unmapped" mark on a native type with no logical hint, "order unverified"
 * on a composite key, a dashed boundary stub for a referenced table outside
 * the selection, and a count (never a name) of foreign keys into tables
 * outside the authorized scope. Identifiers and native types stay LTR.
 *
 * Key badges are text (PK, FK, UQ, UQ+) rather than icons so they read the
 * same in an exported picture; the diagram legend explains each one.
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
import { BADGE_COLOR, columnBadges, compositePartners, nullText, type ColumnBadge } from "./catalogColumns";
import {
  PHYSICAL_FOOTER,
  PHYSICAL_HEADER,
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

export function KeyBadge({ kind, title }: { kind: ColumnBadge; title?: string }) {
  const { t } = useTranslation("diagrams");
  const label =
    title ??
    (kind === "PK"
      ? t("dataModels.badge.PK")
      : kind === "FK"
        ? t("dataModels.badge.FK")
        : kind === "UQ"
          ? t("dataModels.catalog.unique")
          : t("dataModels.catalog.compositeUnique"));
  const color = BADGE_COLOR[kind];
  return (
    <Box
      component="span"
      title={label}
      aria-label={label}
      sx={(theme) => ({
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 24,
        height: 16,
        px: 0.4,
        borderRadius: 0.5,
        fontSize: 10,
        fontWeight: 700,
        lineHeight: 1,
        letterSpacing: 0.2,
        color: theme.palette[color].main,
        bgcolor: kind === "UQ+" ? "transparent" : alpha(theme.palette[color].main, 0.14),
        border: 1,
        borderStyle: kind === "UQ+" ? "dashed" : "solid",
        borderColor: alpha(theme.palette[color].main, 0.6),
        flexShrink: 0,
      })}
    >
      {kind}
    </Box>
  );
}

/** ● not null, ○ nullable, ? not reported. */
export function NullMark({ c }: { c: CatalogGraphColumn }) {
  const { t } = useTranslation("diagrams");
  const text = nullText(c, t);
  return (
    <Box
      component="span"
      title={text}
      aria-label={text}
      sx={{
        width: 14,
        flexShrink: 0,
        textAlign: "center",
        fontSize: 12,
        fontWeight: 700,
        color: c.nullable === null ? "warning.main" : "text.secondary",
      }}
    >
      {c.nullable === null ? "?" : c.nullable ? "○" : "●"}
    </Box>
  );
}

function PhysicalTableNode({ data, selected }: NodeProps<Node<PhysicalNodeData>>) {
  const { t } = useTranslation("diagrams");
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  const { table, collapsed, columns, hiddenColumns } = data;
  const boundary = table.role === "boundary";
  const unverified = new Set(
    table.keys.filter((k) => !k.order_verified && k.column_ids.length > 1).flatMap((k) => k.column_ids),
  );
  const emphasis = selected || data.related;
  // Wide enough for the most markers any drawn column carries, so badges never cover a name.
  const badgeWidth = Math.max(
    30,
    ...columns.map((c) => columnBadges(table, c).length * 28 + (unverified.has(c.id) ? 18 : 0)),
  );
  return (
    <Box
      className={selected ? "dm-entity dm-selected" : "dm-entity"}
      data-testid="catalog-table-node"
      data-role={table.role}
      data-related={data.related ? "true" : undefined}
      data-dimmed={data.dimmed ? "true" : undefined}
      aria-label={t("dataModels.catalog.tableAria", { name: table.name, count: table.column_count })}
      sx={{
        width: PHYSICAL_WIDTH,
        bgcolor: "background.paper",
        border: 1,
        borderStyle: boundary ? "dashed" : "solid",
        borderColor: selected ? "primary.main" : data.related ? alpha(theme.palette.primary.main, 0.6) : alpha(COLOR, dark ? 0.6 : 0.45),
        borderRadius: "8px",
        boxShadow: selected ? `0 0 0 2px ${theme.palette.primary.main}, 0 0 0 6px ${alpha(theme.palette.primary.main, 0.2)}, ${theme.shadows[6]}` : emphasis ? theme.shadows[3] : theme.shadows[1],
        opacity: data.dimmed ? 0.6 : boundary ? 0.85 : 1,
        transition: "opacity 120ms, box-shadow 120ms",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          position: "relative",
          px: 1.25,
          pt: 0.5,
          pb: 0.5,
          height: PHYSICAL_HEADER,
          boxSizing: "border-box",
          borderTop: `4px solid ${COLOR}`,
          bgcolor: alpha(COLOR, dark ? 0.24 : 0.1),
          borderBottom: columns.length || hiddenColumns ? 1 : 0,
          borderBottomColor: alpha(COLOR, dark ? 0.5 : 0.3),
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <MaterialSymbol icon={boundary ? "table_chart" : "table"} size={18} />
          <Tooltip title={<span dir="ltr">{table.fqn}</span>} placement="top" enterDelay={400}>
            <Typography
              noWrap
              dir="ltr"
              sx={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700, lineHeight: 1.3, textAlign: "start" }}
            >
              {table.name}
            </Typography>
          </Tooltip>
          {!table.constraints_reported && (
            <Tooltip title={t("dataModels.catalog.constraintsNotReported")}>
              <Box component="span" aria-label={t("dataModels.catalog.constraintsNotReported")} sx={{ display: "flex", color: "info.main" }}>
                <MaterialSymbol icon="info" size={16} />
              </Box>
            </Tooltip>
          )}
          {table.foreign_keys_out_of_scope > 0 && (
            <Tooltip title={t("dataModels.catalog.outOfScopeFks", { count: table.foreign_keys_out_of_scope })}>
              <Box
                component="span"
                aria-label={t("dataModels.catalog.outOfScopeFks", { count: table.foreign_keys_out_of_scope })}
                sx={{ display: "flex", alignItems: "center", color: "text.secondary", fontSize: 12 }}
              >
                <MaterialSymbol icon="lock" size={15} />
                {table.foreign_keys_out_of_scope}
              </Box>
            </Tooltip>
          )}
          <Tooltip title={collapsed ? t("dataModels.expand") : t("dataModels.collapse")}>
            <IconButton
              size="small"
              className="nodrag"
              aria-label={collapsed ? t("dataModels.expand") : t("dataModels.collapse")}
              onClick={(e) => {
                e.stopPropagation();
                physicalNodeCallbacks.onToggleCollapse?.(table.id);
              }}
              sx={{ p: 0.25 }}
            >
              <MaterialSymbol icon={collapsed ? "unfold_more" : "unfold_less"} size={18} />
            </IconButton>
          </Tooltip>
        </Box>
        <Typography variant="caption" color="text.secondary" noWrap component="div" sx={{ display: "flex", gap: 1, fontSize: 12 }}>
          <span dir="ltr">{table.namespace}</span>
          <span>·</span>
          {boundary ? (
            <span>
              {t("dataModels.catalog.boundaryColumns", {
                shown: table.columns.length,
                count: table.column_count,
              })}
            </span>
          ) : (
            <>
              <span>{t("dataModels.catalog.columnsCount", { count: table.column_count })}</span>
              {table.catalog_version && <span dir="ltr">v{table.catalog_version}</span>}
            </>
          )}
        </Typography>
        <Anchors id={tableHandleId} />
      </Box>
      {columns.map((c) => {
        const highlighted = data.highlightedColumnIds.includes(c.id);
        const badges = columnBadges(table, c);
        const partners = compositePartners(table, c);
        const type = c.native_type ?? t("dataModels.catalog.typeMissing");
        const tip = (
          <Box dir="ltr" sx={{ textAlign: "start" }}>
            <strong>{c.name}</strong>
            <br />
            {type}
            {!c.type_mapped && ` — ${t("dataModels.catalog.typeUnmapped")}`}
            <br />
            {nullText(c, t)}
            {partners.map((p) => (
              <Box key={p}>{t("dataModels.catalog.compositeUniqueOf", { columns: p })}</Box>
            ))}
          </Box>
        );
        return (
          <Tooltip key={c.id} title={tip} placement="right" enterDelay={500} disableInteractive>
            <Box
              data-column-id={c.id}
              aria-label={`${c.name}, ${type}, ${nullText(c, t)}`}
              sx={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                height: PHYSICAL_ROW,
                boxSizing: "border-box",
                px: 1.25,
                bgcolor: highlighted ? alpha(theme.palette.primary.main, 0.16) : undefined,
                "&:not(:last-of-type)": { borderBottom: 1, borderColor: "divider" },
              }}
            >
              <Box sx={{ width: badgeWidth, display: "flex", alignItems: "center", gap: 0.4, flexShrink: 0 }}>
                {badges.map((b) => (
                  <KeyBadge
                    key={b}
                    kind={b}
                    title={b === "UQ+" ? t("dataModels.catalog.compositeUniqueOf", { columns: partners.join(" / ") }) : undefined}
                  />
                ))}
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
              <Typography
                dir="ltr"
                noWrap
                // When the row is full the type gives way first, down to its first characters, and only
                // then the name (both are whole in the tooltip).
                sx={{ flex: "0 1 auto", minWidth: 64, fontSize: 13, fontWeight: c.primary_key ? 700 : 400, textAlign: "start" }}
              >
                {c.name}
              </Typography>
              <Typography
                component="span"
                dir="ltr"
                noWrap
                title={c.type_mapped ? undefined : t("dataModels.catalog.typeUnmapped")}
                sx={{
                  fontSize: 12,
                  color: c.native_type ? "text.secondary" : "warning.main",
                  fontFamily: "monospace",
                  flex: "0 1000 auto",
                  minWidth: 48,
                  maxWidth: 168,
                  marginInlineStart: "auto",
                }}
              >
                {c.native_type ?? "—"}
                {!c.type_mapped && "*"}
              </Typography>
              <NullMark c={c} />
              <Anchors id={(side) => columnHandleId(c.id, side)} />
            </Box>
          </Tooltip>
        );
      })}
      {hiddenColumns > 0 && (
        <Typography
          variant="caption"
          color="text.secondary"
          component="div"
          sx={{ height: PHYSICAL_FOOTER, display: "flex", alignItems: "center", px: 1.25, fontStyle: "italic" }}
        >
          {t("dataModels.catalog.moreColumns", { count: hiddenColumns })}
        </Typography>
      )}
    </Box>
  );
}

export default memo(PhysicalTableNode);
