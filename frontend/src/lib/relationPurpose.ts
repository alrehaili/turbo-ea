/**
 * What a relation type is for, in the order a card lists the groups. Mirrors
 * `backend/app/core/relation_purposes.py`; the labels are `relationPurpose.<key>`
 * in `common.json`. A metamodel that sets no purpose keeps the ungrouped list.
 */
export const RELATION_PURPOSES = [
  "ownership",
  "strategy",
  "service",
  "structure",
  "execution",
  "use",
  "data",
  "technology",
  "provider",
  "security",
  "change",
] as const;

export type RelationPurpose = (typeof RELATION_PURPOSES)[number];

/** The purpose of a type, or `other` for one that has none (or an unknown one). */
export function purposeOf(rt: { purpose?: string | null }): RelationPurpose | "other" {
  const known = RELATION_PURPOSES.find((p) => p === rt.purpose);
  return known ?? "other";
}

export const usesPurposes = (rts: { purpose?: string | null }[]): boolean =>
  rts.some((rt) => purposeOf(rt) !== "other");

/** `items` by purpose, in display order, `other` last, empty groups left out. */
export function groupByPurpose<T>(
  items: T[],
  typeOf: (item: T) => { purpose?: string | null },
): { purpose: RelationPurpose | "other"; items: T[] }[] {
  return [...RELATION_PURPOSES, "other" as const]
    .map((purpose) => ({ purpose, items: items.filter((i) => purposeOf(typeOf(i)) === purpose) }))
    .filter((g) => g.items.length > 0);
}
