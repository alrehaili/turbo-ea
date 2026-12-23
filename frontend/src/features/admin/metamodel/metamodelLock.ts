/**
 * The GovOrg metamodel's lock, as the editors read it.
 *
 * A type or relation type with `source_profile` belongs to the shipped
 * definition: its structure changes only with a new release. The backend
 * decides (409 `metamodel_locked`); this only keeps the editors from offering
 * what it would refuse, and says why in the user's language.
 */
import type { TFunction } from "i18next";
import type { FieldDef } from "@/types";

export function isDefinitionRow(row: { source_profile?: string | null } | null | undefined): boolean {
  return !!row?.source_profile;
}

/** A field of the definition: no move, no delete. */
export function isDefinitionField(field: FieldDef | null | undefined): boolean {
  return !!field?.ref;
}

/** Whether the field editor has anything to offer: a local field, or a
 * definition list the workspace may extend. */
export function canEditField(field: FieldDef | null | undefined): boolean {
  return !isDefinitionField(field) || !!field?.open_options;
}

/** The refusal in the user's language, or the error's own message. */
export function metamodelErrorMessage(err: unknown, t: TFunction, fallback: string): string {
  const detail = (err as { detail?: { error?: unknown; items?: unknown } } | null)?.detail;
  if (detail && typeof detail === "object" && detail.error === "metamodel_locked") {
    const items = Array.isArray(detail.items) ? detail.items.join(", ") : "";
    return t("admin:metamodel.release.locked", { items });
  }
  return err instanceof Error && err.message ? err.message : fallback;
}
