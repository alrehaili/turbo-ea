import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CardMultiPicker, { type PickedCard } from "@/components/CardMultiPicker";
import { api } from "@/api/client";
import type { DmContent, DmInventoryProposal } from "@/types";
import { LOGICAL_TYPES } from "./EntityEditor";
import { buildImportOps, initialChoices, nameClashes, type ImportEntityChoice, type ImportPlan } from "./inventoryImport";

/** The inventory type a data model imports from: business objects and their attributes. */
export const IMPORT_CARD_TYPE = "DataObject";

interface Props {
  open: boolean;
  modelId: string;
  content: DmContent;
  onClose: () => void;
  /** One command for the whole import; resolves true when it was applied. */
  onApply: (plan: ImportPlan) => Promise<boolean>;
}

/**
 * Import from inventory: pick cards, review what each becomes, confirm.
 *
 * Two steps in one component: the shared card picker, then a preview where
 * every entity can be renamed and every attribute card kept or dropped and
 * typed. Nothing is written until Import, and the import is a single command,
 * so one Undo takes all of it back.
 */
export default function ImportFromInventoryDialog({ open, modelId, content, onClose, onApply }: Props) {
  const { t } = useTranslation("diagrams");
  const [choices, setChoices] = useState<ImportEntityChoice[] | null>(null);
  const [addKey, setAddKey] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Bumped on every load and close, so a proposal that lands late is dropped. */
  const generation = useRef(0);
  /**
   * The picker calls `onClose` right after `onChange` on Apply. That close
   * ends the picking step, not the import, so it is swallowed once.
   */
  const picking = useRef(false);

  const close = () => {
    generation.current += 1;
    setChoices(null);
    setError(null);
    setLoading(false);
    onClose();
  };

  const load = async (picked: PickedCard[]) => {
    if (picked.length === 0) return close();
    const mine = ++generation.current;
    setLoading(true);
    setChoices([]);
    try {
      const proposal = await api.post<DmInventoryProposal[]>(`/data-models/${modelId}/inventory-proposal`, {
        card_ids: picked.map((c) => c.id),
      });
      if (generation.current === mine) setChoices(initialChoices(proposal));
    } catch (err) {
      if (generation.current === mine) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (generation.current === mine) setLoading(false);
    }
  };

  if (!open) return null;
  if (choices === null) {
    return (
      <CardMultiPicker
        open
        types={IMPORT_CARD_TYPE}
        value={[]}
        title={t("dataModels.importTitle")}
        helperText={t("dataModels.importPickHelp")}
        onClose={() => {
          if (picking.current) {
            picking.current = false;
            return;
          }
          close();
        }}
        onChange={(_ids, picked) => {
          picking.current = true;
          void load(picked);
        }}
      />
    );
  }

  const clashes = nameClashes(choices, content.entities.map((e) => e.name));
  const linkedTo = (cardId: string) => {
    const tr = content.traces.find((x) => x.card_id === cardId);
    return tr ? content.entities.find((e) => e.id === tr.entity_id)?.name : undefined;
  };
  const update = (i: number, next: Partial<ImportEntityChoice>) =>
    setChoices(choices.map((c, j) => (j === i ? { ...c, ...next } : c)));
  const updateAttr = (i: number, k: number, next: Partial<ImportEntityChoice["attributes"][number]>) =>
    update(i, { attributes: choices[i].attributes.map((a, j) => (j === k ? { ...a, ...next } : a)) });
  const blank = choices.some((c) => !c.name.trim() || c.attributes.some((a) => a.include && !a.name.trim()));
  const ready = choices.length > 0 && clashes.size === 0 && !blank && !saving;

  const apply = async () => {
    setSaving(true);
    const ok = await onApply(buildImportOps(choices, { addKey }));
    setSaving(false);
    if (ok) close();
  };

  return (
    <Dialog open onClose={close} maxWidth="md" fullWidth>
      <DialogTitle>{t("dataModels.importTitle")}</DialogTitle>
      <DialogContent>
        {loading && <LinearProgress />}
        {error && <Alert severity="error">{error}</Alert>}
        <Stack spacing={2} sx={{ mt: 1 }}>
          {choices.length > 0 && (
            <FormControlLabel
              control={<Checkbox checked={addKey} onChange={(e) => setAddKey(e.target.checked)} />}
              label={t("dataModels.importAddKey")}
            />
          )}
          {choices.map((c, i) => {
            const existing = linkedTo(c.cardId);
            return (
              <Box key={c.cardId} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5 }}>
                <TextField
                  size="small"
                  fullWidth
                  label={t("dataModels.importEntityName")}
                  value={c.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                  error={clashes.has(c.cardId) || !c.name.trim()}
                  helperText={clashes.has(c.cardId) ? t("dataModels.importNameTaken") : undefined}
                  slotProps={{ htmlInput: { dir: "auto" } }}
                />
                {existing && (
                  <Alert severity="info" sx={{ mt: 1 }}>
                    {t("dataModels.importAlreadyLinked", { name: existing })}
                  </Alert>
                )}
                {c.attributes.length === 0 ? (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {t("dataModels.importNoAttributes")}
                  </Typography>
                ) : (
                  <Stack spacing={0.5} sx={{ mt: 1 }}>
                    {c.attributes.map((a, k) => (
                      <Stack key={a.cardId} direction="row" spacing={1} alignItems="center">
                        <Checkbox
                          size="small"
                          checked={a.include}
                          onChange={(e) => updateAttr(i, k, { include: e.target.checked })}
                          slotProps={{ input: { "aria-label": t("dataModels.importKeep", { name: a.name }) } }}
                        />
                        <TextField
                          size="small"
                          variant="standard"
                          value={a.name}
                          disabled={!a.include}
                          error={a.include && !a.name.trim()}
                          onChange={(e) => updateAttr(i, k, { name: e.target.value })}
                          slotProps={{ htmlInput: { "aria-label": t("dataModels.attributeName"), dir: "auto" } }}
                          sx={{ flex: 1 }}
                        />
                        <TextField
                          select
                          size="small"
                          variant="standard"
                          value={a.logicalType}
                          disabled={!a.include}
                          onChange={(e) => updateAttr(i, k, { logicalType: e.target.value })}
                          slotProps={{ htmlInput: { "aria-label": t("dataModels.typeOf", { name: a.name }) } }}
                          sx={{ width: 120 }}
                        >
                          {LOGICAL_TYPES.map((lt) => (
                            <MenuItem key={lt} value={lt} dir="ltr">
                              {lt}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Box>
            );
          })}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t("dataModels.cancel")}</Button>
        <Button variant="contained" disabled={!ready} onClick={() => void apply()}>
          {t("dataModels.importApply", { count: choices.length })}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
