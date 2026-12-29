/** Asks one department for some building blocks, or changes what it is asked. */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import UserMultiSelect, { type UserOption } from "@/components/UserMultiSelect";
import { useErrorText } from "@/features/govorg-reports/parts";
import CollectorPicker from "@/features/inventory/CollectorPicker";
import { useCollectorDomains } from "@/features/inventory/useCollectorDomains";
import type { CollectionAssignment } from "@/types";

interface Props {
  roundId: string;
  /** Missing for a new one. The department of an existing one is fixed. */
  assignment?: CollectionAssignment;
  /** Building blocks a unit can own. */
  ownable: string[];
  onClose: () => void;
  onSaved: () => void;
}

export default function AssignmentDialog({ roundId, assignment, ownable, onClose, onSaved }: Props) {
  const { t } = useTranslation(["admin", "common"]);
  const errorText = useErrorText();
  const domains = useCollectorDomains();
  const [unit, setUnit] = useState<CardOption | null>(null);
  const [types, setTypes] = useState<string[]>(assignment?.type_keys ?? []);
  const [content, setContent] = useState(assignment?.content ?? "current");
  const [unowned, setUnowned] = useState(assignment?.include_unowned ?? false);
  const [person, setPerson] = useState<UserOption | null>(
    assignment?.contact ? { ...assignment.contact, email: "" } : null,
  );
  const [personName, setPersonName] = useState(assignment?.contact_name ?? "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const labels = new Map(domains.flatMap((d) => d.types.map((type) => [type.key, type.label])));
  const shared = types.filter((key) => !ownable.includes(key));

  const save = async () => {
    setBusy(true);
    setFailure(null);
    const body = {
      type_keys: types,
      content,
      include_unowned: content === "current" && shared.length > 0 && unowned,
      contact_user_id: person?.id ?? null,
      contact_name: person ? null : personName.trim() || null,
    };
    try {
      if (assignment) await api.patch(`/data-collection/assignments/${assignment.id}`, body);
      else
        await api.post(`/data-collection/rounds/${roundId}/assignments`, {
          ...body,
          unit_card_id: unit?.id,
        });
      onSaved();
      onClose();
    } catch (err) {
      setFailure(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle>
        {assignment ? assignment.unit.name : t("dataCollection.addDepartment")}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ mt: 1 }}>
          {failure && <Alert severity="error">{failure}</Alert>}
          {!assignment && (
            <CardPicker
              types="OrganizationalUnit"
              hierarchy
              label={t("dataCollection.department")}
              value={unit}
              onChange={setUnit}
              helperText={t("dataCollection.departmentHelp")}
            />
          )}
          <CollectorPicker
            domains={domains}
            chosen={types}
            onChange={setTypes}
            disabled={busy}
            title={t("dataCollection.blocks")}
            hint={t("dataCollection.blocksHelp")}
            placeholder=""
          />
          <TextField
            select
            label={t("dataCollection.content")}
            value={content}
            onChange={(e) => setContent(e.target.value as CollectionAssignment["content"])}
          >
            <MenuItem value="current">{t("dataCollection.contentCurrent")}</MenuItem>
            <MenuItem value="blank">{t("dataCollection.contentBlank")}</MenuItem>
          </TextField>
          {content === "current" && shared.length > 0 && (
            <Stack>
              <Typography variant="body2" color="text.secondary">
                {t("dataCollection.unownedHelp", {
                  types: shared.map((key) => labels.get(key) ?? key).join(", "),
                })}
              </Typography>
              <FormControlLabel
                control={<Checkbox checked={unowned} onChange={(e) => setUnowned(e.target.checked)} />}
                label={t("dataCollection.unowned")}
              />
            </Stack>
          )}
          <UserMultiSelect
            label={t("dataCollection.contact")}
            value={person ? [person] : []}
            // One person: the last one chosen replaces the one before.
            onChange={(users) => setPerson(users[users.length - 1] ?? null)}
          />
          {!person && (
            <TextField
              label={t("dataCollection.contactName")}
              helperText={t("dataCollection.contactNameHelp")}
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 200 } }}
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          {t("common:actions.cancel")}
        </Button>
        <Button
          variant="contained"
          onClick={() => void save()}
          disabled={busy || types.length === 0 || (!assignment && !unit)}
        >
          {t(assignment ? "common:actions.save" : "common:actions.add")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
