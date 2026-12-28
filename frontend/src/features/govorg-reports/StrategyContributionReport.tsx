/** Strategy contribution and cascade (FC05-02). */
import { type ReactNode, useMemo } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useDateFormat } from "@/hooks/useDateFormat";
import { CardLinks, GovorgReport, Metrics, names, ReportTable, sheet, StatusChip, type Column } from "./parts";
import StrategicCoverageView from "./StrategicCoverageView";
import type { CardRef, StrategyContribution } from "./types";

type Row = StrategyContribution["objectives"][number] & { level: number };
const TONE = { evidenced: "success", inherited_only: "info", not_assessed: "default" } as const;

/** Parents before their children; a loop or a hidden parent starts at the top. */
export function asTree(rows: StrategyContribution["objectives"]): Row[] {
  const ids = new Set(rows.map((r) => r.id));
  const below = new Map<string | null, StrategyContribution["objectives"]>();
  for (const row of rows) {
    const parent = row.parent_id && ids.has(row.parent_id) ? row.parent_id : null;
    below.set(parent, [...(below.get(parent) ?? []), row]);
  }
  const out: Row[] = [];
  const seen = new Set<string>();
  const walk = (row: StrategyContribution["objectives"][number], level: number) => {
    if (seen.has(row.id)) return;
    seen.add(row.id);
    out.push({ ...row, level });
    for (const child of below.get(row.id) ?? []) walk(child, level + 1);
  };
  for (const row of below.get(null) ?? []) walk(row, 0);
  for (const row of rows) walk(row, 0);
  return out;
}

type View = "objectives" | "capabilities";

/** One report, read from the objectives down or from the capabilities up. */
export default function StrategyContributionReport() {
  const { t } = useTranslation("reports");
  const [params, setParams] = useSearchParams();
  const view: View = params.get("view") === "capabilities" ? "capabilities" : "objectives";
  const setView = (next: View) => setParams(next === "objectives" ? {} : { view: next }, { replace: true });
  const toolbar = (
    <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, next: View | null) => next && setView(next)} aria-label={t("govorg.strategy.view")}>
      <ToggleButton value="objectives" sx={{ textTransform: "none" }}>
        {t("govorg.strategy.byObjective")}
      </ToggleButton>
      <ToggleButton value="capabilities" sx={{ textTransform: "none" }}>
        {t("govorg.strategy.byCapability")}
      </ToggleButton>
    </ToggleButtonGroup>
  );
  return view === "objectives" ? <ObjectiveView toolbar={toolbar} /> : <StrategicCoverageView toolbar={toolbar} />;
}

function ObjectiveView({ toolbar }: { toolbar: ReactNode }) {
  const { t } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const columns = useMemo<Column<Row>[]>(() => {
    const way = (paths: { initiative: CardRef | null }[]) =>
      paths.map((p) => (p.initiative ? t("govorg.strategy.through", { name: p.initiative.name }) : t("govorg.strategy.direct"))).join("; ");
    return [
      {
        label: t("govorg.strategy.objective"),
        text: (r) => r.name,
        cell: (r) => (
          <Box sx={{ paddingInlineStart: r.level * 2.5 }}>
            <CardLinks cards={[r]} />
          </Box>
        ),
      },
      {
        label: t("govorg.strategy.evidence"),
        text: (r) => t(`govorg.strategy.status.${r.status}`),
        cell: (r) => <StatusChip label={t(`govorg.strategy.status.${r.status}`)} tone={TONE[r.status]} />,
      },
      { label: t("govorg.strategy.initiatives"), text: (r) => names(r.initiatives), cell: (r) => <CardLinks cards={r.initiatives} /> },
      {
        label: t("govorg.strategy.projects"),
        text: (r) => r.projects.map((p) => `${p.name} (${way(p.paths)})`).join(", "),
        cell: (r) =>
          r.projects.length === 0
            ? "—"
            : r.projects.map((p) => (
                <Box key={p.id}>
                  <CardLinks cards={[p]} />
                  <Typography variant="caption" color="text.secondary" component="div">
                    {way(p.paths)} · {t("govorg.strategy.changedCards", { n: p.changed_cards })}
                  </Typography>
                </Box>
              )),
      },
      { label: t("govorg.strategy.inherited"), text: (r) => names(r.inherited_projects), cell: (r) => <CardLinks cards={r.inherited_projects} /> },
      { label: t("govorg.strategy.contributesTo"), text: (r) => names(r.contributes_to), cell: (r) => <CardLinks cards={r.contributes_to} /> },
      { label: t("govorg.strategy.supportedBy"), text: (r) => names(r.supported_by), cell: (r) => <CardLinks cards={r.supported_by} /> },
      {
        label: t("govorg.strategy.kpis"),
        text: (r) => r.kpis.map((k) => `${k.name}: ${k.actual ?? "—"} / ${k.target ?? "—"}`).join(", "),
        cell: (r) =>
          r.kpis.length === 0
            ? "—"
            : r.kpis.map((k) => (
                <Box key={k.id}>
                  <CardLinks cards={[k]} />
                  <Typography variant="caption" color="text.secondary" component="div">
                    {t("govorg.strategy.kpiValue", {
                      actual: k.actual ?? "—",
                      actualDate: k.measured_on ? formatDate(k.measured_on) : "—",
                      target: k.target ?? "—",
                      targetDate: k.target_on ? formatDate(k.target_on) : "—",
                    })}
                  </Typography>
                </Box>
              )),
      },
    ];
  }, [t, formatDate]);
  const single = useMemo<Column<CardRef>[]>(
    () => [{ label: t("govorg.card"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> }],
    [t],
  );

  return (
    <GovorgReport<StrategyContribution>
      title={t("govorg.strategy.title")}
      icon="family_history"
      help={t("govorg.strategy.help")}
      path="/reports/govorg/strategy-contribution"
      toolbar={toolbar}
      sheets={(d) => [
        sheet(t("govorg.strategy.objectives"), columns, asTree(d.objectives)),
        sheet(t("govorg.strategy.orphanProjects"), single, d.projects_without_objective),
        sheet(t("govorg.strategy.orphanInitiatives"), single, d.initiatives_without_objective),
      ]}
    >
      {(d) => (
        <>
          <Metrics
            items={[
              { label: t("govorg.strategy.objectives"), value: d.summary.objectives },
              { label: t("govorg.strategy.status.evidenced"), value: d.summary.evidenced },
              { label: t("govorg.strategy.status.inherited_only"), value: d.summary.inherited_only },
              { label: t("govorg.strategy.status.not_assessed"), value: d.summary.not_assessed },
              {
                label: t("govorg.strategy.projectsTraced"),
                value: `${d.summary.projects_traced} / ${d.summary.projects}`,
                help: t("govorg.strategy.countedOnce"),
              },
              { label: t("govorg.strategy.cancelled"), value: d.summary.cancelled },
            ]}
          />
          <ReportTable
            title={t("govorg.strategy.objectives")}
            columns={columns}
            rows={asTree(d.objectives)}
            rowKey={(r) => r.id}
            empty={t("govorg.strategy.empty")}
          />
          <ReportTable
            title={t("govorg.strategy.orphanProjects")}
            columns={single}
            rows={d.projects_without_objective}
            rowKey={(r) => r.id}
            empty={t("govorg.none")}
          />
          <ReportTable
            title={t("govorg.strategy.orphanInitiatives")}
            columns={single}
            rows={d.initiatives_without_objective}
            rowKey={(r) => r.id}
            empty={t("govorg.none")}
          />
        </>
      )}
    </GovorgReport>
  );
}
