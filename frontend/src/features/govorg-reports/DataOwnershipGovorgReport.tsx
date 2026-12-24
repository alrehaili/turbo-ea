/** Data ownership and authoritative sources (FC05-16). Use never makes an owner. */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { CardLinks, GovorgReport, Metrics, names, pct, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { CardRef, DataOwnership, DataSource } from "./types";
import { useFieldValue } from "./useFieldValue";

type Row = DataOwnership["data"][number];
type AttributeRow = Row["attributes"][number] & { entity: CardRef };

export default function DataOwnershipGovorgReport({ view = "ownership" }: { view?: "ownership" | "applications" }) {
  const { t } = useTranslation("reports");
  const { text } = useFieldValue();
  const { ownership, applications, attributes } = useMemo(() => {
    const cards = <T,>(label: string, of: (r: T) => CardRef[]): Column<T> => ({
      label,
      text: (r) => names(of(r)),
      cell: (r) => <CardLinks cards={of(r)} />,
    });
    const source = (s: DataSource) => (s.scope ? `${s.name} (${s.scope})` : s.name);
    const sources = <T extends { sources: DataSource[]; source_conflict: "conflict" | "review" | null }>(): Column<T> => ({
      label: t("govorg.data.source"),
      text: (r) => [...r.sources.map(source), ...(r.source_conflict ? [t(`govorg.data.${r.source_conflict}`)] : [])].join("; "),
      cell: (r) => (
        <>
          <CardLinks cards={r.sources.map((s) => ({ ...s, name: source(s) }))} />
          {r.source_conflict && (
            <StatusChip label={t(`govorg.data.${r.source_conflict}`)} tone={r.source_conflict === "conflict" ? "error" : "warning"} />
          )}
        </>
      ),
    });
    const name: Column<Row> = { label: t("govorg.data.data"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> };
    const ownership: Column<Row>[] = [
      name,
      cards(t("govorg.owners"), (r) => r.owners),
      { label: t("govorg.data.steward"), text: (r) => r.steward },
      cards(t("govorg.data.domain"), (r) => r.domains),
      cards(t("govorg.data.producers"), (r) => [...r.producers, ...r.maintainers]),
      cards(t("govorg.data.consumers"), (r) => r.consumers),
      cards(t("govorg.data.custodians"), (r) => r.custodians),
      sources<Row>(),
      { label: t("govorg.data.classification"), text: (r) => text("informationClassification", r.classification) },
      { label: t("govorg.data.glossary"), text: (r) => r.glossary },
      { label: t("govorg.data.missing"), text: (r) => r.missing.map((m) => t(`govorg.data.need.${m}`)).join(", ") || "—" },
    ];
    const isApplication = (c: CardRef) => c.type === "Application";
    const applications: Column<Row>[] = [
      name,
      cards(t("govorg.data.producers"), (r) => r.producers.filter(isApplication)),
      cards(t("govorg.data.consumers"), (r) => r.consumers.filter(isApplication)),
      sources<Row>(),
    ];
    const attributes: Column<AttributeRow>[] = [
      { label: t("govorg.data.data"), text: (r) => r.entity.name, cell: (r) => <CardLinks cards={[r.entity]} /> },
      { label: t("govorg.data.attribute"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      {
        label: t("govorg.owners"),
        text: (r) => names(r.owners) + (r.owner_inherited ? ` (${t("govorg.data.ofData")})` : ""),
        cell: (r) => (
          <>
            <CardLinks cards={r.owners} />
            {r.owner_inherited && ` (${t("govorg.data.ofData")})`}
          </>
        ),
      },
      sources<AttributeRow>(),
      { label: t("govorg.data.classification"), text: (r) => text("informationClassification", r.classification) },
      { label: t("govorg.data.glossary"), text: (r) => r.glossary },
    ];
    return { ownership, applications, attributes };
  }, [t, text]);

  const main = view === "applications" ? applications : ownership;
  const attributeRows = (d: DataOwnership): AttributeRow[] =>
    d.data.flatMap((e) => e.attributes.map((a) => ({ ...a, entity: { id: e.id, name: e.name, type: e.type } })));
  const title = t(`govorg.data.title.${view}`);

  return (
    <GovorgReport<DataOwnership>
      title={title}
      icon="person_check"
      help={t("govorg.data.help")}
      path="/reports/govorg/data-ownership"
      sheets={(d) => [sheet(title, main, d.data), sheet(t("govorg.data.attributes"), attributes, attributeRows(d))]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              {
                label: t("govorg.data.owned"),
                value: pct(d.summary.owned_pct),
                help: t("govorg.ofTotal", { part: d.summary.owned, total: d.summary.data }),
              },
              { label: t("govorg.data.withoutSource"), value: d.summary.without_source },
              { label: t("govorg.data.conflict"), value: d.summary.conflicts },
              { label: t("govorg.data.review"), value: d.summary.source_review, help: t("govorg.data.reviewHelp") },
              { label: t("govorg.data.withoutDomain"), value: d.summary.without_domain },
              { label: t("govorg.data.withoutGlossary"), value: d.summary.without_glossary },
              { label: t("govorg.data.withoutClassification"), value: d.summary.without_classification },
            ]}
          />
          <ReportTable title={t("govorg.data.data")} columns={main} rows={d.data} rowKey={(r) => r.id} empty={t("govorg.data.empty")} />
          {view === "ownership" && (
            <ReportTable title={t("govorg.data.attributes")} columns={attributes} rows={attributeRows(d)} rowKey={(r) => r.id} empty={t("govorg.none")} />
          )}
        </>
      )}
    </GovorgReport>
  );
}
