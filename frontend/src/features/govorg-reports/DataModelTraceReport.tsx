/** The conceptual to logical to physical trace (FC05-17). A shared name is no trace. */
import { useMemo } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { CardLinks, GovorgReport, Metrics, names, pct, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { DataModelTrace, TraceStep } from "./types";

type Row = DataModelTrace["concepts"][number];
const TONE = { complete: "success", partial: "warning", not_assessed: "default" } as const;

export default function DataModelTraceReport() {
  const { t } = useTranslation("reports");
  const columns = useMemo<Column<Row>[]>(() => {
    const issues = (s: TraceStep) => s.issues.map((i) => t(`govorg.trace.issue.${i}`)).join(", ");
    const step = (s: TraceStep) =>
      [
        `${s.namespace ? `${s.namespace}.` : ""}${s.entity ?? "—"} (${s.model}, ${t(`govorg.trace.kind.${s.kind}`)})`,
        s.pinned !== null && t("govorg.trace.pinned", { n: s.pinned }),
        issues(s),
        s.in_catalog === false && t("govorg.trace.catalogOf.not_verified"),
      ]
        .filter(Boolean)
        .join(" · ");
    return [
      { label: t("govorg.trace.concept"), text: (r) => r.concept },
      {
        label: t("govorg.trace.model"),
        text: (r) => `${r.model} (${t(`govorg.trace.standing.${r.standing}`)})`,
        cell: (r) => (
          <>
            <Link component={RouterLink} to={`/data-models/${r.model_id}`} dir="auto">
              {r.model}
            </Link>
            <Typography variant="caption" color="text.secondary" component="div">
              {t(`govorg.trace.standing.${r.standing}`)}
            </Typography>
          </>
        ),
      },
      { label: t("govorg.data.data"), text: (r) => names(r.data), cell: (r) => <CardLinks cards={r.data} /> },
      {
        label: t("govorg.trace.trace"),
        text: (r) => t(`govorg.trace.status.${r.status}`),
        cell: (r) => <StatusChip label={t(`govorg.trace.status.${r.status}`)} tone={TONE[r.status]} />,
      },
      {
        label: t("govorg.trace.catalog"),
        text: (r) => (r.catalog ? t(`govorg.trace.catalogOf.${r.catalog}`) : "—"),
      },
      {
        label: t("govorg.trace.chains"),
        text: (r) => r.chains.map((chain) => chain.map(step).join(" → ")).join("; "),
        cell: (r) =>
          r.chains.length === 0
            ? "—"
            : r.chains.map((chain, index) => (
                <Box key={index} sx={{ mb: 1 }}>
                  {chain.map((s, depth) => (
                    <Typography key={depth} variant="body2" sx={{ paddingInlineStart: depth * 2 }}>
                      {step(s)}
                    </Typography>
                  ))}
                </Box>
              )),
      },
    ];
  }, [t]);

  return (
    <GovorgReport<DataModelTrace>
      title={t("govorg.trace.title")}
      icon="account_tree"
      help={t("govorg.trace.help")}
      path="/reports/govorg/data-model-trace"
      sheets={(d) => [sheet(t("govorg.trace.title"), columns, d.concepts)]}
    >
      {(d) =>
        !d.available || !d.summary ? (
          <Alert severity="info">{t("govorg.trace.noAccess")}</Alert>
        ) : (
          <>
            <Metrics
              items={[
                {
                  label: t("govorg.trace.coverage"),
                  value: d.summary.coverage_pct === null ? t("govorg.notAssessed") : pct(d.summary.coverage_pct),
                  help: t("govorg.ofTotal", { part: d.summary.complete, total: d.summary.concepts }),
                },
                {
                  label: t("govorg.trace.catalogOf.verified"),
                  value: d.summary.catalog_verified,
                  help: t("govorg.ofTotal", { part: d.summary.catalog_verified, total: d.summary.complete }),
                },
                { label: t("govorg.trace.status.partial"), value: d.summary.partial },
                { label: t("govorg.trace.status.not_assessed"), value: d.summary.not_assessed },
                { label: t("govorg.trace.notApproved"), value: d.summary.not_approved, help: t("govorg.trace.notCounted") },
              ]}
            />
            <ReportTable columns={columns} rows={d.concepts} rowKey={(r) => r.id} empty={t("govorg.trace.empty")} />
          </>
        )
      }
    </GovorgReport>
  );
}
