/**
 * The designer's side of the link between a model and its Data Model card:
 * the state chip (a menu for people who may change it) and the card, opened
 * in the inventory, or the way to link one.
 */
import { useState } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { useAuthContext } from "@/hooks/AuthContext";
import { useMetamodel } from "@/hooks/useMetamodel";
import type { DmModelSummary } from "@/types";
import ModelStateChip from "./ModelStateChip";
import { MODEL_CARD_TYPE } from "./modelCard";

const STATES = ["none", "current", "target", "transition"] as const;

export default function ModelCardControl({
  model,
  canEdit,
  onChanged,
}: {
  model: DmModelSummary;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const { t } = useTranslation("diagrams");
  const { user } = useAuthContext();
  const { getType } = useMetamodel();
  const type = getType(MODEL_CARD_TYPE);
  const hasCardType = !!type && !type.is_hidden;
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<CardOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Declaring an observed model a design, or changing a published model's
  // state, is an approval (the server checks the same).
  const approves = !!(user?.permissions?.["*"] || user?.permissions?.["data_models.publish"]);
  const needsApproval = model.architecture_state === "observed" || !!model.published_revision;
  const canSetState = canEdit && (approves || !needsApproval);

  const run = async (request: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await request();
      setOpen(false);
      setPicked(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setOpen(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ModelStateChip
        model={model}
        {...(canSetState
          ? { onClick: (e: React.MouseEvent<HTMLElement>) => setMenu(e.currentTarget), "aria-haspopup": "menu" as const }
          : {})}
      />
      <Menu open={!!menu} anchorEl={menu} onClose={() => setMenu(null)}>
        {STATES.map((s) => (
          <MenuItem
            key={s}
            selected={s === model.architecture_state}
            onClick={() => {
              setMenu(null);
              if (s !== model.architecture_state) {
                void run(() => api.patch(`/data-models/${model.id}`, { architecture_state: s }));
              }
            }}
          >
            {t(`dataModels.setup.states.${s}`)}
          </MenuItem>
        ))}
      </Menu>
      {model.card ? (
        <Tooltip title={t("dataModels.cardLink.openCard")}>
          <Chip
            size="small"
            clickable
            component={RouterLink}
            to={`/cards/${model.card.id}`}
            icon={<MaterialSymbol icon="badge" size={16} />}
            label={t("dataModels.cardLink.card")}
            {...(canEdit ? { onDelete: (e: React.SyntheticEvent) => { e.preventDefault(); setOpen(true); } } : {})}
            deleteIcon={
              <span title={t("dataModels.cardLink.unlink")}>
                <MaterialSymbol icon="link_off" size={16} />
              </span>
            }
          />
        </Tooltip>
      ) : (
        canEdit && hasCardType && (
          <Button size="small" startIcon={<MaterialSymbol icon="add_link" size={18} />} onClick={() => setOpen(true)}>
            {t("dataModels.cardLink.link")}
          </Button>
        )
      )}
      <Dialog open={open} onClose={() => { setOpen(false); setError(null); }} maxWidth="xs" fullWidth>
        <DialogTitle>{t(model.card ? "dataModels.cardLink.unlink" : "dataModels.cardLink.link")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
            <Typography variant="body2">
              {t(model.card ? "dataModels.cardLink.unlinkHelp" : "dataModels.cardLink.linkHelp")}
            </Typography>
            {!model.card && (
              <CardPicker
                value={picked}
                onChange={setPicked}
                types={MODEL_CARD_TYPE}
                label={t("dataModels.cardLink.card")}
                enabled={open}
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap" }}>
          <Button disabled={busy} onClick={() => { setOpen(false); setError(null); }}>{t("dataModels.cancel")}</Button>
          {model.card ? (
            <Button disabled={busy} onClick={() => void run(() => api.delete(`/data-models/${model.id}/card`))}>
              {t("dataModels.cardLink.unlink")}
            </Button>
          ) : (
            <>
              <Button disabled={busy} onClick={() => void run(() => api.put(`/data-models/${model.id}/card`, { card_id: null }))}>
                {t("dataModels.cardLink.createCard")}
              </Button>
              <Button
                variant="contained"
                disabled={busy || !picked}
                onClick={() => void run(() => api.put(`/data-models/${model.id}/card`, { card_id: picked?.id }))}
              >
                {t("dataModels.cardLink.linkSelected")}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}
