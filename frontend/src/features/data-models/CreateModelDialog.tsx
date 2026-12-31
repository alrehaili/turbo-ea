/**
 * New data model, in two steps: what you want to do (four starting paths),
 * then what the model is called and where its content comes from. Discovering
 * a database leaves for the catalog explorer, which saves its own draft.
 */
import { useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormLabel from "@mui/material/FormLabel";
import MenuItem from "@mui/material/MenuItem";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { DmModelSummary, DmRoles } from "@/types";
import DatabaseFields from "./DatabaseFields";
import { START_FROM_INVENTORY, START_PARAM } from "./startParam";
import ModelStartPaths, { type StartPath } from "./ModelStartPaths";

interface Props {
  /** The step to open on: a path picked on the empty page, or none. */
  initialPath?: DmModelSummary["kind"] | null;
  canDiscover: boolean;
  onClose: () => void;
}

export default function CreateModelDialog({ initialPath = null, canDiscover, onClose }: Props) {
  const { t } = useTranslation("diagrams");
  const navigate = useNavigate();
  const [kind, setKind] = useState(initialPath);
  const [from, setFrom] = useState<"inventory" | "empty">("inventory");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [state, setState] = useState("none");
  const [engine, setEngine] = useState("");
  const [database, setDatabase] = useState("");
  const [scopeCard, setScopeCard] = useState<CardOption | null>(null);
  const roles = useApiQuery<DmRoles>(kind === "conceptual" ? "/data-models/roles" : null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (path: StartPath) => {
    if (path === "discover") navigate("/data-models/explore");
    else setKind(path);
  };

  const create = async () => {
    if (creating || !kind) return;
    setCreating(true);
    setError(null);
    try {
      const m = await api.post<DmModelSummary>("/data-models", {
        name: name.trim(),
        kind,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(state !== "none" ? { architecture_state: state } : {}),
        ...(kind === "conceptual" && scopeCard ? { scope_card_id: scopeCard.id } : {}),
        ...(kind === "physical" && engine.trim() ? { database_engine: engine.trim() } : {}),
        ...(kind === "physical" && database.trim() ? { database_name: database.trim() } : {}),
      });
      navigate(`/data-models/${m.id}${from === "inventory" ? `?${START_PARAM}=${START_FROM_INVENTORY}` : ""}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

  if (!kind) {
    return (
      <Dialog open onClose={onClose} maxWidth="md" fullWidth>
        <DialogTitle>{t("dataModels.start.title")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t("dataModels.start.intro")}
          </Typography>
          <ModelStartPaths onPick={pick} canDiscover={canDiscover} />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{t("dataModels.cancel")}</Button>
        </DialogActions>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t(`dataModels.start.${kind}.create`)}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {t(`dataModels.start.${kind}.purpose`)}
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label={t("dataModels.name")} value={name} onChange={(e) => setName(e.target.value)} autoFocus slotProps={{ htmlInput: { dir: "auto" } }} />
          <TextField
            multiline
            minRows={2}
            label={t("common:labels.description")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            slotProps={{ htmlInput: { dir: "auto" } }}
          />
          {kind === "conceptual" && !!roles.data?.domain_types?.length && (
            <CardPicker value={scopeCard} onChange={setScopeCard} types={roles.data.domain_types} label={t("dataModels.conceptual.scope")} enabled />
          )}
          {kind === "physical" && <DatabaseFields engine={engine} database={database} onEngine={setEngine} onDatabase={setDatabase} />}
          <TextField select label={t("dataModels.setup.architectureState")} value={state} onChange={(e) => setState(e.target.value)}>
            {["none", "current", "target", "transition"].map((s) => (
              <MenuItem key={s} value={s}>
                {t(`dataModels.setup.states.${s}`)}
              </MenuItem>
            ))}
          </TextField>
          <FormControl>
            <FormLabel id="dm-start-from">{t("dataModels.start.from")}</FormLabel>
            <RadioGroup aria-labelledby="dm-start-from" value={from} onChange={(e) => setFrom(e.target.value as typeof from)}>
              <FormControlLabel value="inventory" control={<Radio size="small" />} label={t(`dataModels.start.${kind}.fromInventory`)} />
              <FormControlLabel value="empty" control={<Radio size="small" />} label={t(`dataModels.start.${kind}.fromEmpty`)} />
            </RadioGroup>
          </FormControl>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setKind(null)}>{t("dataModels.start.back")}</Button>
        <Button onClick={onClose}>{t("dataModels.cancel")}</Button>
        <Button variant="contained" disabled={!name.trim() || creating} onClick={() => void create()}>
          {t("dataModels.start.submit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
