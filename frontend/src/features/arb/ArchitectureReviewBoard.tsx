/** The Architecture Review Board: its reviews, their decisions and what follows from them. */
import { useCallback, useState } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import { useCardTypeGroups } from "@/hooks/useCardTypeGroups";
import MaterialSymbol from "@/components/MaterialSymbol";
import { hasPermission } from "@/components/RequirePermission";
import DecisionImplementationPanel from "@/features/decision-implementation/DecisionImplementationPanel";
import ImplementationQueue from "@/features/decision-implementation/ImplementationQueue";
import ActionDialog, { type Action } from "@/features/govorg-reports/ActionDialog";
import type { StoredAssessment } from "@/features/govorg-reports/types";
import LinkedRisksList from "@/features/grc/risk/LinkedRisksList";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useErrorText } from "@/hooks/useErrorText";
import { FORK_PALETTE } from "@/theme/tokens";
import BoardDecisionDialog from "./BoardDecisionDialog";
import { ConditionsSection, DecisionSection, HistorySection, ProjectSection } from "./ReviewRecord";
import { REVIEW_COLOR, type Review, type ReviewDetail, type SupersedeKind } from "./types";

/** An assessment that an open review may still take. */
const OPEN_ASSESSMENT = ["draft", "submitted", "reviewed"];

function StatusChips({ review }: { review: Review }) {
  const { t } = useTranslation("reports");
  return (
    <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
      <Chip size="small" label={t(`arb.status.${review.status}`)} color={REVIEW_COLOR[review.status]} />
      {review.voided_at ? (
        <Chip size="small" variant="outlined" label={t("arb.voided")} />
      ) : (
        review.replaced_on && (
          <Chip
            size="small"
            variant="outlined"
            label={t(review.replaced_kind === "correction" ? "arb.corrected" : "arb.replaced")}
          />
        )
      )}
    </Box>
  );
}

export default function ArchitectureReviewBoard() {
  const { t } = useTranslation(["reports", "common"]);
  const { user } = useAuthContext();
  const errorText = useErrorText();
  const [params, setParams] = useSearchParams();
  const openId = params.get("review");
  const [version, setVersion] = useState(0);
  const list = useApiQuery<Review[]>("/arb", { refetchKey: version });
  const one = useApiQuery<ReviewDetail>(openId ? `/arb/${encodeURIComponent(openId)}` : null, { refetchKey: version });
  // The answer before belongs to another review until the new one arrives.
  const detail = one.data?.id === openId ? one.data : null;
  const may = detail?.actions;

  const [dialogOpen, setDialogOpen] = useState(false);
  const typeGroups = useCardTypeGroups();
  const [title, setTitle] = useState("");
  const [card, setCard] = useState<CardOption | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<"decide" | "record" | null>(null);
  const [action, setAction] = useState<Action | null>(null);

  const linkable = detail?.governance.is_project && may?.link_assessment && hasPermission(user?.permissions, "assessments.view");
  const assessments = useApiQuery<StoredAssessment[]>(
    linkable && detail?.subject
      ? `/architecture-assessments?kind=project_alignment&subject_card_id=${encodeURIComponent(detail.subject.id)}`
      : null,
    { refetchKey: version },
  );

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const open = useCallback(
    (id: string | null) => setParams(id ? { review: id } : {}, { replace: id === null }),
    [setParams],
  );
  const canManage = hasPermission(user?.permissions, "arb.manage");

  const create = async () => {
    if (!title.trim()) return;
    setFailure(null);
    try {
      const made = await api.post<Review>("/arb", { title, subject_card_id: card?.id ?? null });
      setDialogOpen(false);
      setTitle("");
      setCard(null);
      reload();
      open(made.id);
    } catch (err) {
      setFailure(errorText(err));
    }
  };

  const post = (path: string, body: object) => api.post(`/arb/${detail?.id}/${path}`, body);
  const reason = { key: "reason", label: t("arb.reason"), kind: "long" as const, required: true };

  const edit = (r: ReviewDetail): Action => ({
    title: t("arb.editReview"),
    fields: [
      { key: "title", label: t("arb.reviewTitle"), kind: "text", required: true, initial: r.title },
      { key: "summary", label: t("arb.summary"), kind: "long", initial: r.summary ?? "" },
    ],
    run: (v) => api.patch(`/arb/${r.id}`, v),
  });
  const remove = (r: ReviewDetail): Action => ({
    title: t("arb.confirmDelete", { name: r.title }),
    confirm: t("common:actions.delete"),
    fields: [],
    run: async () => {
      await api.delete(`/arb/${r.id}`);
      open(null);
    },
  });
  const defer = (r: ReviewDetail): Action => ({
    title: t("arb.defer"),
    confirm: t("arb.defer"),
    fields: [
      reason,
      {
        key: "delay_attribution",
        label: t("arb.delayDueTo"),
        kind: "choice",
        options: (["governance", "requester", "external"] as const).map((value) => ({ value, label: t(`arb.delay.${value}`) })),
      },
      ...(r.governance.assessment
        ? [
            {
              key: "return_assessment",
              label: t("arb.returnAssessment"),
              kind: "choice" as const,
              initial: "no",
              options: [
                { value: "no", label: t("common:labels.no") },
                { value: "yes", label: t("common:labels.yes") },
              ],
            },
          ]
        : []),
    ],
    run: (v) =>
      post("defer", {
        reason: v.reason,
        delay_attribution: v.delay_attribution,
        return_assessment: v.return_assessment === "yes",
      }),
  });
  const giveBack: Action = {
    title: t("arb.returnRecord"),
    help: t("arb.returnRecordHelp"),
    confirm: t("arb.returnRecord"),
    fields: [reason],
    run: (v) => post("confirm", { decision: "return", reason: v.reason }),
  };
  const confirm: Action = {
    title: t("arb.confirmRecord"),
    help: t("arb.confirmRecordHelp"),
    confirm: t("arb.confirmRecord"),
    fields: [],
    run: () => post("confirm", { decision: "confirm" }),
  };
  const voiding: Action = {
    title: t("arb.void"),
    help: t("arb.voidHelp"),
    confirm: t("arb.void"),
    fields: [reason],
    run: (v) => post("void", v),
  };
  const supersede = (r: ReviewDetail, supersede_kind: SupersedeKind): Action => ({
    title: t(`arb.start.${supersede_kind}`),
    help: t(`arb.startHelp.${supersede_kind}`),
    confirm: t("common:actions.create"),
    fields: [{ key: "title", label: t("arb.reviewTitle"), kind: "text", required: true, initial: r.title }],
    run: async (v) => {
      const made = await api.post<Review>("/arb", { title: v.title, supersedes_id: r.id, supersede_kind });
      open(made.id);
    },
  });
  const linking = (r: ReviewDetail): Action => ({
    title: t("arb.linkAssessment"),
    help: t("arb.linkAssessmentHelp"),
    fields: [
      {
        key: "assessment_id",
        label: t("govorg.kind.project_alignment"),
        kind: "choice",
        initial: r.governance.assessment?.id ?? "",
        options: [
          { value: "", label: t("arb.noAssessment") },
          ...(assessments.data ?? [])
            .filter((a) => OPEN_ASSESSMENT.includes(a.status) && (!a.review_id || a.review_id === r.id))
            .map((a) => ({ value: a.id, label: `${a.title} · ${t(`govorg.assessmentStatus.${a.status}`)}` })),
        ],
      },
    ],
    run: (v) => api.put(`/arb/${r.id}/assessment`, v),
  });

  if (list.loading && !list.data) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }
  const reviews = list.data ?? [];

  return (
    <Box sx={{ maxWidth: 1200, mx: "auto", p: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 3 }}>
        <MaterialSymbol icon="gavel" size={26} color={FORK_PALETTE.royalBlue} />
        <Typography variant="h5" sx={{ fontWeight: 700, flex: 1 }}>
          {t("arb.title")}
        </Typography>
        {canManage && (
          <Button
            variant="contained"
            startIcon={<MaterialSymbol icon="add" size={18} />}
            onClick={() => setDialogOpen(true)}
          >
            {t("arb.newReview")}
          </Button>
        )}
      </Box>

      <ImplementationQueue refetchKey={version} />
      {list.error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(list.error)}
        </Alert>
      )}
      {openId && one.error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => open(null)}>
          {errorText(one.error)}
        </Alert>
      )}

      {reviews.length === 0 ? (
        !list.error && (
          <Box sx={{ textAlign: "center", py: 8, color: "text.secondary" }}>
            <MaterialSymbol icon="gavel" size={48} />
            <Typography sx={{ mt: 2 }}>{t("arb.emptyState")}</Typography>
          </Box>
        )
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
                <bdi>{r.title}</bdi>
              </Typography>
              {r.subject && (
                <Typography variant="caption" color="text.secondary">
                  <bdi>{r.subject.name}</bdi>
                </Typography>
              )}
            </Box>
            <StatusChips review={r} />
            <MaterialSymbol icon="chevron_right" mirrorInRtl size={20} />
          </Paper>
        ))
      )}

      {/* Detail dialog with governance context */}
      <Dialog open={!!detail} onClose={() => open(null)} fullWidth maxWidth="md">
        {detail && may && (
          <>
            <DialogTitle>
              <bdi>{detail.title}</bdi>
              {detail.subject && (
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  <bdi>{detail.subject.name}</bdi>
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
                    color={detail.context.impact.critical_count > 0 ? "error" : "default"}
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
                        {rk.reference} — <bdi>{rk.title}</bdi>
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
                      <bdi>{a.title}</bdi> <Chip size="small" label={a.status} sx={{ ml: 1 }} />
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
                      <bdi>{e.standard}</bdi> <Chip size="small" label={e.status} sx={{ ml: 1 }} />
                    </Typography>
                  ))}
                </>
              )}

              <ProjectSection review={detail} />
              <DecisionSection review={detail} onOpen={open} />
              <ConditionsSection review={detail} onAction={setAction} />

              <Divider sx={{ my: 1.5 }} />
              <DecisionImplementationPanel
                key={`${detail.id}:${detail.status}`}
                kind="arb"
                decisionId={detail.id}
                linkedCardIds={detail.subject ? [detail.subject.id] : []}
              />

              <Divider sx={{ my: 1.5 }} />
              <LinkedRisksList kind="arb" recordId={detail.id} />
              <HistorySection review={detail} />
            </DialogContent>
            <DialogActions sx={{ justifyContent: "space-between", px: 3, flexWrap: "wrap", gap: 1 }}>
              <StatusChips review={detail} />
              <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                {may.decide && (
                  <Button variant="contained" onClick={() => setDeciding("decide")}>
                    {t("arb.decide")}
                  </Button>
                )}
                {may.record && <Button onClick={() => setDeciding("record")}>{t("arb.record")}</Button>}
                {may.confirm && (
                  <>
                    <Button variant="contained" onClick={() => setAction(confirm)}>
                      {t("arb.confirmRecord")}
                    </Button>
                    <Button onClick={() => setAction(giveBack)}>{t("arb.returnRecord")}</Button>
                  </>
                )}
                {may.defer && <Button onClick={() => setAction(defer(detail))}>{t("arb.defer")}</Button>}
                {linkable && <Button onClick={() => setAction(linking(detail))}>{t("arb.linkAssessment")}</Button>}
                {may.replace && (
                  <>
                    <Button onClick={() => setAction(supersede(detail, "replacement"))}>{t("arb.start.replacement")}</Button>
                    <Button onClick={() => setAction(supersede(detail, "correction"))}>{t("arb.start.correction")}</Button>
                  </>
                )}
                {may.void && (
                  <Button color="error" onClick={() => setAction(voiding)}>
                    {t("arb.void")}
                  </Button>
                )}
                {may.edit && (
                  <Tooltip title={t("common:actions.edit")}>
                    <IconButton aria-label={t("common:actions.edit")} onClick={() => setAction(edit(detail))}>
                      <MaterialSymbol icon="edit" size={20} />
                    </IconButton>
                  </Tooltip>
                )}
                {may.delete && (
                  <Tooltip title={t("common:actions.delete")}>
                    <IconButton
                      color="error"
                      aria-label={t("common:actions.delete")}
                      onClick={() => setAction(remove(detail))}
                    >
                      <MaterialSymbol icon="delete" size={20} />
                    </IconButton>
                  </Tooltip>
                )}
                <IconButton aria-label={t("common:actions.close")} onClick={() => open(null)}>
                  <MaterialSymbol icon="close" size={20} />
                </IconButton>
              </Box>
            </DialogActions>
          </>
        )}
      </Dialog>

      {detail && deciding && (
        <BoardDecisionDialog review={detail} mode={deciding} onClose={() => setDeciding(null)} onDone={reload} />
      )}
      {action && <ActionDialog disableRestoreFocus action={action} onClose={() => setAction(null)} onDone={reload} />}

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
            sx={{ mt: 1 }}
          />
          <CardPicker label={t("arb.subjectCard")} value={card} onChange={setCard} typeGroups={typeGroups} />
          {failure && <Alert severity="error">{failure}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button variant="contained" onClick={() => void create()} disabled={!title.trim()}>
            {t("common:actions.create")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
