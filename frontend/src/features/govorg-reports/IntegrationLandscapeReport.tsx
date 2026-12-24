/** Integration landscape and national services (FC05-18). */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { CardRef, IntegrationLandscape } from "./types";
import { useFieldValue } from "./useFieldValue";

type Row = IntegrationLandscape["interfaces"][number];

export default function IntegrationLandscapeReport() {
  const { t } = useTranslation("reports");
  const { text } = useFieldValue();
  const columns = useMemo<Column<Row>[]>(() => {
    const cards = (label: string, of: (r: Row) => CardRef[], empty?: string): Column<Row> => ({
      label,
      text: (r) => names(of(r)) || (empty ?? ""),
      cell: (r) => <CardLinks cards={of(r)} empty={empty} />,
    });
    return [
      { label: t("govorg.integration.interface"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      cards(t("govorg.integration.producer"), (r) => r.producers),
      cards(t("govorg.integration.consumers"), (r) => r.consumers),
      cards(t("govorg.integration.delivers"), (r) => r.delivers),
      cards(t("govorg.integration.receives"), (r) => r.receives),
      {
        label: t("govorg.integration.pattern"),
        text: (r) => [text("connectionPattern", r.pattern), ...r.types.map((x) => text("integrationType", x))].join(" · "),
      },
      cards(t("govorg.integration.route"), (r) => r.routed_through, t("govorg.integration.direct")),
      { label: t("govorg.integration.reach"), text: (r) => r.reach.map((x) => t(`govorg.integration.reachOf.${x}`)).join(", ") || "—" },
      {
        label: t("govorg.data.missing"),
        text: (r) => r.missing.map((m) => t(`govorg.integration.need.${m}`)).join(", ") || "—",
        cell: (r) =>
          r.missing.length === 0 ? "—" : <StatusChip label={r.missing.map((m) => t(`govorg.integration.need.${m}`)).join(", ")} tone="warning" />,
      },
      cards(t("govorg.integration.duplicates"), (r) => r.duplicates),
    ];
  }, [t, text]);

  return (
    <GovorgReport<IntegrationLandscape>
      title={t("govorg.integration.title")}
      icon="lan"
      help={t("govorg.integration.help")}
      path="/reports/govorg/integration"
      sheets={(d) => [sheet(t("govorg.integration.interfaces"), columns, d.interfaces)]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              { label: t("govorg.integration.interfaces"), value: d.summary.interfaces },
              { label: t("govorg.integration.reachOf.national"), value: d.summary.national },
              { label: t("govorg.integration.reachOf.sectoral"), value: d.summary.sectoral },
              { label: t("govorg.integration.routed"), value: d.summary.routed },
              { label: t("govorg.integration.duplicates"), value: d.summary.duplicates, help: t("govorg.integration.duplicatesHelp") },
              { label: t("govorg.integration.incomplete"), value: d.summary.incomplete },
              { label: t("govorg.integration.undocumented"), value: d.summary.undocumented },
            ]}
          />
          <ReportTable columns={columns} rows={d.interfaces} rowKey={(r) => r.id} empty={t("govorg.integration.empty")} />
        </>
      )}
    </GovorgReport>
  );
}
