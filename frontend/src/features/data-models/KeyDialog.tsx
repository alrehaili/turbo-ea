/**
 * Create or edit a named alternate key: its name and its ordered members.
 *
 * The order is the key's column order, and a foreign key that references the
 * key maps onto its members position by position. So while any relationship
 * references the key its members are locked here (only the name can change):
 * the server would refuse the change as a broken FK mapping, and the way to
 * change them is to repoint those relationships first.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { DmContent, DmKey, DmOp } from "@/types";
import { relationshipsReferencing } from "./keyRefs";

interface Props {
  content: DmContent;
  entityId: string;
  /** The key to edit; omitted to create one. */
  keyToEdit?: DmKey;
  readOnly: boolean;
  onClose: () => void;
  onApply: (ops: DmOp[]) => void;
}

export default function KeyDialog({ content, entityId, keyToEdit, readOnly, onClose, onApply }: Props) {
  const { t } = useTranslation("diagrams");
  const entity = content.entities.find((e) => e.id === entityId);
  const attrs = content.attributes.filter((a) => a.entity_id === entityId).sort((a, b) => a.ordinal - b.ordinal);
  const attrName = (id: string) => content.attributes.find((a) => a.id === id)?.name ?? "";
  const alternates = content.keys.filter((k) => k.entity_id === entityId && k.kind === "alternate");
  const [name, setName] = useState(keyToEdit?.name ?? `AK_${entity?.name ?? ""}_${alternates.length + 1}`);
  const [members, setMembers] = useState<string[]>(keyToEdit?.members ?? []);
  const referencedBy = keyToEdit ? relationshipsReferencing(content, keyToEdit.id) : [];
  const locked = referencedBy.length > 0;
  const available = attrs.filter((a) => !members.includes(a.id));

  const move = (from: number, to: number) => {
    const next = [...members];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    setMembers(next);
  };

  const complete = !readOnly && !!name.trim() && members.length > 0;
  const apply = () => {
    onApply([
      {
        op: "key.set",
        id: keyToEdit?.id ?? crypto.randomUUID(),
        entity_id: entityId,
        kind: "alternate",
        name: name.trim(),
        members,
      },
    ]);
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth disableRestoreFocus>
      <DialogTitle>{keyToEdit ? t("dataModels.editAlternateKey") : t("dataModels.addAlternateKey")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label={t("dataModels.keyName")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            slotProps={{ htmlInput: { dir: "auto" } }}
            autoFocus
          />
          {locked && (
            <Alert severity="info" data-testid="dm-key-locked">
              {t("dataModels.keyMembersLocked", { names: referencedBy.map((r) => r.name).join(", ") })}
            </Alert>
          )}
          <div>
            <Typography variant="subtitle2" id="dm-key-members">
              {t("dataModels.keyMembers")}
            </Typography>
            {members.length === 0 && (
              <Typography variant="body2" color="text.secondary">
                {t("dataModels.keyNoMembers")}
              </Typography>
            )}
            <List dense aria-labelledby="dm-key-members">
              {members.map((m, i) => (
                <ListItem
                  key={m}
                  disableGutters
                  secondaryAction={
                    <Stack direction="row">
                      <IconButton
                        size="small"
                        disabled={locked || i === 0}
                        aria-label={t("dataModels.moveMemberUp", { name: attrName(m) })}
                        onClick={() => move(i, i - 1)}
                      >
                        <MaterialSymbol icon="arrow_upward" size={16} />
                      </IconButton>
                      <IconButton
                        size="small"
                        disabled={locked || i === members.length - 1}
                        aria-label={t("dataModels.moveMemberDown", { name: attrName(m) })}
                        onClick={() => move(i, i + 1)}
                      >
                        <MaterialSymbol icon="arrow_downward" size={16} />
                      </IconButton>
                      <IconButton
                        size="small"
                        disabled={locked}
                        aria-label={t("dataModels.removeMember", { name: attrName(m) })}
                        onClick={() => setMembers(members.filter((x) => x !== m))}
                      >
                        <MaterialSymbol icon="close" size={16} />
                      </IconButton>
                    </Stack>
                  }
                >
                  <ListItemText
                    primary={`${i + 1}. ${attrName(m)}`}
                    slotProps={{ primary: { dir: "auto" } }}
                  />
                </ListItem>
              ))}
            </List>
            {!locked && available.length > 0 && (
              <TextField
                select
                fullWidth
                size="small"
                label={t("dataModels.addKeyMember")}
                value=""
                onChange={(e) => setMembers([...members, e.target.value])}
              >
                {available.map((a) => (
                  <MenuItem key={a.id} value={a.id} dir="auto">
                    {a.name} · {a.logical_type}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </div>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("dataModels.cancel")}</Button>
        <Button variant="contained" disabled={!complete} onClick={apply}>
          {t("dataModels.apply")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
