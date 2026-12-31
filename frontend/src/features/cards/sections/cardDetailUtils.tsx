import { useCallback, useState } from "react";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import { contentSlot } from "@/lib/contentDirection";
import Chip from "@mui/material/Chip";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import Checkbox from "@mui/material/Checkbox";
import FormControl from "@mui/material/FormControl";
import FormHelperText from "@mui/material/FormHelperText";
import InputLabel from "@mui/material/InputLabel";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import InputAdornment from "@mui/material/InputAdornment";
import { alpha, useTheme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";
import { isRtlLocale } from "@/i18n";
import { currencySymbolOverride } from "@/lib/currency";
import { DateField } from "@/components/DateField";
import { PercentBar } from "@/components/PercentBar";
import { PercentageInput } from "@/components/PercentageInput";
import { BooleanField } from "@/components/BooleanField";
import type { CurrencyFormatter } from "@/hooks/useCurrency";
import { readableTextColor, readableTypeColor } from "@/lib/color";
import { OptionChip, chipWidthForField } from "@/components/OptionChip";
import MaterialSymbol from "@/components/MaterialSymbol";
import {
  RM_CODE_FIELD_DOMAINS,
  useActiveReferenceItems,
  useActiveReferenceModels,
} from "@/hooks/useActiveReferenceModels";
import HelpTip, { HELP_TIP_IN_LABEL_SIZE, labelWithHelp } from "@/components/HelpTip";
import { useFieldLabel, useOptionLabel } from "@/hooks/useResolveLabel";
import { ExtensionBoundary, useExtensionFieldTypes } from "@/lib/extensionRegistry";
import { filterReferenceItems, renderReferenceItem } from "@/features/reference-models/referenceItemOptions";
import type { FieldDef, Relation } from "@/types";
import { otherEnd, sortRelationsByName } from "@/lib/relationSort";
import { booleanOption, facetOptions } from "@/lib/fieldFacets";
import { orderByOptions } from "@/lib/optionOrder";
import {
  isEmptyAttrValue,
  isEnforcedRequiredField,
  isValidUrl,
  isWriteLockedField,
  missingRequiredFields,
  numberProblem,
  requiredFieldState,
} from "@/lib/fieldRules";
import { STATUS_COLORS } from "@/theme/tokens";

// Re-exported so the Relations section keeps one import site for its helpers.
export { otherEnd, sortRelationsByName };

// ── Subtype grouping (Relations #792, Hierarchy #1269) ──────────
export const SUBTYPE_GROUP_MIN = 8;
export const NO_SUBTYPE_KEY = "__none__";

export interface SubtypeBucketOf<T> {
  /** Subtype key, or the NO_SUBTYPE_KEY sentinel for the trailing bucket. */
  key: string;
  isNoSubtype: boolean;
  items: T[];
}

export interface SubtypeBucket {
  /** Subtype key, or the NO_SUBTYPE_KEY sentinel for the trailing bucket. */
  key: string;
  isNoSubtype: boolean;
  rels: Relation[];
}

/**
 * Bucket items by a subtype key.
 *
 * `subtypeKeysInOrder` is the card type's metamodel subtype order; buckets
 * are emitted in that order (empty ones skipped). A trailing no-subtype
 * bucket collects items whose subtype is falsy OR references a key no longer
 * in the metamodel, so stale-key cards never silently vanish. Items within a
 * bucket are sorted alphabetically by `getName`. Label resolution is
 * intentionally left to the caller so this stays React/i18n-free and easy to
 * unit-test.
 */
export function bucketBySubtype<T>(
  items: T[],
  getSubtype: (item: T) => string | null | undefined,
  getName: (item: T) => string,
  subtypeKeysInOrder: string[],
  locale?: string,
): SubtypeBucketOf<T>[] {
  const known = new Set(subtypeKeysInOrder);
  const groups = new Map<string, T[]>();
  const noSubtype: T[] = [];
  for (const item of items) {
    const st = getSubtype(item);
    if (st && known.has(st)) {
      const arr = groups.get(st) ?? [];
      arr.push(item);
      groups.set(st, arr);
    } else {
      noSubtype.push(item);
    }
  }
  const byName = (arr: T[]) =>
    [...arr].sort((a, b) =>
      getName(a).localeCompare(getName(b), locale, { sensitivity: "base" }),
    );
  const buckets: SubtypeBucketOf<T>[] = [];
  for (const key of subtypeKeysInOrder) {
    const arr = groups.get(key);
    if (arr && arr.length > 0) {
      buckets.push({ key, isNoSubtype: false, items: byName(arr) });
    }
  }
  if (noSubtype.length > 0) {
    buckets.push({ key: NO_SUBTYPE_KEY, isNoSubtype: true, items: byName(noSubtype) });
  }
  return buckets;
}

/**
 * Bucket a relation-type's related cards by the "other" card's subtype,
 * each bucket sorted by the other card's name (as `sortRelationsByName`).
 */
export function bucketRelationsBySubtype(
  rels: Relation[],
  fsId: string,
  subtypeKeysInOrder: string[],
  locale?: string,
): SubtypeBucket[] {
  return bucketBySubtype(
    rels,
    (r) => otherEnd(r, fsId)?.subtype,
    (r) => otherEnd(r, fsId)?.name ?? "",
    subtypeKeysInOrder,
    locale,
  ).map((b) => ({ key: b.key, isNoSubtype: b.isNoSubtype, rels: b.items }));
}

/**
 * Whether subtype grouping is worth showing by default: at least two
 * real-subtype buckets AND a total large enough that a flat list is hard to
 * scan.
 */
export function shouldGroupBySubtype(
  buckets: { isNoSubtype: boolean }[],
  totalCount: number,
  min: number = SUBTYPE_GROUP_MIN,
): boolean {
  const realBuckets = buckets.filter((b) => !b.isNoSubtype).length;
  return realBuckets >= 2 && totalCount >= min;
}

// ── Field help text (localized, collapsible) ────────────────────
/** Resolve a field's localized help text (helpTranslations[locale] || help). */
export function useFieldHelp(): (field: FieldDef) => string {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  // Stable per locale, so a column memo can list it as a dependency.
  return useCallback(
    (field: FieldDef) => (field.helpTranslations?.[locale] as string) || field.help || "",
    [locale],
  );
}

// ── Internal fields ─────────────────────────────────────────────
/**
 * Fields the platform maintains for its own use and card detail does not show:
 * `hierarchyLevel` is the card's depth, kept for calculations, reports and the
 * inventory — the Hierarchy section already shows where the card sits. They
 * stay in the metamodel (and everywhere else); only the attribute sections skip
 * them.
 */
export const CARD_DETAIL_INTERNAL_FIELD_KEYS: ReadonlySet<string> = new Set(["hierarchyLevel"]);

// ── Field rules (empty / write-locked / required / storable URL) ─
// Moved to the leaf `@/lib/fieldRules` so the extension host can hand them out
// on the SDK without importing this module, which imports the host.
// Re-exported here for their existing call sites.
export {
  isEmptyAttrValue,
  isEnforcedRequiredField,
  isValidUrl,
  isWriteLockedField,
  missingRequiredFields,
  numberProblem,
  requiredFieldState,
};

export function getUrlErrorMsg(t: (key: string) => string): string {
  return t("utils.urlError");
}

// ── Data Quality Pill ───────────────────────────────────────────
// Lives in its own file since it explains its score (#1334); re-exported so
// every existing import site keeps working.
export { DataQualityPill } from "./DataQualityPill";

// ── Card ID Pill (human-readable reference, #811) ────────────────
/** Read-only, copy-to-clipboard pill. Colored in the card type's light tint —
 * the same scheme the Layered Dependency View uses for its nodes (raw hex text in
 * light mode / lightened in dark, over a low-alpha tint of the type color). */
export function CardIdPill({
  reference,
  typeColor,
}: {
  reference: string | null | undefined;
  typeColor?: string;
}) {
  const { t } = useTranslation(["cards", "common"]);
  const theme = useTheme();
  const [copied, setCopied] = useState(false);

  if (!reference) return null;

  const isDark = theme.palette.mode === "dark";
  // Guard non-hex metamodel colors (mirrors LayeredDependencyView's fallback).
  const hex = /^#[0-9a-fA-F]{6}$/.test(typeColor || "") ? (typeColor as string) : STATUS_COLORS.neutral;
  const accent = readableTypeColor(hex, isDark);
  const bg = alpha(hex, isDark ? 0.18 : 0.12);

  const copy = () => {
    void navigator.clipboard?.writeText(reference).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };

  return (
    <Tooltip title={copied ? t("utils.cardId.copied") : t("utils.cardId.tooltip")}>
      <Box
        onClick={copy}
        sx={{
          height: 22,
          borderRadius: "11px",
          border: `1px solid ${accent}`,
          bgcolor: bg,
          display: "inline-flex",
          alignItems: "center",
          gap: 0.375,
          px: 0.75,
          cursor: "pointer",
          boxSizing: "border-box",
          maxWidth: "100%",
        }}
      >
        <MaterialSymbol icon="tag" size={12} color={accent} />
        <Typography
          variant="caption"
          fontWeight={700}
          noWrap
          sx={{ color: accent, lineHeight: 1, fontSize: "0.7rem", fontFamily: "monospace" }}
        >
          {reference}
        </Typography>
      </Box>
    </Tooltip>
  );
}

// ── Lifecycle Phase Labels ──────────────────────────────────────
// `PHASES` / `getPhaseLabels` moved to the leaf `@/lib/lifecyclePhases` so the
// extension host can re-export them without importing this module, which
// imports the host. `getPhaseLabels` is re-exported here for its existing call sites.
export { getPhaseLabels } from "@/lib/lifecyclePhases";

// ── Safe string coercion (never returns an object/array) ────────
export function safeString(value: unknown): string {
  if (value == null || value === "") return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(safeString).join(", ");
  try { return JSON.stringify(value); } catch { return "[invalid]"; }
}

// The select-option pill lives in `@/components/OptionChip` (a leaf module, so
// the extension SDK can re-export it without a cycle back into this file).
// Re-exported here because `chipWidthForField` is imported from `cardDetailUtils`
// across the app.
export { chipWidthForField };

// ── Read-only field value renderer ──────────────────────────────
export interface FieldValueProps {
  field: FieldDef;
  value: unknown;
  currencyFmt?: CurrencyFormatter;
  canViewCosts?: boolean;
}

export function FieldValue({
  field,
  value,
  currencyFmt,
  canViewCosts = true,
}: FieldValueProps) {
  const { t } = useTranslation(["cards", "common"]);
  const optLabel = useOptionLabel();
  const extFieldTypes = useExtensionFieldTypes();

  // Cost fields the user is not allowed to see render as a redacted placeholder
  // regardless of whether the backend stripped the value (defence in depth + UX).
  if (field.type === "cost" && !canViewCosts) {
    return (
      <Tooltip title={t("cards:utils.costRestricted")}>
        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
          <MaterialSymbol icon="lock" size={14} color={STATUS_COLORS.neutral} />
          <Typography variant="body2" color="text.secondary">
            —
          </Typography>
        </Box>
      </Tooltip>
    );
  }

  if (value == null || value === "") {
    return <Typography variant="body2" color="text.secondary">—</Typography>;
  }

  // Extension-contributed custom field type: render its display component.
  // When the extension is missing/disabled/unlicensed it is absent from the
  // registry and we fall through to the plain read-only rendering below.
  const customDisplay = extFieldTypes[field.type];
  if (customDisplay?.contribution.display) {
    const Display = customDisplay.contribution.display;
    return (
      <ExtensionBoundary extensionKey={customDisplay.extKey}>
        <Display
          field={{ key: field.key, label: field.label, type: field.type, config: field.config }}
          value={value}
          config={field.config ?? customDisplay.contribution.defaultConfig}
        />
      </ExtensionBoundary>
    );
  }

  // Guard: if value is an object/array and the field type doesn't expect it, coerce to string
  if (typeof value === "object" && !Array.isArray(value) && field.type !== "multiple_select") {
    return <Typography variant="body2">{safeString(value)}</Typography>;
  }

  if (field.type === "single_select" && field.options) {
    const w = chipWidthForField(field.options);
    const strVal = typeof value === "string" ? value : safeString(value);
    const opt = field.options.find((o) => o.key === strVal);
    return <OptionChip option={opt} value={strVal} label={opt && optLabel(opt)} width={w} />;
  }

  if (field.type === "multiple_select" && field.options) {
    const w = chipWidthForField(field.options);
    // Chips follow the field's option order, not the order they were ticked
    // in, so reordering options in the metamodel shows on every card (#1292).
    const arr = orderByOptions(Array.isArray(value) ? value : [value], field.options);
    return (
      <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
        {arr.map((v, i) => {
          const key = typeof v === "string" ? v : safeString(v);
          const opt = field.options!.find((o) => o.key === key);
          return (
            <OptionChip
              key={key + i}
              option={opt}
              value={key}
              label={opt && optLabel(opt)}
              width={w}
            />
          );
        })}
      </Box>
    );
  }

  if (field.type === "boolean") {
    // The same pill a single-select value gets: green Yes / blue No, from the
    // one colour definition the reports use (#1266). A value that reads as
    // neither is unset.
    const labels = { yes: t("common:labels.yes"), no: t("common:labels.no") };
    const options = facetOptions(field, labels);
    const opt = booleanOption(value, labels);
    if (!opt) return <Typography variant="body2" color="text.secondary">—</Typography>;
    return (
      <OptionChip option={opt} value={opt.key} label={opt.label} width={chipWidthForField(options)} />
    );
  }
  if (field.type === "url") {
    const href = safeString(value);
    return (
      <Typography
        component="a"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        variant="body2"
        sx={{ color: "primary.main", textDecoration: "none", "&:hover": { textDecoration: "underline" }, wordBreak: "break-all" }}
      >
        {href}
      </Typography>
    );
  }
  if (field.type === "cost" && currencyFmt) {
    const num = Number(value);
    return (
      <Typography variant="body2">
        {!isNaN(num) ? currencyFmt.format(num) : safeString(value)}
      </Typography>
    );
  }
  if (field.type === "multiline_text") {
    return (
      <Typography dir="auto" variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
        {safeString(value) ? <LinkifiedText text={safeString(value)} /> : "—"}
      </Typography>
    );
  }
  if (field.type === "percentage") {
    // A percentage is drawn, not just printed: the same bar the portal and
    // the inventory use, in the neutral primary — a quantity, not a verdict.
    if (value === null || value === undefined || value === "") {
      return <Typography variant="body2">—</Typography>;
    }
    return <PercentBar value={Number(value)} width={120} height={6} />;
  }
  if (field.key in RM_CODE_FIELD_DOMAINS) {
    return <RmCodeValue fieldKey={field.key} code={safeString(value)} />;
  }
  return (
    // As wide as its text, so an Arabic value stays beside its label.
    <Typography dir="auto" variant="body2" sx={{ width: "fit-content", maxWidth: "100%" }}>
      {safeString(value) ? <LinkifiedText text={safeString(value)} /> : "—"}
    </Typography>
  );
}

/** A reference code with the name of its element beside it, once the domain's
 * model is published. */
function RmCodeValue({ fieldKey, code }: { fieldKey: string; code: string }) {
  const { t } = useTranslation("cards");
  const { summary } = useActiveReferenceModels();
  const domain = RM_CODE_FIELD_DOMAINS[fieldKey];
  const items = useActiveReferenceItems(summary[domain] ? domain : null);
  const element = items?.find((i) => i.code === code.trim());
  return (
    <Typography variant="body2" component="div">
      <bdi dir="ltr">{code}</bdi>
      {items && (
        <Typography component="span" variant="body2" color="text.secondary" sx={{ mx: 1 }}>
          <bdi>{element ? element.name : t("attributes.codeNotInModel")}</bdi>
        </Typography>
      )}
    </Typography>
  );
}

// ── RM code field editor ([FORK] — Reference Models, WP100.3) ───
// Rendered only for the six RM code fields (brmCode/armCode/…). When the
// field's domain has a *published* reference model, the plain text input
// upgrades to a freeSolo autocomplete over the model's coded items;
// otherwise it behaves exactly like a text field. freeSolo keeps any
// pre-existing free-text value editable.
function RmCodeFieldEditor({
  field,
  value,
  onChange,
  label,
}: {
  field: FieldDef;
  value: string;
  onChange: (v: unknown) => void;
  label: string;
}) {
  const { t } = useTranslation("cards");
  const { summary } = useActiveReferenceModels();
  const domain = RM_CODE_FIELD_DOMAINS[field.key];
  const published = !!summary[domain];
  const items = useActiveReferenceItems(published ? domain : null);

  if (!published) {
    return (
      <TextField
        size="small"
        label={label}
        value={value}
        onChange={(e) => onChange(e.target.value || undefined)}
        sx={{ minWidth: 300 }}
      />
    );
  }

  const element = items?.find((i) => i.code === value.trim());
  return (
    <Autocomplete
      freeSolo
      size="small"
      options={items ?? []}
      getOptionLabel={(opt) => (typeof opt === "string" ? opt : opt.code)}
      // A chosen code offers the whole list again; typing finds a code or a name.
      filterOptions={(all) => filterReferenceItems(all, element ? "" : value)}
      value={value || null}
      inputValue={value}
      onInputChange={(_e, v) => onChange(v || undefined)}
      onChange={(_e, v) => {
        if (v && typeof v !== "string") onChange(v.code);
      }}
      renderOption={renderReferenceItem}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          helperText={
            element ? (
              <bdi>{element.name}</bdi>
            ) : items && value ? (
              t("attributes.codeNotInModel")
            ) : (
              t("attributes.codeSearchHint")
            )
          }
        />
      )}
      sx={{ minWidth: 300 }}
    />
  );
}

// ── Field editor (inline) ───────────────────────────────────────
/**
 * The number as it reads with grouping (e.g. "1,250,000"), shown under a number
 * or cost input while editing — a browser number input shows the bare digits,
 * which are hard to read at a glance. Empty below 1,000, where grouping adds
 * nothing, and for anything that is not a finite number.
 */
export function groupedNumberHint(value: unknown, locale?: string): string {
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) < 1000) return "";
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 20 }).format(value);
}

export interface FieldEditorProps {
  field: FieldDef;
  value: unknown;
  onChange: (v: unknown) => void;
  currencySymbol?: string;
  error?: string;
  /** A non-blocking note under the control, shown only when there is no
   * `error` (e.g. a required field that may stay empty for now). */
  hint?: string;
  canViewCosts?: boolean;
}

export function FieldEditor({
  field,
  value,
  onChange,
  currencySymbol,
  error,
  hint,
  canViewCosts = true,
}: FieldEditorProps) {
  const { t, i18n } = useTranslation(["cards", "common"]);
  const fieldLabel = useFieldLabel();
  const optLabel = useOptionLabel();
  const help = useFieldHelp()(field);
  // An error wins the helper line; else a number reads back grouped.
  const numberHelper = error || groupedNumberHint(value, i18n.language) || undefined;
  // Edit mode puts the help icon inside the control's floating label; `notch`
  // is the label copy in the border's <legend>, which gets a spacer instead
  // (see `labelWithHelp`).
  const { label, notch } = labelWithHelp(fieldLabel(field), help);
  const helpAdornment = help.trim() ? <HelpTip text={help} size={HELP_TIP_IN_LABEL_SIZE} /> : undefined;
  const extFieldTypes = useExtensionFieldTypes();
  const isRequired = isEnforcedRequiredField(field);

  // Sanitize: ensure value passed to MUI is always the expected primitive type
  const strVal = typeof value === "string" ? value : (value != null ? safeString(value) : "");
  const numVal = typeof value === "number" ? value : (value != null && value !== "" ? Number(value) : "");

  const custom = extFieldTypes[field.type];

  const control = (() => {
    // Extension-contributed field type: render its editor. Missing/disabled/
    // unlicensed → not in the registry → falls through to the built-in switch
    // (default text input), so the stored value stays editable, never lost.
    if (custom?.contribution.editor) {
      const Editor = custom.contribution.editor;
      return (
        <ExtensionBoundary extensionKey={custom.extKey}>
          <Editor
            field={{ key: field.key, label: fieldLabel(field), type: field.type, config: field.config }}
            value={value}
            config={field.config ?? custom.contribution.defaultConfig}
            onChange={onChange}
            error={error}
          />
        </ExtensionBoundary>
      );
    }
    switch (field.type) {
    case "single_select":
      return (
        <FormControl size="small" required={isRequired} error={!!error} sx={{ minWidth: 200 }}>
          <InputLabel>{label}</InputLabel>
          <Select
            value={strVal}
            label={notch}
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
                      }}
                    />
                  )}
                  {optLabel(opt)}
                </Box>
              </MenuItem>
            ))}
          </Select>
          {error && <FormHelperText>{error}</FormHelperText>}
        </FormControl>
      );
    case "multiple_select": {
      const arrVal: string[] = Array.isArray(value) ? value.map((v) => typeof v === "string" ? v : safeString(v)) : (strVal ? [strVal] : []);
      return (
        <FormControl size="small" required={isRequired} error={!!error} sx={{ minWidth: 200 }}>
          {/* The theme floats every label and notches every outline
              (UI_GUIDELINES §3.5), so the displayEmpty placeholder below
              renders under a label that is already on the border. */}
          <InputLabel>{label}</InputLabel>
          <Select
            multiple
            value={arrVal}
            label={notch}
            onChange={(e) => {
              const v = e.target.value;
              onChange(typeof v === "string" ? v.split(",") : v);
            }}
            displayEmpty
            renderValue={(selected) => {
              const arr = selected as string[];
              if (arr.length === 0) {
                return (
                  <Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic" }}>
                    {t("common:labels.selectMultiple", { defaultValue: "Select one or more…" })}
                  </Typography>
                );
              }
              return (
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                  {orderByOptions(arr, field.options).map((key) => {
                    const opt = field.options?.find((o) => o.key === key);
                    return (
                      <Chip
                        key={key}
                        size="small"
                        label={opt ? optLabel(opt) : key}
                        onMouseDown={(e) => e.stopPropagation()}
                        onDelete={() => onChange(arrVal.filter((v) => v !== key))}
                        sx={{
                          height: 22,
                          ...(opt?.color
                            ? {
                                bgcolor: opt.color,
                                color: readableTextColor(opt.color),
                                "& .MuiChip-deleteIcon": { color: readableTextColor(opt.color), opacity: 0.85 },
                              }
                            : {}),
                        }}
                      />
                    );
                  })}
                </Box>
              );
            }}
          >
            {field.options?.map((opt) => {
              const checked = arrVal.includes(opt.key);
              return (
                <MenuItem key={opt.key} value={opt.key}>
                  <Checkbox size="small" checked={checked} sx={{ p: 0.5, mr: 1 }} />
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    {opt.color && (
                      <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: opt.color }} />
                    )}
                    {optLabel(opt)}
                  </Box>
                </MenuItem>
              );
            })}
          </Select>
          {error && <FormHelperText>{error}</FormHelperText>}
        </FormControl>
      );
    }
    case "cost":
      if (!canViewCosts) {
        return (
          <TextField
            size="small"
            label={label}
            value={t("cards:utils.costRestricted")}
            disabled
            slotProps={{
              input: {
                label: notch,
                startAdornment: (
                  <InputAdornment position="start">
                    <MaterialSymbol icon="lock" size={14} />
                  </InputAdornment>
                ),
              },
            }}
            sx={{ minWidth: 200 }}
          />
        );
      }
      return (
        <TextField
          size="small"
          label={label}
          type="number"
          required={isRequired}
          error={!!error}
          helperText={numberHelper}
          value={numVal}
          onChange={(e) =>
            onChange(e.target.value ? Number(e.target.value) : undefined)
          }
          slotProps={{
            input: {
              label: notch,
              // The Riyal sign stands at the far left in both directions.
              ...(isRtlLocale(i18n.language) && currencySymbol === (currencySymbolOverride("SAR") ?? "SAR")
                ? { endAdornment: <InputAdornment position="end">{currencySymbol}</InputAdornment> }
                : {
                    startAdornment: (
                      <InputAdornment position="start">{currencySymbol || "$"}</InputAdornment>
                    ),
                  }),
            },
          }}
          sx={{ minWidth: 200 }}
        />
      );
    case "number":
      return (
        <TextField
          size="small"
          label={label}
          slotProps={{ input: { label: notch } }}
          type="number"
          required={isRequired}
          error={!!error}
          helperText={numberHelper}
          value={numVal}
          onChange={(e) =>
            onChange(e.target.value ? Number(e.target.value) : undefined)
          }
          sx={{ minWidth: 200 }}
        />
      );
    case "percentage":
      return (
        <PercentageInput
          label={fieldLabel(field)}
          labelAdornment={helpAdornment}
          required={isRequired}
          error={error}
          value={value}
          onChange={onChange}
        />
      );
    case "boolean":
      // A Yes / No dropdown with None to clear, like a single-select: an
      // unset boolean is not "off" (#1266).
      return (
        <BooleanField
          label={fieldLabel(field)}
          labelAdornment={helpAdornment}
          required={isRequired}
          error={error}
          value={value}
          onChange={onChange}
        />
      );
    case "date":
      return (
        <DateField
          size="small"
          label={label}
          slotProps={{ input: { label: notch } }}
          required={isRequired}
          error={!!error}
          helperText={error}
          value={strVal}
          onChange={(v) => onChange(v || undefined)}
          sx={{ minWidth: 200 }}
        />
      );
    case "url":
      return (
        <TextField
          size="small"
          label={label}
          slotProps={{ input: { label: notch } }}
          type="url"
          placeholder="https://"
          required={isRequired}
          value={strVal}
          onChange={(e) => onChange(e.target.value || undefined)}
          error={!!error}
          helperText={error}
          sx={{ minWidth: 300 }}
        />
      );
    case "multiline_text":
      return (
        <TextField
          size="small"
          label={label}
          slotProps={{ input: { label: notch }, ...contentSlot(strVal) }}
          required={isRequired}
          error={!!error}
          helperText={error}
          value={strVal}
          onChange={(e) => onChange(e.target.value || undefined)}
          multiline
          minRows={3}
          maxRows={10}
          fullWidth
          sx={{ minWidth: 300 }}
        />
      );
    default:
      if (field.key in RM_CODE_FIELD_DOMAINS) {
        return (
          <RmCodeFieldEditor
            field={field}
            value={strVal}
            onChange={onChange}
            label={fieldLabel(field)}
          />
        );
      }
      return (
        <TextField
          size="small"
          label={label}
          slotProps={{ input: { label: notch }, ...contentSlot(strVal) }}
          required={isRequired}
          error={!!error}
          helperText={error}
          value={strVal}
          onChange={(e) => onChange(e.target.value || undefined)}
          sx={{ minWidth: 300 }}
        />
      );
    }
  })();

  const hintNode =
    hint && !error ? (
      <FormHelperText data-testid={`field-hint-${field.key}`} sx={{ mx: 1.75 }}>
        {hint}
      </FormHelperText>
    ) : null;

  // Core controls carry the help icon in their floating label (above). An
  // extension's own editor takes a string label, so its icon sits beside the
  // control, centred on a 40 px input's first line ((40 - 14) / 2 = 13 px).
  if (custom?.contribution.editor) {
    return (
      <Box sx={{ display: "flex", alignItems: "flex-start" }}>
        <Box sx={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
          {control}
          {hintNode}
        </Box>
        {help && (
          <Box sx={{ pt: "13px", flexShrink: 0, lineHeight: 0 }}>
            <HelpTip text={help} />
          </Box>
        )}
      </Box>
    );
  }
  return (
    <Box sx={{ display: "flex", flexDirection: "column" }}>
      {control}
      {hintNode}
    </Box>
  );
}
