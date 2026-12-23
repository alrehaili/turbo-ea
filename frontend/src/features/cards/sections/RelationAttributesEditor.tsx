import { useEffect, useState } from "react";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputLabel from "@mui/material/InputLabel";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { DateField } from "@/components/DateField";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useFieldLabel, useOptionLabel, useRelationLabel } from "@/hooks/useResolveLabel";
import { useOptionalAuthUser } from "@/hooks/AuthContext";
import { useCurrency } from "@/hooks/useCurrency";
import { linkKey } from "@/lib/semantics";
import type { FieldDef, RelationType } from "@/types";

export type RelationAttributes = Record<string, unknown>;

interface Props {
  relationType: RelationType;
  value: RelationAttributes;
  onChange: (next: RelationAttributes) => void;
  compact?: boolean;
  disabled?: boolean;
}

/**
 * Renders the editable inputs declared by a relation type's
 * `attributes_schema`: choices, flags, text, numbers and dates. Nothing
 * here is keyed to a particular attribute: the inputs are derived from the
 * schema, so an admin-defined dimension renders exactly like a built-in one.
 * The flow-direction field renders option labels using the relation type's own
 * forward / reverse labels so the user reads concrete wording, not generic
 * "forward / reverse" keys.
 */
export default function RelationAttributesEditor({
  relationType,
  value,
  onChange,
  compact = false,
  disabled = false,
}: Props) {
  const { t } = useTranslation(["cards", "common"]);
  const fieldLabel = useFieldLabel();
  const optLabel = useOptionLabel();
  const relLabel = useRelationLabel();

  const user = useOptionalAuthUser();
  const { currency } = useCurrency();
  const seesCosts = !user || !!user.permissions?.["*"] || !!user.permissions?.["costs.view"];

  // The server leaves out an amount this person may not see and keeps it on a
  // save, so an empty field here would look like "no amount".
  const schema = (relationType.attributes_schema ?? []).filter(
    (f) => f.type !== "cost" || seesCosts || value[f.key] !== undefined,
  );
  if (schema.length === 0) return null;

  const setField = (field: FieldDef) => (next: unknown) => {
    const merged = { ...value };
    if (
      next === undefined ||
      next === "" ||
      next === null ||
      (Array.isArray(next) && next.length === 0)
    ) {
      delete merged[field.key];
    } else {
      merged[field.key] = next;
    }
    onChange(merged);
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: compact ? 1 : 1.5 }}>
      {groupFields(schema).map((group, gi) =>
        group.flags ? (
          // Consecutive flags render as one wrapping row of checkboxes so a set
          // of them reads as a single control group rather than a tall stack.
          <Box key={`flags-${gi}`} sx={{ display: "flex", flexWrap: "wrap", columnGap: 1.5 }}>
            {group.fields.map((field) => (
              <FieldInput
                key={field.key}
                field={field}
                currency={currency}
                relationType={relationType}
                value={value[field.key]}
                onChange={setField(field)}
                fieldLabel={fieldLabel}
                optLabel={optLabel}
                relLabel={relLabel}
                t={t}
                disabled={disabled}
              />
            ))}
          </Box>
        ) : (
          <FieldInput
            key={group.fields[0].key}
            field={group.fields[0]}
            currency={currency}
            relationType={relationType}
            value={value[group.fields[0].key]}
            onChange={setField(group.fields[0])}
            fieldLabel={fieldLabel}
            optLabel={optLabel}
            relLabel={relLabel}
            t={t}
            disabled={disabled}
          />
        ),
      )}
    </Box>
  );
}

/** Collapse runs of consecutive `boolean` fields into one group; everything else stays alone. */
function groupFields(schema: FieldDef[]): { flags: boolean; fields: FieldDef[] }[] {
  const groups: { flags: boolean; fields: FieldDef[] }[] = [];
  for (const field of schema) {
    const flags = field.type === "boolean";
    const last = groups[groups.length - 1];
    if (flags && last?.flags) last.fields.push(field);
    else groups.push({ flags, fields: [field] });
  }
  return groups;
}

interface FieldInputProps {
  field: FieldDef;
  currency: string;
  relationType: RelationType;
  value: unknown;
  onChange: (next: unknown) => void;
  fieldLabel: ReturnType<typeof useFieldLabel>;
  optLabel: ReturnType<typeof useOptionLabel>;
  relLabel: ReturnType<typeof useRelationLabel>;
  t: ReturnType<typeof useTranslation>["t"];
  disabled?: boolean;
}

function FieldInput({ field, currency, relationType, value, onChange, fieldLabel, optLabel, relLabel, t, disabled }: FieldInputProps) {
  const label = fieldLabel(field);

  if (field.type === "single_select") {
    const current = typeof value === "string" ? value : "";
    // Hidden values are dropped from the picker, but a value already set on this
    // relation stays selectable so the row still resolves its label/color.
    const options = (field.options ?? []).filter((o) => !o.hidden || o.key === current);
    // The label needs an explicit id to be the select's accessible name —
    // without the pairing the control is announced unnamed.
    const labelId = `rel-attr-${relationType.key}-${field.key}`;
    return (
      <FormControl size="small" fullWidth disabled={disabled} required={field.required}>
        <InputLabel id={labelId}>{label}</InputLabel>
        <Select
          labelId={labelId}
          value={current}
          label={label}
          onChange={(e) => onChange(e.target.value || undefined)}
        >
          <MenuItem value="">
            <Typography variant="body2" color="text.secondary" fontStyle="italic">
              {t("cards:relations.flowDirection.unset")}
            </Typography>
          </MenuItem>
          {options.map((opt) => (
            <MenuItem key={opt.key} value={opt.key}>
              {renderOptionLabel(field, opt.key, opt.label, opt.translations, relationType, optLabel, relLabel, t)}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    );
  }

  if (field.type === "boolean") {
    return (
      <FormControlLabel
        disabled={disabled}
        control={
          <Checkbox
            size="small"
            checked={value === true}
            // A relation attribute is tri-state in storage: true / false /
            // absent. Unticking writes `undefined`, which the parent deletes
            // from the bag, so "never ticked" and "ticked then unticked" look
            // identical to every reader (badges, filters, export).
            onChange={(e) => onChange(e.target.checked ? true : undefined)}
          />
        }
        label={<Typography variant="body2">{label}</Typography>}
        sx={{ mr: 0 }}
      />
    );
  }

  if (field.type === "multiple_select") {
    const current = Array.isArray(value) ? value.map(String) : [];
    const options = (field.options ?? []).filter((o) => !o.hidden || current.includes(o.key));
    const labelId = `rel-attr-${relationType.key}-${field.key}`;
    return (
      <FormControl size="small" fullWidth disabled={disabled} required={field.required}>
        <InputLabel id={labelId}>{label}</InputLabel>
        <Select
          multiple
          labelId={labelId}
          value={current}
          label={label}
          onChange={(e) => onChange(e.target.value)}
        >
          {options.map((opt) => (
            <MenuItem key={opt.key} value={opt.key}>
              {optLabel(opt)}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    );
  }

  if (field.type === "date") {
    return (
      <DateField
        label={label}
        value={typeof value === "string" ? value : ""}
        onChange={onChange}
        disabled={disabled}
        size="small"
        fullWidth
      />
    );
  }

  if (TYPED.has(field.type)) {
    return (
      <TypedInput
        label={field.type === "cost" ? `${label} (${currency})` : label}
        numeric={field.type === "number" || field.type === "cost"}
        value={typeof value === "string" || typeof value === "number" ? String(value) : ""}
        onCommit={onChange}
        disabled={disabled}
      />
    );
  }

  return null;
}

/** Types entered by typing. */
const TYPED = new Set(["text", "url", "number", "cost"]);

/**
 * Keeps the typed text to itself until the field is left: a change can be
 * written to every link of a batch, which must not happen per keystroke.
 */
function TypedInput({
  label,
  numeric,
  value,
  onCommit,
  disabled,
}: {
  label: string;
  numeric: boolean;
  value: string;
  onCommit: (next: unknown) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    const next = text.trim();
    if (next === value) return;
    onCommit(numeric && next !== "" ? Number(next) : next);
  };
  return (
    <TextField
      size="small"
      fullWidth
      label={label}
      type={numeric ? "number" : "text"}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      disabled={disabled}
    />
  );
}

function renderOptionLabel(
  field: FieldDef,
  optionKey: string,
  optionLabel: string,
  optionTranslations: { [k: string]: string } | undefined,
  relationType: RelationType,
  optLabel: ReturnType<typeof useOptionLabel>,
  relLabel: ReturnType<typeof useRelationLabel>,
  t: ReturnType<typeof useTranslation>["t"],
) {
  if (field.key !== "flowDirection") {
    return optLabel({ key: optionKey, label: optionLabel, translations: optionTranslations });
  }
  // For Application↔Interface specifically, use the canonical EA
  // Provider / Consumer / Bidirectional wording. For any other
  // relation type that declares flowDirection (none in core today)
  // fall back to the relation type's own forward / reverse labels.
  const isAppToInterface = relationType.key === linkKey("applicationInterface");
  let icon = "sync_alt";
  let text: string;
  if (isAppToInterface) {
    if (optionKey === "forward") {
      icon = "arrow_forward";
      text = t("cards:relations.role.provider");
    } else if (optionKey === "reverse") {
      icon = "arrow_back";
      text = t("cards:relations.role.consumer");
    } else {
      text = t("cards:relations.role.bidirectional");
    }
  } else {
    const fwd = relLabel(relationType);
    const rev = relLabel(relationType, true);
    if (optionKey === "forward") {
      icon = "arrow_forward";
      text = fwd;
    } else if (optionKey === "reverse") {
      icon = "arrow_back";
      text = rev;
    } else {
      text = t("cards:relations.flowDirection.bidirectional");
    }
  }
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <MaterialSymbol icon={icon} size={18} />
      <Typography variant="body2">{text}</Typography>
    </Box>
  );
}

/**
 * Helper used by callers to render a compact directional badge for a
 * relation row. Returns null if the relation type does not declare
 * `flowDirection` or the relation has no value set.
 * `icon` is a Material Symbol name (consumed by `<MaterialSymbol/>`).
 */
export function flowDirectionBadge(
  relationType: RelationType | undefined,
  attributes: RelationAttributes | undefined,
): { icon: string; value: "bidirectional" | "forward" | "reverse" } | null {
  if (!relationType) return null;
  const hasField = (relationType.attributes_schema ?? []).some((f) => f.key === "flowDirection");
  if (!hasField) return null;
  const v = attributes?.flowDirection;
  if (v === "bidirectional") return { icon: "sync_alt", value: "bidirectional" };
  if (v === "forward") return { icon: "arrow_forward", value: "forward" };
  if (v === "reverse") return { icon: "arrow_back", value: "reverse" };
  return null;
}

/**
 * Returns true only when a relation type declares at least one attribute the
 * user can actually edit: any typed value, or a choice that has options.
 * Stricter than "has any schema entry" (true even for an options-less or
 * unrenderable field), so UI gates don't surface
 * an empty attribute editor for relations with nothing to set.
 *
 * Booleans count: a relation type whose only dimensions are flags (the seeded
 * CRUD pairs, say) still needs the editor, and gating on `single_select` alone
 * is what made those values unsettable.
 */
export function hasEditableRelationAttributes(relationType: RelationType | undefined): boolean {
  return (
    !!relationType &&
    (relationType.attributes_schema ?? []).some(
      (f) =>
        f.type === "boolean" ||
        f.type === "date" ||
        TYPED.has(f.type) ||
        ((f.type === "single_select" || f.type === "multiple_select") &&
          (f.options ?? []).length > 0),
    )
  );
}

// Lifted into a leaf module so the Layered Dependency View's edge labels read
// the same values card detail shows as badges; re-exported here for the
// existing importers.
export { relationAttributeBadges } from "@/lib/relationAttributeBadges";
