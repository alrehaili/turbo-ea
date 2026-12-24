/** Service and process digitization (FC05-06). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { assessmentCoverage, CardLinks, GovorgReport, Metrics, names, pct, ReportTable, share, sheet, type Column } from "./parts";
import type { Digitization } from "./types";
import { useFieldValue } from "./useFieldValue";

type Service = Digitization["services"][number];
type Process = Digitization["processes"][number];
type Shares = Digitization["distribution"];
type Channel = [key: string, services: number];

const LEVELS = ["0", "1", "2", "3", "4"];

export default function ServiceDigitizationReport() {
  const { t } = useTranslation("reports");
  const { text, list } = useFieldValue();
  const cols = useMemo(() => {
    const level = (value: string | null) => (value ? text("automationLevel", value) : t("govorg.notAssessed"));
    const applications: Column<Service | Process>[] = [
      { label: t("govorg.digital.supportedBy"), text: (r) => names(r.supported_by), cell: (r) => <CardLinks cards={r.supported_by} /> },
      { label: t("govorg.digital.automatedBy"), text: (r) => names(r.automated_by), cell: (r) => <CardLinks cards={r.automated_by} /> },
    ];
    const reach = (p: Service["platforms"][number]) =>
      p.scope.length ? `${p.name} (${list("channelScope", p.scope)})` : p.name;
    const services: Column<Service>[] = [
      { label: t("govorg.digital.service"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.owners"), text: (r) => names(r.owners), cell: (r) => <CardLinks cards={r.owners} /> },
      { label: t("govorg.digital.maturity"), text: (r) => (r.maturity ? text("serviceMaturity", r.maturity) : t("govorg.notAssessed")) },
      { label: t("govorg.digital.automation"), text: (r) => level(r.automation) },
      { label: t("govorg.digital.audience"), text: (r) => text("serviceAudience", r.audience) },
      { label: t("govorg.digital.channels"), text: (r) => list("deliveryChannel", r.channels) || t("govorg.notRecorded") },
      { label: t("govorg.digital.platforms"), text: (r) => r.platforms.map(reach).join(", ") || "—" },
      { label: t("govorg.digital.manual"), text: (r) => names(r.manual_processes), cell: (r) => <CardLinks cards={r.manual_processes} /> },
      ...applications,
    ];
    const processes: Column<Process>[] = [
      { label: t("govorg.digital.process"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.owners"), text: (r) => names(r.owners), cell: (r) => <CardLinks cards={r.owners} /> },
      { label: t("govorg.digital.maturity"), text: (r) => (r.maturity ? text("processMaturity", r.maturity) : t("govorg.notAssessed")) },
      { label: t("govorg.digital.automation"), text: (r) => level(r.automation) },
      { label: t("govorg.digital.services"), text: (r) => names(r.services), cell: (r) => <CardLinks cards={r.services} /> },
      ...applications,
    ];
    const levels = (d: Shares): Column<string>[] => {
      const of = (key: keyof Shares): Column<string> => ({
        label: t(`govorg.digital.${key}`),
        text: (l) => `${d[key].levels[l]} · ${pct(share(d[key].levels[l], d[key].assessed))}`,
      });
      return [{ label: t("govorg.digital.automation"), text: (l) => text("automationLevel", l) }, of("services"), of("processes")];
    };
    const channels: Column<Channel>[] = [
      { label: t("govorg.digital.channels"), text: ([key]) => text("deliveryChannel", key) },
      { label: t("govorg.digital.services"), text: ([, count]) => count },
    ];
    return { services, processes, levels, channels };
  }, [t, text, list]);

  return (
    <GovorgReport<Digitization>
      title={t("govorg.digital.title")}
      icon="devices"
      help={t("govorg.digital.help")}
      path="/reports/govorg/digitization"
      sheets={(d) => [
        sheet(t("govorg.digital.distribution"), cols.levels(d.distribution), LEVELS),
        sheet(t("govorg.digital.services"), cols.services, d.services),
        sheet(t("govorg.digital.processes"), cols.processes, d.processes),
        sheet(t("govorg.digital.channels"), cols.channels, Object.entries(d.channels)),
      ]}
    >
      {(d) => {
        const { services, processes } = d.distribution;
        const covered = (key: keyof Shares, part: { assessed: number; total: number }) => ({
          ...assessmentCoverage(t, part.assessed, part.total),
          label: t("govorg.digital.assessedOf", { what: t(`govorg.digital.${key}`) }),
        });
        return (
          <>
            <Metrics
              items={[
                { label: t("govorg.digital.services"), value: services.total },
                covered("services", services),
                { label: t("govorg.digital.processes"), value: processes.total },
                covered("processes", processes),
                { label: t("govorg.digital.withoutChannel"), value: d.without_channel },
              ]}
            />
            <ReportTable title={t("govorg.digital.distribution")} columns={cols.levels(d.distribution)} rows={LEVELS} rowKey={(l) => l} empty={t("govorg.none")} />
            <ReportTable title={t("govorg.digital.services")} columns={cols.services} rows={d.services} rowKey={(r) => r.id} empty={t("govorg.none")} />
            <ReportTable title={t("govorg.digital.processes")} columns={cols.processes} rows={d.processes} rowKey={(r) => r.id} empty={t("govorg.none")} />
            <ReportTable title={t("govorg.digital.channelCount")} columns={cols.channels} rows={Object.entries(d.channels)} rowKey={([key]) => key} empty={t("govorg.none")} />
          </>
        );
      }}
    </GovorgReport>
  );
}
