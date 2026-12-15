/**
 * The catalog explorer's tree, from what the source said and nothing else.
 *
 * Levels: database service → database → schema → Tables / Views → table.
 * A service or database name comes from the scope the administrator captured
 * from OpenMetadata; when the server does not send one, that level is left out
 * rather than guessed. A table is a view only when its `table_type` says so;
 * one whose type the source did not report goes under "Other", never under
 * Tables. Pure functions: no React.
 */
import { createElement, type ReactNode } from "react";
import type { CatalogGraph, CatalogSchemaRef, CatalogTableRow } from "@/types";

export interface DatabaseGroup {
  database: string | null;
  schemas: CatalogSchemaRef[];
}

export interface ServiceGroup {
  service: string | null;
  databases: DatabaseGroup[];
}

/** Schemas grouped by service then database, in the order the server listed them. */
export function groupSchemas(schemas: CatalogSchemaRef[]): ServiceGroup[] {
  const services: ServiceGroup[] = [];
  for (const s of schemas) {
    const svcName = s.service ?? null;
    let svc = services.find((g) => g.service === svcName);
    if (!svc) {
      svc = { service: svcName, databases: [] };
      services.push(svc);
    }
    const dbName = s.database ?? null;
    let db = svc.databases.find((d) => d.database === dbName);
    if (!db) {
      db = { database: dbName, schemas: [] };
      svc.databases.push(db);
    }
    db.schemas.push(s);
  }
  return services;
}

export type TableKind = "table" | "view" | "other";
export const TABLE_KINDS: TableKind[] = ["table", "view", "other"];

/** OpenMetadata table types: Regular, External, Partitioned, Iceberg, … and View, MaterializedView, SecureView. */
export function tableKind(tableType: string | null): TableKind {
  if (!tableType) return "other";
  return /view/i.test(tableType) ? "view" : "table";
}

export function groupRows(rows: CatalogTableRow[]): Record<TableKind, CatalogTableRow[]> {
  const out: Record<TableKind, CatalogTableRow[]> = { table: [], view: [], other: [] };
  for (const r of rows) out[tableKind(r.table_type)].push(r);
  return out;
}

/** OpenMetadata FQN segments, quotes honoured (mirrors `services/catalog/fqn.py`). */
export function splitFqn(fqn: string): string[] {
  const parts: string[] = [];
  let buf = "";
  let quoted = false;
  for (const ch of fqn) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "." && !quoted) {
      parts.push(buf);
      buf = "";
    } else buf += ch;
  }
  parts.push(buf);
  return parts;
}

/** True when the table's FQN sits directly under the schema's FQN. */
export function isInSchema(tableFqn: string, schemaFqn: string): boolean {
  const t = splitFqn(tableFqn);
  const s = splitFqn(schemaFqn);
  return t.length === s.length + 1 && s.every((seg, i) => seg === t[i]);
}

/** A table in the selection: its catalog row when the list supplied it, its name always. */
export interface SelectedTable {
  id: string;
  name: string;
  row?: CatalogTableRow;
}

/**
 * The tables the open diagram drew because a selected table references them
 * (referenced parents and boundary stubs) that sit in the same schema, as
 * entries the selection can take. A table outside the schema is left out: one
 * diagram reads one schema's selection.
 */
export function referencedTables(graph: CatalogGraph, schemaFqn: string): SelectedTable[] {
  return graph.tables
    .filter((t) => t.role !== "selected" && isInSchema(t.fqn, schemaFqn))
    .map((t) => ({ id: t.source_id, name: t.name }));
}

/** Whether the selection differs from what the open diagram was drawn from. */
export function selectionChanged(selected: Iterable<string>, opened: readonly string[] | null): boolean {
  if (!opened) return true;
  const a = new Set(selected);
  if (a.size !== opened.length) return true;
  return opened.some((id) => !a.has(id));
}

/**
 * A long identifier with a break opportunity after each `_`, `.` and `-`, so
 * it wraps between its words ("budget_audit_ / events") before it is ever
 * split inside one.
 */
export function breakable(name: string): ReactNode {
  const parts = name.split(/(?<=[_.-])/);
  return parts.length < 2 ? name : parts.map((p, i) => (i ? [createElement("wbr", { key: i }), p] : p));
}
