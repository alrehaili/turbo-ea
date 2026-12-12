/**
 * Who may open one data model: Open (everyone whose role can use data models)
 * or Restricted (its owner, the people listed here at View or Edit, and
 * administrators). Shown to the model's owner and to administrators only; only
 * an administrator changes the owner.
 */
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Select from "@mui/material/Select";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import UserMultiSelect, { fetchUserOptions, type UserOption } from "@/components/UserMultiSelect";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmAccess, DmAccessMode, DmShareLevel } from "@/types";

interface Props {
  modelId: string;
  modelName: string;
  open: boolean;
  onClose: () => void;
  /** Called with the saved access mode, so the caller can update its badge. */
  onSaved?: (access: DmAccessMode) => void;
}

interface Row {
  user_id: string;
  display_name: string;
  level: DmShareLevel;
}

export default function ShareModelDialog({ modelId, modelName, open, onClose, onSaved }: Props) {
  const { t } = useTranslation("diagrams");
  // Re-read on every opening: someone else may have changed the list since.
  const [openings, setOpenings] = useState(0);
  useEffect(() => {
    if (open) setOpenings((n) => n + 1);
  }, [open]);
  const current = useApiQuery<DmAccess>(open ? `/data-models/${modelId}/access` : null, {
    refetchKey: openings,
    keepPreviousData: false,
  });
  const [mode, setMode] = useState<DmAccessMode>("open");
  const [rows, setRows] = useState<Row[]>([]);
  const [owner, setOwner] = useState<UserOption | null>(null);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start from what the server holds each time the dialog opens.
  useEffect(() => {
    const d = current.data;
    if (!open || !d) return;
    setMode(d.access);
    setRows(d.shares.map((s) => ({ ...s })));
    setOwner(d.owner ? { id: d.owner.id, display_name: d.owner.display_name, email: "" } : null);
    setError(null);
  }, [open, current.data]);

  const canChangeOwner = current.data?.can_change_owner === true;
  useEffect(() => {
    if (!open || !canChangeOwner) return;
    let live = true;
    void fetchUserOptions().then((list) => {
      if (live) setUsers(list);
    });
    return () => {
      live = false;
    };
  }, [open, canChangeOwner]);

  const listed = useMemo(() => new Set(rows.map((r) => r.user_id)), [rows]);

  const add = (picked: UserOption[]) => {
    const fresh = picked.filter((u) => !listed.has(u.id) && u.id !== owner?.id);
    if (fresh.length === 0) return;
    setRows((prev) => [
      ...prev,
      ...fresh.map((u) => ({ user_id: u.id, display_name: u.display_name, level: "view" as const })),
    ]);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const ownerChanged = canChangeOwner && (owner?.id ?? null) !== (current.data?.owner?.id ?? null);
      await api.put<DmAccess>(`/data-models/${modelId}/access`, {
        access: mode,
        shares: rows.filter((r) => r.user_id !== owner?.id).map(({ user_id, level }) => ({ user_id, level })),
        ...(ownerChanged ? { change_owner: true, owner_id: owner?.id ?? null } : {}),
      });
      onSaved?.(mode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth disableRestoreFocus>
      <DialogTitle>
        {t("dataModels.share.title")}
        <Typography variant="body2" color="text.secondary" dir="auto" noWrap>
          {modelName}
        </Typography>
      </DialogTitle>
      <DialogContent>
        {current.loading && !current.data && (
          <Stack alignItems="center" sx={{ py: 3 }}>
            <CircularProgress size={28} aria-label={t("dataModels.share.loading")} />
          </Stack>
        )}
        {current.error && <Alert severity="error">{current.error.message}</Alert>}
        {current.data && (
          <Stack spacing={2.5} sx={{ pt: 1 }}>
            <RadioGroup
              value={mode}
              onChange={(e) => setMode(e.target.value as DmAccessMode)}
              aria-label={t("dataModels.share.accessLabel")}
            >
              <FormControlLabel
                value="open"
                control={<Radio />}
                label={
                  <ListItemText
                    primary={t("dataModels.share.open")}
                    secondary={t("dataModels.share.openHelp")}
                  />
                }
              />
              <FormControlLabel
                value="restricted"
                control={<Radio />}
                label={
                  <ListItemText
                    primary={t("dataModels.share.restricted")}
                    secondary={t("dataModels.share.restrictedHelp")}
                  />
                }
              />
            </RadioGroup>

            {canChangeOwner ? (
              <Autocomplete
                options={users}
                value={owner}
                onChange={(_e, v) => setOwner(v)}
                getOptionLabel={(o) => o.display_name}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                renderInput={(params) => <TextField {...params} label={t("dataModels.share.owner")} size="small" />}
              />
            ) : (
              <Typography variant="body2">
                {t("dataModels.share.ownerIs", { name: owner?.display_name || t("dataModels.share.noOwner") })}
              </Typography>
            )}

            <div>
              <Typography variant="subtitle2" gutterBottom>
                {t("dataModels.share.people")}
              </Typography>
              {mode === "open" && rows.length > 0 && (
                <Alert severity="info" sx={{ mb: 1 }}>
                  {t("dataModels.share.openKeepsList")}
                </Alert>
              )}
              <UserMultiSelect
                value={[]}
                onChange={add}
                label={t("dataModels.share.addPeople")}
                excludeIds={[...listed, ...(owner ? [owner.id] : [])]}
              />
              {rows.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  {t("dataModels.share.nobody")}
                </Typography>
              ) : (
                <List dense aria-label={t("dataModels.share.people")}>
                  {rows.map((r) => (
                    <ListItem
                      key={r.user_id}
                      disableGutters
                      secondaryAction={
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Select
                            size="small"
                            value={r.level}
                            inputProps={{ "aria-label": t("dataModels.share.levelFor", { name: r.display_name }) }}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.user_id === r.user_id ? { ...x, level: e.target.value as DmShareLevel } : x,
                                ),
                              )
                            }
                          >
                            <MenuItem value="view">{t("dataModels.share.level.view")}</MenuItem>
                            <MenuItem value="edit">{t("dataModels.share.level.edit")}</MenuItem>
                          </Select>
                          <Tooltip title={t("dataModels.share.remove", { name: r.display_name })}>
                            <IconButton
                              size="small"
                              aria-label={t("dataModels.share.remove", { name: r.display_name })}
                              onClick={() => setRows((prev) => prev.filter((x) => x.user_id !== r.user_id))}
                            >
                              <MaterialSymbol icon="close" size={18} />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      }
                    >
                      <ListItemText primary={r.display_name} sx={{ pe: 22 }} />
                    </ListItem>
                  ))}
                </List>
              )}
              <Typography variant="caption" color="text.secondary">
                {t("dataModels.share.ceiling")}
              </Typography>
            </div>
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          {t("dataModels.cancel")}
        </Button>
        <Button variant="contained" onClick={() => void save()} disabled={saving || !current.data}>
          {t("dataModels.share.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
