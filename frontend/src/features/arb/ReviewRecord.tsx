/** What is recorded about a review: its project, its decision, its conditions and its history. */
import { Children, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import LinkifiedText from "@/components/LinkifiedText";
import DecisionImplementationPanel from "@/features/decision-implementation/DecisionImplementationPanel";
import type { Action } from "@/features/govorg-reports/ActionDialog";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import type { BoardCondition, ConditionState, RelatedReview, ReviewDetail } from "./types";

const CONDITION_COLOR: Record<ConditionState, "default" | "info" | "success" | "warning"> = {
  proposed: "default",
  open: "info",
  awaiting_verification: "warning",
  closed: "success",
  waived: "default",
  replaced: "default",
};

function Heading({ children }: { children: ReactNode }) {
  return (
    <>
      <Divider sx={{ my: 1.5 }} />
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
        {children}
      </Typography>
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  // `toArray` drops null, undefined and booleans: a condition that did not hold.
  if (Children.toArray(children).every((child) => child === "")) return null;
  return (
    <Typography variant="body2" component="div" dir="auto" sx={{ py: 0.25 }}>
      <strong>{label}:</strong> {children}
    </Typography>
  );
}

/** The project of a review, as the reports read it, and what an approval still needs. */
export function ProjectSection({ review }: { review: ReviewDetail }) {
  const { t } = useTranslation("reports");
  const { governance: g, subject } = review;
  if (!g.is_project || !subject) return null;
  const { assessment } = g;
  return (
    <Box data-testid="review-project">
      <Heading>{t("arb.project")}</Heading>
      {g.missing.length > 0 && (
        <Alert severity="warning" sx={{ mb: 1 }}>
          {t("arb.beforeApproval")}
          {g.missing.map((code) => (
            <div key={code}>{t(`govorg.error.${code}`)}</div>
          ))}
        </Alert>
      )}
      <Fact label={t("arb.reviewNeed")}>{t(`arb.need.${g.review_need}`)}</Fact>
      <Fact label={t("govorg.gate.gate")}>{t(`govorg.gate.state.${g.gate}`)}</Fact>
      <Fact label={t("govorg.gate.approvalNow")}>{t(`govorg.gate.approval.${g.approval}`)}</Fact>
      <Fact label={t("govorg.kind.project_alignment")}>
        {assessment ? (
          <Link component={RouterLink} to={`/reports/project-alignment?project=${encodeURIComponent(subject.id)}`}>
            <bdi>{assessment.title}</bdi> · {t(`govorg.assessmentStatus.${assessment.status}`)}
          </Link>
        ) : (
          t(g.assessment_withheld ? "arb.assessmentWithheld" : "arb.noAssessment")
        )}
      </Fact>
      {g.warnings.length > 0 && (
        <Alert severity="info" sx={{ mt: 1 }}>
          {g.warnings.map((code) => (
            <div key={code}>{t(`govorg.warning.${code}`)}</div>
          ))}
        </Alert>
      )}
    </Box>
  );
}

export function DecisionSection({ review, onOpen }: { review: ReviewDetail; onOpen: (id: string) => void }) {
  const { t } = useTranslation("reports");
  const { formatDate, formatDateTime } = useDateFormat();
  const { proposed } = review;
  const related = (r: RelatedReview) => (
    <Box key={r.id} component="span" sx={{ display: "block" }}>
      <Link component="button" type="button" variant="body2" onClick={() => onOpen(r.id)}>
        <bdi>{r.title}</bdi>
      </Link>{" "}
      · {t(`arb.status.${r.status}`)}
      {r.kind && ` · ${t(`arb.kind.${r.kind}`)}`}
      {r.decision_date && ` · ${formatDate(r.decision_date)}`}
    </Box>
  );
  const byAt = (person: { display_name: string | null } | null, at: string | null) =>
    person ? `${person.display_name ?? "—"}${at ? ` · ${formatDateTime(at)}` : ""}` : null;
  const makers = review.decision_makers.map((m) => m.name).filter(Boolean).join(", ");
  const decided = review.decision_date !== null;
  return (
    <Box data-testid="review-decision">
      <Heading>{t("arb.decision")}</Heading>
      {review.voided_at && (
        <Alert severity="warning" sx={{ mb: 1 }}>
          {t("arb.voidedInfo", { name: review.voided_by?.display_name ?? "—", date: formatDateTime(review.voided_at) })}
          {review.void_reason && <LinkifiedText text={` ${review.void_reason}`} />}
        </Alert>
      )}
      {review.replaced_on && (
        <Alert severity="info" sx={{ mb: 1 }}>
          {t(`arb.replacedInfo.${review.replaced_kind ?? "replacement"}`, { date: formatDate(review.replaced_on) })}
        </Alert>
      )}
      {proposed && review.status === "recorded" && (
        <Alert severity="info" sx={{ mb: 1 }}>
          {t("arb.awaitingConfirmation")}
          <div>
            {t(`arb.status.${proposed.outcome}`)}
            {review.proposed_date && ` · ${formatDate(review.proposed_date)}`}
          </div>
          {proposed.reason && <LinkifiedText text={proposed.reason} />}
          {proposed.earlier_approval && <div>{t(`arb.earlier.${proposed.earlier_approval}`)}</div>}
        </Alert>
      )}
      <Fact label={t("arb.raisedBy")}>{review.raised_by?.display_name}</Fact>
      {decided && (
        <Fact label={t("arb.decisionDate")}>
          {formatDate(review.decision_date ?? "")}
          {review.decision_date_is_entry && ` (${t("arb.dateOfEntry")})`}
        </Fact>
      )}
      <Fact label={t("arb.reason")}>{review.decision_notes && <LinkifiedText text={review.decision_notes} />}</Fact>
      <Fact label={t("arb.decisionMakers")}>{makers || (decided ? review.decided_by?.display_name : null)}</Fact>
      <Fact label={t("arb.recordedBy")}>{byAt(review.recorded_by, review.recorded_at)}</Fact>
      <Fact label={t("arb.confirmedBy")}>{byAt(review.confirmed_by, review.confirmed_at)}</Fact>
      <Fact label={t("arb.committee")}>{review.committee}</Fact>
      <Fact label={t("arb.meetingDate")}>{review.meeting_date && formatDate(review.meeting_date)}</Fact>
      <Fact label={t("arb.participants")}>{review.participants}</Fact>
      <Fact label={t("arb.minutesReference")}>{review.minutes_reference}</Fact>
      <Fact label={t("arb.evidence")}>
        {review.evidence.length > 0 &&
          review.evidence.map((e, i) => (
            <Chip
              key={i}
              size="small"
              variant="outlined"
              sx={{ marginInlineEnd: 0.5 }}
              label={"hidden" in e ? t("arb.evidenceHidden") : (e.text ?? e.name)}
            />
          ))}
      </Fact>
      <Fact label={t("arb.earlierDecision")}>{review.earlier && related(review.earlier)}</Fact>
      {decided && <Fact label={t("arb.earlierApproval")}>{review.earlier_approval && t(`arb.earlier.${review.earlier_approval}`)}</Fact>}
      <Fact label={t("arb.laterReviews")}>{review.later.length > 0 && review.later.map(related)}</Fact>
    </Box>
  );
}

function Condition({
  reviewId,
  condition: c,
  cardIds,
  onAction,
}: {
  reviewId: string;
  condition: BoardCondition;
  cardIds: string[];
  onAction: (action: Action) => void;
}) {
  const { t } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const [working, setWorking] = useState(false);
  const hasWork = c.state !== "proposed" && c.state !== "waived" && c.state !== "replaced";
  const waive: Action = {
    title: t("arb.waive"),
    help: t("arb.waiveHelp"),
    confirm: t("arb.waive"),
    fields: [{ key: "reason", label: t("arb.reason"), kind: "long", required: true }],
    run: (values) => api.post(`/arb/${reviewId}/conditions/${c.id}/waive`, values),
  };
  return (
    <Paper variant="outlined" sx={{ p: 1.5, mb: 1 }} data-testid="board-condition">
      <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start", flexWrap: "wrap" }}>
        <Typography variant="body2" component="div" dir="auto" sx={{ fontWeight: 600, flex: 1, minWidth: 200 }}>
          <LinkifiedText text={c.text} />
        </Typography>
        <Chip size="small" color={CONDITION_COLOR[c.state]} label={t(`arb.conditionState.${c.state}`)} />
        {c.overdue && <Chip size="small" color="error" label={t("arb.overdue")} />}
      </Box>
      <Fact label={t("arb.conditionEvidence")}>{c.evidence_required}</Fact>
      <Fact label={t("arb.conditionOwner")}>{c.owner?.display_name}</Fact>
      <Fact label={t("arb.conditionDue")}>
        {c.due_date && formatDate(c.due_date)}
        {c.original_due_date && c.original_due_date !== c.due_date && ` (${t("arb.originalDue", { date: formatDate(c.original_due_date) })})`}
      </Fact>
      <Fact label={t("arb.conditionCriterion")}>{c.criterion && t(`govorg.criterion.${c.criterion}`, c.criterion)}</Fact>
      {c.waived_at && (
        <Fact label={t("arb.waivedBy")}>
          {c.waived_by?.display_name ?? "—"} · {formatDate(c.waived_at)} · {c.waive_reason}
        </Fact>
      )}
      <Box sx={{ display: "flex", gap: 1, mt: 0.5 }}>
        {hasWork && (
          <Button size="small" onClick={() => setWorking((w) => !w)} aria-expanded={working}>
            {t(working ? "arb.hideWork" : "arb.showWork")}
          </Button>
        )}
        {c.can_waive && (
          <Button size="small" onClick={() => onAction(waive)}>
            {t("arb.waive")}
          </Button>
        )}
      </Box>
      {hasWork && working && (
        <Box sx={{ mt: 1 }}>
          <DecisionImplementationPanel kind="arb_cond" decisionId={c.id} linkedCardIds={cardIds} />
        </Box>
      )}
    </Paper>
  );
}

export function ConditionsSection({ review, onAction }: { review: ReviewDetail; onAction: (action: Action) => void }) {
  const { t } = useTranslation("reports");
  if (review.conditions.length === 0) return null;
  return (
    <Box data-testid="review-conditions">
      <Heading>
        {t("arb.conditions")} ({review.conditions.length})
      </Heading>
      {review.conditions.map((c) => (
        <Condition
          key={c.id}
          reviewId={review.id}
          condition={c}
          cardIds={review.subject ? [review.subject.id] : []}
          onAction={onAction}
        />
      ))}
    </Box>
  );
}

interface Transition {
  from_status: string | null;
  to_status: string;
  event_kind?: string | null;
  occurred_at: string;
  actor?: { display_name: string | null } | null;
  reason?: string | null;
}

export function HistorySection({ review }: { review: ReviewDetail }) {
  const { t } = useTranslation("reports");
  const { formatDateTime } = useDateFormat();
  const { data } = useApiQuery<{ transitions: Transition[] }>(`/arb/${encodeURIComponent(review.id)}/transitions`, {
    refetchKey: `${review.status}:${review.voided_at}:${review.replaced_on}`,
  });
  const rows = data?.transitions ?? [];
  if (rows.length === 0) return null;
  return (
    <Box data-testid="review-history">
      <Heading>{t("arb.history")}</Heading>
      {rows.map((h, i) => (
        <Typography key={i} variant="caption" color="text.secondary" component="div" dir="auto">
          {formatDateTime(h.occurred_at)} · {t(`arb.status.${h.to_status}`, h.to_status)}
          {h.actor?.display_name && ` · ${h.actor.display_name}`}
          {h.reason && ` · ${h.reason}`}
        </Typography>
      ))}
    </Box>
  );
}
