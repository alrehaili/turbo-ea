/**
 * Register a concept that only this model knows in the inventory: a new card
 * with its name and definition, linked back to the concept. Cards that already
 * carry the name are offered first, so registering does not make a duplicate.
 * Nothing is created before the person confirms.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { searchRank } from "@/lib/searchRank";
import type { Card, CardListResponse, DmOp } from "@/types";
import { errorText } from "../workspace/commandErrors";

interface Props {
  concept: { id: string; name: string; definition: string | null };
  /** Card types that may stand for a concept. */
  conceptTypes: string[];
  onRun: (ops: DmOp[]) => Promise<boolean>;
  onClose: () => void;
}

export default function RegisterConceptDialog({ concept, conceptTypes, onRun, onClose }: Props) {
  const { t } = useTranslation("diagrams");
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const options = conceptTypes.flatMap((key) => types.filter((ct) => ct.key === key && !ct.is_hidden));
  const [chosen, setChosen] = useState("");
  const type = chosen || options[0]?.key || "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Created, but the link to it was refused: do not create a second one. */
  const [created, setCreated] = useState<string | null>(null);
  const params = new URLSearchParams({ type, search: concept.name, page_size: "5" });
  const found = useApiQuery<CardListResponse>(type ? `/cards?${params}` : null, { keepPreviousData: false });
  const similar = (found.data?.items ?? []).filter((c) => searchRank(c.name, concept.name) >= 0);

  const link = async (cardId: string) => {
    const saved = await onRun([{ op: "trace.create", entity_id: concept.id, card_id: cardId, mapping_kind: "realizes_concept" }]);
    if (saved) onClose();
    else setError(t("dataModels.register.linkFailed"));
  };
  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const register = () =>
    act(async () => {
      let id = created;
      if (!id) {
        const card = await api.post<Card>("/cards", { type, name: concept.name, description: concept.definition });
        id = card.id;
        setCreated(id);
      }
      await link(id);
    });

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("dataModels.register.title", { name: concept.name })}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">{t("dataModels.register.help")}</Typography>
          {options.length > 1 && (
            <TextField select label={t("dataModels.conceptual.cardType")} value={type} disabled={busy || !!created} onChange={(e) => setChosen(e.target.value)}>
              {options.map((ct) => <MenuItem key={ct.key} value={ct.key}>{typeLabel(ct)}</MenuItem>)}
            </TextField>
          )}
          {found.loading && <LinearProgress />}
          {similar.length > 0 && !created && (
            <Alert severity="warning" sx={{ "& .MuiAlert-message": { flex: 1, minWidth: 0 } }}>
              <Typography variant="body2">{t("dataModels.register.similar")}</Typography>
              {similar.map((c) => (
                <Stack key={c.id} direction="row" alignItems="center" spacing={1}>
                  <Typography variant="body2" dir="auto" sx={{ flex: 1, fontWeight: 600 }}>{c.name}</Typography>
                  <Button size="small" disabled={busy} aria-label={t("dataModels.register.useNamed", { name: c.name })} onClick={() => void act(() => link(c.id))}>
                    {t("dataModels.register.use")}
                  </Button>
                </Stack>
              ))}
            </Alert>
          )}
          {!concept.definition && <Alert severity="info">{t("dataModels.register.noDefinition")}</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>{t("dataModels.cancel")}</Button>
        <Button variant="contained" loading={busy} disabled={!type || found.loading} onClick={() => void register()}>
          {t(created ? "dataModels.register.retryLink" : "dataModels.register.submit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
