/**
 * Which fields a card shows while it is read (UX-04). One rule for every
 * section that lists a card's fields; forms never ask it, they offer them all.
 *
 * It decides on layout only: a field folded away here is empty, optional and
 * one the reader may see. It never changes a value, a score or a permission.
 */
import { useEffect, useState } from "react";
import type { FieldDef } from "@/types";
import { isEmptyAttrValue } from "@/lib/fieldRules";

/** A field whose value this reader is not given. Whether it holds one is not
 * known here, so it is never called empty, missing or optional. */
export function isRestrictedField(field: Pick<FieldDef, "type">, canViewCosts: boolean): boolean {
  return field.type === "cost" && !canViewCosts;
}

/** Shown without asking: it has a value (an explicit No and a 0 are values),
 * the type requires it, or it says that its value is restricted. */
export function isShownByDefault(
  field: FieldDef,
  attributes: Record<string, unknown> | null | undefined,
  canViewCosts = true,
): boolean {
  return (
    !!field.required ||
    isRestrictedField(field, canViewCosts) ||
    !isEmptyAttrValue(attributes?.[field.key])
  );
}

export interface OptionalFields {
  /** The fields to draw now, in the order they were given. */
  shown: FieldDef[];
  /** How many empty optional fields there are, folded away or not. */
  optionalCount: number;
  showOptional: boolean;
  toggleOptional: () => void;
}

/**
 * Folds the empty optional fields of a section until the reader asks for them.
 * The choice lasts as long as the section is on screen; nothing is stored.
 *
 * `revealOn`: a new value unfolds them, for a jump to a field a reader may not
 * edit — the jump would otherwise end at a section that does not show it.
 */
export function useOptionalFields(
  fields: FieldDef[],
  attributes: Record<string, unknown> | null | undefined,
  canViewCosts: boolean,
  revealOn?: number,
): OptionalFields {
  const [showOptional, setShowOptional] = useState(false);
  useEffect(() => {
    if (revealOn !== undefined) setShowOptional(true);
  }, [revealOn]);
  const byDefault = fields.filter((f) => isShownByDefault(f, attributes, canViewCosts));
  return {
    shown: showOptional ? fields : byDefault,
    optionalCount: fields.length - byDefault.length,
    showOptional,
    toggleOptional: () => setShowOptional((v) => !v),
  };
}
