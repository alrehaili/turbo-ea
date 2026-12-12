import { describe, expect, it } from "vitest";
import {
  buildImportOps,
  gridPosition,
  initialChoices,
  keyColumnName,
  nameClashes,
  type ImportEntityChoice,
} from "./inventoryImport";

const PROPOSAL = [
  {
    card: { id: "k-cust", type: "DataObject", name: "Customer", description: "A buyer" },
    attributes: [
      { card_id: "k-email", name: "email", description: "Contact" },
      { card_id: "k-birth", name: "Birth date", description: null },
    ],
  },
  { card: { id: "k-ord", type: "DataObject", name: "Order", description: null }, attributes: [] },
];

function counter() {
  let n = 0;
  return () => `id${++n}`;
}

describe("initialChoices", () => {
  it("keeps every attribute, typed as text", () => {
    expect(initialChoices(PROPOSAL)).toEqual([
      {
        cardId: "k-cust",
        name: "Customer",
        description: "A buyer",
        attributes: [
          { cardId: "k-email", name: "email", description: "Contact", include: true, logicalType: "text" },
          { cardId: "k-birth", name: "Birth date", description: null, include: true, logicalType: "text" },
        ],
      },
      { cardId: "k-ord", name: "Order", description: null, attributes: [] },
    ]);
  });
});

describe("nameClashes", () => {
  const choice = (cardId: string, name: string): ImportEntityChoice => ({ cardId, name, description: null, attributes: [] });

  it("flags a name the model already uses, ignoring case and spaces", () => {
    expect([...nameClashes([choice("a", " customer "), choice("b", "Order")], ["Customer"])]).toEqual(["a"]);
  });

  it("flags every row of a name used twice in the import", () => {
    expect([...nameClashes([choice("a", "X"), choice("b", "x"), choice("c", "Y")], [])]).toEqual(["a", "b"]);
  });

  it("flags nothing when every name is free", () => {
    expect(nameClashes([choice("a", "X")], ["Y"]).size).toBe(0);
  });
});

describe("keyColumnName", () => {
  const entity = (names: [string, boolean][]): ImportEntityChoice => ({
    cardId: "k",
    name: "Sales Order",
    description: null,
    attributes: names.map(([name, include], i) => ({ cardId: `a${i}`, name, description: null, include, logicalType: "text" })),
  });

  it("is id when free", () => {
    expect(keyColumnName(entity([["email", true]]))).toBe("id");
  });
  it("ignores a dropped attribute named id", () => {
    expect(keyColumnName(entity([["ID", false]]))).toBe("id");
  });
  it("prefixes the entity name when id is kept", () => {
    expect(keyColumnName(entity([[" Id ", true]]))).toBe("sales_order_id");
  });
  it("numbers it when that is taken too", () => {
    expect(keyColumnName(entity([["id", true], ["sales_order_id", true], ["sales_order_id_2", true]]))).toBe(
      "sales_order_id_3",
    );
  });
});

describe("buildImportOps", () => {
  it("creates each entity with a key column, its kept columns and a trace to its card", () => {
    const choices = initialChoices(PROPOSAL);
    choices[0].name = "  Client ";
    choices[0].attributes[1].include = false;
    choices[0].attributes[0].logicalType = "uuid";
    choices[0].attributes[0].name = " email_address ";
    const plan = buildImportOps(choices, { addKey: true }, counter());
    expect(plan.entityIds).toEqual(["id1", "id5"]);
    expect(plan.ops).toEqual([
      { op: "entity.create", id: "id1", name: "Client", definition: "A buyer" },
      { op: "attribute.create", id: "id2", entity_id: "id1", name: "id", logical_type: "identifier", nullable: false },
      { op: "key.set", entity_id: "id1", kind: "primary", name: "PK_Client", members: ["id2"] },
      {
        op: "attribute.create",
        id: "id3",
        entity_id: "id1",
        name: "email_address",
        logical_type: "uuid",
        nullable: true,
        definition: "Contact",
      },
      { op: "trace.create", id: "id4", entity_id: "id1", card_id: "k-cust", mapping_kind: "realizes_concept", rationale: null },
      { op: "entity.create", id: "id5", name: "Order", definition: null },
      { op: "attribute.create", id: "id6", entity_id: "id5", name: "id", logical_type: "identifier", nullable: false },
      { op: "key.set", entity_id: "id5", kind: "primary", name: "PK_Order", members: ["id6"] },
      { op: "trace.create", id: "id7", entity_id: "id5", card_id: "k-ord", mapping_kind: "realizes_concept", rationale: null },
    ]);
  });

  it("adds no key column when asked not to", () => {
    const plan = buildImportOps(initialChoices(PROPOSAL).slice(1), { addKey: false }, counter());
    expect(plan.ops.map((o) => o.op)).toEqual(["entity.create", "trace.create"]);
  });

  it("uses random ids by default", () => {
    const plan = buildImportOps(initialChoices(PROPOSAL).slice(1), { addKey: false });
    expect(plan.entityIds[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(plan.ops[1].id).not.toBe(plan.entityIds[0]);
  });
});

describe("gridPosition", () => {
  it("lays entities out three to a row", () => {
    const at = (n: number) => gridPosition({ x: 10, y: 20 }, n, 260);
    expect([0, 1, 2, 3, 5].map(at)).toEqual([
      { x: 10, y: 20 },
      { x: 350, y: 20 },
      { x: 690, y: 20 },
      { x: 10, y: 280 },
      { x: 690, y: 280 },
    ]);
  });
});
