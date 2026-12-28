/**
 * Exception & Waiver Matrix: every exception to a standard with the status its
 * register shows (D-40). The page reads the status; it never works one out.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Typography from "@mui/material/Typography";
import {
  CardLinks,
  inReaderLanguage,
  Metrics,
  ReportTable,
  sheet,
  StatusChip,
  type Column,
} from "@/features/govorg-reports/parts";
import type { CardRef } from "@/features/govorg-reports/types";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import ReportShell from "./ReportShell";

const STATUSES = [
  "requested",
  "approved",
  "expired",
  "remediation_submitted",
  "remediated",
  "rejected",
  "withdrawn",
] as const;
type Status = (typeof STATUSES)[number];

const TONES: Partial<Record<Status, "success" | "warning" | "error" | "info">> = {
  requested: "info",
  approved: "success",
  expired: "error",
  remediation_submitted: "warning",
};

interface ExceptionRow {
  id: string;
  standard_id: string;
  card: CardRef | null;
  initiative: CardRef | null;
  status: Status;
  expiry_date: string | null;
  past_expiry: boolean;
  /** The highest level of the open risks linked to it; null when none is. */
  risk_level?: string | null;
  /** The reader may not see risks, which is not the same as none being linked. */
  risks_withheld?: boolean;
}

export default function ExceptionWaiverMatrix() {
  const { t, i18n } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const register = useApiQuery<ExceptionRow[]>("/tech-standards/exceptions");
  const standards = useApiQuery<{ id: string; name: string }[]>("/tech-standards");
  const ready = register.data !== undefined && standards.data !== undefined;
  const rows = useMemo(() => {
    const list = inReaderLanguage(register.data ?? [], i18n.language);
    return [...list].sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status));
  }, [register.data, i18n.language]);

  const columns = useMemo<Column<ExceptionRow>[]>(() => {
    const standardName = new Map((standards.data ?? []).map((s) => [s.id, s.name]));
    const late = (r: ExceptionRow) => r.past_expiry && r.status !== "expired";
    const status = (r: ExceptionRow) => t(`techStandards.excStatus.${r.status}`);
    return [
      {
        label: t("exceptionWaiver.col.item"),
        text: (r) => (r.card ?? r.initiative)?.name ?? null,
        cell: (r) => <CardLinks cards={[r.card ?? r.initiative]} />,
      },
      { label: t("exceptionWaiver.col.standard"), text: (r) => standardName.get(r.standard_id) ?? null },
      {
        label: t("exceptionWaiver.col.status"),
        text: (r) => (late(r) ? `${status(r)} (${t("exceptionWaiver.pastExpiry")})` : status(r)),
        cell: (r) => (
          <>
            <StatusChip label={status(r)} tone={TONES[r.status]} />
            {late(r) && (
              <Typography variant="caption" color="error" component="div">
                {t("exceptionWaiver.pastExpiry")}
              </Typography>
            )}
          </>
        ),
      },
      {
        label: t("exceptionWaiver.col.expiry"),
        text: (r) => (r.expiry_date ? formatDate(r.expiry_date) : t("govorg.notRecorded")),
      },
      {
        label: t("exceptionWaiver.col.risk"),
        text: (r) =>
          r.risks_withheld
            ? t("exceptionWaiver.riskWithheld")
            : r.risk_level
              ? t(`exceptionWaiver.riskLevel.${r.risk_level}`)
              : t("govorg.notRecorded"),
      },
    ];
  }, [t, formatDate, standards.data]);

  const title = t("exceptionWaiver.title");
  return (
    <ReportShell
      title={title}
      icon="published_with_changes"
      loading={register.loading || standards.loading}
      error={register.error ?? standards.error}
      description={t("exceptionWaiver.subtitle")}
      hasTableToggle={false}
      disableExport={!ready}
      exportFormats={["xlsx"]}
      buildExportData={() => ({ title, sheets: [sheet(title, columns, rows)] })}
    >
      {ready && (
        <>
          <Metrics
            items={[
              { label: t("exceptionWaiver.metric.total"), value: rows.length },
              ...STATUSES.map((s) => ({
                label: t(`techStandards.excStatus.${s}`),
                value: rows.filter((r) => r.status === s).length,
              })),
            ]}
          />
          <ReportTable columns={columns} rows={rows} rowKey={(r) => r.id} empty={t("exceptionWaiver.empty")} />
        </>
      )}
    </ReportShell>
  );
}
