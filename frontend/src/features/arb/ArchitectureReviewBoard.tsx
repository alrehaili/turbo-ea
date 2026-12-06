import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import TextField from "@mui/material/TextField";
import Autocomplete from "@mui/material/Autocomplete";
import Tooltip from "@mui/material/Tooltip";
import Alert from "@mui/material/Alert";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api, ApiError } from "@/api/client";
import DecisionImplementationPanel from "@/features/decision-implementation/DecisionImplementationPanel";
import ImplementationQueue from "@/features/decision-implementation/ImplementationQueue";
import LinkedRisksList from "@/features/grc/risk/LinkedRisksList";
import { FORK_PALETTE } from "@/theme/tokens";

interface CardBrief {
  id: string;
  name: string;
  type: string;
}
interface Review {
  id: string;
  title: string;
  subject: CardBrief | null;
  summary: string | null;
  status: string;
  decision_notes: string | null;
  decided_at: string | null;
}
interface ReviewDetail extends Review {
  context: {
    // ``risk_count`` is null when the reader may not view risks.
    impact: { total_affected: number; critical_count: number; risk_count: number | null } | null;
    risks: { id: string; reference: string; title: string; level: string; status: string }[];
    adrs: { id: string; title: string; status: string }[];
    exceptions: { id: string; standard: string; status: string; expiry_date: string | null }[];
    /** Context blocks the caller has no module permission for (FR-02). */
    withheld?: ("risks" | "adrs" | "exceptions")[];
  };
}

const STATUS_COLOR: Record<string, "default" | "info" | "success" | "error" | "warning"> = {
  scheduled: "info",
  approved: "success",
  rejected: "error",
  deferred: "warning",
};

/** Mirrors ``MIN_DISPOSITION_REASON`` in ``services/decision_implementation.py``. */
const NO_IMPLEMENTATION_REASON_MIN = 10;

export default function ArchitectureReviewBoard() {
  const { t } = useTranslation(["reports", "common"]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [card, setCard] = useState<CardBrief | null>(null);
  const [options, setOptions] = useState<CardBrief[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editSummary, setEditSummary] = useState("");
  // Approving may carry the implementation deadline approved with it (D-41.3).
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveDue, setApproveDue] = useState("");
  // Part 06: an approval records whether the decision needs implementing.
  const [approveNotRequired, setApproveNotRequired] = useState(false);
  const [approveRationale, setApproveRationale] = useState("");
  const [approveError, setApproveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReviews(await api.get<Review[]>("/arb"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const open = async (id: string) => setDetail(await api.get<ReviewDetail>(`/arb/${id}`));

  const searchCards = async (q: string) => {
    const query = q.trim();
    const res = await api.get<{ items: CardBrief[] }>(
      `/cards?page_size=20${query ? `&search=${encodeURIComponent(query)}` : ""}`,
    );
    setOptions(res.items ?? []);
  };

  const create = async () => {
    if (!title.trim()) return;
    const r = await api.post<Review>("/arb", {
      title,
      subject_card_id: card?.id ?? null,
    });
    setDialogOpen(false);
    setTitle("");
    setCard(null);
    await load();
    await open(r.id);
  };

  const decide = async (status: string, extra: Record<string, string> = {}) => {
    if (!detail) return;
    await api.patch(`/arb/${detail.id}`, { status, ...extra });
    await open(detail.id);
    await load();
  };

  const approve = async () => {
    setApproveError(null);
    const extra: Record<string, string> = approveNotRequired
      ? { implementation_disposition: "not_required", implementation_rationale: approveRationale }
      : approveDue
        ? { implementation_due_date: approveDue }
        : {};
    try {
      await decide("approved", extra);
      setApproveOpen(false);
      setApproveNotRequired(false);
      setApproveRationale("");
    } catch (err) {
      const code =
        err instanceof ApiError && err.detail && typeof err.detail === "object"
          ? (err.detail as { code?: string }).code
          : undefined;
      setApproveError(
        code ? t(`arb.approveError.${code}`, { defaultValue: t("arb.approveFailed") }) : t("arb.approveFailed"),
      );
    }
  };

  const saveEdit = async () => {
    if (!detail || !editTitle.trim()) return;
    await api.patch(`/arb/${detail.id}`, { title: editTitle, summary: editSummary || null });
    setEditOpen(false);
    await open(detail.id);
    await load();
  };

  const remove = async () => {
    if (!detail) return;
    if (!window.confirm(t("arb.confirmDelete", { name: detail.title }))) return;
    await api.delete(`/arb/${detail.id}`);
    setDetail(null);
    await load();
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 1200, mx: "auto", p: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 3 }}>
        <MaterialSymbol icon="gavel" size={26} color={FORK_PALETTE.royalBlue} />
        <Typography variant="h5" sx={{ fontWeight: 700, flex: 1 }}>
          {t("arb.title")}
        </Typography>
        <Button
          variant="contained"
          startIcon={<MaterialSymbol icon="add" size={18} />}
          onClick={() => setDialogOpen(true)}
        >
          {t("arb.newReview")}
        </Button>
      </Box>

      <ImplementationQueue refetchKey={reviews.length} />

      {reviews.length === 0 ? (
        <Box sx={{ textAlign: "center", py: 8, color: "text.secondary" }}>
          <MaterialSymbol icon="gavel" size={48} />
          <Typography sx={{ mt: 2 }}>{t("arb.emptyState")}</Typography>
        </Box>
      ) : (
        reviews.map((r) => (
          <Paper
            key={r.id}
            variant="outlined"
            sx={{ p: 2, mb: 1.5, cursor: "pointer", display: "flex", alignItems: "center", gap: 2 }}
            onClick={() => open(r.id)}
          >
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                {r.title}
              </Typography>
              {r.subject && (
                <Typography variant="caption" color="text.secondary">
                  {r.subject.name}
                </Typography>
              )}
            </Box>
            <Chip size="small" label={t(`arb.status.${r.status}`)} color={STATUS_COLOR[r.status]} />
            <MaterialSymbol icon="chevron_right" size={20} />
          </Paper>
        ))
      )}

      {/* Detail dialog with governance context */}
      <Dialog open={!!detail} onClose={() => setDetail(null)} fullWidth maxWidth="md">
        {detail && (
          <>
            <DialogTitle>
              {detail.title}
              {detail.subject && (
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  {detail.subject.name}
                </Typography>
              )}
            </DialogTitle>
            <DialogContent dividers>
              {/* Impact */}
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                {t("arb.changeImpact")}
              </Typography>
              {detail.context.impact ? (
                <Box sx={{ display: "flex", gap: 1, mb: 2, flexWrap: "wrap" }}>
                  <Chip
                    size="small"
                    label={`${t("arb.affected")}: ${detail.context.impact.total_affected}`}
                  />
                  <Chip
                    size="small"
                    color="error"
                    label={`${t("arb.critical")}: ${detail.context.impact.critical_count}`}
                  />
                  {detail.context.impact.risk_count !== null && (
                    <Chip
                      size="small"
                      label={`${t("arb.impactRisks")}: ${detail.context.impact.risk_count}`}
                    />
                  )}
                </Box>
              ) : (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  {t("arb.noSubject")}
                </Typography>
              )}

              {!detail.context.withheld?.includes("risks") && (
                <>
                  <Divider sx={{ my: 1.5 }} />
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                    {t("arb.subjectRisks")} ({detail.context.risks.length})
                  </Typography>
                  {detail.context.risks.map((rk) => (
                    <Box key={rk.id} sx={{ display: "flex", gap: 1, alignItems: "center", py: 0.25 }}>
                      <Chip size="small" label={rk.level} />
                      <Typography variant="body2">
                        {rk.reference} — {rk.title}
                      </Typography>
                    </Box>
                  ))}
                </>
              )}

              {!detail.context.withheld?.includes("adrs") && (
                <>
                  <Divider sx={{ my: 1.5 }} />
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                    {t("arb.adrs")} ({detail.context.adrs.length})
                  </Typography>
                  {detail.context.adrs.map((a) => (
                    <Typography key={a.id} variant="body2" sx={{ py: 0.25 }}>
                      {a.title} <Chip size="small" label={a.status} sx={{ ml: 1 }} />
                    </Typography>
                  ))}
                </>
              )}

              {!detail.context.withheld?.includes("exceptions") && (
                <>
                  <Divider sx={{ my: 1.5 }} />
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                    {t("arb.exceptions")} ({detail.context.exceptions.length})
                  </Typography>
                  {detail.context.exceptions.map((e) => (
                    <Typography key={e.id} variant="body2" sx={{ py: 0.25 }}>
                      {e.standard} <Chip size="small" label={e.status} sx={{ ml: 1 }} />
                    </Typography>
                  ))}
                </>
              )}

              <Divider sx={{ my: 1.5 }} />
              <DecisionImplementationPanel
                key={`${detail.id}:${detail.status}`}
                kind="arb"
                decisionId={detail.id}
                linkedCardIds={detail.subject ? [detail.subject.id] : []}
              />

              <Divider sx={{ my: 1.5 }} />
              <LinkedRisksList kind="arb" recordId={detail.id} />
            </DialogContent>
            <DialogActions sx={{ justifyContent: "space-between", px: 3 }}>
              <Chip
                label={t(`arb.status.${detail.status}`)}
                color={STATUS_COLOR[detail.status]}
              />
              <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
                <Button
                  color="success"
                  onClick={() => {
                    setApproveDue("");
                    setApproveNotRequired(false);
                    setApproveRationale("");
                    setApproveError(null);
                    setApproveOpen(true);
                  }}
                >
                  {t("arb.approve")}
                </Button>
                <Button color="error" onClick={() => decide("rejected")}>
                  {t("arb.reject")}
                </Button>
                <Button onClick={() => decide("deferred")}>{t("arb.defer")}</Button>
                <Tooltip title={t("common:actions.edit")}>
                  <IconButton
                    onClick={() => {
                      setEditTitle(detail.title);
                      setEditSummary(detail.summary || "");
                      setEditOpen(true);
                    }}
                  >
                    <MaterialSymbol icon="edit" size={20} />
                  </IconButton>
                </Tooltip>
                <Tooltip title={t("common:actions.delete")}>
                  <IconButton color="error" onClick={remove}>
                    <MaterialSymbol icon="delete" size={20} />
                  </IconButton>
                </Tooltip>
                <IconButton onClick={() => setDetail(null)}>
                  <MaterialSymbol icon="close" size={20} />
                </IconButton>
              </Box>
            </DialogActions>
          </>
        )}
      </Dialog>

      {/* Approve dialog: the implementation deadline approved with the decision */}
      <Dialog open={approveOpen} onClose={() => setApproveOpen(false)} fullWidth maxWidth="xs" disableRestoreFocus>
        <DialogTitle>{t("arb.approveTitle")}</DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
          <FormControlLabel
            control={
              <Switch
                checked={approveNotRequired}
                onChange={(e) => setApproveNotRequired(e.target.checked)}
              />
            }
            label={t("arb.noImplementationNeeded")}
          />
          {approveNotRequired ? (
            <TextField
              label={t("arb.noImplementationReason")}
              helperText={t("arb.noImplementationReasonHint")}
              value={approveRationale}
              onChange={(e) => setApproveRationale(e.target.value)}
              multiline
              minRows={2}
              fullWidth
            />
          ) : (
            <>
              <Typography variant="body2" color="text.secondary">
                {t("arb.approveDeadlineHelp")}
              </Typography>
              <TextField
                type="date"
                label={t("arb.implementationDeadline")}
                value={approveDue}
                onChange={(e) => setApproveDue(e.target.value)}
                fullWidth
              />
              <Typography variant="caption" color="text.secondary">
                {t("arb.approveObligation")}
              </Typography>
            </>
          )}
          {approveError && <Alert severity="error">{approveError}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setApproveOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button
            variant="contained"
            color="success"
            disabled={approveNotRequired && approveRationale.trim().length < NO_IMPLEMENTATION_REASON_MIN}
            onClick={() => void approve()}
          >
            {t("arb.approve")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Create dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{t("arb.newReview")}</DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
          <TextField
            autoFocus
            label={t("arb.reviewTitle")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            fullWidth
          />
          <Autocomplete
            options={options}
            value={card}
            getOptionLabel={(o) => o.name}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            onChange={(_, v) => setCard(v)}
            onOpen={() => searchCards("")}
            onInputChange={(_, v) => searchCards(v)}
            filterOptions={(x) => x}
            renderInput={(p) => <TextField {...p} label={t("arb.subjectCard")} />}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button variant="contained" onClick={create}>
            {t("common:actions.create")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={editOpen} onClose={() => setEditOpen(false)} fullWidth maxWidth="sm" disableRestoreFocus>
        <DialogTitle>{t("arb.editReview")}</DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
          <TextField
            autoFocus
            label={t("arb.reviewTitle")}
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            fullWidth
          />
          <TextField
            label={t("arb.summary")}
            value={editSummary}
            onChange={(e) => setEditSummary(e.target.value)}
            fullWidth
            multiline
            minRows={2}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button variant="contained" onClick={saveEdit}>
            {t("common:actions.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
