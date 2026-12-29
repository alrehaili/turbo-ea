import { useState, useEffect } from "react";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import { useTranslation } from "react-i18next";
import { useTheme } from "@mui/material/styles";
import { useCurrency } from "@/hooks/useCurrency";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useResolveLabel } from "@/hooks/useResolveLabel";
import { useCardSubtypeLabel } from "@/hooks/useCardSubtypeLabel";
import { api } from "@/api/client";
import { useFieldValue } from "@/features/govorg-reports/useFieldValue";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { KPI_VALUE_SX } from "./ppmStyles";
import DerivedValue from "./DerivedValue";
import { beneathFigures, financialTotals, isRecorded, type FinancialTotals } from "./derivedFinancials";
import { compactAmount } from "./ppmPortfolioFormat";
import { BudgetBar, CompletionRing, HealthDot } from "./ppmVisuals";
import type {
  Card,
  PpmStatusReport,
  PpmCostLine,
  PpmBudgetLine,
  PpmRollupOut,
} from "@/types";
import { RAG_COLORS, FORK_PALETTE } from "@/theme/tokens";
import { fieldKey } from "@/lib/semantics";

const HEALTH_DOT_COLORS: Record<string, string> = {
  onTrack: RAG_COLORS.green,
  atRisk: RAG_COLORS.amber,
  offTrack: RAG_COLORS.red,
};

/** A relation with just the ends we need to spot KPI links. */
interface RelationLite {
  type: string;
  source?: { id: string; type: string; name: string };
  target?: { id: string; type: string; name: string };
}

/** A KPI card reduced to what the overview renders. */
interface LinkedKpi {
  id: string;
  name: string;
  unit: string | null;
  progressPct: number | null; // direction-aware, clamped 0–100
  onTrack: boolean | null;
}

function _num(v: unknown): number | null {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : null;
}

/** Reduce a KPI card to direction-aware progress toward its target. */
function toLinkedKpi(c: Card): LinkedKpi {
  const a = c.attributes || {};
  const baseline = _num(a.baselineValue);
  const target = _num(a.targetValue);
  const current = _num(a[fieldKey("kpiActual")]);
  const higherBetter = !["lowerIsBetter", "descending"].includes(a[fieldKey("kpiDirection")] as string);

  let progressPct: number | null = null;
  let onTrack: boolean | null = null;
  if (target !== null && current !== null) {
    // Without a baseline there is no distance to measure: it is not 0.
    if (baseline !== null && target !== baseline) {
      const pct = ((current - baseline) / (target - baseline)) * 100;
      progressPct = Math.max(0, Math.min(100, pct));
    }
    onTrack = higherBetter ? current >= target : current <= target;
  }
  return {
    id: c.id,
    name: c.name,
    unit: (a[fieldKey("kpiUnit")] as string) || null,
    progressPct,
    onTrack,
  };
}

interface Props {
  card: Card;
  latestReport: PpmStatusReport | null;
  /** `null` when this reader may not see the initiative's costs. */
  costLines: PpmCostLine[] | null;
  budgetLines: PpmBudgetLine[] | null;
  /** The initiatives beneath this one (`null` while unknown or unreadable). */
  rollup: PpmRollupOut | null;
}

// Stryker disable all: the panels' padding and the KPI row's static grid; jsdom lays nothing out, so no test can observe them
/** One panel of the overview. */
const PANEL_SX = { p: 2.5 };
/**
 * The three money KPIs. auto-fit rather than a breakpoint: their Paper is
 * half-width at md, so its width is not monotonic with the viewport and an
 * { xs, md } rule would be wrong in the 900-1100px band.
 */
const KPI_GRID_SX = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(112px, 1fr))",
  columnGap: 3,
  rowGap: 1.5,
  mb: 2.5,
};
// Stryker restore all

/** The "beneath this initiative" block under the Financials bars. */
const BENEATH_SX = { mt: 2, pt: 1.5, borderTop: 1, borderColor: "divider" };

/** The initiative's budget, actuals and variance, then their bars. */
function Financials({
  totals,
  budgetRecorded,
  actualRecorded,
  count,
  amount: kpiAmount,
}: {
  totals: FinancialTotals;
  /** [FORK] A side with no lines, here or beneath, reads "\u2014", never zero. */
  budgetRecorded: boolean;
  actualRecorded: boolean;
  /** How many initiatives sit beneath, for a derived figure's tooltip. */
  count: number | undefined;
  amount: (n: number) => string;
}) {
  const { t } = useTranslation("ppm");
  const theme = useTheme();
  const { currency } = useCurrency();
  const budgetBarColor = theme.palette.primary.main;
  const overBudgetColor = theme.palette.error.dark;
  const budgetTip = totals.budget.derived ? t("derivedBudgetTooltip", { count }) : undefined;
  const actualTip = totals.actual.derived ? t("derivedActualTooltip", { count }) : undefined;
  const varianceTip = [budgetTip, actualTip].filter(Boolean).join(" \u00b7 ") || undefined;
  const variance = totals.budget.total - totals.actual.total;
  const bothRecorded = budgetRecorded && actualRecorded;

  return (
    <>
      <Typography variant="subtitle1" fontWeight={600} mb={2}>
        {t("financials")}
      </Typography>
      <Box sx={KPI_GRID_SX}>
        <Box>
          <Typography variant="caption" color="text.secondary">
            {t("totalBudget")}
          </Typography>
          <Typography variant="h6" fontWeight={600} sx={KPI_VALUE_SX}>
            <DerivedValue tip={budgetTip}>{budgetRecorded ? kpiAmount(totals.budget.total) : "\u2014"}</DerivedValue>
          </Typography>
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">
            {t("totalActual")}
          </Typography>
          <Typography variant="h6" fontWeight={600} sx={KPI_VALUE_SX}>
            <DerivedValue tip={actualTip}>{actualRecorded ? kpiAmount(totals.actual.total) : "\u2014"}</DerivedValue>
          </Typography>
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">
            {t("variance")}
          </Typography>
          <Typography
            variant="h6"
            fontWeight={600}
            color={!bothRecorded ? undefined : variance < 0 ? "error" : "success.main"}
            sx={KPI_VALUE_SX}
          >
            <DerivedValue tip={varianceTip}>{bothRecorded ? kpiAmount(variance) : "\u2014"}</DerivedValue>
          </Typography>
        </Box>
      </Box>
      {bothRecorded && (
        <>
          <BudgetBar
            label={t("budgetBarTotal")}
            budget={totals.budget.total}
            actual={totals.actual.total}
            currency={currency}
            barColor={budgetBarColor}
            overColor={overBudgetColor}
            derivedBudget={totals.budget.derived}
            derivedActual={totals.actual.derived}
          />
          <BudgetBar
            label={t("capex")}
            budget={totals.budget.capex}
            actual={totals.actual.capex}
            currency={currency}
            barColor={budgetBarColor}
            overColor={overBudgetColor}
            derivedBudget={totals.budget.derived}
            derivedActual={totals.actual.derived}
          />
          <BudgetBar
            label={t("opex")}
            budget={totals.budget.opex}
            actual={totals.actual.opex}
            currency={currency}
            barColor={budgetBarColor}
            overColor={overBudgetColor}
            derivedBudget={totals.budget.derived}
            derivedActual={totals.actual.derived}
          />
        </>
      )}
    </>
  );
}

export default function PpmOverviewTab({
  card,
  latestReport,
  costLines,
  budgetLines,
  rollup,
}: Props) {
  const { t } = useTranslation("ppm");
  const { fmt, currency } = useCurrency();
  // The KPI figures read in k / M so the derived glyph beside them cannot wrap them.
  const kpiAmount = (n: number) => compactAmount(n, currency, fmt.format);
  const { getType } = useMetamodel();
  const rl = useResolveLabel();
  const subtypeLabel = useCardSubtypeLabel();
  const { formatDate } = useDateFormat();
  const attrs = card.attributes || {};

  // Initiative completion. Ordered per initiative, and never the previous
  // initiative's figure while the next one loads.
  const { data: completion, error: completionError } = useApiQuery<{
    completion: number;
    wbs_count: number;
  }>(`/ppm/initiatives/${card.id}/completion`, { keepPreviousData: false });
  const completionPct = completion?.completion;
  // Stryker disable next-line ConditionalExpression,LogicalOperator: completionPct is read off completion, so the two are undefined together
  const completionLoading = completion === undefined || completionPct === undefined;

  // Linked KPIs (WP4.2): initiatives that "improve" KPI cards surface them
  // here with live progress, and deep-link to the KPI Scorecard.
  const [kpis, setKpis] = useState<LinkedKpi[]>([]);
  const { text } = useFieldValue();
  useEffect(() => {
    let cancelled = false;
    api
      .get<RelationLite[]>(`/relations?card_id=${card.id}`)
      .then(async (rels) => {
        // Collect KPI card ids on either end of a KPI relation.
        const kpiIds = new Set<string>();
        for (const r of rels) {
          if (r.target?.type === "KPI") kpiIds.add(r.target.id);
          if (r.source?.type === "KPI") kpiIds.add(r.source.id);
        }
        if (kpiIds.size === 0) {
          if (!cancelled) setKpis([]);
          return;
        }
        const cards = await Promise.all(
          [...kpiIds].map((id) =>
            api.get<Card>(`/cards/${id}`).catch(() => null),
          ),
        );
        if (cancelled) return;
        setKpis(
          cards
            .filter((c): c is Card => c !== null)
            .map((c) => toLinkedKpi(c)),
        );
      })
      .catch(() => {
        if (!cancelled) setKpis([]);
      });
    return () => {
      cancelled = true;
    };
  }, [card.id]);

  // What the initiatives beneath this one add up to: read live by the page,
  // shown beside this initiative's own figures and in place of a side it has
  // no lines of its own for — never added to them. Absent while loading and
  // on failure: it is a secondary figure, not worth an error.
  const showBeneath = !!rollup && rollup.descendant_count > 0;
  const fmtSpanDate = (d: string | null) => (d ? formatDate(d) : "\u2014");

  // Each side is this initiative's own lines, or the initiatives' beneath it
  // when it has none of that kind (see derivedFinancials).
  const totals =
    budgetLines && costLines ? financialTotals(budgetLines, costLines, rollup) : null;
  const beneath = totals && rollup ? beneathFigures(rollup, totals) : null;

  const typeConfig = getType(card.type);

  // Resolve a select field value to its translated label
  const endField = fieldKey("deliveryEnd");
  const statusField = fieldKey("deliveryStatus");
  const resolveOption = (fieldKey: string, value: unknown): string => {
    if (!value || typeof value !== "string") return "\u2014";
    for (const section of typeConfig?.fields_schema || []) {
      for (const field of section.fields || []) {
        if (field.key === fieldKey && field.options) {
          const opt = field.options.find((o: { key: string }) => o.key === value);
          if (opt) return rl(opt.label, opt.translations);
        }
      }
    }
    return value;
  };

  // Resolve subtype to translated label
  const resolveSubtype = (subtype: string | null | undefined): string | null =>
    subtypeLabel(card.type, subtype) || null;

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
        gap: 2,
      }}
    >
      {/* Health Summary */}
      <Paper sx={PANEL_SX}>
        <Typography variant="subtitle1" fontWeight={600} mb={2}>
          {t("healthSummary")}
        </Typography>
        {latestReport ? (
          <Box display="flex" gap={{ xs: 1.5, sm: 4 }} flexWrap="wrap">
            <HealthDot
              value={latestReport.schedule_health}
              label={t("health_schedule")}
            />
            <HealthDot
              value={latestReport.cost_health}
              label={t("health_cost")}
            />
            <HealthDot
              value={latestReport.scope_health}
              label={t("health_scope")}
            />
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t("noReportsYet")}
          </Typography>
        )}
      </Paper>

      {/* Completion KPI */}
      <Paper sx={PANEL_SX}>
        <Typography variant="subtitle1" fontWeight={600} mb={2}>
          {t("completion")}
        </Typography>
        {completionError ? (
          <Alert severity="error">
            {completionError.message || t("common:errors.generic")}
          </Alert>
        ) : completionLoading ? (
          <LinearProgress />
        ) : completion.wbs_count === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {t("noWbsItems")}
          </Typography>
        ) : (
          <Box display="flex" alignItems="center" gap={2}>
            <CompletionRing value={completionPct} />
            <Box>
              <Typography variant="body2" color="text.secondary">
                {t("completionDesc")}
              </Typography>
            </Box>
          </Box>
        )}
      </Paper>

      {/* Linked KPIs (WP4.2) */}
      {kpis.length > 0 && (
          <Paper sx={{ p: 2.5, gridColumn: { md: "1 / -1" } }}>
            <Box
              sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 2 }}
            >
              <Typography variant="subtitle1" fontWeight={600}>
                {t("linkedKpis", "Linked KPIs")}
              </Typography>
              <Link component={RouterLink} to="/reports/kpi-scorecard" underline="hover" variant="body2">
                {t("kpiScorecard", "KPI Scorecard")}
              </Link>
            </Box>
            <Box
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" },
              }}
            >
              {kpis.map((k) => (
                <Box key={k.id}>
                  <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mb: 0.5 }}>
                      <Link
                        component={RouterLink}
                        to={`/cards/${k.id}`}
                        underline="hover"
                        sx={{ fontWeight: 600, flex: 1, minWidth: 0 }}
                        noWrap
                      >
                        {k.name}
                      </Link>
                      {k.onTrack !== null && (
                        <Chip
                          size="small"
                          label={k.onTrack ? t("onTrack", "On track") : t("offTrack", "Off track")}
                          sx={{
                            bgcolor: k.onTrack ? HEALTH_DOT_COLORS.onTrack : HEALTH_DOT_COLORS.offTrack,
                            color: FORK_PALETTE.white,
                            height: 20,
                          }}
                        />
                      )}
                    </Box>
                    {k.progressPct !== null ? (
                      <>
                        <LinearProgress
                          variant="determinate"
                          value={k.progressPct}
                          sx={{ height: 8, borderRadius: 4, my: 0.5 }}
                        />
                        <Typography variant="caption" color="text.secondary">
                          {Math.round(k.progressPct)}%{k.unit ? ` · ${text(fieldKey("kpiUnit"), k.unit)}` : ""}
                        </Typography>
                      </>
                    ) : (
                      <Typography variant="caption" color="text.secondary">
                        {k.onTrack === null ? t("kpiNoValues") : t("kpiNoBaseline")}
                      </Typography>
                    )}
                  </Box>
                </Box>
              ))}
            </Box>
          </Paper>
      )}

      {/* Financials — KPIs + Budget Bars combined */}
      {(totals || showBeneath) && (
        <Paper sx={PANEL_SX}>
          {totals && (
            <Financials
              totals={totals}
              budgetRecorded={isRecorded(budgetLines ?? [], totals.budget)}
              actualRecorded={isRecorded(costLines ?? [], totals.actual)}
              count={rollup?.descendant_count}
              amount={kpiAmount}
            />
          )}
          {showBeneath && (
            <Box data-testid="ppm-beneath" sx={totals ? BENEATH_SX : undefined}>
              <Typography variant="body2" fontWeight={600}>
                {t("beneathThisInitiative", { count: rollup.descendant_count })}
              </Typography>
              {/* When both sides are already the figures beneath, the KPIs say it. */}
              {beneath && (
                <Typography variant="body2" color="text.secondary">
                  {t("beneathFigures", {
                    budget: fmt.format(beneath.budget),
                    actual: fmt.format(beneath.actual),
                  })}
                </Typography>
              )}
              {(rollup.start_date || rollup.end_date) && (
                <Typography variant="body2" color="text.secondary">
                  {t("beneathSpan", {
                    from: fmtSpanDate(rollup.start_date),
                    to: fmtSpanDate(rollup.end_date),
                  })}
                </Typography>
              )}
            </Box>
          )}
        </Paper>
      )}

      {/* Timeline + Status */}
      <Paper sx={PANEL_SX}>
        <Typography variant="subtitle1" fontWeight={600} mb={1}>
          {t("timeline")}
        </Typography>
        <Box display="flex" gap={{ xs: 2, sm: 3 }} mb={2} flexWrap="wrap">
          <Box>
            <Typography variant="caption" color="text.secondary">
              {t("startDate")}
            </Typography>
            <Typography variant="body2">
              {attrs.startDate ? formatDate(attrs.startDate as string) : "\u2014"}
            </Typography>
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary">
              {t("endDate")}
            </Typography>
            <Typography variant="body2">
              {attrs[endField] ? formatDate(attrs[endField] as string) : "\u2014"}
            </Typography>
          </Box>
          {card.subtype && (
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary">
                {t("subtype")}
              </Typography>
              <Box mt={0.5}>
                <Chip
                  label={resolveSubtype(card.subtype)}
                  size="small"
                  variant="outlined"
                  sx={{ maxWidth: "100%" }}
                />
              </Box>
            </Box>
          )}
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">
            {t("initiativeStatus")}
          </Typography>
          <Typography variant="body2">
            {resolveOption(statusField, attrs[statusField])}
          </Typography>
        </Box>
      </Paper>

      {/* Description */}
      {card.description && (
        <Paper sx={{ p: 2.5, gridColumn: { md: "1 / -1" } }}>
          <Typography variant="subtitle1" fontWeight={600} mb={1}>
            {t("common:labels.description")}
          </Typography>
          <Typography
            variant="body2"
            sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
          >
            <LinkifiedText text={card.description} />
          </Typography>
        </Paper>
      )}
    </Box>
  );
}
