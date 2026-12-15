/** Metadata-quality helpers for the catalog inspector: read from the DTO, never inferred. */
import type { CatalogGraph, CatalogGraphTable } from "@/types";

/** "column_defaults" → its translated label, or "Column defaults" when none is defined. */
export function humanizeKey(key: string): string {
  const s = key.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The quality points one table carries, read from its DTO and the findings naming it. */
export function tableQuality(graph: CatalogGraph, table: CatalogGraphTable, t: (k: string, o?: Record<string, unknown>) => string) {
  const items: { severity: "info" | "warning"; text: string; key: string }[] = [];
  const cols = table.columns;
  const nullUnknown = cols.filter((c) => c.nullable === null).length;
  const typeMissing = cols.filter((c) => !c.native_type).length;
  const unmapped = cols.filter((c) => c.native_type && !c.type_mapped).length;
  const arrayOrder = cols.filter((c) => c.ordinal_basis === "array_order").length;
  const unverifiedKeys = table.keys.filter((k) => !k.order_verified && k.column_ids.length > 1).length;
  if (!table.constraints_reported) items.push({ key: "constraints", severity: "info", text: t("dataModels.catalog.constraintsNotReported") });
  if (nullUnknown) items.push({ key: "null", severity: "warning", text: t("dataModels.catalog.finding.SRC_NULLABILITY_UNKNOWN", { count: nullUnknown, of: cols.length }) });
  if (typeMissing) items.push({ key: "type", severity: "warning", text: t("dataModels.catalog.finding.SRC_NATIVE_TYPE_MISSING", { count: typeMissing, of: cols.length }) });
  if (unmapped) items.push({ key: "unmapped", severity: "info", text: t("dataModels.catalog.finding.SRC_TYPE_UNMAPPED", { count: unmapped, of: cols.length }) });
  if (arrayOrder) items.push({ key: "order", severity: "info", text: t("dataModels.catalog.finding.SRC_ORDINAL_FROM_ARRAY", { count: arrayOrder, of: cols.length }) });
  if (unverifiedKeys) items.push({ key: "keys", severity: "warning", text: t("dataModels.catalog.finding.SRC_KEY_ORDER_UNVERIFIED", { count: unverifiedKeys, of: table.keys.length }) });
  if (table.foreign_keys_out_of_scope) items.push({ key: "scope", severity: "info", text: t("dataModels.catalog.outOfScopeFks", { count: table.foreign_keys_out_of_scope }) });
  if (table.foreign_keys_parent_missing) items.push({ key: "missing", severity: "warning", text: t("dataModels.catalog.parentMissing", { count: table.foreign_keys_parent_missing }) });
  if (table.role === "boundary") items.push({ key: "boundary", severity: "info", text: t("dataModels.catalog.boundaryHelp", { shown: cols.length, count: table.column_count }) });
  const named = graph.findings.filter((f) => f.table_ids.includes(table.id)).map((f) => f.code);
  return { items, named };
}

