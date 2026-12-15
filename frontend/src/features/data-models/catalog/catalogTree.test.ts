import { describe, expect, it } from "vitest";
import {
  groupRows,
  groupSchemas,
  isInSchema,
  referencedTables,
  selectionChanged,
  splitFqn,
  tableKind,
} from "./catalogTree";
import { GRAPH } from "./catalogTestGraph";
import type { CatalogSchemaRef, CatalogTableRow } from "@/types";

const schema = (id: string, service?: string | null, database?: string | null): CatalogSchemaRef => ({
  id,
  fqn: `${service ?? "s"}.${database ?? "d"}.${id}`,
  name: id,
  service,
  database,
});

const row = (id: string, table_type: string | null): CatalogTableRow => ({
  id,
  name: id,
  fqn: `svc.db.app.${id}`,
  table_type,
  column_count: 1,
  foreign_key_count: 0,
  constraints_reported: true,
  catalog_version: null,
  catalog_updated_at: null,
});

describe("groupSchemas", () => {
  it("groups by service then database, in the order the server listed them", () => {
    const groups = groupSchemas([
      schema("public", "Sample Service", "sample_dev"),
      schema("sales", "Warehouse", "dw"),
      schema("testing", "Sample Service", "sample_dev"),
      schema("archive", "Sample Service", "old_db"),
    ]);
    expect(groups.map((g) => g.service)).toEqual(["Sample Service", "Warehouse"]);
    expect(groups[0].databases.map((d) => d.database)).toEqual(["sample_dev", "old_db"]);
    expect(groups[0].databases[0].schemas.map((s) => s.id)).toEqual(["public", "testing"]);
  });

  it("keeps a level the server did not name as null instead of inventing one", () => {
    const groups = groupSchemas([schema("a"), schema("b", null, null)]);
    expect(groups).toHaveLength(1);
    expect(groups[0].service).toBeNull();
    expect(groups[0].databases).toEqual([{ database: null, schemas: [expect.objectContaining({ id: "a" }), expect.objectContaining({ id: "b" })] }]);
  });

  it("groups nothing for no schemas", () => {
    expect(groupSchemas([])).toEqual([]);
  });
});

describe("tableKind and groupRows", () => {
  it("calls a table a view only when its type says so, and an unreported type other", () => {
    expect(tableKind("View")).toBe("view");
    expect(tableKind("MaterializedView")).toBe("view");
    expect(tableKind("SecureView")).toBe("view");
    expect(tableKind("Regular")).toBe("table");
    expect(tableKind("Partitioned")).toBe("table");
    expect(tableKind(null)).toBe("other");
    expect(tableKind("")).toBe("other");
  });

  it("files every row under exactly one kind", () => {
    const g = groupRows([row("a", "Regular"), row("b", "View"), row("c", null), row("d", "External")]);
    expect(g.table.map((r) => r.id)).toEqual(["a", "d"]);
    expect(g.view.map((r) => r.id)).toEqual(["b"]);
    expect(g.other.map((r) => r.id)).toEqual(["c"]);
  });
});

describe("splitFqn and isInSchema", () => {
  it("splits on dots outside quotes only", () => {
    expect(splitFqn("svc.db.app.orders")).toEqual(["svc", "db", "app", "orders"]);
    expect(splitFqn('svc."my.db".app.orders')).toEqual(["svc", "my.db", "app", "orders"]);
    expect(splitFqn("one")).toEqual(["one"]);
  });

  it("is true only for a table directly under the schema", () => {
    expect(isInSchema("svc.db.app.orders", "svc.db.app")).toBe(true);
    expect(isInSchema('svc."my.db".app.orders', 'svc."my.db".app')).toBe(true);
    expect(isInSchema("svc.db.other.orders", "svc.db.app")).toBe(false);
    expect(isInSchema("svc.db.app", "svc.db.app")).toBe(false);
    expect(isInSchema("svc.db.app.x.y", "svc.db.app")).toBe(false);
    // a quoted segment is not the same as the dotted path it spells
    expect(isInSchema('svc."db.app".orders', "svc.db.app")).toBe(false);
  });
});

describe("referencedTables", () => {
  it("offers the drawn parents and boundary stubs of the same schema, by source id", () => {
    expect(referencedTables(GRAPH, "demo_svc.demo_db.app")).toEqual([
      { id: "src-t-customers", name: "customers" },
      { id: "src-t-coupons", name: "coupons" },
    ]);
  });

  it("leaves out a referenced table in another schema", () => {
    const graph = {
      ...GRAPH,
      tables: GRAPH.tables.map((t) => (t.id === "t-coupons" ? { ...t, fqn: "demo_svc.demo_db.other.coupons" } : t)),
    };
    expect(referencedTables(graph, "demo_svc.demo_db.app").map((t) => t.name)).toEqual(["customers"]);
  });
});

describe("selectionChanged", () => {
  it("is changed when nothing is open yet", () => {
    expect(selectionChanged(["a"], null)).toBe(true);
    expect(selectionChanged([], null)).toBe(true);
  });

  it("ignores order but sees an added, removed or swapped table", () => {
    expect(selectionChanged(["a", "b"], ["b", "a"])).toBe(false);
    expect(selectionChanged(["a", "b", "c"], ["a", "b"])).toBe(true);
    expect(selectionChanged(["a"], ["a", "b"])).toBe(true);
    expect(selectionChanged(["a", "c"], ["a", "b"])).toBe(true);
  });
});
