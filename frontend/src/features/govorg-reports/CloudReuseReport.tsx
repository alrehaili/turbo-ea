/** Cloud reuse and demand (FC05-14). It never approves capacity or spending. */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import { useCurrency } from "@/hooks/useCurrency";
import { useDateFormat } from "@/hooks/useDateFormat";
import { assessmentCoverage, CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { CloudReuse } from "./types";
import { useFieldValue } from "./useFieldValue";

type Environment = CloudReuse["environments"][number];
type Demand = CloudReuse["demand"][number];

export default function CloudReuseReport() {
  const { t } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const { fmt } = useCurrency();
  const { text } = useFieldValue();
  const { environments, demand } = useMemo(() => {
    const environments: Column<Environment>[] = [
      { label: t("govorg.cloud.environment"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      {
        label: t("govorg.cloud.model"),
        text: (r) => [text("cloudDeploymentModel", r.deployment_model), ...r.service_model.map((m) => text("cloudServiceModel", m))].join(" · "),
      },
      { label: t("govorg.impact.environment"), text: (r) => r.environment.map((e) => text("environment", e)).join(", ") || "—" },
      {
        label: t("govorg.cloud.location"),
        text: (r) => [r.country && text("country", r.country), r.region && text("cloudRegion", r.region)].filter(Boolean).join(" · ") || t("govorg.notRecorded"),
      },
      { label: t("govorg.owners"), text: (r) => names(r.owners), cell: (r) => <CardLinks cards={r.owners} /> },
      { label: t("govorg.tech.provider"), text: (r) => names(r.providers), cell: (r) => <CardLinks cards={r.providers} /> },
      { label: t("govorg.cloud.consumers"), text: (r) => names(r.consumers), cell: (r) => <CardLinks cards={r.consumers} /> },
      {
        label: t("govorg.cloud.storage"),
        text: (r) =>
          r.storage
            .map((s) => {
              const known = s.usable_gb !== null && s.allocated_gb !== null;
              const amount = known
                ? t("govorg.cloud.storageOf", { allocated: s.allocated_gb, usable: s.usable_gb })
                : t("govorg.notRecorded");
              return `${s.name}: ${amount}${s.assessed_on ? ` (${formatDate(s.assessed_on)})` : ""}`;
            })
            .join("; ") || t("govorg.notRecorded"),
      },
      { label: t("govorg.cloud.planned"), text: (r) => r.planned_demand },
    ];
    const demand: Column<Demand>[] = [
      { label: t("govorg.project"), text: (r) => r.project.name, cell: (r) => <CardLinks cards={[r.project]} /> },
      { label: t("govorg.cloud.environment"), text: (r) => r.environment.name, cell: (r) => <CardLinks cards={[r.environment]} /> },
      { label: t("govorg.type"), text: (r) => t(`govorg.cloud.kind.${r.kind}`) },
      { label: t("govorg.status"), text: (r) => text("demandStatus", r.status) },
      { label: t("govorg.change.dates"), text: (r) => [r.start, r.end].map((d) => (d ? formatDate(d) : "—")).join(" – ") },
      {
        label: t("govorg.cloud.cost"),
        text: (r) =>
          !r.cost_visible ? t("govorg.time.costHidden") : r.annual_cost === null ? t("govorg.notRecorded") : fmt.format(r.annual_cost),
      },
      { label: t("govorg.cloud.funding"), text: (r) => (r.funding ? text("funding", r.funding) : t("govorg.notRecorded")) },
      { label: t("govorg.replace.openPoints"), text: (r) => r.open_points.map((p) => t(`govorg.cloud.open.${p}`)).join(", ") || "—" },
      {
        label: t("govorg.cloud.position"),
        text: (r) => (r.closed ? "—" : t(`govorg.cloud.positionOf.${r.position}`)),
        cell: (r) =>
          r.closed ? "—" : <StatusChip label={t(`govorg.cloud.positionOf.${r.position}`)} tone={r.position === "defer" ? "warning" : "default"} />,
      },
      { label: t("govorg.cloud.alternatives"), text: (r) => names(r.alternatives), cell: (r) => <CardLinks cards={r.alternatives} /> },
    ];
    return { environments, demand };
  }, [t, text, formatDate, fmt]);

  return (
    <GovorgReport<CloudReuse>
      title={t("govorg.cloud.title")}
      icon="cloud"
      help={t("govorg.cloud.help")}
      path="/reports/govorg/cloud"
      sheets={(d) => [
        sheet(t("govorg.cloud.environments"), environments, d.environments),
        sheet(t("govorg.cloud.demand"), demand, d.demand),
      ]}
    >
      {(d) => (
        <>
          <Alert severity="info" sx={{ mb: 2 }}>{t("govorg.cloud.roles")}</Alert>
          <Metrics
            items={[
              { label: t("govorg.cloud.environments"), value: d.summary.environments },
              {
                label: t("govorg.cloud.hosted"),
                value: d.summary.applications_in_cloud,
                help: t("govorg.ofTotal", { part: d.summary.applications_in_cloud, total: d.summary.applications }),
              },
              { label: t("govorg.cloud.planned"), value: d.summary.planned_demand },
              { label: t("govorg.cloud.open.not_funded"), value: d.summary.not_funded },
              { label: t("govorg.cloud.open.assessment"), value: d.summary.without_assessment },
              {
                ...assessmentCoverage(t, d.summary.readiness_assessed, d.summary.applications),
                label: t("govorg.cloud.readinessAssessed"),
              },
            ]}
          />
          <ReportTable title={t("govorg.cloud.environments")} columns={environments} rows={d.environments} rowKey={(r) => r.id} empty={t("govorg.cloud.empty")} />
          <ReportTable title={t("govorg.cloud.demand")} columns={demand} rows={d.demand} rowKey={(r) => r.id} empty={t("govorg.cloud.noDemand")} />
        </>
      )}
    </GovorgReport>
  );
}
