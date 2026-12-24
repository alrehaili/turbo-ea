/** Inventory readiness (FC05-25): what the approved rules still ask of each card. */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useFieldLabel, useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { CardLinks, GovorgReport, Metrics, names, pct, ReportTable, sheet, type Column } from "./parts";
import type { InventoryReadiness, ReadinessFinding } from "./types";

type Row = InventoryReadiness["cards"][number];
type TypeRow = InventoryReadiness["types"][number];
type OwnerRow = InventoryReadiness["owners"][number];
type Pending = InventoryReadiness["pending"][number];
const KINDS: ReadinessFinding["kind"][] = [
  "missing_field",
  "missing_relation",
  "invalid_value",
  "conflict",
  "unconfirmed_current",
  "stale",
];
const BUILT_IN = ["description", "lifecycle", "subtype"];

export default function InventoryReadinessReport() {
  const { t } = useTranslation("reports");
  const { types, relationTypes } = useMetamodel();
  const typeLabel = useTypeLabel();
  const fieldLabel = useFieldLabel();
  const relationLabel = useRelationLabel();

  const { cards, byType, byOwner, pending } = useMemo(() => {
    const nameOf = (type: string) => {
      const found = types.find((x) => x.key === type);
      return found ? typeLabel(found) : type;
    };
    const detail = (r: Row, f: ReadinessFinding): string => {
      if (!f.key) return "";
      if (f.kind === "missing_relation" || f.kind === "conflict") {
        const rt = relationTypes.find((x) => x.key === f.key);
        if (!rt) return f.label ?? f.key;
        const incoming = f.side ? f.side === "target" : rt.target_type_key === r.type;
        return `${relationLabel(rt, incoming)} ${nameOf(incoming ? rt.source_type_key : rt.target_type_key)}`;
      }
      if (BUILT_IN.includes(f.key)) return t(`govorg.ready.builtIn.${f.key}`);
      const field = types
        .find((x) => x.key === r.type)
        ?.fields_schema?.flatMap((s) => s.fields)
        .find((x) => x.key === f.key);
      return field ? fieldLabel(field) : f.key;
    };
    const findings = (r: Row, kind: ReadinessFinding["kind"]) =>
      r.findings.filter((f) => f.kind === kind).map((f) => detail(r, f) || t("govorg.ready.yes")).join(", ");
    const share = (r: { ready: number; eligible: number; ready_pct: number | null }) =>
      r.ready_pct === null ? t("govorg.notAssessed") : `${pct(r.ready_pct)} (${t("govorg.ofTotal", { part: r.ready, total: r.eligible })})`;
    const cards: Column<Row>[] = [
      { label: t("govorg.card"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.type"), text: (r) => nameOf(r.type) },
      { label: t("govorg.owners"), text: (r) => names(r.owners), cell: (r) => <CardLinks cards={r.owners} /> },
      { label: t("govorg.ready.counted"), text: (r) => t(!r.eligible ? "govorg.ready.draft" : r.ready ? "govorg.ready.ready" : "govorg.ready.notReady") },
      ...KINDS.map((kind): Column<Row> => ({ label: t(`govorg.ready.kind.${kind}`), text: (r) => findings(r, kind) || "—" })),
    ];
    const byType: Column<TypeRow>[] = [
      { label: t("govorg.type"), text: (r) => nameOf(r.type) },
      { label: t("govorg.ready.cards"), text: (r) => r.cards },
      { label: t("govorg.ready.drafts"), text: (r) => r.drafts },
      { label: t("govorg.ready.readiness"), text: share },
    ];
    const byOwner: Column<OwnerRow>[] = [
      { label: t("govorg.owners"), text: (r) => r.owner?.name ?? t("govorg.capability.noOwner"), cell: (r) => <CardLinks cards={[r.owner]} empty={t("govorg.capability.noOwner")} /> },
      { label: t("govorg.ready.cards"), text: (r) => r.cards },
      { label: t("govorg.ready.drafts"), text: (r) => r.cards - r.eligible },
      { label: t("govorg.ready.readiness"), text: share },
    ];
    const pending: Column<Pending>[] = [
      { label: t("govorg.ready.reference"), text: (r) => r.id },
      { label: t("govorg.evidencePack.element"), text: (r) => r.label },
    ];
    return { cards, byType, byOwner, pending };
  }, [t, types, relationTypes, typeLabel, fieldLabel, relationLabel]);

  return (
    <GovorgReport<InventoryReadiness>
      title={t("govorg.ready.title")}
      icon="checklist"
      help={t("govorg.ready.help")}
      path="/reports/govorg/inventory-readiness"
      sheets={(d) => [
        sheet(t("govorg.ready.findings"), cards, d.cards),
        sheet(t("govorg.ready.byType"), byType, d.types),
        sheet(t("govorg.ready.byOwner"), byOwner, d.owners),
        sheet(t("govorg.ready.pending"), pending, d.pending),
      ]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              {
                label: t("govorg.ready.readiness"),
                value: d.summary.ready_pct === null ? t("govorg.notAssessed") : pct(d.summary.ready_pct),
                help: t("govorg.ofTotal", { part: d.summary.ready, total: d.summary.eligible }),
              },
              { label: t("govorg.ready.drafts"), value: d.summary.drafts, help: t("govorg.ready.draftsHelp") },
              ...KINDS.map((kind) => ({ label: t(`govorg.ready.kind.${kind}`), value: d.summary[kind] })),
              { label: t("govorg.ready.circles"), value: d.summary.circles, help: t("govorg.ready.circlesHelp") },
            ]}
          />
          <ReportTable title={t("govorg.ready.findings")} columns={cards} rows={d.cards} rowKey={(r) => r.id} empty={t("govorg.ready.none")} />
          <ReportTable title={t("govorg.ready.byOwner")} columns={byOwner} rows={d.owners} rowKey={(r) => r.id} empty={t("govorg.none")} />
          <ReportTable title={t("govorg.ready.byType")} columns={byType} rows={d.types} rowKey={(r) => r.type} empty={t("govorg.none")} />
          <ReportTable title={t("govorg.ready.pending")} columns={pending} rows={d.pending} rowKey={(r) => r.id} empty={t("govorg.none")} />
        </>
      )}
    </GovorgReport>
  );
}
