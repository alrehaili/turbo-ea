/**
 * The reporting rules of the GovOrg reports that the organization has to ratify.
 * Nothing here has an assumed value: a rule is shown as proposed until somebody
 * says it is approved, and an empty threshold keeps its figure *Not available*.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useApiQuery } from "@/hooks/useApiQuery";
import { isGovorg } from "@/lib/semantics";

const PATH = "/settings/govorg-reporting-rules";
const LEVELS = ["low", "medium", "high", "critical"] as const;
type Level = (typeof LEVELS)[number];
interface Rules {
  candidate_max_level: number;
  candidate_ratified: boolean;
  gate_ratified: boolean;
  gap_min_importance: Level | null;
  exception_min_risk: Level | null;
}

export default function ReportingRulesSetting({
  onSaved,
  onError,
}: {
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const { t } = useTranslation(["admin", "common"]);
  const { data, error, refetch } = useApiQuery<Rules>(isGovorg() ? PATH : null);
  const [changed, setChanged] = useState<Partial<Rules>>({});
  const [saving, setSaving] = useState(false);
  if (!isGovorg()) return null;
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return null;
  const rules = { ...data, ...changed };
  const dirty = (Object.keys(changed) as (keyof Rules)[]).some((key) => changed[key] !== data[key]);
  const set = (part: Partial<Rules>) => setChanged((held) => ({ ...held, ...part }));

  const save = async () => {
    setSaving(true);
    try {
      await api.patch<Rules>(PATH, rules);
      // What was entered stays on screen until the stored rules are read again.
      refetch();
      onSaved(t("settings.reportingRules.saved"));
    } catch (e) {
      onError(e instanceof Error ? e.message : t("common:errors.generic"));
    } finally {
      setSaving(false);
    }
  };
  const ratified = (key: "candidate_ratified" | "gate_ratified") => (
    <FormControlLabel
      control={<Switch checked={rules[key]} onChange={(e) => set({ [key]: e.target.checked })} />}
      label={t(`settings.reportingRules.${key}`)}
    />
  );
  const threshold = (key: "gap_min_importance" | "exception_min_risk") => (
    <TextField
      select
      size="small"
      label={t(`settings.reportingRules.${key}`)}
      helperText={t(`settings.reportingRules.${key}_help`)}
      value={rules[key] ?? ""}
      onChange={(e) => set({ [key]: (e.target.value || null) as Level | null })}
      sx={{ minWidth: 320, maxWidth: 480 }}
    >
      <MenuItem value="">{t("settings.reportingRules.none")}</MenuItem>
      {LEVELS.map((level) => (
        <MenuItem key={level} value={level}>
          {t(`settings.reportingRules.level.${level}`)}
        </MenuItem>
      ))}
    </TextField>
  );

  return (
    <Paper sx={{ p: 3, mb: 3 }} data-testid="reporting-rules">
      <Box sx={{ display: "flex", alignItems: "center", mb: 1, gap: 1 }}>
        <MaterialSymbol icon="rule" size={22} />
        <Typography variant="h6" fontWeight={600}>
          {t("settings.reportingRules.title")}
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("settings.reportingRules.description")}
      </Typography>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "flex-start" }}>
        <TextField
          select
          size="small"
          label={t("settings.reportingRules.candidate_max_level")}
          value={rules.candidate_max_level}
          onChange={(e) => set({ candidate_max_level: Number(e.target.value) })}
          sx={{ minWidth: 320 }}
        >
          {[0, 1, 2, 3].map((level) => (
            <MenuItem key={level} value={level}>
              {level}
            </MenuItem>
          ))}
        </TextField>
        {ratified("candidate_ratified")}
        {ratified("gate_ratified")}
        {threshold("gap_min_importance")}
        {threshold("exception_min_risk")}
        <Button variant="contained" sx={{ textTransform: "none" }} onClick={save} disabled={saving || !dirty}>
          {saving ? t("common:labels.loading") : t("common:actions.save")}
        </Button>
      </Box>
    </Paper>
  );
}
