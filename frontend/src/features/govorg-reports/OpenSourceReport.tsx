/** Open-source adoption and candidates (FC05-13). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useRowAssessment } from "./AssessmentDialog";
import { assessmentCoverage, CardLinks, GovorgReport, Metrics, names, pct, ReportTable, share, sheet, type Column } from "./parts";
import type { CardRef, OpenSourceAdoption } from "./types";
import { useFieldValue } from "./useFieldValue";

type App = OpenSourceAdoption["applications"][number];
type Product = OpenSourceAdoption["products"][number];
type Licensed = App | Product;
const assessable = ["Application", "TechnologyProduct"];
const subjectOf = (r: Licensed): { card: CardRef } | null => (assessable.includes(r.type) ? { card: r } : null);

export default function OpenSourceReport() {
  const { t } = useTranslation("reports");
  const { text, typeName } = useFieldValue();
  const assessment = useRowAssessment<Licensed>("open_source", subjectOf);
  const cols = useMemo(() => {
    const licensing: Column<Licensed>[] = [
      { label: t("govorg.oss.model"), text: (r) => (r.model ? text("softwareLicensingModel", r.model) : t("govorg.notAssessed")) },
      { label: t("govorg.oss.license"), text: (r) => [r.expression, r.reference].filter(Boolean).join(" · ") || "—" },
      { label: t("govorg.oss.verified"), text: (r) => t(r.verified ? "govorg.yesNo.compliant" : "govorg.yesNo.non_compliant") },
      { label: t("govorg.oss.contracts"), text: (r) => names(r.licenses), cell: (r) => <CardLinks cards={r.licenses} /> },
    ];
    const apps: Column<App>[] = [
      { label: t("govorg.oss.application"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      ...licensing,
      { label: t("govorg.oss.openComponents"), text: (r) => names(r.open_components), cell: (r) => <CardLinks cards={r.open_components} /> },
      { label: t("govorg.oss.unverified"), text: (r) => names(r.unverified_components), cell: (r) => <CardLinks cards={r.unverified_components} /> },
    ];
    const products: Column<Product>[] = [
      { label: t("govorg.oss.component"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.oss.kind"), text: (r) => typeName(r.type) },
      { label: t("govorg.tech.version"), text: (r) => r.version ?? "—" },
      { label: t("govorg.state"), text: (r) => t(`common:architectureState.${r.state}`, r.state) },
      ...licensing,
      { label: t("govorg.oss.usedBy"), text: (r) => names(r.used_by), cell: (r) => <CardLinks cards={r.used_by} /> },
    ];
    return { apps, products };
  }, [t, text, typeName]);
  const apps = (d: OpenSourceAdoption) => (d.can_assess ? [...cols.apps, assessment.column] : cols.apps);
  const products = (d: OpenSourceAdoption) => (d.can_assess ? [...cols.products, assessment.column] : cols.products);

  return (
    <GovorgReport<OpenSourceAdoption>
      title={t("govorg.oss.title")}
      icon="code"
      help={t("govorg.oss.help")}
      path="/reports/govorg/open-source"
      refetchKey={assessment.version}
      sheets={(d) => [
        sheet(t("govorg.oss.applications"), apps(d), d.applications),
        sheet(t("govorg.oss.components"), products(d), d.products),
      ]}
    >
      {({ summary: s, ...d }) => (
        <>
          <Metrics
            items={[
              {
                label: t("govorg.oss.openApplications"),
                value: pct(share(s.open_source, s.verified)),
                help: t("govorg.oss.ofVerified", { part: s.open_source, total: s.verified }),
              },
              assessmentCoverage(t, s.verified, s.applications),
              {
                label: t("govorg.oss.usingOpen"),
                value: s.using_components,
                help: t("govorg.oss.ofWithComponents", { part: s.using_components, total: s.with_components }),
              },
              { label: t("govorg.oss.labelledOnly"), value: s.labelled_only, help: t("govorg.oss.labelledOnlyHelp") },
              { label: t("govorg.oss.unknown"), value: s.unknown },
              ...Object.entries(s.models)
                .filter(([key]) => key !== "openSource")
                .map(([key, value]) => ({ label: text("softwareLicensingModel", key), value })),
            ]}
          />
          <ReportTable title={t("govorg.oss.applications")} columns={apps({ ...d, summary: s })} rows={d.applications} rowKey={(r) => r.id} empty={t("govorg.none")} />
          <ReportTable title={t("govorg.oss.components")} columns={products({ ...d, summary: s })} rows={d.products} rowKey={(r) => r.id} empty={t("govorg.none")} />
          {assessment.dialog(d)}
        </>
      )}
    </GovorgReport>
  );
}
