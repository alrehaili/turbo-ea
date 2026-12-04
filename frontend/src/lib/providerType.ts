/**
 * Which card type stands behind a card's "vendor" field, and through which
 * relation type it is linked.
 *
 * The generic `Provider` type is superseded by `ServiceProvider` under the NORA
 * profile (and hidden there), so the vendor picker must never hard-code
 * `Provider`: it searches, creates and links the first candidate type that is
 * visible and that some relation type connects to the card's type. When no
 * visible candidate is related, the first visible one is still searched (the
 * pick is kept as vendor text, with nothing to link); when no candidate is
 * visible at all, there is no provider to pick and the vendor field is plain
 * text.
 */
import type { CardType, RelationType } from "@/types";

/** Candidate provider types, most specific last; the first that qualifies wins. */
export const PROVIDER_TYPE_CANDIDATES: readonly string[] = ["Provider", "ServiceProvider"];

export interface ProviderLink {
  /** The provider card type to search and create. */
  providerTypeKey: string;
  /** The relation type that links it to the card's type; null when none does. */
  relationType: RelationType | null;
  /** Whether the provider is the relation's source side. */
  providerIsSource: boolean;
}

/**
 * The provider link for `cardTypeKey`, or `null` when no visible provider type
 * is related to it. Several relation types may connect the pair, and the field
 * carries one vendor link, so the choice is the lowest `sort_order`, then key.
 */
export function resolveProviderLink(
  types: CardType[],
  relationTypes: RelationType[],
  cardTypeKey: string,
): ProviderLink | null {
  if (!cardTypeKey) return null;
  let unlinked: ProviderLink | null = null;
  for (const providerTypeKey of PROVIDER_TYPE_CANDIDATES) {
    const providerType = types.find((t) => t.key === providerTypeKey);
    if (!providerType || providerType.is_hidden) continue;
    const candidates = relationTypes.filter(
      (r) =>
        !r.is_hidden &&
        ((r.source_type_key === providerTypeKey && r.target_type_key === cardTypeKey) ||
          (r.target_type_key === providerTypeKey && r.source_type_key === cardTypeKey)),
    );
    if (candidates.length === 0) {
      unlinked ??= { providerTypeKey, relationType: null, providerIsSource: true };
      continue;
    }
    const relationType = [...candidates].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.key.localeCompare(b.key),
    )[0];
    return {
      providerTypeKey,
      relationType,
      providerIsSource: relationType.source_type_key === providerTypeKey,
    };
  }
  return unlinked;
}
