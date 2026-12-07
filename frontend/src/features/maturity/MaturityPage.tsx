/**
 * EA maturity self-assessment (Qiyas-style) — NORA WP5.2.
 *
 * A dated self-assessment across admin-definable EA maturity dimensions on a
 * fixed 1–5 scale, with a radar (latest, level vs target), a trend line across
 * assessments, per-dimension gap promotion into the Improvement Opportunity
 * registry, and a dimension-catalogue manager.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Grid from "@mui/material/Grid";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {
  CartesianGrid,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import MaterialSymbol from "@/components/MaterialSymbol";
import { hasPermission } from "@/components/RequirePermission";
import { ApiError, api } from "@/api/client";
import { useAuthContext } from "@/hooks/AuthContext";
import { useIsRtl } from "@/hooks/useIsRtl";
import { STATUS_COLORS, FORK_PALETTE } from "@/theme/tokens";
import {
  averageLevel,
  dimensionLabel,
  isAccreditationReady,
} from "./maturityLabels";
import type {
  MaturityAssessment,
  MaturityDimension,
  MaturityDimensionScore,
  MaturityIndicator,
  MaturityOverview,
  MaturityTransition,
} from "@/types";

const MAX_LEVEL = 5;

/** A lifecycle refusal from the API, in the interface language when it has a code. */
function lifecycleMessage(
  err: unknown,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  if (err instanceof ApiError) {
    const detail = err.detail as
      { code?: string; message?: string } | undefined;
    if (detail && typeof detail === "object" && detail.code) {
      return t(`maturity.error.${detail.code}`, {
        defaultValue: detail.message ?? err.message,
      });
    }
    return err.message;
  }
  return err instanceof Error ? err.message : String(err);
}
const LEVELS = [0, 1, 2, 3, 4, 5];
/** Mirrors backend maturity_governance.MIN_REOPEN_REASON. */
const REOPEN_REASON_MIN = 10;

function statusColor(status: string): string {
  if (status === "approved") return STATUS_COLORS.success;
  if (status === "submitted") return STATUS_COLORS.info;
  return STATUS_COLORS.neutral;
}

export default function MaturityPage() {
  const { t } = useTranslation(["reports", "common"]);
  const { user } = useAuthContext();
  const canManage = hasPermission(user?.permissions, "maturity.manage");
  const isRtl = useIsRtl();

  const [overview, setOverview] = useState<MaturityOverview | null>(null);
  const [assessments, setAssessments] = useState<MaturityAssessment[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [openAssessment, setOpenAssessment] =
    useState<MaturityAssessment | null>(null);
  const [showDimensions, setShowDimensions] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const levelLabel = useCallback(
    (n: number) => t(`maturity.level.${n}`, { defaultValue: String(n) }),
    [t],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, list] = await Promise.all([
        api.get<MaturityOverview>("/maturity/overview"),
        api.get<MaturityAssessment[]>("/maturity/assessments"),
      ]);
      setOverview(ov);
      setAssessments(list);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const radarData = useMemo(
    () =>
      (overview?.radar ?? []).map((r) => ({
        dimension: dimensionLabel(r.dimension_key, r.dimension_name, t),
        level: r.level,
        target: r.target_level,
      })),
    [overview, t],
  );

  const trendData = useMemo(
    () =>
      (overview?.trend ?? []).map((tr) => ({
        date: tr.date ?? "",
        score: tr.overall_score ?? 0,
        title: tr.title,
      })),
    [overview],
  );

  const createAssessment = async () => {
    if (!newTitle.trim()) return;
    const created = await api.post<MaturityAssessment>(
      "/maturity/assessments",
      {
        title: newTitle.trim(),
      },
    );
    setCreateOpen(false);
    setNewTitle("");
    await load();
    setOpenAssessment(created);
  };

  const deleteAssessment = async (id: string) => {
    try {
      await api.delete(`/maturity/assessments/${id}`);
      await load();
    } catch (e) {
      setError(lifecycleMessage(e, t));
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", p: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  const summary = overview?.summary;

  return (
    <Box sx={{ p: 3, maxWidth: 1200, mx: "auto" }}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        gap={1}
        mb={2}
      >
        <Box>
          <Typography variant="h5" fontWeight={700}>
            <MaterialSymbol
              icon="radar"
              style={{ verticalAlign: "middle", marginInlineEnd: 6 }}
            />
            {t("maturity.title")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("maturity.subtitle")}
          </Typography>
        </Box>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {canManage && (
            <Button
              variant="outlined"
              startIcon={<MaterialSymbol icon="tune" />}
              onClick={() => setShowDimensions(true)}
            >
              {t("maturity.manageDimensions")}
            </Button>
          )}
          {canManage && (
            <Button
              variant="contained"
              startIcon={<MaterialSymbol icon="add" />}
              onClick={() => setCreateOpen(true)}
            >
              {t("maturity.newAssessment")}
            </Button>
          )}
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {/* KPI tiles */}
      <Grid container spacing={2} mb={2}>
        <MetricTile
          label={t("maturity.overallScore")}
          value={
            summary?.overall_score != null ? `${summary.overall_score}%` : "—"
          }
          icon="speed"
          note={
            summary?.overall_score == null
              ? undefined
              : summary.coverage && !summary.coverage.complete
                ? t("maturity.partialCoverage", {
                    assessed: summary.coverage.assessed,
                    total: summary.coverage.total,
                  })
                : t(
                    isAccreditationReady(summary.overall_score)
                      ? "maturity.accreditationReady"
                      : "maturity.accreditationNotYet",
                    { level: averageLevel(summary.overall_score) },
                  )
          }
          noteOk={
            (!summary?.coverage || summary.coverage.complete) &&
            isAccreditationReady(summary?.overall_score)
          }
        />
        <MetricTile
          label={t("maturity.dimensionsCount")}
          value={String(summary?.dimensions ?? 0)}
          icon="category"
        />
        <MetricTile
          label={t("maturity.belowTarget")}
          value={String(summary?.below_target ?? 0)}
          icon="trending_down"
          alert={(summary?.below_target ?? 0) > 0}
        />
        <MetricTile
          label={t("maturity.assessmentsCount")}
          value={String(summary?.assessments ?? 0)}
          icon="history"
        />
      </Grid>

      <Grid container spacing={2}>
        {/* Radar */}
        <Grid item xs={12} md={7}>
          <Paper sx={{ p: 2, height: 380, overflow: "hidden" }}>
            <Typography variant="subtitle1" fontWeight={600} mb={1}>
              {t("maturity.radarTitle")}
            </Typography>
            {radarData.length ? (
              <ResponsiveContainer width="100%" height={310}>
                <RadarChart data={radarData} outerRadius="72%">
                  <PolarGrid />
                  <PolarAngleAxis dataKey="dimension" tick={{ fontSize: 10 }} />
                  <PolarRadiusAxis
                    domain={[0, MAX_LEVEL]}
                    tickCount={MAX_LEVEL + 1}
                  />
                  <Radar
                    name={t("maturity.target")}
                    dataKey="target"
                    stroke={STATUS_COLORS.neutral}
                    fill={STATUS_COLORS.neutral}
                    fillOpacity={0.15}
                  />
                  <Radar
                    name={t("maturity.current")}
                    dataKey="level"
                    stroke={STATUS_COLORS.info}
                    fill={STATUS_COLORS.info}
                    fillOpacity={0.4}
                  />
                  <RTooltip />
                </RadarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyHint text={t("maturity.noData")} />
            )}
          </Paper>
        </Grid>

        {/* Trend */}
        <Grid item xs={12} md={5}>
          <Paper sx={{ p: 2, height: 380 }}>
            <Typography variant="subtitle1" fontWeight={600} mb={1}>
              {t("maturity.trendTitle")}
            </Typography>
            {trendData.length ? (
              <ResponsiveContainer width="100%" height={310}>
                <LineChart
                  data={trendData}
                  margin={{ top: 8, right: 16, bottom: 8, left: -16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    reversed={isRtl}
                  />
                  <YAxis
                    domain={[0, 100]}
                    orientation={isRtl ? "right" : "left"}
                  />
                  <RTooltip />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke={STATUS_COLORS.success}
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <EmptyHint text={t("maturity.noTrend")} />
            )}
          </Paper>
        </Grid>
      </Grid>

      {/* Assessments list */}
      <Paper sx={{ p: 2, mt: 2 }}>
        <Typography variant="subtitle1" fontWeight={600} mb={1}>
          {t("maturity.assessments")}
        </Typography>
        {assessments.length ? (
          <Box sx={{ overflowX: "auto" }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t("maturity.colTitle")}</TableCell>
                  <TableCell>{t("maturity.colDate")}</TableCell>
                  <TableCell>{t("maturity.colStatus")}</TableCell>
                  <TableCell align="right">{t("maturity.colScore")}</TableCell>
                  <TableCell align="right" />
                </TableRow>
              </TableHead>
              <TableBody>
                {assessments.map((a) => (
                  <TableRow key={a.id} hover sx={{ cursor: "pointer" }}>
                    <TableCell onClick={() => setOpenAssessment(a)}>
                      {a.title}
                    </TableCell>
                    <TableCell onClick={() => setOpenAssessment(a)}>
                      {a.assessment_date ?? "—"}
                    </TableCell>
                    <TableCell onClick={() => setOpenAssessment(a)}>
                      <Chip
                        size="small"
                        label={t(`maturity.status.${a.status}`)}
                        sx={{
                          bgcolor: statusColor(a.status),
                          color: FORK_PALETTE.white,
                        }}
                      />
                    </TableCell>
                    <TableCell
                      align="right"
                      onClick={() => setOpenAssessment(a)}
                    >
                      {a.overall_score != null ? `${a.overall_score}%` : "—"}
                    </TableCell>
                    <TableCell align="right">
                      {canManage && a.status !== "approved" && (
                        <Tooltip
                          title={t("common:actions.delete", {
                            defaultValue: "Delete",
                          })}
                        >
                          <IconButton
                            size="small"
                            aria-label={t("common:actions.delete", {
                              defaultValue: "Delete",
                            })}
                            onClick={() => void deleteAssessment(a.id)}
                          >
                            <MaterialSymbol icon="delete" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        ) : (
          <EmptyHint text={t("maturity.noAssessments")} />
        )}
      </Paper>

      {openAssessment && (
        <AssessmentDialog
          assessmentId={openAssessment.id}
          canManage={canManage}
          canPromote={hasPermission(user?.permissions, "grc.manage")}
          levelLabel={levelLabel}
          onClose={() => {
            setOpenAssessment(null);
            void load();
          }}
        />
      )}

      {showDimensions && (
        <DimensionsDialog
          canManage={canManage}
          onClose={() => setShowDimensions(false)}
        />
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>{t("maturity.newAssessment")}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label={t("maturity.colTitle")}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)}>
            {t("common:actions.cancel")}
          </Button>
          <Button variant="contained" onClick={() => void createAssessment()}>
            {t("common:actions.create")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

function MetricTile({
  label,
  value,
  icon,
  alert,
  note,
  noteOk,
}: {
  label: string;
  value: string;
  icon: string;
  alert?: boolean;
  /** A second line under the label (the DGA accreditation reading). */
  note?: string;
  noteOk?: boolean;
}) {
  return (
    <Grid item xs={6} md={3}>
      <Card sx={{ p: 2, display: "flex", alignItems: "center", gap: 1.5 }}>
        <MaterialSymbol
          icon={icon}
          size={32}
          color={alert ? STATUS_COLORS.warning : STATUS_COLORS.info}
        />
        <Box>
          <Typography variant="h6" fontWeight={700} lineHeight={1.1}>
            {value}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {label}
          </Typography>
          {note && (
            <Typography
              variant="caption"
              display="block"
              sx={{ color: noteOk ? STATUS_COLORS.success : "text.secondary" }}
            >
              {note}
            </Typography>
          )}
        </Box>
      </Card>
    </Grid>
  );
}

function EmptyHint({ text }: { text: string }) {
  return (
    <Box
      sx={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        height: 260,
      }}
    >
      <Typography variant="body2" color="text.secondary">
        {text}
      </Typography>
    </Box>
  );
}

// --------------------------------------------------------------------------- //
// Assessment scoring dialog
// --------------------------------------------------------------------------- //
function AssessmentDialog({
  assessmentId,
  canManage,
  canPromote,
  levelLabel,
  onClose,
}: {
  assessmentId: string;
  canManage: boolean;
  canPromote: boolean;
  levelLabel: (n: number) => string;
  onClose: () => void;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const [assessment, setAssessment] = useState<MaturityAssessment | null>(null);
  const [busy, setBusy] = useState(false);
  const [promoted, setPromoted] = useState<Record<string, boolean>>({});
  const [actionError, setActionError] = useState("");
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [history, setHistory] = useState<MaturityTransition[] | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const h = await api.get<{
        recorded: boolean;
        transitions: MaturityTransition[];
      }>(`/maturity/assessments/${assessmentId}/history`);
      setHistory(h.transitions);
    } catch {
      setHistory(null);
    }
  }, [assessmentId]);

  const load = useCallback(async () => {
    setAssessment(
      await api.get<MaturityAssessment>(
        `/maturity/assessments/${assessmentId}`,
      ),
    );
    await loadHistory();
  }, [assessmentId, loadHistory]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // [FORK] Auto-refresh: opening a draft recomputes the suggestions + evidence
  // from the live repository, so the assessor always confirms against current
  // data (never the snapshot from when the draft was created). Confirmed
  // levels are untouched. Falls back to a plain load for non-drafts / viewers.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const a = await api.get<MaturityAssessment>(
        `/maturity/assessments/${assessmentId}`,
      );
      if (cancelled) return;
      if (a.status === "draft" && canManage) {
        try {
          const refreshed = await api.post<MaturityAssessment>(
            `/maturity/assessments/${assessmentId}/refresh-suggestions`,
            {},
          );
          if (!cancelled) setAssessment(refreshed);
          return;
        } catch {
          // fall through to the unrefreshed assessment
        }
      }
      if (!cancelled) setAssessment(a);
    })();
    return () => {
      cancelled = true;
    };
  }, [assessmentId, canManage]);

  const patchScore = async (
    score: MaturityDimensionScore,
    patch: Partial<MaturityDimensionScore>,
  ) => {
    setActionError("");
    try {
      await api.patch(
        `/maturity/assessments/${assessmentId}/scores/${score.id}`,
        patch,
      );
    } catch (e) {
      setActionError(lifecycleMessage(e, t));
    }
    await load();
  };

  const setStatus = async (status: string, reason?: string) => {
    setBusy(true);
    setActionError("");
    try {
      await api.patch(`/maturity/assessments/${assessmentId}`, {
        status,
        ...(reason ? { reason } : {}),
      });
      await load();
      return true;
    } catch (e) {
      setActionError(lifecycleMessage(e, t));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const confirmReopen = async () => {
    if (await setStatus("draft", reopenReason.trim())) {
      setReopenOpen(false);
      setReopenReason("");
    }
  };

  const promote = async (score: MaturityDimensionScore) => {
    await api.post(
      `/maturity/assessments/${assessmentId}/scores/${score.id}/promote-opportunity`,
      {
        domain: "BA",
        priority: "medium",
      },
    );
    setPromoted((p) => ({ ...p, [score.id]: true }));
  };

  // [FORK] Automated suggestions — advisory only, the assessor confirms.
  const refreshSuggestions = async () => {
    setBusy(true);
    try {
      setAssessment(
        await api.post<MaturityAssessment>(
          `/maturity/assessments/${assessmentId}/refresh-suggestions`,
          {},
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const acceptAllSuggestions = async () => {
    setBusy(true);
    try {
      for (const s of assessment?.scores ?? []) {
        if ((s.suggested_level ?? 0) > 0 && s.level !== s.suggested_level) {
          await api.patch(
            `/maturity/assessments/${assessmentId}/scores/${s.id}`,
            {
              level: s.suggested_level,
            },
          );
        }
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  // Content is locked once submitted: what an approver signs stays on record.
  const editable = canManage && assessment?.status === "draft";
  const coverage = assessment?.coverage;
  const complete = coverage?.complete ?? false;
  const hasSuggestions = (assessment?.scores ?? []).some(
    (s) => (s.suggested_level ?? 0) > 0,
  );

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
        >
          <span>{assessment?.title ?? t("maturity.assessments")}</span>
          {assessment && (
            <Chip
              size="small"
              label={t(`maturity.status.${assessment.status}`)}
              sx={{
                bgcolor: statusColor(assessment.status),
                color: FORK_PALETTE.white,
              }}
            />
          )}
        </Stack>
      </DialogTitle>
      <DialogContent dividers>
        {actionError && (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
            onClose={() => setActionError("")}
          >
            {actionError}
          </Alert>
        )}
        {assessment && coverage && (
          <Alert severity={complete ? "success" : "info"} sx={{ mb: 2 }}>
            {t(
              complete
                ? "maturity.coverageComplete"
                : "maturity.coveragePartial",
              {
                assessed: coverage.assessed,
                total: coverage.total,
              },
            )}
          </Alert>
        )}
        {assessment?.status === "approved" && (
          <Alert
            severity="info"
            icon={<MaterialSymbol icon="lock" />}
            sx={{ mb: 2 }}
          >
            {t("maturity.approvedLocked")}
          </Alert>
        )}
        {!assessment ? (
          <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
            <CircularProgress />
          </Box>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t("maturity.dimension")}</TableCell>
                <TableCell sx={{ width: 170 }}>
                  <Tooltip title={t("maturity.suggestedHint")}>
                    <span>{t("maturity.suggested")}</span>
                  </Tooltip>
                </TableCell>
                <TableCell sx={{ width: 160 }}>
                  {t("maturity.current")}
                </TableCell>
                <TableCell sx={{ width: 120 }}>
                  {t("maturity.target")}
                </TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {(assessment.scores ?? []).map((s) => {
                const gap = (s.target_level || 0) - (s.level || 0);
                return (
                  <TableRow key={s.id}>
                    <TableCell>
                      <Typography variant="body2">
                        {dimensionLabel(s.dimension_key, s.dimension_name, t)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {(s.suggested_level ?? 0) > 0 ? (
                        <Stack
                          direction="row"
                          spacing={0.5}
                          alignItems="center"
                        >
                          <Tooltip
                            title={
                              <EvidenceTooltip indicators={s.evidence ?? []} />
                            }
                          >
                            <Chip
                              size="small"
                              icon={
                                <MaterialSymbol icon="auto_awesome" size={14} />
                              }
                              label={`${s.suggested_level} · ${levelLabel(s.suggested_level)}`}
                              variant={
                                s.level === s.suggested_level
                                  ? "filled"
                                  : "outlined"
                              }
                              color={
                                s.level === s.suggested_level
                                  ? "success"
                                  : "default"
                              }
                            />
                          </Tooltip>
                          {editable && s.level !== s.suggested_level && (
                            <Tooltip title={t("maturity.acceptSuggestion")}>
                              <IconButton
                                size="small"
                                onClick={() =>
                                  void patchScore(s, {
                                    level: s.suggested_level,
                                  })
                                }
                              >
                                <MaterialSymbol icon="check" size={16} />
                              </IconButton>
                            </Tooltip>
                          )}
                        </Stack>
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          {t("maturity.noEvidence")}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <TextField
                        select
                        size="small"
                        fullWidth
                        disabled={!editable}
                        value={s.level}
                        onChange={(e) =>
                          void patchScore(s, { level: Number(e.target.value) })
                        }
                      >
                        {LEVELS.map((n) => (
                          <MenuItem key={n} value={n}>
                            {n} · {levelLabel(n)}
                          </MenuItem>
                        ))}
                      </TextField>
                    </TableCell>
                    <TableCell>
                      <TextField
                        select
                        size="small"
                        fullWidth
                        disabled={!editable}
                        value={s.target_level}
                        onChange={(e) =>
                          void patchScore(s, {
                            target_level: Number(e.target.value),
                          })
                        }
                      >
                        {LEVELS.map((n) => (
                          <MenuItem key={n} value={n}>
                            {n}
                          </MenuItem>
                        ))}
                      </TextField>
                    </TableCell>
                    <TableCell align="right">
                      {gap > 0 && canPromote && (
                        <Tooltip title={t("maturity.promoteHint")}>
                          <span>
                            <Button
                              size="small"
                              disabled={promoted[s.id]}
                              startIcon={<MaterialSymbol icon="lightbulb" />}
                              onClick={() => void promote(s)}
                            >
                              {promoted[s.id]
                                ? t("maturity.promoted")
                                : t("maturity.promote")}
                            </Button>
                          </span>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        {history && history.length > 0 && (
          <Box sx={{ mt: 2 }}>
            <Typography variant="subtitle2" gutterBottom>
              {t("maturity.history")}
            </Typography>
            <Stack component="ol" spacing={0.5} sx={{ m: 0, ps: 2.5 }}>
              {history.map((h, i) => (
                <Typography component="li" variant="body2" key={i}>
                  {t("maturity.historyEntry", {
                    from: h.from_status
                      ? t(`maturity.status.${h.from_status}`)
                      : "—",
                    to: t(`maturity.status.${h.to_status}`),
                    who: h.actor?.display_name ?? "—",
                    when: h.occurred_at
                      ? new Date(h.occurred_at).toLocaleString()
                      : "—",
                  })}
                  {h.reason ? ` — ${h.reason}` : ""}
                </Typography>
              ))}
            </Stack>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
        {assessment && canManage && assessment.status === "draft" && (
          <>
            <Button
              disabled={busy}
              startIcon={<MaterialSymbol icon="refresh" />}
              onClick={() => void refreshSuggestions()}
            >
              {t("maturity.refreshSuggestions")}
            </Button>
            {hasSuggestions && (
              <Button
                disabled={busy}
                startIcon={<MaterialSymbol icon="auto_awesome" />}
                onClick={() => void acceptAllSuggestions()}
              >
                {t("maturity.acceptAll")}
              </Button>
            )}
          </>
        )}
        {assessment && canManage && assessment.status === "draft" && (
          <Button
            variant="contained"
            disabled={busy}
            onClick={() => void setStatus("submitted")}
          >
            {t("maturity.submit")}
          </Button>
        )}
        {assessment && canManage && assessment.status === "submitted" && (
          <>
            <Button disabled={busy} onClick={() => void setStatus("draft")}>
              {t("maturity.reopen")}
            </Button>
            <Tooltip title={complete ? "" : t("maturity.approveNeedsAll")}>
              <span>
                <Button
                  variant="contained"
                  color="success"
                  disabled={busy || !complete}
                  onClick={() => void setStatus("approved")}
                >
                  {t("maturity.approve")}
                </Button>
              </span>
            </Tooltip>
          </>
        )}
        {assessment && canManage && assessment.status === "approved" && (
          <Button disabled={busy} onClick={() => setReopenOpen(true)}>
            {t("maturity.reopenApproved")}
          </Button>
        )}
      </DialogActions>
      <Dialog
        open={reopenOpen}
        onClose={() => setReopenOpen(false)}
        maxWidth="sm"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle>{t("maturity.reopenTitle")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>
            {t("maturity.reopenExplain")}
          </Typography>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            label={t("maturity.reopenReason")}
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            helperText={t("maturity.reopenReasonHint", {
              min: REOPEN_REASON_MIN,
            })}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReopenOpen(false)}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            variant="contained"
            disabled={busy || reopenReason.trim().length < REOPEN_REASON_MIN}
            onClick={() => void confirmReopen()}
          >
            {t("maturity.reopenConfirm")}
          </Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  );
}

/**
 * [FORK] Evidence breakdown behind an automated suggestion — one line per
 * indicator: localized label, value %, and the n/d counts where applicable.
 */
function EvidenceTooltip({ indicators }: { indicators: MaturityIndicator[] }) {
  const { t } = useTranslation("reports");
  if (!indicators.length) return <span>{t("maturity.noEvidence")}</span>;
  return (
    <Box sx={{ py: 0.5 }}>
      <Typography variant="caption" fontWeight={700} display="block" mb={0.5}>
        {t("maturity.evidenceTitle")}
      </Typography>
      {indicators.map((i) => (
        <Typography key={i.key} variant="caption" display="block">
          {t(`maturity.indicator.${i.key}`, { defaultValue: i.key })}:{" "}
          <b>{i.value}%</b>
          {i.numerator != null &&
            i.denominator != null &&
            ` (${i.numerator}/${i.denominator})`}
        </Typography>
      ))}
    </Box>
  );
}

// --------------------------------------------------------------------------- //
// Dimension catalogue manager
// --------------------------------------------------------------------------- //
function DimensionsDialog({
  canManage,
  onClose,
}: {
  canManage: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const [dims, setDims] = useState<MaturityDimension[]>([]);
  const [newName, setNewName] = useState("");

  const load = useCallback(async () => {
    setDims(
      await api.get<MaturityDimension[]>(
        "/maturity/dimensions?include_inactive=true",
      ),
    );
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    if (!newName.trim()) return;
    await api.post("/maturity/dimensions", { name: newName.trim() });
    setNewName("");
    await load();
  };

  const toggleActive = async (d: MaturityDimension) => {
    await api.patch(`/maturity/dimensions/${d.id}`, {
      is_active: !d.is_active,
    });
    await load();
  };

  const remove = async (d: MaturityDimension) => {
    await api.delete(`/maturity/dimensions/${d.id}`);
    await load();
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("maturity.manageDimensions")}</DialogTitle>
      <DialogContent dividers>
        <Table size="small">
          <TableBody>
            {dims.map((d) => (
              <TableRow key={d.id}>
                <TableCell>
                  <Typography
                    variant="body2"
                    sx={{ opacity: d.is_active ? 1 : 0.5 }}
                  >
                    {dimensionLabel(d.key, d.name, t)}
                    {!d.built_in && (
                      <Chip
                        label={t("maturity.custom")}
                        size="small"
                        sx={{ ml: 1 }}
                      />
                    )}
                  </Typography>
                </TableCell>
                <TableCell align="right">
                  {canManage && (
                    <FormControlLabel
                      control={
                        <Switch
                          size="small"
                          checked={d.is_active}
                          onChange={() => void toggleActive(d)}
                        />
                      }
                      label={t("maturity.active")}
                    />
                  )}
                  {canManage && !d.built_in && (
                    <IconButton size="small" onClick={() => void remove(d)}>
                      <MaterialSymbol icon="delete" />
                    </IconButton>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {canManage && (
          <>
            <Divider sx={{ my: 2 }} />
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                fullWidth
                label={t("maturity.newDimension")}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <Button variant="contained" onClick={() => void add()}>
                {t("common:actions.add")}
              </Button>
            </Stack>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
