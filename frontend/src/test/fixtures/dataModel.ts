/** A two-entity logical model for the Data Model Designer tests. */
import type { DmContent, DmView } from "@/types";

export function dmContent(over: Partial<DmContent> = {}): DmContent {
  return {
    schema_version: 1,
    kind: "logical",
    revision: 3,
    entities: [
      { id: "cust", name: "Customer", definition: null },
      { id: "ord", name: "Order", definition: null },
    ],
    attributes: [
      // Deliberately out of ordinal order: the projection sorts.
      { id: "c-email", entity_id: "cust", name: "email", logical_type: "text", nullable: false, ordinal: 2, definition: null },
      { id: "c-id", entity_id: "cust", name: "id", logical_type: "identifier", nullable: false, ordinal: 1, definition: null },
      { id: "o-id", entity_id: "ord", name: "id", logical_type: "identifier", nullable: false, ordinal: 1, definition: null },
      { id: "o-cust", entity_id: "ord", name: "customer_id", logical_type: "identifier", nullable: false, ordinal: 2, definition: null },
    ],
    keys: [
      { id: "pk-c", entity_id: "cust", kind: "primary", name: "PK_Customer", members: ["c-id"] },
      { id: "ak-c", entity_id: "cust", kind: "alternate", name: "AK_email", members: ["c-email"] },
      { id: "pk-o", entity_id: "ord", kind: "primary", name: "PK_Order", members: ["o-id", "o-cust"] },
    ],
    relationships: [
      {
        id: "rel",
        name: "places",
        parent_entity_id: "cust",
        child_entity_id: "ord",
        parent_min: 1,
        parent_max: 1,
        child_min: 0,
        child_max: null,
        identifying: true,
        referenced_key_id: "pk-c",
        fk_name: null,
        fk: [{ child_attribute_id: "o-cust", parent_attribute_id: "c-id" }],
      },
    ],
    traces: [],
    descriptions: { rel: "Each Order refers to exactly one Customer" },
    ...over,
  };
}

export function dmView(elements: DmView["elements"]): DmView {
  return { id: "v", name: "Main", elements, view_revision: 1 };
}

