/** Service and process digitization (FC05-06). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useDateFormat } from "@/hooks/useDateFormat";
import { assessmentCoverage, CardLinks, GovorgReport, Metrics, names, pct, ProposedRule, ReportTable, share, sheet, type Column } from "./parts";
import type { CandidateDelivery, CardRef, Digitization } from "./types";
import { useFieldValue } from "./useFieldValue";

type Service = Digitization["services"][number];
type Process = Digitization["processes"][number];
type Candidate = Digitization["candidates"][number];
type Shares = Digitization["distribution"];
type Channel = [key: string, services: number];

const LEVELS = ["0", "1", "2", "3", "4"];

export default function ServiceDigitizationReport() {
  const { t } = useTranslation("reports");
  const { text, list, typeName } = useFieldValue();
  const { formatDate } = useDateFormat();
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
    const facts = (p: CandidateDelivery) =>
      [
        text("changeAction", p.action),
        text("projectStatus", p.status),
        p.delivery_status ? text("deliveryStatus", p.delivery_status) : t("govorg.change.scope.not_stated"),
        p.end_date ? formatDate(p.end_date) : t("govorg.change.reason.undated"),
        p.through && t("govorg.strategy.through", { name: p.through.name }),
      ]
        .filter(Boolean)
        .join(" · ");
    const delivery = (label: string, of: (r: Candidate) => CandidateDelivery[]): Column<Candidate> => ({
      label,
      text: (r) => of(r).map((p) => `${p.name} (${facts(p)})`).join("; ") || t("govorg.digital.noProject"),
      cell: (r) =>
        of(r).length === 0
          ? t("govorg.digital.noProject")
          : of(r).map((p) => (
              <Box key={`${p.id}|${p.through?.id}|${p.action}`}>
                <CardLinks cards={[p]} />
                <Typography variant="caption" color="text.secondary" component="div">
                  {facts(p)}
                </Typography>
              </Box>
            )),
    });
    const candidates: Column<Candidate>[] = [
      { label: t("govorg.card"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.type"), text: (r) => typeName(r.type) },
      { label: t("govorg.digital.automation"), text: (r) => level(r.automation) },
      { label: t("govorg.digital.eligibility"), text: (r) => t(`govorg.digital.eligible.${r.eligibility}`) },
      { label: t("govorg.owners"), text: (r) => names(r.owners), cell: (r) => <CardLinks cards={r.owners} /> },
      delivery(t("govorg.digital.directProjects"), (r) => r.direct),
      delivery(t("govorg.digital.indirectProjects"), (r) => r.indirect),
    ];
    const unknown: Column<CardRef>[] = [
      { label: t("govorg.card"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.type"), text: (r) => typeName(r.type) },
    ];
    return { services, processes, levels, channels, candidates, unknown };
  }, [t, text, list, typeName, formatDate]);

  return (
    <GovorgReport<Digitization>
      title={t("govorg.digital.title")}
      icon="devices"
      help={t("govorg.digital.help")}
      path="/reports/govorg/digitization"
      sheets={(d) => [
        sheet(t("govorg.digital.distribution"), cols.levels(d.distribution), LEVELS),
        sheet(t("govorg.digital.candidates"), cols.candidates, d.candidates),
        sheet(t("govorg.digital.levelUnknown"), cols.unknown, d.level_unknown),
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
            <ProposedRule ratified={d.candidate_summary.rule_ratified}>
              {t("govorg.digital.rule", { level: d.candidate_summary.max_level })}
            </ProposedRule>
            <Metrics
              items={[
                { label: t("govorg.digital.candidates"), value: d.candidate_summary.candidates },
                { label: t("govorg.digital.withProject"), value: d.candidate_summary.with_project },
                { label: t("govorg.digital.onlyIndirect"), value: d.candidate_summary.only_indirect },
                { label: t("govorg.digital.withoutProject"), value: d.candidate_summary.without_project },
                { label: t("govorg.digital.eligibilityUnknown"), value: d.candidate_summary.eligibility_unknown },
                { label: t("govorg.digital.levelUnknown"), value: d.candidate_summary.level_unknown, help: t("govorg.digital.levelUnknownHelp") },
              ]}
            />
            <ReportTable title={t("govorg.digital.candidates")} columns={cols.candidates} rows={d.candidates} rowKey={(r) => r.id} empty={t("govorg.digital.noCandidate")} />
            <ReportTable title={t("govorg.digital.levelUnknown")} columns={cols.unknown} rows={d.level_unknown} rowKey={(r) => r.id} empty={t("govorg.none")} />
            <ReportTable title={t("govorg.digital.services")} columns={cols.services} rows={d.services} rowKey={(r) => r.id} empty={t("govorg.none")} />
            <ReportTable title={t("govorg.digital.processes")} columns={cols.processes} rows={d.processes} rowKey={(r) => r.id} empty={t("govorg.none")} />
            <ReportTable title={t("govorg.digital.channelCount")} columns={cols.channels} rows={Object.entries(d.channels)} rowKey={([key]) => key} empty={t("govorg.none")} />
          </>
        );
      }}
    </GovorgReport>
  );
}
