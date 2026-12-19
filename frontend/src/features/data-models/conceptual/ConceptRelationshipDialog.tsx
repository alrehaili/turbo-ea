import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Accordion,
  AccordionSummary,
  AccordionDetails,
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
import MaterialSymbol from "@/components/MaterialSymbol";
import type { DmConceptRelationship, DmContent, DmOp, DmRoles } from "@/types";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel } from "@/hooks/useResolveLabel";
import { useApiQuery } from "@/hooks/useApiQuery";
import {
  CARDINALITY_VALUES,
  MAX_NAME,
  relationTypeCompatible,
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
  initialTarget = "",
  initialDraft,
  onBack,
  onClose,
  onApply,
}: {
  content: DmContent;
  existing: DmConceptRelationship | null;
  initialSource?: string;
  initialTarget?: string;
  initialDraft?: RelationshipForm | null;
  onBack?: (form: RelationshipForm) => void;
  onClose: () => void;
  onApply: (ops: DmOp[]) => Promise<boolean>;
}) {
  const { t } = useTranslation("diagrams");
  const { relationTypes, loading: metamodelLoading } = useMetamodel();
  const relationLabel = useRelationLabel();
  const roles = useApiQuery<DmRoles>("/data-models/roles");
  const [form, setForm] = useState(() => {
    if (existing) return formFromRelationship(existing);
    const draft = initialDraft ?? emptyForm();
    const options = endOptions(content);
    const source = initialSource || draft.source, target = initialTarget || draft.target;
    return { ...draft, source: options.some((o) => o.key === source) ? source : "", target: options.some((o) => o.key === target) ? target : "" };
  });
  const [busy, setBusy] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const touch = (key: string) => setTouched((value) => ({ ...value, [key]: true }));
  const set = <K extends keyof RelationshipForm>(key: K, value: RelationshipForm[K]) =>
    { touch(key); setForm((f) => ({ ...f, [key]: value })); };
  const options = endOptions(content);
  const sourceName = options.find((o) => o.key === form.source)?.label ?? t("dataModels.conceptualUx.chooseSource");
  const targetName = options.find((o) => o.key === form.target)?.label ?? t("dataModels.conceptualUx.chooseTarget");
  const problems = formProblems(form, content);
  const prior = existing ? formFromRelationship(existing) : null;
  const unchangedMapping = !!prior && prior.source === form.source && prior.target === form.target && prior.relationType === form.relationType;
  const mappingLocked = existing?.origin === "inventory";
  // A failed roles load leaves the check to the server on Apply rather than blocking it.
  const mappingLoading = !!form.relationType && !mappingLocked && !unchangedMapping && (!!roles.loading || !!metamodelLoading);
  const compatibleTypes = relationTypes.filter((type) => roles.data && relationTypeCompatible(form, content, roles.data, type));
  const mappingInvalid = !!form.relationType && !mappingLocked && !unchangedMapping && !mappingLoading && !!roles.data && !compatibleTypes.some((type) => type.key === form.relationType);
  const selectedType = relationTypes.find((type) => type.key === form.relationType);
  const reverseInvalid = problems.includes("reverseNameLength");
  const summaries = [
    form.reverseName.trim() ? t("dataModels.relationshipFeedback.reverseValue", { value: form.reverseName.trim() }) : null,
    form.relationType ? t("dataModels.relationshipFeedback.mappingSet", { label: selectedType ? relationLabel(selectedType) : t("dataModels.relationshipFeedback.unavailableType") }) : null,
    cardinalityAllowed(form) && (form.sourceCardinality || form.targetCardinality) ? t("dataModels.relationshipFeedback.cardinalitySet", { source: form.sourceCardinality || t("dataModels.conceptual.notStated"), target: form.targetCardinality || t("dataModels.conceptual.notStated") }) : null,
    form.definition.trim() ? t("dataModels.relationshipFeedback.definitionSet") : null,
  ].filter(Boolean);
  const nameError = problems.includes("nameLength") || (!!touched.name && problems.includes("name"));
  const apply = async () => {
    if (busy || problems.length || mappingInvalid || mappingLoading) return;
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
              required
              select
              autoFocus={!existing && !form.target && (form.source ? side === "target" : side === "source")}
              label={t(`dataModels.conceptual.${side}`)}
              error={!!touched[side] && problems.includes(side)}
              helperText={!!touched[side] && problems.includes(side) ? t(`dataModels.relationshipFeedback.${side}Required`) : undefined}
              onBlur={() => touch(side)}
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
          <Button size="small" disabled={busy || mappingLocked || !form.source || !form.target} onClick={() => setForm((f) => ({ ...f, source: f.target, target: f.source, sourceCardinality: f.targetCardinality, targetCardinality: f.sourceCardinality }))}>
            {t("dataModels.relationshipFeedback.swap")}
          </Button>
          {!!form.source && form.source === form.target && <Typography variant="body2" color="text.secondary">{t("dataModels.relationshipFeedback.self")}</Typography>}
          <TextField
            required
            label={t("dataModels.conceptualUx.verb")}
            slotProps={{ htmlInput: { "aria-required": true } }}
            error={nameError}
            onBlur={() => touch("name")}
            helperText={problems.includes("nameLength") ? t("dataModels.relationshipFeedback.tooLong", { n: MAX_NAME }) : nameError ? t("dataModels.relationshipFeedback.verbRequired") : t("dataModels.conceptualUx.verbHelp")}
            value={form.name}
            disabled={busy}
            onChange={(e) => set("name", e.target.value)}
            autoFocus={!!existing || !!(form.source && form.target)}
          />
          {problems.some((p) => ["source", "target", "name"].includes(p)) && <Typography variant="body2" color="text.secondary">{t("dataModels.relationshipFeedback.requiredGuidance")}</Typography>}
          <Alert severity="info" icon={false} role="status">
            <Typography variant="caption">{t("dataModels.conceptualUx.preview")}</Typography>
            <Typography variant="body2" dir="auto" data-testid="concept-relationship-preview">{sourceName} {form.directed ? "→" : "↔"} {form.name.trim() || t("dataModels.conceptualUx.chooseVerb")} {form.directed ? "→" : "↔"} {targetName}</Typography>
            {form.reverseName.trim() && <Typography variant="body2" dir="auto">{targetName} {form.directed ? "→" : "↔"} {form.reverseName.trim()} {form.directed ? "→" : "↔"} {sourceName}</Typography>}
          </Alert>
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
          <Accordion disableGutters expanded={detailsOpen || mappingInvalid || reverseInvalid} onChange={(_, expanded) => setDetailsOpen(expanded)}>
            <AccordionSummary aria-label={t("dataModels.conceptualNav.additionalDetails")} expandIcon={<span aria-hidden="true"><MaterialSymbol icon="expand_more" size={18} /></span>}><Stack><Typography>{t("dataModels.conceptualNav.additionalDetails")}</Typography><Typography variant="caption" color={mappingInvalid || reverseInvalid ? "error" : "text.secondary"}>{mappingInvalid || reverseInvalid ? t("dataModels.relationshipFeedback.reviewDetails") : summaries.length ? summaries.join(" · ") : t("dataModels.relationshipFeedback.noneSet")}</Typography></Stack></AccordionSummary>
            <AccordionDetails><Stack spacing={2}>
          <TextField
            label={t("dataModels.conceptualUx.reverseVerb")}
            error={reverseInvalid}
            helperText={reverseInvalid ? t("dataModels.relationshipFeedback.tooLong", { n: MAX_NAME }) : t("dataModels.conceptualUx.reverseHelp")}
            value={form.reverseName}
            disabled={busy}
            onChange={(e) => set("reverseName", e.target.value)}
          />
          {existing?.origin !== "inventory" && (
            <TextField
              select
              label={t("dataModels.conceptual.relationType")}
              value={form.relationType ?? ""}
              disabled={busy || !!roles.loading || !!metamodelLoading}
              error={mappingInvalid}
              helperText={mappingInvalid ? t("dataModels.relationshipFeedback.incompatibleType") : roles.loading || metamodelLoading ? t("dataModels.relationshipFeedback.loadingTypes") : !roles.data ? t("dataModels.relationshipFeedback.typesUnavailable") : !form.source || !form.target ? t("dataModels.relationshipFeedback.chooseEnds") : !compatibleTypes.length ? t("dataModels.relationshipFeedback.noCompatible") : t("dataModels.relationshipFeedback.compatibleTypes", { n: compatibleTypes.length })}
              onChange={(e) => set("relationType", e.target.value)}
              slotProps={{
                select: {
                  displayEmpty: true,
                  renderValue: (v) => {
                    const rt = relationTypes.find((r) => r.key === v);
                    return rt ? relationLabel(rt) : v ? t("dataModels.relationshipFeedback.unavailableType") : t("dataModels.conceptual.untypedRelationship");
                  },
                },
              }}
            >
              <MenuItem value="">{t("dataModels.conceptual.untypedRelationship")}</MenuItem>
              {form.relationType && !compatibleTypes.some((type) => type.key === form.relationType) && <MenuItem value={form.relationType} disabled>{selectedType ? relationLabel(selectedType) : t("dataModels.relationshipFeedback.unavailableType")}</MenuItem>}
              {compatibleTypes.map((type) => <MenuItem key={type.key} value={type.key}>{relationLabel(type)}</MenuItem>)}
            </TextField>
          )}
          {mappingInvalid && <Button size="small" onClick={() => set("relationType", "")}>{t("dataModels.relationshipFeedback.useModelLocal")}</Button>}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          {cardinalityAllowed(form) &&
            (["sourceCardinality", "targetCardinality"] as const).map((side) => (
              <TextField
                key={side}
                fullWidth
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
          </Stack>
          <TextField
            multiline
            minRows={2}
            label={t("dataModels.conceptual.definition")}
            value={form.definition}
            disabled={busy}
            onChange={(e) => set("definition", e.target.value)}
          />
            </Stack></AccordionDetails>
          </Accordion>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>
        {onBack && !existing && <Button disabled={busy} sx={{ mr: "auto" }} onClick={() => onBack(form)}>{t("dataModels.conceptualNav.backToEndpoints")}</Button>}
        <Button disabled={busy} onClick={onClose}>
          {t("dataModels.cancel")}
        </Button>
        <Button variant="contained" disabled={busy || problems.length > 0 || mappingInvalid || mappingLoading} onClick={() => void apply()}>
          {t(existing ? "dataModels.apply" : "dataModels.conceptual.addRelationship")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
