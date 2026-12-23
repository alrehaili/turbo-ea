/** AI architecture readiness and governance (FC05-20). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Typography from "@mui/material/Typography";
import { useRowAssessment } from "./AssessmentDialog";
import { CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "./parts";
import { PathLinks, usePathNames, usePathText } from "./PathLinks";
import type { AiReadiness, CardRef } from "./types";
import { useFieldValue } from "./useFieldValue";

type Row = AiReadiness["use_cases"][number];
const subjectOf = (r: Row) => ({ card: r });

export default function AiReadinessReport() {
  const { t } = useTranslation("reports");
  const { text } = useFieldValue();
  const pathText = usePathText();
  const pathNames = usePathNames();
  const assessment = useRowAssessment<Row>("ai_readiness", subjectOf);
  const facts = useMemo((): Column<Row>[] => {
    const direct = (key: string, of: (r: Row) => CardRef[]): Column<Row> => ({
      label: t(`govorg.aiReady.${key}`),
      text: (r) => names(of(r)),
      cell: (r) => <CardLinks cards={of(r)} />,
    });
    const reached = (key: string, of: (r: Row) => CardRef[]): Column<Row> => ({
      label: t(`govorg.aiReady.${key}`),
      text: (r) => pathNames(of(r)),
      cell: (r) => (of(r).length ? <PathLinks cards={of(r)} pathText={pathText} /> : "—"),
    });
    const open = (r: Row) => r.open_points.map((p) => t(`govorg.aiReady.open.${p}`)).join(", ");
    return [
      { label: t("govorg.aiReady.useCase"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.aiReady.stage"), text: (r) => text("aiUseCaseLifecycle", r.lifecycle) },
      { label: t("govorg.owners"), text: (r) => names(r.owners), cell: (r) => <CardLinks cards={r.owners} /> },
      { label: t("govorg.aiReady.problem"), text: (r) => r.problem ?? "—" },
      { label: t("govorg.aiReady.value"), text: (r) => (r.value ? text("expectedBusinessValue", r.value) : t("govorg.notAssessed")) },
      direct("needs", (r) => r.needs),
      direct("kpis", (r) => r.kpis),
      reached("solution", (r) => r.solution),
      reached("data", (r) => r.data),
      reached("hosting", (r) => r.hosting),
      reached("policies", (r) => r.policies),
      reached("protections", (r) => r.protections),
      { label: t("govorg.aiReady.oversight"), text: (r) => (r.oversight ? text("humanOversight", r.oversight) : t("govorg.notAssessed")) },
      {
        label: t("govorg.aiReady.openPoints"),
        text: (r) => open(r) || t("govorg.none"),
        cell: (r) => (
          <>
            {open(r) || t("govorg.none")}
            {r.unbounded_agents.length > 0 && (
              <Typography variant="body2" component="div" sx={{ mt: 0.5 }}>
                <StatusChip tone="error" label={t("govorg.aiReady.unbounded")} /> <CardLinks cards={r.unbounded_agents} />
              </Typography>
            )}
          </>
        ),
      },
    ];
  }, [t, text, pathText, pathNames]);
  const columns = (d: AiReadiness) => (d.can_assess ? [...facts, assessment.column] : facts);
  const title = t("govorg.aiReady.title");

  return (
    <GovorgReport<AiReadiness>
      title={title}
      icon="smart_toy"
      help={t("govorg.aiReady.help")}
      path="/reports/govorg/ai-readiness"
      refetchKey={assessment.version}
      sheets={(d) => [sheet(title, columns(d), d.use_cases)]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              { label: t("govorg.aiReady.useCases"), value: d.summary.use_cases },
              { label: t("govorg.aiReady.stageOf.planned"), value: d.summary.planned },
              { label: t("govorg.aiReady.stageOf.pilot"), value: d.summary.pilot },
              { label: t("govorg.aiReady.stageOf.implemented"), value: d.summary.implemented },
              {
                label: t("govorg.security.assessed"),
                value: d.summary.assessed === null ? "—" : t("govorg.ofTotal", { part: d.summary.assessed, total: d.summary.use_cases }),
              },
              { label: t("govorg.aiReady.withOpenPoints"), value: d.summary.with_open_points },
            ]}
          />
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t("govorg.view.pathHelp")}
          </Typography>
          <ReportTable columns={columns(d)} rows={d.use_cases} rowKey={(r) => r.id} empty={t("govorg.aiReady.empty")} />
          {assessment.dialog(d)}
        </>
      )}
    </GovorgReport>
  );
}
