/**
 * A small, invented catalog graph for the explorer's tests (no real names):
 * `orders` (selected) references `customers` (closure, mandatory),
 * `orders.coupon_id` references `coupons` (boundary, unknown optionality),
 * and `customers.referrer_id` references `customers` (self, optional).
 */
import type { CatalogGraph, CatalogGraphColumn, CatalogGraphTable } from "@/types";

function col(id: string, name: string, over: Partial<CatalogGraphColumn> = {}): CatalogGraphColumn {
  return {
    id,
    name,
    ordinal: 1,
    ordinal_basis: "source",
    native_type: "VARCHAR(40)",
    data_type: "VARCHAR",
    logical_hint: "text",
    type_mapped: true,
    length: 40,
    precision: null,
    scale: null,
    nullable: false,
    nullable_basis: "source",
    primary_key: false,
    unique: false,
    foreign_key: false,
    ...over,
  };
}

function table(id: string, name: string, role: CatalogGraphTable["role"], columns: CatalogGraphColumn[], over: Partial<CatalogGraphTable> = {}): CatalogGraphTable {
  return {
    id,
    role,
    source_id: `src-${id}`,
    fqn: `demo_svc.demo_db.app.${name}`,
    name,
    namespace: "demo_db.app",
    table_type: "Regular",
    catalog_version: "0.2",
    catalog_updated_at: 1_700_000_000_000,
    constraints_reported: true,
    columns,
    column_count: columns.length,
    keys: [],
    foreign_keys_out_of_scope: 0,
    foreign_keys_parent_missing: 0,
    source_link: `https://catalog.example.test/table/demo_svc.demo_db.app.${name}`,
    ...over,
  };
}

export const ORDERS = table(
  "t-orders",
  "orders",
  "selected",
  [
    col("c-o-id", "id", { native_type: "BIGINT", primary_key: true }),
    col("c-o-cust", "customer_id", { native_type: "BIGINT", foreign_key: true }),
    col("c-o-coupon", "coupon_id", { native_type: "BIGINT", foreign_key: true, nullable: null, nullable_basis: "unknown" }),
    col("c-o-geo", "ship_to", { native_type: "GEOGRAPHY", logical_hint: null, type_mapped: false }),
  ],
  {
    foreign_keys_out_of_scope: 2,
    keys: [{ id: "k-o", kind: "primary", column_ids: ["c-o-id"], order_verified: true }],
  },
);
export const CUSTOMERS = table(
  "t-customers",
  "customers",
  "closure",
  [
    col("c-c-id", "id", { primary_key: true }),
    col("c-c-region", "region"),
    col("c-c-tenant", "tenant", { primary_key: true }),
    col("c-c-ref", "referrer_id", { nullable: true, foreign_key: true }),
  ],
  {
    constraints_reported: false,
    keys: [{ id: "k-c", kind: "primary", column_ids: ["c-c-id", "c-c-tenant"], order_verified: false }],
  },
);
export const COUPONS = table("t-coupons", "coupons", "boundary", [col("c-k-id", "id", { primary_key: true })], {
  column_count: 6,
  source_link: null,
});

export const GRAPH: CatalogGraph = {
  connection: { id: "conn-1", name: "Demo catalog", provider: "openmetadata" },
  schema: { id: "schema-1", fqn: "demo_svc.demo_db.app" },
  closure: "parents",
  fetched_at: "2026-12-13T10:00:00Z",
  content_hash: "hash-1",
  tables: [ORDERS, CUSTOMERS, COUPONS],
  relationships: [
    {
      id: "r-cust",
      child_table_id: "t-orders",
      parent_table_id: "t-customers",
      child_column_ids: ["c-o-cust"],
      parent_column_ids: ["c-c-id"],
      child_columns: ["customer_id"],
      parent_columns: ["id"],
      self_reference: false,
      parent_optionality: "mandatory",
      child_min: "zero",
      child_max: "many",
      child_max_basis: "no_key_reported",
      parent_key: "primary",
      relationship_type: "MANY_TO_ONE",
      parallel_index: 0,
      parallel_count: 1,
    },
    {
      id: "r-coupon",
      child_table_id: "t-orders",
      parent_table_id: "t-coupons",
      child_column_ids: ["c-o-coupon"],
      parent_column_ids: ["c-k-id"],
      child_columns: ["coupon_id"],
      parent_columns: ["id"],
      self_reference: false,
      parent_optionality: "unknown",
      child_min: "zero",
      child_max: "many",
      child_max_basis: "no_key_reported",
      parent_key: "primary",
      relationship_type: null,
      parallel_index: 0,
      parallel_count: 1,
    },
    {
      id: "r-self",
      child_table_id: "t-customers",
      parent_table_id: "t-customers",
      child_column_ids: ["c-c-ref"],
      parent_column_ids: ["c-c-id"],
      child_columns: ["referrer_id"],
      parent_columns: ["id"],
      self_reference: true,
      parent_optionality: "optional",
      child_min: "zero",
      child_max: "one",
      child_max_basis: "key",
      parent_key: "primary",
      relationship_type: "ONE_TO_ONE",
      parallel_index: 0,
      parallel_count: 1,
    },
  ],
  findings: [
    { code: "SRC_NULLABILITY_UNKNOWN", severity: "warning", count: 1, of: 9, table_ids: ["t-orders"] },
    { code: "CONSTRAINTS_NOT_REPORTED", severity: "info", count: 1, of: 2, table_ids: ["t-customers"] },
  ],
  unsupported: ["tableProfile", "tags"],
  counts: { selected: 1, closure: 1, boundary: 1, relationships: 3, columns: 9 },
  upstream: { calls: 3, seconds: 0.2, malformed_tables: 0 },
  limits: { max_tables: 50 },
};
