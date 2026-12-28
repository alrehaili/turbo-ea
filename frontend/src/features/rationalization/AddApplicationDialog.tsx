/** Puts an application into an assessment, from the assessment or from the portfolio. */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import CardPicker from "@/components/CardPicker";
import { useApiQuery } from "@/hooks/useApiQuery";
import { type AssessmentSummary, type CardBrief, isOpenStatus, TIME_DECISIONS, type TimeDecision } from "./types";
import { useRationalizationError } from "./useRationalizationText";

export default function AddApplicationDialog({
  open,
  assessmentId,
  application,
  excludeIds,
  onClose,
  onAdded,
}: {
  open: boolean;
  /** The assessment to add to; the reader chooses an open one without it. */
  assessmentId?: string;
  /** The application to add; the reader picks one without it. */
  application?: CardBrief;
  /** What not to offer: applications already in the assessment, or assessments the application is in. */
  excludeIds?: string[];
  onClose: () => void;
  onAdded: (assessmentId: string) => void;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const errorText = useRationalizationError();
  const choosing = open && !assessmentId;
  const { data } = useApiQuery<AssessmentSummary[]>(choosing ? "/rationalization/assessments" : null);
  const choices = (data ?? []).filter((a) => isOpenStatus(a.status) && !excludeIds?.includes(a.id));
  const [picked, setPicked] = useState<CardBrief | null>(null);
  const [chosen, setChosen] = useState("");
  const [decision, setDecision] = useState<TimeDecision>("undecided");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPicked(null);
    setChosen("");
    setDecision("undecided");
    setFailure(null);
  }, [open]);

  const card = application ?? picked;
  const target = assessmentId ?? (chosen || (choices.length === 1 ? choices[0].id : ""));
  const add = async () => {
    if (!card || !target) return;
    setBusy(true);
    setFailure(null);
    try {
      await api.post(`/rationalization/assessments/${target}/decisions`, { card_id: card.id, time_decision: decision });
      onAdded(target);
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" disableRestoreFocus>
      <DialogTitle>
        {t(application ? "rationalization.addToAssessment" : "rationalization.addApp")}
        {application && (
          <Typography variant="caption" color="text.secondary" component="div" dir="auto">
            {application.name}
          </Typography>
        )}
      </DialogTitle>
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, "&&": { pt: 1 } }}>
        {failure && <Alert severity="error">{failure}</Alert>}
        {!application && (
          <CardPicker
            types="Application"
            value={picked}
            onChange={setPicked}
            enabled={open}
            excludeIds={excludeIds}
            label={t("rationalization.colApp")}
            autoFocus
            fullWidth
          />
        )}
        {choosing && data && choices.length === 0 && <Alert severity="info">{t("rationalization.noOpenAssessment")}</Alert>}
        {choosing && choices.length > 0 && (
          <TextField
            select
            label={t("rationalization.assessment")}
            value={target}
            onChange={(e) => setChosen(e.target.value)}
          >
            {choices.map((a) => (
              <MenuItem key={a.id} value={a.id}>
                <bdi>{a.name}</bdi>
              </MenuItem>
            ))}
          </TextField>
        )}
        <TextField
          select
          label={t("rationalization.colDecision")}
          value={decision}
          onChange={(e) => setDecision(e.target.value as TimeDecision)}
        >
          {TIME_DECISIONS.map((key) => (
            <MenuItem key={key} value={key}>
              {t(`rationalization.decision.${key}`)}
            </MenuItem>
          ))}
        </TextField>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
        <Button variant="contained" onClick={add} disabled={busy || !card || !target}>
          {t("common:actions.add")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
