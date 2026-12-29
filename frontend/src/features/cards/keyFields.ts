/**
 * The few fields that say most about a card, for the places that show a card
 * at a glance: the Overview's key facts, the Inventory preview and the layer
 * drawer. The metamodel decides: nothing here names a field.
 */
import type { CardType, FieldDef } from "@/types";
import { isEmptyAttrValue, isEnforcedRequiredField } from "@/lib/fieldRules";
import { CARD_DETAIL_INTERNAL_FIELD_KEYS } from "./sections/cardDetailUtils";
import { customSectionsOf, makeSectionConfigReader } from "./sectionConfig";

/** Long prose has its own section; a glance has no room for it. */
const LONG_FIELD_TYPES: ReadonlySet<string> = new Set(["multiline_text"]);

export const KEY_FIELD_LIMIT = 6;

export interface KeyFieldOptions {
  /** Hidden on this card: the subtype's `hidden_fields` and what extensions hide. */
  hiddenFieldKeys: ReadonlySet<string>;
  /** `false` leaves cost fields out. The API strips them for the same reader. */
  canViewCosts?: boolean;
  /** Also offer the fields shown inside the Description section. */
  includeDescriptionFields?: boolean;
  limit?: number;
  /** Leaves out a section (`custom:<index>`) whose fields are on screen anyway. */
  skipSection?: (key: string) => boolean;
}

/**
 * Filled, visible fields of the type, at most `limit`: the required ones win a
 * place first, then the ones that weigh most in data quality, then the order
 * the metamodel lists them in. They are returned in metamodel order. A section
 * hidden in Card Layout gives no field.
 */
export function pickKeyFields(
  type: CardType | null | undefined,
  attributes: Record<string, unknown> | null | undefined,
  {
    hiddenFieldKeys,
    canViewCosts = true,
    includeDescriptionFields = false,
    limit = KEY_FIELD_LIMIT,
    skipSection,
  }: KeyFieldOptions,
): FieldDef[] {
  if (!type) return [];
  const custom = customSectionsOf(type.fields_schema);
  const layout = makeSectionConfigReader(type.section_config, custom);
  const sections = custom.filter(
    (_, i) => !layout.hidden(`custom:${i}`) && !skipSection?.(`custom:${i}`),
  );
  if (includeDescriptionFields && !layout.hidden("description")) {
    sections.unshift(
      ...(type.fields_schema ?? []).filter((s) => s.section === "__description"),
    );
  }
  const candidates = sections
    .flatMap((s) => s.fields ?? [])
    .filter((f) => {
      const value = attributes?.[f.key];
      return (
        !hiddenFieldKeys.has(f.key) &&
        !CARD_DETAIL_INTERNAL_FIELD_KEYS.has(f.key) &&
        !LONG_FIELD_TYPES.has(f.type) &&
        (canViewCosts || f.type !== "cost") &&
        value !== false &&
        !isEmptyAttrValue(value)
      );
    })
    .map((field, index) => ({ field, index }));
  return [...candidates]
    .sort(
      (a, b) =>
        Number(isEnforcedRequiredField(b.field)) - Number(isEnforcedRequiredField(a.field)) ||
        (b.field.weight ?? 1) - (a.field.weight ?? 1) ||
        a.index - b.index,
    )
    .slice(0, limit)
    .sort((a, b) => a.index - b.index)
    .map((c) => c.field);
}
