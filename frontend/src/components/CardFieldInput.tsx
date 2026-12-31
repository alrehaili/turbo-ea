/**
 * The input for one card field in a form that creates a card: the full create
 * dialog and the quick create inside another dialog draw the same field the
 * same way (`QuickCreateFields`).
 */
import { useId } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import TextField from "@mui/material/TextField";
import { BooleanField } from "@/components/BooleanField";
import { DateField } from "@/components/DateField";
import { PercentageInput } from "@/components/PercentageInput";
import { useFieldLabel, useOptionLabel } from "@/hooks/useResolveLabel";
import { readableTextColor } from "@/lib/color";
import { numberProblem } from "@/lib/fieldRules";
import type { FieldDef } from "@/types";

const sx = { mb: 2 };

export default function CardFieldInput({
  field,
  value,
  onChange,
}: {
  field: FieldDef;
  value: unknown;
  /** `undefined` when the field was emptied. */
  onChange: (value: unknown) => void;
}) {
  const { t } = useTranslation(["cards", "common"]);
  const fieldLabel = useFieldLabel();
  const optLabel = useOptionLabel();
  const labelId = useId();

  switch (field.type) {
    case "single_select":
      return (
        <FormControl fullWidth required={field.required} sx={sx}>
          <InputLabel id={labelId}>{fieldLabel(field)}</InputLabel>
          <Select
            labelId={labelId}
            value={(value as string) ?? ""}
            label={fieldLabel(field)}
            onChange={(e) => onChange(e.target.value || undefined)}
          >
            <MenuItem value="">
              <em>{t("common:labels.none")}</em>
            </MenuItem>
            {field.options?.map((opt) => (
              <MenuItem key={opt.key} value={opt.key}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  {opt.color && (
                    <Box
                      sx={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        bgcolor: opt.color,
                        flexShrink: 0,
                      }}
                    />
                  )}
                  {optLabel(opt)}
                </Box>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      );

    case "multiple_select": {
      const arrVal: string[] = Array.isArray(value)
        ? (value as unknown[]).filter((v): v is string => typeof v === "string")
        : [];
      const labelText = fieldLabel(field);
      return (
        <FormControl fullWidth required={field.required} sx={sx}>
          <InputLabel id={labelId}>{labelText}</InputLabel>
          <Select
            labelId={labelId}
            multiple
            value={arrVal}
            label={labelText}
            onChange={(e) => {
              const v = e.target.value;
              const arr = typeof v === "string" ? v.split(",") : v;
              onChange(arr.length > 0 ? arr : undefined);
            }}
            renderValue={(selected) => (
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                {(selected as string[]).map((key) => {
                  const opt = field.options?.find((o) => o.key === key);
                  return (
                    <Chip
                      key={key}
                      size="small"
                      label={opt ? optLabel(opt) : key}
                      onMouseDown={(e) => e.stopPropagation()}
                      onDelete={() => {
                        const next = arrVal.filter((v) => v !== key);
                        onChange(next.length > 0 ? next : undefined);
                      }}
                      sx={{
                        height: 22,
                        ...(opt?.color
                          ? {
                              bgcolor: opt.color,
                              color: readableTextColor(opt.color),
                              "& .MuiChip-deleteIcon": {
                                color: readableTextColor(opt.color),
                                opacity: 0.85,
                              },
                            }
                          : {}),
                      }}
                    />
                  );
                })}
              </Box>
            )}
          >
            {field.options?.map((opt) => (
              <MenuItem key={opt.key} value={opt.key}>
                <Checkbox
                  size="small"
                  checked={arrVal.includes(opt.key)}
                  sx={{ p: 0.5, mr: 1 }}
                />
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  {opt.color && (
                    <Box
                      sx={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        bgcolor: opt.color,
                        flexShrink: 0,
                      }}
                    />
                  )}
                  {optLabel(opt)}
                </Box>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      );
    }

    case "percentage":
      return (
        <PercentageInput
          fullWidth
          size="medium"
          required={field.required}
          label={fieldLabel(field)}
          value={value}
          onChange={(v) => onChange(v)}
          sx={sx}
        />
      );

    case "cost":
    case "number": {
      const limit = numberProblem(field, value);
      return (
        <TextField
          error={limit !== null}
          helperText={limit ? t(`cards:attributes.number.${limit}`, { min: field.min }) : undefined}
          fullWidth
          required={field.required}
          label={fieldLabel(field)}
          type="number"
          value={value ?? ""}
          onChange={(e) =>
            onChange(e.target.value ? Number(e.target.value) : undefined)
          }
          sx={sx}
        />
      );
    }

    case "boolean":
      return (
        // A Yes / No dropdown like the single-select above (#1266): a new
        // card's boolean starts unset, not "off"; None drops the key rather
        // than sending null.
        <BooleanField
          fullWidth
          label={fieldLabel(field)}
          required={field.required}
          value={value}
          onChange={(v) => onChange(v ?? undefined)}
          sx={sx}
        />
      );

    case "date":
      return (
        <DateField
          fullWidth
          required={field.required}
          label={fieldLabel(field)}
          value={(value as string) ?? ""}
          onChange={(v) => onChange(v || undefined)}
          sx={sx}
        />
      );

    case "text":
    default:
      return (
        <TextField
          fullWidth
          required={field.required}
          label={fieldLabel(field)}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value || undefined)}
          sx={sx}
        />
      );
  }
}
