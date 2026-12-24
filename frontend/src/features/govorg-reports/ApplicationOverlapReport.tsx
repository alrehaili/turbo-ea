/** Application overlap and reuse opportunities (FC05-08). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useRowAssessment } from "./AssessmentDialog";
import { CardLinks, GovorgReport, Metrics, names, pct, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { ApplicationOverlap } from "./types";

type Row = ApplicationOverlap["pairs"][number];
const subjectOf = (r: Row) => ({ card: r.first, related: r.second });

export default function ApplicationOverlapReport() {
  const { t } = useTranslation("reports");
  const assessment = useRowAssessment<Row>("application_overlap", subjectOf);
  const facts = useMemo(
    (): Column<Row>[] => [
      { label: t("govorg.overlap.first"), text: (r) => r.first.name, cell: (r) => <CardLinks cards={[r.first]} /> },
      { label: t("govorg.overlap.second"), text: (r) => r.second.name, cell: (r) => <CardLinks cards={[r.second]} /> },
      {
        label: t("govorg.overlap.basis"),
        text: (r) => t(`govorg.overlap.basisOf.${r.basis}`),
        cell: (r) => <StatusChip label={t(`govorg.overlap.basisOf.${r.basis}`)} tone={r.basis === "functional" ? "warning" : "default"} />,
      },
      { label: t("govorg.overlap.shared"), text: (r) => names(r.shared), cell: (r) => <CardLinks cards={r.shared} /> },
      { label: t("govorg.overlap.capabilities"), text: (r) => names(r.capabilities), cell: (r) => <CardLinks cards={r.capabilities} /> },
      { label: t("govorg.overlap.onlyFirst"), text: (r) => names(r.only_first), cell: (r) => <CardLinks cards={r.only_first} /> },
      { label: t("govorg.overlap.onlySecond"), text: (r) => names(r.only_second), cell: (r) => <CardLinks cards={r.only_second} /> },
      { label: t("govorg.overlap.similarity"), text: (r) => (r.similarity === null ? t("govorg.overlap.notComparable") : pct(r.similarity)) },
    ],
    [t],
  );
  const columns = (d: ApplicationOverlap) => (d.can_assess ? [...facts, assessment.column] : facts);
  const title = t("govorg.overlap.title");

  return (
    <GovorgReport<ApplicationOverlap>
      title={title}
      icon="filter_none"
      help={t("govorg.overlap.help")}
      path="/reports/govorg/application-overlap"
      refetchKey={assessment.version}
      sheets={(d) => [sheet(title, columns(d), d.pairs)]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              { label: t("govorg.overlap.pairs"), value: d.summary.functional, help: t("govorg.overlap.basisOf.functional") },
              { label: t("govorg.overlap.screening"), value: d.summary.pairs - d.summary.functional, help: t("govorg.overlap.basisOf.capability") },
              { label: t("govorg.overlap.decided"), value: d.summary.decided ?? "—", help: t("govorg.ofTotal", { part: d.summary.decided ?? "—", total: d.summary.pairs }) },
              {
                label: t("govorg.overlap.described"),
                value: t("govorg.ofTotal", { part: d.summary.comparable, total: d.summary.applications }),
                help: t("govorg.overlap.describedHelp"),
              },
            ]}
          />
          <ReportTable columns={columns(d)} rows={d.pairs} rowKey={(r) => r.id} empty={t("govorg.overlap.empty")} />
          {assessment.dialog(d)}
        </>
      )}
    </GovorgReport>
  );
}
