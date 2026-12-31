import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { api } from "@/api/client";
import LinkedCardsField from "./LinkedCardsField";
import type { DiagramNotation } from "@/types";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Card IDs to pre-link the new diagram to (e.g., a selected initiative). */
  initialCardIds?: string[];
  /** Default `true` — navigate to `/diagrams/{id}/edit` after creation. */
  navigateOnCreate?: boolean;
  /** Called with the new diagram ID after successful creation. */
  onCreated?: (diagramId: string) => void;
}

export default function CreateDiagramDialog({
  open,
  onClose,
  initialCardIds,
  navigateOnCreate = true,
  onCreated,
}: Props) {
  const { t } = useTranslation(["diagrams", "common"]);
  const navigate = useNavigate();
  // A new diagram starts in standard notation unless ArchiMate is picked here;
  // the choice is stamped onto the diagram's `data.notation`, the only place a
  // diagram's notation is read from.
  const [notation, setNotation] = useState<DiagramNotation>("standard");

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [cardIds, setCardIds] = useState<string[]>(initialCardIds ?? []);
  const [submitting, setSubmitting] = useState(false);

  // Reset form whenever the dialog (re)opens, seeded with `initialCardIds`.
  useEffect(() => {
    if (open) {
      setName("");
      setDescription("");
      setCardIds(initialCardIds ?? []);
      setNotation("standard");
    }
  }, [open, initialCardIds]);

  const handleCreate = async () => {
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const created = await api.post<{ id: string }>("/diagrams", {
        name: name.trim(),
        description: description.trim() || undefined,
        card_ids: cardIds.length > 0 ? cardIds : undefined,
        data: { notation },
      });
      onCreated?.(created.id);
      onClose();
      if (navigateOnCreate) {
        navigate(`/diagrams/${created.id}/edit`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("gallery.newDiagram")}</DialogTitle>
      <DialogContent>
        <TextField
          fullWidth
          label={t("common:labels.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          sx={{ mt: 1, mb: 2 }}
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter" && name.trim()) handleCreate();
          }}
        />
        <TextField
          fullWidth
          label={t("common:labels.description")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          multiline
          rows={2}
          sx={{ mb: 2 }}
        />
        <TextField
          select
          fullWidth
          label={t("gallery.notation.label")}
          value={notation}
          onChange={(e) => setNotation(e.target.value as DiagramNotation)}
          helperText={t("gallery.notation.helperText")}
          sx={{ mb: 2 }}
        >
          <MenuItem value="standard">{t("gallery.notation.standard")}</MenuItem>
          <MenuItem value="archimate">{t("gallery.notation.archimate")}</MenuItem>
        </TextField>
        <LinkedCardsField value={cardIds} onChange={setCardIds} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
        <Button
          variant="contained"
          onClick={handleCreate}
          disabled={!name.trim() || submitting}
        >
          {t("common:actions.create")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
