/** One capability gap: its original finding, its progress and its governed steps. */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { typeKey } from "@/lib/semantics";
import ActionDialog, { type Action } from "./ActionDialog";
import { CardLinks, useErrorText } from "./parts";
import type { Gap } from "./types";

export default function GapDialog({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { t } = useTranslation(["reports", "common"]);
  const { formatDate } = useDateFormat();
  const errorText = useErrorText();
  const { data: gap, error, refetch } = useApiQuery<Gap>(`/architecture-gaps/${id}`);
  const [action, setAction] = useState<Action | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const done = () => {
    refetch();
    onChanged();
  };
  const unlink = async (projectId: string) => {
    setFailure(null);
    try {
      await api.delete(`/architecture-gaps/${id}/projects/${projectId}`);
      done();
    } catch (err) {
      setFailure(errorText(err));
    }
  };

  const level = (value: number | null) => value ?? t("govorg.notAssessed");
  const line = (label: string, value: React.ReactNode) => (
    <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
      <Typography variant="body2" color="text.secondary" sx={{ minWidth: 190 }}>
        {label}
      </Typography>
      <Typography variant="body2" component="div" dir="auto">
        {value ?? "—"}
      </Typography>
    </Box>
  );
  const url = `/architecture-gaps/${id}`;
  const note = (required = false) => ({ key: "note", label: t("govorg.note"), kind: "long" as const, required });

  const steps: { label: string; action: Action; color?: "error" }[] = [];
  if (gap) {
    const waiting = gap.target_revisions.some((r) => r.status === "proposed");
    if (gap.can_edit && gap.status === "open") {
      steps.push({
        label: t("govorg.gap.linkProject"),
        action: {
          title: t("govorg.gap.linkProject"),
          help: t("govorg.gap.linkProjectHelp"),
          fields: [
            { key: "project_id", label: t("govorg.project"), kind: "card", type: typeKey("delivery"), required: true },
            note(),
          ],
          run: (v) => api.put(`${url}/projects`, v),
        },
      });
      if (!waiting)
        steps.push({
          label: t("govorg.gap.proposeTarget"),
          action: {
            title: t("govorg.gap.proposeTarget"),
            help: t("govorg.gap.proposeTargetHelp"),
            fields: [
              ...(gap.basis === "maturity"
                ? [
                    {
                      key: "target_level",
                      label: t("govorg.capability.target"),
                      kind: "choice" as const,
                      required: true,
                      options: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) })),
                    },
                  ]
                : []),
              {
                key: "acceptance_criteria",
                label: t("govorg.assess.criteria"),
                kind: "long",
                required: gap.basis === "coverage",
                initial: gap.target.acceptance_criteria ?? "",
              },
              { key: "source", label: t("govorg.assess.targetSource"), kind: "text", required: true },
              { key: "reason", label: t("govorg.reason"), kind: "long", required: true },
            ],
            run: (v) =>
              api.post(`${url}/target-revisions`, {
                ...v,
                target_level: v.target_level ? Number(v.target_level) : null,
              }),
          },
        });
      steps.push({
        label: t("govorg.gap.submitClosure"),
        action: {
          title: t("govorg.gap.submitClosure"),
          help: t("govorg.gap.submitClosureHelp"),
          fields: [{ key: "evidence", label: t("govorg.evidence"), kind: "long", required: true }],
          run: (v) => api.post(`${url}/submit-closure`, v),
        },
      });
    }
    const decide = (label: string, path: string, options: [string, string][]): (typeof steps)[number] => ({
      label,
      action: {
        title: label,
        fields: [
          {
            key: "decision",
            label: t("govorg.decision"),
            kind: "choice",
            required: true,
            options: options.map(([value, text]) => ({ value, label: text })),
          },
          { ...note(), help: t("govorg.noteHelp") },
        ],
        run: (v) => api.post(`${url}/${path}`, v),
      },
    });
    if (gap.can_approve && gap.status === "open" && waiting)
      steps.push(
        decide(t("govorg.gap.decideTarget"), "target-revisions/decide", [
          ["approve", t("govorg.approve")],
          ["reject", t("govorg.reject")],
        ]),
      );
    if (gap.can_approve && gap.status === "closure_submitted")
      steps.push(
        decide(t("govorg.gap.decideClosure"), "decide-closure", [
          ["approve", t("govorg.approve")],
          ["return", t("govorg.return")],
        ]),
      );
    if (gap.can_approve && (gap.status === "open" || gap.status === "closure_submitted"))
      steps.push({
        label: t("govorg.gap.withdraw"),
        color: "error",
        action: {
          title: t("govorg.gap.withdraw"),
          help: t("govorg.gap.withdrawHelp"),
          fields: [{ key: "reason", label: t("govorg.reason"), kind: "long", required: true }],
          run: (v) => api.post(`${url}/withdraw`, v),
        },
      });
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>{gap ? `${gap.reference} · ${gap.card.name}` : t("govorg.gap.title")}</DialogTitle>
      <DialogContent>
        {!gap && !error && <LinearProgress />}
        {error && <Alert severity="error">{errorText(error)}</Alert>}
        {failure && <Alert severity="error">{failure}</Alert>}
        {gap && (
          <Stack spacing={1}>
            {line(t("govorg.capability.capability"), <CardLinks cards={[gap.card]} />)}
            {line(t("govorg.status"), t(`govorg.gap.status.${gap.status}`))}
            {line(t("govorg.gap.basis"), t(`govorg.gap.basisOf.${gap.basis}`))}
            {gap.finding && line(t("govorg.gap.finding"), gap.finding)}
            <Typography variant="subtitle2" sx={{ pt: 1 }}>{t("govorg.gap.original")}</Typography>
            {gap.basis === "maturity"
              ? line(
                  t("govorg.gap.levels"),
                  t("govorg.gap.levelsOf", {
                    current: level(gap.original.current_level),
                    target: level(gap.original.target_level),
                    gap: gap.original.gap ?? "—",
                  }),
                )
              : line(t("govorg.assess.coverage"), t(`govorg.coverage.${gap.original.current_coverage}`))}
            {line(t("govorg.assess.criteria"), gap.original.acceptance_criteria)}
            <Typography variant="subtitle2" sx={{ pt: 1 }}>{t("govorg.gap.now")}</Typography>
            {gap.basis === "maturity"
              ? line(
                  t("govorg.gap.levels"),
                  t("govorg.gap.levelsOf", {
                    current: level(gap.progress.current_level),
                    target: level(gap.target.level),
                    gap: gap.progress.remaining_gap ?? "—",
                  }),
                )
              : line(
                  t("govorg.assess.coverage"),
                  t(`govorg.coverage.${gap.progress.current_coverage ?? "not_assessed"}`),
                )}
            {line(
              t("govorg.gap.lastAssessed"),
              gap.progress.assessed_on ? formatDate(gap.progress.assessed_on) : t("govorg.gap.noReassessment"),
            )}
            {gap.target_revisions.length > 0 && (
              <Typography variant="subtitle2" sx={{ pt: 1 }}>{t("govorg.gap.revisions")}</Typography>
            )}
            {gap.target_revisions.map((r) => (
              <Typography key={r.revision} variant="body2" dir="auto">
                {r.revision}. {t(`govorg.gap.revision.${r.status}`)} ·{" "}
                {[r.target_level, r.acceptance_criteria, r.source, r.reason, r.proposed_by?.display_name]
                  .filter(Boolean)
                  .join(" · ")}
              </Typography>
            ))}
            <Typography variant="subtitle2" sx={{ pt: 1 }}>{t("govorg.gap.projects")}</Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
              {gap.projects.length === 0 && <Typography variant="body2">{t("govorg.none")}</Typography>}
              {gap.projects.map((p) => (
                <Chip
                  key={p.id}
                  size="small"
                  label={p.name}
                  title={p.note ?? undefined}
                  onDelete={gap.can_edit && gap.status === "open" ? () => unlink(p.id) : undefined}
                />
              ))}
            </Box>
            {gap.closure_evidence && line(t("govorg.gap.closureEvidence"), gap.closure_evidence)}
            {gap.decided_by && line(t("govorg.decidedBy"), gap.decided_by.display_name)}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>
        {steps.map((s) => (
          <Button key={s.label} color={s.color} onClick={() => setAction(s.action)}>
            {s.label}
          </Button>
        ))}
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </DialogActions>
      {action && <ActionDialog action={action} onClose={() => setAction(null)} onDone={done} disableRestoreFocus />}
    </Dialog>
  );
}
