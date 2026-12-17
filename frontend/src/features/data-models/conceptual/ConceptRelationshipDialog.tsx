import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Typography,
  Switch,
  TextField,
} from "@mui/material";
import type { DmConceptRelationship, DmContent, DmOp, DmRoles } from "@/types";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel } from "@/hooks/useResolveLabel";
import { useApiQuery } from "@/hooks/useApiQuery";
import {
  CARDINALITY_VALUES,
  cardinalityAllowed,
  emptyForm,
  endOptions,
  formFromRelationship,
  formProblems,
  relationshipOps,
  type RelationshipForm,
} from "./relationshipForm";

export default function ConceptRelationshipDialog({
  content,
  existing,
  initialSource = "",
  onClose,
  onApply,
}: {
  content: DmContent;
  existing: DmConceptRelationship | null;
  initialSource?: string;
  onClose: () => void;
  onApply: (ops: DmOp[]) => Promise<boolean>;
}) {
  const { t } = useTranslation("diagrams");
  const { relationTypes } = useMetamodel();
  const relationLabel = useRelationLabel();
  const roles = useApiQuery<DmRoles>("/data-models/roles");
  const [form, setForm] = useState(() => (existing ? formFromRelationship(existing) : emptyForm(endOptions(content).some((o) => o.key === initialSource) ? initialSource : "")));
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof RelationshipForm>(key: K, value: RelationshipForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const options = endOptions(content);
  const sourceName = options.find((o) => o.key === form.source)?.label ?? t("dataModels.conceptualUx.chooseSource");
  const targetName = options.find((o) => o.key === form.target)?.label ?? t("dataModels.conceptualUx.chooseTarget");
  const apply = async () => {
    if (busy || formProblems(form, content).length) return;
    const ops = relationshipOps(form, existing, () => crypto.randomUUID());
    if (!ops.length) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      if (await onApply(ops)) onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {t(existing ? "dataModels.conceptual.editRelationship" : "dataModels.conceptual.addRelationship")}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {existing?.origin === "inventory" && (
            <Alert severity="info">{t("dataModels.conceptual.fromInventory")}</Alert>
          )}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          {(["source", "target"] as const).map((side) => (
            <TextField
              key={side}
              fullWidth
              select
              autoFocus={!existing && (form.source ? side === "target" : side === "source")}
              label={t(`dataModels.conceptual.${side}`)}
              value={form[side]}
              disabled={busy || existing?.origin === "inventory"}
              onChange={(e) => set(side, e.target.value)}
            >
              {options.map((o) => (
                <MenuItem key={o.key} value={o.key} dir="auto">
                  {o.label}
                </MenuItem>
              ))}
            </TextField>
          ))}
          </Stack>
          <TextField
            label={t("dataModels.conceptualUx.verb")}
            helperText={t("dataModels.conceptualUx.verbHelp")}
            value={form.name}
            disabled={busy}
            onChange={(e) => set("name", e.target.value)}
            autoFocus={!!existing}
          />
          <TextField
            label={t("dataModels.conceptualUx.reverseVerb")}
            helperText={t("dataModels.conceptualUx.reverseHelp")}
            value={form.reverseName}
            disabled={busy}
            onChange={(e) => set("reverseName", e.target.value)}
          />
          <Alert severity="info" icon={false}>
            <Typography variant="caption">{t("dataModels.conceptualUx.preview")}</Typography>
            <Typography variant="body2" dir="auto" data-testid="concept-relationship-preview">{sourceName} {form.directed ? "→" : "↔"} {form.name.trim() || t("dataModels.conceptualUx.chooseVerb")} {form.directed ? "→" : "↔"} {targetName}</Typography>
            {form.reverseName.trim() && <Typography variant="body2" dir="auto">{targetName} {form.directed ? "→" : "↔"} {form.reverseName.trim()} {form.directed ? "→" : "↔"} {sourceName}</Typography>}
          </Alert>
          {existing?.origin !== "inventory" && (
            <TextField
              select
              label={t("dataModels.conceptual.relationType")}
              value={form.relationType ?? ""}
              disabled={busy}
              onChange={(e) => set("relationType", e.target.value)}
              slotProps={{
                select: {
                  displayEmpty: true,
                  renderValue: (v) => {
                    const rt = relationTypes.find((r) => r.key === v);
                    return rt ? relationLabel(rt) : t("dataModels.conceptual.untypedRelationship");
                  },
                },
              }}
            >
              <MenuItem value="">{t("dataModels.conceptual.untypedRelationship")}</MenuItem>
              {relationTypes
                .filter((r) => roles.data?.eligible_relation_types.includes(r.key) || r.key === form.relationType)
                .map((r) => (
                  <MenuItem key={r.key} value={r.key}>
                    {relationLabel(r)}
                  </MenuItem>
                ))}
            </TextField>
          )}
          <FormControlLabel
            label={t("dataModels.conceptual.directed")}
            control={
              <Switch
                checked={form.directed}
                disabled={busy || existing?.origin === "inventory"}
                onChange={(_, v) => set("directed", v)}
              />
            }
          />
          {cardinalityAllowed(form) &&
            (["sourceCardinality", "targetCardinality"] as const).map((side) => (
              <TextField
                key={side}
                select
                label={t(`dataModels.conceptual.${side}`)}
                value={form[side]}
                slotProps={{
                  select: { displayEmpty: true, renderValue: (v) => String(v || t("dataModels.conceptual.notStated")) },
                }}
                disabled={busy}
                onChange={(e) => set(side, e.target.value as RelationshipForm[typeof side])}
              >
                <MenuItem value="">{t("dataModels.conceptual.notStated")}</MenuItem>
                {CARDINALITY_VALUES.map((v) => (
                  <MenuItem key={v} value={v}>
                    {v}
                  </MenuItem>
                ))}
              </TextField>
            ))}
          <TextField
            multiline
            minRows={2}
            label={t("dataModels.conceptual.definition")}
            value={form.definition}
            disabled={busy}
            onChange={(e) => set("definition", e.target.value)}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>
          {t("dataModels.cancel")}
        </Button>
        <Button disabled={busy || formProblems(form, content).length > 0} onClick={() => void apply()}>
          {t("dataModels.apply")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
