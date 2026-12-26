/** Capability coverage, ownership and maturity (FC05-04), with the heatmap of FC05-05. */
import { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import { useDateFormat } from "@/hooks/useDateFormat";
import { inkOn } from "@/lib/color";
import { HEATMAP_RAMP, STATUS_COLORS } from "@/theme/tokens";
import { assessmentCoverage, CardLinks, GovorgReport, Metrics, names, pct, ReportTable, sheet, StatusChip, type Column } from "./parts";
import { PathLinks, usePathNames, usePathText } from "./PathLinks";
import type { CapabilityCoverage, CapabilityRow } from "./types";
import { useFieldValue } from "./useFieldValue";

const OVERLAYS = ["confirmed", "target", "gap", "importance", "realization"] as const;
type Overlay = (typeof OVERLAYS)[number];
const REALIZATION_FILL = {
  approved: STATUS_COLORS.success,
  not_approved: STATUS_COLORS.warning,
  none: STATUS_COLORS.error,
};

/** Applications that support it directly, then those that do through a part. */
const supporting = (r: CapabilityRow) => [...r.applications, ...r.applications_through_parts];

/** The top of the tree each row belongs to; a loop or hidden parent is its own top. */
export function groupByRoot(rows: CapabilityRow[]): { root: CapabilityRow; below: CapabilityRow[] }[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const rootOf = (row: CapabilityRow) => {
    const seen = new Set<string>();
    let at = row;
    while (at.parent_id && byId.has(at.parent_id) && !seen.has(at.id)) {
      seen.add(at.id);
      at = byId.get(at.parent_id)!;
    }
    return seen.has(at.id) ? row : at;
  };
  const groups = new Map<string, { root: CapabilityRow; below: CapabilityRow[] }>();
  for (const row of rows) {
    const root = rootOf(row);
    const group = groups.get(root.id) ?? { root, below: [] };
    if (row.id !== root.id) group.below.push(row);
    groups.set(root.id, group);
  }
  return [...groups.values()];
}

export default function CapabilityCoverageReport() {
  const { t } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const { palette } = useTheme();
  const { text, option } = useFieldValue();
  const [overlay, setOverlay] = useState<Overlay>("confirmed");
  const pathText = usePathText();
  const pathNames = usePathNames();

  const columns = useMemo<Column<CapabilityRow>[]>(
    () => [
      { label: t("govorg.capability.capability"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.capability.importance"), text: (r) => text("strategicImportance", r.importance) },
      {
        label: t("govorg.owners"),
        text: (r) => names(r.owners) || t("govorg.capability.noOwner"),
        cell: (r) => (r.owners.length ? <CardLinks cards={r.owners} /> : <StatusChip label={t("govorg.capability.noOwner")} tone="warning" />),
      },
      {
        label: t("govorg.capability.realization"),
        text: (r) => t(`govorg.capability.realized.${r.realization}`),
        cell: (r) => (
          <>
            <StatusChip
              label={t(`govorg.capability.realized.${r.realization}`)}
              tone={r.realization === "approved" ? "success" : r.realization === "none" ? "error" : "warning"}
            />
            {r.realized_through.length > 0 && (
              <Box>
                <CardLinks cards={r.realized_through} />
              </Box>
            )}
          </>
        ),
      },
      {
        label: t("govorg.capability.applications"),
        text: (r) => pathNames(supporting(r)),
        cell: (r) => (supporting(r).length ? <PathLinks cards={supporting(r)} pathText={pathText} /> : "—"),
      },
      { label: t("govorg.capability.parts"), text: (r) => names(r.parts), cell: (r) => <CardLinks cards={r.parts} /> },
      {
        label: t("govorg.capability.confirmed"),
        text: (r) => r.confirmed_level ?? t("govorg.notAssessed"),
        cell: (r) => (
          <>
            {r.confirmed_level ?? t("govorg.notAssessed")}
            {r.confirmed_on && (
              <Typography variant="caption" color="text.secondary" component="div">
                {formatDate(r.confirmed_on)}
              </Typography>
            )}
          </>
        ),
      },
      { label: t("govorg.capability.recorded"), text: (r) => r.recorded_level },
      { label: t("govorg.capability.target"), text: (r) => r.target_level },
      {
        label: t("govorg.capability.gap"),
        text: (r) => (r.gap ? `${r.gap.reference}: ${r.gap.remaining ?? "—"} (${t(`govorg.gap.status.${r.gap.status}`)})` : null),
      },
    ],
    [t, text, formatDate, pathNames, pathText],
  );

  const tile = (r: CapabilityRow): { value: string; fill?: string } => {
    if (overlay === "realization")
      return { value: t(`govorg.capability.realized.${r.realization}`), fill: REALIZATION_FILL[r.realization] };
    if (overlay === "importance")
      return r.importance
        ? { value: text("strategicImportance", r.importance), fill: option("strategicImportance", r.importance)?.color }
        : { value: t("govorg.notRecorded") };
    const level = overlay === "confirmed" ? r.confirmed_level : overlay === "target" ? r.target_level : (r.gap?.remaining ?? null);
    // Not assessed has no colour: it is not a low level.
    if (level === null) return { value: t(overlay === "gap" ? "govorg.capability.noGap" : "govorg.notAssessed") };
    return { value: String(level), fill: HEATMAP_RAMP[palette.mode][Math.min(9, level * 2 - 1 < 0 ? 0 : level * 2 - 1)] };
  };
  const box = (r: CapabilityRow, main = false) => {
    const { value, fill } = tile(r);
    return (
      <Box
        key={r.id}
        component={RouterLink}
        to={`/cards/${r.id}`}
        sx={{
          display: "block",
          p: 1,
          mb: main ? 1 : 0,
          borderRadius: 1,
          textDecoration: "none",
          border: 1,
          borderStyle: fill ? "solid" : "dashed",
          borderColor: "divider",
          bgcolor: fill,
          color: fill ? inkOn(fill) : "text.primary",
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: main ? 700 : 500 }} dir="auto">
          {r.name}
        </Typography>
        <Typography variant="caption">{value}</Typography>
      </Box>
    );
  };

  return (
    <GovorgReport<CapabilityCoverage>
      title={t("govorg.capability.title")}
      icon="grid_view"
      help={t("govorg.capability.help")}
      path="/reports/govorg/capabilities"
      toolbar={
        <TextField select size="small" label={t("govorg.capability.overlay")} value={overlay} onChange={(e) => setOverlay(e.target.value as Overlay)} sx={{ minWidth: 220 }}>
          {OVERLAYS.map((o) => (
            <MenuItem key={o} value={o}>
              {t(`govorg.capability.overlayOf.${o}`)}
            </MenuItem>
          ))}
        </TextField>
      }
      sheets={(d) => [sheet(t("govorg.capability.title"), columns, d.capabilities)]}
    >
      {(d) => (
        <>
          {!d.assessments_included && (
            <Alert severity="info" sx={{ mb: 2 }}>
              {t("govorg.capability.assessmentsHidden")}
            </Alert>
          )}
          <Metrics
            items={[
              {
                label: t("govorg.capability.coverage"),
                value: pct(d.summary.coverage_pct),
                help: t("govorg.ofTotal", { part: d.summary.covered, total: d.summary.capabilities }),
              },
              assessmentCoverage(
                t,
                d.summary.capabilities - (d.summary.maturity.not_assessed ?? 0),
                d.summary.capabilities,
              ),
              {
                label: t("govorg.capability.supportingApplications"),
                value: d.summary.applications,
                help: t("govorg.capability.applicationsHelp"),
              },
              { label: t("govorg.capability.noOwner"), value: d.summary.without_owner },
              { label: t("govorg.capability.withoutRealization"), value: d.summary.without_realization },
              { label: t("govorg.notAssessed"), value: d.summary.maturity.not_assessed ?? 0, help: t("govorg.capability.notAssessedHelp") },
              { label: t("govorg.capability.openGaps"), value: d.summary.open_gaps },
            ]}
          />
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 2, mb: 3 }}>
            {groupByRoot(d.capabilities).map(({ root, below }) => (
              <Paper key={root.id} variant="outlined" sx={{ p: 1.5 }}>
                {box(root, true)}
                <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1 }}>{below.map((r) => box(r))}</Box>
              </Paper>
            ))}
          </Box>
          <ReportTable title={t("govorg.capability.capabilities")} columns={columns} rows={d.capabilities} rowKey={(r) => r.id} empty={t("govorg.capability.empty")} />
        </>
      )}
    </GovorgReport>
  );
}
