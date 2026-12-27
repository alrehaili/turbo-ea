/** One governance step: the fields it needs, the request, and the rule it broke. */
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import { DateField } from "@/components/DateField";
import UserMultiSelect, { type UserOption } from "@/components/UserMultiSelect";
import { useErrorText } from "@/hooks/useErrorText";

export interface ActionField {
  key: string;
  label: string;
  kind: "text" | "long" | "date" | "choice" | "user" | "card";
  required?: boolean;
  initial?: string;
  help?: string;
  /** For a choice. An empty value means nothing is chosen. */
  options?: { value: string; label: string }[];
  /** For a card. */
  type?: string;
}
export interface Action {
  title: string;
  help?: string;
  fields: ActionField[];
  confirm?: string;
  /** Receives the filled fields; an empty one is `null`. */
  run: (values: Record<string, string | null>) => Promise<unknown>;
}

export default function ActionDialog({
  action,
  onClose,
  onDone,
  disableRestoreFocus,
}: {
  action: Action;
  onClose: () => void;
  onDone: () => void;
  disableRestoreFocus?: boolean;
}) {
  const { t } = useTranslation("common");
  const errorText = useErrorText();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(action.fields.map((f) => [f.key, f.initial ?? ""])),
  );
  const [picked, setPicked] = useState<Record<string, CardOption | UserOption | null>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const set = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));
  const pick = (key: string, option: CardOption | UserOption | null) => {
    setPicked((p) => ({ ...p, [key]: option }));
    set(key, option?.id ?? "");
  };
  const incomplete = action.fields.some((f) => f.required && !values[f.key].trim());

  const run = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await action.run(
        Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim() || null])),
      );
      onDone();
      onClose();
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const field = (f: ActionField): ReactNode => {
    if (f.kind === "card")
      return (
        <CardPicker
          key={f.key}
          types={f.type}
          label={f.label}
          value={(picked[f.key] as CardOption) ?? null}
          onChange={(card) => pick(f.key, card)}
        />
      );
    if (f.kind === "user")
      return (
        <UserMultiSelect
          key={f.key}
          label={f.label}
          value={picked[f.key] ? [picked[f.key] as UserOption] : []}
          // One person: the last one chosen replaces the one before.
          onChange={(users) => pick(f.key, users[users.length - 1] ?? null)}
        />
      );
    const common = { label: f.label, required: f.required, helperText: f.help, value: values[f.key] };
    if (f.kind === "date") return <DateField key={f.key} {...common} onChange={(v) => set(f.key, v)} />;
    return (
      <TextField
        key={f.key}
        {...common}
        select={f.kind === "choice"}
        multiline={f.kind === "long"}
        minRows={f.kind === "long" ? 2 : undefined}
        onChange={(e) => set(f.key, e.target.value)}
      >
        {f.options?.map((o) => (
          <MenuItem key={o.value} value={o.value}>
            {o.label}
          </MenuItem>
        ))}
      </TextField>
    );
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" disableRestoreFocus={disableRestoreFocus}>
      <DialogTitle>{action.title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {failure && <Alert severity="error">{failure}</Alert>}
          {action.help && (
            <Typography variant="body2" color="text.secondary">
              {action.help}
            </Typography>
          )}
          {action.fields.map(field)}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("actions.cancel")}</Button>
        <Button variant="contained" onClick={run} disabled={busy || incomplete}>
          {action.confirm ?? t("actions.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
