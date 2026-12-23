/** Security architecture alignment (FC05-19). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import { useRowAssessment } from "./AssessmentDialog";
import { CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, type Column } from "./parts";
import type { SecurityAlignment } from "./types";
import { useFieldValue } from "./useFieldValue";

type Row = SecurityAlignment["assets"][number];
type Protection = Row["protections"][number];
const subjectOf = (r: Row) => ({ card: r });

export default function SecurityAlignmentReport() {
  const { t } = useTranslation("reports");
  const { text, list, typeName } = useFieldValue();
  const assessment = useRowAssessment<Row>("security_alignment", subjectOf);
  const facts = useMemo((): Column<Row>[] => {
    const functions = (p: Protection) => list(p.field, p.functions) || t("govorg.notRecorded");
    const missing = (r: Row) => t(r.can_be_secured ? "govorg.security.noProtection" : "govorg.security.notLinkable");
    return [
      { label: t("govorg.security.asset"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.security.kind"), text: (r) => typeName(r.type) },
      { label: t("govorg.tech.criticality"), text: (r) => text("criticality", r.criticality) },
      { label: t("govorg.security.classification"), text: (r) => text("informationClassification", r.classification) },
      {
        label: t("govorg.security.authentication"),
        text: (r) =>
          [
            list(r.type === "Interface" ? "authentication" : "authenticationMethod", r.authentication),
            r.mfa && t("govorg.security.mfa", { value: text("mfa", r.mfa) }),
          ]
            .filter(Boolean)
            .join(" · ") || "—",
      },
      {
        label: t("govorg.security.protections"),
        text: (r) => r.protections.map((p) => `${p.name} (${functions(p)})`).join(", ") || missing(r),
        cell: (r) =>
          r.protections.length === 0
            ? missing(r)
            : r.protections.map((p) => (
                <Box key={p.id}>
                  <CardLinks cards={[p]} /> ({functions(p)})
                </Box>
              )),
      },
      { label: t("govorg.security.policies"), text: (r) => names(r.policies), cell: (r) => <CardLinks cards={r.policies} /> },
      {
        label: t("govorg.align.risks"),
        text: (r) => (r.risks === null ? "—" : r.risks.map((x) => `${x.reference} ${x.title}`).join(", ") || t("govorg.none")),
      },
    ];
  }, [t, text, list, typeName]);
  const columns = (d: SecurityAlignment) => (d.can_assess ? [...facts, assessment.column] : facts);
  const title = t("govorg.security.title");

  return (
    <GovorgReport<SecurityAlignment>
      title={title}
      icon="shield"
      help={t("govorg.security.help")}
      path="/reports/govorg/security-alignment"
      refetchKey={assessment.version}
      sheets={(d) => [sheet(title, columns(d), d.assets)]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              {
                label: t("govorg.security.mapped"),
                value: t("govorg.ofTotal", { part: d.summary.mapped, total: d.summary.applications }),
                help: t("govorg.security.mappedHelp"),
              },
              { label: t("govorg.security.criticalUnmapped"), value: d.summary.critical_unmapped },
              {
                label: t("govorg.security.assessed"),
                value: d.summary.assessed === null ? "—" : t("govorg.ofTotal", { part: d.summary.assessed, total: d.summary.applications }),
              },
              {
                label: t("govorg.security.classified"),
                value: t("govorg.ofTotal", { part: d.summary.classified, total: d.summary.data_objects }),
              },
            ]}
          />
          <ReportTable columns={columns(d)} rows={d.assets} rowKey={(r) => r.id} empty={t("govorg.none")} />
          {assessment.dialog(d)}
        </>
      )}
    </GovorgReport>
  );
}
