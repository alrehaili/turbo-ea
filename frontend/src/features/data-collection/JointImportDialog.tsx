/**
 * Imports the returned files of several departments as one. A row that describes
 * something already recorded waits for a decision; the stored values always stay.
 */
import { useCallback, useEffect, useRef, useState } from "react";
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
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { type IssueGroup, workbookLanguage } from "@/features/inventory/govorgWorkbook";
import WorkbookOutcome from "@/features/inventory/WorkbookOutcome";
import { useErrorText } from "@/hooks/useErrorText";
import type { CollectionAssignment, CollectionDecision, WorkbookIssue, WorkbookResult } from "@/types";

type Choice = CollectionDecision["action"];

/** What can be decided about each problem. */
const CHOICES: Record<string, Choice[]> = {
  card_exists: ["same", "leave_out"],
  card_in_other_file: ["same", "leave_out"],
  relationship_exists: ["same", "leave_out"],
  row_conflict: ["leave_out"],
};

interface Props {
  roundId: string;
  assignments: CollectionAssignment[];
  onClose: () => void;
  onImported: () => void;
}

const keyOf = (d: { assignment_id: string; sheet: string; row: number }) =>
  JSON.stringify([d.assignment_id, d.sheet, d.row]);

export default function JointImportDialog({ roundId, assignments, onClose, onImported }: Props) {
  const { t, i18n } = useTranslation(["admin", "inventory", "common"]);
  const errorText = useErrorText();
  const lang = workbookLanguage(i18n.language);
  const [decisions, setDecisions] = useState<Map<string, CollectionDecision>>(new Map());
  const [result, setResult] = useState<WorkbookResult | null>(null);
  const [busy, setBusy] = useState<"preview" | "import" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  /** The decisions changed after the preview on screen. */
  const [pending, setPending] = useState(false);
  const [outdated, setOutdated] = useState(false);

  const body = (chosen: Map<string, CollectionDecision>) => ({
    assignment_ids: assignments.map((a) => a.id),
    lang,
    decisions: [...chosen.values()],
  });

  const attempt = async (what: "preview" | "import", work: () => Promise<void>) => {
    setBusy(what);
    setFailure(null);
    try {
      await work();
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const check = useCallback(
    (chosen: Map<string, CollectionDecision>) =>
      attempt("preview", async () => {
        setResult(await api.post<WorkbookResult>(`/data-collection/rounds/${roundId}/preview`, body(chosen)));
        setPending(false);
        setOutdated(false);
      }),
    // The dialog is opened anew for another choice of files.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roundId, lang],
  );

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void check(new Map());
  }, [check]);

  const apply = () =>
    attempt("import", async () => {
      if (!result) return;
      const done = await api.post<WorkbookResult>(`/data-collection/rounds/${roundId}/import`, {
        ...body(decisions),
        digest: result.digest,
      });
      setResult(done);
      setOutdated(!done.applied);
      if (done.applied) onImported();
    });

  const decide = (issues: WorkbookIssue[], action: Choice | null) => {
    const next = new Map(decisions);
    for (const issue of issues) {
      if (!issue.file || issue.row == null) continue;
      const place = { assignment_id: issue.file, sheet: issue.sheet, row: issue.row };
      if (action === null) next.delete(keyOf(place));
      else if (CHOICES[issue.code]?.includes(action)) next.set(keyOf(place), { ...place, action });
    }
    setDecisions(next);
    setPending(true);
  };

  const open = (result?.issues ?? []).filter((i) => i.level === "error" && CHOICES[i.code]);
  const department = (id: string) => assignments.find((a) => a.id === id)?.unit.name ?? "";

  const buttons = ({ issue, rows }: IssueGroup) => {
    const choices = issue.level === "error" ? CHOICES[issue.code] : undefined;
    if (!choices || result?.applied || !issue.file) return null;
    const issues = rows.map((row) => ({ ...issue, row }));
    const chosen = decisions.get(keyOf({ assignment_id: issue.file, sheet: issue.sheet, row: rows[0] }));
    return (
      <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 0.5, flexWrap: "wrap" }}>
        {choices.map((action) => (
          <Chip
            key={action}
            size="small"
            label={t(`dataCollection.decision.${action}`)}
            color={chosen?.action === action ? "primary" : "default"}
            aria-pressed={chosen?.action === action}
            disabled={busy !== null}
            onClick={() => decide(issues, chosen?.action === action ? null : action)}
          />
        ))}
      </Stack>
    );
  };

  const total = result ? result.created + result.updated : 0;
  const ready = !!result && !result.applied && result.errors === 0 && !pending;

  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="lg" fullWidth>
      <DialogTitle>{t("dataCollection.importTitle", { count: assignments.length })}</DialogTitle>
      <DialogContent dividers sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {t("dataCollection.importHelp")}
        </Typography>
        {busy && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }} role="status">
            <CircularProgress size={18} />
            <Typography variant="body2">{t(`inventory:workbook.busy.${busy}`)}</Typography>
          </Box>
        )}
        {failure && <Alert severity="error">{failure}</Alert>}
        {outdated && <Alert severity="warning">{t("inventory:workbook.outdated")}</Alert>}
        {open.length > 0 && !result?.applied && (
          <Box>
            <Typography variant="body2" sx={{ mb: 1 }}>
              {t("dataCollection.decisionHelp", { count: open.length })}
            </Typography>
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
              <Button size="small" variant="outlined" disabled={busy !== null} onClick={() => decide(open, "same")}>
                {t("dataCollection.allSame")}
              </Button>
              <Button size="small" variant="outlined" disabled={busy !== null} onClick={() => decide(open, "leave_out")}>
                {t("dataCollection.allLeaveOut")}
              </Button>
            </Stack>
          </Box>
        )}
        {decisions.size > 0 && !result?.applied && (
          <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Typography variant="body2">
              {t("dataCollection.decided", { count: decisions.size })}
            </Typography>
            <Button
              size="small"
              disabled={busy !== null}
              onClick={() => {
                setDecisions(new Map());
                setPending(true);
              }}
            >
              {t("dataCollection.undoDecisions")}
            </Button>
          </Box>
        )}
        {result && (
          <WorkbookOutcome
            result={result}
            fileName={
              assignments.length === 1
                ? assignments[0].unit.name
                : t("dataCollection.files", { count: assignments.length })
            }
            lang={lang}
            fileLabel={department}
            decide={buttons}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy !== null}>
          {t(result?.applied ? "common:actions.close" : "common:actions.cancel")}
        </Button>
        {!result?.applied && (pending || (!result && !busy)) && (
          <Button variant="contained" disabled={busy !== null} onClick={() => void check(decisions)}>
            {t("dataCollection.checkAgain")}
          </Button>
        )}
        {!result?.applied && !pending && (
          <Button variant="contained" disabled={!ready || busy !== null} onClick={() => void apply()}>
            {ready && total > 0
              ? t("inventory:workbook.importCount", { count: total })
              : t(ready ? "dataCollection.confirmUnchanged" : "common:actions.import")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
