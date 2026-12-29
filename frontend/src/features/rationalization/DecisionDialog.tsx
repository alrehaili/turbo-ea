/** The details behind one decision. The annual cost is the card's: shown here, changed there. */
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Link from "@mui/material/Link";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import CardPicker from "@/components/CardPicker";
import { isGovorg, typeKey } from "@/lib/semantics";
import type { CardBrief, Decision } from "./types";
import { parseAmount, useAmount, useRationalizationError } from "./useRationalizationText";

export default function DecisionDialog({
  decision,
  onClose,
  onSaved,
}: {
  decision: Decision | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const errorText = useRationalizationError();
  const amountText = useAmount();
  const [successor, setSuccessor] = useState<CardBrief | null>(null);
  const [initiative, setInitiative] = useState<CardBrief | null>(null);
  const [savings, setSavings] = useState("");
  const [progress, setProgress] = useState("0");
  const [rationale, setRationale] = useState("");
  const [riskNote, setRiskNote] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!decision) return;
    setSuccessor(decision.successor);
    setInitiative(decision.initiative);
    setSavings(decision.planned_savings != null ? String(decision.planned_savings) : "");
    setProgress(String(decision.progress));
    setRationale(decision.rationale ?? "");
    setRiskNote(decision.risk_note ?? "");
    setNotes(decision.notes ?? "");
    setFailure(null);
  }, [decision]);

  const amount = parseAmount(savings);
  const percent = Number(progress || 0);
  const badProgress = !Number.isInteger(percent) || percent < 0 || percent > 100;

  const save = async () => {
    if (!decision) return;
    setBusy(true);
    setFailure(null);
    try {
      await api.patch(`/rationalization/decisions/${decision.id}`, {
        successor_id: successor?.id ?? null,
        initiative_id: initiative?.id ?? null,
        ...(decision.cost_visible && { planned_savings: amount ?? null }),
        progress: percent,
        rationale: rationale.trim() || null,
        risk_note: riskNote.trim() || null,
        notes: notes.trim() || null,
      });
      onSaved();
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const long = (label: string, helper: string, value: string, set: (text: string) => void) => (
    <TextField
      label={t(label)}
      helperText={t(helper)}
      value={value}
      onChange={(e) => set(e.target.value)}
      inputProps={{ dir: "auto" }}
      multiline
      minRows={2}
    />
  );

  return (
    <Dialog open={!!decision} onClose={onClose} fullWidth maxWidth="sm" disableRestoreFocus>
      <DialogTitle>
        {t("rationalization.editDecision")}
        {decision?.card && (
          <Typography variant="caption" color="text.secondary" component="div" dir="auto">
            {decision.card.name}
          </Typography>
        )}
      </DialogTitle>
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, "&&": { pt: 1 } }}>
        {failure && <Alert severity="error">{failure}</Alert>}
        {decision && (
          <Box data-testid="card-facts" sx={{ p: 1.5, borderRadius: 1, bgcolor: "action.hover" }}>
            <Typography variant="body2">
              {t("rationalization.colAnnualCost")}: <strong>{amountText(decision.annual_cost, decision.cost_visible)}</strong>
              {decision.cost_basis && ` (${t(`rationalization.costBasis.${decision.cost_basis}`)})`}
            </Typography>
            {isGovorg() && (
              <Typography variant="body2">
                {t("govorg.time.businessFit")}: {decision.business_fit ?? t("govorg.notAssessed")} ·{" "}
                {t("govorg.time.technicalFit")}: {decision.technical_fit ?? t("govorg.notAssessed")} ·{" "}
                {t("govorg.time.proposal")}: {t(`govorg.time.proposed.${decision.proposal ?? "review"}`)}
              </Typography>
            )}
            {decision.card && (
              <Typography variant="caption" color="text.secondary">
                {t("rationalization.fromCard")}{" "}
                <Link component={RouterLink} to={`/cards/${decision.card.id}`}>
                  {t("rationalization.openCard")}
                </Link>
              </Typography>
            )}
          </Box>
        )}
        <CardPicker
          types="Application"
          value={successor}
          onChange={setSuccessor}
          enabled={!!decision}
          excludeIds={decision?.card ? [decision.card.id] : undefined}
          label={t("rationalization.colSuccessor")}
          fullWidth
        />
        <CardPicker
          types={typeKey("delivery")}
          value={initiative}
          onChange={setInitiative}
          enabled={!!decision}
          label={t("rationalization.colInitiative")}
          fullWidth
        />
        {decision?.cost_visible && (
          <TextField
            label={t("rationalization.colSavings")}
            type="number"
            inputProps={{ min: 0 }}
            value={savings}
            onChange={(e) => setSavings(e.target.value)}
            error={amount === undefined}
            helperText={t(amount === undefined ? "rationalization.notNegative" : "rationalization.savingsHelper")}
          />
        )}
        <TextField
          label={t("rationalization.colProgress")}
          type="number"
          inputProps={{ min: 0, max: 100 }}
          value={progress}
          onChange={(e) => setProgress(e.target.value)}
          error={badProgress}
          helperText={badProgress ? t("rationalization.progressRange") : undefined}
        />
        {long("rationalization.rationaleField", "rationalization.rationaleHelper", rationale, setRationale)}
        {long("rationalization.riskNoteField", "rationalization.riskNoteHelper", riskNote, setRiskNote)}
        {long("rationalization.notesField", "rationalization.notesHelper", notes, setNotes)}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
        <Button variant="contained" onClick={save} disabled={busy || amount === undefined || badProgress}>
          {t("common:actions.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
