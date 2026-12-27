/** The assessment of one card, or of two: its criteria and its governed steps. */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { DateField } from "@/components/DateField";
import { hasPermission } from "@/components/RequirePermission";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { todayIsoDate } from "@/lib/dates";
import ActionDialog, { type Action } from "./ActionDialog";
import { StatusChip, useErrorText } from "./parts";
import type { AssessmentRights, AssessmentSubject, BoardState, CardRef, Recommendation, Result, StoredAssessment, StoredItem } from "./types";

/** An exception is approved on the technology standards page and chosen here. */
const RESULTS: Result[] = ["not_assessed", "compliant", "non_compliant", "not_applicable"];
export const ALIGNMENT_TONE: Record<Result, "success" | "error" | "warning" | "default"> = {
  compliant: "success",
  non_compliant: "error",
  approved_exception: "warning",
  not_assessed: "default",
  not_applicable: "default",
};
/** A rejected project assessment is kept; the work goes on in a new version. */
const editable = (kind: AssessmentSubject["kind"], status: string) =>
  status === "draft" || (status === "rejected" && kind !== "project_alignment");
const UNDECIDED = ["draft", "submitted", "reviewed"];
/** Results that need a basis; the server refuses them without one. */
const NEEDS_EVIDENCE: Result[] = ["compliant", "non_compliant", "not_applicable"];

const RECOMMENDATIONS: Recommendation[] = ["reuse", "integrate", "consolidate", "retain"];
/** How the results of a kind read; the stored values are the same for all. */
const WORDING: Partial<Record<AssessmentSubject["kind"], string>> = {
  project_alignment: "govorg.alignment",
  application_overlap: "govorg.yesNo",
};

interface Answer {
  result: Result;
  evidence: string;
  exception_id: string | null;
}
interface Waiver {
  id: string;
  card: CardRef | null;
  initiative: CardRef | null;
  product: CardRef | null;
  status: string;
  expiry_date: string | null;
}
interface Draft {
  title: string;
  scope: string;
  as_of: string;
  recommendation: Recommendation | null;
  answers: Record<string, Answer>;
}

function startFrom(stored: StoredAssessment | null, criteria: string[], title: string): Draft {
  const of = (criterion: string): StoredItem | undefined => stored?.items?.find((i) => i.criterion === criterion);
  return {
    title: stored?.title ?? title,
    scope: stored?.scope ?? "",
    as_of: stored?.as_of ?? todayIsoDate(),
    recommendation: stored?.recommendation ?? null,
    answers: Object.fromEntries(
      criteria.map((c) => [c, { result: of(c)?.result ?? "not_assessed", evidence: of(c)?.evidence ?? "", exception_id: of(c)?.exception_id ?? null }]),
    ),
  };
}

export default function AlignmentAssessment({
  subject,
  rights,
  nested = false,
  stored,
  board,
  onChanged,
}: {
  subject: AssessmentSubject;
  rights: AssessmentRights;
  /** Shown inside a dialog. */
  nested?: boolean;
  stored: StoredAssessment | null;
  /** The board of a project assessment; its decision is the only one. */
  board?: BoardState;
  /** The assessment as it now is. */
  onChanged: (id: string) => void;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const { formatDate } = useDateFormat();
  const errorText = useErrorText();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [asNew, setAsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const { card, related, criteria } = subject;
  const pair = related !== undefined;
  const navigate = useNavigate();
  const { user } = useAuthContext();
  const waivers = useApiQuery<Waiver[]>(
    draft && subject.kind === "project_alignment" && hasPermission(user?.permissions, "tech_standards.view")
      ? "/tech-standards/exceptions"
      : null,
  );
  // An approved exception that is valid on the assessment date and not another project's.
  const usable = (waivers.data ?? []).filter(
    (w) =>
      w.status === "approved" &&
      w.card !== null &&
      (w.initiative === null || w.initiative.id === card.id) &&
      !!w.expiry_date &&
      !!draft &&
      w.expiry_date >= draft.as_of,
  );
  const heading = t(`govorg.kind.${subject.kind}`);
  const resultText = (r: Result) => t(`${WORDING[subject.kind] ?? "govorg.met"}.${r}`);
  const subjectName = related ? `${card.name} / ${related.name}` : card.name;
  // Another subject or another version: what was being typed belongs to the old one.
  useEffect(() => setDraft(null), [card.id, related?.id, stored?.id, stored?.status]);

  const edit = (from: StoredAssessment | null) => {
    setFailure(null);
    setAsNew(from === null);
    setDraft(startFrom(from, criteria, t("govorg.align.titleOf", { kind: heading, name: subjectName })));
  };

  const exceptionOf = (criterion: string, answer: Answer): { exception_id?: string; card_id?: string } => {
    if (answer.result !== "approved_exception" || !answer.exception_id) return {};
    if (!asNew && stored?.items?.find((i) => i.criterion === criterion)?.exception_id === answer.exception_id) return {};
    const found = usable.find((w) => w.id === answer.exception_id);
    return found?.card ? { exception_id: found.id, card_id: found.card.id } : {};
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setFailure(null);
    const head = { title: draft.title, scope: draft.scope, as_of: draft.as_of, ...(pair ? { recommendation: draft.recommendation } : {}) };
    const items = criteria.map((criterion, sort_order) => ({
      criterion,
      sort_order,
      result: draft.answers[criterion].result,
      evidence: draft.answers[criterion].evidence.trim() || null,
      // The exception and the card it was approved for.
      ...exceptionOf(criterion, draft.answers[criterion]),
    }));
    try {
      let id = stored?.id;
      if (asNew || !id) {
        const made = await api.post<StoredAssessment>("/architecture-assessments", {
          kind: subject.kind,
          subject_card_id: card.id,
          ...(related ? { related_card_id: related.id } : {}),
          ...head,
          items,
        });
        id = made.id;
      } else {
        await api.patch(`/architecture-assessments/${id}`, head);
        for (const item of items) {
          const before = stored?.items?.find((i) => i.criterion === item.criterion);
          if (!before) await api.post(`/architecture-assessments/${id}/items`, item);
          else if (before.result !== item.result || (before.evidence ?? null) !== item.evidence || item.exception_id)
            await api.patch(`/architecture-assessments/${id}/items/${before.id}`, {
              result: item.result,
              evidence: item.evidence,
              // An exception belongs to the result it was given for.
              ...(item.exception_id
                ? { exception_id: item.exception_id, card_id: item.card_id }
                : before.result !== item.result
                  ? { exception_id: null }
                  : {}),
            });
        }
      }
      setDraft(null);
      onChanged(id);
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const step = (name: string, options?: [string, string][]): Action => ({
    title: t(`govorg.align.${name}`),
    help: t(`govorg.align.${name}Help`),
    confirm: t(`govorg.align.${name}`),
    fields: options
      ? [
          {
            key: "decision",
            label: t("govorg.decision"),
            kind: "choice",
            required: true,
            options: options.map(([value, label]) => ({ value, label })),
          },
          { key: "note", label: t("govorg.note"), kind: "long", help: t("govorg.noteHelp") },
        ]
      : [],
    run: (v) => api.post(`/architecture-assessments/${stored?.id}/${name}`, v),
  });

  // The board decides a project assessment in its review, in one step for both.
  const byBoard = subject.kind === "project_alignment" && (board?.active === true || !!stored?.review_id);
  const rejectedProject = subject.kind === "project_alignment" && stored?.status === "rejected";
  const attempt = async (call: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try {
      await call();
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const toBoard = () =>
    attempt(async () => {
      if (!stored) return;
      const review = board?.open;
      if (review) await api.put(`/arb/${review.id}/assessment`, { assessment_id: stored.id });
      const made = review ?? (await api.post<{ id: string }>("/arb", { title: stored.title, subject_card_id: card.id, assessment_id: stored.id }));
      void navigate(`/arb?review=${encodeURIComponent(made.id)}`);
    });
  const again = () =>
    attempt(async () => {
      if (stored) onChanged((await api.post<StoredAssessment>(`/architecture-assessments/${stored.id}/new-version`, {})).id);
    });

  if (draft) {
    const lacks = (c: string) =>
      (NEEDS_EVIDENCE.includes(draft.answers[c].result) && !draft.answers[c].evidence.trim()) ||
      (draft.answers[c].result === "approved_exception" && usable.length > 0 && !draft.answers[c].exception_id);
    const set = (change: Partial<Draft>) => setDraft({ ...draft, ...change });
    const answer = (criterion: string, change: Partial<Answer>) =>
      set({ answers: { ...draft.answers, [criterion]: { ...draft.answers[criterion], ...change } } });
    return (
      <Paper variant="outlined" sx={{ p: 2, mb: nested ? 0 : 3 }}>
        <Stack spacing={2}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{heading}</Typography>
          {failure && <Alert severity="error">{failure}</Alert>}
          <TextField required label={t("govorg.align.name")} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
          <TextField required multiline minRows={2} label={t("govorg.assess.scope")} value={draft.scope} onChange={(e) => set({ scope: e.target.value })} />
          <DateField required label={t("govorg.assess.date")} value={draft.as_of} onChange={(as_of) => set({ as_of })} sx={{ maxWidth: 240 }} />
          {criteria.map((c) => (
            <Box key={c} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "2fr 1fr 2fr" }, gap: 2, alignItems: "start" }}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{t(`govorg.criterion.${c}`)}</Typography>
                <Typography variant="caption" color="text.secondary">{t(`govorg.criterionHelp.${c}`)}</Typography>
              </Box>
              <TextField select size="small" label={t("govorg.result")} value={draft.answers[c].result} onChange={(e) => answer(c, { result: e.target.value as Result })}>
                {(draft.answers[c].result === "approved_exception" || usable.length > 0
                  ? [...RESULTS, "approved_exception" as const]
                  : RESULTS
                ).map((r) => (
                  <MenuItem key={r} value={r}>
                    {resultText(r)}
                  </MenuItem>
                ))}
              </TextField>
              {draft.answers[c].result === "approved_exception" && usable.length > 0 && (
                <TextField
                  select
                  required
                  size="small"
                  label={t("govorg.align.exception")}
                  value={usable.some((w) => w.id === draft.answers[c].exception_id) ? draft.answers[c].exception_id : ""}
                  onChange={(e) => answer(c, { exception_id: e.target.value })}
                  sx={{ gridColumn: { md: "2 / 4" } }}
                >
                  {usable.map((w) => (
                    <MenuItem key={w.id} value={w.id}>
                      {[w.card?.name, w.product?.name, w.expiry_date && formatDate(w.expiry_date)].filter(Boolean).join(" · ")}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              <TextField size="small" multiline required={NEEDS_EVIDENCE.includes(draft.answers[c].result)} error={lacks(c)} label={t("govorg.evidence")} value={draft.answers[c].evidence} onChange={(e) => answer(c, { evidence: e.target.value })} />
            </Box>
          ))}
          {pair && (
            <TextField
              select
              label={t("govorg.recommendation")}
              helperText={t("govorg.recommendationHelp")}
              value={draft.recommendation ?? ""}
              onChange={(e) => set({ recommendation: (e.target.value || null) as Recommendation | null })}
              sx={{ maxWidth: 360 }}
            >
              <MenuItem value="">—</MenuItem>
              {RECOMMENDATIONS.map((r) => (
                <MenuItem key={r} value={r}>{t(`govorg.recommendationOf.${r}`)}</MenuItem>
              ))}
            </TextField>
          )}
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button variant="contained" onClick={save} disabled={busy || !draft.title.trim() || !draft.scope.trim() || !draft.as_of || criteria.some(lacks)}>
              {t("common:actions.save")}
            </Button>
            <Button onClick={() => setDraft(null)}>{t("common:actions.cancel")}</Button>
          </Box>
        </Stack>
      </Paper>
    );
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: nested ? 0 : 3 }}>
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center", mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 600, flex: 1 }}>{heading}</Typography>
        {stored && rights.can_manage && editable(subject.kind, stored.status) && (
          <>
            <Button size="small" onClick={() => edit(stored)}>{t("common:actions.edit")}</Button>
            <Button size="small" onClick={() => setAction(step("submit"))}>{t("govorg.align.submit")}</Button>
          </>
        )}
        {stored?.status === "submitted" && rights.can_review && (
          <Button size="small" onClick={() => setAction(step("review", [["accept", t("govorg.accept")], ["return", t("govorg.return")]]))}>
            {t("govorg.align.review")}
          </Button>
        )}
        {stored?.status === "reviewed" && rights.can_approve && !byBoard && (
          <Button
            size="small"
            onClick={() =>
              setAction(
                step("decide", [
                  ["approved", t("govorg.assessmentStatus.approved")],
                  ["conditional", t("govorg.assessmentStatus.conditional")],
                  ["rejected", t("govorg.assessmentStatus.rejected")],
                ]),
              )
            }
          >
            {t("govorg.align.decide")}
          </Button>
        )}
        {byBoard && board?.can_raise && !stored?.review_id && stored && UNDECIDED.includes(stored.status) && (
          <Button size="small" onClick={() => void toBoard()} disabled={busy}>
            {t(board.open ? "govorg.align.linkReview" : "govorg.align.raiseReview")}
          </Button>
        )}
        {rejectedProject && rights.can_manage && (
          <Button size="small" variant="contained" onClick={() => void again()} disabled={busy}>
            {t("govorg.align.newVersion")}
          </Button>
        )}
        {rights.can_manage && !rejectedProject && (!stored || !UNDECIDED.includes(stored.status)) && (
          <Button size="small" variant="contained" onClick={() => edit(null)}>{t("govorg.align.start")}</Button>
        )}
      </Box>
      {failure && <Alert severity="error" sx={{ mb: 1 }}>{failure}</Alert>}
      {board && (byBoard || board.decision) && (
        <Alert severity="info" variant="outlined" sx={{ mb: 1 }} data-testid="board-of-assessment">
          {byBoard && <div>{t("govorg.align.byBoard")}</div>}
          {board.withheld && <div>{t("govorg.align.boardWithheld")}</div>}
          {[board.open, board.decision].map(
            (r) =>
              r && (
                <div key={r.id}>
                  <Link component={RouterLink} to={`/arb?review=${encodeURIComponent(r.id)}`}>
                    {r.title}
                  </Link>{" "}
                  · {t(`arb.status.${r.status}`)}
                  {r.decision_date && ` · ${formatDate(r.decision_date)}`}
                  {r.reason && ` · ${r.reason}`}
                </div>
              ),
          )}
        </Alert>
      )}
      {!stored ? (
        <Typography variant="body2" color="text.secondary">{t("govorg.align.noneYet")}</Typography>
      ) : (
        <Stack spacing={1}>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
            <Typography variant="body2" dir="auto">{stored.title}</Typography>
            <StatusChip label={t(`govorg.assessmentStatus.${stored.status}`)} />
            <Typography variant="caption" color="text.secondary">{formatDate(stored.as_of)}</Typography>
          </Box>
          <Typography variant="body2" color="text.secondary" dir="auto">{stored.scope}</Typography>
          {stored.recommendation && (
            <Typography variant="body2">{t("govorg.recommendation")}: {t(`govorg.recommendationOf.${stored.recommendation}`)}</Typography>
          )}
          {stored.items?.map((i) => (
            <Box key={i.id} sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
              <Typography variant="body2" sx={{ minWidth: 220 }}>{t(`govorg.criterion.${i.criterion}`, i.criterion)}</Typography>
              <StatusChip label={resultText(i.result)} tone={ALIGNMENT_TONE[i.result]} />
              <Typography variant="body2" color="text.secondary" dir="auto">{i.evidence}</Typography>
            </Box>
          ))}
          {stored.review_note && <Typography variant="body2" dir="auto">{t("govorg.reviewNote")}: {stored.review_note}</Typography>}
          {stored.decided_by && (
            <Typography variant="body2" dir="auto">
              {t("govorg.decidedBy")}: {stored.decided_by.display_name}
              {stored.decided_at && ` · ${formatDate(stored.decided_at)}`}
              {stored.decision_note && ` · ${stored.decision_note}`}
            </Typography>
          )}
        </Stack>
      )}
      {action && stored && <ActionDialog disableRestoreFocus={nested} action={action} onClose={() => setAction(null)} onDone={() => onChanged(stored.id)} />}
    </Paper>
  );
}
