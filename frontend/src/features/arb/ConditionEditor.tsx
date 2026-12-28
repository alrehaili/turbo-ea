/** The conditions entered with an approval; each needs a text, evidence, an owner and a date. */
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { DateField } from "@/components/DateField";
import MaterialSymbol from "@/components/MaterialSymbol";
import UserMultiSelect, { type UserOption } from "@/components/UserMultiSelect";
import type { BoardCondition } from "./types";

/** Mirrors ``ALIGNMENT_CRITERIA`` in ``services/govorg_reports/change.py``. */
export const CRITERIA = [
  "strategy_trace",
  "target_change",
  "ownership",
  "reuse",
  "impact",
  "data",
  "security",
  "cloud",
  "standards",
] as const;

export interface ConditionDraft {
  key: number;
  text: string;
  evidence_required: string;
  owner: UserOption | null;
  due_date: string;
  criterion: string;
}

export const emptyCondition = (key: number): ConditionDraft => ({
  key,
  text: "",
  evidence_required: "",
  owner: null,
  due_date: "",
  criterion: "",
});

/** An open condition of the earlier decision, taken over into the new one. */
export const takeOver = (key: number, held: BoardCondition): ConditionDraft => ({
  key,
  text: held.text,
  evidence_required: held.evidence_required,
  owner: held.owner ? { id: held.owner.id, display_name: held.owner.display_name ?? "", email: "" } : null,
  due_date: held.due_date ?? "",
  criterion: held.criterion ?? "",
});

export const isComplete = (c: ConditionDraft): boolean =>
  !!c.text.trim() && !!c.evidence_required.trim() && !!c.owner && !!c.due_date;

export const conditionBody = (c: ConditionDraft) => ({
  text: c.text.trim(),
  evidence_required: c.evidence_required.trim(),
  owner_id: c.owner?.id ?? null,
  due_date: c.due_date || null,
  criterion: c.criterion || null,
});

export default function ConditionEditor({
  value,
  onChange,
}: {
  value: ConditionDraft[];
  onChange: (conditions: ConditionDraft[]) => void;
}) {
  const { t } = useTranslation("reports");
  const change = (key: number, part: Partial<ConditionDraft>) =>
    onChange(value.map((c) => (c.key === key ? { ...c, ...part } : c)));
  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">{t("arb.conditions")}</Typography>
      <Typography variant="caption" color="text.secondary">
        {t("arb.conditionsHelp")}
      </Typography>
      {value.map((c, index) => (
        <Paper key={c.key} variant="outlined" sx={{ p: 1.5 }} data-testid="condition-draft">
          <Box sx={{ display: "flex", alignItems: "center", mb: 1 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>
              {t("arb.conditionNo", { n: index + 1 })}
            </Typography>
            <Tooltip title={t("arb.removeCondition")}>
              <IconButton
                size="small"
                aria-label={t("arb.removeCondition")}
                onClick={() => onChange(value.filter((x) => x.key !== c.key))}
              >
                <MaterialSymbol icon="delete" size={18} />
              </IconButton>
            </Tooltip>
          </Box>
          <Stack spacing={1.5}>
            <TextField
              required
              multiline
              size="small"
              label={t("arb.conditionText")}
              value={c.text}
              onChange={(e) => change(c.key, { text: e.target.value })}
            />
            <TextField
              required
              multiline
              size="small"
              label={t("arb.conditionEvidence")}
              value={c.evidence_required}
              onChange={(e) => change(c.key, { evidence_required: e.target.value })}
            />
            <UserMultiSelect
              size="small"
              label={t("arb.conditionOwner")}
              value={c.owner ? [c.owner] : []}
              // One person: the last one chosen replaces the one before.
              onChange={(users) => change(c.key, { owner: users[users.length - 1] ?? null })}
            />
            <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
              <DateField
                required
                size="small"
                label={t("arb.conditionDue")}
                value={c.due_date}
                onChange={(due_date) => change(c.key, { due_date })}
                sx={{ minWidth: 180 }}
              />
              <TextField
                select
                size="small"
                label={t("arb.conditionCriterion")}
                value={c.criterion}
                onChange={(e) => change(c.key, { criterion: e.target.value })}
                sx={{ minWidth: 220, flex: 1 }}
              >
                <MenuItem value="">—</MenuItem>
                {CRITERIA.map((key) => (
                  <MenuItem key={key} value={key}>
                    {t(`govorg.criterion.${key}`)}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
          </Stack>
        </Paper>
      ))}
      <Box>
        <Button
          size="small"
          startIcon={<MaterialSymbol icon="add" size={18} />}
          onClick={() => onChange([...value, emptyCondition(Math.max(0, ...value.map((c) => c.key)) + 1)])}
        >
          {t("arb.addCondition")}
        </Button>
      </Box>
    </Stack>
  );
}
