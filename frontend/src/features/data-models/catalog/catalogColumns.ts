/**
 * What a catalog column's badges and nullability say, from the source's flags
 * and keys only. Shared by the table node, the inspector and the legend.
 */
import type { CatalogGraphColumn, CatalogGraphTable } from "@/types";

export function nullText(c: CatalogGraphColumn, t: (k: string) => string): string {
  if (c.nullable === null) return t("dataModels.catalog.nullUnknown");
  return c.nullable ? t("dataModels.catalog.nullable") : t("dataModels.catalog.notNull");
}

export type ColumnBadge = "PK" | "FK" | "UQ" | "UQ+";

/** The key badges a column carries, from the source's flags and keys only. */
export function columnBadges(table: CatalogGraphTable, c: CatalogGraphColumn): ColumnBadge[] {
  const out: ColumnBadge[] = [];
  if (c.primary_key) out.push("PK");
  if (c.foreign_key) out.push("FK");
  const uniqueKeys = table.keys.filter((k) => k.kind === "unique" && k.column_ids.includes(c.id));
  const single = (c.unique && !c.primary_key) || uniqueKeys.some((k) => k.column_ids.length === 1);
  if (single) out.push("UQ");
  if (uniqueKeys.some((k) => k.column_ids.length > 1)) out.push("UQ+");
  return out;
}

/** The other columns of each composite unique key the column is in, for its tooltip. */
export function compositePartners(table: CatalogGraphTable, c: CatalogGraphColumn): string[] {
  const names = new Map(table.columns.map((x) => [x.id, x.name]));
  return table.keys
    .filter((k) => k.kind === "unique" && k.column_ids.length > 1 && k.column_ids.includes(c.id))
    .map((k) => k.column_ids.map((id) => names.get(id) ?? "?").join(", "));
}

export const BADGE_COLOR: Record<ColumnBadge, "warning" | "info" | "success" | "secondary"> = {
  PK: "warning",
  FK: "info",
  UQ: "success",
  "UQ+": "success",
};

