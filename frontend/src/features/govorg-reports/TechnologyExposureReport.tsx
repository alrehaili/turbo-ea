/** Technology lifecycle exposure (FC05-12), and the product list behind it. */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { useDateFormat } from "@/hooks/useDateFormat";
import { assessmentCoverage, CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { SupportFacts, SupportState, TechnologyExposure } from "./types";
import { useFieldValue } from "./useFieldValue";

type Row = TechnologyExposure["exposures"][number];
type Product = TechnologyExposure["products"][number];
const WINDOWS = ["180-365", "90-180", "365-730"];
const TONE: Record<SupportState, "error" | "warning" | "info" | "default"> = {
  unsupported: "error",
  extended: "warning",
  within_first: "warning",
  within_second: "info",
  later: "default",
  unknown: "default",
};

export default function TechnologyExposureReport({ view = "exposure" }: { view?: "exposure" | "products" | "categories" }) {
  const { t } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const { text } = useFieldValue();
  const [window, setWindow] = useState(WINDOWS[0]);
  const [first, second] = window.split("-");

  const { rows, products } = useMemo(() => {
    const state = (r: SupportFacts) => t(`govorg.tech.state.${r.state}`, { first, second });
    const support: Column<SupportFacts>[] = [
      { label: t("govorg.align.product"), text: (r) => r.product.name, cell: (r) => <CardLinks cards={[r.product]} /> },
      { label: t("govorg.tech.version"), text: (r) => r.version ?? t("govorg.notRecorded") },
      { label: t("govorg.tech.support"), text: state, cell: (r) => <StatusChip label={state(r)} tone={TONE[r.state]} /> },
      {
        label: t("govorg.tech.supportEnd"),
        text: (r) =>
          [
            r.support_end ? formatDate(r.support_end) : t("govorg.notRecorded"),
            r.extended_support_end &&
              t(r.extended_confirmed ? "govorg.tech.extended" : "govorg.tech.extendedUnconfirmed", { date: formatDate(r.extended_support_end) }),
          ]
            .filter(Boolean)
            .join(" · "),
      },
      { label: t("govorg.tech.replacement"), text: (r) => names(r.replacements), cell: (r) => <CardLinks cards={r.replacements} /> },
    ];
    const rows: Column<Row>[] = [
      ...support,
      { label: t("govorg.align.deployment"), text: (r) => r.asset?.name ?? null, cell: (r) => <CardLinks cards={[r.asset]} /> },
      { label: t("govorg.impact.environment"), text: (r) => (r.environment ? text("environment", r.environment) : t("govorg.notRecorded")) },
      { label: t("govorg.time.applications"), text: (r) => names(r.applications), cell: (r) => <CardLinks cards={r.applications} /> },
      { label: t("govorg.time.on.services"), text: (r) => names(r.services), cell: (r) => <CardLinks cards={r.services} /> },
      { label: t("govorg.tech.criticality"), text: (r) => (r.criticality ? text("criticality", r.criticality) : t("govorg.notAssessed")) },
    ];
    const products: Column<Product>[] = [
      { label: t("govorg.tech.category"), text: (r) => (r.category ? text("productCategory", r.category) : t("govorg.notRecorded")) },
      ...support,
      { label: t("govorg.tech.provider"), text: (r) => names(r.providers), cell: (r) => <CardLinks cards={r.providers} /> },
      { label: t("govorg.tech.used"), text: (r) => t(r.used ? "govorg.tech.inUse" : "govorg.tech.notInUse") },
    ];
    return { rows, products };
  }, [t, text, formatDate, first, second]);

  const listed = (d: TechnologyExposure) =>
    view === "categories"
      ? [...d.products].sort((a, b) => text("productCategory", a.category).localeCompare(text("productCategory", b.category)))
      : d.products;

  return (
    <GovorgReport<TechnologyExposure>
      title={t(`govorg.tech.title.${view}`)}
      icon="update"
      help={t("govorg.tech.help")}
      path={`/reports/govorg/technology-exposure?first=${first}&second=${second}`}
      toolbar={
        <TextField select size="small" label={t("govorg.tech.window")} value={window} onChange={(e) => setWindow(e.target.value)} sx={{ minWidth: 160 }}>
          {WINDOWS.map((w) => (
            <MenuItem key={w} value={w}>
              {t("govorg.tech.windowOf", { first: w.split("-")[0], second: w.split("-")[1] })}
            </MenuItem>
          ))}
        </TextField>
      }
      sheets={(d) => [
        sheet(t("govorg.tech.exposures"), rows, d.exposures),
        sheet(t("govorg.tech.products"), products, listed(d)),
      ]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              { label: t("govorg.tech.inUseCount"), value: d.summary.products_in_use },
              { label: t("govorg.tech.state.unsupported"), value: d.summary.unsupported },
              { label: t("govorg.tech.state.extended"), value: d.summary.extended },
              { label: t("govorg.tech.state.within_first", { first }), value: d.summary.within_first },
              { label: t("govorg.tech.state.within_second", { second }), value: d.summary.within_second },
              { label: t("govorg.tech.state.unknown"), value: d.summary.unknown },
              assessmentCoverage(t, d.summary.products_dated, d.summary.products_in_use),
              { label: t("govorg.tech.affected"), value: d.summary.affected_applications },
              { label: t("govorg.tech.noReplacement"), value: d.summary.without_replacement },
            ]}
          />
          {view === "exposure" ? (
            <ReportTable title={t("govorg.tech.exposures")} columns={rows} rows={d.exposures} rowKey={(r) => r.id} empty={t("govorg.tech.empty")} />
          ) : (
            <ReportTable title={t("govorg.tech.products")} columns={products} rows={listed(d)} rowKey={(r) => r.product.id} empty={t("govorg.tech.noProducts")} />
          )}
        </>
      )}
    </GovorgReport>
  );
}
