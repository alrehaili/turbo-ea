/** The gap report turned round: per project or initiative, the changes it makes. */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import {
  CardLinks,
  inReaderLanguage,
  Metrics,
  names,
  ReportTable,
  sheet,
  type Column,
} from "@/features/govorg-reports/parts";
import { useFieldValue } from "@/features/govorg-reports/useFieldValue";
import { useApiQuery } from "@/hooks/useApiQuery";
import { fieldKey } from "@/lib/semantics";
import ReportShell from "./ReportShell";
import { allChanges, CHANGE_KINDS, type ChangeKind, type GapReport, type GapWork } from "./gapReport";
import type { CardRef } from "@/features/govorg-reports/types";

interface WorkRow extends GapWork {
  /** What this work does to each card, which another project may do differently. */
  changes: { kind: ChangeKind; cards: CardRef[] }[];
  total: number;
}

export function byWork(report: GapReport): WorkRow[] {
  const found = new Map<string, { work: GapWork; cards: Map<string, { kind: ChangeKind; card: CardRef }> }>();
  for (const change of allChanges(report)) {
    for (const work of change.initiatives) {
      const held = found.get(work.id) ?? { work, cards: new Map() };
      held.cards.set(change.id, { kind: work.kind, card: change });
      found.set(work.id, held);
    }
  }
  return [...found.values()]
    .map(({ work, cards }) => ({
      ...work,
      total: cards.size,
      changes: CHANGE_KINDS.map((kind) => ({
        kind,
        cards: [...cards.values()].filter((c) => c.kind === kind).map((c) => c.card),
      })).filter((c) => c.cards.length > 0),
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export default function InitiativeGapTraceability() {
  const { t, i18n } = useTranslation("reports");
  const { text } = useFieldValue();
  const { data: raw, loading, error } = useApiQuery<GapReport>("/reports/gap-analysis");
  const data = useMemo(() => inReaderLanguage(raw, i18n.language), [raw, i18n.language]);
  const rows = useMemo(() => (data ? byWork(data) : []), [data]);

  const columns = useMemo<Column<WorkRow>[]>(() => {
    const recorded = (field: string, value: string | null) => (value ? text(field, value) : t("govorg.notRecorded"));
    return [
      { label: t("initiativeGapTraceability.col.initiative"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("initiativeGapTraceability.col.status"), text: (r) => recorded(fieldKey("deliveryStatus"), r.status) },
      { label: t("initiativeGapTraceability.col.priority"), text: (r) => recorded("priority", r.priority) },
      { label: t("initiativeGapTraceability.col.gaps"), text: (r) => r.total },
      {
        label: t("initiativeGapTraceability.col.linkedGaps"),
        text: (r) => r.changes.map((c) => `${t(`gapReport.kind.${c.kind}`)}: ${names(c.cards)}`).join("; "),
        cell: (r) =>
          r.changes.map((c) => (
            <Box key={c.kind}>
              <Typography variant="caption" color="text.secondary" component="span">
                {t(`gapReport.kind.${c.kind}`)}:{" "}
              </Typography>
              <CardLinks cards={c.cards} />
            </Box>
          )),
      },
    ];
  }, [t, text]);

  const title = t("initiativeGapTraceability.title");
  return (
    <ReportShell
      title={title}
      icon="connect_without_contact"
      loading={loading}
      error={error}
      description={t("initiativeGapTraceability.subtitle")}
      hasTableToggle={false}
      disableExport={!data}
      exportFormats={["xlsx"]}
      buildExportData={() => ({ title, sheets: [sheet(title, columns, rows)] })}
    >
      {data && (
        <>
          <Metrics
            items={[
              { label: t("initiativeGapTraceability.metric.total"), value: rows.length },
              { label: t("initiativeGapTraceability.metric.totalGaps"), value: data.summary.total_changes },
              { label: t("gapReport.withoutWork"), value: data.summary.untraceable },
            ]}
          />
          <ReportTable columns={columns} rows={rows} rowKey={(r) => r.id} empty={t("initiativeGapTraceability.empty")} />
        </>
      )}
    </ReportShell>
  );
}
