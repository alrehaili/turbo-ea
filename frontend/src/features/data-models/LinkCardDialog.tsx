import { useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import type { DmOp } from "@/types";

/** Mirrors ``semantic.TRACE_KINDS`` on the server. */
export const TRACE_KINDS = ["realizes_concept", "described_by", "stored_in"] as const;

interface Props {
  open: boolean;
  entityId: string;
  /** Cards this entity is already linked to, left out of the picker. */
  linkedCardIds: string[];
  onClose: () => void;
  onApply: (ops: DmOp[]) => void;
}

/** Link an entity to an existing inventory card: a trace, never a copy. */
export default function LinkCardDialog({ open, entityId, linkedCardIds, onClose, onApply }: Props) {
  const { t } = useTranslation("diagrams");
  const [card, setCard] = useState<CardOption | null>(null);
  const [kind, setKind] = useState<string>("realizes_concept");
  const [rationale, setRationale] = useState("");

  const apply = () => {
    if (!card) return;
    onApply([
      {
        op: "trace.create",
        entity_id: entityId,
        card_id: card.id,
        mapping_kind: kind,
        rationale: rationale.trim() || null,
      },
    ]);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth disableRestoreFocus>
      <DialogTitle>{t("dataModels.linkToCard")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <CardPicker
            value={card}
            onChange={setCard}
            excludeIds={linkedCardIds}
            label={t("dataModels.card")}
            enabled={open}
            autoFocus
          />
          <TextField select label={t("dataModels.mappingKind")} value={kind} onChange={(e) => setKind(e.target.value)}>
            {TRACE_KINDS.map((k) => (
              <MenuItem key={k} value={k}>
                {t(`dataModels.traceKind.${k}`)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label={t("dataModels.rationale")}
            value={rationale}
            onChange={(e) => setRationale(e.target.value)}
            multiline
            minRows={2}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("dataModels.cancel")}</Button>
        <Button variant="contained" disabled={!card} onClick={apply}>
          {t("dataModels.link")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
