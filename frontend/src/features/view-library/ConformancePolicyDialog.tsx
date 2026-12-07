/**
 * Conformance policy versions (fix plan Part 08), for metamodel administrators.
 * A version is never edited: a change is a new draft, made current with
 * Activate, which retires the previous version.
 */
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
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";

interface Policy {
  id: string;
  version: number;
  name: string;
  status: "draft" | "active" | "retired";
  effective_from: string | null;
  rules: unknown[];
}

export default function ConformancePolicyDialog({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const [nonce, setNonce] = useState(0);
  const [draftName, setDraftName] = useState("");
  const [draftRules, setDraftRules] = useState("");
  const [error, setError] = useState("");
  const { data: policies } = useApiQuery<Policy[]>(open ? "/conformance/policies" : null, {
    refetchKey: nonce,
  });

  const startDraft = () => {
    const active = policies?.find((p) => p.status === "active");
    setDraftName("");
    setDraftRules(JSON.stringify(active?.rules ?? [], null, 2));
    setError("");
  };

  const saveDraft = async () => {
    setError("");
    let rules: unknown;
    try {
      rules = JSON.parse(draftRules);
    } catch {
      setError(t("conformance.admin.invalidJson"));
      return;
    }
    try {
      await api.post("/conformance/policies", { name: draftName.trim(), rules });
      setDraftRules("");
      setNonce((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const activate = async (p: Policy) => {
    setError("");
    try {
      await api.post(`/conformance/policies/${p.id}/activate`, {});
      setNonce((n) => n + 1);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" disableRestoreFocus>
      <DialogTitle>{t("conformance.admin.title")}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("conformance.admin.hint")}
        </Typography>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {(policies ?? []).map((p) => (
          <Box key={p.id} sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
            <Typography variant="body2" sx={{ flex: 1 }}>
              v{p.version} · {p.name} · {t("conformance.admin.ruleCount", { count: p.rules.length })}
            </Typography>
            <Chip size="small" label={t(`conformance.admin.status.${p.status}`)} />
            {p.status === "draft" && (
              <Button size="small" onClick={() => activate(p)}>
                {t("conformance.admin.activate")}
              </Button>
            )}
          </Box>
        ))}
        {draftRules === "" ? (
          <Button sx={{ mt: 1 }} onClick={startDraft}>
            {t("conformance.admin.newVersion")}
          </Button>
        ) : (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 2 }}>
            <TextField
              label={t("conformance.admin.name")}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
            />
            <TextField
              label={t("conformance.admin.rules")}
              multiline
              minRows={10}
              value={draftRules}
              onChange={(e) => setDraftRules(e.target.value)}
              helperText={t("conformance.admin.rulesHint")}
              slotProps={{ htmlInput: { style: { fontFamily: "monospace" } } }}
            />
            <Box>
              <Button
                variant="contained"
                onClick={saveDraft}
                disabled={!draftName.trim()}
              >
                {t("conformance.admin.saveDraft")}
              </Button>
              <Button onClick={() => setDraftRules("")}>{t("common:actions.cancel")}</Button>
            </Box>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
