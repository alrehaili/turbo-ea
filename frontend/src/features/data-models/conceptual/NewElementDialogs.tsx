/**
 * Naming a concept or a group while it is created, instead of drawing one
 * called "Concept 3" to be renamed later.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { DmContent } from "@/types";

export interface NewConcept {
  name: string;
  definition: string | null;
  group_id: string | null;
}

export interface NewGroup {
  name: string;
  /** Concepts that move into the group. */
  members: string[];
}

interface Props<T> {
  content: DmContent;
  onClose: () => void;
  /** Resolves to whether it was saved; the dialog stays open with its text when not. */
  onCreate: (value: T) => Promise<boolean>;
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export function NewConceptDialog({ content, onClose, onCreate }: Props<NewConcept>) {
  const { t } = useTranslation("diagrams");
  const [name, setName] = useState("");
  const [definition, setDefinition] = useState("");
  const [group, setGroup] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const taken = !!name.trim() && content.entities.some((e) => sameName(e.name, name));
  const submit = async () => {
    if (!name.trim() || taken || busy) return;
    setBusy(true);
    setFailed(false);
    const saved = await onCreate({ name: name.trim(), definition: definition.trim() || null, group_id: group || null });
    setBusy(false);
    if (saved) onClose();
    else setFailed(true);
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <DialogTitle>{t("dataModels.conceptual.newConcept")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{t("dataModels.newElement.conceptHelp")}</Typography>
          <Stack spacing={2}>
            <TextField autoFocus required label={t("dataModels.conceptual.name")} value={name} onChange={(e) => setName(e.target.value)}
              error={taken} helperText={taken ? t("dataModels.newElement.sameName") : undefined} slotProps={{ htmlInput: { dir: "auto", maxLength: 300 } }} />
            <TextField multiline minRows={2} label={t("dataModels.conceptual.definition")} value={definition} onChange={(e) => setDefinition(e.target.value)}
              slotProps={{ htmlInput: { dir: "auto" } }} />
            {!!content.groups?.length && (
              <TextField select label={t("dataModels.conceptual.group")} value={group} onChange={(e) => setGroup(e.target.value)}
                slotProps={{ select: { displayEmpty: true } }}>
                <MenuItem value="">{t("dataModels.conceptual.ungrouped")}</MenuItem>
                {content.groups.map((g) => <MenuItem key={g.id} value={g.id} dir="auto">{g.name}</MenuItem>)}
              </TextField>
            )}
          </Stack>
          {failed && <Alert severity="error" sx={{ mt: 2 }}>{t("dataModels.newElement.failed")}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={onClose}>{t("dataModels.cancel")}</Button>
          <Button type="submit" variant="contained" loading={busy} disabled={!name.trim() || taken}>{t("dataModels.newElement.createConcept")}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export function NewGroupDialog({ content, onClose, onCreate }: Props<NewGroup>) {
  const { t } = useTranslation("diagrams");
  const [name, setName] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const taken = !!name.trim() && !!content.groups?.some((g) => sameName(g.name, name));
  const free = content.entities.filter((e) => !e.group_id);
  const submit = async () => {
    if (!name.trim() || taken || busy) return;
    setBusy(true);
    setFailed(false);
    const saved = await onCreate({ name: name.trim(), members });
    setBusy(false);
    if (saved) onClose();
    else setFailed(true);
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <DialogTitle>{t("dataModels.conceptual.newGroup")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{t("dataModels.newElement.groupHelp")}</Typography>
          <Stack spacing={2}>
            <TextField autoFocus required label={t("dataModels.conceptual.name")} value={name} onChange={(e) => setName(e.target.value)}
              error={taken} helperText={taken ? t("dataModels.newElement.sameGroupName") : undefined} slotProps={{ htmlInput: { dir: "auto", maxLength: 300 } }} />
            {free.length > 0 && (
              <TextField select label={t("dataModels.newElement.members")} value={members}
                onChange={(e) => setMembers(e.target.value as unknown as string[])}
                slotProps={{ select: { multiple: true, displayEmpty: true, renderValue: (ids) => (ids as string[]).length
                  ? free.filter((e) => (ids as string[]).includes(e.id)).map((e) => e.name).join(t("dataModels.list.separator"))
                  : t("dataModels.newElement.noMembers") } }}>
                {free.map((e) => (
                  <MenuItem key={e.id} value={e.id} dense>
                    <Checkbox size="small" checked={members.includes(e.id)} />
                    <ListItemText primary={e.name} slotProps={{ primary: { dir: "auto" } }} />
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Stack>
          {failed && <Alert severity="error" sx={{ mt: 2 }}>{t("dataModels.newElement.failed")}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={onClose}>{t("dataModels.cancel")}</Button>
          <Button type="submit" variant="contained" loading={busy} disabled={!name.trim() || taken}>{t("dataModels.newElement.createGroup")}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
