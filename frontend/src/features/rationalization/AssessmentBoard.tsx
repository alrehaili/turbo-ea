/** One assessment: its applications, the decision on each, and closing it. */
import { type ReactNode, useMemo, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TableSortLabel from "@mui/material/TableSortLabel";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useMoneyMetric } from "@/components/MoneyText";
import { api } from "@/api/client";
import LinkifiedText from "@/components/LinkifiedText";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { ExportSheet } from "@/features/reports/reportExport";
import MetricCard from "@/features/reports/MetricCard";
import { useApiQuery } from "@/hooks/useApiQuery";
import { isGovorg } from "@/lib/semantics";
import { FORK_PALETTE } from "@/theme/tokens";
import AddApplicationDialog from "./AddApplicationDialog";
import AssessmentDialog from "./AssessmentDialog";
import DecisionDialog from "./DecisionDialog";
import HistoryDialog from "./HistoryDialog";
import {
  type AssessmentDetail,
  type AssessmentStatus,
  type CardBrief,
  type Decision,
  DECISION_COLOR,
  isOpenStatus,
  TIME_DECISIONS,
  type TimeDecision,
} from "./types";
import { useAmount, useRationalizationError } from "./useRationalizationText";

const LIST = "/rationalization?tab=assessments";

type SortKey = "app" | "decision" | "cost" | "savings" | "progress";
const SORT_VALUE: Record<SortKey, (d: Decision) => string | number | null> = {
  app: (d) => d.card?.name ?? null,
  decision: (d) => TIME_DECISIONS.indexOf(d.time_decision),
  cost: (d) => d.annual_cost,
  savings: (d) => d.planned_savings,
  progress: (d) => d.progress,
};

/** An unknown value stays last whichever way the column is sorted. */
function compare(a: Decision, b: Decision, key: SortKey, desc: boolean): number {
  const [x, y] = [SORT_VALUE[key](a), SORT_VALUE[key](b)];
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  const order = typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y);
  return desc ? -order : order;
}

function CardLink({ card }: { card: CardBrief | null }) {
  const { t } = useTranslation("reports");
  if (!card) return <>—</>;
  return (
    <>
      <Link component={RouterLink} to={`/cards/${card.id}`} underline="hover" dir="auto">
        {card.name}
      </Link>
      {card.archived && <Chip size="small" variant="outlined" label={t("rationalization.archivedCard")} sx={{ ml: 0.5 }} />}
    </>
  );
}

export default function AssessmentBoard({
  id,
  canManage,
  showCosts,
}: {
  id: string;
  canManage: boolean;
  showCosts: boolean;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const moneyMetric = useMoneyMetric();
  const amount = useAmount();
  const errorText = useRationalizationError();
  const navigate = useNavigate();
  const [version, setVersion] = useState(0);
  const query = useApiQuery<AssessmentDetail>(`/rationalization/assessments/${encodeURIComponent(id)}`, {
    refetchKey: version,
  });
  // The answer before belongs to another assessment until the new one arrives.
  const detail = query.data?.id === id ? query.data : null;
  const [message, setMessage] = useState<{ severity: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"add" | "edit" | "history" | null>(null);
  const [editing, setEditing] = useState<Decision | null>(null);
  const [search, setSearch] = useState("");
  const [only, setOnly] = useState<TimeDecision | "">("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "app", desc: false });
  const govorg = isGovorg();

  const rows = useMemo(() => {
    const words = search.trim().toLowerCase();
    const holds = (text: string | null | undefined) => !!text?.toLowerCase().includes(words);
    return (detail?.decisions ?? [])
      .filter((d) => !only || d.time_decision === only)
      .filter((d) => !words || [d.card?.name, d.successor?.name, d.initiative?.name, d.rationale].some(holds))
      .sort((a, b) => compare(a, b, sort.key, sort.desc));
  }, [detail, search, only, sort]);

  const back = (
    <Tooltip title={t("common:actions.back")}>
      <IconButton component={RouterLink} to={LIST} size="small" aria-label={t("common:actions.back")}>
        <MaterialSymbol icon="arrow_back" mirrorInRtl size={20} />
      </IconButton>
    </Tooltip>
  );
  if (!detail) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        {back}
        {query.error ? (
          <Alert severity="error">{errorText(query.error)}</Alert>
        ) : (
          <LinearProgress sx={{ flex: 1 }} aria-label={t("rationalization.title")} />
        )}
      </Box>
    );
  }

  const open = isOpenStatus(detail.status);
  const editable = canManage && open;
  const reload = () => setVersion((v) => v + 1);

  /** Runs one change; a refusal is said on the page and the page shows what is stored. */
  const change = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setMessage(null);
    try {
      const text = await work();
      if (text) setMessage({ severity: "success", text });
      return true;
    } catch (err) {
      setMessage({ severity: "error", text: errorText(err) });
      return false;
    } finally {
      setBusy(false);
      reload();
    }
  };

  const setStatus = (status: AssessmentStatus) => {
    if (status === "completed" && !window.confirm(t("rationalization.confirmComplete"))) return;
    void change(async () => {
      const saved = await api.patch<{ cards_updated: number }>(`/rationalization/assessments/${id}`, { status });
      return status === "completed" ? t("rationalization.completed", { count: saved.cards_updated }) : undefined;
    });
  };
  const decide = (d: Decision, time_decision: TimeDecision) =>
    change(async () => {
      await api.patch(`/rationalization/decisions/${d.id}`, { time_decision });
    });
  const removeDecision = (d: Decision) => {
    if (!window.confirm(t("rationalization.confirmDeleteDecision"))) return;
    void change(async () => {
      await api.delete(`/rationalization/decisions/${d.id}`);
    });
  };
  const removeAssessment = async () => {
    if (!window.confirm(t("rationalization.confirmDeleteAssessment", { name: detail.name }))) return;
    setBusy(true);
    try {
      await api.delete(`/rationalization/assessments/${id}`);
      navigate(LIST, { replace: true });
    } catch (err) {
      setMessage({ severity: "error", text: errorText(err) });
      setBusy(false);
    }
  };

  const exportXlsx = async () => {
    const { exportReportToXlsx } = await import("@/features/reports/reportExport");
    const columns: [string, (d: Decision) => string | number][] = [
      ["colApp", (d) => d.card?.name ?? ""],
      ["colDecision", (d) => t(`rationalization.decision.${d.time_decision}`)],
      ["colSuccessor", (d) => d.successor?.name ?? ""],
      ["colInitiative", (d) => d.initiative?.name ?? ""],
      ["colAnnualCost", (d) => (d.cost_visible ? (d.annual_cost ?? "") : t("govorg.time.costHidden"))],
      ["colSavings", (d) => (d.cost_visible ? (d.planned_savings ?? "") : t("govorg.time.costHidden"))],
      ["colProgress", (d) => d.progress],
      ["rationaleField", (d) => d.rationale ?? ""],
      ["riskNoteField", (d) => d.risk_note ?? ""],
      ["notesField", (d) => d.notes ?? ""],
    ];
    const sheet: ExportSheet = {
      name: t("rationalization.assessment"),
      columns: columns.map(([key]) => ({ key, label: t(`rationalization.${key}`) })),
      rows: rows.map((d) => Object.fromEntries(columns.map(([key, value]) => [key, value(d)]))),
    };
    await exportReportToXlsx({ title: detail.name, sheets: [sheet] });
  };

  const heading = (key: SortKey, label: string) => (
    <TableSortLabel
      active={sort.key === key}
      direction={sort.key === key && sort.desc ? "desc" : "asc"}
      onClick={() => setSort({ key, desc: sort.key === key && !sort.desc })}
    >
      {label}
    </TableSortLabel>
  );
  const { summary } = detail;
  const reached =
    summary.target_savings && summary.planned_savings_total !== null
      ? Math.round((summary.planned_savings_total / summary.target_savings) * 100)
      : null;
  const missingRationale = (d: Decision): ReactNode =>
    editable ? (
      <Link component="button" type="button" variant="caption" color="warning.main" onClick={() => setEditing(d)}>
        {t("rationalization.rationaleMissing")}
      </Link>
    ) : (
      <Typography variant="caption" color="text.secondary">
        {t("rationalization.noRationale")}
      </Typography>
    );

  return (
    <>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mb: 1 }}>
        {back}
        <Typography variant="h6" component="h2" dir="auto" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
          {detail.name}
        </Typography>
        <Chip size="small" label={t(`rationalization.status.${detail.status}`)} />
        <Box sx={{ flex: 1 }} />
        {editable && (
          <Button variant="contained" startIcon={<MaterialSymbol icon="add" size={18} />} onClick={() => setDialog("add")}>
            {t("rationalization.addApp")}
          </Button>
        )}
        {canManage &&
          detail.next_statuses.map((status) => (
            <Button key={status} size="small" variant="outlined" disabled={busy} onClick={() => setStatus(status)}>
              {t(`rationalization.to.${status === "active" && detail.status !== "draft" ? "reopen" : status}`)}
            </Button>
          ))}
        <Tooltip title={t("rationalization.history.title")}>
          <IconButton size="small" aria-label={t("rationalization.history.title")} onClick={() => setDialog("history")}>
            <MaterialSymbol icon="history" size={20} />
          </IconButton>
        </Tooltip>
        <Tooltip title={t("common:actions.export")}>
          <IconButton size="small" aria-label={t("common:actions.export")} onClick={exportXlsx}>
            <MaterialSymbol icon="download" size={20} />
          </IconButton>
        </Tooltip>
        {editable && (
          <Tooltip title={t("rationalization.editAssessment")}>
            <IconButton size="small" aria-label={t("rationalization.editAssessment")} onClick={() => setDialog("edit")}>
              <MaterialSymbol icon="edit" size={20} />
            </IconButton>
          </Tooltip>
        )}
        {canManage && detail.may_delete && (detail.status === "draft" || summary.decision_count === 0) && (
          <Tooltip title={t("rationalization.deleteAssessment")}>
            <IconButton size="small" color="error" disabled={busy} aria-label={t("rationalization.deleteAssessment")} onClick={removeAssessment}>
              <MaterialSymbol icon="delete" size={20} />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {detail.description && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 900, whiteSpace: "pre-wrap" }}>
          <bdi>
            <LinkifiedText text={detail.description} />
          </bdi>
        </Typography>
      )}
      {message && (
        <Alert severity={message.severity} onClose={() => setMessage(null)} sx={{ mb: 2 }}>
          {message.text}
        </Alert>
      )}
      {query.error && <Alert severity="error" sx={{ mb: 2 }}>{errorText(query.error)}</Alert>}
      {!open && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t("rationalization.closedInfo")}
        </Alert>
      )}

      <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 3 }}>
        <MetricCard label={t("rationalization.appsAssessedShort")} value={summary.decision_count} icon="apps" />
        <MetricCard
          label={t("rationalization.plannedSavings")}
          {...(summary.planned_savings_total === null
            ? { value: t("govorg.time.costHidden") }
            : moneyMetric(summary.planned_savings_total))}
          icon="savings"
          color={FORK_PALETTE.mint}
        />
        {summary.target_savings != null && (
          <MetricCard
            label={t("rationalization.targetSavings")}
            {...moneyMetric(summary.target_savings)}
            icon="flag"
            subtitle={reached === null ? undefined : `${reached}%`}
          />
        )}
        <MetricCard
          label={t("rationalization.toEliminate")}
          value={summary.by_decision.eliminate ?? 0}
          icon="delete"
          color={FORK_PALETTE.red700}
        />
      </Box>

      <Paper variant="outlined">
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, p: 1.5 }}>
          <TextField
            size="small"
            type="search"
            label={t("govorg.table.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ minWidth: 220 }}
          />
          <TextField
            select
            size="small"
            label={t("rationalization.colDecision")}
            value={only}
            onChange={(e) => setOnly(e.target.value as TimeDecision | "")}
            SelectProps={{ displayEmpty: true }}
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="">{t("govorg.table.all")}</MenuItem>
            {TIME_DECISIONS.map((key) => (
              <MenuItem key={key} value={key}>
                {t(`rationalization.decision.${key}`)}
              </MenuItem>
            ))}
          </TextField>
        </Box>
        <Box sx={{ overflowX: "auto" }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ minWidth: 200 }}>{heading("app", t("rationalization.colApp"))}</TableCell>
                {govorg && <TableCell>{t("govorg.time.proposal")}</TableCell>}
                <TableCell>{heading("decision", t("rationalization.colDecision"))}</TableCell>
                <TableCell>{t("rationalization.colSuccessor")}</TableCell>
                <TableCell>{t("rationalization.colInitiative")}</TableCell>
                <TableCell align="right">{heading("cost", t("rationalization.colAnnualCost"))}</TableCell>
                <TableCell align="right">{heading("savings", t("rationalization.colSavings"))}</TableCell>
                <TableCell>{heading("progress", t("rationalization.colProgress"))}</TableCell>
                {editable && <TableCell />}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 4, color: "text.secondary" }}>
                    {t(detail.decisions.length === 0 ? "rationalization.noApplications" : "govorg.table.noMatch")}
                  </TableCell>
                </TableRow>
              )}
              {rows.map((d) => (
                <TableRow key={d.id} hover>
                  <TableCell>
                    <Box sx={{ fontWeight: 600 }}>
                      <CardLink card={d.card} />
                    </Box>
                    {d.rationale ? (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        dir="auto"
                        sx={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
                      >
                        {d.rationale}
                      </Typography>
                    ) : (
                      missingRationale(d)
                    )}
                    {(["risk_note", "notes"] as const).map(
                      (key) =>
                        d[key] && (
                          <Typography key={key} variant="caption" color="text.secondary" component="div" sx={{ whiteSpace: "pre-wrap" }}>
                            <strong>{t(key === "notes" ? "rationalization.notesField" : "rationalization.riskNoteField")}:</strong>{" "}
                            <bdi>{d[key]}</bdi>
                          </Typography>
                        ),
                    )}
                  </TableCell>
                  {govorg && (
                    <TableCell>
                      {t(`govorg.time.proposed.${d.proposal ?? "review"}`)}
                      <Typography variant="caption" color="text.secondary" component="div" noWrap>
                        {t("rationalization.fit", {
                          business: d.business_fit ?? "—",
                          technical: d.technical_fit ?? "—",
                        })}
                      </Typography>
                    </TableCell>
                  )}
                  <TableCell>
                    {editable ? (
                      <TextField
                        select
                        size="small"
                        value={d.time_decision}
                        disabled={busy}
                        onChange={(e) => void decide(d, e.target.value as TimeDecision)}
                        sx={{ minWidth: 130 }}
                        inputProps={{ "aria-label": t("rationalization.decisionOn", { name: d.card?.name ?? "" }) }}
                        SelectProps={{
                          renderValue: (value) => (
                            <Chip
                              size="small"
                              label={t(`rationalization.decision.${value as TimeDecision}`)}
                              color={DECISION_COLOR[value as TimeDecision]}
                            />
                          ),
                        }}
                      >
                        {TIME_DECISIONS.map((key) => (
                          <MenuItem key={key} value={key}>
                            {t(`rationalization.decision.${key}`)}
                          </MenuItem>
                        ))}
                      </TextField>
                    ) : (
                      <Chip size="small" label={t(`rationalization.decision.${d.time_decision}`)} color={DECISION_COLOR[d.time_decision]} />
                    )}
                  </TableCell>
                  <TableCell>
                    <CardLink card={d.successor} />
                  </TableCell>
                  <TableCell>
                    <CardLink card={d.initiative} />
                  </TableCell>
                  <TableCell align="right">
                    {amount(d.annual_cost, d.cost_visible)}
                    {d.cost_basis && (
                      <Typography variant="caption" color="text.secondary" component="div">
                        {t(`rationalization.costBasis.${d.cost_basis}`)}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right">{amount(d.planned_savings, d.cost_visible)}</TableCell>
                  <TableCell>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 120 }}>
                      <LinearProgress
                        variant="determinate"
                        value={d.progress}
                        aria-label={t("rationalization.colProgress")}
                        sx={{ flex: 1, height: 6, borderRadius: 3 }}
                      />
                      <Typography variant="caption">{d.progress}%</Typography>
                    </Box>
                  </TableCell>
                  {editable && (
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Tooltip title={t("common:actions.edit")}>
                        <IconButton size="small" aria-label={t("common:actions.edit")} onClick={() => setEditing(d)}>
                          <MaterialSymbol icon="edit" size={18} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title={t("common:actions.remove")}>
                        <IconButton
                          size="small"
                          color="error"
                          disabled={busy}
                          aria-label={t("common:actions.remove")}
                          onClick={() => removeDecision(d)}
                        >
                          <MaterialSymbol icon="delete" size={18} />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      </Paper>

      <AddApplicationDialog
        open={dialog === "add"}
        assessmentId={id}
        excludeIds={detail.decisions.flatMap((d) => (d.card ? [d.card.id] : []))}
        onClose={() => setDialog(null)}
        onAdded={() => {
          setDialog(null);
          reload();
        }}
      />
      <AssessmentDialog
        open={dialog === "edit"}
        assessment={detail}
        showCosts={showCosts}
        onClose={() => setDialog(null)}
        onSaved={() => {
          setDialog(null);
          reload();
        }}
      />
      <DecisionDialog
        decision={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload();
        }}
      />
      <HistoryDialog assessmentId={id} open={dialog === "history"} onClose={() => setDialog(null)} />
    </>
  );
}
