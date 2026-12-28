/** Gap Summary: every architecture change by kind, with the work that delivers it. */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Typography from "@mui/material/Typography";
import {
  CardLinks,
  inReaderLanguage,
  Metrics,
  names,
  ReportTable,
  sheet,
  StatusChip,
  type Column,
} from "@/features/govorg-reports/parts";
import { useFieldValue } from "@/features/govorg-reports/useFieldValue";
import { useApiQuery } from "@/hooks/useApiQuery";
import ReportShell from "./ReportShell";
import { allChanges, CHANGE_KINDS, type ClassifiedChange, type GapReport } from "./gapReport";

export default function GapSummaryReport() {
  const { t, i18n } = useTranslation("reports");
  const { text, typeName } = useFieldValue();
  const { data: raw, loading, error } = useApiQuery<GapReport>("/reports/gap-analysis");
  const data = useMemo(() => inReaderLanguage(raw, i18n.language), [raw, i18n.language]);
  const rows = useMemo(() => (data ? allChanges(data) : []), [data]);
  const count = (kind: string) => rows.filter((r) => r.kind === kind).length;
  const statesDelivery = data?.summary.delivered != null;

  const columns = useMemo<Column<ClassifiedChange>[]>(() => {
    const delivery: Column<ClassifiedChange> = {
      label: t("govorg.change.delivery"),
      text: (r) => t(`govorg.change.scope.${r.delivery}`),
    };
    return [
      { label: t("gapSummary.col.element"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("gapSummary.col.type"), text: (r) => typeName(r.type) },
      {
        label: t("gapSummary.col.gapType"),
        text: (r) => t(`gapReport.kind.${r.kind}`),
        cell: (r) => (
          <StatusChip
            label={t(`gapReport.kind.${r.kind}`)}
            tone={r.kind === "not_recorded" ? "warning" : "default"}
          />
        ),
      },
      ...(statesDelivery ? [delivery] : []),
      {
        label: t("gapSummary.col.priority"),
        text: (r) => (r.priority ? text("priority", r.priority) : t("govorg.notRecorded")),
      },
      {
        label: t("gapSummary.col.initiatives"),
        text: (r) => names(r.initiatives),
        cell: (r) => <CardLinks cards={r.initiatives} />,
      },
    ];
  }, [t, text, typeName, statesDelivery]);

  return (
    <ReportShell
      title={t("gapSummary.title")}
      icon="difference"
      loading={loading}
      error={error}
      description={t("gapSummary.subtitle")}
      hasTableToggle={false}
      disableExport={!data}
      exportFormats={["xlsx"]}
      buildExportData={() => ({ title: t("gapSummary.title"), sheets: [sheet(t("gapSummary.title"), columns, rows)] })}
    >
      {data && (
        <>
          <Metrics
            items={[
              { label: t("gapSummary.metric.total"), value: rows.length },
              ...CHANGE_KINDS.map((kind) => ({ label: t(`gapReport.kind.${kind}`), value: count(kind) })),
              ...(statesDelivery ? [{ label: t("govorg.change.scope.delivered"), value: data.summary.delivered }] : []),
              { label: t("gapReport.withoutWork"), value: data.summary.untraceable },
            ]}
          />
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 900 }}>
            {t("gapSummary.priorityHelp")}
          </Typography>
          <ReportTable columns={columns} rows={rows} rowKey={(r) => r.id} empty={t("gapSummary.noGaps")} />
        </>
      )}
    </ReportShell>
  );
}
