import { describe, expect, it } from "vitest";
import { keyWords, MAX_SIMILAR, sameName, similarCards, widerSearch } from "./similarCards";

const card = (name: string, id = name) => ({ id, name, type: "DataObject" });
const names = (concept: string, cards: string[]) => similarCards(concept, cards.map((n) => card(n))).map((c) => c.name);

describe("similarCards", () => {
  it("compares names without case or spacing", () => {
    expect(sameName(" Customer  Order ", "customer order")).toBe(true);
    expect(sameName("Customer", "Customers")).toBe(false);
  });

  it("puts the same name first, then a contained name, then shared words", () => {
    expect(names("Customer Order", ["Order of a Customer", "Customer Order Line", "customer order", "Contract"])).toEqual([
      "customer order",
      "Customer Order Line",
      "Order of a Customer",
    ]);
  });

  it("finds the singular of a plural, and a shorter name inside the concept's", () => {
    expect(names("Customers", ["Customer"])).toEqual(["Customer"]);
    expect(names("Customer Record", ["Customer", "Supplier Record"])).toEqual(["Customer"]);
  });

  it("works on Arabic names", () => {
    expect(names("بيانات المستفيد", ["بيانات المستفيد", "سجل المورد"])).toEqual(["بيانات المستفيد"]);
  });

  it("names a card once and stops at the limit", () => {
    expect(similarCards("Order", [card("Order", "a"), card("Order", "a")])).toHaveLength(1);
    expect(names("Order", Array.from({ length: 9 }, (_, i) => `Order ${i}`))).toHaveLength(MAX_SIMILAR);
  });
});

describe("widerSearch", () => {
  it("asks for the longest word, or the singular", () => {
    expect(widerSearch("Customer Record")).toBe("customer");
    expect(widerSearch("Customers")).toBe("customer");
    expect(keyWords("Business address")).toEqual(["business", "address"]);
  });
  it("asks nothing more for a single plain word", () => {
    expect(widerSearch("Order")).toBeNull();
    expect(widerSearch("ID")).toBeNull();
  });
});
