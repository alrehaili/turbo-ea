import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import type { DmModelSummary } from "@/types";

interface Props {
  model: DmModelSummary;
  onClose: () => void;
  onDeleted: () => void;
}

/** Confirms deleting a data model for good, and says what goes with it. */
export default function DeleteModelDialog({ model, onClose, onDeleted }: Props) {
  const { t } = useTranslation("diagrams");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/data-models/${model.id}`);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth disableRestoreFocus>
      <DialogTitle>{t("dataModels.deleteModel.title")}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5}>
          {error && <Alert severity="error">{error}</Alert>}
          <Typography dir="auto">{t("dataModels.deleteModel.body", { name: model.name })}</Typography>
          {!!model.published_revision && <Alert severity="warning">{t("dataModels.deleteModel.published")}</Alert>}
          <Typography variant="body2" color="text.secondary">
            {t("dataModels.deleteModel.links")}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          {t("dataModels.cancel")}
        </Button>
        <Button variant="contained" color="error" onClick={() => void remove()} disabled={busy}>
          {t("dataModels.deleteModel.confirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
