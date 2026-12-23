/** Gap identification, closure plan and register (FC05-05). */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import GapDialog from "./GapDialog";
import { CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { Gap } from "./types";

type Rows = Gap[] & { restricted?: boolean };
/** The most the server returns in one answer. */
const LIMIT = 500;
const STATUSES = ["open", "closure_submitted", "closed", "withdrawn"] as const;
const TONE = { open: "warning", closure_submitted: "info", closed: "success", withdrawn: "default" } as const;

export default function CapabilityGapsReport() {
  const { t } = useTranslation("reports");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const columns = useMemo<Column<Gap>[]>(() => {
    const current = (r: Gap) =>
      r.basis === "maturity"
        ? (r.progress.current_level ?? r.original.current_level)
        : t(`govorg.coverage.${r.progress.current_coverage ?? r.original.current_coverage}`);
    return [
      { label: t("govorg.gap.reference"), text: (r) => r.reference },
      { label: t("govorg.capability.capability"), text: (r) => r.card.name },
      { label: t("govorg.gap.basis"), text: (r) => t(`govorg.gap.basisOf.${r.basis}`) },
      {
        label: t("govorg.status"),
        text: (r) => t(`govorg.gap.status.${r.status}`),
        cell: (r) => <StatusChip label={t(`govorg.gap.status.${r.status}`)} tone={TONE[r.status]} />,
      },
      { label: t("govorg.gap.originalGap"), text: (r) => r.original.gap },
      { label: t("govorg.gap.currentLevel"), text: current },
      { label: t("govorg.capability.target"), text: (r) => r.target.level ?? r.target.acceptance_criteria },
      { label: t("govorg.gap.remaining"), text: (r) => r.progress.remaining_gap },
      {
        label: t("govorg.gap.projects"),
        text: (r) => names(r.projects),
        cell: (r) => (r.projects.length ? <span onClick={(e) => e.stopPropagation()}><CardLinks cards={r.projects} /></span> : t("govorg.gap.noPlan")),
      },
    ];
  }, [t]);

  return (
    <>
      <GovorgReport<Rows>
        title={t("govorg.gap.title")}
        icon="stacked_line_chart"
        help={t("govorg.gap.help")}
        path={`/architecture-gaps?limit=${LIMIT}${status ? `&status=${status}` : ""}`}
        refetchKey={version}
        toolbar={
          <TextField select size="small" label={t("govorg.status")} value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 200 }}>
            <MenuItem value="">{t("govorg.all")}</MenuItem>
            {STATUSES.map((s) => (
              <MenuItem key={s} value={s}>
                {t(`govorg.gap.status.${s}`)}
              </MenuItem>
            ))}
          </TextField>
        }
        sheets={(rows) => [sheet(t("govorg.gap.title"), columns, rows)]}
      >
        {(rows) => (
          <>
            <Metrics
              items={STATUSES.map((s) => ({
                label: t(`govorg.gap.status.${s}`),
                value: rows.filter((r) => r.status === s).length,
                help: rows.length === LIMIT ? t("govorg.gap.limit", { n: LIMIT }) : undefined,
              }))}
            />
            <ReportTable columns={columns} rows={rows} rowKey={(r) => r.id} empty={t("govorg.gap.empty")} onRow={(r) => setOpen(r.id)} />
          </>
        )}
      </GovorgReport>
      {open && <GapDialog id={open} onClose={() => setOpen(null)} onChanged={() => setVersion((v) => v + 1)} />}
    </>
  );
}
