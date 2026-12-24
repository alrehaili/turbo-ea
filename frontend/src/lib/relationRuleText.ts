import i18n from "@/i18n";

/**
 * The text of a refusal by the backend's relationship rules
 * (`backend/app/services/relation_rules.py`) in the reader's language, or
 * `undefined` when `detail` is some other error.
 *
 * The server sends the names of a relation type, card type or field in every
 * language it knows (`{ en, ar, … }`); a card's name is a plain string.
 */
export function relationRuleText(detail: unknown): string | undefined {
  if (typeof detail !== "object" || detail === null) return undefined;
  const { code, params } = detail as { code?: unknown; params?: unknown };
  if (typeof code !== "string") return undefined;
  const key = `validation:relationRule.${code}`;
  if (!i18n.exists(key)) return undefined;
  const values: Record<string, unknown> = {};
  for (const [name, value] of Object.entries((params ?? {}) as Record<string, unknown>)) {
    if (typeof value === "object" && value !== null) {
      const names = value as Record<string, string>;
      values[name] = names[i18n.language] ?? names[i18n.language?.split("-")[0]] ?? names.en;
    } else {
      values[name] = value;
    }
  }
  return i18n.t(key, { ...values, interpolation: { escapeValue: false } });
}
