/** Creates an assessment, or changes the name, description and target of one. */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import TextField from "@mui/material/TextField";
import { api } from "@/api/client";
import type { Assessment } from "./types";
import { parseAmount, useRationalizationError } from "./useRationalizationText";

export default function AssessmentDialog({
  open,
  assessment,
  showCosts,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** The one to change; a new one is created without it. */
  assessment?: Assessment;
  showCosts: boolean;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const errorText = useRationalizationError();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(assessment?.name ?? "");
    setDescription(assessment?.description ?? "");
    setTarget(assessment?.target_savings != null ? String(assessment.target_savings) : "");
    setFailure(null);
  }, [open, assessment]);

  const amount = parseAmount(target);
  const save = async () => {
    setBusy(true);
    setFailure(null);
    const body = {
      name: name.trim(),
      description: description.trim() || null,
      ...(showCosts && { target_savings: amount ?? null }),
    };
    try {
      const saved = assessment
        ? await api.patch<Assessment>(`/rationalization/assessments/${assessment.id}`, body)
        : await api.post<Assessment>("/rationalization/assessments", body);
      onSaved(assessment?.id ?? saved.id);
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t(assessment ? "rationalization.editAssessment" : "rationalization.newAssessment")}</DialogTitle>
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, "&&": { pt: 1 } }}>
        {failure && <Alert severity="error">{failure}</Alert>}
        <TextField
          autoFocus
          label={t("rationalization.assessmentName")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          inputProps={{ dir: "auto", maxLength: 300 }}
          fullWidth
        />
        <TextField
          label={t("rationalization.description")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          inputProps={{ dir: "auto" }}
          multiline
          minRows={2}
          fullWidth
        />
        {showCosts && (
          <TextField
            label={t("rationalization.targetSavings")}
            type="number"
            inputProps={{ min: 0 }}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            error={amount === undefined}
            helperText={amount === undefined ? t("rationalization.notNegative") : undefined}
            fullWidth
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
        <Button variant="contained" onClick={save} disabled={busy || !name.trim() || amount === undefined}>
          {t(assessment ? "common:actions.save" : "common:actions.create")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
