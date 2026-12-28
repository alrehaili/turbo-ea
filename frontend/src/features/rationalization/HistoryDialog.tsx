/** Who changed an assessment and its decisions, and when. */
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import LinearProgress from "@mui/material/LinearProgress";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import type { HistoryEntry } from "./types";
import { useAmount, useRationalizationError } from "./useRationalizationText";

/** Field → the label it has on the page. */
const LABELS: Record<string, string> = {
  name: "rationalization.assessmentName",
  description: "rationalization.description",
  status: "rationalization.statusLabel",
  target_savings: "rationalization.targetSavings",
  time_decision: "rationalization.colDecision",
  successor_id: "rationalization.colSuccessor",
  initiative_id: "rationalization.colInitiative",
  planned_savings: "rationalization.colSavings",
  progress: "rationalization.colProgress",
  rationale: "rationalization.rationaleField",
  risk_note: "rationalization.riskNoteField",
  notes: "rationalization.notesField",
};

export default function HistoryDialog({ assessmentId, open, onClose }: { assessmentId: string; open: boolean; onClose: () => void }) {
  const { t } = useTranslation(["reports", "common"]);
  const { formatDateTime } = useDateFormat();
  const amount = useAmount();
  const errorText = useRationalizationError();
  const { data, loading, error } = useApiQuery<HistoryEntry[]>(
    open ? `/rationalization/assessments/${encodeURIComponent(assessmentId)}/history` : null,
  );

  const shown = (field: string, value: string | number | null | undefined): string => {
    if (value === null || value === undefined) return "—";
    if (field === "status") return t(`rationalization.status.${value}`);
    if (field === "time_decision") return t(`rationalization.decision.${value}`);
    if (field === "progress") return `${value}%`;
    return typeof value === "number" ? amount(value) : value;
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("rationalization.history.title")}</DialogTitle>
      <DialogContent dividers>
        {loading && <LinearProgress />}
        {error && <Alert severity="error">{errorText(error)}</Alert>}
        {data?.length === 0 && <Typography color="text.secondary">{t("rationalization.history.empty")}</Typography>}
        {data?.map((entry) => (
          <Box key={entry.id} data-testid="history-entry" sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t(`rationalization.history.${entry.action}`)}
              {entry.card && (
                <>
                  {" · "}
                  <bdi>{entry.card.name}</bdi>
                </>
              )}
            </Typography>
            {Object.entries(entry.changes).map(([field, change]) => (
              <Typography key={field} variant="body2">
                {t(LABELS[field] ?? field)}:{" "}
                {"new" in change ? (
                  <>
                    <bdi>{shown(field, change.old)}</bdi> <MaterialSymbol icon="arrow_forward" size={14} mirrorInRtl /> <bdi>{shown(field, change.new)}</bdi>
                  </>
                ) : (
                  t("rationalization.history.changed")
                )}
              </Typography>
            ))}
            <Typography variant="caption" color="text.secondary">
              <bdi>{entry.user_display_name ?? t("rationalization.history.unknownUser")}</bdi> ·{" "}
              {formatDateTime(entry.occurred_at)}
            </Typography>
          </Box>
        ))}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
