import { useState } from "react";
import { useNavigate } from "react-router";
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
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuthContext } from "@/hooks/AuthContext";
import type { DmModelSummary } from "@/types";

/** Data Model Designer POC — list and create. */
export default function DataModelsPage() {
  const { t } = useTranslation("diagrams");
  const navigate = useNavigate();
  const { user } = useAuthContext();
  const canEdit = !!(user?.permissions?.["*"] || user?.permissions?.["data_models.edit"]);
  const { data, loading, error } = useApiQuery<DmModelSummary[]>("/data-models");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("logical");
  const [createError, setCreateError] = useState<string | null>(null);

  const create = async () => {
    try {
      const m = await api.post<DmModelSummary>("/data-models", { name: name.trim(), kind });
      navigate(`/data-models/${m.id}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Box sx={{ p: 3, maxWidth: 960 }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
        <MaterialSymbol icon="schema" size={28} />
        <Typography variant="h5" sx={{ flex: 1 }}>
          {t("dataModels.title")}
        </Typography>
        <Chip size="small" color="warning" variant="outlined" label={t("dataModels.pocBadge")} />
        {canEdit && (
          <Button variant="contained" startIcon={<MaterialSymbol icon="add" size={18} />} onClick={() => setOpen(true)}>
            {t("dataModels.create")}
          </Button>
        )}
      </Stack>
      {loading && <LinearProgress />}
      {error && <Alert severity="error">{error.message}</Alert>}
      {data?.length === 0 && <Typography color="text.secondary">{t("dataModels.empty")}</Typography>}
      <List>
        {data?.map((m) => (
          <ListItemButton key={m.id} onClick={() => navigate(`/data-models/${m.id}`)}>
            <ListItemText
              primary={m.name}
              secondary={`${t(`dataModels.kind.${m.kind}`)} · ${t(`dataModels.status.${m.status}`)} · ${t("dataModels.revision", { n: m.revision })}`}
              slotProps={{ primary: { dir: "auto" } }}
            />
          </ListItemButton>
        ))}
      </List>
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{t("dataModels.create")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {createError && <Alert severity="error">{createError}</Alert>}
            <TextField label={t("dataModels.name")} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <TextField select label={t("dataModels.kindLabel")} value={kind} onChange={(e) => setKind(e.target.value)}>
              {["conceptual", "logical", "physical"].map((k) => (
                <MenuItem key={k} value={k}>
                  {t(`dataModels.kind.${k}`)}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>{t("dataModels.cancel")}</Button>
          <Button variant="contained" disabled={!name.trim()} onClick={create}>
            {t("dataModels.create")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
