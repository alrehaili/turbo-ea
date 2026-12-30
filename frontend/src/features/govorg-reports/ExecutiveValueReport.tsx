/** Executive EA value (FC05-24). Plans and forecasts are never shown as achieved. */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { moneyExact } from "@/lib/money";
import { useDateFormat } from "@/hooks/useDateFormat";
import { Link as RouterLink } from "react-router";
import Link from "@mui/material/Link";
import { assessmentCoverage, CardLinks, FilterChips, GovorgReport, Metrics, names, pct, ProposedRule, ReportTable, sheet, StatusChip, type Column } from "./parts";
import type { ExecutiveValue, GateState, ReviewOutcome } from "./types";
import { useFieldValue } from "./useFieldValue";

type Project = ExecutiveValue["projects"][number];
type Kpi = ExecutiveValue["kpis"][number];
const OUTCOMES: ReviewOutcome[] = ["approved", "conditional", "approved_unspecified", "rejected", "overdue", "pending"];
const GATE_TONE: Partial<Record<GateState, "success" | "warning" | "error">> = {
  approved: "success",
  approved_late: "warning",
  review_overdue: "warning",
  bypassed: "error",
  went_ahead_rejected: "error",
};
interface Compared {
  id: string;
  label: string;
  now: string;
  before: string;
}

export default function ExecutiveValueReport() {
  const { t, i18n } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const { text } = useFieldValue();
  const [period, setPeriod] = useState("");
  const [gate, setGate] = useState<GateState | null>(null);

  const { projects, kpis } = useMemo(() => {
    const timing = (r: Project) =>
      r.predates || r.review === "exempt" || r.review === "predates" || r.review === "unknown"
        ? "—"
        : t(`govorg.value.timing.${r.late === null ? "unknown" : r.late ? "late" : "on_time"}`);
    const measured = (value: number | null, on: string | null) =>
      value === null ? t("govorg.notRecorded") : `${value}${on ? ` (${formatDate(on)})` : ""}`;
    const projects: Column<Project>[] = [
      { label: t("govorg.project"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      {
        label: t("govorg.gate.gate"),
        text: (r) => t(`govorg.gate.state.${r.gate}`),
        cell: (r) => <StatusChip label={t(`govorg.gate.state.${r.gate}`)} tone={GATE_TONE[r.gate]} />,
      },
      { label: t("govorg.gate.approvalNow"), text: (r) => t(`govorg.gate.approval.${r.approval}`) },
      { label: t("govorg.status"), text: (r) => text("projectStatus", r.status) },
      { label: t("govorg.value.review"), text: (r) => t(`govorg.value.outcome.${r.outcome}`) },
      { label: t("govorg.value.timeliness"), text: timing },
      { label: t("govorg.value.start"), text: (r) => (r.start_date ? formatDate(r.start_date) : t("govorg.notRecorded")) },
      {
        label: t("govorg.value.alignment"),
        text: (r) => (r.alignment === "not_assessed" ? t("govorg.notAssessed") : t(`govorg.assessmentStatus.${r.alignment}`)),
        cell: (r) => (
          <Link component={RouterLink} to={`/reports/project-alignment?project=${encodeURIComponent(r.id)}`}>
            {r.alignment === "not_assessed" ? t("govorg.notAssessed") : t(`govorg.assessmentStatus.${r.alignment}`)}
          </Link>
        ),
      },
      {
        label: t("govorg.gate.conditions"),
        text: (r) =>
          r.condition_work
            ? t("govorg.value.conditionWork", {
                closed: r.condition_work.closed + r.condition_work.closed_early,
                total: r.condition_work.total,
                overdue: r.condition_work.overdue,
                waived: r.condition_work.waived,
              })
            : r.conditions
              ? `${r.conditions.text ?? t("govorg.notRecorded")} (${formatDate(r.conditions.as_of)})`
              : null,
      },
      { label: t("govorg.value.warnings"), text: (r) => r.warnings.map((code) => t(`govorg.warning.${code}`)).join("; ") || null },
    ];
    const kpis: Column<Kpi>[] = [
      { label: t("govorg.value.kpi"), text: (r) => r.name, cell: (r) => <CardLinks cards={[r]} /> },
      { label: t("govorg.strategy.objectives"), text: (r) => names(r.objectives), cell: (r) => <CardLinks cards={r.objectives} /> },
      { label: t("govorg.owners"), text: (r) => r.owners.join(", ") || t("govorg.notRecorded") },
      { label: t("govorg.mandate.source"), text: (r) => r.source ?? t("govorg.notRecorded") },
      { label: t("govorg.value.unit"), text: (r) => text("measurementUnit", r.unit) },
      { label: t("govorg.value.baseline"), text: (r) => measured(r.baseline, r.baseline_on) },
      { label: t("govorg.value.actual"), text: (r) => measured(r.actual, r.measured_on) },
      { label: t("govorg.capability.target"), text: (r) => measured(r.target, r.target_on) },
      {
        label: t("govorg.result"),
        text: (r) => t(`govorg.coverage.${r.result}`),
        cell: (r) => (
          <StatusChip label={t(`govorg.coverage.${r.result}`)} tone={r.result === "met" ? "success" : r.result === "not_met" ? "error" : "default"} />
        ),
      },
    ];
    return { projects, kpis };
  }, [t, text, formatDate]);

  const comparison: Column<Compared>[] = [
    { label: t("govorg.value.measure"), text: (r) => r.label },
    { label: t("govorg.value.now"), text: (r) => r.now },
    { label: t("govorg.value.before"), text: (r) => r.before },
  ];
  const compared = (d: ExecutiveValue): Compared[] => {
    const share = (f: ExecutiveValue["decisions"]["current"]) =>
      `${f.pct === null ? t("govorg.notAssessed") : pct(f.pct)} · ${t("govorg.ofTotal", { part: f.on_time, total: f.eligible })} · ${f.period.key}`;
    const rows: Compared[] = [
      { id: "decisions", label: t("govorg.value.decisions"), now: share(d.decisions.current), before: share(d.decisions.previous) },
    ];
    const b = d.benefits;
    if (b) {
      rows.push({
        id: "confirmed",
        label: t("govorg.value.confirmedResults"),
        now: `${b.counts.actuals_confirmed} · FY${b.fiscal_year}`,
        before: `${b.previous_counts.actuals_confirmed} · FY${b.fiscal_year - 1}`,
      });
      const currencies = [...new Set([...(b.amounts ?? []), ...(b.previous_amounts ?? [])].map((a) => a.currency))];
      for (const currency of currencies) {
        const amount = (list: typeof b.amounts, key: "confirmed" | "reported") =>
          (list?.find((a) => a.currency === currency)?.[key] ?? 0);
        for (const key of ["confirmed", "reported"] as const)
          rows.push({
            id: `${currency}-${key}`,
            label: t(`govorg.value.amount.${key}`),
            now: moneyExact(amount(b.amounts, key), currency, i18n.language),
            before: moneyExact(amount(b.previous_amounts, key), currency, i18n.language),
          });
      }
    }
    return rows;
  };
  const forecast = (d: ExecutiveValue) =>
    d.benefits?.amounts?.map((a) => moneyExact(a.planned, a.currency, i18n.language)).join(" · ") || "—";

  return (
    <GovorgReport<ExecutiveValue>
      title={t("govorg.value.title")}
      icon="monitoring"
      help={t("govorg.value.help")}
      path={`/reports/govorg/executive-value${period ? `?period=${encodeURIComponent(period)}` : ""}`}
      sheets={(d) => [
        sheet(t("govorg.value.comparison"), comparison, compared(d)),
        sheet(t("govorg.value.projects"), projects, d.projects),
        sheet(t("govorg.strategy.kpis"), kpis, d.kpis),
      ]}
    >
      {(d) => (
        <>
          <TextField select size="small" label={t("govorg.value.period")} value={d.period.key} onChange={(e) => setPeriod(e.target.value)} sx={{ minWidth: 160, mb: 2 }}>
            {[...new Set([d.period.key, ...d.available_periods])].map((key) => (
              <MenuItem key={key} value={key}>
                {key}
              </MenuItem>
            ))}
          </TextField>
          <Metrics
            items={[
              {
                label: t("govorg.value.onTime"),
                value: d.governance.on_time_pct === null ? t("govorg.notAssessed") : pct(d.governance.on_time_pct),
                help: t("govorg.ofTotal", {
                  part: d.governance.on_time,
                  total: d.projects.filter((p) => !p.predates && (p.review === "governed" || p.review === "ungoverned")).length,
                }),
              },
              ...OUTCOMES.filter((o) => o !== "approved_unspecified" || d.governance.outcomes[o] > 0).map((o) => ({
                label: `${t("govorg.value.review")}: ${t(`govorg.value.outcome.${o}`)}`,
                value: d.governance.outcomes[o],
              })),
              { label: t("govorg.value.lateReviews"), value: d.governance.late },
              { label: t("govorg.value.noStartDate"), value: d.governance.date_unknown },
              ...(d.governance.predates > 0
                ? [{ label: t("govorg.gate.state.predates"), value: d.governance.predates, help: t("govorg.value.predatesHelp") }]
                : []),
              { label: t("govorg.value.undetermined"), value: d.governance.undetermined },
              { ...assessmentCoverage(t, d.alignment.assessed, d.governance.projects), label: t("govorg.value.alignmentCoverage") },
              { label: t("govorg.assessmentStatus.conditional"), value: d.alignment.conditional },
              {
                label: t("govorg.value.kpisMet"),
                value: d.kpi_summary.met_pct === null ? t("govorg.notAssessed") : pct(d.kpi_summary.met_pct),
                help: t("govorg.ofTotal", { part: d.kpi_summary.met, total: d.kpi_summary.assessed }),
              },
              { ...assessmentCoverage(t, d.kpi_summary.assessed, d.kpi_summary.kpis), label: t("govorg.value.kpisMeasured") },
              { label: t("govorg.value.forecast"), value: forecast(d), help: t("govorg.value.forecastHelp") },
            ]}
          />
          <ProposedRule ratified={d.gate.rule_ratified}>{t("govorg.gate.rule")}</ProposedRule>
          <Metrics
            items={[
              {
                label: t("govorg.gate.compliance"),
                value: d.gate.compliance_pct === null ? t("govorg.notAssessed") : pct(d.gate.compliance_pct),
                help: t("govorg.ofTotal", { part: d.gate.in_time, total: d.gate.reached }),
              },
              { label: t("govorg.gate.bypasses"), value: d.gate.confirmed_bypass, help: t("govorg.gate.bypassHelp") },
            ]}
          />
          {d.conditions.total + d.conditions.not_tracked > 0 && (
            <>
              <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600, mb: 1 }}>
                {t("govorg.value.conditions")}
              </Typography>
              <Metrics
                items={[
                  {
                    label: t("govorg.value.conditionsClosed"),
                    value: d.conditions.closure_pct === null ? t("govorg.notAssessed") : pct(d.conditions.closure_pct),
                    help: t("govorg.ofTotal", { part: d.conditions.closed, total: d.conditions.due }),
                  },
                  {
                    label: t("govorg.value.conditionsOnTime"),
                    value: d.conditions.closed_on_time,
                    help: t("govorg.ofTotal", { part: d.conditions.closed_on_time, total: d.conditions.timed }),
                  },
                  { label: t("govorg.value.conditionsOverdue"), value: d.conditions.overdue },
                  { label: t("govorg.value.conditionsAwaiting"), value: d.conditions.awaiting_verification },
                  { label: t("govorg.value.conditionsNotDue"), value: d.conditions.not_yet_due },
                  { label: t("govorg.value.conditionsEarly"), value: d.conditions.closed_early },
                  { label: t("govorg.value.conditionsWaived"), value: d.conditions.waived, help: t("govorg.value.conditionsWaivedHelp") },
                  { label: t("govorg.value.conditionsNotTracked"), value: d.conditions.not_tracked },
                ]}
              />
            </>
          )}
          <FilterChips
            label={t("govorg.gate.filter")}
            options={(Object.keys(d.gate.states) as GateState[])
              .filter((state) => d.gate.states[state] > 0)
              .map((state) => ({ key: state, label: t(`govorg.gate.state.${state}`), count: d.gate.states[state] }))}
            value={gate}
            onChange={setGate}
          />
          <ReportTable title={t("govorg.value.projects")} columns={projects} rows={d.projects.filter((p) => gate === null || p.gate === gate)} rowKey={(r) => r.id} empty={t("govorg.value.noProjects")} />
          {d.projects.some((p) => p.conditions && !p.condition_work) && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              {t("govorg.gate.conditionsNote")}
            </Typography>
          )}
          <ReportTable title={t("govorg.value.comparison")} columns={comparison} rows={compared(d)} rowKey={(r) => r.id} empty={t("govorg.none")} />
          <ReportTable title={t("govorg.strategy.kpis")} columns={kpis} rows={d.kpis} rowKey={(r) => r.id} empty={t("govorg.value.noKpis")} />
        </>
      )}
    </GovorgReport>
  );
}
