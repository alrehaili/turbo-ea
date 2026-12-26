/** Mandate coverage and responsibility (FC05-03). */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { DateField } from "@/components/DateField";
import { useDateFormat } from "@/hooks/useDateFormat";
import { todayIsoDate } from "@/lib/dates";
import { CardLinks, GovorgReport, Metrics, names, pct, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { MandateCoverage } from "./types";

type Row = MandateCoverage["mandates"][number];

export default function MandateCoverageReport() {
  const { t } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const [asOf, setAsOf] = useState(() => todayIsoDate());
  const columns = useMemo<Column<Row>[]>(() => {
    const covered = (r: Row) => t(`govorg.mandate.covered.${r.covered === null ? "not_counted" : r.covered ? "yes" : "no"}`);
    return [
      { label: t("govorg.mandate.mandate"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      {
        label: t("govorg.mandate.validity"),
        text: (r) => t(`govorg.mandate.state.${r.state}`),
        cell: (r) => (
          <>
            <StatusChip label={t(`govorg.mandate.state.${r.state}`)} tone={r.state === "effective" ? "success" : r.state === "unknown" ? "warning" : "default"} />
            <Typography variant="caption" color="text.secondary" component="div">
              {r.effective_from ? formatDate(r.effective_from) : "—"} – {r.effective_to ? formatDate(r.effective_to) : "—"}
            </Typography>
          </>
        ),
      },
      { label: t("govorg.mandate.source"), text: (r) => r.source },
      {
        label: t("govorg.mandate.accountable"),
        text: (r) => r.accountable?.name ?? t(`govorg.mandate.responsibility.${r.responsibility}`),
        cell: (r) =>
          r.accountable ? (
            <CardLinks cards={[r.accountable]} />
          ) : (
            <>
              <StatusChip label={t(`govorg.mandate.responsibility.${r.responsibility}`)} tone="warning" />
              {r.units.length > 0 && (
                <Box sx={{ mt: 0.5 }}>
                  <CardLinks cards={r.units} />
                </Box>
              )}
            </>
          ),
      },
      {
        label: t("govorg.mandate.realized"),
        text: (r) => names(r.realized_through),
        cell: (r) =>
          r.realized_through.length === 0
            ? "—"
            : r.realized_through.map((c) => (
                <Box key={c.id}>
                  <CardLinks cards={[c]} />
                  {c.owners.length > 0 && (
                    <Typography variant="caption" color="text.secondary" component="div">
                      {t("govorg.mandate.ownedBy", { names: names(c.owners) })}
                    </Typography>
                  )}
                </Box>
              )),
      },
      { label: t("govorg.mandate.fulfilled"), text: (r) => names(r.fulfilled_through), cell: (r) => <CardLinks cards={r.fulfilled_through} /> },
      {
        label: t("govorg.mandate.structural"),
        text: covered,
        cell: (r) => <StatusChip label={covered(r)} tone={r.covered === null ? "default" : r.covered ? "success" : "error"} />,
      },
      {
        label: t("govorg.mandate.assessment"),
        text: (r) => t(`govorg.mandate.assessment.${r.assessment ?? "hidden"}`),
        cell: (r) => (
          <StatusChip
            label={t(`govorg.mandate.assessment.${r.assessment ?? "hidden"}`)}
            tone={r.assessment === "assessed" ? "success" : r.assessment === "partially_assessed" ? "warning" : "default"}
          />
        ),
      },
      { label: t("govorg.mandate.effectiveness"), text: () => t("govorg.notAssessed") },
    ];
  }, [t, formatDate]);

  return (
    <GovorgReport<MandateCoverage>
      title={t("govorg.mandate.title")}
      icon="gavel"
      help={t("govorg.mandate.help")}
      path={`/reports/govorg/mandates?as_of=${asOf || todayIsoDate()}`}
      toolbar={<DateField size="small" label={t("govorg.mandate.asOf")} value={asOf} onChange={setAsOf} />}
      sheets={(d) => [sheet(t("govorg.mandate.title"), columns, d.mandates)]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              {
                label: t("govorg.mandate.coverage"),
                value: pct(d.summary.coverage_pct),
                help: t("govorg.ofTotal", { part: d.summary.covered, total: d.summary.eligible }),
              },
              // Counted from recorded assessments of the mandates, never from what is known about them.
              {
                label: t("govorg.assessmentCoverage"),
                value: d.sees_assessments ? pct(d.summary.assessment_pct) : t("govorg.mandate.assessment.hidden"),
                help: d.sees_assessments ? t("govorg.ofTotal", { part: d.summary.assessed, total: d.summary.eligible }) : undefined,
              },
              ...(d.sees_assessments
                ? [
                    { label: t("govorg.mandate.assessment.partially_assessed"), value: d.summary.partially_assessed ?? 0 },
                    { label: t("govorg.mandate.assessment.not_assessed"), value: d.summary.not_assessed ?? 0 },
                  ]
                : []),
              { label: t("govorg.mandate.effectiveness"), value: t("govorg.notAssessed"), help: t("govorg.mandate.effectivenessHelp") },
              { label: t("govorg.mandate.responsibility.unassigned"), value: d.summary.unassigned },
              { label: t("govorg.mandate.responsibility.ambiguous"), value: d.summary.ambiguous },
              { label: t("govorg.mandate.withoutRealization"), value: d.summary.without_realization },
              { label: t("govorg.mandate.state.unknown"), value: d.summary.unknown, help: t("govorg.mandate.unknownHelp") },
              { label: t("govorg.mandate.notCounted"), value: d.summary.expired + d.summary.future + d.summary.suspended },
            ]}
          />
          <Box component="ul" sx={{ mt: 0, mb: 3, pl: 2.5, color: "text.secondary", typography: "body2" }}>
            <li>{t("govorg.mandate.define.structural")}</li>
            <li>{t("govorg.mandate.define.assessment")}</li>
            <li>{t("govorg.mandate.define.effectiveness")}</li>
          </Box>
          <ReportTable columns={columns} rows={d.mandates} rowKey={(r) => r.id} empty={t("govorg.mandate.empty")} />
        </>
      )}
    </GovorgReport>
  );
}
