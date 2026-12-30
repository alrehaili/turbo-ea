import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { brand } from "@/theme/tokens";
import { METRIC_VALUE_ATTR } from "./metricValueAttr";

/**
 * The figure. An element (a shortened amount, a derived figure's glyph) has no
 * text a screen reader could be given, so it needs `valueText` beside it: the
 * full amount, or that nothing is recorded.
 */
export type MetricValue =
  | { value: string | number | null | undefined; valueText?: string }
  | { value: ReactElement; valueText: string };

type Props = MetricValue & {
  label: string;
  icon?: string;
  iconColor?: string;
  /**
   * Small helper text below the value. Accepts a string (default) or a
   * ReactNode when the caller needs an interactive element such as a link
   * that jumps to the filtered inventory row this metric represents.
   */
  subtitle?: ReactNode;
  color?: string;
  /**
   * Screen-reader label for the tile. When omitted, an aria-label is
   * synthesised as `"{label}: {valueText or value}"` — the icon is
   * decorative and the subtitle may be a link with its own accessible name, so the tile itself
   * gets read as a single fact.
   */
  ariaLabel?: string;
  /** Makes the tile a drill-down affordance (e.g. opening the cards behind
   * the number). Left unset the tile stays a plain read-only KPI. */
  onClick?: () => void;
};

/** How the tiles draw a figure that is not there; no screen reader says a dash. */
const DASHES = new Set(["", "-", "–", "—"]);

/**
 * The figure in words. Never "[object Object]": an element without a text (an
 * extension's tile, which is not type-checked) leaves the tile's name alone.
 */
function metricText(value: ReactNode, valueText: string | undefined, missing: string): string {
  if (valueText !== undefined) return valueText;
  if (value === null || value === undefined) return missing;
  if (typeof value !== "string" && typeof value !== "number") return "";
  return DASHES.has(String(value).trim()) ? missing : String(value);
}

export default function MetricCard({
  label,
  value,
  valueText,
  icon,
  iconColor = brand.primary,
  subtitle,
  color,
  ariaLabel,
  onClick,
}: Props) {
  const { t } = useTranslation("common");
  const text = metricText(value, valueText, t("labels.notAvailable"));
  return (
    <Paper
      variant="outlined"
      role="group"
      aria-label={ariaLabel ?? (text ? `${label}: ${text}` : label)}
      onClick={onClick}
      sx={{
        p: 2,
        minWidth: 150,
        flex: "1 1 150px",
        borderLeft: color ? `4px solid ${color}` : undefined,
        ...(onClick && {
          cursor: "pointer",
          transition: "background-color 120ms",
          "&:hover": { bgcolor: "action.hover" },
        }),
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
        {icon && <MaterialSymbol icon={icon} size={18} color={iconColor} />}
        <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.35 }}>
          {label}
        </Typography>
      </Box>
      <Typography variant="h5" sx={{ fontWeight: 700 }} {...{ [METRIC_VALUE_ATTR]: "" }}>
        {value ?? "—"}
      </Typography>
      {subtitle && (
        <Typography variant="caption" color="text.secondary">
          {subtitle}
        </Typography>
      )}
    </Paper>
  );
}
