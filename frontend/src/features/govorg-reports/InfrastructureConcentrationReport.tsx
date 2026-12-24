/** Infrastructure dependencies and concentration (FC05-15). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useDateFormat } from "@/hooks/useDateFormat";
import { assessmentCoverage, CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "./parts";
import { PathLinks, usePathNames, usePathText } from "./PathLinks";
import type { Capacity, InfrastructureConcentration } from "./types";
import { useFieldValue } from "./useFieldValue";

type Scope = InfrastructureConcentration["scopes"][number];
type App = InfrastructureConcentration["applications"][number];

export default function InfrastructureConcentrationReport() {
  const { t } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const { text, typeName } = useFieldValue();
  const pathText = usePathText();
  const pathNames = usePathNames();
  const cols = useMemo(() => {
    const capacity = (c: Capacity, unit: "cores" | "vcpu"): string => {
      if (c.count === 0) return "—";
      const figures = t(`govorg.infra.${unit}`, { n: c.count, cpu: c.cpu ?? "?", ram: c.ram_gb ?? "?" });
      return c.missing ? `${figures} (${t("govorg.infra.missing", { n: c.missing })})` : figures;
    };
    const scopes: Column<Scope>[] = [
      { label: t("govorg.infra.place"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.infra.kind"), text: (r) => typeName(r.type) },
      { label: t("govorg.infra.assets"), text: (r) => Object.entries(r.assets).map(([key, n]) => `${typeName(key)}: ${n}`).join(", ") || "—" },
      { label: t("govorg.infra.hosts"), text: (r) => capacity(r.hosts, "cores") },
      { label: t("govorg.infra.physicalServers"), text: (r) => capacity(r.physical_servers, "cores") },
      { label: t("govorg.infra.virtualServers"), text: (r) => capacity(r.virtual_servers, "vcpu") },
      {
        label: t("govorg.infra.unknown"),
        text: (r) =>
          [
            r.untyped_servers && t("govorg.infra.untyped", { n: r.untyped_servers }),
            r.without_environment && t("govorg.infra.noEnvironment", { n: r.without_environment }),
          ]
            .filter(Boolean)
            .join(", ") || "—",
      },
      { label: t("govorg.infra.applications"), text: (r) => pathNames(r.applications), cell: (r) => (r.applications.length ? <PathLinks cards={r.applications} pathText={pathText} /> : "—") },
      { label: t("govorg.infra.critical"), text: (r) => names(r.critical), cell: (r) => <CardLinks cards={r.critical} /> },
      { label: t("govorg.infra.oldest"), text: (r) => (r.oldest_update ? formatDate(r.oldest_update) : "—") },
    ];
    const apps: Column<App>[] = [
      { label: t("govorg.infra.application"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.tech.criticality"), text: (r) => (r.criticality ? text("criticality", r.criticality) : t("govorg.notAssessed")) },
      { label: t("govorg.infra.runsOn"), text: (r) => names(r.hosts) || t("govorg.notRecorded"), cell: (r) => <CardLinks cards={r.hosts} empty={t("govorg.notRecorded")} /> },
      { label: t("govorg.infra.locations"), text: (r) => names(r.locations) || t("govorg.notRecorded"), cell: (r) => <CardLinks cards={r.locations} empty={t("govorg.notRecorded")} /> },
      {
        label: t("govorg.infra.review"),
        text: (r) => (r.review ? t("govorg.infra.oneHost") : "—"),
        cell: (r) => (r.review ? <StatusChip label={t("govorg.infra.oneHost")} tone="warning" /> : "—"),
      },
    ];
    return { scopes, apps };
  }, [t, text, typeName, formatDate, pathText, pathNames]);

  return (
    <GovorgReport<InfrastructureConcentration>
      title={t("govorg.infra.title")}
      icon="dns"
      help={t("govorg.infra.help")}
      path="/reports/govorg/infrastructure-concentration"
      sheets={(d) => [
        sheet(t("govorg.infra.places"), cols.scopes, d.scopes),
        sheet(t("govorg.infra.applications"), cols.apps, d.applications),
      ]}
    >
      {({ summary: s, ...d }) => (
        <>
          <Metrics
            items={[
              { label: t("govorg.infra.hosted"), value: s.hosted, help: t("govorg.ofTotal", { part: s.hosted, total: s.applications }) },
              { label: t("govorg.infra.critical"), value: s.critical },
              { ...assessmentCoverage(t, s.criticality_known, s.applications), label: t("govorg.infra.criticalityKnown") },
              { label: t("govorg.infra.oneHostCount"), value: s.one_host, help: t("govorg.infra.oneHostHelp") },
              { label: t("govorg.infra.withoutLocation"), value: s.without_location },
            ]}
          />
          <ReportTable title={t("govorg.infra.places")} columns={cols.scopes} rows={d.scopes} rowKey={(r) => r.id} empty={t("govorg.none")} />
          <ReportTable title={t("govorg.infra.applications")} columns={cols.apps} rows={d.applications} rowKey={(r) => r.id} empty={t("govorg.none")} />
        </>
      )}
    </GovorgReport>
  );
}
