/** Strategy contribution read from the capabilities: which of them serve an objective. */
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import { CardLinks, type Column, FilterChips, GovorgReport, Metrics, names, pct, ReportTable, sheet, StatusChip } from "./parts";
import type { CapabilityKind, CoverageClass, StrategicCoverage } from "./types";
import { useFieldValue } from "./useFieldValue";

type Row = StrategicCoverage["capabilities"][number];
type Unit = StrategicCoverage["by_unit"][number];
const CLASSES: CoverageClass[] = ["direct", "indirect", "inherited_only", "none"];
const KINDS: CapabilityKind[] = ["strategic", "operational", "supporting", "not_recorded"];
const TONE = { direct: "success", indirect: "success", inherited_only: "info", none: "default" } as const;

export default function StrategicCoverageView({ toolbar }: { toolbar: ReactNode }) {
  const { t } = useTranslation("reports");
  const { text } = useFieldValue();
  const [kind, setKind] = useState<CapabilityKind | null>(null);

  const { columns, units, types } = useMemo(() => {
    const kindName = (key: CapabilityKind) => (key === "not_recorded" ? t("govorg.notRecorded") : text("capabilityType", key));
    const path = (p: Row["paths"][number]) =>
      [p.through?.name, p.project.name, p.objective.name].filter(Boolean).join(" → ");
    const columns: Column<Row>[] = [
      { label: t("govorg.capability.capability"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.coverageView.kind"), text: (r) => kindName(r.capability_type ?? "not_recorded") },
      {
        label: t("govorg.coverageView.importance"),
        text: (r) => (r.importance ? text("strategicImportance", r.importance) : t("govorg.notRecorded")),
      },
      {
        label: t("govorg.coverageView.coverage"),
        text: (r) => t(`govorg.coverageView.class.${r.class}`),
        cell: (r) => (
          <StatusChip
            label={t(`govorg.coverageView.class.${r.class}`)}
            tone={r.capability_type === "strategic" && r.class === "none" ? "warning" : TONE[r.class]}
          />
        ),
      },
      { label: t("govorg.coverageView.direct"), text: (r) => names(r.objectives), cell: (r) => <CardLinks cards={r.objectives} /> },
      {
        label: t("govorg.coverageView.paths"),
        text: (r) => r.paths.map(path).join("; "),
        cell: (r) =>
          r.paths.length === 0
            ? "—"
            : r.paths.map((p) => (
                <Box key={`${p.through?.id}|${p.project.id}|${p.objective.id}`}>
                  {[p.through, p.project, p.objective]
                    .filter((card) => card !== null)
                    .map((card, i) => (
                      <span key={card.id}>
                        {i > 0 && " → "}
                        <CardLinks cards={[card]} />
                      </span>
                    ))}
                </Box>
              )),
      },
      { label: t("govorg.coverageView.above"), text: (r) => r.covered_parent?.name ?? null, cell: (r) => <CardLinks cards={[r.covered_parent]} /> },
      { label: t("govorg.coverageView.unit"), text: (r) => names(r.owners), cell: (r) => <CardLinks cards={r.owners} /> },
    ];
    const counts = <T,>(of: (row: T) => Record<CoverageClass | "capabilities", number>): Column<T>[] => [
      { label: t("govorg.coverageView.capabilities"), text: (r) => of(r).capabilities },
      ...CLASSES.map((c) => ({ label: t(`govorg.coverageView.class.${c}`), text: (r: T) => of(r)[c] })),
    ];
    const units: Column<Unit>[] = [
      {
        label: t("govorg.coverageView.unit"),
        text: (r) => r.unit?.name ?? t("govorg.coverageView.noUnit"),
        cell: (r) => (r.unit ? <CardLinks cards={[r.unit]} /> : t("govorg.coverageView.noUnit")),
      },
      ...counts<Unit>((r) => r),
      { label: t("govorg.strategy.objectives"), text: (r) => r.objectives ?? "—" },
      { label: t("govorg.change.projects"), text: (r) => r.projects ?? "—" },
    ];
    const types = (d: StrategicCoverage): Column<CapabilityKind>[] => [
      { label: t("govorg.coverageView.kind"), text: kindName },
      ...counts<CapabilityKind>((key) => d.by_type[key]),
    ];
    return { columns, units, types };
  }, [t, text]);

  return (
    <GovorgReport<StrategicCoverage>
      title={t("govorg.strategy.title")}
      icon="family_history"
      help={t("govorg.coverageView.help")}
      path="/reports/govorg/strategic-coverage"
      toolbar={toolbar}
      sheets={(d) => [
        sheet(t("govorg.coverageView.byType"), types(d), KINDS),
        sheet(t("govorg.coverageView.byUnit"), units, d.by_unit),
        sheet(t("govorg.coverageView.capabilities"), columns, d.capabilities),
      ]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              {
                label: t("govorg.coverageView.strategicCovered"),
                value: d.summary.strategic_pct === null ? t("govorg.notAssessed") : pct(d.summary.strategic_pct),
                help: t("govorg.ofTotal", { part: d.summary.strategic_covered, total: d.summary.strategic }),
              },
              { label: t("govorg.coverageView.gaps"), value: d.summary.strategic_gaps, help: t("govorg.coverageView.gapsHelp") },
              ...CLASSES.map((c) => ({ label: t(`govorg.coverageView.class.${c}`), value: d.summary[c] })),
              { label: t("govorg.coverageView.typeUnknown"), value: d.summary.type_unknown },
            ]}
          />
          <ReportTable title={t("govorg.coverageView.byType")} columns={types(d)} rows={KINDS} rowKey={(k) => k} empty={t("govorg.none")} />
          <ReportTable title={t("govorg.coverageView.byUnit")} columns={units} rows={d.by_unit} rowKey={(r) => r.unit?.id ?? ""} empty={t("govorg.none")} />
          <FilterChips
            label={t("govorg.coverageView.kind")}
            options={KINDS.filter((k) => d.by_type[k].capabilities > 0).map((k) => ({
              key: k,
              label: k === "not_recorded" ? t("govorg.notRecorded") : text("capabilityType", k),
              count: d.by_type[k].capabilities,
            }))}
            value={kind}
            onChange={setKind}
          />
          <ReportTable
            title={t("govorg.coverageView.capabilities")}
            columns={columns}
            rows={d.capabilities.filter((r) => kind === null || (r.capability_type ?? "not_recorded") === kind)}
            rowKey={(r) => r.id}
            empty={t("govorg.coverageView.empty")}
          />
        </>
      )}
    </GovorgReport>
  );
}
