/**
 * The mandatory fields of a card that is created by name inside another dialog
 * ("Create & Add"). The card may still be saved without them, as an incomplete
 * draft: the point is that nobody leaves one behind without being told. Which
 * fields are mandatory is the rule of the full create dialog
 * (`missingRequiredFields`), so the two always ask for the same ones. The
 * built-in attributes the type makes mandatory are named too: a Description can
 * be written here, a Lifecycle or Subtype is filled in on the card.
 */
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CardFieldInput from "@/components/CardFieldInput";
import { useFieldLabel } from "@/hooks/useResolveLabel";
import { isEmptyAttrValue, missingRequiredFields } from "@/lib/fieldRules";
import { effectiveRequiredBuiltins, requiredBuiltinLabelKey } from "@/lib/requiredBuiltins";
import type { CardType, FieldDef, RequiredBuiltin } from "@/types";

export interface QuickCreate {
  /** The mandatory fields of the type, filled or not. */
  required: FieldDef[];
  missing: FieldDef[];
  /** The mandatory built-in attributes, and those the card would still lack. */
  builtins: RequiredBuiltin[];
  missingBuiltins: RequiredBuiltin[];
  description: string;
  setDescription: (value: string) => void;
  /** Created now, the card would be an incomplete draft. */
  incomplete: boolean;
  values: Record<string, unknown>;
  setValue: (key: string, value: unknown) => void;
  /** Spread into the `POST /cards` body: nothing when nothing was entered. */
  body: { attributes?: Record<string, unknown>; description?: string };
  reset: () => void;
}

/** The mandatory fields of one quick create and what was entered in them. */
export function useQuickCreate(typeConfig: CardType | undefined): QuickCreate {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const required = useMemo(() => missingRequiredFields(typeConfig, undefined, {}), [typeConfig]);
  const missing = useMemo(
    () => missingRequiredFields(typeConfig, undefined, values),
    [typeConfig, values],
  );
  const [description, setDescription] = useState("");
  const builtins = useMemo(
    () =>
      effectiveRequiredBuiltins(typeConfig?.section_config, {
        hasSubtypes: (typeConfig?.subtypes?.length ?? 0) > 0,
        sectionHidden: (key) => !!typeConfig?.section_config?.[key]?.hidden,
      }),
    [typeConfig],
  );
  const text = builtins.includes("description") ? description.trim() : "";
  const missingBuiltins = builtins.filter((key) => key !== "description" || !text);
  const reset = useCallback(() => {
    setValues({});
    setDescription("");
  }, []);
  // Only this type's fields: the dialog may have been used for another type before.
  const entered = required.filter((f) => !isEmptyAttrValue(values[f.key]));
  return {
    required,
    missing,
    values,
    setValue: (key, value) => setValues((prev) => ({ ...prev, [key]: value })),
    builtins,
    missingBuiltins,
    description,
    setDescription,
    incomplete: missing.length > 0 || missingBuiltins.length > 0,
    body: {
      ...(entered.length > 0
        ? { attributes: Object.fromEntries(entered.map((f) => [f.key, values[f.key]])) }
        : {}),
      ...(text ? { description: text } : {}),
    },
    reset,
  };
}

/** The fields themselves, and what is missing when the card is created now. */
export default function QuickCreateFields({ quick }: { quick: QuickCreate }) {
  const { t } = useTranslation("cards");
  const fieldLabel = useFieldLabel();
  if (quick.required.length === 0 && quick.builtins.length === 0) return null;
  return (
    <Box sx={{ mb: 1 }} data-testid="quick-create-required">
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1.5 }}>
        {t("create.requiredHeading")}
      </Typography>
      {quick.required.map((field) => (
        <CardFieldInput
          key={field.key}
          field={field}
          value={quick.values[field.key]}
          onChange={(value) => quick.setValue(field.key, value)}
        />
      ))}
      {quick.builtins.includes("description") && (
        <TextField
          fullWidth
          required
          multiline
          minRows={2}
          label={t("requiredBuiltin.description")}
          value={quick.description}
          onChange={(e) => quick.setDescription(e.target.value)}
          sx={{ mb: 2 }}
        />
      )}
      {quick.incomplete && (
        <Alert severity="warning" role="status">
          {t("create.incompleteDraft", {
            fields: [
              ...quick.missing.map((f) => fieldLabel(f)),
              ...quick.missingBuiltins.map((key) => t(requiredBuiltinLabelKey(key) ?? key)),
            ].join(", "),
          })}
        </Alert>
      )}
    </Box>
  );
}
