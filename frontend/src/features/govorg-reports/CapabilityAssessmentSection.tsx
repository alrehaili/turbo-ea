/**
 * The maturity assessments of a business capability: prepare, review, confirm,
 * approve the target, and open the gap. Each step is offered only to who may
 * take it; the server checks it again.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { todayIsoDate } from "@/lib/dates";
import ActionDialog, { type Action, type ActionField } from "./ActionDialog";
import GapDialog from "./GapDialog";
import { StatusChip, useErrorText } from "./parts";
import type { CapabilityAssessment, CapabilityAssessments, Coverage } from "./types";

const COVERAGE: Coverage[] = ["not_assessed", "met", "partially_met", "not_met", "not_applicable"];
const LEVELS = ["current_level", "target_level"];

export default function CapabilityAssessmentSection({ cardId }: { cardId: string }) {
  const { t } = useTranslation("reports");
  const { formatDate } = useDateFormat();
  const errorText = useErrorText();
  const { data, error, refetch } = useApiQuery<CapabilityAssessments>(`/cards/${cardId}/capability-assessments`);
  const [action, setAction] = useState<Action | null>(null);
  const [gap, setGap] = useState<string | null>(null);

  const level = (value: number | null) => value ?? t("govorg.notAssessed");
  const levels = [
    { value: "", label: t("govorg.notAssessed") },
    ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) })),
  ];
  const targetFields = (a: CapabilityAssessment | null): ActionField[] => [
    { key: "target_level", label: t("govorg.capability.target"), kind: "choice", options: levels, initial: String(a?.target_level ?? "") },
    { key: "target_criteria", label: t("govorg.assess.criteria"), kind: "long", initial: a?.target_criteria ?? "" },
    { key: "target_source", label: t("govorg.assess.targetSource"), kind: "text", initial: a?.target_source ?? "", help: t("govorg.assess.targetSourceHelp") },
  ];
  /** Levels as numbers. A field left empty is sent as empty, so it can be cleared. */
  const body = (v: Record<string, string | null>) =>
    Object.fromEntries(Object.entries(v).map(([k, x]) => [k, LEVELS.includes(k) && x ? Number(x) : x]));

  const form = (a: CapabilityAssessment | null): Action => ({
    title: t(a ? "govorg.assess.edit" : "govorg.assess.new"),
    help: t("govorg.assess.help"),
    fields: [
      { key: "assessed_on", label: t("govorg.assess.date"), kind: "date", required: true, initial: a?.assessed_on ?? todayIsoDate() },
      { key: "scope", label: t("govorg.assess.scope"), kind: "long", required: true, initial: a?.scope ?? "" },
      { key: "current_level", label: t("govorg.assess.level"), kind: "choice", options: levels, initial: String(a?.current_level ?? "") },
      {
        key: "current_coverage",
        label: t("govorg.assess.coverage"),
        kind: "choice",
        required: true,
        options: COVERAGE.map((c) => ({ value: c, label: t(`govorg.coverage.${c}`) })),
        initial: a?.current_coverage ?? "not_assessed",
      },
      { key: "evidence", label: t("govorg.evidence"), kind: "long", initial: a?.evidence ?? "" },
      // An approved target is fixed for this assessment.
      ...(a?.target_approved_at ? [] : targetFields(a)),
    ],
    run: (v) => {
      const values = body(v);
      if (!a) return api.post(`/cards/${cardId}/capability-assessments`, values);
      // Only what changed: sending the target again would name this user as its proposer.
      const before = a as unknown as Record<string, unknown>;
      const changed = Object.entries(values).filter(([key, value]) => (before[key] ?? null) !== value);
      return api.patch(`/capability-assessments/${a.id}`, Object.fromEntries(changed));
    },
  });
  const plain = (key: string, path: string, method: "post" | "delete" = "post"): Action => ({
    title: t(`govorg.assess.${key}`),
    help: t(`govorg.assess.${key}Help`),
    confirm: t(`govorg.assess.${key}`),
    fields: [],
    run: () => (method === "delete" ? api.delete(path) : api.post(path, {})),
  });
  const openGap = (basis: "maturity" | "coverage"): Action => ({
    title: t(`govorg.assess.openGap.${basis}`),
    help: t("govorg.assess.openGapHelp"),
    fields: [{ key: "finding", label: t("govorg.gap.finding"), kind: "long", required: basis === "coverage" }],
    run: (v) => api.post("/architecture-gaps", { card_id: cardId, basis, ...v }),
  });

  const steps = (a: CapabilityAssessment, d: CapabilityAssessments): [string, Action][] => {
    const url = `/capability-assessments/${a.id}`;
    const out: [string, Action][] = [];
    if (a.status === "draft" && d.can_edit) {
      out.push([t("govorg.assess.edit"), form(a)], [t("govorg.assess.submit"), plain("submit", `${url}/submit`)]);
      if (!a.target_approved_at) out.push([t("govorg.assess.discard"), plain("discard", url, "delete")]);
    }
    if (a.status === "submitted" && d.can_review)
      out.push([
        t("govorg.assess.review"),
        {
          title: t("govorg.assess.review"),
          help: t("govorg.assess.reviewHelp"),
          fields: [
            {
              key: "decision",
              label: t("govorg.decision"),
              kind: "choice",
              required: true,
              options: [
                { value: "accept", label: t("govorg.accept") },
                { value: "return", label: t("govorg.return") },
              ],
            },
            { key: "note", label: t("govorg.note"), kind: "long", help: t("govorg.noteHelp") },
          ],
          run: (v) => api.post(`${url}/review`, v),
        },
      ]);
    if (a.status === "reviewed" && d.can_confirm) out.push([t("govorg.assess.confirm"), plain("confirm", `${url}/confirm`)]);
    const hasTarget = a.target_level !== null || a.target_criteria !== null;
    if (a.status === "confirmed" && d.can_edit && !a.target_approved_at)
      out.push([
        t("govorg.assess.setTarget"),
        {
          title: t("govorg.assess.setTarget"),
          fields: targetFields(a),
          run: (v) => api.patch(url, body(v)),
        },
      ]);
    if (hasTarget && !a.target_approved_at && a.status !== "superseded" && d.can_approve)
      out.push([t("govorg.assess.approveTarget"), plain("approveTarget", `${url}/approve-target`)]);
    if (a.status === "confirmed" && a.target_approved_at && d.can_edit) {
      const live = (basis: string) => d.gaps.some((g) => g.basis === basis && ["open", "closure_submitted"].includes(g.status));
      if (a.current_level !== null && a.target_level !== null && a.target_level > a.current_level && !live("maturity"))
        out.push([t("govorg.assess.openGap.maturity"), openGap("maturity")]);
      if (["partially_met", "not_met"].includes(a.current_coverage) && a.target_criteria && !live("coverage"))
        out.push([t("govorg.assess.openGap.coverage"), openGap("coverage")]);
    }
    return out;
  };

  return (
    <Accordion defaultExpanded disableGutters>
      <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={20} />}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <MaterialSymbol icon="stacked_line_chart" size={20} />
          <Typography sx={{ fontWeight: 600 }}>{t("govorg.assess.title")}</Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails>
        {error && <Alert severity="error">{errorText(error)}</Alert>}
        {data && (
          <Stack spacing={1.5}>
            <Typography variant="body2">
              {t("govorg.assess.latestRecorded")}: <strong>{level(data.latest_recorded.level)}</strong>
              {data.latest_recorded.assessed_on && ` (${formatDate(data.latest_recorded.assessed_on)})`}
              {" · "}
              {t("govorg.assess.latestConfirmed")}: <strong>{level(data.latest_confirmed?.level ?? null)}</strong>
              {data.latest_confirmed && ` (${formatDate(data.latest_confirmed.assessed_on)})`}
            </Typography>
            {data.assessments.length === 0 && (
              <Typography variant="body2" color="text.secondary">{t("govorg.assess.none")}</Typography>
            )}
            {data.assessments.map((a) => (
              <Paper key={a.id} variant="outlined" sx={{ p: 1.5 }}>
                <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>{formatDate(a.assessed_on)}</Typography>
                  <StatusChip label={t(`govorg.assess.status.${a.status}`)} tone={a.status === "confirmed" ? "success" : "default"} />
                  <Box sx={{ flex: 1 }} />
                  {steps(a, data).map(([label, next]) => (
                    <Button key={label} size="small" onClick={() => setAction(next)}>
                      {label}
                    </Button>
                  ))}
                </Box>
                <Typography variant="body2" dir="auto">{a.scope}</Typography>
                <Typography variant="body2">
                  {t("govorg.assess.level")}: {level(a.current_level)} · {t("govorg.assess.coverage")}:{" "}
                  {t(`govorg.coverage.${a.current_coverage}`)}
                </Typography>
                {(a.target_level !== null || a.target_criteria) && (
                  <Typography variant="body2" dir="auto">
                    {t("govorg.capability.target")}: {[a.target_level, a.target_criteria, a.target_source].filter(Boolean).join(" · ")} ·{" "}
                    {t(a.target_approved_at ? "govorg.assess.targetApproved" : "govorg.assess.targetProposed")}
                  </Typography>
                )}
                {a.evidence && <Typography variant="body2" color="text.secondary" dir="auto">{t("govorg.evidence")}: {a.evidence}</Typography>}
                {a.review_note && <Typography variant="body2" color="text.secondary" dir="auto">{t("govorg.reviewNote")}: {a.review_note}</Typography>}
                <Typography variant="caption" color="text.secondary">
                  {[
                    a.created_by && t("govorg.assess.by.prepared", { name: a.created_by.display_name }),
                    a.reviewed_by && t("govorg.assess.by.reviewed", { name: a.reviewed_by.display_name }),
                    a.confirmed_by &&
                      (a.confirmed_for
                        ? t("govorg.assess.by.confirmedFor", { name: a.confirmed_by.display_name, owner: a.confirmed_for.display_name })
                        : t("govorg.assess.by.confirmed", { name: a.confirmed_by.display_name })),
                    a.target_approved_by && t("govorg.assess.by.target", { name: a.target_approved_by.display_name }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Typography>
              </Paper>
            ))}
            {data.gaps.length > 0 && (
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                <Typography variant="body2">{t("govorg.gap.title")}:</Typography>
                {data.gaps.map((g) => (
                  <Chip key={g.id} size="small" variant="outlined" clickable onClick={() => setGap(g.id)} label={`${g.reference} · ${t(`govorg.gap.status.${g.status}`)}`} />
                ))}
              </Box>
            )}
            {data.delegations.map((d) => (
              <Box key={d.id} sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                <Typography variant="body2" dir="auto">
                  {t("govorg.assess.delegated", { name: d.delegate?.display_name ?? "—", date: formatDate(d.valid_until) })}
                  {d.revoked_at && ` · ${t("govorg.assess.delegationEnded")}`}
                </Typography>
                {data.can_delegate && !d.revoked_at && (
                  <Button size="small" onClick={() => setAction(plain("revoke", `/assessment-delegations/${d.id}/revoke`))}>
                    {t("govorg.assess.revoke")}
                  </Button>
                )}
              </Box>
            ))}
            <Box sx={{ display: "flex", gap: 1 }}>
              {data.can_edit && !data.assessments.some((a) => ["draft", "submitted", "reviewed"].includes(a.status)) && (
                <Button size="small" variant="outlined" onClick={() => setAction(form(null))}>
                  {t("govorg.assess.new")}
                </Button>
              )}
              {data.can_delegate && (
                <Button
                  size="small"
                  onClick={() =>
                    setAction({
                      title: t("govorg.assess.delegate"),
                      help: t("govorg.assess.delegateHelp"),
                      fields: [
                        { key: "user_id", label: t("govorg.assess.delegateTo"), kind: "user", required: true },
                        { key: "valid_until", label: t("govorg.assess.validUntil"), kind: "date", required: true },
                        { key: "reason", label: t("govorg.reason"), kind: "long", required: true },
                      ],
                      run: (v) => api.post(`/cards/${cardId}/assessment-delegations`, v),
                    })
                  }
                >
                  {t("govorg.assess.delegate")}
                </Button>
              )}
            </Box>
          </Stack>
        )}
      </AccordionDetails>
      {action && <ActionDialog action={action} onClose={() => setAction(null)} onDone={refetch} />}
      {gap && <GapDialog id={gap} onClose={() => setGap(null)} onChanged={refetch} />}
    </Accordion>
  );
}
